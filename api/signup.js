const L = require("./_lib");
const SIZES = ["", "S", "M", "L", "XL", "XXL"];

module.exports = async (req, res) => {
  if (req.method !== "POST") return L.send(res, 405, { error: "Method not allowed" });
  if (!L.ready()) return L.notReady(res);
  try {
    if (await L.limited(req, "signup", 10)) return L.send(res, 429, { error: "Too many tries. Wait a few minutes and try again." });
    const b = L.body(req);
    const name = String(b.name || "").trim().slice(0, 80);
    const email = String(b.email || "").trim().toLowerCase();
    const password = String(b.password || "");
    const instagram = String(b.instagram || "").trim().replace(/^@/, "").slice(0, 40);
    const size = SIZES.includes(b.size) ? b.size : "";
    if (!name) return L.send(res, 400, { error: "Enter your name." });
    if (!L.validEmail(email)) return L.send(res, 400, { error: "Enter a valid email." });
    if (password.length < 8) return L.send(res, 400, { error: "Password needs at least 8 characters." });

    const user = { name, email, instagram, size, emailOptIn: b.emailOptIn !== false, memberNo: null, createdAt: new Date().toISOString(), hash: L.hashPassword(password) };
    // Claim the email first (NX = only if it isn't registered yet), then give out the next member number.
    const ok = await L.redis("SET", "user:" + email, JSON.stringify(user), "NX");
    if (!ok) return L.send(res, 409, { error: "That email already has an account. Log in instead." });
    user.memberNo = await L.redis("INCR", "members:count");
    await L.redis("SET", "user:" + email, JSON.stringify(user));
    await L.redis("RPUSH", "members", email);
    await L.startSession(res, email);
    return L.send(res, 200, { user: L.publicUser(user) });
  } catch (e) {
    console.error("signup", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
