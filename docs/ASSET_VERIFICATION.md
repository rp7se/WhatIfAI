# Imported-art verification — 2026-11-26

## Completed

- Decoded all 77 supplied PNGs: 48 character exports and 29 environment images.
- Visually inspected all source-sheet variants in generated contact sheets and inspected the three selected 48×96 human source sheets directly.
- Checked PNG dimensions, 8-bit RGBA format, alpha coverage, image bounds and per-frame alpha bounds. Shadow variants retain partial alpha; selected noshadow files retain transparent pixels.
- Compared every idle/walk/sit frame list and playback rate against the original Godot SpriteFrames metadata. Complete sheets are 7×4, while RPG Maker exports are 3×4.
- Selected existing 48×96 source frames; source aspect ratio and alpha remain unchanged.
- Preserved all original package README/license files and verified the unchanged hashes of all 77 original PNGs.
- Registered and unit-tested all 48 role/direction/pose animation configurations. Three unique character textures are loaded for four app roles; reused art and generated badges are disclosed.
- Verified all 28 environment manifest entries against their actual PNG dimensions.
- HTTP checks against the development server: the three selected character PNGs and all 28 individual environment images returned 200 with no missing asset responses.
- TypeScript check passed. Vitest: **9 files, 41 tests passed**, including existing full 200-person engine regressions. Production build passed.
- Dependency installation audit reported zero vulnerabilities.

## Not completed

The browser UI automation and Windows Computer Use tool connections both returned `Transport closed`. A request to launch an isolated headless Edge test was declined, so that process was not started. No browser profile, account, extra browser window or browser-test script was used as a workaround.

Consequently these remain **unverified**:

- actual Phaser animation playback and visual layering in the browser;
- browser runtime console/texture errors beyond the successful HTTP/source-file checks;
- actual sustained FPS, p95 frame interval and CPU update time with 200 attendees visible.

Unit tests validate animation registration and PNG decoding, but do not substitute for browser rendering. Synthetic 60 Hz inputs test the statistics calculation only; they are not a measured 60 FPS result.

## Manual browser validation

Run `npm run dev`, then open http://127.0.0.1:5173/?view=assets.

1. Inspect all four roles in all four directions, with idle/walk/sit shown side by side. Compare with the unchanged source PNGs below the gallery.
2. Pause and resume the gallery; confirm only original poses are used.
3. Start the 200-agent benchmark, then pause the separate gallery to isolate scene performance. The benchmark starts at simulated 01:35, with all 200 attendees arrived plus 10 staff, and reassigns a steward at 01:50.
4. Observe moving/queued attendees, idle waiting, turns, route updates and the reassigned worker. Expand artwork/renderer details and check that loading reports no errors.
5. Keep the page visible and benchmark running for at least 20 seconds. Confirm 210 shown and minimum-visible count 210. Record measured FPS, p95 frame interval, p95 scene-update CPU, duration and frame count. No performance numbers are filled in ahead of observation.
6. Return to the dashboard. Verify playback/pause/speed, decisions, evidence, event timeline, paired comparison, reset and emergency stop remain available.

The integration changes rendering and asset loading only. It does not change simulation metrics, collision geometry, seeded movement rules or decision/evidence providers.
