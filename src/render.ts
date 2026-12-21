import { nameColor, type Config } from './config.js';
import type { Emote, Segment } from './emotes.js';
import type { ChatMessage, Role } from './irc.js';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Simple role marks drawn in CSS colours: no Twitch API key needed for badge images.
const ROLE_ICONS: Partial<Record<Role, string>> = {
  broadcaster: '<svg viewBox="0 0 16 16"><path d="M2 4h12v8H2z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
  moderator: '<svg viewBox="0 0 16 16"><path d="M3 13 10.5 5.5M9 3l4 4-2 2-4-4z" stroke="currentColor" stroke-width="1.8" fill="currentColor"/></svg>',
  vip: '<svg viewBox="0 0 16 16"><path d="M8 14 2 6l2-3h8l2 3z" fill="currentColor"/></svg>',
  founder: '<svg viewBox="0 0 16 16"><path d="M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4 4.3 13.5l.8-4.2L2 6.4l4.2-.5z" fill="currentColor"/></svg>',
  subscriber: '<svg viewBox="0 0 16 16"><path d="M8 2l1.8 3.9 4.2.5-3.1 2.9.8 4.2L8 11.4 4.3 13.5l.8-4.2L2 6.4l4.2-.5z" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  staff: '<svg viewBox="0 0 16 16"><path d="M3 3h10v10H3z" fill="currentColor"/></svg>',
};

const ROLE_LABEL: Record<Role, string> = { broadcaster: 'Broadcaster', moderator: 'Moderator', vip: 'VIP', subscriber: 'Subscriber', founder: 'Founder', staff: 'Twitch staff', partner: 'Partner' };

export function badgesHtml(roles: Role[]): string {
  return roles
    .filter((r) => ROLE_ICONS[r])
    .map((r) => `<span class="badge badge-${r}" title="${ROLE_LABEL[r]}">${ROLE_ICONS[r]}</span>`)
    .join('');
}

const URL_RE = /^(https?:\/\/|www\.)\S+$/i;

const emoteImg = (e: Emote, cls = 'emote') => `<img class="${cls}" src="${esc(e.url)}" alt="${esc(e.name)}" title="${esc(e.name)}" loading="eager" decoding="async">`;

export function segmentsHtml(segments: Segment[], config: Pick<Config, 'hideLinks'>): string {
  let html = '';
  let onlyEmotes = true;
  for (const s of segments) {
    if (s.type === 'emote') {
      html += s.overlays.length ? `<span class="emote-stack">${emoteImg(s.emote)}${s.overlays.map((o) => emoteImg(o, 'emote zw')).join('')}</span>` : emoteImg(s.emote);
    } else if (s.type === 'mention') {
      html += `<span class="mention">${esc(s.text)}</span>`;
      onlyEmotes = false;
    } else {
      const text = config.hideLinks ? s.text.split(/(\s+)/).map((w) => (URL_RE.test(w) ? '[link]' : w)).join('') : s.text;
      if (text.trim()) onlyEmotes = false;
      html += esc(text);
    }
  }
  // messages that are only emotes show them bigger, as Twitch does
  return onlyEmotes && segments.some((s) => s.type === 'emote') ? `<span class="emote-only">${html}</span>` : html;
}

const EVENT_LABEL: Record<string, string> = { sub: 'New sub', resub: 'Resub', subgift: 'Gift sub', submysterygift: 'Gift subs', raid: 'Raid', announcement: 'Announcement', bitsbadgetier: 'Bits', primepaidupgrade: 'Sub', giftpaidupgrade: 'Sub' };

/** One chat line as HTML. `segments` comes from tokenize(). */
export function messageHtml(msg: ChatMessage, segments: Segment[], config: Config): string {
  const color = nameColor(msg, config);
  const cls = ['msg', msg.action ? 'action' : '', msg.event ? 'event' : '', msg.firstMessage ? 'first' : '', msg.bits ? 'cheer' : '', msg.roles.includes('broadcaster') ? 'from-broadcaster' : '', msg.roles.includes('moderator') ? 'from-mod' : ''].filter(Boolean).join(' ');
  const badges = config.badges ? badgesHtml(msg.roles) : '';
  const body = segmentsHtml(segments, config);
  const reply = msg.replyTo ? `<div class="reply">↪ ${esc(msg.replyTo)}</div>` : '';
  if (msg.event) {
    const label = EVENT_LABEL[msg.event.type] ?? 'Notice';
    return `<div class="${cls}" data-id="${esc(msg.id)}" data-user="${esc(msg.login)}" style="--name:${color}"><div class="event-head"><span class="event-tag">${esc(label)}</span> ${esc(msg.event.text)}</div>${body ? `<div class="text">${body}</div>` : ''}</div>`;
  }
  return `<div class="${cls}" data-id="${esc(msg.id)}" data-user="${esc(msg.login)}" style="--name:${color}">${reply}<span class="meta">${badges}<span class="name">${esc(msg.displayName)}</span>${msg.action ? ' ' : '<span class="colon">:</span> '}</span><span class="text">${body}</span></div>`;
}
