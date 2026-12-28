import fs from "node:fs";
import { randomBytes } from "node:crypto";
const values = ["POSTGRES_PASSWORD", "REDIS_PASSWORD", "JWT_SECRET"].map(
  (name) => name + "=" + randomBytes(32).toString("hex"),
);
fs.writeFileSync(
  ".env.compose",
  values.join("\n") + "\nCODECOLLAB_PORT=3002\n",
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Generated .env.compose for the isolated Compose stack. Keep this file private.",
);
