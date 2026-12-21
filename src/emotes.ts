export interface Emote {
  name: string;
  url: string;
  /** 7TV zero-width emotes are drawn on top of the emote before them. */
  zeroWidth?: boolean;
  provider: 'twitch' | '7tv' | 'bttv' | 'ffz';
}

export type EmoteMap = Map<string, Emote>;

export type Segment =
  | { type: 'text'; text: string }
  | { type: 'emote'; emote: Emote; overlays: Emote[] }
  | { type: 'mention'; text: string };

export const twitchEmoteUrl = (id: string) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`;

/**
 * Parses the Twitch `emotes` tag (`25:0-4,12-16/1902:6-10`) into ranges.
 * Positions count Unicode code points, not UTF-16 units, so emoji before an emote shift nothing.
 */
export function parseEmoteTag(tag: string): { id: string; start: number; end: number }[] {
  const out: { id: string; start: number; end: number }[] = [];
  if (!tag) return out;
  for (const group of tag.split('/')) {
    const [id, ranges] = group.split(':');
    if (!id || !ranges) continue;
    for (const r of ranges.split(',')) {
      const [a, b] = r.split('-').map(Number);
      if (Number.isInteger(a) && Number.isInteger(b) && b! >= a!) out.push({ id, start: a!, end: b! });
    }
  }
  return out.sort((x, y) => x.start - y.start);
}

/** Splits a message into text, emotes and @mentions. Twitch emotes come from the tag; others by word. */
export function tokenize(text: string, emoteTag: string, thirdParty: EmoteMap = new Map()): Segment[] {
  const chars = Array.from(text);
  const ranges = parseEmoteTag(emoteTag);
  const pieces: ({ kind: 'text'; text: string } | { kind: 'emote'; emote: Emote })[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start < pos || r.end >= chars.length) continue;
    if (r.start > pos) pieces.push({ kind: 'text', text: chars.slice(pos, r.start).join('') });
    const name = chars.slice(r.start, r.end + 1).join('');
    pieces.push({ kind: 'emote', emote: { name, url: twitchEmoteUrl(r.id), provider: 'twitch' } });
    pos = r.end + 1;
  }
  if (pos < chars.length) pieces.push({ kind: 'text', text: chars.slice(pos).join('') });

  const out: Segment[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last?.type === 'text') last.text += t;
    else out.push({ type: 'text', text: t });
  };
  const lastEmote = (): Extract<Segment, { type: 'emote' }> | undefined => {
    // a zero-width emote attaches to the previous emote when only spaces separate them
    for (let i = out.length - 1; i >= 0; i--) {
      const s = out[i]!;
      if (s.type === 'emote') return s;
      if (s.type !== 'text' || s.text.trim() !== '') return undefined;
    }
    return undefined;
  };
  for (const p of pieces) {
    if (p.kind === 'emote') {
      out.push({ type: 'emote', emote: p.emote, overlays: [] });
      continue;
    }
    for (const part of p.text.split(/(\s+)/)) {
      if (!part) continue;
      const e = thirdParty.get(part);
      if (e) {
        const base = e.zeroWidth ? lastEmote() : undefined;
        if (base) {
          // drop the spaces between base and overlay
          while (out[out.length - 1]?.type === 'text') out.pop();
          base.overlays.push(e);
        } else out.push({ type: 'emote', emote: e, overlays: [] });
      } else if (/^@[A-Za-z0-9_]{2,25}[,.!?:]?$/.test(part)) out.push({ type: 'mention', text: part });
      else pushText(part);
    }
  }
  return out;
}

type Fetch = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

async function getJson(fetchFn: Fetch, url: string): Promise<unknown> {
  try {
    const r = await fetchFn(url);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

interface BttvEmote {
  id: string;
  code: string;
}
interface SevenTvEmote {
  id: string;
  name: string;
  flags?: number;
  data?: { host?: { url?: string } };
}
interface FfzEmote {
  name: string;
  urls: Record<string, string>;
}

function addBttv(map: EmoteMap, list: unknown) {
  if (!Array.isArray(list)) return;
  for (const e of list as BttvEmote[]) if (e?.id && e.code) map.set(e.code, { name: e.code, url: `https://cdn.betterttv.net/emote/${e.id}/2x.webp`, provider: 'bttv' });
}

function add7tv(map: EmoteMap, set: unknown) {
  const emotes = (set as { emotes?: SevenTvEmote[] } | null)?.emotes;
  if (!Array.isArray(emotes)) return;
  for (const e of emotes) {
    if (!e?.id || !e.name) continue;
    const host = e.data?.host?.url ? (e.data.host.url.startsWith('//') ? `https:${e.data.host.url}` : e.data.host.url) : `https://cdn.7tv.app/emote/${e.id}`;
    // bit 0 of the active-emote flags marks a zero-width emote
    map.set(e.name, { name: e.name, url: `${host}/2x.webp`, provider: '7tv', ...((e.flags ?? 0) & 1 ? { zeroWidth: true } : {}) });
  }
}

function addFfzSets(map: EmoteMap, sets: unknown, only?: number[]) {
  if (!sets || typeof sets !== 'object') return;
  for (const [id, set] of Object.entries(sets as Record<string, { emoticons?: FfzEmote[] }>)) {
    if (only && !only.includes(Number(id))) continue;
    for (const e of set?.emoticons ?? []) {
      const url = e?.urls?.['2'] ?? e?.urls?.['1'];
      if (e?.name && url) map.set(e.name, { name: e.name, url: url.startsWith('//') ? `https:${url}` : url, provider: 'ffz' });
    }
  }
}

export type Provider = '7tv' | 'bttv' | 'ffz';

/**
 * Loads global and channel emotes from 7TV, BetterTTV and FrankerFaceZ. A provider that fails is
 * skipped. When two providers share a name, channel emotes win over global ones, and 7TV wins last.
 */
export async function loadThirdPartyEmotes(roomId: string, providers: Provider[], fetchFn: Fetch = fetch as unknown as Fetch): Promise<EmoteMap> {
  const map: EmoteMap = new Map();
  const want = (p: Provider) => providers.includes(p);
  const [ffzGlobal, ffzRoom, bttvGlobal, bttvUser, stvGlobal, stvUser] = await Promise.all([
    want('ffz') ? getJson(fetchFn, 'https://api.frankerfacez.com/v1/set/global') : null,
    want('ffz') ? getJson(fetchFn, `https://api.frankerfacez.com/v1/room/id/${roomId}`) : null,
    want('bttv') ? getJson(fetchFn, 'https://api.betterttv.net/3/cached/emotes/global') : null,
    want('bttv') ? getJson(fetchFn, `https://api.betterttv.net/3/cached/users/twitch/${roomId}`) : null,
    want('7tv') ? getJson(fetchFn, 'https://7tv.io/v3/emote-sets/global') : null,
    want('7tv') ? getJson(fetchFn, `https://7tv.io/v3/users/twitch/${roomId}`) : null,
  ]);
  const g = ffzGlobal as { default_sets?: number[]; sets?: unknown } | null;
  if (g) addFfzSets(map, g.sets, g.default_sets);
  addFfzSets(map, (ffzRoom as { sets?: unknown } | null)?.sets);
  addBttv(map, bttvGlobal);
  const bu = bttvUser as { channelEmotes?: unknown; sharedEmotes?: unknown } | null;
  addBttv(map, bu?.channelEmotes);
  addBttv(map, bu?.sharedEmotes);
  add7tv(map, stvGlobal);
  add7tv(map, (stvUser as { emote_set?: unknown } | null)?.emote_set);
  return map;
}

/** BetterTTV knows which accounts are bots in a channel; handy for the bot filter. */
export async function loadBttvBots(roomId: string, fetchFn: Fetch = fetch as unknown as Fetch): Promise<string[]> {
  const u = (await getJson(fetchFn, `https://api.betterttv.net/3/cached/users/twitch/${roomId}`)) as { bots?: unknown } | null;
  return Array.isArray(u?.bots) ? u.bots.filter((b): b is string => typeof b === 'string').map((b) => b.toLowerCase()) : [];
}
