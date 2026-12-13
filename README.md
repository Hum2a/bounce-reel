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
  envelope, no audio files or samples). Impact speed drives velocity.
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
- **Export**: replays the song from the start while recording canvas +
  audio via `MediaRecorder` (`canvas.captureStream` + WebAudio stream
  destination), through the last note plus a short tail, then offers a
  download. Format depends on the browser — Safari usually records MP4,
  Chrome/Edge usually WebM (newer Chrome supports MP4). Keep the tab in
  front while it records; it takes as long as the song does.

## Stack

Vite + TypeScript + React for the site chrome. Pluggable scene styles live
in `src/styles/` (registry). The bouncing-ball runtime (StyleScene loop,
Web Audio, MediaRecorder export) lives in `src/engine/bounceEngine.ts`
and stays framework-agnostic. UI motion uses adapted
[React Bits](https://reactbits.dev) components (see `REACT_BITS_CREDIT.md`).
Physics, note sequencing and MIDI flattening are pure modules with Vitest
unit tests.

## Known limitations

- Export is real-time: a 30-second song takes 30 seconds to record, and
  backgrounding the tab can stutter the recording.
- MIDI flattening is deliberately simple: one melody line, top note of
  each chord, no rests or held-note timing (bounces set the tempo).
- Very long MIDI files make very long videos; there's no trim control yet.

## V2 ideas

- Offline/faster-than-real-time export (WebCodecs) so long songs don't
  take minutes, with guaranteed MP4.
- Note-length-aware bounce timing (rests and long notes shape the rhythm).
- Multiple balls / harmony ball for chords instead of flattening.
- Custom text overlay, watermark toggle, more themes and ball skins.
- Trim/loop controls and a "first 15 seconds" export preset.
