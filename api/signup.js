/*
  Early access sign-up: email + phone.
  - Klaviyo (if connected): adds them to the early access list with email + SMS marketing consent, so you can text/email them.
  - Database (if connected): keeps our own copy with the exact consent wording, and gives out a spot number (#001...).
*/
const L = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return L.send(res, 405, { error: "Method not allowed" });
  if (!L.ready()) return L.notReady(res);
  try {
    if (await L.limited(req, "signup", 10)) return L.send(res, 429, { error: "Too many tries. Wait a few minutes and try again." });
    const b = L.body(req);
    const email = String(b.email || "").trim().toLowerCase();
    const phone = L.normalizePhone(b.phone);
    if (!L.validEmail(email)) return L.send(res, 400, { error: "Enter a valid email." });
    if (!phone) return L.send(res, 400, { error: "Enter a valid phone number." });
    if (b.smsConsent !== true) return L.send(res, 400, { error: "Check the box to get drop texts." });
    const consentText = String(b.consentText || "").slice(0, 600);
    const createdAt = new Date().toISOString();

    let memberNo = null, already = false;
    if (L.hasRedis()) {
      // Already signed up (same email or same phone)? Keep their existing spot.
      const existingEmail = (await L.redis("GET", "phone:" + phone)) || email;
      const existing = await L.redis("GET", "signup:" + existingEmail);
      if (existing) { already = true; memberNo = JSON.parse(existing).memberNo; }
      else {
        const entry = { email, phone, smsConsent: true, consentText, memberNo: null, createdAt, page: "/early-access", klaviyo: null };
        // Claim the email (NX = only if new), then hand out the next spot number.
        const ok = await L.redis("SET", "signup:" + email, JSON.stringify(entry), "NX");
        if (!ok) { already = true; memberNo = JSON.parse(await L.redis("GET", "signup:" + email)).memberNo; }
        else {
          entry.memberNo = memberNo = await L.redis("INCR", "signups:count");
          await L.redis("SET", "signup:" + email, JSON.stringify(entry));
          await L.redis("SET", "phone:" + phone, email, "NX");
          await L.redis("RPUSH", "signups", email);
        }
      }
    }

    if (L.hasKlaviyo() && !already) {
      try {
        const r = await L.klaviyoSubscribe({
          email, phone, sms: true, source: "Stay Weird early access page",
          props: { early_access: true, early_access_spot: memberNo, early_access_joined: createdAt, sms_consent_text: consentText },
        });
        if (L.hasRedis()) {
          const raw = await L.redis("GET", "signup:" + email);
          if (raw) { const e = JSON.parse(raw); e.klaviyo = r.sms ? "email+sms" : "email-only"; await L.redis("SET", "signup:" + email, JSON.stringify(e)); }
        }
      } catch (e) {
        console.error("klaviyo signup", e.message);
        // With no database to fall back on, the sign-up would be lost, so report the error.
        if (!L.hasRedis()) return L.send(res, 500, { error: "Something went wrong. Try again." });
      }
    }
    return L.send(res, 200, { memberNo, already });
  } catch (e) {
    console.error("signup", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
