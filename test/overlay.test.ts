import { describe, expect, it } from 'vitest';
import { ConfigError, nameColor, parseConfig, shouldShow } from '../src/config.js';
import { loadBttvBots, loadThirdPartyEmotes, parseEmoteTag, tokenize, type EmoteMap } from '../src/emotes.js';
import { parseIrc, rolesOf, toChatMessage, unescapeTag } from '../src/irc.js';
import { messageHtml, segmentsHtml } from '../src/render.js';

// a real line captured from Twitch IRC (user names replaced)
const LINE =
  '@badge-info=subscriber/14;badges=subscriber/12,premium/1;client-nonce=x;color=#5F9EA0;display-name=Jason_X;emotes=25:6-10;first-msg=0;flags=;id=24a218f8-b3ee;mod=0;room-id=641972806;subscriber=1;tmi-sent-ts=1797877582117;turbo=0;user-id=1325807586;user-type= :jason_x!jason_x@jason_x.tmi.twitch.tv PRIVMSG #somechannel :hello Kappa world';

describe('IRC', () => {
  it('parses tags, prefix, command and trailing text', () => {
    const m = parseIrc(LINE)!;
    expect(m.command).toBe('PRIVMSG');
    expect(m.params).toEqual(['#somechannel', 'hello Kappa world']);
    expect(m.prefix).toBe('jason_x!jason_x@jason_x.tmi.twitch.tv');
    expect(m.tags.color).toBe('#5F9EA0');
    expect(m.tags['user-type']).toBe('');
    expect(parseIrc('PING :tmi.twitch.tv')).toEqual({ tags: {}, prefix: '', command: 'PING', params: ['tmi.twitch.tv'] });
    expect(parseIrc('')).toBeNull();
  });

  it('unescapes tag values', () => {
    expect(unescapeTag('a\\sb\\:c\\\\d\\ne')).toBe('a b;c\\d\ne');
  });

  it('builds chat messages, /me actions, replies and notices', () => {
    const msg = toChatMessage(parseIrc(LINE)!)!;
    expect(msg).toMatchObject({ login: 'jason_x', displayName: 'Jason_X', text: 'hello Kappa world', emotes: '25:6-10', roles: ['subscriber'], action: false, timestamp: 1797877582117 });
    const me = toChatMessage(parseIrc(':a!a@a PRIVMSG #c :\u0001ACTION waves\u0001')!)!;
    expect(me).toMatchObject({ action: true, text: 'waves', displayName: 'a' });
    const reply = toChatMessage(parseIrc('@reply-parent-display-name=Bob;reply-parent-user-login=bob;display-name=Al :al!al@al PRIVMSG #c :@bob nice one')!)!;
    expect(reply).toMatchObject({ replyTo: 'Bob', text: 'nice one' });
    const sub = toChatMessage(parseIrc('@msg-id=resub;system-msg=Al\\ssubscribed\\sfor\\s5\\smonths!;login=al;display-name=Al :tmi.twitch.tv USERNOTICE #c :great stream')!)!;
    expect(sub.event).toEqual({ type: 'resub', text: 'Al subscribed for 5 months!' });
    expect(sub.login).toBe('al');
    expect(toChatMessage(parseIrc(':tmi.twitch.tv ROOMSTATE #c')!)).toBeNull();
  });

  it('reads roles from badges', () => {
    expect(rolesOf('broadcaster/1,subscriber/0,moderator/1,premium/1')).toEqual(['broadcaster', 'subscriber', 'moderator']);
    expect(rolesOf('')).toEqual([]);
  });
});

describe('emotes', () => {
  const third: EmoteMap = new Map([
    ['catJAM', { name: 'catJAM', url: 'https://cdn.7tv.app/emote/1/2x.webp', provider: '7tv' }],
    ['RainTime', { name: 'RainTime', url: 'https://cdn.7tv.app/emote/2/2x.webp', provider: '7tv', zeroWidth: true }],
  ]);

  it('parses the emote tag and counts code points, not UTF-16 units', () => {
    expect(parseEmoteTag('25:0-4,12-16/1902:6-10')).toEqual([
      { id: '25', start: 0, end: 4 },
      { id: '1902', start: 6, end: 10 },
      { id: '25', start: 12, end: 16 },
    ]);
    // "😂 Kappa": the emoji is one code point, so Kappa is at 2-6
    const seg = tokenize('😂 Kappa', '25:2-6');
    expect(seg).toEqual([
      { type: 'text', text: '😂 ' },
      { type: 'emote', emote: { name: 'Kappa', url: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0', provider: 'twitch' }, overlays: [] },
    ]);
  });

  it('finds third-party emotes, mentions, and stacks zero-width emotes', () => {
    const seg = tokenize('hey @Streamer catJAM RainTime ok', '', third);
    expect(seg.map((s) => s.type)).toEqual(['text', 'mention', 'text', 'emote', 'text']);
    const e = seg[3] as Extract<(typeof seg)[number], { type: 'emote' }>;
    expect(e.emote.name).toBe('catJAM');
    expect(e.overlays.map((o) => o.name)).toEqual(['RainTime']);
    // a zero-width emote with nothing to sit on is shown on its own
    expect(tokenize('RainTime', '', third)[0]).toMatchObject({ type: 'emote', overlays: [] });
  });

  it('ignores broken emote ranges', () => {
    expect(tokenize('hi', '25:0-9')).toEqual([{ type: 'text', text: 'hi' }]);
    expect(parseEmoteTag('bad/25:x-y')).toEqual([]);
  });

  it('loads 7TV, BTTV and FFZ emotes, skipping providers that fail', async () => {
    const responses: Record<string, unknown> = {
      'https://api.frankerfacez.com/v1/set/global': { default_sets: [3], sets: { '3': { emoticons: [{ name: 'ZreknarF', urls: { '1': '//cdn.ffz/1', '2': '//cdn.ffz/2' } }] }, '4': { emoticons: [{ name: 'Hidden', urls: { '1': 'x' } }] } } },
      'https://api.frankerfacez.com/v1/room/id/42': { sets: { '9': { emoticons: [{ name: 'monkaW', urls: { '1': 'https://cdn.ffz/m' } }] } } },
      'https://api.betterttv.net/3/cached/emotes/global': [{ id: 'b1', code: 'catJAM' }],
      'https://api.betterttv.net/3/cached/users/twitch/42': { bots: ['MyBot'], channelEmotes: [{ id: 'b2', code: 'PepoG' }], sharedEmotes: [{ id: 'b3', code: 'monkaW' }] },
      'https://7tv.io/v3/emote-sets/global': { emotes: [{ id: 's1', name: 'RainTime', flags: 1, data: { host: { url: '//cdn.7tv.app/emote/s1' } } }] },
    };
    const fetchFn = async (url: string) => {
      if (url in responses) return { ok: true, status: 200, json: async () => responses[url] };
      if (url.includes('7tv.io/v3/users')) throw new Error('network down');
      return { ok: false, status: 404, json: async () => ({}) };
    };
    const map = await loadThirdPartyEmotes('42', ['7tv', 'bttv', 'ffz'], fetchFn);
    expect([...map.keys()].sort()).toEqual(['PepoG', 'RainTime', 'ZreknarF', 'catJAM', 'monkaW']);
    expect(map.get('ZreknarF')!.url).toBe('https://cdn.ffz/2');
    expect(map.get('monkaW')!.provider).toBe('bttv'); // channel BTTV beats FFZ room
    expect(map.get('RainTime')).toEqual({ name: 'RainTime', url: 'https://cdn.7tv.app/emote/s1/2x.webp', provider: '7tv', zeroWidth: true });
    expect(map.get('catJAM')!.url).toBe('https://cdn.betterttv.net/emote/b1/2x.webp');
    expect(await loadBttvBots('42', fetchFn)).toEqual(['mybot']);
    expect((await loadThirdPartyEmotes('42', ['ffz'], fetchFn)).has('catJAM')).toBe(false);
  });
});

describe('config', () => {
  it('has sensible defaults', () => {
    const c = parseConfig('?channel=SomeStreamer');
    expect(c).toMatchObject({ channel: 'somestreamer', theme: 'dark', size: 22, fade: 0, max: 30, emotes: ['7tv', 'bttv', 'ffz'], badges: true, hideBots: true, hideCommands: true, hideLinks: false, events: true, direction: 'up', font: 'Inter' });
  });

  it('reads every option and clamps numbers', () => {
    const c = parseConfig('?c=https://twitch.tv/Foo_Bar&theme=bubble&size=99&fade=10&max=0&emotes=7tv&badges=0&bots=1&commands=yes&links=0&events=off&direction=down&font=Poppins&color=ff00aa&hide=@Bot1,%20bot2&animation=pop');
    expect(c).toMatchObject({ channel: 'foo_bar', theme: 'bubble', size: 64, fade: 10, max: 1, emotes: ['7tv'], badges: false, hideBots: false, hideCommands: false, hideLinks: true, events: false, direction: 'down', font: 'Poppins', defaultColor: '#ff00aa', hide: ['bot1', 'bot2'], animation: 'pop' });
    expect(parseConfig('?channel=x1&emotes=none').emotes).toEqual([]);
    expect(parseConfig('?channel=x1&font=Evil";}').font).toBe('Inter');
  });

  it('rejects bad input', () => {
    expect(() => parseConfig('')).toThrow(ConfigError);
    expect(() => parseConfig('?channel=no spaces')).toThrow('not a valid');
    expect(() => parseConfig('?channel=ok&theme=neon')).toThrow('theme must be');
    expect(() => parseConfig('?channel=ok&size=big')).toThrow('size must be a number');
  });

  it('filters bots, commands, hidden users and events', () => {
    const c = parseConfig('?channel=x1&hide=troll');
    const m = (login: string, text: string, extra = {}) => ({ ...toChatMessage(parseIrc(`:${login}!a@a PRIVMSG #x1 :${text}`)!)!, ...extra });
    expect(shouldShow(m('viewer', 'hi'), c)).toBe(true);
    expect(shouldShow(m('nightbot', 'hi'), c)).toBe(false);
    expect(shouldShow(m('custombot', 'hi'), c, ['custombot'])).toBe(false);
    expect(shouldShow(m('viewer', '!uptime'), c)).toBe(false);
    expect(shouldShow(m('troll', 'hi'), c)).toBe(false);
    expect(shouldShow(m('viewer', 'hi', { event: { type: 'sub', text: '' } }), parseConfig('?channel=x1&events=0'))).toBe(false);
    expect(shouldShow(m('nightbot', '!cmd'), parseConfig('?channel=x1&bots=1&commands=1'))).toBe(true);
  });

  it('picks a stable name colour when the user has none', () => {
    const c = parseConfig('?channel=x1');
    const m = toChatMessage(parseIrc(':someone!a@a PRIVMSG #x1 :hi')!)!;
    expect(nameColor(m, c)).toBe(nameColor(m, c));
    expect(nameColor({ ...m, color: '#FF7F50' }, c)).toBe('#ff7f50');
    // pure blue is unreadable on dark cards, so it is lightened
    expect(nameColor({ ...m, color: '#0000FF' }, c)).not.toBe('#0000ff');
    expect(nameColor({ ...m, color: '#FFFF00' }, parseConfig('?channel=x1&theme=light'))).not.toBe('#ffff00');
    expect(nameColor(m, parseConfig('?channel=x1&color=00ff00'))).toBe('#00ff00');
  });
});

describe('render', () => {
  const c = parseConfig('?channel=x1');

  it('escapes HTML everywhere', () => {
    const msg = toChatMessage(parseIrc('@display-name=<b>Evil</b>;color=#ff0000 :evil!a@a PRIVMSG #x1 :<img src=x onerror=alert(1)> & "hi"')!)!;
    const html = messageHtml(msg, tokenize(msg.text, msg.emotes), c);
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>Evil');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;hi&quot;');
    expect(html).toMatch(/style="--name:#ff[0-9a-f]{4}"/);
  });

  it('renders badges, emotes, emote-only messages, links and events', () => {
    const msg = toChatMessage(parseIrc(LINE.replace('badges=subscriber/12', 'badges=moderator/1,subscriber/12'))!)!;
    const html = messageHtml(msg, tokenize(msg.text, msg.emotes), c);
    expect(html).toContain('badge-moderator');
    expect(html).toContain('badge-subscriber');
    expect(html).toContain('<img class="emote" src="https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0" alt="Kappa"');
    expect(messageHtml(msg, tokenize(msg.text, msg.emotes), parseConfig('?channel=x1&badges=0'))).not.toContain('badge-');
    expect(segmentsHtml(tokenize('Kappa Kappa', '25:0-4,6-10'), c)).toMatch(/^<span class="emote-only">/);
    expect(segmentsHtml(tokenize('see https://evil.example now', ''), { hideLinks: true })).toBe('see [link] now');
    const sub = toChatMessage(parseIrc('@msg-id=raid;system-msg=50\\sraiders\\sfrom\\sFoo;display-name=Foo :tmi.twitch.tv USERNOTICE #x1')!)!;
    expect(messageHtml(sub, [], c)).toContain('<span class="event-tag">Raid</span> 50 raiders from Foo');
  });
});
