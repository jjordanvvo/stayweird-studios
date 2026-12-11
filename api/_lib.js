/* Shared helpers for the account API. Files starting with "_" are not routes on Vercel. */
const crypto = require("crypto");

// Upstash Redis over REST (works with the Vercel "Upstash for Redis" integration or a direct Upstash database).
const RURL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const RTOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const ready = () => Boolean(RURL && RTOK);

async function redis(...cmd) {
  const r = await fetch(RURL, { method: "POST", headers: { Authorization: "Bearer " + RTOK, "Content-Type": "application/json" }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const send = (res, code, data) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(data)); };
const notReady = (res) => send(res, 503, { error: "Accounts are being set up. Check back soon." });

function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (e) { return {}; }
}

/* Passwords: scrypt with a random salt per user */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return salt + ":" + crypto.scryptSync(pw, salt, 64).toString("hex");
}
function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex"), b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* Sessions: random token in an HttpOnly cookie, stored in Redis for 30 days */
const COOKIE = "sw_s", TTL = 60 * 60 * 24 * 30;
function cookieToken(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)sw_s=([a-f0-9]{64})/);
  return m ? m[1] : null;
}
async function startSession(res, email) {
  const token = crypto.randomBytes(32).toString("hex");
  await redis("SET", "sess:" + token, email, "EX", TTL);
  res.setHeader("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TTL}`);
}
async function endSession(req, res) {
  const t = cookieToken(req);
  if (t) await redis("DEL", "sess:" + t);
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}
async function currentUser(req) {
  const t = cookieToken(req);
  if (!t) return null;
  const email = await redis("GET", "sess:" + t);
  if (!email) return null;
  const raw = await redis("GET", "user:" + email);
  return raw ? JSON.parse(raw) : null;
}
const publicUser = (u) => ({ name: u.name, email: u.email, instagram: u.instagram || "", size: u.size || "", memberNo: u.memberNo, createdAt: u.createdAt, earlyAccess: true });

/* Basic abuse limit: N attempts per IP per 10 minutes */
async function limited(req, bucket, max) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const key = `rl:${bucket}:${ip}`;
  const n = await redis("INCR", key);
  if (n === 1) await redis("EXPIRE", key, 600);
  return n > max;
}

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

module.exports = { ready, redis, send, notReady, body, hashPassword, checkPassword, startSession, endSession, currentUser, publicUser, limited, validEmail };
