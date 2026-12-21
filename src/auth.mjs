// Minimal cookie session for the demo. Fake users, scrypt password hashes, HMAC-signed cookie.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const COOKIE = "session";
export const MAX_AGE = 8 * 60 * 60; // seconds

// Demo accounts. The passwords are public (see README): replace this list before real use.
const DEMO = [
  { username: "admin", name: "Admin user", role: "admin", password: "admin-demo" },
  { username: "viewer", name: "Viewer user", role: "viewer", password: "viewer-demo" },
];

export function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return `scrypt$${salt}$${scryptSync(password, salt, 32).toString("hex")}`;
}

export function verifyPassword(password, stored) {
  const [scheme, salt, hex] = String(stored).split("$");
  if (scheme !== "scrypt" || !salt || !hex) return false;
  const want = Buffer.from(hex, "hex");
  const got = scryptSync(String(password), salt, want.length);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Demo users with hashed passwords. Hashed once per process; plain passwords are not kept. */
export function demoUsers() {
  return DEMO.map(({ password, ...u }) => ({ ...u, hash: hashPassword(password) }));
}

const b64 = (s) => Buffer.from(s).toString("base64url");
const mac = (body, secret) => createHmac("sha256", secret).update(body).digest("base64url");

export function signSession(username, secret, now = Date.now()) {
  const body = b64(JSON.stringify({ u: username, exp: Math.floor(now / 1000) + MAX_AGE }));
  return `${body}.${mac(body, secret)}`;
}

/** Returns the username in a valid, unexpired token, else null. */
export function readSession(token, secret, now = Date.now()) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = Buffer.from(mac(body, secret));
  const got = Buffer.from(sig);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return typeof u === "string" && exp > now / 1000 ? u : null;
  } catch {
    return null;
  }
}

export function parseCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    const name = part.slice(0, i).trim();
    if (i <= 0 || name === "__proto__" || name === "constructor" || name === "prototype") continue;
    try {
      out[name] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // ignore malformed values
    }
  }
  return out;
}

export function sessionCookie(token, maxAge = MAX_AGE) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
}

/** Secret from SESSION_SECRET, or a random one per process (sessions end on restart). */
export function sessionSecret(env = process.env) {
  return env.SESSION_SECRET || randomBytes(32).toString("hex");
}

/** Only same-site paths are allowed as a post sign-in target. */
export function safeNext(next) {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
}
