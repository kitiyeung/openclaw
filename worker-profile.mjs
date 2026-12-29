// Preloaded with --import: profiles every worker thread, and writes the profile after each logged read and when the file "stop" appears.
// (`--cpu-prof` writes no file for a worker that is still alive when the Gateway exits.)
import fs from "node:fs";
import { Session } from "node:inspector";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import threads, { isMainThread, threadId } from "node:worker_threads";

const dir = process.env.BENCH_WORKER_PROFILE_DIR;
// The Gateway starts its database threads with their own arguments, so each new thread gets this file too.
const { Worker } = threads;
threads.Worker = class extends Worker {
  constructor(file, options = {}) {
    const own = (options.execArgv ?? process.execArgv).filter((a, i, all) => a !== import.meta.url && all[i + 1] !== import.meta.url);
    super(file, { ...options, execArgv: [...own, "--import", import.meta.url] });
    if (dir) this.once("online", () => fs.appendFileSync(path.join(dir, "threads.txt"), `${this.threadId} ${path.basename(String(file)).slice(0, 80)}\n`));
  }
};
syncBuiltinESMExports();
if (dir && !isMainThread) {
  const session = new Session();
  session.connect();
  session.post("Profiler.enable");
  session.post("Profiler.setSamplingInterval", { interval: 1000 });
  session.post("Profiler.start");
  let part = 0;
  const flush = () =>
    session.post("Profiler.stop", (error, result) => {
      if (!error) fs.writeFileSync(path.join(dir, `worker-${threadId}-${part++}.cpuprofile`), JSON.stringify(result.profile));
      session.post("Profiler.start");
    });
  // A thread can end before the Gateway does, so it also writes a part after each logged read.
  const write = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk, ...rest) => {
    if (String(chunk).startsWith("BENCH ")) setImmediate(flush);
    return write(chunk, ...rest);
  };
  const timer = setInterval(() => {
    if (!fs.existsSync(path.join(dir, "stop"))) return;
    clearInterval(timer);
    flush();
  }, 200);
  timer.unref();
}
