# Bounce Reel Automation Factory (`PRJ-2377`–`PRJ-2406`)

Covers the machine-facing pipeline for Turtwig, slopbot, and CI batch rendering.

## Implemented modules
- `src/export/seedScorer.ts` — Deterministic seed auto-scorer & search (`PRJ-2381`).
- `src/export/qaGate.ts` — Automated reel QA gate enforcing licence, 60fps, resolution, duration, dead-air & clipping (`PRJ-2382`).
- `src/export/captions.ts` — Platform presets (`shorts`/`reels`/`tiktok`/`square`/`landscape`), caption/hashtag generator, SRT sidecar builder, A/B variant generator (`PRJ-2383`, `PRJ-2392`, `PRJ-2397`, `PRJ-2429`).
- `src/export/jobSpecV2.ts` — Job spec v2 migration, deterministic FNV-1a render hash, resumable checkpoint helpers (`PRJ-2389`, `PRJ-2390`, `PRJ-2403`, `PRJ-2431`).
- `scripts/bounce-mcp.mjs` — Stdio MCP server exposing core Bounce tools (`PRJ-2377`).

## Policy & Integration Architecture
- **REST API + OpenAPI (`PRJ-2378`)**: See `docs/openapi-render-api.yaml`.
- **Render Queue / Worker Pool (`PRJ-2379`) & Batch Factory (`PRJ-2380`)**: Submit `BatchSpecV2` manifests via `npm run export -- --jobs batch.json --concurrency 2`; resume safely using `getPendingJobs`.
- **Posting Handoff Pack (`PRJ-2386`) & Calendar (`PRJ-2385`)**: Every export produces `<out>.json` sidecar + optional `.srt` captions. No automated social posting occurs without explicit human approval.
- **YTdlpUI Ingest Policy (`PRJ-2387`)**: Strictly restricted to user-owned, explicitly licensed, or public-domain audio with signed `UploadLicenceAttestation`. Copyrighted ripping/downloading is prohibited.
- **Local Companion / Remote Dispatch (`PRJ-2388`, `PRJ-2405`)**: Use GitHub Actions `workflow_dispatch` or local Playwright CLI (`npm run export`).
- **Webhooks, Permissions, Audit & Metering (`PRJ-2400`–`PRJ-2402`)**: Emit structured lifecycle events (`queued`, `simulating`, `rendering`, `qa_passed`, `qa_failed`, `completed`) keyed by `renderHash`.
- **Proxy Renders & Compilation (`PRJ-2398`, `PRJ-2404`)**: Use `landscape` preset for compilations and 540×960 low-res proxies for fast seed previewing.
