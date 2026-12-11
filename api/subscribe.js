/*
  Footer "Join the Community" email sign-up (email only, no texts).
  Goes to KLAVIYO_NEWSLETTER_LIST_ID if set, otherwise the main KLAVIYO_LIST_ID. Also kept in the database if connected.
*/
const L = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return L.send(res, 405, { error: "Method not allowed" });
  if (!L.ready()) return L.send(res, 503, { error: "Sign-ups open very soon. Check back shortly." });
  try {
    if (await L.limited(req, "subscribe", 10)) return L.send(res, 429, { error: "Too many tries. Wait a few minutes and try again." });
    const email = String(L.body(req).email || "").trim().toLowerCase();
    if (!L.validEmail(email)) return L.send(res, 400, { error: "Enter a valid email." });
    if (L.hasRedis()) {
      const isNew = await L.redis("SADD", "newsletter", email);
      if (isNew) await L.redis("HSET", "newsletter:joined", email, new Date().toISOString());
    }
    if (L.hasKlaviyo()) {
      try {
        await L.klaviyoSubscribe({ email, listId: process.env.KLAVIYO_NEWSLETTER_LIST_ID, source: "Stay Weird footer sign-up" });
      } catch (e) {
        console.error("klaviyo subscribe", e.message);
        if (!L.hasRedis()) return L.send(res, 500, { error: "Something went wrong. Try again." });
      }
    }
    return L.send(res, 200, { ok: true });
  } catch (e) {
    console.error("subscribe", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
