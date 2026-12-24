# Audio Architecture & Fidelity Core

This document tracks the implemented audio fidelity core and the licence-gated
external ML/server integration specifications for Bounce Reel (`PRJ-2347`–`PRJ-2376`).

## Implemented in-repo (`src/multitrack.ts`, `src/instruments.ts`)

| Capability | Module | Tickets |
| --- | --- | --- |
| Multitrack note model (`melody`/`harmony`/`bass`/`drums`, pitch, start, end, velocity, bend, drumBand) | `src/multitrack.ts` | PRJ-2351 |
| MIDI import v2 preserving tracks, chords, rhythm, velocity, drums & trim window | `src/multitrack.ts` (`parseMidiMultitrack`) | PRJ-2352, PRJ-2364 |
| Rhythm-aware swing & subdivision quantisation | `src/multitrack.ts` (`applyRhythmSwing`) | PRJ-2353 |
| Beat/downbeat tracking & tempo estimation | `src/multitrack.ts` (`estimateTempoFromOnsets`, `buildBeatGrid`) | PRJ-2354 |
| Chord recognition & pad voicing | `src/multitrack.ts` (`recogniseChords`) | PRJ-2355 |
| GM drum onset band classification (`kick`/`snare`/`hihat`/`tom`/`cymbal`/`perc`) | `src/multitrack.ts` (`classifyDrumBand`) | PRJ-2356 |
| Cleanup: ghost, duplicate & octave-outlier suppression | `src/multitrack.ts` (`cleanupTranscribedNotes`) | PRJ-2362 |
| Transcription quality metrics (precision/recall/F1) | `src/multitrack.ts` (`evaluateTranscriptionMetrics`) | PRJ-2363 |
| Key detection, transpose & speed scaling | `src/multitrack.ts` (`detectKey`, `transposeAndScaleNotes`) | PRJ-2365 |
| Stem mixer (mute/solo/gain per track) | `src/multitrack.ts` (`applyStemMixer`) | PRJ-2367 |
| Deterministic velocity humanisation | `src/multitrack.ts` (`humaniseVelocity`) | PRJ-2369 |
| Music-theory HUD formatting | `src/multitrack.ts` (`formatTheoryHud`) | PRJ-2372 |
| Original public-safe arrangement generator | `src/multitrack.ts` (`generateOriginalArrangement`) | PRJ-2374 |
| Upload licence attestation contract | `src/multitrack.ts` (`validateLicenceAttestation`) | PRJ-2375 |
| Original synth instrument library (8 presets, no external samples) | `src/instruments.ts` (`INSTRUMENT_PRESETS`) | PRJ-2358 |
| Original synthesized impact SFX soundbites | `src/instruments.ts` (`scheduleSfx`) | PRJ-2359 |
| Mastering chain (HPF + compressor + trim) & loudness metering | `src/instruments.ts` (`createMasteringChain`, `measureLoudnessDbfs`) | PRJ-2370, PRJ-2376 |
| Stereo panning from stage X coordinate | `src/instruments.ts` (`panFromStageX`) | PRJ-2371 |

## External ML / Server Modes (Design & Licence Gate)

- **Basic Pitch browser worker (`PRJ-2347`)**: Apache-2.0 TF.js model lazy-loaded inside a dedicated Web Worker with cancel/progress events and deterministic note cleanup via `cleanupTranscribedNotes`.
- **Demucs server mode (`PRJ-2348`)**: MIT-licensed stem separator invoked strictly on user-attested owned/PD/licensed uploads; emits 4 stems mapped to `TrackRole`.
- **ByteDance piano transcription (`PRJ-2349`)**: Optional server mode for solo piano recordings (MIT licence).
- **MT3 / YourMT3 spike (`PRJ-2350`)**: Gated behind explicit licence verification before bundling weights; fallback always returns a clear error rather than silent wrong notes.
- **SoundFont sampler (`PRJ-2357`)**: Planned lazy-loaded subset of MuseScore General (MIT/GPL-compatible font subset) via `spessasynth` behind the same `InstrumentId` interface.
- **Background groove in export (`PRJ-2360`)**: Opt-in mix only; defaults to off until user confirms audio licence attestation (`validateLicenceAttestation`).
- **Original-audio mode (`PRJ-2361`)**: Visualises against a user-owned local file decoded in-browser without uploading.
- **Vocal/humming transcription (`PRJ-2366`)**: Optional monophonic pYIN/CREPE contour extraction into the `melody` track.
- **Piano-roll editor (`PRJ-2368`)**: Edits `MultitrackNote[]` directly with undo/redo (`src/ux/history.ts`).
- **Catalogue expansion (`PRJ-2373`)**: All new catalogue entries must carry explicit `licence` and `safeToPost` fields checked by `scripts/validate-songs.mjs`.
