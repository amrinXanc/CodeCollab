import { accountLinks, google, mail, sendCode } from "./account-links.mjs";
import { interviewRoutes } from "./rooms.mjs";
import { projectRoutes } from "./projects.mjs";
import {
  randomUUID as id,
  randomBytes,
  scrypt,
  timingSafeEqual,
  createHash,
  createHmac,
  randomInt,
} from "node:crypto";
import sharp from "sharp";
import { allow } from "./shared.mjs";
import { promisify } from "node:util";
import { parse } from "cookie";
import jwt from "jsonwebtoken";

import { db, locked, whereMember, clean, valid } from "./database.mjs";
const {
  GITHUB_CLIENT_ID: client_id,
  GITHUB_CLIENT_SECRET: client_secret,
  APP_URL: origin,
} = process.env;
const github = !!(client_id && client_secret && origin);
const cookie = {
  httpOnly: true,
  sameSite: "lax",
  secure: !!origin?.startsWith("https:"),
  path: "/",
};
const profile = (u) => ({
  id: u.id,
  name: u.name,
  color: u.color,
  email: u.email,
  avatar: u.avatar,
  verified: u.verified,
  mail,
  provider: u.google ? "Google" : u.github ? "GitHub" : "Email",
});
// Each derivation needs about 128 MiB. Keep the API responsive during bursts.
const waiting = [];
let hashing = 0;
async function derive(password, salt) {
  if (hashing >= 2) {
    if (waiting.length >= 6)
      fail("Too many sign-in requests. Try again shortly.", 429);
    await new Promise((resolve) => waiting.push(resolve));
  } else hashing++;
  try {
    return await promisify(scrypt)(password, salt, 64, {
      N: 131072,
      r: 8,
      p: 1,
      maxmem: 192 * 1024 * 1024,
    });
  } finally {
    if (waiting.length) waiting.shift()();
    else hashing--;
  }
}
const fail = (msg, status = 400) => {
  throw Object.assign(Error(msg), { status });
};
export function accounts(app, io, secret, create) {
  async function expireCredentials() {
    const where = { expires: { lte: new Date() } };
    try {
      await db.session.deleteMany({ where });
      await db.pendingSignup.deleteMany({ where });
    } catch {
      console.error("Expired credential cleanup failed");
    }
  }
  void expireCredentials();
  setInterval(expireCredentials, 3600000).unref();
  async function identity(headers) {
    try {
      const signed = parse(headers.cookie || "").cc_session;
      if (signed) {
        const { sid } = jwt.verify(signed, secret, { algorithms: ["HS256"] });
        if (!valid(sid)) return null;
        const session = await db.session.findUnique({
          where: { id: sid },
          include: { user: true },
        });
        if (
          session &&
          session.expires > new Date() &&
          (session.user.verified || session.user.github)
        )
          return { user: session.user, sid, expires: session.expires };
      }
    } catch {}
    return null;
  }
  async function issue(res, user) {
    const sid = id(),
      maxAge = 7 * 86400000;
    await db.session.create({
      data: {
        id: sid,
        userId: user.id,
        expires: new Date(Date.now() + maxAge),
      },
    });
    res.cookie("cc_session", jwt.sign({ sid }, secret, { expiresIn: "7d" }), {
      ...cookie,
      maxAge,
    });
  }
  async function register(data) {
    const user = await db.user.create({ data: { id: id(), ...data } });
    await create(user.id, "Algorithm Lab", true);
    return user;
  }
  app.use("/api", async (req, res, next) => {
    req.auth = await identity(req.headers);
    next();
  });
  app.get("/api/me", (req, res) =>
    res.json({
      user: req.auth ? profile(req.auth.user) : null,
      github,
      google,
      mail,
      localMail: mail && process.env.SMTP_URL === "smtp://mailpit:1025",
    }),
  );
  async function hashPassword(password) {
    if (
      typeof password !== "string" ||
      password.length < 10 ||
      password.length > 256
    )
      fail("Use 10 to 256 password characters.");
    const salt = randomBytes(16).toString("hex");
    return salt + ":" + (await derive(password, salt)).toString("hex");
  }
  accountLinks(app, io, {
    fail,
    issue,
    register,
    secret,
    cookie,
    hashPassword,
  });
  const codeDigest = (challenge, code) =>
    createHmac("sha256", secret)
      .update("signup:" + challenge + ":" + code)
      .digest("hex");
  async function startCode(res, { email, name, password, existing }) {
    if (!mail)
      fail(
        "Email verification is unavailable. Configure email delivery or use a connected sign-in provider.",
        503,
      );
    const bucket = createHash("sha256").update(email).digest("hex");
    if (!(await allow("otp:" + bucket, 4, 900)))
      fail("Too many codes requested. Try again in 15 minutes.", 429);
    if (!(await allow("otp-wait:" + bucket, 1, 60)))
      fail("Wait a minute before requesting another code.", 429);
    const challenge = id(),
      code = randomInt(1000000).toString().padStart(6, "0");
    const data = {
      id: challenge,
      email,
      name,
      password,
      existing,
      digest: codeDigest(challenge, code),
      attempts: 5,
      expires: new Date(Date.now() + 600000),
    };
    await db.pendingSignup.upsert({
      where: { email },
      create: data,
      update: data,
    });
    try {
      await sendCode(email, code);
    } catch {
      await db.pendingSignup.deleteMany({ where: { id: challenge } });
      fail(
        "Could not send your code. Check the address or try another sign-in method.",
        503,
      );
    }
    res.status(202).json({ challenge, email });
  }
  app.post("/api/auth/resend", async (req, res) => {
    const challenge = req.body?.challenge;
    const pending =
      valid(challenge) &&
      (await db.pendingSignup.findUnique({ where: { id: challenge } }));
    if (!pending || pending.expires <= new Date())
      fail("Start again to request a new code.");
    return startCode(res, pending);
  });
  app.post("/api/auth/confirm", async (req, res) => {
    const { challenge, code } = req.body || {};
    const invalid =
      "Invalid or expired code. Check your inbox or request a new code.";
    if (!valid(challenge) || typeof code !== "string" || !/^\d{6}$/.test(code))
      fail(invalid);
    const result = await db.$transaction(async (t) => {
      await t.$queryRaw`SELECT id FROM "PendingSignup" WHERE id=${challenge} FOR UPDATE`;
      const p = await t.pendingSignup.findUnique({ where: { id: challenge } });
      if (!p || p.expires <= new Date() || p.attempts <= 0) return null;
      if (
        !timingSafeEqual(
          Buffer.from(p.digest),
          Buffer.from(codeDigest(challenge, code)),
        )
      ) {
        await t.pendingSignup.update({
          where: { id: challenge },
          data: { attempts: { decrement: 1 } },
        });
        return null;
      }
      await t.pendingSignup.delete({ where: { id: challenge } });
      const { email, name, password } = p;
      if (p.existing) {
        const account = await t.user.findFirst({
          where: { id: p.existing, email, password, verified: false },
        });
        if (!account) return null;
        await t.session.deleteMany({ where: { userId: account.id } });
        const user = await t.user.update({
          where: { id: account.id },
          data: { verified: true, verifyHash: null, verifyUntil: null },
        });
        return { user, fresh: false };
      }
      const user = await t.user.create({
        data: { id: id(), name, email, password, verified: true },
      });
      return { user, fresh: true };
    });
    if (!result) fail(invalid);
    if (result.fresh) await create(result.user.id, "Algorithm Lab", true);
    await issue(res, result.user);
    res.json(profile(result.user));
  });
  app.post("/api/auth/:mode", async (req, res) => {
    const { mode } = req.params;
    const email = clean(req.body.email, 256).toLowerCase(),
      name = clean(req.body.name, 24),
      password = req.body.password;
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      password.length > 256
    )
      fail("Check your email and password.");
    let user;
    if (mode === "register") {
      if (!name || password.length < 10)
        fail("Enter a name and at least 10 password characters.");

      if (await db.user.findUnique({ where: { email } }))
        fail("That email already has an account. Sign in instead.", 409);
      return startCode(res, {
        email,
        name,
        password: await hashPassword(password),
        existing: null,
      });
    } else if (mode === "login") {
      user = await db.user.findUnique({ where: { email } });
      const [salt, hash] = user?.password?.split(":") || ["unregistered", ""];
      const candidate = await derive(password, salt);
      if (!hash || !timingSafeEqual(candidate, Buffer.from(hash, "hex")))
        fail("Incorrect email or password.", 401);
      if (!user.verified)
        return startCode(res, {
          name: user.name,
          email: user.email,
          password: user.password,
          existing: user.id,
        });
    } else fail("Unknown sign-in method.");
    await issue(res, user);
    res.json(profile(user));
  });
  app.get("/api/github", (req, res) => {
    if (!github) return res.redirect("/#login");
    const verifier = randomBytes(32).toString("base64url"),
      state = id();
    res.cookie(
      "cc_oauth",
      jwt.sign({ state, verifier }, secret, { expiresIn: "10m" }),
      { ...cookie, maxAge: 600000 },
    );
    res.redirect(
      "https://github.com/login/oauth/authorize?" +
        new URLSearchParams({
          client_id,
          state,
          redirect_uri: origin + "/api/github/callback",
          code_challenge: createHash("sha256")
            .update(verifier)
            .digest("base64url"),
          code_challenge_method: "S256",
          scope: "",
        }),
    );
  });
  app.get("/api/github/callback", async (req, res) => {
    try {
      const { state, verifier } = jwt.verify(
        parse(req.headers.cookie || "").cc_oauth,
        secret,
      );
      res.clearCookie("cc_oauth", cookie);
      if (!github || !req.query.code || req.query.state !== state)
        throw Error();
      const response = await fetch(
        "https://github.com/login/oauth/access_token",
        {
          method: "POST",
          headers: { Accept: "application/json" },
          body: new URLSearchParams({
            client_id,
            client_secret,
            code: req.query.code,
            redirect_uri: origin + "/api/github/callback",
            code_verifier: verifier,
          }),
        },
      );
      const { access_token } = await response.json();
      if (!access_token) throw Error();
      const account = await (
        await fetch("https://api.github.com/user", {
          headers: { Authorization: "Bearer " + access_token },
        })
      ).json();
      if (!account.id) throw Error();
      const key = String(account.id);
      const user =
        (await db.user.findUnique({ where: { github: key } })) ||
        (await register({
          github: key,
          name: clean(account.name || account.login, 24),
        }));
      await issue(res, user);
      res.redirect("/#dashboard");
    } catch {
      res.redirect("/#oauth-error");
    }
  });
  app.use("/api", (req, res, next) => {
    if (!req.auth)
      return res.status(401).json({ error: "Sign in to continue." });
    req.uid = req.auth.user.id;
    next();
  });
  app.post(
    ["/api/create", "/api/interviews", "/api/profile", "/api/account/delete"],
    async (req, res, next) => {
      if (!(await allow("account-write:" + req.uid, 20)))
        fail("Too many changes. Please wait a minute.", 429);
      next();
    },
  );
  interviewRoutes(app);
  projectRoutes(app, db, create);
  app.post("/api/logout", async (req, res) => {
    if (req.auth.sid) {
      await db.session.deleteMany({ where: { id: req.auth.sid } });
      io.in("session:" + req.auth.sid).disconnectSockets(true);
    }
    res.clearCookie("cc_session", cookie);
    res.json({});
  });
  app.post("/api/account/delete", async (req, res) => {
    const user = req.auth.user;
    if (!req.auth.sid || req.body?.confirm !== "DELETE")
      fail("Type DELETE to confirm.");
    if (user.password) {
      const [salt, hash] = user.password.split(":");
      const password = req.body.password;
      if (
        typeof password !== "string" ||
        password.length > 256 ||
        !timingSafeEqual(await derive(password, salt), Buffer.from(hash, "hex"))
      )
        fail("Incorrect password.", 403);
    } else if (req.auth.expires.getTime() - Date.now() < 7 * 86400000 - 300000)
      fail("Sign out and sign in again, then delete within five minutes.", 403);
    const groups = await db.$transaction(async (t) => {
      const owned = await t.membership.findMany({
        where: { userId: user.id, role: "owner" },
      });
      const interviews = await t.interviewRoom.findMany({
        where: { OR: [{ host: user.id }, { candidate: user.id }] },
        select: { id: true },
      });
      await t.workspace.deleteMany({
        where: { id: { in: owned.map((x) => x.roomId) } },
      });
      await t.savedProblem.deleteMany({ where: { host: user.id } });
      await t.interviewRoom.deleteMany({ where: { host: user.id } });
      await t.$executeRaw`UPDATE "InterviewRoom" SET candidate=NULL,
        body=body || jsonb_build_object('candidateName','Deleted account'::text,'finished',true,'invite',null)
        WHERE candidate=${user.id}`;
      await t.user.delete({ where: { id: user.id, password: user.password } });
      return [
        ...owned.map((x) => x.roomId),
        ...interviews.map((x) => "exam:" + x.id),
        "user:" + user.id,
      ];
    });
    for (const group of groups) io.in(group).disconnectSockets(true);
    res.clearCookie("cc_session", cookie);
    res.json({});
  });
  app.get("/api/photo/:id", async (req, res) => {
    if (!valid(req.params.id)) return res.sendStatus(404);
    const photo = await db.photo.findFirst({
      where: { user: { avatar: req.params.id } },
    });
    if (!photo) return res.sendStatus(404);
    res
      .set({
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      })
      .type("image/webp")
      .send(Buffer.from(photo.data));
  });
  app.post("/api/profile", async (req, res) => {
    const name = clean(req.body.name, 24),
      color = req.body.color || req.auth.user.color;
    if (!name || !/^#[a-f0-9]{6}$/i.test(color))
      fail("Choose a name and avatar color.");
    const update = { name, color };
    if (req.body.photo === null) {
      update.avatar = null;
      if (req.auth.user.avatar) update.photo = { delete: true };
    } else if (req.body.photo !== undefined) {
      const value = req.body.photo;
      if (
        typeof value !== "string" ||
        !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(value)
      )
        fail("Upload a valid photo.");
      let data;
      try {
        const image = sharp(Buffer.from(value.split(",")[1], "base64"), {
          limitInputPixels: 1024 * 1024,
        });
        if ((await image.metadata()).format !== "jpeg") throw Error();
        data = await image
          .rotate()
          .resize(192, 192)
          .webp({ quality: 85 })
          .toBuffer();
      } catch {
        fail("Unable to read this photo.");
      }
      update.avatar = id();
      update.photo = { upsert: { create: { data }, update: { data } } };
    }
    const user = await db.user.update({
      where: { id: req.uid },
      data: update,
    });
    res.json(profile(user));
  });
  app.post("/api/redeem", async (req, res) =>
    res.json({ role: await enter(req.uid, req.body.key, req.body.invite) }),
  );
  app.post("/api/create", async (req, res) =>
    res.json(await create(req.uid, clean(req.body.name) || "Untitled")),
  );
  app.get("/api/rooms", async (req, res) => {
    const list =
      await db.$queryRaw`SELECT r.id,r.body->>'name' as name,m.role,m.opened,jsonb_array_length(r.body->'files') AS files, (SELECT count(*)::int FROM "Membership" n WHERE n."roomId"=r.id) AS people FROM rooms r JOIN "Membership" m ON m."roomId"=r.id WHERE m."userId"=${req.uid} ORDER BY m.opened DESC`;
    res.json(list);
  });
  app.post("/api/manage", async (req, res) => {
    const { key, op, target, role } = req.body;
    if (!valid(key)) fail("Invalid workspace");
    const result = await db.$transaction(async (t) => {
      const r = await locked(t, key);
      if (!r || r.owner !== req.uid)
        fail("Only the owner can manage this workspace.", 403);
      if (op === "delete") {
        await t.workspace.delete({ where: { id: key } });
        return {};
      }
      if (op === "rename") {
        r.name = clean(req.body.name);
        if (!r.name) fail("Enter a workspace name.");
      } else if (op === "role") {
        if (
          !valid(target) ||
          target === req.uid ||
          !["viewer", "editor", "remove"].includes(role)
        )
          fail("Invalid role.");
        const where = whereMember(target, key);
        if (role === "remove") await t.membership.delete({ where });
        else await t.membership.update({ where, data: { role } });
        r.editor = id();
        r.viewer = id();
      } else if (op !== "members") fail("Invalid action.");
      if (op !== "members")
        await t.workspace.update({ where: { id: key }, data: { body: r } });
      const members = await t.membership.findMany({
        where: { roomId: key },
        select: {
          role: true,
          user: { select: { id: true, name: true, color: true, avatar: true } },
        },
      });
      return { members, editor: r.editor, viewer: r.viewer };
    });
    if (op !== "members") {
      io.to(key).emit("changed", op);
      io.in(key).disconnectSockets(true);
    }
    res.json(result);
  });
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid JSON." });
    if (err.status === 413)
      return res.status(413).json({ error: "Request too large." });
    if (!err.status && err.code !== "P2002")
      console.error("Request failed", err.code || err.name);
    res.status(err.status || (err.code === "P2002" ? 409 : 500)).json({
      error: err.status
        ? err.message
        : err.code === "P2002"
          ? "That email already has an account."
          : "Something went wrong. Please try again.",
    });
  });
  return identity;
}
export async function enter(uid, key, invite) {
  if (!valid(key)) return null;
  return db.$transaction(async (t) => {
    const r = await locked(t, key);
    if (!r) return null;
    const where = whereMember(uid, key);
    const previous = await t.membership.findUnique({ where });
    const offered =
      valid(invite) && invite === r.editor
        ? "editor"
        : valid(invite) && invite === r.viewer
          ? "viewer"
          : null;
    if (invite && !offered && r.owner !== uid) return null;
    const role =
      r.owner === uid
        ? "owner"
        : previous?.role === "editor"
          ? "editor"
          : offered || previous?.role;
    if (!role) return null;
    await t.membership.upsert({
      where,
      create: { userId: uid, roomId: key, role },
      update: { role, opened: new Date() },
    });
    return role;
  });
}
