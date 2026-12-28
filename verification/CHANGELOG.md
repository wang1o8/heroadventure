# HERO REM
- cbad73eb · StoryEngine uses current result and evaluates ordinary branches after hidden alternatives fail.
- 84bf4161 · Combat adapter, UI and engine propagate counter modifiers and immunity to reflected damage from buff 571. Zero counter values no longer invent a bonus.
- 57a1429f and 47cf3589 · Movement uses bounded path search on the existing grid. Solid scenery blocks crossing. Fighters only block landing. AI checks range before selecting attacks.
- 47cf3589 · Animator, overlay and combat UI use 504 KungfuData.AnimClipName entries joined on UID with animator_overrides and animation_clips_all. Enemy actions use the skill sound and animation.
- 3bbe9f30 · Main and trading system connect competition story requests to existing round logic using competitions.json and npcs_full.json. Verified IDs 106, 108, 109 through five wins and hidden round. Story graphs own branch rewards.

## 2026-12-28
- bc5bbc57 and afe49299 · Restore tournament 105/107/113 rosters by UID, placement rewards and NPC 10140 reveal persistence.
- f87ad896 and 114b5ccd · Meridian splash and transfer, one-hit guard, ranged counters, hit and follow-up animation, tactical roles, pathfinding and line blocking.
- 05675a47 · Convert 43 extra music tracks and select battle and map music. Odin confirms all 110 unmapped skills are internal with empty AnimClipName, classified NOT_APPLICABLE.
- c8134aca and 1d7db9eb · Preserve timers with no timeout branch across reload. Respect CouldDuplicate for supported stat buffs and separate meridian bonuses.

## 2026-12-28 continued from 2c249adf
- 33b9271c WEB_ADAPTATION. Explicit quest acceptance saved in condition keys. Offers are collapsed by default. Reject stale asynchronous encounter results.
- a533b149 WEB_ADAPTATION. Split recipient effects, stacked damage ticks, and line-of-fire checks for AI and player.
- db2d6538 PARTIALLY_RESTORED. Controller-specific scene actions, running, moving camera targets, battle idle and clip stop timing. Refresh map ambience on clock changes. Emote glyphs are web approximations.
