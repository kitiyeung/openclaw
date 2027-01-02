Real Gateway runs of head `10c2fa12a8`.

- `during-check.txt`: a ticket is redeemed while Docker is paused, a setting changes, then Docker runs again. `sandbox.browser-lookup` is 15 seconds here.
- `during-check-e56f6f419b.txt`: the same on an earlier head. Its last case ends with the fixed 5 second Docker limit of that head, not with the policy.
- `flow.txt`: pane and pop-out, as in `../2724014e61/flow.txt`.
