/* Early access sign-up: email + phone. Saves to Redis and returns the member's spot on the list. */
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

    // Already signed up (same email or same phone)? Return their existing spot.
    const existingEmail = (await L.redis("GET", "phone:" + phone)) || email;
    const existing = await L.redis("GET", "signup:" + existingEmail);
    if (existing) return L.send(res, 200, { already: true, memberNo: JSON.parse(existing).memberNo });

    const entry = { email, phone, smsConsent: true, consentText: String(b.consentText || "").slice(0, 600), memberNo: null, createdAt: new Date().toISOString(), page: "/early-access" };
    // Claim the email (NX = only if new), then hand out the next spot number.
    const ok = await L.redis("SET", "signup:" + email, JSON.stringify(entry), "NX");
    if (!ok) return L.send(res, 200, { already: true, memberNo: JSON.parse(await L.redis("GET", "signup:" + email)).memberNo });
    entry.memberNo = await L.redis("INCR", "signups:count");
    await L.redis("SET", "signup:" + email, JSON.stringify(entry));
    await L.redis("SET", "phone:" + phone, email, "NX");
    await L.redis("RPUSH", "signups", email);
    return L.send(res, 200, { memberNo: entry.memberNo });
  } catch (e) {
    console.error("signup", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
