const L = require("./_lib");
const content = require("./_early-access-content");

module.exports = async (req, res) => {
  if (!L.ready()) return L.notReady(res);
  try {
    const u = await L.currentUser(req);
    if (!u) return L.send(res, 401, { error: "Log in to see early access." });
    return L.send(res, 200, { user: L.publicUser(u), ...content });
  } catch (e) {
    console.error("early-access", e);
    return L.send(res, 500, { error: "Something went wrong. Try again." });
  }
};
