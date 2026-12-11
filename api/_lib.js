/* Shared helpers for the early-access API. Files starting with "_" are not routes on Vercel. */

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
const notReady = (res) => send(res, 503, { error: "The early access list opens very soon. Check back shortly." });

function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (e) { return {}; }
}

/* Basic abuse limit: N attempts per IP per 10 minutes */
async function limited(req, bucket, max) {
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
  const key = `rl:${bucket}:${ip}`;
  const n = await redis("INCR", key);
  if (n === 1) await redis("EXPIRE", key, 600);
  return n > max;
}

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

/* Phone → E.164. US numbers: 10 digits, or 11 starting with 1. Others must start with + and have 8–15 digits. */
function normalizePhone(p) {
  const raw = String(p || "").trim();
  const d = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) return d.length >= 8 && d.length <= 15 ? "+" + d : null;
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d[0] === "1") return "+" + d;
  return null;
}

module.exports = { ready, redis, send, notReady, body, limited, validEmail, normalizePhone };
