# Audio credits

Bounce Reel's bounce-melody piano and its background groove are both
**original, synthesized live in the browser** with the Web Audio API.
The app loads no samples, no third-party loops, and no Atlus / Persona
(or other game) assets, transcriptions, or soundfonts.

Separately, the repository ships a fan-curated Persona 5 **reference
library** in `public/music/`. It is copyrighted, is never loaded by the
app, and is never included in exports — see below.

| What | File / module | Title | Composer / author | Source | Licence | Obtained |
| --- | --- | --- | --- | --- | --- | --- |
| Bounce-melody piano | `src/audio.ts` (`PianoSynth`) | — (live synth) | Bounce Reel | Original synthesis for this project | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |
| Background groove + finish sting | `src/music.ts` (`BackgroundMusic`) | Neon Curb Groove (working title; UI does not show a Persona-related name) | Bounce Reel / SlopBot | Original procedural composition: drums, slap-style bass, Rhodes chords, brass stabs written for Bounce Reel in an acid-jazz / funk genre feel. No MIDI imports, no samples. | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |

## Reference library — not app audio

`public/music/` holds 37 Persona 5 recordings (Atlus / SEGA) supplied by
the repository owner as reel source material: 24 base-game favourites in
the root and 13 Royal / Strikers tracks under `P5R & P5S/`. They are
committed for personal use only.

- The engine, the live synth and the procedural groove never read these
  files, and exports never mix them in.
- They are **not** covered by the original-work statement above and are
  **not** safe to publish: including them in a TikTok / Reels / Shorts
  export can trigger copyright claims or takedowns.
- Do not redistribute them commercially. See `public/music/README.md` and
  `public/music/manifest.json` for paths, titles and durations.

## Why this is original (and safe for Shorts / Reels / TikTok)

- Melodies, bass lines, brass rhythms and drum patterns were written for
  this repo. They are not transcriptions or covers of any Atlus track.
- Nothing is loaded from disk or a CDN — only oscillator and noise nodes.
- Exported videos intentionally **exclude** the background groove so posts
  only contain the bounce-melody piano (unchanged from before this feature).

No CC-BY or other attribution-required licence applies; the footer credit
is informational only.
