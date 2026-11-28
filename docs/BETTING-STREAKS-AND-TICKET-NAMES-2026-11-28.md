# Weekly betting streaks and ticket display — November 28, 2026

## Approved rules

An authenticated, verified league participant earns one streak week after an accepted wager. Multiple wagers in the same Tuesday 5 AM Eastern market week count once. A missed active week resets the run. The offseason pauses it; missing the final active week still breaks the run. Each manager/co-manager has an independent streak per league.

Milestones award 10% at 3 consecutive weeks, 15% at 5, 20% at 7, and 25% at 10. Each milestone is awarded once per run. A later reset permits another run. There is no retroactive pre-feature login history: current-week accepted person-owned wagers seed the first qualifying week.

## Implementation

- Private calendar, qualification and reward tables; no public direct access. One qualification row per person/week and one reward per run/milestone. Wager and qualification commit atomically; failed wagers do not create activity. No login polling or new refresh schedule.
- Calendar publication tracks active weeks even when nobody wagers, preventing a missed final week from being mistaken for an offseason pause. Fantasy playoff settings bound qualifying weeks.
- Streak rewards appear in the existing Earned Boosts flow, refresh after placement, use the accepted pricing engine, cannot stack with offers/featured boosts, and redeem once. Settlement retains their accepted percentage. Normal season-end reward availability applies. These activity rewards are separate from fantasy-performance weekly recipient limits.
- A labeled fire icon and week count appear beside participant names in Boff standings, All Bets/My Bets, draft slips and shared ticket cards. Counts are visible to current league members through the existing scoped standings response.
- All Bets resolves selection, matchup and result team labels to current source identities. Accepted database terms, prices, outcomes and historical records remain unchanged.
- Featured explanations are one short paragraph: matchup reason or relevant prior loss, without boost mechanics, assignment source or lock-policy text.

## Verification

Pure SQL tests cover repeated bets, 3/5/7/10 awards, independent co-managers, missed weeks, offseason carryover, missed final weeks, rollback and sourced season end. A hosted Development transaction verified award listing, redemption, exact boosted settlement and rejection of second use, then rolled back all fixture changes. Current-name tests verify unchanged accepted odds and source records. Both environments receive the same feature source with explicitly targeted migrations.

Ten owner-only email template review messages were accepted by Resend for cooper.gurrie@gmail.com from Boff <sportsbook@coopergurrie.com>. They were labeled as examples; no authentication request or invitation was created. The owner approved their appearance. Private receipts remain outside Git.
