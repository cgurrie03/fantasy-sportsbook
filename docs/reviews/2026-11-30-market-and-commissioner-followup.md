# Market And Commissioner Follow-up

- Closed player H2H controls say Closed. Points/milestone lists omit completed players and quotes whose active state, reason or cutoff prevents acceptance; an empty result explains that no open player lines match.
- First-clinch/elimination markets show confirmed week/team results prominently and omit closed bet controls. Their next-game cutoff is replaced by the official-bracket horizon, where the existing bracket fallback confirms the outcome. Simulation extremes alone no longer label these first-event markets as decided. Other futures cutoffs remain unchanged.
- Reward categories use large separate boxes. Boost and weekly-cap inputs have matching dimensions and alignment. Per-award All checkboxes are replaced by a category Use League Max action, using the currently eligible linked Boff wallet count. Existing rules and co-manager eligibility remain unchanged until the commissioner reviews/saves edits.
- Shared popouts reset inherited nowrap so help text wraps instead of horizontally scrolling.
- Feed categories include concise descriptions of the reporting criteria and keep their existing relevant thresholds/toggles together. Responsive independent columns prevent shorter categories from leaving large gaps beside longer categories.
- Futures settings lose the decorative summary/footer/toggle dividers. Rivalries uses the same heading scale as other commissioner settings, left-aligned setup actions and a bottom-right save action.

Verification: visual TypeScript/build and portable release suites; first-event pricing regression covers unresolved horizons and confirmed week/team outcomes; 243 exhaustive playoff timing comparisons; local rendered desktop/mobile inspection, exact input alignment, category cap action and popout horizontal-overflow checks. No production settings are edited during visual checks. Worker/website publication identities and final hosted verification are recorded after deployment.
