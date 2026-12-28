import fs from "node:fs";
import { randomBytes } from "node:crypto";
const values = ["POSTGRES_PASSWORD", "REDIS_PASSWORD", "JWT_SECRET"].map(
  (name) => name + "=" + randomBytes(32).toString("hex"),
);
const mode = process.argv[2] || "compose";
if (!["compose", "preview", "cloud"].includes(mode))
  throw Error("Expected compose, preview or cloud");
const filename = ".env." + mode;
const settings = {
  compose: "CODECOLLAB_PORT=3002",
  preview: "SITE_HOST=localhost",
  cloud:
    "SITE_HOST=\nGOOGLE_CLIENT_ID=\nGOOGLE_CLIENT_SECRET=\nSMTP_URL=\nMAIL_FROM=",
};
fs.writeFileSync(filename, values.join("\n") + "\n" + settings[mode] + "\n", {
  flag: "wx",
  mode: 0o600,
});
console.log("Generated " + filename + ". Keep this file private.");
