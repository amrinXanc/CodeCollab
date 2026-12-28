const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function checkDeployment(env) {
  const url = env.APP_URL && new URL(env.APP_URL);
  if (url && url.origin !== env.APP_URL)
    throw Error("Use an origin without a path or trailing slash for APP_URL.");
  const external = url && !loopback.has(url.hostname);
  if (!external && env.NODE_ENV !== "production") return;
  if (
    !url ||
    !env.DATABASE_URL ||
    !env.REDIS_URL ||
    !(env.JWT_SECRET?.length >= 32)
  )
    throw Error(
      "Set APP_URL, DATABASE_URL, REDIS_URL and a random JWT_SECRET of at least 32 characters.",
    );
  if (external && url.protocol !== "https:")
    throw Error("External APP_URL requires HTTPS.");
  if (
    external &&
    env.TRUST_EDGE === "1" &&
    !(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) &&
    !(env.SMTP_URL && env.MAIL_FROM)
  )
    throw Error(
      "Configure Google sign-in or email delivery before starting the public site.",
    );
  if (
    external &&
    (env.SMTP_URL === "smtp://mailpit:1025" ||
      /@resend\.dev\b/i.test(env.MAIL_FROM || ""))
  )
    throw Error("Use a verified mail sender for an external deployment.");
}

// Missing Origin is normal for same-origin GETs and non-browser clients.
// Authentication and room membership are still checked independently.
export function trustedOrigin(headers, configured = process.env.APP_URL) {
  const value = headers.origin;
  if (value === undefined) return true;
  if (configured && value === configured) return true;
  try {
    const url = new URL(value);
    if (
      url.origin !== value ||
      !loopback.has(url.hostname) ||
      url.host !== headers.host
    )
      return false;
    if (!configured) return url.protocol === "http:";
    const app = new URL(configured);
    return (
      loopback.has(app.hostname) &&
      url.protocol === app.protocol &&
      url.port === app.port
    );
  } catch {
    return false;
  }
}

export function browserPolicy(req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Content-Security-Policy":
      "base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'",
  });
  if (req.path.startsWith("/api/"))
    res.set("Cache-Control", "private, no-store");
  if (!["GET", "HEAD"].includes(req.method) && !trustedOrigin(req.headers))
    return res.status(403).json({ error: "Invalid request origin." });
  next();
}
