import { redis, heartbeat } from "../shared.mjs";
process.exitCode = (await redis.exists(heartbeat)) ? 0 : 1;
await redis.close();
