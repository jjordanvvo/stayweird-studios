const L = require("./_lib");
module.exports = async (req, res) => {
  if (req.method !== "POST") return L.send(res, 405, { error: "Method not allowed" });
  try { if (L.ready()) await L.endSession(req, res); } catch (e) { console.error("logout", e); }
  return L.send(res, 200, { ok: true });
};
