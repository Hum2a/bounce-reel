# Persona 5 — Fan Favourites

Local reference library of 37 tracks (130.8 MB, M4A/AAC) added for reel
source material. **The app does not load these files.** Bounce Reel still
scores videos with note sequences (`src/notes.ts`) and the live synth
(`src/audio.ts`); nothing here plays at runtime or in exports yet.

## Layout

| Path | What |
| --- | --- |
| `*.m4a` | 24 curated base-game favourites (`NN - P5 OST NN Title.m4a`) |
| `P5R & P5S/*.m4a` | 13 Royal / Strikers favourites |
| `manifest.json` | Title, album, track number, repo path, encoded URL, bytes, duration |
| `playlist.m3u` | Extended M3U playlist with durations |

Vite copies `public/` verbatim, so files are served at `/music/…` in dev
and from `dist/` after a build. `manifest.json` exposes a ready-to-use
`src` URL per track, already percent-encoded (the folder name contains
`&` and the filenames contain spaces and punctuation).

## Provenance and licensing

This is a fan-curated compilation of copyrighted Persona 5 recordings
(Atlus / SEGA), supplied by the repository owner for personal use. It is
not original Bounce Reel audio, is not covered by the project's
synthesized-sound credits, and must not be redistributed commercially or
claimed as licence-free. Posting exports that contain these recordings to
TikTok / Reels / Shorts can trigger copyright claims or takedowns.

If you only need a Persona-flavoured bed, use the original procedural
groove in `src/music.ts` instead — it is written for this project and is
safe to publish.

## Regenerating the manifest

Durations were read from each file's `moov/mvhd` atom (no ffmpeg needed).
Re-run the generator after adding or replacing tracks so `manifest.json`
and `playlist.m3u` stay in sync.
