# Good first issues

## 1. Kick chat support

Kick chat runs over a Pusher WebSocket. Add `?kick=channel` support next to Twitch, with a parser test using a recorded message.

## 2. Cheer emotes

Messages with bits contain words like `Cheer100`. Render them as an animated cheer image with the amount, using the public cheermote CDN URLs.

## 3. Pronouns

Show pronouns from the public pronouns API next to names, behind `?pronouns=1`, cached per user.

## 4. Highlight words

Add `?highlight=word1,word2` that highlights messages containing those words (case-insensitive) with an accent border.

## 5. More fonts

Let `?font=` accept any Google Font name that passes a strict allow-list pattern (letters, digits, spaces), instead of the fixed list.

## 6. Theme: neon

Add a `neon` theme with glowing name colours and a dark translucent background. Add a screenshot to the README.
