import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";

fs.mkdirSync(".data", { recursive: true });
const external = process.env.DATABASE_URL;
const embedded = external ? null : new PGlite("./.data/postgres");
const adapter = external
  ? new PrismaPg({ connectionString: external })
  : new PrismaPGlite(embedded);
export const db = new PrismaClient({
  adapter,
  transactionOptions: { maxWait: 15000, timeout: 20000 },
});
export const whereMember = (userId, roomId) => ({
  userId_roomId: { userId, roomId },
});
export const valid = (s) => typeof s === "string" && /^[a-f0-9-]{36}$/.test(s);
export const clean = (s, n = 40) =>
  typeof s === "string" ? s.trim().slice(0, n) : "";
export async function init() {
  await db.$transaction(async (t) => {
    if (external)
      await t.$executeRawUnsafe("SELECT pg_advisory_xact_lock(174182001)");
    const [exists] =
      await t.$queryRaw`SELECT to_regclass('"Migration"') IS NOT NULL AS present`;
    if (!exists.present) {
      const sql = fs
        .readFileSync(new URL("./prisma/init.sql", import.meta.url), "utf8")
        .replace('CREATE TABLE "rooms"', 'CREATE TABLE IF NOT EXISTS "rooms"');
      for (const stmt of sql.split(";"))
        if (stmt.trim()) await t.$executeRawUnsafe(stmt);
    }
    if (!(await t.migration.findUnique({ where: { id: "interviews" } }))) {
      const ddl = fs.readFileSync(
        new URL("./prisma/interviews.sql", import.meta.url),
        "utf8",
      );
      for (const statement of ddl.split(";"))
        if (statement.trim()) await t.$executeRawUnsafe(statement.trim());
      await t.migration.create({ data: { id: "interviews" } });
    }
    if (!(await t.migration.findUnique({ where: { id: "account-links" } }))) {
      await t.$executeRawUnsafe(`ALTER TABLE "User"
        ADD COLUMN "google" TEXT UNIQUE,
        ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN "verifyHash" TEXT UNIQUE,
        ADD COLUMN "verifyUntil" TIMESTAMP(3),
        ADD COLUMN "resetHash" TEXT UNIQUE,
        ADD COLUMN "resetUntil" TIMESTAMP(3)`);
      await t.migration.create({ data: { id: "account-links" } });
    }
    if (
      !(await t.migration.findUnique({ where: { id: "registration-otp" } }))
    ) {
      await t.$executeRawUnsafe(
        'ALTER TABLE "User" ADD COLUMN "avatar" TEXT UNIQUE',
      );
      await t.$executeRawUnsafe(
        'CREATE TABLE "Photo" ("userId" TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE, data BYTEA NOT NULL)',
      );
      await t.$executeRawUnsafe(`CREATE TABLE "PendingSignup" (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
        password TEXT NOT NULL, existing TEXT, digest TEXT NOT NULL,
        attempts INTEGER NOT NULL, expires TIMESTAMP(3) NOT NULL)`);
      await t.migration.create({ data: { id: "registration-otp" } });
    }
    if (await t.migration.findUnique({ where: { id: "legacy" } })) return;
    if (!external)
      for (const f of fs.readdirSync(".data")) {
        if (!f.endsWith(".json") || !valid(f.slice(0, -5))) continue;
        const body = JSON.parse(fs.readFileSync(".data/" + f, "utf8"));
        await t.workspace.upsert({
          where: { id: body.id },
          create: { id: body.id, body },
          update: {},
        });
      }
    for (const { id, body } of await t.workspace.findMany()) {
      const userId = body.owner;
      await t.user.upsert({
        where: { id: userId },
        create: { id: userId, name: "Guest" },
        update: {},
      });
      await t.membership.create({
        data: { userId, roomId: id, role: "owner" },
      });
    }
    await t.migration.create({ data: { id: "legacy" } });
  });
}
export async function locked(t, key) {
  const [row] =
    await t.$queryRaw`SELECT body FROM rooms WHERE id=${key} FOR UPDATE`;
  return row?.body;
}
export async function room(key, fn, save = false, actor = null) {
  if (!valid(key)) throw Error("Invalid workspace");
  if (!save)
    return fn(
      (await db.workspace.findUnique({ where: { id: key } }))?.body || {},
    );
  return db.$transaction(async (t) => {
    const current = await locked(t, key);
    if (actor) {
      const m = await t.membership.findUnique({
        where: whereMember(actor.uid, key),
      });
      if (!m || (m.role === "viewer" && !actor.chat)) throw Error("Read only");
    }
    const body = current || { id: key };
    const result = fn(body);
    if (current)
      await t.workspace.update({ where: { id: key }, data: { body } });
    else
      await t.workspace.create({
        data: {
          id: key,
          body,
          members: { create: { role: "owner", userId: body.owner } },
        },
      });
    return result;
  });
}
