# Existing Game Overhauls (`PRJ-2265`–`PRJ-2279`)

All 15 existing Bounce Reel styles are covered by the shared reel-polish layer
in `src/styles/reelPolish.ts`:
- 0–2.2s phone-safe hook banner (`drawHookBanner` / `selectHookText`)
- Deterministic energy curve ramp (`computeEnergyMultiplier`)
- Floating note-name popups (`createNotePopup` / `drawNotePopups`)
- Okabe-Ito colour-blind-safe palette (`COLOUR_BLIND_SAFE_PALETTE`)
- Stakes label & hook templates per style (`STYLE_OVERHAUL_SPECS`)

| Ticket | Style ID | Stakes Label | Energy Curve |
| --- | --- | --- | --- |
| PRJ-2265 | `classic` | PERFECT LOOP | phrase-wave |
| PRJ-2266 | `ring-escape` | RINGS LEFT | climax |
| PRJ-2267 | `grow` | SIZE CHARGE | ease-in |
| PRJ-2268 | `gravity-flip` | GRAVITY | phrase-wave |
| PRJ-2269 | `multiply` | BALL COUNT | climax |
| PRJ-2270 | `spinning-polygon` | SIDES | ease-in |
| PRJ-2271 | `rainbow-paint` | PAINTED | linear |
| PRJ-2272 | `pong-duel` | MATCH SCORE | climax |
| PRJ-2273 | `bouncing-logo` | CORNER WATCH | phrase-wave |
| PRJ-2274 | `harmony` | VOICES | phrase-wave |
| PRJ-2275 | `plinko` | DROPS | linear |
| PRJ-2276 | `breaker` | WALL HP | climax |
| PRJ-2277 | `race` | LEADER | climax |
| PRJ-2278 | `marble-run` | POSITION | ease-in |
| PRJ-2279 | `merge` | MAX TIER | climax |
