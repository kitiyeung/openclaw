# Reads before each reply in a long chat

The workload behind the numbers of openclaw/openclaw#235061. It starts a real Gateway with a throwaway state folder and a scripted model, and sends messages to one long chat.

```sh
git checkout <head of the pull request>
git apply bench.patch            # an off switch for the change, and one log line for each read
pnpm install && pnpm openclaw --version
./run-all.sh "$PWD" /tmp/long-chat   # about 13 minutes, one run at a time
```

- `bench.mjs <checkout> <work folder> <case> <arm> <port>` does one run.
- Cases: `compact` (24,000 old entries, two kept messages, a compaction, 560 newer ones), `reset` (24,000 old entries, a reset, 560 newer ones), `order` (two compactions that the file holds in the reverse of the chat order), `reply` (24,000 old entries, then a model setting, an archived message and a kept question whose reply is stored before it), `label` (24,000 old entries, a reset, 560 newer ones, a question with no answer, and a label on a message from before the reset), `none` (3,360 entries, no reset or compaction), `rewrite` (24,000 old entries, a stored background result, an archived message, then the first message that a compaction keeps; the small context engine in `engine.mjs` rewrites the stored result in its foreground maintenance).
- Arms: `candidate` is the pull request. `baseline` is the same build with the change off.
- `order` is the time in ms of the checks for labels and for the stored order.
- `loaded` counts the entries whose content was read and decoded, `held` the ones reused from memory. A line with `"read":"memory"` needed no database read.
- `rewrite` prints `stored`: the saved chat, opened again after the runs, at the edge of the kept part.
- `PROFILE_DIR=<folder> node bench.mjs ... reset <arm> <port>` writes CPU profiles of the main thread and, through `worker-profile.mjs`, of each worker thread. `threads.mjs <folder>` sums the ones of the threads that read the chat database, `top.mjs <folder>` lists every thread.
- `summary.mjs <work folder>` prints the median, the p95 (nearest rank) and the range.

Rule, written before the series of five: the change counts as a win when the median time of the reads falls by half or more in the first message, and no median of "message to model" gets worse. It counts as a regression when the messages sent to the model differ between the arms.

`random-chats.test.ts` compares the shorter read with the original one on random small chats. Copy it to `src/config/sessions/`, change `SEED` for another series, and run it with `pnpm vitest run`. The session's own `model` and `thinkingLevel` fields are not compared, because a reply does not take its model from them.

`random-rewrites.test.ts` rewrites the same targets in two copies of a random small chat, with and without the change. In about half of them it first goes back to an earlier message in memory, with `branchAsync`.

`results/runs.jsonl` holds the runs of commit `a5378ef8207`. An earlier series of the `reset` case on the same build ran while the machine was about twice as slow. It is kept in `results/reset-slow-machine.jsonl`, with its own summary.

The `rewrite` rows in `results/runs.jsonl` and `bench.patch` are from the later head `1989cfe9ede`; the other rows are from `d9919c6da3b`.

Head runs (`204b576be6d`), in `head/`: `compact` (24,000 old entries, two kept messages, a compaction, 560 newer ones), `compact-reply` (24,000 old entries that end with a reply, one kept question, a compaction). `PAUSE=<ms>` sets the wait between messages. `pause-runs.txt` shows how that wait moves the extra read; its trace lines came from a separate debug build, and the patch does not print them.

Runs on the head with the last repair, in `head2/`: `pending` (about 7,600 old entries that fit the limits, and a large stored background result that pushes the chat over) and one `compact-reply` run of each side.

Runs on the last head (`93004682b1d`), in `head3/`: `fork` (a chat with 24,000 old entries, two kept messages, a compaction and 8 newer entries, stored with `session.transcriptStorage: v2`; a Gateway forks it once, and each run starts a new Gateway on a copy and sends five messages to the fork) and one `compact-reply` run of each side. `fork-seed.mts` writes the parent with OpenClaw's own writer, because an imported chat stays in the V1 storage. `fork` in a result line counts the entries that the fork shares, those it stores itself, and its active branch before the first message.

```sh
git apply bench.patch && pnpm install && pnpm build:runtime
./run-fork.sh "$PWD" /tmp/fork-chat   # about 5 minutes
```

Case `reset` on the head `1dae52d7845`, five starts of each side in turn, is in `head9/`; `bench.patch` applies to that head. Runs on `7d3ab4a426f`, in `head8/` (`head8/restore/` has the rewrite cases and the reply after a compaction, from `run-restore.sh`; the heads before, `e0a37da5d09`, `611ade03b03` and `6a7e22c14ce`, are in `head7/`, `head6/` and `head5/`): `reset` (five starts of each side in turn, each a cold message and four warm ones), then one start of each side of `compact`, `pending`, `fork`, `order`, `label` and `none`. `requests.txt` has the number of messages and a digest of each model request.

```sh
git apply bench.patch && pnpm install && pnpm build:runtime
./run-head.sh "$PWD" /tmp/head-chat   # about 20 minutes, one run at a time
node requests-digest.mjs /tmp/head-chat
```

OpenClaw gives the recall of project memory a time budget. In every run but one it ran out in the first message, and the request then has a "Project Memory" section that says so, and a note in the next message that removes it. The first `reset` run with the change was inside the budget and has neither. The last digest of each line leaves the section and the note out.
