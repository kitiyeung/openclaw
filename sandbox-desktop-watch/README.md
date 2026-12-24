# Sandbox browser in Desktop: proof pictures

The black area to the right of and below the browser is empty desktop, not a redaction. The sandbox screen is 1280x800 and Chromium opens a 1050x780 window.

- `01` to `13` come from a throwaway Gateway with a local test page. In `01`, the pane shows the empty first tab while the agent's page is open behind it. `11` to `13` show the same view after the fix.
- `14` and `15` come from a Gateway in daily use, on a build of 2026.12.19 that carries the same commits. The grey boxes with a label are redactions: the chat and the session names. Nothing else in the pictures is covered.
- `16` to `24` come from a throwaway Gateway after `main` was merged into the branch, with the same local test pages and a scripted model. `16` is the build before the last fix: the pane disconnects while the agent works. `17` is the build with the fix, after five agent turns on one connection.
- `21` to `24` come from a Gateway in a bridge-networked container, which cannot reach the sandbox browser's viewer. In `21` and `22` the session also has an attached worker from a test provider that waits 75 seconds and then fails with that text.
