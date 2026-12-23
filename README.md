> **Note:** This project is no longer actively developed. The code and releases stay available.

# stream-chat-overlay

[![CI](https://github.com/z00mggwp/stream-chat-overlay/actions/workflows/ci.yml/badge.svg)](https://github.com/z00mggwp/stream-chat-overlay/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A free Twitch chat overlay for OBS. **[Make your link →](https://z00mggwp.github.io/stream-chat-overlay/)**

- 7TV (including zero-width emotes), BetterTTV and FrankerFaceZ emotes, global and channel
- Five styles: dark cards, bubbles, clear text, compact, light
- Hides bots (a built-in list plus your channel's BetterTTV bots) and `!commands`
- Banned users' messages and deleted messages disappear from the overlay too
- Sub, resub, gift and raid notices, replies, `/me`, first-time chatters
- Name colours that stay readable on dark and light backgrounds
- No login, no account, no API key: it reads chat anonymously like any viewer

## Use it

1. Open the [link builder](https://z00mggwp.github.io/stream-chat-overlay/), type your channel, pick a style.
2. **Copy link**.
3. In OBS: **Sources → + → Browser**, paste the link, size **450 × 800**.

### URL options

| Param | Default | |
| --- | --- | --- |
| `channel` | — | your Twitch channel (required) |
| `theme` | `dark` | `dark`, `bubble`, `clear`, `compact`, `light` |
| `size` | `22` | text size in px |
| `font` | `Inter` | `Inter`, `Roboto`, `Poppins`, `Nunito`, `Barlow`, `Rubik`, `Press Start 2P`, `Comic Neue`, `JetBrains Mono`, `system-ui` |
| `fade` | `0` | hide messages after N seconds (0 = never) |
| `max` | `30` | most messages on screen |
| `emotes` | `7tv,bttv,ffz` | providers, or `none` |
| `badges` | `1` | role badges |
| `events` | `1` | sub/raid notices |
| `bots` | `0` | `1` shows bot messages |
| `commands` | `0` | `1` shows `!commands` |
| `links` | `1` | `0` replaces links with `[link]` |
| `hide` | — | comma-separated users to hide |
| `direction` | `up` | `down` puts the newest message on top |
| `animation` | `slide` | `slide`, `fade`, `pop`, `none` |
| `color` | — | name colour for users who never picked one (hex) |

## Develop

```sh
npm install
npm run check     # lint + typecheck + tests
npm run build     # writes site/overlay.js
python -m http.server 8080 --directory site
# open http://localhost:8080/overlay.html?channel=yourchannel
```

Add `&demo=1` to see sample messages without a live channel.

## License

MIT
