import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
export const codes = new Map();
export const capture = (child) =>
  child.on("message", ({ email, code }) => codes.set(email, code));
export async function checkInbox(base) {
  assert.equal(
    (await (await fetch(new URL("/api/me", base))).json()).localMail,
    true,
    "Run registration tests only with local Mailpit",
  );
}
export async function readCode(email) {
  const inbox = "http://127.0.0.1:8025/api/v1/";
  for (let i = 0; i < 30; i++) {
    if (codes.has(email)) return codes.get(email);
    const { messages } = await (
      await fetch(inbox + "search?query=" + encodeURIComponent("to:" + email))
    ).json();
    if (messages.length) {
      const { Text } = await (
        await fetch(inbox + "message/" + messages[0].ID)
      ).json();
      return Text.match(/\b\d{6}\b/)[0];
    }
    await delay(100);
  }
  throw Error("Missing verification message");
}
export async function member(base, page) {
  await checkInbox(base);
  const post = (path, data) =>
    fetch(new URL("/api/auth/" + path, base), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
  const email = randomUUID() + "@example.test";
  const start = await post("register", {
    name: "Tester",
    password: randomUUID(),
    email,
  });
  assert.equal(start.status, 202);
  const { challenge } = await start.json();
  const response = await post("confirm", {
    challenge,
    code: await readCode(email),
  });
  assert.equal(response.status, 200);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  if (page)
    await page
      .context()
      .addCookies([
        {
          name: "cc_session",
          value: cookie.slice(cookie.indexOf("=") + 1),
          url: new URL("/", base).href,
          httpOnly: true,
        },
      ]);
  const [workspace] = await (
    await fetch(new URL("/api/rooms", base), { headers: { cookie } })
  ).json();
  return { cookie, workspace, user: await response.json() };
}
