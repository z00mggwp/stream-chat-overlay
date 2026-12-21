import { ConfigError, parseConfig, shouldShow, type Config } from './config.js';
import { loadBttvBots, loadThirdPartyEmotes, tokenize, type EmoteMap } from './emotes.js';
import { parseIrc, toChatMessage } from './irc.js';
import { esc, messageHtml } from './render.js';

const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443';

function boot(config: Config, root: HTMLElement) {
  document.documentElement.dataset.theme = config.theme;
  document.documentElement.dataset.animation = config.animation;
  document.documentElement.dataset.direction = config.direction;
  document.documentElement.style.setProperty('--size', `${config.size}px`);
  document.documentElement.style.setProperty('--font', config.font === 'system-ui' ? 'system-ui' : `"${config.font}", system-ui`);
  if (config.font !== 'system-ui') {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(config.font)}:wght@400;600;800&display=swap`;
    document.head.appendChild(link);
  }

  let emotes: EmoteMap = new Map();
  let bots: string[] = [];
  let roomId = '';
  let ws: WebSocket | null = null;
  let retry = 0;

  const add = (html: string) => {
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const el = wrap.firstElementChild as HTMLElement | null;
    if (!el) return;
    if (config.direction === 'down') root.prepend(el);
    else root.append(el);
    while (root.children.length > config.max) (config.direction === 'down' ? root.lastElementChild : root.firstElementChild)?.remove();
    if (config.fade > 0) {
      setTimeout(() => {
        el.classList.add('out');
        setTimeout(() => el.remove(), 600);
      }, config.fade * 1000);
    }
  };

  const status = (text: string, error = false) => {
    root.innerHTML = `<div class="status${error ? ' error' : ''}">${esc(text)}</div>`;
    if (!error) setTimeout(() => root.querySelector('.status')?.remove(), 4000);
  };

  const onLine = (line: string) => {
    const m = parseIrc(line);
    if (!m) return;
    switch (m.command) {
      case 'PING':
        ws?.send(`PONG :${m.params[0] ?? 'tmi.twitch.tv'}`);
        return;
      case 'RECONNECT':
        ws?.close();
        return;
      case 'ROOMSTATE':
        if (m.tags['room-id'] && m.tags['room-id'] !== roomId) {
          roomId = m.tags['room-id'];
          if (config.emotes.length) void loadThirdPartyEmotes(roomId, config.emotes).then((e) => (emotes = e));
          if (config.hideBots) void loadBttvBots(roomId).then((b) => (bots = b));
        }
        return;
      case 'CLEARCHAT': {
        // ban or timeout: remove that user's lines; no user: chat was cleared
        const user = m.params[1]?.toLowerCase();
        if (user) root.querySelectorAll(`[data-user="${CSS.escape(user)}"]`).forEach((el) => el.remove());
        else root.innerHTML = '';
        return;
      }
      case 'CLEARMSG': {
        const id = m.tags['target-msg-id'];
        if (id) root.querySelector(`[data-id="${CSS.escape(id)}"]`)?.remove();
        return;
      }
      case 'NOTICE':
        if (/does not exist|suspended|banned/i.test(m.params[1] ?? '')) status(m.params[1]!, true);
        return;
    }
    const msg = toChatMessage(m);
    if (!msg || !shouldShow(msg, config, bots)) return;
    add(messageHtml(msg, tokenize(msg.text, msg.emotes, emotes), config));
  };

  const connect = () => {
    ws = new WebSocket(IRC_URL);
    ws.onopen = () => {
      retry = 0;
      ws!.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws!.send('PASS SCHMOOPIIE');
      // anonymous, read-only login: no account or token needed
      ws!.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
      ws!.send(`JOIN #${config.channel}`);
    };
    ws.onmessage = (e) => String(e.data).split('\r\n').forEach((l) => l && onLine(l));
    ws.onclose = () => {
      const wait = Math.min(30_000, 1000 * 2 ** retry++);
      setTimeout(connect, wait);
    };
  };

  if (new URLSearchParams(location.search).has('demo')) demo(add, config);
  else connect();
}

/** ?demo shows sample messages, for the link builder's preview. */
function demo(add: (html: string) => void, config: Config) {
  const samples: [string, string, string, string, string][] = [
    ['streamer', 'Streamer', '#9146FF', 'broadcaster/1', 'Welcome in everyone! Today we climb 🧗'],
    ['modmaria', 'ModMaria', '#00C853', 'moderator/1', 'Reminder: be nice in chat Kappa'],
    ['pixelpete', 'PixelPete', '', 'subscriber/12', 'LETS GOOO PogChamp PogChamp'],
    ['quietfox', 'quietfox', '#FF7F50', 'vip/1', '@Streamer that last play was insane'],
    ['newviewer42', 'newviewer42', '', '', 'first time here, love the overlay'],
  ];
  let i = 0;
  const kappa = (t: string) => {
    const out: string[] = [];
    for (const [name, id] of [['Kappa', '25'], ['PogChamp', '305954156']] as const) {
      let from = 0;
      for (;;) {
        const idx = t.indexOf(name, from);
        if (idx < 0) break;
        const start = Array.from(t.slice(0, idx)).length;
        out.push(`${id}:${start}-${start + name.length - 1}`);
        from = idx + name.length;
      }
    }
    return out.join('/');
  };
  const tick = () => {
    const [login, name, color, badges, text] = samples[i++ % samples.length]!;
    const msg = toChatMessage(parseIrc(`@badges=${badges};color=${color};display-name=${name};emotes=${kappa(text)};id=demo${i} :${login}!${login}@x PRIVMSG #demo :${text}`)!)!;
    add(messageHtml(msg, tokenize(msg.text, msg.emotes), config));
  };
  for (let k = 0; k < 4; k++) tick();
  setInterval(tick, 2200);
}

const root = document.getElementById('chat')!;
try {
  boot(parseConfig(location.search), root);
} catch (e) {
  root.innerHTML = `<div class="status error">${esc(e instanceof ConfigError ? e.message : String(e))}</div>`;
}
