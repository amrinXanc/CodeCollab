import { request } from "node:http";

export function executorRequest(socketPath, job) {
  return new Promise((resolve, reject) => {
    const data = job && JSON.stringify(job);
    const req = request(
      {
        socketPath,
        agent: false,
        method: job ? "POST" : "GET",
        path: job ? "/run" : "/ready",
        signal: AbortSignal.timeout(job ? 12500 : 2000),
        headers: job ? { "Content-Length": Buffer.byteLength(data) } : {},
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          if (job && res.statusCode === 503)
            return resolve({ error: "Runner busy. Try again in a moment." });
          return reject(Error("Executor unavailable"));
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("error", reject);
        res.on("data", (chunk) => {
          body += chunk;
          if (body.length > 256000)
            res.destroy(Error("Executor response too large"));
        });
        res.on("end", () => {
          if (!job)
            return body === "ok"
              ? resolve(true)
              : reject(Error("Executor not ready"));
          try {
            const result = JSON.parse(body);
            resolve({
              output:
                typeof result.output === "string"
                  ? result.output.slice(0, 32000)
                  : "",
              error:
                typeof result.error === "string"
                  ? result.error.slice(0, 2000)
                  : undefined,
              ms: Number.isFinite(result.ms) ? result.ms : undefined,
            });
          } catch {
            reject(Error("Invalid executor response"));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(data);
  });
}
