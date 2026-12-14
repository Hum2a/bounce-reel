# Audio credits

Bounce Reel's bounce-melody piano and its background groove are both
**original, synthesized live in the browser** with the Web Audio API.
The app loads no samples, no third-party loops, and no soundfonts.

The repository also contains derived **note sequences** for 37 Persona 5
tracks (see below). They are MIDI numbers, not audio; the recordings stay
on the owner's machine and are never stored, served or played by the app.

| What | File / module | Title | Composer / author | Source | Licence | Obtained |
| --- | --- | --- | --- | --- | --- | --- |
| Bounce-melody piano | `src/audio.ts` (`PianoSynth`) | — (live synth) | Bounce Reel | Original synthesis for this project | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |
| Background groove + finish sting | `src/music.ts` (`BackgroundMusic`) | Neon Curb Groove (working title; UI does not show a Persona-related name) | Bounce Reel / SlopBot | Original procedural composition: drums, slap-style bass, Rhodes chords, brass stabs written for Bounce Reel in an acid-jazz / funk genre feel. No MIDI imports, no samples. | Original work for Bounce Reel (all rights retained by the project owner; redistributed with the app) | 2026-12-13 |
| Public-domain melodies | `src/public-domain-songs.ts` | ~28 classical / folk / carol hooks (Grieg, Mozart, Joplin, Vivaldi, Pierpont, …) | Various (all deceased >70 years or traditional folk) | Hand-encoded MIDI note numbers from public-domain compositions; no recordings | Public domain compositions; `safeToPost: true` | 2026-12-13 |
| Persona 5 melodies | `src/persona-songs.ts` | 37 tracks (24 base-game, 13 Royal / Strikers) | Atlus Sound Team (original recordings) | Derived monophonic note sequences produced by `scripts/extract-notes.mjs` from the owner's local M4A collection. No audio files are committed. | Copyrighted (Atlus / SEGA). `safeToPost: false` — personal use only; public posts can attract claims. | 2026-12-13 |

## Persona 5 note sequences — derived, not app audio

- `src/persona-songs.ts` holds one 72-note melody line per track. These are
  approximations from automatic pitch tracking, not official MIDI or a
  note-for-note transcription.
- The synth plays them exactly like a built-in tune. No recording, sample,
  or third-party audio file is bundled, served, or mixed into exports.
- Because they reproduce recognisable Atlus / SEGA melodies, public posts
  can still attract copyright claims. Use `listSongs({ safeOnly: true })`
  or the public-domain tunes in `src/public-domain-songs.ts` for anything
  you publish.

## Why the synthesized soundtrack is original (and safe for Shorts / Reels / TikTok)

- Melodies, bass lines, brass rhythms and drum patterns in `src/audio.ts`
  and `src/music.ts` were written for this repo. They are not covers of any
  Atlus track.
- Nothing is loaded from disk or a CDN for the synthesized soundtrack —
  only oscillator and noise nodes.
- Exported videos intentionally **exclude** the background groove so posts
  only contain the bounce-melody piano (unchanged from before this feature).

No CC-BY or other attribution-required licence applies; the footer credit
is informational only.
