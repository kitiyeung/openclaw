# Reads before each reply in a long chat

The workload behind the numbers of openclaw/openclaw#235061. It starts a real Gateway with a throwaway state folder and a scripted model, and sends messages to one long chat.

```sh
git checkout <head of the pull request>
git apply bench.patch            # an off switch for the change, and one log line for each read
pnpm install && pnpm openclaw --version
./run-all.sh "$PWD" /tmp/long-chat   # about 12 minutes, one run at a time
```

- `bench.mjs <checkout> <work folder> <case> <arm> <port>` does one run.
- Cases: `reset` (24,000 old entries, a reset, 560 newer ones), `order` (two compactions that the file holds in the reverse of the chat order), `none` (3,360 entries, no reset or compaction).
- Arms: `candidate` is the pull request. `baseline` is the same build with the change off. `previous` is the cut that `ac83ba3f27a` used.
- `loaded` counts the entries whose content was read and decoded, `held` the ones reused from memory. A line with `"read":"memory"` needed no database read.
- `summary.mjs <work folder>` prints the median, the p95 (nearest rank) and the range.

Rule, written before the series of five: the change counts as a win when the median time of the reads falls by half or more in the first message, and no median of "message to model" gets worse. It counts as a regression when the messages sent to the model differ between the arms.
