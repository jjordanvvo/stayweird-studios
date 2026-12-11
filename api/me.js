const L = require("./_lib");
module.exports = async (req, res) => {
  if (!L.ready()) return L.send(res, 200, { user: null, setup: false });
  try {
    const u = await L.currentUser(req);
    return L.send(res, 200, { user: u ? L.publicUser(u) : null, setup: true });
  } catch (e) {
    console.error("me", e);
    return L.send(res, 200, { user: null, setup: true });
  }
};
