# AGENTS.md — Bounce Reel for automation

Guide for AI agents and scripts that drive Bounce Reel. Prefer the CLI for batch
work; use `window.__bounceReel` when you already have a browser page. Examples
match the code on `main`.

## Repo rules

- **PRs only** — do not push straight to `main`.
- **No secrets** in source, comments, or logs (`CLOUDFLARE_*` live in GitHub
  Actions secrets only).
- **Deploy only** via the manual GitHub Actions workflow named **Deploy**
  (`.github/workflows/deploy-cloudflare.yml`, `workflow_dispatch`). Run it only
  when the owner explicitly asks. A push does not deploy.

## Setup

```bash
npm install
npm run dev      # Vite — usually http://localhost:5173
npm test         # Vitest
npm run build    # tsc --noEmit && vite build → dist/
npm run preview        # serve dist/
npm run export         # headless Playwright export (see below)
npm run validate:songs # validate catalogue & safeToPost invariants
npm run score:seeds    # rank seeds by hook, density, dead air & payoff
npm run mcp            # start live stdio MCP server for bots
npm run probe          # ffprobe 60fps/codec verifier for output MP4s
```

## Music licence (factual)

Every catalogue song has:

| Field | Values |
| --- | --- |
| `licence` | `public-domain` \| `original` \| `copyrighted` |
| `safeToPost` | `true` only when safe for public Shorts / Reels / TikTok |

Public-domain melodies live in `src/public-domain-songs.ts` (`safeToPost: true`).
Persona 5 sequences in `src/persona-songs.ts` are `licence: 'copyrighted'`,
`rightsHolder: 'Atlus / SEGA'`, `safeToPost: false` (personal use in the picker).
For public posts, filter with `listSongs({ safeOnly: true })` or
`npm run catalogue -- songs --safe-only`. Uploaded / custom MIDI is tagged
`licence: 'original'` by the export path unless you override captions only.

## List styles, themes, songs

```bash
npm run catalogue -- styles
npm run catalogue -- themes
npm run catalogue -- songs --safe-only
```

Or in-page: `window.__bounceReel.listStyles()`, `.listThemes()`,
`.listSongs({ safeOnly: true })`.

Style modules live under `src/styles/` (registry: `src/styles/registry.ts`).
Export pipeline: `src/export/`. Runtime + hook: `src/engine/bounceEngine.ts`.

## Themes

`dark` | `light` | `sunset` | `christmas` (UI labels: Midnight, Paper, Sunset, Christmas).

## Styles (15) and params

Ids are exact; unknown ids fail on automation (see [Strict validation](#strict-validation)).

| id | Title | `styleParams` |
| --- | --- | --- |
| `classic` | Classic | `background` theme\|runner (theme); `runnerSpeed` 0.25..2.5 (1); `runnerTint` 0..1.5 (1) — runner is an original procedural endless-runner world behind a transparent colour layer |
| `ring-escape` | Ring Escape | `ringCount` 1..3 (2); `gapWidth` 18..70 (28); `gapsPerRing` 1..3 (1); `spinSpeed` 0.2..2.4 (1.05); `growGap` toggle (false) |
| `grow` | Grow | `variant` ball\|circle\|both (ball); `growth` 1..12 (4); `maxSize` 40..180 (140); `hueShift` 8..60 (28); `burstAtMax` toggle (true) |
| `gravity-flip` | Gravity Flip | `flipTrigger` impacts\|time\|impact (impacts); `flipEvery` 1..12 (4); `flipAngle` 90\|180 (`'90'`); `showIndicator` toggle (true) |
| `multiply` | Multiply | `spawnOnWall` toggle (true); `spawnOnBall` toggle (false); `maxBalls` 8..256 (64); `ballSize` 8..28 (14); `noteThrottleMs` 0..80 (30); `harmony` toggle (true) |
| `spinning-polygon` | Spinning Polygon | `sides` 3..12 (6); `rotationSpeed` 0.15..2.2 (0.75); `useGravity` toggle (true); `addSideEvery` 0..24 (0); `edgeHues` toggle (true) |
| `rainbow-paint` | Rainbow Paint | `paintMode` trail\|sectors\|splats (trail); `brushWidth` 8..48 (22); `hueStep` 8..60 (24); `targetFill` 40..100 (85); `endWhenFilled` toggle (true) |
| `pong-duel` | Pong Duel | `paddleSpeed` 200..900 (480); `aiError` 0..80 (28); `speedUp` 0..40 (12); `targetScore` 3..15 (7); `retroPalette` toggle (true) |
| `bouncing-logo` | Bouncing Logo | `text` (BOUNCE); `speed` 120..520 (260); `angle` 15..75 (32); `hueStep` 20..90 (47); `cornerTolerance` 2..18 (8); `trail` toggle (true) |
| `harmony` | Harmony | `ballCount` 2..6 (4); `container` circle\|hexagon\|octagon (circle); `ballCollisions` toggle (true); `voiceMode` melody-harmony-bass\|all-melody\|thirds (melody-harmony-bass); `trail` toggle (true) |
| `plinko` | Plinko | `rows` 5..12 (8); `pegSpacing` 36..70 (48); `ballsPerDrop` 1..3 (1); `dropInterval` 0.4..2.5 (1); `noteMode` melody\|scale (melody); `pegRestitution` 0.4..0.95 (0.72) |
| `breaker` | Breaker | `wallHp` 2..12 (5); `damageMode` fixed\|speed (speed); `segmentCount` 6..16 (10); `nestedWalls` 1..2 (1); `material` wood\|glass\|stone (glass) |
| `race` | Race | `racerCount` 2..4 (2); `variant` pegs\|rings (pegs); `nameA`/`nameB` text; `colourA`/`colourB` color; `speedSpread` 0..0.25 (0.08) |
| `marble-run` | Marble Run | `marbleCount` 2..6 (4); `courseLength` 2..5 (3); `obstacleDensity` 0.4..1.2 (0.8); `cameraMode` follow-leader\|follow-pack (follow-leader); `noteSource` leader\|all (leader) |
| `merge` | Merge | `dropInterval` 0.35..2 (0.85); `tierCount` 4..8 (6); `bowlSize` 0.7..1 (0.92); `gravityScale` 0.5..1.5 (1); `showLabels` toggle (true) |

Defaults in parentheses. Same `style` + `seed` + params → same video (deterministic offline render at 1080×1920).

## URL params

| Param | Effect |
| --- | --- |
| `style` | Style id (lenient on normal loads; **strict** with `export=1`) |
| `seed` | Random seed |
| `theme` | `dark` \| `light` \| `sunset` \| `christmas` |
| `song` | Catalogue song id |
| `shrink=1` | Shrinking circle |
| `play=1` | Start playing on load |
| `export=1` | Auto-run export (see below) |
| `title` | With `export=1`, treat current notes as a custom melody with this title |
| `timeoutMs` | With `export=1`, abort after N ms |

Example: `/?export=1&song=cancan&style=ring-escape&seed=7&timeoutMs=120000`

## CLI (`npm run export`)

`scripts/export.mjs` builds `dist/` if needed, starts `vite preview` (or uses
`--url`), drives Chromium, calls `exportVideo`, writes `--out`, and writes an
upload sidecar `<out>.json`.

```bash
npm run export -- --style plinko --seed 42 --song ode-to-joy --out out/plinko.mp4
npm run export -- --style grow --seed 7 --midi melody.mid --title "Riff" --composer "Ada" --out out/grow.mp4
npm run export -- --style classic --notes '[60,64,67]' --title Probe --out probe.mp4 --json
npm run export -- --jobs jobs.json --concurrency 2
```

### Flags

| Flag | Notes |
| --- | --- |
| `--out <path>` | Required for single export (prefer `.mp4`) |
| `--jobs <file>` | Batch JSON (schema: `docs/export-job.schema.json`) |
| `--concurrency <n>` | Parallel jobs (default 1); one failure does not abort siblings |
| `--results <path>` | Batch `results.json` path (default: next to jobs file) |
| `--song <id>` | Catalogue id |
| `--midi <file>` | Local `.mid` (Node parse; same flattening as UI upload) |
| `--notes <json>` | MIDI number array; requires `--title` |
| `--title` / `--composer` | On-video captions (`--notes` requires title; MIDI overrides optional) |
| `--style` / `--seed` / `--theme` | As above |
| `--format mp4\|auto` | Default **`mp4`** (H.264+AAC). `auto` may yield WebM |
| `--shrink` | Shrinking circle |
| `--style-params <json>` | Per-style params object |
| `--gravity` `--speed` `--bounciness` `--circle-size` | Physics |
| `--ball-colour` `--trail` / `--no-trail` `--trail-length` `--flash` / `--no-flash` `--volume` | Look / audio |
| `--url <url>` | Use an already-running site |
| `--json` | Print metadata JSON to stdout |

Song sources are mutually exclusive: `--song` | `--midi` | `--notes`.

### Batch jobs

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

Paths are relative to the jobs file. Exit code is non-zero if any job failed.
`results.json` lists per-job `status`, `file`, `sidecar`, `duration`, `format`,
`codecs`, `error`.

### Output formats

- Default **`mp4`**: H.264 + AAC. The CLI remuxes/transcodes with **ffmpeg** when
  the browser produces WebM or non-H.264/AAC.
- **`auto`**: browser best encoder (may be VP9/AV1 + Opus WebM).
- Manual convert if you already have WebM:

```bash
ffmpeg -y -i in.webm -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart out.mp4
```

### Upload sidecar (`<out>.json`)

Every successful CLI export writes `upload` metadata next to the video
(`out/foo.mp4` → `out/foo.json`):

```json
{
  "song": { "id": "ode-to-joy", "title": "…", "composer": "…", "licence": "public-domain", "safeToPost": true },
  "style": { "id": "plinko", "title": "Plinko" },
  "seed": 42,
  "duration": 12.3,
  "codecs": { "video": "avc", "audio": "aac" },
  "suggested": {
    "title": "… #shorts",
    "description": "…",
    "hashtags": ["#shorts", "#satisfying", "#bouncyball", "#music"]
  }
}
```

The same `upload` object is on `exportVideo`’s return value.

## In-page API (`window.__bounceReel`)

### Types (from `src/engine/bounceEngine.ts`)

```ts
interface AutomationExportRequest {
  style?: string;
  seed?: number;
  song?: string;                 // catalogue id
  melody?: { title: string; composer?: string; notes: number[] };
  midiBase64?: string;           // standard base64 .mid; exclusive with song/melody
  title?: string;                // caption override for midiBase64
  composer?: string;             // caption override (empty clears)
  styleParams?: Record<string, unknown>;
  gravity?: number; speed?: number; bounciness?: number; circleSize?: number;
  shrinking?: boolean; theme?: string; ballColour?: string;
  trail?: boolean; trailLength?: number; flash?: boolean; volume?: number;
  format?: 'mp4' | 'auto';     // default mp4
  timeoutMs?: number;            // abort; also cancelExport()
  onProgress?: (p: ExportProgress) => void;
  includeBackgroundMusic?: boolean; // currently rejected if true
}

interface ExportProgress {
  phase: 'simulate' | 'audio' | 'video' | 'mux' | 'done';
  ratio: number;
  frame?: number;
  frameCount?: number;
  message: string;
}

// Response includes: blob, base64, objectUrl, filename, mimeType, width, height,
// fps, duration, videoCodec, audioCodec, format, styleId, seed, songId,
// songTitle, licence, safeToPost, upload, notes[]
```

Helpers: `listSongs`, `listStyles`, `listThemes`, `cancelExport`.

### Playwright example

```js
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => typeof window.__bounceReel?.exportVideo === 'function');

page.on('console', () => {}); // optional
await page.evaluate(() => {
  window.addEventListener('bouncereel:progress', (e) => {
    console.log(e.detail.phase, e.detail.ratio, e.detail.message);
  });
});

const result = await page.evaluate(async () => {
  const safe = window.__bounceReel.listSongs({ safeOnly: true });
  const out = await window.__bounceReel.exportVideo({
    song: safe[0].id,
    style: 'grow',
    seed: 42,
    styleParams: { variant: 'ball', growth: 5 },
    format: 'mp4',
    timeoutMs: 120_000,
  });
  return {
    mimeType: out.mimeType,
    duration: out.duration,
    styleId: out.styleId,
    seed: out.seed,
    licence: out.licence,
    safeToPost: out.safeToPost,
    upload: out.upload,
    base64: out.base64,
  };
});
```

Pass MIDI as `midiBase64` (standard base64) with optional `title` / `composer`.
Do not start a second export while one is running — it rejects with
`An export is already in progress…`. Call `cancelExport()` to abort.

### Progress and errors

- `window.__bounceReelProgress` — latest `{ phase, ratio, frame, frameCount, message }`
- `bouncereel:progress` — `CustomEvent` with the same payload on `event.detail`
- `window.__bounceReel.cancelExport()` — abort in-flight export

### `?export=1` URL mode

When the page loads with `export=1`, the engine runs a strict export and sets:

| Outcome | Signal |
| --- | --- |
| Success | `document.documentElement.dataset.exportReady === '1'` and `window.__bounceReelLastExport` |
| Failure | `dataset.exportReady === 'error'` and `window.__bounceReelLastError = { message, name }` |

### Strict validation

`exportVideo` and `?export=1` reject unknown **style**, **theme**, **song** ids
and invalid **styleParams** (unknown keys / out of range / wrong type). Example
messages:

```text
Unknown style 'nope'. Valid: classic, ring-escape, grow, …
Unknown theme 'neon'. Valid: dark, light, sunset, christmas
Unknown song 'plinkoo'. Valid: fur-elise, ode-to-joy, …
Unknown styleParam 'notARealParam' for style 'grow'. Valid keys for 'grow': variant, growth, …
styleParams.growth out of range for style 'grow': got 999, expected 1..12.
```

`song` is validated only when you pass a catalogue id — `melody` / `midiBase64`
(and CLI `--midi` / `--notes`) need no song id. Normal browsing still falls back
to defaults for typos in the URL.
