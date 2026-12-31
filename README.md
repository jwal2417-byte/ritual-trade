# Ritual Trade

**Trade your rules, not your mood — now with market pulse.**

Ritual is an offline-first trading discipline journal. Write your rules, rehearse them each market day, run The Gate before you click, and log every trade in R. It keeps everything on your device — no account, no broker link, no server.

## Play

- **Online:** https://jwal2417-byte.github.io/ritual-trade/
- **Locally:** `npm install && npm run dev`

## Install

This is a Progressive Web App. On most phones and desktops:

- **Chrome / Edge / Android:** tap the **Install** icon in the address bar
- **Safari on iOS:** tap **Share → Add to Home Screen**
- **Firefox:** menu → **Install**

Once installed, it runs offline without a browser frame.

## What's new

- **Market pulse** — high / medium / low impact events, search by currency, save a daily brief, and see the next scheduled move.
- **Chart access** — add your symbols once; open a chart or paste your own broker/charting URL per symbol.
- **Offline snapshots** — the last fetched calendar is saved on your device.
- **Smart companion** — the Orb now answers "why", "advice", "forecast", and "summary" from your local data.
- **Living mini-orbs** — checklist items breathe, react and celebrate as you complete them.

## Core flow

1. **Rules** — write your edge in your own words.
2. **Rehearse** — swipe through them daily.
3. **The Gate** — grade a setup before you trade.
4. **Breathe** — ride out the urge with a cooldown.
5. **Log** — record the result in R, the plan, and the mood.
6. **Review** — stats, ghost trader, Trader DNA, and weekly Wrapped.

## Project files

| File | Purpose |
|---|---|
| `index.html` | Main entry + PWA registration |
| `src/App.tsx` | Routing, theme, launch bookkeeping |
| `src/screens/` | Today, Playbook, Journal, Stats, Settings, SignIn |
| `src/components/` | Orb, rings, sheets, charts, command palette |
| `src/lib/` | Protocol logic, store, analysis, stats |
| `public/manifest.webmanifest` | PWA metadata |
| `public/sw.js` | Offline cache |
| `public/icons/` | App icons |

## License

MIT
