import { randomUUID } from "node:crypto";
import { createClient } from "redis";
export const redisUrl = process.env.REDIS_URL;
export const prefix = process.env.CC_NAMESPACE || "codecollab";
if (!/^[a-zA-Z0-9_-]{1,50}$/.test(prefix)) throw Error("Invalid CC_NAMESPACE");
export const redis = redisUrl
  ? createClient({
      url: redisUrl,
      disableOfflineQueue: true,
      socket: { connectTimeout: 4000 },
    })
  : null;
export function observe(client) {
  client.on("error", (e) =>
    console.error("Redis connection error:", e.code || e.name),
  );
  return client;
}
if (redis) await observe(redis).connect();
const counters = new Map();
const locks = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of counters) if (v.until <= now) counters.delete(k);
}, 60000).unref();
export async function allow(bucket, max, seconds = 60, cost = 1) {
  const key = prefix + ":rate:" + bucket;
  if (redis) {
    const count = await redis.eval(
      `local n=tonumber(redis.call('GET',KEYS[1]) or 0)
       local cost=tonumber(ARGV[2])
       if n+cost>tonumber(ARGV[3]) then return 0 end
       redis.call('INCRBY',KEYS[1],cost)
       if n==0 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end
       return 1`,
      { keys: [key], arguments: [String(seconds), String(cost), String(max)] },
    );
    return count === 1;
  }
  let c = counters.get(key);
  if (!c || c.until <= Date.now()) {
    c = { until: Date.now() + seconds * 1000, n: 0 };
    counters.set(key, c);
  }
  if (c.n + cost > max) return false;
  c.n += cost;
  return true;
}
export async function httpLimit(req, res, next) {
  try {
    const path = req.path.toLowerCase();
    const auth = path.startsWith("/auth/");
    if (
      !(await allow(
        (auth ? "auth:" : "http:") + req.ip,
        auth ? 30 : 300,
        auth ? 600 : 60,
      ))
    )
      return res
        .status(429)
        .json({ error: "Too many requests. Try again shortly." });
    next();
  } catch {
    res.status(503).json({ error: "Service temporarily unavailable." });
  }
}
// Cross-process lease. The owner token prevents an expired request from releasing a newer lease.
export async function claim(resource, ttl = 110) {
  const key = prefix + ":lease:" + resource,
    token = randomUUID();
  if (!redis) {
    if (locks.has(key)) return null;
    locks.set(key, token);
    return async () => {
      locks.delete(key);
    };
  }
  if (!(await redis.set(key, token, { NX: true, EX: ttl }))) return null;
  return async () =>
    redis.eval(
      "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
      { keys: [key], arguments: [token] },
    );
}
export async function cached(name, ttl, load) {
  if (!redis) return load();
  const key = prefix + ":cache:" + name;
  const hit = await redis.get(key);
  if (hit) return JSON.parse(hit);
  const data = await load();
  if (!data?.error) await redis.set(key, JSON.stringify(data), { EX: ttl });
  return data;
}
export async function invalidate(name) {
  if (redis) await redis.del(prefix + ":cache:" + name);
}
export const heartbeat = prefix + ":worker:ready";
