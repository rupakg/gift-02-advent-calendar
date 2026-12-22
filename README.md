# Advent Calendar (Gift 2)

![Advent Calendar preview](og/og.png)

Make a shareable advent calendar in one link: 12, 24, 25 or your own number of doors (1 to 31), a short message behind each, and each door opens on the receiver's own calendar date. Free, MIT licensed, provided as-is.

Part of the Playing Santa: Gifts Unwrapped series. Find every gift at the [Gifting Apps Hub](https://playing-santa-hub.vercel.app/).

Try it: [Advent Calendar](https://gift-02-advent-calendar.vercel.app/)

**The date lock is client-side.** The messages travel inside the link and each door checks the date on the receiver's device. It is a nice touch, not security: anyone can change their clock or read the link to peek. Do not put anything secret in a calendar.

## How to use

**Make a calendar**

1. Choose **How many doors** (12, 24, 25, or your own number from 1 to 31). It starts at 12.
2. Set **First door opens on**. It starts at today; door 2 opens the next day, and so on.
3. Add a **Calendar title** and, if you like, a **From** name.
4. Write **A message behind each door**. Stuck? Open **Need ideas? Ten messages to borrow**, choose a door in **Put it in**, and press **Use this**. You can edit the text afterwards.
5. Keep an eye on the link-size meter. If it warns that the link is long, shorten some messages so chat apps do not cut the link.
6. Press **Preview the calendar** to see it as the receiver will. The date lock is off in the preview; tick **Preview as receiver** and use **Pretend today is** to step through the days.
7. Press **Make my link**, then **Copy link** or **Share link**, and send it.

**Open a calendar you were sent**

1. Open the link. Doors whose date has arrived can be opened; later doors stay locked.
2. Tap a door to read its message. Come back each day for the next one.
3. Want your own? Press **Make a copy to edit**.

The date lock is a nice touch, not security: it checks the date on the receiver's device.

## Stack

Plain HTML, CSS and ES modules. No dependencies, no build step, no backend, no third-party scripts, no API keys. The calendar lives in the URL hash; the creator's draft and the receiver's opened doors are remembered in `localStorage` only (`advent.draft.v1`, `advent.opened.v1`).

## Run it

```
python3 -m http.server 9002   # then open http://localhost:9002 (ES modules need http, not file://)
npm test                      # link format, caps, URL size, dates, time zones (node:test, Node 20+)
npm run lint
npm run build                 # repo check: LICENSE, README, disclaimer, no third-party scripts, key scan
```

## Link format

```
#adv1=<base64url( UTF-8( JSON [1, title, from, "YYYY-MM-DD", [doorText, ...]] ) )>
```

- `adv1` is the version tag. Door `i` (0-based) opens on the receiver's local day `start + i`.
- Caps, enforced on encode and on decode (a hand-edited link that breaks them is rejected): 1 to 31 doors, 200 characters per door (counted as code points), 60 for the title, 40 for "from", and 6000 characters for the whole hash. The hash cap is the binding limit. A calendar of 24 doors at about 100 characters each fits; 31 doors of 200 characters does not. The app shows a link-size meter and warns above 2000 characters, because some chat apps cut long links.
- Control characters and bidirectional override marks are stripped. All user text is rendered with `textContent`, never `innerHTML`.

## Date logic

Days are compared as UTC day numbers built from the receiver's local year, month and day, so daylight-saving changes, leap days and month or year boundaries cannot move a door. Before the start date every door is locked; after the last door's day all are open.

## Suggested messages

The creator view lists ten ready-made messages (`suggestions.js`). "Use this" puts one into the door chosen in the "Put it in" list: the next empty door by default, or any door (which replaces its message). The text is a normal door message afterwards, so it can be edited and counts toward the same caps.

## Creator preview

"Preview the calendar" opens the calendar with the date lock off. Tick "Preview as receiver" to apply the real lock, and use "Pretend today is" to step through the days. Preview state is not stored in the link.

## Tests

`tests/calendar.test.mjs`: round trips (ASCII, accents, CJK, emoji, newlines, script-like text), a hand-checked known vector, tampered and invalid hashes, caps, URL-size boundaries and worst cases, leap and non-leap years, century rule, month and year rollover. `tests/suggestions.test.mjs` checks the ten messages against the caps and the target-door logic. `tests/timezone.test.mjs` re-runs the unlock checks in child processes under eight `TZ` settings (including UTC+14 and UTC-11), at 23:59:59 and 00:00:00, across DST changes and leap days.

## Files

- `calendar.js` pure logic (no DOM); `suggestions.js` the ten messages and target-door logic; `art.js` SVG builders; `app.js` UI wiring; `styles.css`
- `shell.js`, `share.js`, `series-config.*`, `tokens/`, `scripts/` come from the plain template (do not edit)
- `og/og.png` original Open Graph image (1200 x 630); its OG tags point at https://gift-02-advent-calendar.vercel.app/

## Attributions

All graphics (garland, star, lock, door art, Open Graph image) are original inline SVG or generated art; no third-party fonts, images or code. System fonts only.

## License

MIT, see `LICENSE`. Hosting: Vercel (`*.vercel.app`).
