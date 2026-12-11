/*
  Owner-only export of the early access list as a CSV spreadsheet.
  Open: https://<site>/api/members?key=YOUR_ADMIN_KEY   (set ADMIN_KEY in Vercel → Settings → Environment Variables)
  Add &format=json for JSON. Disabled until ADMIN_KEY is set.
*/
const crypto = require("crypto");
const L = require("./_lib");

module.exports = async (req, res) => {
  const key = process.env.ADMIN_KEY || "";
  const given = String((req.query && req.query.key) || "");
  const a = Buffer.from(given), b = Buffer.from(key);
  const ok = key.length >= 12 && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return L.send(res, 404, { error: "Not found" });
  if (!L.ready()) return L.notReady(res);
  try {
    const emails = (await L.redis("LRANGE", "signups", 0, -1)) || [];
    const rows = [];
    for (let i = 0; i < emails.length; i += 100) {
      const chunk = emails.slice(i, i + 100);
      const raws = await L.redis("MGET", ...chunk.map((e) => "signup:" + e));
      raws.forEach((r) => { if (r) rows.push(JSON.parse(r)); });
    }
    if (req.query && req.query.format === "json") return L.send(res, 200, { count: rows.length, signups: rows });
    const cols = ["memberNo", "email", "phone", "smsConsent", "createdAt", "consentText"];
    // Prefix ' to anything a spreadsheet could read as a formula (phone numbers start with +), then quote if needed.
    const cell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [cols.join(","), ...rows.map((u) => cols.map((c) => cell(u[c])).join(","))].join("\n");
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="stay-weird-early-access.csv"');
    res.setHeader("Cache-Control", "no-store");
    return res.end(csv);
  } catch (e) {
    console.error("members", e);
    return L.send(res, 500, { error: "Something went wrong." });
  }
};
