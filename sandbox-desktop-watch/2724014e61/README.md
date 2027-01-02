Real Gateway runs of build `2724014e61` with a headed Docker browser and a stub model that calls the real browser tool.

- `upgrade.txt`: a shared browser from the published 2026.12.27, opened three times from each agent.
- `flow.txt`: pane and pop-out. Docker paused, Host Desktop first, view-only, Take control, browser restart.
- `ends.txt`: reset and device removal with an open view. The page keeps the Gateway token, so after the removal it pairs again and returns to Host Desktop.
- `late-ticket.txt` and `late-ticket-e56f6f419b.txt`: a ticket redeemed after 58 seconds while Docker answers slowly, now and on the earlier head.
- `policy.txt`: a ticket held during a settings change.
- `slow.txt`: Docker silent for 15 seconds, with a longer `sandbox.browser-lookup` and with the default.
- `layout.txt`: layout shifts at 400, 820 and 1280 px. `chat only` is the same chat without Desktop, for comparison.

Pictures are cut to the Desktop pane. Grey bars hide addresses; the logs hide tickets.
