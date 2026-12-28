import { Worker } from "bullmq";
import { redis, prefix, redisUrl, heartbeat } from "./shared.mjs";
import { executorRequest } from "./executor-client.mjs";
const socket = process.env.EXECUTOR_SOCKET;
if (process.env.NODE_ENV === "production" && !socket)
  throw Error("Production requires an isolated executor.");
const execute = socket
  ? (job) => executorRequest(socket, job)
  : (await import("./execute.mjs")).execute;
if (!redis) throw Error("REDIS_URL is required for an execution worker.");
const concurrency = Number(process.env.WORKER_CONCURRENCY || 3);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16)
  throw Error("Invalid WORKER_CONCURRENCY");
const worker = new Worker(
  "runs",
  async (job) => {
    if (job.data.deadline <= Date.now())
      return { error: "Job expired before execution." };
    return execute(job.data);
  },
  {
    prefix,
    connection: { url: redisUrl },
    concurrency,
    lockDuration: 15000,
    stalledInterval: 5000,
    maxStalledCount: 1,
  },
);
worker.on("error", (e) => console.error("Worker error", e.code || e.name));
worker.on("failed", (job) => console.error("Job failed", job?.id));
await worker.waitUntilReady();
const beat = async () => {
  if (socket) await executorRequest(socket);
  await redis.set(heartbeat, "1", { EX: 10 });
};
await beat();
console.log("Execution worker ready, concurrency", concurrency);
const timer = setInterval(() => beat().catch(() => {}), 3000);
async function stop() {
  clearInterval(timer);
  await worker.close();
  await redis.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
process.once("disconnect", stop);
