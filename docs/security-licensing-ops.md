# Security, Licensing, Quality & Ops Reference (`PRJ-2462`–`PRJ-2516`)

## Security & Licensing (`PRJ-2462`–`PRJ-2481`)
- **Threat Model (`PRJ-2462`)**: Primary risks are malicious uploaded files (MIDI/audio/image), XSS/CSP bypass, copyrighted asset leakage into public automation, and automation token misuse.
- **Upload Validation (`PRJ-2463`)**: `src/security/securityAndLicensing.ts` enforces strict byte limits (MIDI 2MB, audio 50MB, image 10MB), extension checks, and `MThd` magic-byte checks.
- **CSP & Headers (`PRJ-2464`)**: Enforced via `public/_headers`.
- **Secrets & Workflow Hardening (`PRJ-2466`, `PRJ-2476`)**: No secrets in source/logs; `CLOUDFLARE_*` live only in GitHub Actions secrets; deploy runs solely via manual `workflow_dispatch`.
- **Licence Registry & Segregation (`PRJ-2470`, `PRJ-2471`)**: `assertSafeForPublicPost` and `validateSongCatalogue` guarantee copyrighted tracks (`safeToPost: false`, e.g. Persona 5 catalogue) are blocked from public automation.
- **Privacy, GDPR, DMCA, AI Disclosure & Terms (`PRJ-2469`, `PRJ-2472`, `PRJ-2473`, `PRJ-2480`, `PRJ-2481`)**: Processing stays local in-browser by default; no user audio is retained on servers; AI-assisted arrangements/captions should be disclosed per platform rules; flashing visuals are capped by `allowFlashEvent` (`<= 3/sec`) for photosensitivity safety (`PRJ-2475`).
- **Platform Policy Checklist (`PRJ-2474`)**: Safe audio licence, 1080×1920 60fps MP4, safe-area text margins, honest title/composer credits.

## Quality & Ops (`PRJ-2482`–`PRJ-2516`)
- **PR CI (`PRJ-2485`)**: `.github/workflows/ci.yml` runs `npm ci`, `npm test`, and `npm run build` on every PR.
- **Song Data Validation (`PRJ-2505`)**: `validateSongCatalogue` checks duplicates, titles, empty note arrays, MIDI bounds, and `safeToPost` invariants.
- **Feature Flags & Param Versioning (`PRJ-2492`, `PRJ-2504`)**: `src/ops/opsHelpers.ts`.
- **Release & Deploy Gate (`PRJ-2487`, `PRJ-2488`)**: PRs only; deploy only when explicitly requested by the owner.
- **Duplicate Styles Review (`PRJ-2516`)**: Keep all 15 classic styles distinct; group new formats by archetype in `src/styles/formats/catalog.ts` so future overlaps can be merged cleanly.
- **Roadmap (`PRJ-2515`)**: Audio fidelity -> Seed scorer & QA gate -> Overhauled styles -> New formats -> Factory automation.
