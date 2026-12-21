/** One IRC line from Twitch, with IRCv3 tags. */
export interface IrcMessage {
  tags: Record<string, string>;
  prefix: string;
  command: string;
  params: string[];
}

const TAG_ESCAPES: Record<string, string> = { s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' };

export function unescapeTag(v: string): string {
  return v.replace(/\\(.?)/g, (_, c: string) => TAG_ESCAPES[c] ?? c);
}

/** Parses `@tags :prefix COMMAND param param :trailing`. Returns null for an empty line. */
export function parseIrc(line: string): IrcMessage | null {
  let rest = line.replace(/\r?\n$/, '');
  if (!rest) return null;
  const tags: Record<string, string> = {};
  if (rest.startsWith('@')) {
    const sp = rest.indexOf(' ');
    for (const part of rest.slice(1, sp < 0 ? undefined : sp).split(';')) {
      const eq = part.indexOf('=');
      if (eq < 0) tags[part] = '';
      else tags[part.slice(0, eq)] = unescapeTag(part.slice(eq + 1));
    }
    rest = sp < 0 ? '' : rest.slice(sp + 1);
  }
  let prefix = '';
  if (rest.startsWith(':')) {
    const sp = rest.indexOf(' ');
    prefix = rest.slice(1, sp < 0 ? undefined : sp);
    rest = sp < 0 ? '' : rest.slice(sp + 1);
  }
  const params: string[] = [];
  let command = '';
  while (rest) {
    if (rest.startsWith(':')) {
      params.push(rest.slice(1));
      break;
    }
    const sp = rest.indexOf(' ');
    const word = sp < 0 ? rest : rest.slice(0, sp);
    if (!command) command = word;
    else params.push(word);
    rest = sp < 0 ? '' : rest.slice(sp + 1);
  }
  return { tags, prefix, command, params };
}

export type Role = 'broadcaster' | 'moderator' | 'vip' | 'subscriber' | 'founder' | 'staff' | 'partner';

export interface ChatMessage {
  id: string;
  /** Login name, lowercase. */
  login: string;
  displayName: string;
  color: string;
  text: string;
  /** Raw `emotes` tag: `id:0-4,6-10/id2:12-15`. */
  emotes: string;
  roles: Role[];
  userId: string;
  /** `/me` messages. */
  action: boolean;
  /** Sub, resub, raid, gift: the system text Twitch sends. */
  event?: { type: string; text: string };
  /** First message ever in this channel. */
  firstMessage: boolean;
  timestamp: number;
  /** Bits cheered. */
  bits: number;
  /** Reply to another message: who it replies to. */
  replyTo?: string;
}

const ROLE_BADGES: Record<string, Role> = {
  broadcaster: 'broadcaster',
  moderator: 'moderator',
  vip: 'vip',
  subscriber: 'subscriber',
  founder: 'founder',
  staff: 'staff',
  partner: 'partner',
};

export function rolesOf(badges: string | undefined): Role[] {
  const out: Role[] = [];
  for (const b of (badges ?? '').split(',')) {
    const role = ROLE_BADGES[b.split('/')[0] ?? ''];
    if (role && !out.includes(role)) out.push(role);
  }
  return out;
}

/** Turns a PRIVMSG or USERNOTICE into a chat message; anything else gives null. */
export function toChatMessage(m: IrcMessage): ChatMessage | null {
  if (m.command !== 'PRIVMSG' && m.command !== 'USERNOTICE') return null;
  let text = m.params[1] ?? '';
  let action = false;
  // eslint-disable-next-line no-control-regex -- CTCP ACTION is wrapped in \x01
  const me = /^\u0001ACTION (.*)\u0001$/.exec(text);
  if (me) {
    text = me[1]!;
    action = true;
  }
  const login = m.tags.login || m.prefix.split('!')[0] || '';
  const msg: ChatMessage = {
    id: m.tags.id ?? '',
    login: login.toLowerCase(),
    displayName: m.tags['display-name'] || login,
    color: m.tags.color ?? '',
    text,
    emotes: m.tags.emotes ?? '',
    roles: rolesOf(m.tags.badges),
    userId: m.tags['user-id'] ?? '',
    action,
    firstMessage: m.tags['first-msg'] === '1',
    timestamp: Number(m.tags['tmi-sent-ts']) || Date.now(),
    bits: Number(m.tags.bits) || 0,
  };
  if (m.tags['reply-parent-display-name']) {
    msg.replyTo = m.tags['reply-parent-display-name'];
    // Twitch prefixes replies with "@name "; the reply line already says who it is for
    const at = `@${m.tags['reply-parent-user-login'] ?? ''} `;
    if (at.length > 2 && msg.text.toLowerCase().startsWith(at.toLowerCase())) msg.text = msg.text.slice(at.length);
  }
  if (m.command === 'USERNOTICE') msg.event = { type: m.tags['msg-id'] ?? 'notice', text: m.tags['system-msg'] ?? '' };
  return msg;
}
