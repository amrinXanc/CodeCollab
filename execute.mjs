import { fork, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
export function execute({ lang, source, stdin, project }) {
  return new Promise((resolve) => {
    if (project || lang !== "python" || process.env.DOCKER_RUNNER !== "1") {
      const quick = lang === "javascript" || lang === "typescript";
      // Keep jobs outside the queue process. Never inherit service secrets or Node options.
      const child = fork(
        new URL(quick ? "./quick.mjs" : "./wasm.mjs", import.meta.url),
        [],
        {
          env:
            process.platform === "win32"
              ? { SystemRoot: process.env.SystemRoot }
              : {},
          execArgv: ["--max-old-space-size=192", "--wasm-max-mem-pages=4096"],
          stdio: ["ignore", "ignore", "ignore", "ipc"],
          windowsHide: true,
        },
      );
      let result;
      const stop = (value) => {
        if (result) return;
        result = value;
        child.kill("SIGKILL");
      };
      const failure = { error: "Execution stopped" };
      const timer = setTimeout(
        () => stop({ error: "Execution timed out" }),
        quick ? 4500 : 10000,
      );
      child.once("message", (msg) =>
        stop({
          output:
            typeof msg?.output === "string" ? msg.output.slice(0, 32000) : "",
          error:
            typeof msg?.error === "string"
              ? msg.error.slice(0, 2000)
              : undefined,
          ms: msg?.ms,
        }),
      );
      child.on("error", () => stop(failure));
      // Keep the concurrency slot until the process has actually exited.
      child.once("close", () => {
        clearTimeout(timer);
        resolve(result || failure);
      });
      child.send({ lang, source, stdin, project }, (err) => {
        if (err) stop(failure);
      });
    } else {
      const start = Date.now(),
        name = "codecollab-" + randomUUID();
      const proc = spawn("docker", [
        "run",
        "--pull=never",
        "--rm",
        "--name",
        name,
        "-i",
        "--network=none",
        "--memory=64m",
        "--cpus=0.5",
        "--pids-limit=16",
        "--cap-drop=ALL",
        "--read-only",
        "--security-opt=no-new-privileges",
        "--user=65534",
        "python:3.12-alpine",
        "python",
        "-I",
        "-c",
        source,
      ]);
      let output = "";
      const timer = setTimeout(() => {
        spawn("docker", ["rm", "-f", name]).on("error", () => {});
        resolve({ error: "Execution timed out" });
      }, 5000);
      for (const stream of [proc.stdout, proc.stderr])
        stream.on("data", (x) => {
          if (output.length < 32000)
            output += x.toString().slice(0, 32000 - output.length);
        });
      proc.on("error", () => resolve({ error: "Docker unavailable" }));
      proc.on("close", (code) => {
        clearTimeout(timer);
        resolve({
          output,
          error: code ? "Python exited with code " + code : null,
          ms: Date.now() - start,
        });
      });
      proc.stdin.on("error", () => {});
      proc.stdin.end(stdin);
    }
  });
}
