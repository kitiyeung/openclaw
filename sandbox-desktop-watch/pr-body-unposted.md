Closes #215944
Builds on #216518

> **For the maintainers of #216518.** This draft is not a competing fix. It is #216518's own head (`deb29de4b0`) plus follow-up commits that answer the open review asks, so ClawSweeper and CI can review them where you can see the result. To take them, fast-forward #216518's branch:
>
> ```sh
> git fetch https://github.com/kitiyeung/openclaw fix/sandbox-desktop-observer
> git merge --ff-only FETCH_HEAD
> ```
>
> Maintainer edits are allowed on this branch. When #216518 has the commits, or merges, this draft closes.

## What Problem This Solves

An operator who turns on a headed Docker sandbox browser cannot watch it, or take it over to clear a bot check or finish a sign-in. OpenClaw makes a noVNC watch URL on every sandboxed turn, but no log, CLI, Control UI view or RPC gives it to the operator (#215944). #216518 adds the sandbox browser to the Control UI Desktop pane. These commits fix what the reviews and a live run found in it:

1. An attached worker that is starting or failed lost its own Desktop status, to Host Desktop or to an unavailable sandbox browser.
2. A Gateway that cannot reach the Docker host's loopback (for example, in a bridge-networked container) advertised the sandbox browser as available.
3. The pop-out of an unavailable sandbox browser fell back to the picker, without the reason or Retry.
4. When the browser container restarts, an open view-only pane froze on the last frame.
5. The pane showed an empty `about:blank` tab while the agent worked.
6. A slow or failed Docker lookup hid the status of an attached worker.
7. The open pane disconnected with `authority_revoked` while the agent worked, because every stream chunk read session facts that are unavailable while a session write is pending.

## User Impact

An operator with `operator.admin` opens a session's running sandbox browser from the Desktop pane or its pop-out. It opens view-only, and **Take control** gives keyboard and mouse. Each open gets a fresh one-use ticket.

- The pane shows the page that the agent opens, and stays connected through the agent's turns.
- An attached worker without a desktop keeps its own status ("Starting your device", or its own error with **Retry**), also when the session's sandbox browser is unavailable.
- An unavailable sandbox browser gives its reason in the pane, with **Retry**, and in the pop-out, with **Reconnect**. The pop-out always stays on its own browser, also when that browser is stopped.
- When the browser restarts, the pane shows "desktop stream closed" with **Reconnect**.

Explicit choices still win: a Desktop source that the operator selects, and an attached worker's own desktop. No config keys are added. The `operator.admin`, session access, browser enablement and sandbox tool policy checks still run before a ticket is issued.

## Why This Change Was Made

**Background tabs (#105356).** The browser tool opens its page with `Target.createTarget`, `background: true`, so that an agent does not take focus in a person's own browser. Nobody works in the sandbox browser's window, so there the reason does not apply. The sandbox bridge now sets an internal flag when it serves a live view, and `openTab` focuses the new tab after its navigation checks. Every other browser keeps the background tab. The flag is not in the plugin SDK.

**Current-chat Desktop (#211923).** That change opens the chat's attached machine, keeps an explicit choice, and uses Host Desktop only for a chat without an open attachment. This branch restores that order: an attached worker's status comes first, and the sandbox browser takes its place only when it can be watched and the worker has no desktop. A failed browser lookup keeps the worker's status and logs a warning. The pop-out names its source, so it asks `desktop.observe` for that browser directly instead of the automatic choice.

**One admission.** `desktop.observe` checks the operator, the session and the browser, and the ticket is checked once more at the upgrade. After that the stream belongs to its connection. It closes when that connection ends or is invalidated, or when the session is reset, replaced or deleted. It no longer reads session facts for each chunk.

Commits on #216518's head:

- `aa2677ae32`, `8de9e6e7cd`, `fe94a768f3`, `346601ff64`: worker status, pop-out.
- `280e994c5e`, `cfb70a1cee`: reachability check with the existing `probeTcpListener`, and its docs.
- `264d41c179`: the bridge closes the viewer when `ws`'s stream emits `end` without `close`.
- `0c484aa5ae`, `5112d06d0c`: opened tab in front; flag kept out of the plugin SDK.
- `2a7fca6cb1`, `58636eb528`: one admission, no session read per chunk.
- `2ebabddf2a`, `c13f68a738`: merge `main`. Agent questions keep their three Desktop sources (`QuestionDesktopSourceSchema`), so a question cannot name a sandbox browser.

## Open question for the maintainers

When a chat has no attached desktop, Host Desktop is configured and a sandbox browser runs, which one opens first? #216518 opens the sandbox browser, and this branch keeps that. The other choice is to keep Host Desktop first and offer the sandbox browser beside it. The proof below does not depend on the answer.

## Evidence

**Real Gateway at `346601ff64`** (this head), Linux x86_64 Docker host, headed `openclaw-sandbox-browser:trixie-slim`, sandbox mode `all`. A local stub model calls the agent's real `browser` tool. The Control UI was driven with Playwright, and its WebSocket frames were recorded.

| Run | Before | After (this head) |
| --- | --- | --- |
| Agent runs four turns while the open page keeps changing | `2ebabddf2a`: "Desktop disconnected, `authority_revoked`" | One observer connection stays open (log below) |
| The conversation is reset | | The observer closes with 4006 `authority_revoked` right after the reset |
| The operator's device is removed | | The operator socket closes with 4001 `device removed`, and the observer with 4006 |
| Docker does not answer (daemon paused) while an attached worker starts | the status call fails | The worker's `starting` status after the 5 s lookup limit, and a warning in the Gateway log |
| Pop-out while the browser container is stopped | the picker with all desktops | The reason and **Reconnect**; after `docker start`, **Reconnect** opens the same browser |
| Pop-out, Gateway in a bridge-networked container | `deb29de4b0`: `"status":"available"`, a ticket, then `ECONNREFUSED` | The reason and **Reconnect** |

What the operator's browser saw (close codes and received bytes on the observer socket, tickets left out, [full log](https://github.com/kitiyeung/openclaw/blob/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/connection-lifecycle.txt)):

```text
   0.3s agent turn: open a page
  12.9s operator open
  19.0s observer open
  24.6s pane open {"id":"observer","open":true,"received":156300}
  27.6s agent turn 1 ok=true {"id":"observer","open":true,"received":242078}
  30.5s agent turn 2 ok=true {"id":"observer","open":true,"received":308026}
  33.4s agent turn 3 ok=true {"id":"observer","open":true,"received":409517}
  36.1s agent turn 4 ok=true {"id":"observer","open":true,"received":464563}
  36.4s conversation reset (sessions.reset)
  37.6s observer close code=4006 reason="authority_revoked" received=493281
  40.7s after reset {"id":"observer","open":false,"received":493281}
  40.8s agent turn in the new conversation
  44.1s operator open
  45.2s observer open
  56.0s pane open again {"id":"observer","open":true,"received":259317}
  57.3s paired Control UI devices 3
  59.3s before access loss {"id":"observer","open":true,"received":306607}
  59.3s operator's device removed (devices remove)
  60.7s operator close code=4001 reason="device removed" 
  60.8s observer close code=4006 reason="authority_revoked" received=329146
  61.6s operator open
  62.8s new observer open
  67.6s after removal {"id":"new observer","open":true,"received":153499}
```

The last line is a new connection: this test operator is on loopback with a valid Gateway token, so its device pairs again by itself and gets a new ticket.

| Four turns, one connection | After the reset | Pop-out, browser stopped |
| --- | --- | --- |
| ![turns](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/25-four-turns-one-connection.png) | ![reset](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/26-closes-on-reset.png) | ![pop-out](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/27-popout-browser-stopped.png) |

**Real Gateway at `58636eb528`**. Later commits change only the browser lookup in the status call, the pop-out's source and one message, and merge `main`:

| Run | Before | After |
| --- | --- | --- |
| Agent opens a page, then a second one | `928cfc3fdb`: the pane shows `about:blank`; the page is in the tab behind it | Each page comes to the front of the open pane |
| Take control, click, type, submit | not possible on the page: the empty tab is in front | `desktop.observe` with `control:true`, new ticket; the page shows "Submitted: typed in the pane" |
| Bridge-networked Gateway, attached worker starting | falls through to another source | "Starting your device…", polled until the worker settles |
| Same Gateway, that worker failed | falls through to another source | The worker's own error and **Retry** |

The worker comes from a small test provider plugin that waits 75 s and then throws `WorkerProviderError`. The before state of the worker rows and of the stopped pop-out comes from the code and the regression cases, not from a live run.

| Take control, typed and submitted | Worker starting | Worker failed |
| --- | --- | --- |
| ![take control](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/19-merged-take-control.png) | ![starting](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/21-worker-starting-sandbox-unavailable.png) | ![failed](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/22-worker-failed-sandbox-unavailable.png) |


**Earlier runs**, before the first merge of `main` (after: `928cfc3fdb`, before: `deb29de4b0`):

| Step | Result |
| --- | --- |
| Replay a used ticket | Refused at the upgrade, no socket (1006) |
| Open the pane 80 s and 165 s after the agent's last turn | Connected on a fresh ticket |
| `docker restart` the browser container, before | The view-only pane froze: canvas unchanged for 96 s, no close |
| Same, after | Closed at once; Reconnect opened the restarted browser |

Real use: an agent on a real model, on an arm64 Gateway with rootless Docker that runs these commits (to `0c484aa5ae`) on 2026.12.19. Grey boxes with a label are redactions (chat and session names):

| Real use, view-only | Real use, take control |
| --- | --- |
| ![Real use, view-only](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/14-real-use-view-only.png) | ![Real use, take control](https://raw.githubusercontent.com/kitiyeung/openclaw/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch/15-real-use-take-control.png) |

All pictures are in [the picture folder](https://github.com/kitiyeung/openclaw/tree/6c56bf1b6e3112adea3e3769fc1b78e0098f5d8f/sandbox-desktop-watch). The black area around the browser is empty desktop, not a redaction: the sandbox screen is 1280x800 and Chromium opens a 1050x780 window.

**Tests** on this head, Node 24: `sandbox-observe.integration`, `observe-bridge`, `environments.session` and `environments.desktop` (31), `desktop-panel-session` (22), `browser.create` (30) and `server-context.tab-selection-state` with `bridge-server.auth` (47) passed; one more `bridge-server.auth` case needs IPv6, which the test machine does not have. `pnpm build` passed, and so did the type checks, lint and guards that `pnpm check:changed` selects against the merged `main`. New cases cover the worker states, a failed browser lookup, the pop-out, the refused ticket, the opened tab and a failed focus. The stream fix has no new test: it removes the session read from the stream, and the runs above show the effect.

**Gaps, still open:**

- Mouse-wheel scrolling through the pane is not tested.
- The pane does not follow the agent when it acts in another tab that is already open, unless the agent focuses that tab.
- No full CI run on this head.
