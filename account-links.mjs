import { randomBytes, createHash, randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { parse } from "cookie";
import jwt from "jsonwebtoken";
import { db, clean } from "./database.mjs";
import { allow } from "./shared.mjs";

const {
  APP_URL,
  SMTP_URL,
  MAIL_FROM,
  GOOGLE_CLIENT_ID: client_id,
  GOOGLE_CLIENT_SECRET: client_secret,
} = process.env;
const origin = APP_URL && new URL(APP_URL).origin;
const callback = origin + "/api/google/callback";
export const google = !!(origin && client_id && client_secret);
export const mail = !!(origin && SMTP_URL && MAIL_FROM);
const local = SMTP_URL === "smtp://mailpit:1025";
if (
  mail &&
  local &&
  !["localhost", "127.0.0.1"].includes(new URL(origin).hostname)
)
  throw Error("Configure an SMTP provider before using an external APP_URL.");
const sender =
  mail &&
  nodemailer.createTransport({
    url: SMTP_URL,
    requireTLS: !local,
    connectionTimeout: 8000,
    socketTimeout: 12000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
const digest = (value) =>
  createHash("sha256").update(value).digest("base64url");
const random = () => randomBytes(32).toString("base64url");
const expired =
  "This link has expired or has already been used. Request a new one.";

export async function sendCode(email, code) {
  await sender.sendMail({
    from: MAIL_FROM,
    to: { address: email, name: "" },
    subject: "Your CodeCollab verification code",
    text:
      "Enter this code in CodeCollab to verify your email.\n\n" +
      code +
      "\n\nIt expires in 10 minutes. Never share this code. If you did not request it, ignore this email.",
  });
}
export async function sendLink(user, kind) {
  if (!mail || !user?.password || (kind === "verify" && user.verified)) return;
  if (!(await allow("email-" + kind + ":" + user.id, 3, 900))) return;
  const token = random(),
    reset = kind === "reset";
  const title = reset ? "Reset your password" : "Verify your email";
  const until = new Date(Date.now() + (reset ? 30 : 1440) * 60000);
  await db.user.update({
    where: { id: user.id },
    data: { [kind + "Hash"]: digest(token), [kind + "Until"]: until },
  });
  await sender.sendMail({
    from: MAIL_FROM,
    to: { address: user.email, name: "" },
    subject: title + " | CodeCollab",
    text:
      title +
      " for CodeCollab by opening the link below. It expires in " +
      (reset ? "30 minutes" : "24 hours") +
      ".\n\n" +
      origin +
      "/#" +
      kind +
      "/" +
      token +
      "\n\nIf you didn't request this, you can ignore this email.",
  });
}
export function queueMail(user, kind) {
  sendLink(user, kind).catch(() =>
    console.error("Account email could not be sent."),
  );
}
export function accountLinks(
  app,
  io,
  { fail, issue, register, secret, cookie, hashPassword },
) {
  app.post("/api/auth/forgot", async (req, res) => {
    if (!mail) fail("Email delivery is not configured.", 503);
    const email = clean(req.body?.email, 256).toLowerCase();
    res.json({});
    db.user
      .findUnique({ where: { email } })
      .then((user) => queueMail(user, "reset"))
      .catch(() => console.error("Recovery lookup failed."));
  });
  app.post("/api/auth/verify", async (req, res) => {
    const link = req.body?.link;
    if (typeof link !== "string" || link.length !== 43) fail(expired);
    const result = await db.user.updateMany({
      where: { verifyHash: digest(link), verifyUntil: { gt: new Date() } },
      data: { verified: true, verifyHash: null, verifyUntil: null },
    });
    if (!result.count) fail(expired);
    res.json({});
  });
  app.post("/api/auth/reset", async (req, res) => {
    const link = req.body?.link;
    if (typeof link !== "string" || link.length !== 43) fail(expired);
    const resetHash = digest(link);
    const user = await db.user.findUnique({ where: { resetHash } });
    if (!user?.resetUntil || user.resetUntil <= new Date()) fail(expired);
    const password = await hashPassword(req.body.password);
    await db.$transaction(async (t) => {
      const result = await t.user.updateMany({
        where: { id: user.id, resetHash, resetUntil: { gt: new Date() } },
        data: {
          password,
          resetHash: null,
          resetUntil: null,
          verified: true,
          verifyHash: null,
          verifyUntil: null,
        },
      });
      if (!result.count) fail(expired);
      await t.session.deleteMany({ where: { userId: user.id } });
    });
    io.in("user:" + user.id).disconnectSockets(true);
    if (req.auth?.user.id === user.id) res.clearCookie("cc_session", cookie);
    res.json({});
  });
  app.get("/api/google", (req, res) => {
    if (!google) return res.redirect("/#login");
    const state = randomUUID(),
      verifier = random();
    res.cookie(
      "cc_google",
      jwt.sign({ state, verifier }, secret, { expiresIn: "10m" }),
      { ...cookie, maxAge: 600000 },
    );
    res.redirect(
      "https://accounts.google.com/o/oauth2/v2/auth?" +
        new URLSearchParams({
          client_id,
          redirect_uri: callback,
          response_type: "code",
          scope: "openid email profile",
          state,
          code_challenge: digest(verifier),
          code_challenge_method: "S256",
          prompt: "select_account",
        }),
    );
  });
  app.get("/api/google/callback", async (req, res) => {
    res.clearCookie("cc_google", cookie);
    try {
      const { state, verifier } = jwt.verify(
        parse(req.headers.cookie || "").cc_google,
        secret,
      );
      if (
        !google ||
        !verifier ||
        !state ||
        state !== req.query.state ||
        typeof req.query.code !== "string"
      )
        throw Error();
      const tokens = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        signal: AbortSignal.timeout(10000),
        body: new URLSearchParams({
          client_id,
          client_secret,
          code: req.query.code,
          code_verifier: verifier,
          grant_type: "authorization_code",
          redirect_uri: callback,
        }),
      });
      const { access_token } = await tokens.json();
      if (!tokens.ok || !access_token) throw Error();
      const info = await fetch(
        "https://openidconnect.googleapis.com/v1/userinfo",
        {
          headers: { Authorization: "Bearer " + access_token },
          signal: AbortSignal.timeout(10000),
        },
      );
      const account = await info.json();
      if (
        !info.ok ||
        !account.sub ||
        !account.email ||
        account.email_verified !== true
      )
        throw Error();
      const email = account.email.toLowerCase();
      let user = await db.user.findUnique({ where: { google: account.sub } });
      if (!user) {
        if (await db.user.findUnique({ where: { email } }))
          return res.redirect("/#existing-account");
        user = await register({
          google: account.sub,
          email,
          verified: true,
          name: clean(account.name || email.split("@")[0], 24),
        });
      }
      await issue(res, user);
      res.redirect("/#dashboard");
    } catch {
      res.redirect("/#oauth-error");
    }
  });
}
