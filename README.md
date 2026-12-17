# Proof: watch and take over a sandbox browser from the Control UI Desktop pane

Proof run for openclaw/openclaw#216518 plus two follow-up commits that answer the review on it:

- `aa2677ae32` keep an attached worker's Desktop status when no sandbox browser is open
- `280e994c5e` show the sandbox browser as unavailable when the Gateway cannot reach its viewer
- `5b3c158148` docs for the unavailable state

Branch with these commits on top of the PR head `deb29de4b0`:
https://github.com/the-hardline/openclaw/tree/fix/sandbox-desktop-observer

## Setup

- A throwaway Gateway built from the branch, run on the Docker host (Linux x86_64, Docker with headed `openclaw-sandbox-browser:trixie-slim`).
- `agents.defaults.sandbox.mode: "all"`, browser sandbox on, an operator token with `operator.admin`.
- A local stub model drives the agent's `browser` tool to open a local test page, so the sandbox browser container starts the same way it does in a chat.
- The Control UI was driven with Playwright at 1600x1000.

## Results

| Step | Result | Screenshot |
| --- | --- | --- |
| `environments.session.status` with `includeSandboxBrowser` | `"label":"Sandbox browser","status":"available","desktop":true` | |
| `desktop.observe` | `transport: "rfb"`, `control: false`, single-use ticket | |
| Open Desktop pane | Sandbox browser shows view-only | `01-view-only.png` |
| Take control, type, submit | First click only switches to control (not passed through). Typed text and Submit reached the page | `02-take-control-typed-and-submitted.png` |
| Back to viewing | View-only again on a new ticket | `03-back-to-viewing.png` |
| Replay a used ticket | Refused | |
| Close and reopen the pane | Fresh ticket, view-only | `04-reopen-fresh-ticket-view-only.png` |
| `docker restart` the browser container (noVNC port changes) | Open pane keeps one websocket and shows the restarted browser, including a tab the agent opened after the restart. Control returns to view-only | `05-open-pane-after-browser-restart.png` |
| Same build in a bridge-networked container with the Docker socket mounted | Status `unavailable`, `desktop: false`, with the reason in `desktopSetup.detail`. `desktop.observe` refused with the same reason. The pane shows the reason and Retry | `06-bridge-networked-gateway-unavailable.png` |

## Not covered

- A real model: the stub model calls the same `browser` tool a real model calls.
- A before-run of the bridge case on `deb29de4b0`: the unit test in `environments.session.test.ts` shows it reported `available` before the fix.
- Rootless Docker and arm64.
