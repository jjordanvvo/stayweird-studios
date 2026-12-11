/* Stay Weird Studios: accounts + early access pages (account.html, early-access.html). */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = window.SW_esc;
  const api = async (path, data) => {
    const r = await fetch("/api/" + path, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), credentials: "same-origin" } : { credentials: "same-origin" });
    let j = {}; try { j = await r.json(); } catch (e) {}
    return { ok: r.ok, status: r.status, ...j };
  };

  /* ---------- /account ---------- */
  const auth = $("#auth");
  if (auth) {
    const show = (tab) => {
      ["signup", "login"].forEach((t) => {
        $("#form-" + t).hidden = t !== tab;
        $("#tab-" + t).setAttribute("aria-selected", t === tab);
      });
    };
    auth.addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab); });
    if (location.hash === "#login") show("login");

    // Already signed in? Go straight to early access.
    window.SW_me.then((u) => { if (u) location.replace("/early-access"); });

    const wire = (id, path, collect) => {
      const f = $("#" + id), err = $(".auth__err", f), btn = $("button[type=submit]", f);
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        err.textContent = "";
        if (!f.checkValidity()) { const bad = f.querySelector(":invalid"); err.textContent = bad.type === "email" ? "Enter a valid email." : bad.name === "password" && bad.minLength > 0 ? "Password needs at least 8 characters." : "Fill in the required fields."; bad.focus(); return; }
        btn.disabled = true; const label = btn.textContent; btn.textContent = "One sec…";
        try {
          const r = await api(path, collect(f));
          if (r.ok) { location.href = "/early-access"; return; }
          err.textContent = r.error || "Something went wrong. Try again.";
        } catch (x) { err.textContent = "Couldn't connect. Check your internet and try again."; }
        btn.disabled = false; btn.textContent = label;
      });
    };
    wire("form-signup", "signup", (f) => ({ name: f.name.value, email: f.email.value, password: f.password.value, instagram: f.instagram.value, size: f.size.value, emailOptIn: f.emailOptIn.checked }));
    wire("form-login", "login", (f) => ({ email: f.email.value, password: f.password.value }));
  }

  /* ---------- /early-access ---------- */
  const ea = $("#ea-body");
  if (ea) {
    (async () => {
      let r;
      try { r = await api("early-access"); } catch (e) { r = { status: 0 }; }
      if (r.status === 401 || r.status === 503 || !r.ok) {
        const soon = r.status === 503;
        ea.innerHTML = `<p class="ea__lead">Members see every drop first and get to shop it before it opens to everyone.</p>
          ${soon ? `<p class="auth__hint">Accounts open very soon. Check back shortly.</p>` : `<div class="ea__cta"><a class="btn" href="/account">Create an account</a><a class="btn btn--ghost" href="/account#login">Log in</a></div>`}`;
        return;
      }
      const u = r.user, d = r.nextDrop || {};
      const since = new Date(u.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" });
      const items = (d.items || []).map((it) => `<div class="ea__item">${it.image ? `<img src="${esc(it.image)}" alt="${esc(it.name || "")}" loading="lazy">` : `<div class="ph">Sneak peek</div>`}<div class="card__name">${esc(it.name || "")}</div>${it.price ? `<div>${SW_money(it.price)}</div>` : ""}</div>`).join("");
      ea.innerHTML = `
        <div class="ea__card">
          <div class="ea__brand">STAY WEIRD STUDIOS</div>
          <div class="ea__no">Member #${String(u.memberNo).padStart(3, "0")}</div>
          <div class="ea__name">${esc(u.name)}</div>
          <div class="ea__since">Early access · since ${esc(since)}</div>
        </div>
        <h2>Your perks</h2>
        <ul class="ea__perks">${(r.perks || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        <h2>${esc(d.name || "Next drop")}</h2>
        <p>${d.date ? `<b id="ea-count"></b>` : "Date coming soon."}</p>
        ${d.note ? `<p>${esc(d.note)}</p>` : ""}
        ${items ? `<div class="ea__items">${items}</div>` : ""}
        <h2>Your account</h2>
        <p>${esc(u.email)}${u.size ? ` · Size ${esc(u.size)}` : ""}${u.instagram ? ` · @${esc(u.instagram)}` : ""}</p>
        <button class="btn btn--ghost btn--inline" id="logout">Log out</button>`;
      if (d.date) {
        const end = new Date(d.date + "T00:00:00").getTime(), el = $("#ea-count");
        const tick = () => {
          const s = Math.max(0, Math.floor((end - Date.now()) / 1000));
          el.textContent = s ? `Drops in ${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h ${Math.floor((s % 3600) / 60)}m` : "Live now for members";
        };
        tick(); setInterval(tick, 30000);
      }
      $("#logout").addEventListener("click", async () => { try { await api("logout", {}); } catch (e) {} location.href = "/"; });
    })();
  }
})();
