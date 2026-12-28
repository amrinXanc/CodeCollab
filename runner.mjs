import { languages } from "./languages.mjs";
import { redis, redisUrl, prefix, heartbeat } from "./shared.mjs";
import { randomUUID } from "node:crypto";
const capacity = Number(process.env.MAX_PENDING_RUNS || 64);
if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000)
  throw Error("Invalid MAX_PENDING_RUNS");
let queue,
  events,
  active = 0;
if (redis) {
  const { Queue, QueueEvents } = await import("bullmq");
  const connection = { url: redisUrl };
  queue = new Queue("runs", {
    prefix,
    connection: { ...connection, maxRetriesPerRequest: 1 },
    streams: { events: { maxLen: 500 } },
  });
  events = new QueueEvents("runs", { prefix, connection });
  for (const c of [queue, events]) {
    c.setMaxListeners(capacity + 20);
    c.on("error", (e) => console.error("Queue unavailable", e.code || e.name));
    await c.waitUntilReady();
  }
}
export const workerReady = async () =>
  !redis || !!(redis.isReady && (await redis.exists(heartbeat)));
export async function closeRunner() {
  if (queue) await Promise.all([queue.close(), events.close()]);
}
export async function run(lang, source, stdin = "", uid = "system", project) {
  if (lang === "java" || !languages.some((l) => l.id === lang))
    return { error: "Unsupported server runtime" };
  if (typeof stdin !== "string" || stdin.length > 16000)
    return { error: "Input exceeds 16K characters" };
  if (typeof source !== "string" || source.length > 64000)
    return { error: "Source exceeds 64K characters" };
  const busy = { error: "Runner busy. Try again in a moment." };
  if (!queue) {
    if (active >= 4) return busy;
    active++;
    try {
      const { execute } = await import("./execute.mjs");
      return await execute({ lang, source, stdin, project });
    } finally {
      active--;
    }
  }
  // Reserve an expiring slot atomically across producers. No silent inline fallback on outages.
  const key = prefix + ":pending",
    userKey = prefix + ":pending:" + uid,
    ticket = randomUUID(),
    now = Date.now();
  let job, accepted;
  try {
    if (!(await workerReady()))
      return { error: "Runner unavailable. Check the worker." };
    accepted = await redis.eval(
      `for _,key in ipairs(KEYS) do
         redis.call('ZREMRANGEBYSCORE',key,'-inf',ARGV[1])
       end
       if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) or
          redis.call('ZCARD',KEYS[2])>=4 then return 0 end
       for _,key in ipairs(KEYS) do
         redis.call('ZADD',key,ARGV[3],ARGV[4])
         redis.call('EXPIRE',key,60)
       end
       return 1`,
      {
        keys: [key, userKey],
        arguments: [String(now), String(capacity), String(now + 40000), ticket],
      },
    );
    if (!accepted) return busy;
    job = await queue.add(
      "execute",
      { lang, source, stdin, project, deadline: now + 30000 },
      {
        jobId: ticket,
        attempts: 2,
        backoff: { type: "fixed", delay: 300 },
        removeOnComplete: { age: 60, count: 100 },
        removeOnFail: { age: 60, count: 50 },
      },
    );
    return await job.waitUntilFinished(events, 32000);
  } catch {
    return { error: "Runner unavailable or job expired. Please retry." };
  } finally {
    if (accepted)
      await redis
        .multi()
        .zRem(key, ticket)
        .zRem(userKey, ticket)
        .exec()
        .catch(() => {});
    if (job) await job.remove().catch(() => {});
  }
}
