# November 30 audit fixes

User approved market safety/synchronization, owner streak configuration, mobile/theme polish and refresh/storage efficiency. Both environments receive the same source and worker bundle; backend project/origin guards remain environment-specific. No historical forecast conversion or password/push-device rollout was authorized as part of this release.

## Delivered

- Required source/pricing failures expire the current weekly book immediately. The acceptance trigger independently rejects failed/expired current books. Last successful scores remain displayable.
- Player head-to-head and position groups use variance from remaining scoring, not a fixed two-point floor. Extreme live probabilities close with a reason. Completed and already-decided controls remain in place. Negative projected team totals retain signed half-point lines and do not fail merely because a total is nonpositive.
- Featured feed headlines use current selectable moneylines; closed selections display Line Closed rather than misleading numeric odds.
- Platform Owner → Betting Streaks: awards on/off, 1–8 unique milestones (2–52 active weeks), 1–100% boosts, season-end/7/14/28-day expiration, review confirmation, optimistic revision checking, and ten recent policy revisions. Default 3/5/7/10 weeks → 10/15/20/25%, season-end expiration. Changes affect future awards only; existing boosts retain amount/expiration. Streak activity continues if award issuance is paused.
- Streaks remain visible as a fire icon/count beside the person on Boff standings, tickets and the draft slip. Earning a boost exposes the existing earned-boost popup, an actionable notification-bell entry, Earned Boosts and the slip reward selector. Scheduled push uses Fantasy Reward Earned preference. The next New Weekly Markets email includes unused streak boosts; no separate streak email type.
- Production slip no longer says Dev. Slip tools have explicit wrapping/spacing. Mobile reward controls are shorter and redundant headers removed. Open dialogs stop background-page scrolling. Owner configuration uses responsive milestone cards.
- Browser price GETs coalesce through short-lived BroadcastChannel/Web Locks results scoped by account, league, base version and request options. Personalized account refreshes and all mutations bypass sharing; successful full/mutating requests invalidate peer price caches. Hidden-tab and overlap/backoff guards remain. Unsupported browsers fall back to ordinary fetching. No tokens or cached responses are persisted.
- Publication materializes team completion once per team rather than once per quote. Maintenance loads invariant FK metadata once per invocation, preserving every reference protection. Boff cron logs retain successes for seven days and failures for thirty days in batches of at most 500. The inactive legacy worker's old diagnostics are eligible; financial tables are outside this retention.

## Verification

The full portable release/storage suite, additional market/settlement/conflict tests, strict root and visual TypeScript checks, environment-guarded builds and new cross-tab/streak-policy/game-state tests passed. New cases cover expired/failed-book rejection, missing live clocks, final ties, negative team scoring, last-second player/group closure, account/league/version isolation, cache expiry/invalidation/error recovery, custom milestones/expiration, non-owner denial, stale revisions, duplicate/invalid milestones, immutable prior awards and notification candidates.

Hosted Development migration/worker checks passed. Maintenance executed in a rolled-back transaction. A hosted read-only guard query covering 250 quotes took approximately 51 ms with zero temp blocks/read blocks in that sample; this is not full-worker latency or a capacity claim. Both advisors reported no security errors; existing intentional RPC/private-table informational/warning findings remain.

Production migration + worker v9 (Development v72) have matching bundle SHA256 db5c56b97c5ae79a556d6b48856b0c95b236f329238a6c5eea682e9ac77d1576. Production refreshed at 19:11:43 UTC with no error and zero failed cron runs in the preceding hour. Before/after 106 tickets, 316 legs, accepted-ticket hash 513255c29628e9543f5dbb2fc921a8c0 and wallet hash 1d524ad2bbedf219a3e5944d9fd29d2b matched.

Authenticated Production browser confirmed owner rules/history and confirmation (cancelled; no saved policy changes), closed feed labels, compact reward controls, 390px no document overflow, correct slip footer and separated streak/Clear All. No bets were submitted. Temporary draft and viewport/theme changes were restored. Development browser is signed out; authenticated Development visual testing was not claimed. Physical-device and actual awarded-streak push receipt are not claimed.

Historical plan: HISTORICAL-FORECAST-COMPACTION-PLAN-2026-11-30.md. No disk-budget clearance, disk shrink or forecast-history deletion is claimed. Full game-window IO monitoring and protected historical conversion remain separate operational acceptance.

## First scheduled retention correction

At 19:17 UTC, the initial cron-history delete reached the existing 15-second safety timeout and rolled back. The failure was isolated to maintenance; board publication remained fresh. Follow-up bounded_cron_retention migrations in both environments materialize at most 500 candidate physical row IDs before deletion, avoiding the expensive run-ID join. The plan uses direct TID scans. Production maintenance then completed successfully at 19:21:05 UTC; legacy job history decreased from 70,014 to 69,514 rows. Ticket and wallet hashes stayed identical. A new PGlite regression test covers bounded batches, overlapping run IDs, unrelated jobs, recent successes, thirty-day failure retention and unfinished runs.

Final frontend deployments: Development dpl_A3cTVKCXXjoakNJg4feAjreZApSA; Production dpl_7V25oGLBtrPbgqUoJQi4cMjnwgoT. The Production alias resolves to that deployment and final HTML/CSS/App asset hashes match. Development remains a protected preview alias. Source CI for 904bde2 passed before this SQL-only follow-up; verify the follow-up run separately.
