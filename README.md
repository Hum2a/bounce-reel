# Bounce Reel

A bouncing-ball melody reel maker. A ball bounces around inside a circle
under gravity in a 9:16 frame; every wall impact plays the next note of
the song, with a flash/ripple at the impact point and a trail behind the
ball. Export the full run as a 1080×1920 video ready to post.

## Run it locally

```bash
cd ~/workspace/bounce-reel
npm install
npm run dev        # then open the URL Vite prints (usually http://localhost:5173)
```

Other commands:

```bash
npm test           # Vitest unit tests (physics, sequencing, MIDI flattening)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
```

## Deploy

The production host is the Cloudflare Worker `bounce-reel` at https://bounce.humza.website. It serves `dist/` as static assets, with SPA fallback. `workers.dev` and preview URLs are off. `wrangler.worker.toml` has no account id, and the workflow never prints secret values.

**Cloudflare** — `.github/workflows/deploy-cloudflare.yml` (Actions name **Deploy**) is dispatch-only. A push does not run it. Actions → **Deploy** → **Run workflow**. It runs `npm ci`, `npm test`, `npm run build`, checks that the required secrets exist, then deploys with `wrangler deploy -c wrangler.worker.toml`.

Repository secrets:

- `CLOUDFLARE_API_TOKEN`
- `CLOUDFLARE_ACCOUNT_ID`

From a machine, after `npx wrangler login` or with those variables in the shell:

```bash
npm run build
npm run deploy
```

## What's in v1

- **Styles**: pluggable scene system (`src/styles/`). Pick a style in the
  UI or via `?style=<id>&seed=` — **Classic** (original ball-in-circle),
  **Ring Escape**, **Grow**, and **Gravity Flip**. Scenes are deterministic
  from a seed and advance only on the fixed simulation clock.
- **Stage**: canvas, 540×960 preview, exports render at 1080×1920.
  Gravity, wall collision with reflection, and energy control that eases
  the ball's speed back towards a target after each impact so it neither
  dies nor explodes.
- **Built-in tunes** (all public domain, hand-encoded): Für Elise
  (opening), Ode to Joy, Twinkle Twinkle Little Star, Canon in D
  (melody), Greensleeves.
- **MIDI upload**: `.mid` files are parsed in-browser with
  [`@tonejs/midi`](https://github.com/Tonejs/Midi). The melody track
  (highest non-percussion track) is flattened to the top note of each
  chord, so one bounce = one note. Bounces drive timing, not the MIDI
  clock.
- **Sound**: WebAudio synthesized piano-ish tone (harmonics + decay
  envelope, no samples). Impact speed drives velocity.
  Volume + mute controls. An original procedural acid-jazz / funk
  **background groove** (drums, bass, Rhodes, brass) plays while idle,
  paused, or finished; it fades out during play and is kept out of
  exported videos. Toggle it under Look & sound. Credits in
  `AUDIO_CREDITS.md`.
- **Controls**: play/pause/restart, registry-driven style gallery +
  per-style params + seed, song picker + MIDI upload, gravity, ball
  speed, bounciness, circle size, shrinking-circle toggle (circle slowly
  shrinks so bounces accelerate; resets each run), ball colour, trail
  toggle/length, background theme (Midnight dark / Paper light / Sunset
  colourful), impact flash toggle, note x of y progress.
- **Export**: deterministic offline video (1080×1920) for **every**
  registered style. `src/export/` steps the active `StyleScene` at a fixed
  1/240 s timestep, schedules each `SoundEvent` on an `OfflineAudioContext`
  at its exact sim time, paints via `scene.draw`, and encodes with WebCodecs
  via [Mediabunny](https://mediabunny.dev/). Prefers **H.264 + AAC → MP4**;
  falls back to **VP9 + Opus → WebM** when AAC is unavailable. Usually
  faster than real time. Background music stays out.

## Songs and licensing

Every built-in song has `licence` (`public-domain` | `original` |
`copyrighted`) and `safeToPost`. Public-domain melodies in
`src/public-domain-songs.ts` are hand-encoded MIDI note lists (no
recordings) and are marked safe to post. Persona 5 sequences stay in the
picker for personal use but are `safeToPost: false`.

```bash
npm run catalogue -- songs --safe-only   # JSON list for automation
npm run catalogue -- styles
npm run catalogue -- themes
```

## Persona 5 note sequences

`src/persona-songs.ts` holds 72-note melody sequences for 37 Persona 5
tracks — 24 base-game favourites plus 13 Royal / Strikers tracks. They
appear in the tune picker under **Persona 5 (personal use)** and play
through the same synth as the built-in tunes. Automation should use
`listSongs({ safeOnly: true })` so they are never picked for public posts.

No audio is stored, served or deployed. The sequences are generated
offline by `scripts/extract-notes.mjs`, which decodes the owner's local
M4A collection in Chrome/Edge (Web Audio) and tracks one melody line with
harmonic salience plus Viterbi continuity:

```bash
node scripts/extract-notes.mjs --src "C:/Users/Humza/Music/Persona 5 - Fan Favourites"
```

Extraction is automatic monophonic tracking, so the sequences approximate
each track's lead line rather than a note-for-note score. The source
recordings are copyrighted Atlus / SEGA works and stay on the owner's
machine; only the derived note numbers are committed.

## Headless / automation export

```js
const safe = window.__bounceReel.listSongs({ safeOnly: true });
const result = await window.__bounceReel.exportVideo({
  song: 'mountain-king', // or melody: { title, notes }
  style: 'grow',
  seed: 42,
  styleParams: { variant: 'ball', growth: 5 },
  onProgress: ({ phase, ratio, message }) => console.log(phase, ratio, message),
});
// result.blob / result.base64 / result.notes / result.styleId / result.seed
// result.songId / result.licence / result.safeToPost
```

Catalogue helpers: `listSongs()`, `listStyles()`, `listThemes()`.

Or `?export=1&song=cancan&style=ring-escape&seed=7`. When finished,
`document.documentElement.dataset.exportReady === '1'` and
`window.__bounceReelLastExport` holds the payload.

## Stack

Vite + TypeScript + React for the site chrome. Pluggable scene styles live
in `src/styles/` (registry). The bouncing-ball runtime lives in
`src/engine/bounceEngine.ts`; deterministic export lives in `src/export/` —
both stay framework-agnostic. UI motion uses adapted
[React Bits](https://reactbits.dev) components (see `REACT_BITS_CREDIT.md`).
Physics, sequencing, MIDI flattening, and style timelines are pure Vitest
units.

## Known limitations

- Export needs WebCodecs (H.264+AAC or VP9+Opus). No MediaRecorder fallback.
- MIDI flattening is deliberately simple: one melody line, top note of
  each chord, no rests or held-note timing (bounces set the tempo).
- Very long MIDI files make very long videos; there's no trim control yet.
- `includeBackgroundMusic: true` is rejected for now.

## V2 ideas

- Optional background music mix-in for exports when explicitly enabled.
- Note-length-aware bounce timing (rests and long notes shape the rhythm).
- Multiple balls / harmony ball for chords instead of flattening.
- Custom text overlay, watermark toggle, more themes and ball skins.
- Trim/loop controls and a "first 15 seconds" export preset.
