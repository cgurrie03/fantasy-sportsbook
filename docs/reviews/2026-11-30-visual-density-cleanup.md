# Visual Density Cleanup

Implements the 17 findings approved from the November 30 desktop/mobile design audit.

| Findings | Changes |
| --- | --- |
| VIS-01, VIS-17 | Compact horizontal weekly offers, shorter market tab labels with larger mobile text, tighter filters and consistent bottom-navigation/footer type. Offer actions and horizontal browsing remain. |
| VIS-02, VIS-14 | Borderless reward categories, aligned award/boost/weekly-cap rows, inline unlimited controls, consistent thresholds and spacing. Narrow screens retain full labels in a stacked layout. |
| VIS-03 | Feed categories become a compact list with colored labels and related controls beside/below the category; simple categories no longer stretch to match complex neighbors. |
| VIS-04 | Smaller filter-driven betting summary with all totals preserved, no duplicate balance, no redundant credit badge in Production and no decorative outcome divider. |
| VIS-05 | Shared desktop Score/Projection headers replace repeated labels. Mobile identity and scoring values use a compact aligned grid; pre-game projection remains distinct. |
| VIS-06 | Finished-team ticket progress shows the scoring value once rather than identical forecast and zero remaining values. Live progress retains forecast/remaining data; pending settlement is unchanged. |
| VIS-07, VIS-13 | Remove per-rule separators; shorten field labels, use Auto controls, and place eligibility, applicable market and championship history in anchored information popouts. |
| VIS-08 | One Connected Leagues heading/count replaces the nested directory introduction. |
| VIS-09 | One timezone badge for the schedule; aligned time/event rows without repetitive clock icons or dividers. |
| VIS-10 | Streak milestones become aligned rows. Award behavior remains available in the contextual help popout. |
| VIS-11 | Consistent settings heading level, right-aligned save/review actions and action capitalization. |
| VIS-12 | Remove implementation narration from ticket history and feature rules. |
| VIS-15 | Reward help uses the shared solid, anchored popover with topic-specific accessible names, larger glyphs and consistent targets. |
| VIS-16 | Concise wording, responsive label/control grids and natural wrapping. Preserve full user-created names and required units. |

The approved brand, market boundaries, selected states, league colors, rules, odds, caps, account access, refresh cadence and settlement decisions remain intact. No database migration, new polling, external message or data backfill is needed.

## Verification

- TypeScript and visual builds pass; both target builds validate backend separation.
- Portable visual release suite passes (pricing, rewards, history summaries, communications, isolation, refresh, rollover and storage fixtures).
- Repository lint passes with existing warnings.
- Rendered local fixture review at 1280, 390 and 320 px: reward labels and controls fit; unlimited caps disable/restore correctly; help popouts use solid backgrounds and remain inside the viewport; featured rule controls do not overlap. Desktop dark appearance reviewed.
- At 390 px, typical reward rows shrink from about 125 to 51 px; feed settings from about 2,154 to 1,240 px; simple feed rows from 89 to 36 px. The fixture betting summary is about 225 px versus the prior roughly 291 px. Data and surrounding shell affect absolute sizes.
- The local fixture is isolated and ignored, with mocked settings RPCs. No hosted settings were saved during review.

Physical-device gestures and every browser/text-scaling combination are not claimed. Hosted deployment and final source identities are recorded separately after publication.
