# Reward offers and boost selection

- Unused fantasy and betting-streak rewards appear first in the offer sequence. A single reward shows its achievement and boost; multiple rewards share a summary with individual reasons and claim actions in the details view. Claimed rewards remain available until an accepted wager consumes them. Expired rewards are excluded.
- The stake heading has a round boost count and animated, theme-aware picker. It lists eligible earned rewards and weekly offers matching the selections. Users can switch or remove a boost before acceptance. Existing boosted lines cannot stack with a reward or offer.
- Eligibility covers exact offer picks, pre-game player duels from distinct matchups, deadlines, use state and the -1000 offer limit. Selection changes and expired rewards block acceptance until the user removes or replaces an incompatible boost.
- Redemption continues through the existing server acceptance transaction. Local state removes a reward only after acceptance and prevents an older reward response from restoring it. No extra storage, polling, workers or SQL changes.
- Local checks: desktop and narrow mobile browser flows, grouped/single reward cards, selection/removal, keyboard dismissal, light/dark layouts, expiry and offer eligibility; visual build; fantasy reward and wallet regression suites. Browser fixtures make no hosted wagers.
