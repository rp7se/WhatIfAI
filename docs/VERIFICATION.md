# Verification report

> Historical baseline: the browser checks in this report were performed before the imported-art update. Current imported-art validation is recorded in [ASSET_VERIFICATION.md](ASSET_VERIFICATION.md): 41 unit tests and production build pass, but actual browser animation verification and a sustained 200-agent FPS measurement remain unverified.


Verified locally on 2026-11-26 (Asia/Shanghai), Windows, Node.js 24.16.0 and npm 11.13.0.

- TypeScript strict check: passed.
- Vitest: 8 test files, 30 tests passed. The final engine test run took 12.97 seconds.
- Production frontend and Express bundle: built successfully.
- Full npm dependency audit: zero reported vulnerabilities; production-only audit also passed.
- Browser assets: no OPENAI_API_KEY, TAVILY_API_KEY or bearer-key prefix found.
- Production startup: npm start on a temporary local PORT=3002 succeeded. Main page, sprite manifest and health endpoint returned HTTP 200. Production analysis returned Demo Mode, built-in evidence, three candidates, five sources and human approval required.
- JSON comparison export: downloaded and parsed successfully. Both compared runs recorded 200 checked-in attendees and measured completion times. Export was generated with rain manually triggered at time zero, so it is a different scenario from default scheduled rain at 00:25.

## Engine checks

200 independent attendees, staff creation, obstacle and emergency-corridor avoidance, exclusive active-cell occupancy throughout a complete run, rain rerouting, queue release and accounting, nonnegative waiting at immediate service, seeded reproducibility, staffing and travel, executable resource checks, linked events, emergency halt, repeated rewind, baseline/intervention completion and a separate narrow-entry/20-staff scenario.

The default baseline and reserve-lane scenario both finish with all 200 attendees physically in the main hall. Comparisons use an independent Worker and equal seed/event conditions. The intervention timestamp is explicit; changes are measured rather than hardcoded.

## Browser checks

Actual Phaser venue and human sprite rendering, play/pause, rain and congestion display, default-mode provenance, the approval-disabled-until-acknowledgment checkpoint, successful intervention recording, emergency stop and disabled normal controls, clean reset, English/Chinese shell switch, evidence URLs and absent live-retrieval timestamps, successful comparison calculation, synchronized replay controls and JSON export.

A rendering recursion was found and fixed. A comparison-grid sizing overflow was found and fixed; the final browser check reported page width equal to viewport width, with two correctly sized 272-pixel canvases at the observed 1243-pixel viewport. A browser automation click timed out after export; the existing preview remained responsive and the same navigation succeeded through the accessibility API. The exported file was intact.

## Verification limits

No real API keys were supplied. Authenticated OpenAI/Tavily success was not exercised against live services. Mocked tests cover OpenAI structured success, invalid references, invented percentage outcomes and provider failures. The built-in HSE pages were opened and verified during development, but are intentionally labeled curated references in the product rather than a live product search.

No real venue calibration, crowd-force model, emergency evacuation certification, sustained FPS benchmark, mobile-device browser test or remote deployment was performed. Phaser's large vendor chunk and harmless third-party pure-annotation messages remain build warnings. Preview and temporary production servers are stopped after verification; use the README commands to start your own session.
