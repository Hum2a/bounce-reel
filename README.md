<div align="center">

<img src="public/favicon.svg" width="88" alt="Bounce Reel" />

<h1>Bounce Reel</h1>

<p><b>Every wall hit plays the next note.</b><br />
A melody goes in. A ball bounces around a 9:16 stage. Every impact plays the
next note, with a flash, a ripple and a trail behind the ball. Export the run
as a 1080&times;1920 vertical video ready for Shorts, Reels and TikTok.</p>

[![Live demo](https://img.shields.io/badge/live_demo-bounce.humza.website-e8ff47?style=for-the-badge&labelColor=0b0d10)](https://bounce.humza.website)
[![React](https://img.shields.io/badge/React-19-7cf0ff?style=for-the-badge&labelColor=0b0d10&logo=react&logoColor=7cf0ff)](#stack)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&labelColor=0b0d10&logo=typescript&logoColor=3178c6)](#stack)
[![Vite](https://img.shields.io/badge/Vite-6-646cff?style=for-the-badge&labelColor=0b0d10&logo=vite&logoColor=646cff)](#stack)
[![Tests](https://img.shields.io/badge/tests-120_passing-3dffc0?style=for-the-badge&labelColor=0b0d10)](#stack)

[**Play with it**](https://bounce.humza.website) &nbsp;·&nbsp;
[Styles](#styles) &nbsp;·&nbsp;
[Run locally](#run-it-locally) &nbsp;·&nbsp;
[Export API](#headless--automation-export) &nbsp;·&nbsp;
[Agents](AGENTS.md) &nbsp;·&nbsp;
[Persona 5 tunes](#persona-5-note-sequences)

</div>

<p align="center">
  <img src="docs/screenshots/studio.png" width="72%" alt="Bounce Reel studio on desktop: a 9:16 preview stage beside the style gallery" />
  &nbsp;
  <img src="docs/screenshots/mobile.png" width="23%" alt="Bounce Reel on a phone: the stage fills the screen" />
</p>

## How it works

1. **Pick a tune.** Dozens of hand-encoded public-domain melodies (classical,
   folk, and Christmas carols), 37 transcribed Persona 5 tracks, or drop in any
   `.mid` file. Chords are flattened to their top note so one bounce always plays
   one note.
2. **Let it bounce.** The ball runs under gravity inside a circle (or one of 15
   other scenes). Each wall hit plays the next note — bounces set the tempo,
   never the file.
3. **Export the run.** A deterministic offline render repaints the whole run at
   1080×1920 and encodes it with sound. Usually faster than real time.

## Styles

Fifteen pluggable scenes, all driven by the same note sequencer. Pick one in the
UI or deep-link with `?style=<id>&seed=<number>`. Each one is a real simulation,
not a canned animation.

<table>
  <tr>
    <td align="center" width="20%">
      <img src="docs/styles/classic.png" alt="Classic style" width="100%" /><br />
      <sub><b>Classic</b><br />One ball in a circle.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/ring-escape.png" alt="Ring Escape style" width="100%" /><br />
      <sub><b>Ring Escape</b><br />Slip through spinning rings.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/grow.png" alt="Grow style" width="100%" /><br />
      <sub><b>Grow</b><br />Every bounce gets bigger.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/gravity-flip.png" alt="Gravity Flip style" width="100%" /><br />
      <sub><b>Gravity Flip</b><br />Gravity turns on a schedule.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/multiply.png" alt="Multiply style" width="100%" /><br />
      <sub><b>Multiply</b><br />Every bounce spawns a ball.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="20%">
      <img src="docs/styles/spinning-polygon.png" alt="Spinning Polygon style" width="100%" /><br />
      <sub><b>Spinning Polygon</b><br />Hypnotic rotating edges.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/rainbow-paint.png" alt="Rainbow Paint style" width="100%" /><br />
      <sub><b>Rainbow Paint</b><br />Paint the arena as you go.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/pong-duel.png" alt="Pong Duel style" width="100%" /><br />
      <sub><b>Pong Duel</b><br />Two paddles rally.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/bouncing-logo.png" alt="Bouncing Logo style" width="100%" /><br />
      <sub><b>Bouncing Logo</b><br />Wait for the corner hit.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/harmony.png" alt="Harmony style" width="100%" /><br />
      <sub><b>Harmony</b><br />Four voices, one melody.</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="20%">
      <img src="docs/styles/plinko.png" alt="Plinko style" width="100%" /><br />
      <sub><b>Plinko</b><br />Pegs cascade into bins.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/breaker.png" alt="Breaker style" width="100%" /><br />
      <sub><b>Breaker</b><br />Chip the wall and escape.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/race.png" alt="Race style" width="100%" /><br />
      <sub><b>Race</b><br />First ball to the finish wins.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/marble-run.png" alt="Marble Run style" width="100%" /><br />
      <sub><b>Marble Run</b><br />Ramps, pegs and spinners.</sub>
    </td>
    <td align="center" width="20%">
      <img src="docs/styles/merge.png" alt="Merge style" width="100%" /><br />
      <sub><b>Merge</b><br />Fuse balls into bigger tiers.</sub>
    </td>
  </tr>
</table>

## Features

- **Stage** — canvas preview at 540×960, exports at 1080×1920. Gravity, wall
  reflection, and an energy controller that eases ball speed back to a target
  after each impact, so a run neither stalls nor explodes.
- **Sound** — a synthesized piano-ish tone (harmonics + decay envelope, no
  samples). Impact speed drives velocity. Plus an original procedural
  acid-jazz / funk **background groove** that plays while idle and stays out of
  exports. See [`AUDIO_CREDITS.md`](AUDIO_CREDITS.md).
- **Hear a tune first** — the **Hear it** button in the Song deck plays the
  selected tune's notes at the tempo they were transcribed at, so you can judge
  a melody before bouncing it. It ducks the groove while it plays.
- **MIDI upload** — `.mid` files are parsed in-browser with
  [`@tonejs/midi`](https://github.com/Tonejs/Midi). The melody track (highest
  non-percussion track) is flattened to the top note of each chord.
- **Controls** — play / pause / restart, style gallery, per-style params, seed,
  gravity, ball speed, bounciness, circle size, shrinking circle, ball colour,
  trail toggle + length, four themes (Midnight / Paper / Sunset / Christmas), impact flash,
  and note *x* of *y* progress.
- **Export** — WebCodecs via [Mediabunny](https://mediabunny.dev/). Prefers
  **H.264 + AAC → MP4**, falls back to **VP9 + Opus → WebM**. The whole run is
  re-simulated at a fixed 1/240 s step and its notes scheduled on an
  `OfflineAudioContext`, so the video is frame-exact and repeatable.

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

`src/persona-songs.ts` holds 72-note melody sequences for 37 Persona 5 tracks —
24 base-game favourites plus 13 Royal / Strikers tracks. They appear in the tune
picker under **Persona 5 (personal use)** and play through the same synth as the
built-in tunes. Each carries the onset and length of every note, so **Hear it**
replays the original rhythm. Automation should use `listSongs({ safeOnly: true })`
so they are never picked for public posts.

No audio is stored, served or deployed. The sequences are generated offline by
[`scripts/extract-notes.mjs`](scripts/extract-notes.mjs), which decodes the
owner's local M4A collection in Chrome/Edge (Web Audio) and tracks one melody
line with harmonic salience plus Viterbi continuity:

```bash
node scripts/extract-notes.mjs --src "C:/Users/Humza/Music/Persona 5 - Fan Favourites"
```

Extraction is automatic monophonic tracking, so the sequences approximate each
track's lead line rather than a note-for-note score. The source recordings are
copyrighted Atlus / SEGA works and stay on the owner's machine; only the derived
note numbers are committed.

## Run it locally

```bash
git clone https://github.com/Hum2a/bounce-reel.git
cd bounce-reel
npm install
npm run dev        # then open the URL Vite prints (usually http://localhost:5173)
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with HMR |
| `npm test` | Vitest units: physics, sequencing, MIDI flattening, style timelines, auditions |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run export` | Headless Playwright export to a video file (starts preview for you) |
| `npm run deploy` | `wrangler deploy` the worker + `dist/` assets |

## Deploy

Production is the Cloudflare Worker `bounce-reel` at
<https://bounce.humza.website>. It serves `dist/` as static assets with SPA
fallback; `workers.dev` and preview URLs are off. `wrangler.worker.toml` carries
no account id, and the workflow never prints secret values.

**Cloudflare** — [`.github/workflows/deploy-cloudflare.yml`](.github/workflows/deploy-cloudflare.yml)
(Actions name **Deploy**) is dispatch-only; a push does not run it. Actions →
**Deploy** → **Run workflow**. It runs `npm ci`, `npm test`, `npm run build`,
checks the secrets exist, then deploys with `wrangler deploy -c wrangler.worker.toml`.

Repository secrets: `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

From a machine, after `npx wrangler login` or with those variables exported:

```bash
npm run build
npm run deploy
```

## Headless / automation export

Full agent guide (styles, URL params, CLI, job specs, progress/errors, licensing):
[`AGENTS.md`](AGENTS.md).

### CLI (`npm run export`)

Agents can export a Short without opening a browser or starting a server by hand.
The script builds `dist/` if needed, starts `vite preview` on a free port (or uses
`--url`), drives headless Chromium, and writes the video to `--out`.

```bash
npm run export -- --style plinko --seed 42 --song ode-to-joy --out out/plinko.mp4
npm run export -- --style grow --seed 7 --midi melody.mid --theme sunset --out out/grow.mp4
npm run export -- --style classic --midi melody.mid --title "My Riff" --composer "Ada" --out out/riff.mp4
npm run export -- --style classic --notes '[60,64,67,72]' --title Probe --out probe.mp4 --json
npm run export -- --jobs jobs.json --concurrency 2
```

`--midi` is parsed in Node with the same flattening as the UI upload (shared
`src/midi.ts`). Use `--title` / `--composer` to set the on-video captions
explicitly (otherwise MIDI metadata / the file name is used — never a fake
"Uploaded MIDI" line).

Useful flags: `--style`, `--seed`, `--song`, `--midi`, `--notes`, `--title`,
`--composer`, `--theme`, `--format` (`mp4` default, or `auto`), `--shrink`,
`--style-params`, physics overrides (`--gravity`, `--speed`, …), `--out`,
`--url`, `--json` (prints filename, mimeType, format, duration, styleId, seed,
codecs). On bad input the process exits non-zero with a message on stderr.
Output defaults to MP4 (H.264 + AAC), including on Linux (WASM AAC polyfill when
the browser lacks native AAC; the CLI remuxes via ffmpeg if needed).

### Batch job spec (`--jobs`)

For many Shorts (or to reproduce a set later), describe exports in JSON and run
them in one CLI invocation. Schema:
[`docs/export-job.schema.json`](docs/export-job.schema.json).

```json
{
  "version": 1,
  "defaults": { "theme": "dark", "format": "mp4" },
  "jobs": [
    { "id": "mon", "style": "plinko", "seed": 42, "song": "ode-to-joy", "out": "out/mon.mp4" },
    { "id": "tue", "style": "merge", "seed": 9, "notes": [60, 64, 67], "title": "Probe", "styleParams": { "tierCount": 5 }, "out": "out/tue.mp4" },
    { "id": "wed", "style": "classic", "seed": 1, "midi": "tunes/riff.mid", "title": "Riff", "composer": "Ada", "out": "out/wed.mp4" }
  ]
}
```

`npm run export -- --jobs jobs.json [--concurrency 1] [--results path]`. Paths in
the file are relative to the jobs file. Per-job / `defaults.format` is `mp4` or
`auto` (default `mp4`). The batch writes each video plus a `results.json`
summary (per-job status, file, duration, format, codecs, error). One failing job
does not abort the rest; the process exit code is non-zero if any failed. The
same spec with the same seeds is deterministic — re-running produces the same
videos.

### In-page API

```js
const safe = window.__bounceReel.listSongs({ safeOnly: true });
const result = await window.__bounceReel.exportVideo({
  song: 'mountain-king', // or melody: { title, notes } or midiBase64 + optional title/composer
  style: 'grow',
  seed: 42,
  styleParams: { variant: 'ball', growth: 5 },
  timeoutMs: 120_000, // optional; aborts with a TimeoutError
  onProgress: ({ phase, ratio, message }) => console.log(phase, ratio, message),
});
// result.blob / result.base64 / result.notes / result.styleId / result.seed
// result.songId / result.licence / result.safeToPost
```

Pass a `.mid` file as `midiBase64` (standard base64) when calling the hook
directly; use optional `title` / `composer` to override captions. Batch jobs use
a `midi` file path instead (see the schema) — the CLI parses that path in Node.

Catalogue helpers: `listSongs()`, `listStyles()`, `listThemes()`.

**Progress without a callback.** Every export also mirrors the latest progress to
`window.__bounceReelProgress` (`{ phase, ratio, frame, frameCount, message }`) and
dispatches a `bouncereel:progress` `CustomEvent` (same payload on `event.detail`).
Agents can poll the global or `addEventListener('bouncereel:progress', …)`.

**Cancel.** Call `window.__bounceReel.cancelExport()` to abort an in-flight
export (same as the UI Cancel button). Starting a second export while one is
running rejects with `An export is already in progress…`.

**Strict ids on automation.** `exportVideo` and `?export=1` reject unknown
`style` / `theme` / `song` ids and invalid `styleParams` keys or ranges with a
clear message, e.g. `Unknown style 'nope'. Valid: classic, ring-escape, …`.
`song` is only checked when you pass a catalogue id — `melody` / `midiBase64`
(and CLI `--midi`) are fine without one. Normal browsing still falls back to
defaults for typos in the URL.

Or deep-link it: `?export=1&song=cancan&style=ring-escape&seed=7`
(optional `&timeoutMs=120000`). When the render finishes,
`document.documentElement.dataset.exportReady === '1'` and
`window.__bounceReelLastExport` holds the payload. On failure,
`dataset.exportReady === 'error'` and `window.__bounceReelLastError` is
`{ message, name }` so an agent can read what went wrong.

## Stack

Vite + TypeScript + React for the site chrome. Pluggable scenes live in
[`src/styles/`](src/styles) behind a registry; the runtime is
[`src/engine/bounceEngine.ts`](src/engine/bounceEngine.ts) and the deterministic
renderer is [`src/export/`](src/export) — both framework-agnostic. UI motion uses
adapted [React Bits](https://reactbits.dev) components (see
[`REACT_BITS_CREDIT.md`](REACT_BITS_CREDIT.md)). Physics, sequencing, MIDI
flattening, auditions and style timelines are pure Vitest units.

## Known limitations

- Export targets MP4 (H.264+AAC) by default; `format: 'auto'` can fall back to
  VP9/AV1+Opus WebM. There is no MediaRecorder fallback.
- MIDI flattening is deliberately simple: one melody line, top note of each
  chord, no rests or held-note timing — bounces set the tempo.
- Very long MIDI files make very long videos; there is no trim control yet.
- `includeBackgroundMusic: true` is rejected for now.

## V2 ideas

- Optional background-music mix-in for exports when explicitly enabled.
- Note-length-aware bounce timing (rests and long notes shape the rhythm).
- Multiple balls / harmony ball for chords instead of flattening.
- Custom text overlay, watermark toggle, more themes and ball skins.
- Trim / loop controls and a "first 15 seconds" export preset.

<div align="center">
<sub>Bounce-melody piano and background groove are synthesized live in the browser — no samples, no bundled audio.
<a href="AUDIO_CREDITS.md">Audio credits</a> &nbsp;·&nbsp; <a href="REACT_BITS_CREDIT.md">React Bits credits</a></sub>
</div>
