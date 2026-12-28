import { createServer } from "node:http";
import { lstatSync, unlinkSync, chmodSync } from "node:fs";
import { execute } from "./execute.mjs";
import { languages } from "./languages.mjs";

// Only the queue worker shares this directory. No TCP listener or Redis client.
const socket = "/ipc/executor.sock";
if (lstatSync(socket, { throwIfNoEntry: false })?.isSocket())
  unlinkSync(socket);
let active = 0;
const server = createServer(
  { requestTimeout: 12000, headersTimeout: 5000 },
  async (req, res) => {
    if (req.method === "GET" && req.url === "/ready") return res.end("ok");
    if (req.method !== "POST" || req.url !== "/run")
      return res.writeHead(404).end();
    const size = Number(req.headers["content-length"]);
    if (!Number.isInteger(size) || size <= 0 || size > 4 * 1024 * 1024)
      return res.writeHead(413).end();
    if (active >= 2) return res.writeHead(503).end();
    active++;
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const job = JSON.parse(Buffer.concat(chunks).toString());
      if (
        !Number.isFinite(job.deadline) ||
        job.deadline <= Date.now() ||
        job.lang === "java" ||
        !languages.some((l) => l.id === job.lang) ||
        typeof job.source !== "string" ||
        job.source.length > 64000 ||
        typeof job.stdin !== "string" ||
        job.stdin.length > 16000
      )
        return res.writeHead(400).end();
      const result = await execute(job);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(result));
    } catch {
      res.writeHead(500).end();
    } finally {
      active--;
    }
  },
);
server.maxConnections = 16;
server.listen(socket, () => chmodSync(socket, 0o600));
process.once("SIGTERM", () => server.close());
