# Verification Progress Tracker

| Task ID | Description | Status | Notes |
| --- | --- | --- | --- |
| VT-01 | Story graph & state-machine audit (2,113 graphs, 17,920 dialogs, `courtConditions.json`, `winNexts`/`loseNexts`) | DONE | `tests/regression_m1_story.test.ts` (16 PASS) + `tests/court.test.ts` (21 PASS) |
| VT-02 | Combat engine parity & 120-match deterministic matrix (`GAP-06` P0 resolved) | DONE | `ATB_MIN=-500`, physical vs internal `damageType`, `couldDualStrike`, `couldTriggerMegaBlow`+`spArtsRate`, `reflectPct`, `antiCrit`, `silence`, `4-actor SwornCombos`, `victoryConds`/`loseConds`+`outcomeHidden`; `tests/regression_m2_combat.test.ts` (14 PASS) |
| VT-03 | Martial arts 614 vs 635, empty `moves:[]`, 127 power, 4,410 `buffs.byUid` (`GAP-07` P0 audited & resolved) | DONE | See `05_KUNGFU_614_AUDIT.csv` & `14_GAP_RESOLUTION_REPORT.md` |
| VT-04 | Map connectivity (449 maps), collision, pathfinding, `500`/`600` worldmap exit (`BUG-VT20-02`) | DONE | `tests/regression_m4_world.test.ts` (10 PASS) |
| VT-05 | Pagoda (`GAP-01`), Journal (`GAP-02`), Bounty (`GAP-03`), Fief `500` (`GAP-04`), Achievements & NG+ (`GAP-05`) | DONE | Fixed & verified in Vitest + `PT-R1`..`PT-R4C` on `dist/` |
| VT-06 | Time/Sleep/Meditation (`5×`), `Role1-3` timer recovery, `rest1`/`sitspe1`/`qianxing` hero animations | DONE | `tests/regression_time_sleep_meditation.test.ts` (7 PASS) + `PT-R4B` on `dist/` |
| VT-07 | Data integrity & zero-CJK runtime sweep | DONE | `npm run test:data` (**13/13 PASS**) |
| VT-20 | Reopened End-to-End Playthroughs against production `dist/` (`PT-R1`–`PT-R4C`) | DONE | `end015`, `end014`, `end003`, Day 105+ `Role4-7` Siege, Save/Load Slot #1, 0 errors; see `15_FULL_GAME_PROGRESSION_REPORT.md` |
| Reports 14/15/16 | `14_GAP_RESOLUTION_REPORT.md`, `15_FULL_GAME_PROGRESSION_REPORT.md`, `16_REMAINING_FEATURE_GAPS.csv` | DONE | Created & cross-linked across `00`, `01`, `04`, `05`, `11`, `12`, `13` |
| Gate 1 & Gate 2 | Frozen-tree verification gates (`GATE_RESULT.md` + Reviewer/Challenger shards) | IN_PROGRESS | Dispatching now |

## HERO REM · feature/hero-rem-completion
Baseline 23e3ad7b, 171 tests. Final 3bbe9f30, 172/172 Vitest, 17 files. TypeScript and Vite passed with a chunk size warning. Chrome reached forest prologue on map 5006 using Playwright fulfillment from dist because loopback preview was unreachable. No full campaign, live tournament, performance benchmark or save migration test. No save schema change. Local checkpoints only.

## 2026-12-28 · 1d7db9eb
182/182 tests in 22 files, TypeScript and production build passed. Chrome loaded dist via Playwright local responses and advanced through the Hoa Thanh Thanh choice on map 5006. No late-game browser run. REA CLI 7.2.0 on bundled Node 24.24.0 read IL2CPP metadata. MCP unavailable. Native pointer indexing exceeded its memory budget.

## 2026-12-28 animation and gameplay integration
VERIFIED_ORIGINAL via UnityPy on chara_assets_all.bundle: 49,595 sprites, 538 textures, 7,698 clips, 339 overrides, one controller. REA MCP inspected global-metadata.dat (SHA256 5712542338edb609f1200a3d2da6f85ba42b006e54cb32b12108ddf4895d07bb).
All 7,698 clip names match animation_clips_all.json. Every listed frame filename exists. 7,342 distinct override targets resolve. The remaining 356 names include base controller states. Static inventory is not proof of runtime reachability.
TypeScript and Vite production passed. Rebuilt final JS against the copied public tree. 194/194 Vitest tests with two workers after disk contention caused 5-second timeouts. Portrait test caches identical paths while retaining every NPC assertion. Isolated Chromium reached map 5006 and displayed Role1-1 forest dialogue.
