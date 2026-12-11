/* Shared helpers for the early-access API. Files starting with "_" are not routes on Vercel. */

// Upstash Redis over REST (works with the Vercel "Upstash for Redis" integration or a direct Upstash database).
const RURL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const RTOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const hasRedis = () => Boolean(RURL && RTOK);

// Klaviyo (texts + emails). Private API key needs scopes: profiles:write, lists:write, subscriptions:write.
const KKEY = process.env.KLAVIYO_PRIVATE_KEY;
const KLIST = process.env.KLAVIYO_LIST_ID;
const hasKlaviyo = () => Boolean(KKEY && KLIST);

// Works once either the database or Klaviyo is connected.
const ready = () => hasRedis() || hasKlaviyo();

async function klaviyo(path, data) {
  const r = await fetch("https://a.klaviyo.com/api/" + path, {
    method: "POST",
    headers: { Authorization: "Klaviyo-API-Key " + KKEY, revision: "2026-07-15", "Content-Type": "application/vnd.api+json", Accept: "application/vnd.api+json" },
    body: JSON.stringify({ data }),
  });
  if (!r.ok) throw new Error(`Klaviyo ${path} ${r.status}: ${(await r.text()).slice(0, 400)}`);
  return r;
}

/*
  Add someone to the Klaviyo list with marketing consent.
  - email always; SMS only when they checked the text box (sms: true).
  - If SMS isn't switched on in Klaviyo yet, falls back to email-only and keeps the phone on the profile,
    so nobody is lost (their SMS consent is also stored in our own database and on the profile).
  - props: extra profile properties (best-effort).
*/
async function klaviyoSubscribe({ email, phone, sms, listId, source, props }) {
  const list = listId || KLIST;
  if (props || phone) {
    const attributes = { email, properties: props || {} };
    if (phone) attributes.phone_number = phone;
    try { await klaviyo("profile-import", { type: "profile", attributes }); }
    catch (e) { console.warn("klaviyo profile-import", e.message); }
  }
  const job = (withSms) => {
    const subscriptions = { email: { marketing: { consent: "SUBSCRIBED" } } };
    const attributes = { email, subscriptions };
    if (withSms) { attributes.phone_number = phone; subscriptions.sms = { marketing: { consent: "SUBSCRIBED" } }; }
    return klaviyo("profile-subscription-bulk-create-jobs", {
      type: "profile-subscription-bulk-create-job",
      attributes: { custom_source: source, profiles: { data: [{ type: "profile", attributes }] } },
      relationships: { list: { data: { type: "list", id: list } } },
    });
  };
  if (sms && phone) {
    try { await job(true); return { sms: true }; }
    catch (e) { console.warn("klaviyo sms subscribe failed, retrying email only", e.message); }
  }
  await job(false);
  return { sms: false };
}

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
  if (!hasRedis()) return false;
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

module.exports = { ready, hasRedis, hasKlaviyo, klaviyoSubscribe, redis, send, notReady, body, limited, validEmail, normalizePhone };
