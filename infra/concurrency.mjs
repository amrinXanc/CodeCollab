import { member } from "./test-account.mjs";
import assert from "node:assert/strict";
import { io } from "socket.io-client";

const base = "http://127.0.0.1:" + Number(process.env.CODECOLLAB_PORT || 3002);
const sockets = [];
async function session() {
  const { cookie, workspace } = await member(base);
  const socket = io(base, {
    transports: ["websocket"],
    extraHeaders: { cookie },
    auth: { key: workspace.id },
    reconnection: false,
  });
  sockets.push(socket);
  const state = await socket.timeout(35000).emitWithAck("join");
  assert(!state.error, state.error);
  const { key, path } = state.files.find((f) => f.path.endsWith(".js"));
  return (source) =>
    socket
      .timeout(35000)
      .emitWithAck("action", { type: "run", key, path, source });
}

try {
  const ready = await (await fetch(base + "/health/ready")).json();
  assert.equal(ready.execution, "queue");
  assert.equal(ready.ready, true);
  const clients = await Promise.all(Array.from({ length: 3 }, session));
  const start = performance.now();
  await Promise.all(
    Array.from({ length: 12 }, async (_, i) => {
      const result = await clients[i % clients.length](
        "console.log(" + i + ")",
      );
      assert.equal(result.output, i + "\n", result.error);
    }),
  );
  console.log(
    "12 runs across 3 users passed in",
    Math.round(performance.now() - start),
    "ms",
  );
  const interrupted = await clients[0]("while (true) {}");
  assert.match(interrupted.error, /interrupted|timed out/);
  assert.equal((await clients[0]("print(42)")).output, "42\n");
  console.log("Timeout and recovery passed");
} finally {
  for (const socket of sockets) socket.disconnect();
}
