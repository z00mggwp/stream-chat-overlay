import type { Provider } from './emotes.js';
import type { ChatMessage } from './irc.js';

export type Theme = 'dark' | 'light' | 'clear' | 'bubble' | 'compact';
export type Animation = 'slide' | 'fade' | 'pop' | 'none';

export interface Config {
  channel: string;
  theme: Theme;
  /** Font size in px. */
  size: number;
  /** Seconds before a message fades out; 0 keeps it. */
  fade: number;
  /** Most messages on screen. */
  max: number;
  emotes: Provider[];
  badges: boolean;
  hideBots: boolean;
  hideCommands: boolean;
  /** Extra logins to hide. */
  hide: string[];
  /** Show sub, resub, raid and gift notices. */
  events: boolean;
  animation: Animation;
  /** Newest message at the bottom (default) or at the top. */
  direction: 'up' | 'down';
  font: string;
  /** Name colour for users without one. */
  defaultColor: string;
  /** Strip links from messages. */
  hideLinks: boolean;
}

export class ConfigError extends Error {}

export const DEFAULT_BOTS = ['nightbot', 'streamelements', 'streamlabs', 'moobot', 'fossabot', 'wizebot', 'sery_bot', 'soundalerts', 'botrixoficial', 'kofistreambot', 'pokemoncommunitygame', 'commanderroot', 'blerp', 'own3d', 'lumiastream', 'tangiabot', 'streamstickers'];

export const FONTS = ['Inter', 'Roboto', 'Poppins', 'Nunito', 'Barlow', 'Rubik', 'Press Start 2P', 'Comic Neue', 'JetBrains Mono', 'system-ui'];

const THEMES: Theme[] = ['dark', 'light', 'clear', 'bubble', 'compact'];
const ANIMATIONS: Animation[] = ['slide', 'fade', 'pop', 'none'];

const bool = (v: string | null, dflt: boolean) => (v === null ? dflt : !/^(0|false|no|off)$/i.test(v));
function num(v: string | null, dflt: number, min: number, max: number, name: string): number {
  if (v === null || v === '') return dflt;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new ConfigError(`${name} must be a number`);
  return Math.min(max, Math.max(min, n));
}

export function parseConfig(search: string | URLSearchParams): Config {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search;
  const channel = (q.get('channel') ?? q.get('c') ?? '').trim().replace(/^#/, '').replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '').split(/[/?]/)[0]!.toLowerCase();
  if (!channel) throw new ConfigError('Add ?channel=yourname to the URL.');
  if (!/^[a-z0-9_]{2,25}$/.test(channel)) throw new ConfigError(`"${channel}" is not a valid Twitch channel name.`);
  const theme = (q.get('theme') ?? 'dark') as Theme;
  if (!THEMES.includes(theme)) throw new ConfigError(`theme must be one of ${THEMES.join(', ')}`);
  const animation = (q.get('animation') ?? 'slide') as Animation;
  if (!ANIMATIONS.includes(animation)) throw new ConfigError(`animation must be one of ${ANIMATIONS.join(', ')}`);
  const emotesParam = q.get('emotes');
  const emotes = (emotesParam === null ? '7tv,bttv,ffz' : emotesParam)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Provider => s === '7tv' || s === 'bttv' || s === 'ffz');
  const font = q.get('font') ?? 'Inter';
  const color = q.get('color') ?? '';
  return {
    channel,
    theme,
    size: num(q.get('size'), 22, 10, 64, 'size'),
    fade: num(q.get('fade'), 0, 0, 3600, 'fade'),
    max: Math.round(num(q.get('max'), 30, 1, 200, 'max')),
    emotes,
    badges: bool(q.get('badges'), true),
    hideBots: !bool(q.get('bots'), false),
    hideCommands: !bool(q.get('commands'), false),
    hide: (q.get('hide') ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean),
    events: bool(q.get('events'), true),
    animation,
    direction: q.get('direction') === 'down' ? 'down' : 'up',
    font: FONTS.includes(font) ? font : 'Inter',
    defaultColor: /^#?[0-9a-f]{6}$/i.test(color) ? (color.startsWith('#') ? color : `#${color}`) : '',
    hideLinks: !bool(q.get('links'), true),
  };
}

/** Decides whether a message is shown. `bots` are extra bot logins (e.g. from BetterTTV). */
export function shouldShow(msg: ChatMessage, config: Config, bots: string[] = []): boolean {
  if (config.hide.includes(msg.login)) return false;
  if (msg.event) return config.events;
  if (config.hideBots && (DEFAULT_BOTS.includes(msg.login) || bots.includes(msg.login))) return false;
  if (config.hideCommands && /^\s*!\w/.test(msg.text)) return false;
  return msg.text.trim() !== '';
}

/** Readable name colours: Twitch's default palette for users who never picked one, picked by login. */
const PALETTE = ['#FF4A4A', '#4A8CFF', '#3BD16F', '#B05CFF', '#FF7F50', '#9ACD32', '#FF4500', '#2E8B57', '#DAA520', '#D2691E', '#5F9EA0', '#1E90FF', '#FF69B4', '#8A2BE2', '#00FF7F'];

/** Lightens colours too dark to read on dark backgrounds (and darkens too-light ones on light). */
export function readable(hex: string, theme: Theme): string {
  const n = parseInt(hex.slice(1), 16);
  let [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const mix = (t: number, to: number) => {
    r = Math.round(r + (to - r) * t);
    g = Math.round(g + (to - g) * t);
    b = Math.round(b + (to - b) * t);
  };
  if (theme === 'light') {
    if (lum > 0.6) mix((lum - 0.6) / 0.4 + 0.2, 0);
  } else if (lum < 0.4) mix(0.55 - lum, 255);
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function nameColor(msg: ChatMessage, config: Config): string {
  if (/^#[0-9a-f]{6}$/i.test(msg.color)) return readable(msg.color.toLowerCase(), config.theme);
  if (config.defaultColor) return config.defaultColor;
  let h = 0;
  for (const ch of msg.login) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}
