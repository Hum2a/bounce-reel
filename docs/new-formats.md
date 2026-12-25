# 67 New Reel Formats (`PRJ-2280`–`PRJ-2346`)

All 67 new formats are implemented via `src/styles/formats/formatEngine.ts` and
registered in `src/styles/registry.ts` alongside the 15 original styles (**82
total deterministic styles**). Every format:
- Runs deterministically from `seed` via `createRng(seed)`
- Emits real `SoundEvent` MIDI notes consuming the active song
- Exposes strict `styleParams` (`intensity`, `showHud`) validated by `validateExportRequest`
- Works across `dark`, `light`, `sunset`, and `christmas` themes
- Tested for registration, uniqueness, determinism, and note emission in `src/styles/formats/formats.test.ts`

Archetypes: `arena`, `lanes`, `keys`, `orbit`, `grid`, `vertical`, `wave`, `wheel`, `tower`, `target`, `quiz`, `timing`.
See `src/styles/formats/catalog.ts` for the full 1-to-1 ticket mapping (`PRJ-2280`–`PRJ-2346`).
