import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const docker = (...args) =>
  execFileSync("docker", args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 15000,
  }).trim();
const compose = (...args) =>
  docker("compose", "--env-file", ".env.compose", ...args);
const executor = compose("ps", "-q", "executor");
assert(executor, "Start the Compose executor first.");
const read = (field) =>
  JSON.parse(
    docker("inspect", "--format", "{{json ." + field + "}}", executor),
  );
assert.equal(read("HostConfig.NetworkMode"), "none");
assert.equal(read("HostConfig.ReadonlyRootfs"), true);
assert.equal(read("HostConfig.Privileged"), false);
assert.equal(read("Config.User"), "node");
assert(read("HostConfig.CapDrop").includes("ALL"));
assert(read("HostConfig.SecurityOpt").includes("no-new-privileges:true"));
for (const [field, limit] of Object.entries({
  PidsLimit: 128,
  Memory: 2 ** 30,
  MemorySwap: 2 ** 30,
  NanoCpus: 2e9,
})) {
  const value = read("HostConfig." + field);
  assert(value > 0 && value <= limit, field + " limit missing or too high");
}
const mounts = read("Mounts").filter((m) => m.Type !== "tmpfs");
assert.deepEqual(
  mounts.map((m) => [m.Type, m.Destination]),
  [["volume", "/ipc"]],
);
// Run checks in the containers so configuration values never enter test logs.
compose(
  "exec",
  "-T",
  "executor",
  "node",
  "-e",
  `
  const keys=Object.keys(process.env);
  if(keys.some(k=>/SECRET|TOKEN|PASSWORD|DATABASE|REDIS|SMTP|CREDENTIAL|API_KEY/.test(k)))process.exit(1);
`,
);
compose(
  "exec",
  "-T",
  "worker",
  "node",
  "--input-type=module",
  "-e",
  `
  import {executorRequest} from "./executor-client.mjs";
  if(process.env.EXECUTOR_SOCKET!=="/ipc/executor.sock")process.exit(1);
  await executorRequest(process.env.EXECUTOR_SOCKET);
`,
);
console.log(
  "Executor network, mounts, credentials, resource limits and worker connection passed.",
);
