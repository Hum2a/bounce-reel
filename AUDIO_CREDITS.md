# Audio credits

Bounce Reel's bounce-melody piano and its background groove are both
**original, synthesized live in the browser** with the Web Audio API.
There are no audio sample files, no third-party loops, and no Atlus /
Persona (or other game) assets, transcriptions, or soundfonts.

| What | File / module | Title | Composer / author | Source | Licence | Obtained |
| --- | --- | --- | --- | --- | --- | --- |
| Bounce-melody piano | `src/audio.ts` (`PianoSynth`) | — (live synth) | Bounce Reel | Original synthesis for this project | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |
| Background groove + finish sting | `src/music.ts` (`BackgroundMusic`) | Neon Curb Groove (working title; UI does not show a Persona-related name) | Bounce Reel / SlopBot | Original procedural composition: drums, slap-style bass, Rhodes chords, brass stabs written for Bounce Reel in an acid-jazz / funk genre feel. No MIDI imports, no samples. | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |

## Why this is original (and safe for Shorts / Reels / TikTok)

- Melodies, bass lines, brass rhythms and drum patterns were written for
  this repo. They are not transcriptions or covers of any Atlus track.
- Nothing is loaded from disk or a CDN — only oscillator and noise nodes.
- Exported videos intentionally **exclude** the background groove so posts
  only contain the bounce-melody piano (unchanged from before this feature).

No CC-BY or other attribution-required licence applies; the footer credit
is informational only.
