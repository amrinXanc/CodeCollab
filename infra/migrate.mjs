// Offline, one-way copy. Run only with the local PGlite server stopped.
import assert from "node:assert/strict";
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { PGlite } from "@electric-sql/pglite";
import { services } from "./windows.mjs";
const local = process.argv.includes("--windows");
if (local) await services();
assert(process.env.DATABASE_URL, "Set DATABASE_URL for the empty destination");
assert(
  fs.existsSync(".data/postgres/PG_VERSION"),
  "No embedded database found",
);
const { db, init } = await import("../database.mjs");
const source = new PGlite("./.data/postgres");
const old = new PrismaClient({ adapter: new PrismaPGlite(source) });
const models = [
  "user",
  "session",
  "workspace",
  "membership",
  "interviewRoom",
  "savedProblem",
];
try {
  await init();
  const all = [];
  for (const key of models) all.push([key, await old[key].findMany()]);
  await db.$transaction(
    async (t) => {
      for (const [key, rows] of all) {
        assert.equal(
          await t[key].count(),
          0,
          "Destination must be empty: " + key,
        );
        if (rows.length) await t[key].createMany({ data: rows });
        const sort = (list) =>
          list.sort((a, b) =>
            (a.id || a.roomId + a.userId).localeCompare(
              b.id || b.roomId + b.userId,
            ),
          );
        const copied = await t[key].findMany();
        try {
          assert.deepStrictEqual(sort(copied), sort(rows));
        } catch {
          throw Error("Destination differs: " + key);
        }
        console.log("Verified", key, rows.length);
      }
    },
    { timeout: 120000 },
  );
  if (local)
    fs.writeFileSync(
      ".data/windows-standalone",
      "Local PostgreSQL and Redis enabled.\n",
    );
  console.log("Committed verified copy. Original files retained.");
} finally {
  await Promise.all([old.$disconnect(), db.$disconnect()]);
  if (!source.closed) await source.close();
}
