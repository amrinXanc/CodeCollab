import fs from "node:fs";
import { fork } from "node:child_process";
const local =
  fs.existsSync(".data/windows-standalone") &&
  !process.env.DATABASE_URL &&
  !process.env.REDIS_URL;
if (local) {
  const { services } = await import("./infra/windows.mjs");
  await services();
  // Only pass queue and runtime settings to the dedicated process.
  const allowed =
    /^(PATH|PATHEXT|WINDIR|SYSTEMROOT|TEMP|TMP|USERPROFILE|LOCALAPPDATA|REDIS_URL|CC_NAMESPACE|WORKER_CONCURRENCY)$/i;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => allowed.test(k)),
  );
  let stopping = false;
  let child;
  const launch = () => {
    child = fork(new URL("./worker.mjs", import.meta.url), [], {
      windowsHide: true,
      env,
    });
    child.once("exit", () => {
      if (!stopping) setTimeout(launch, 3000);
    });
  };
  launch();
  const shutdown = () => {
    stopping = true;
    if (child.connected) child.disconnect();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
await import("./server.mjs");
