# Stake entry and offer rotation

- New tickets start with an empty stake. The 5/10/25/50 presets add to the entered amount, including cents. Manual input and existing amount/balance validation remain available. Clearing or finishing a ticket resets its stake. The obsolete default-stake preference is no longer exposed.
- The compact offer row advances one offer every ten seconds and loops through repeated track buffers without a visible rewind. Desktop shows up to three distinct offers; mobile shows one. Dots navigate to a specific offer, and the active dot shows its timer.
- Touch navigation continues rotation. Mouse hover, keyboard focus, hidden tabs, open dialogs, and the pause control stop progression while appropriate. Reduced-motion users start paused and do not receive animated track movement. Single/empty lists do not show unnecessary controls.
- Only visible offer cards are exposed to focus and assistive technology. Offer identity changes reset the carousel; price updates preserve its position. Resizing preserves responsive widths.
- The new browser regression test covers desktop/mobile entry, presets/cents/manual typing, clear/reset, timer boundaries, full loops, manual navigation, hover/keyboard/visibility pauses, changing list sizes, touch actions, reduced motion, and overflow. Requests outside its disposable local fixture are blocked; no real wagers or hosted changes are used for testing.
- Email template work was explicitly deferred by the user; email renderers and notification settings are unchanged in this release.
