# Email and settlement upgrade

Approved scope: combined scheduled league reports, selective centering, richer white-background templates, optional settlement summaries, and per-market result settlement.

## Behavior

- Player points/milestones wait for the required player's final game and confirmed participation/scoring. H2H waits for both players; position groups wait for every accepted participant. Missing results remain pending. A missing participant is never assumed to score zero.
- Fantasy matchup outcomes wait for the required teams' final starters. League-wide specials wait for their whole result field. The current week is eligible; the old weekly-close-plus-six-hours gate is removed.
- A confirmed losing leg closes a parlay immediately. Its unresolved legs remain open and are graded later without reopening the ticket or moving wallet funds. Existing accepted odds, boosts, locks and duplicate-payment protections remain in force.
- A settlement starts a fixed 30-minute email window for an opted-in, verified account. Additional eligible tickets in that window join it across leagues. Later settlements start another batch. Capture and provider retry identities are stable. Existing stored opt-ins are preserved; absent preferences now default to email off. Push is independent.
- Due settlement batches are checked before the expensive board refresh gate, using indexed database lookups. No extra provider fetch is required. Completed batch records are removed in bounded batches after 45 days.
- A hosted Development publish timeout exposed missing service privileges on the error path. The worker receives UPDATE only on `last_error` and `valid_until`, so it can invalidate stale prices and continue to result settlement after publication fails. Browser privileges and book payload writes remain restricted.
- Weekly Recap becomes due Tuesday at 08:00 America/New_York, with a bounded catch-up window. It covers the previous week and does not require every ticket to have settled. Midnight is not used to force any outcome.
- Standard recap subject: `Boff Weekly Recap · Week N`. Combined scheduled HTML includes each eligible league, not just an AMP-only alternate. Exact league names are retained inside. Capture is serialized across workers; all included memberships/preferences are revalidated at delivery.
- Templates share a white canvas, forest banner, serif wordmark, centered identity/headings/main actions, semantic section accents, and aligned detailed rows. Ticket action placement remains beside its shortened ID. Gold win marks have a forest disc for contrast.
- Recaps suppress zero Still Open / Pushed Or Voided in HTML and text. Ticket IDs display eight characters while direct links retain the full ID. Biggest Ticket Profit no longer repeats accepted odds in its paragraph.
- Large result batches bound visible ticket cards to avoid inbox clipping and link to the complete ticket history. The receipt table retains the complete batch membership.

## Verification

- Focused result tests cover current-week player losses, unplayed opponents, position groups, team versus league finality, DNP pushes, explicit pending flags, missing participants, and partial-result submission.
- Full Development migration and settlement rehearsal execute inside BEGIN / ROLLBACK: early loss, unchanged balance, later leg updates, duplicate ticket/batch capture, 30-minute deadline, email default off and 8 AM boundaries in both EST and EDT.
- Existing weekly execution, settlement coverage, template, switcher/AMP, API runtime, production communication, wallet and portable release suites are run. No real bets or test emails are placed/sent for validation.
- Production and Development use the same SQL and worker sources. Deployment evidence is recorded after publication.

## Practical limits

Finalization depends on provider-confirmed game/participation/scoring data. Delayed, missing or postponed results stay pending. Provider corrections after a finalized result remain an administrative review, rather than silently rewriting a confirmed ticket. Email delivery follows the minute scheduler and provider retries, not an exact wall-clock delivery guarantee.
