const L = require("./_lib");

module.exports = async (req, res) => {
  if (req.method !== "POST") return L.send(res, 405, { error: "Method not allowed" });
  if (!L.ready()) return L.notReady(res);
  try {
    if (await L.limited(req, "login", 20)) return L.send(res, 429, { error: "Too many tries. Wait a few minutes and try again." });
    const b = L.body(req);
    const email = String(b.email || "").trim().toLowerCase();
    const raw = L.validEmail(email) ? await L.redis("GET", "user:" + email) : null;
    const user = raw ? JSON.parse(raw) : null;
    if (!user || !L.checkPassword(String(b.password || ""), user.hash)) return L.send(res, 401, { error: "Email or password is incorrect." });
    await L.startSession(res, email);
    return L.send(res, 200, { user: L.publicUser(user) });
  } catch (e) {
    console.error("login", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
