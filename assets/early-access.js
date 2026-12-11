/* Stay Weird Studios: early access sign-up (email + phone) on /early-access. */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const f = $("#ea-form");
  if (!f) return;
  const err = $(".auth__err", f), btn = $("button[type=submit]", f);
  const digits = (s) => s.replace(/\D/g, "");

  // Format US numbers as you type: (555) 555-5555. Numbers starting with + are left alone.
  f.phone.addEventListener("input", () => {
    const v = f.phone.value;
    if (v.trim().startsWith("+")) return;
    const d = digits(v).replace(/^1(?=\d{10})/, "").slice(0, 10);
    f.phone.value = d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d;
  });

  const done = (no, already) => {
    f.hidden = true;
    $("#ea-no").textContent = no ? "#" + String(no).padStart(3, "0") : "You're in";
    $("#ea-msg").textContent = already ? "You're already on the list. We'll text and email you before the next drop." : "You're on the list. We'll text and email you before the next drop goes public.";
    $("#ea-done").hidden = false;
  };

  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const phoneOk = f.phone.value.trim().startsWith("+") ? digits(f.phone.value).length >= 8 : [10, 11].includes(digits(f.phone.value).length);
    if (!f.email.value || !f.email.checkValidity()) { err.textContent = "Enter a valid email."; f.email.focus(); return; }
    if (!phoneOk) { err.textContent = "Enter a valid phone number."; f.phone.focus(); return; }
    if (!f.smsConsent.checked) { err.textContent = "Check the box to get drop texts."; f.smsConsent.focus(); return; }
    btn.disabled = true; const label = btn.textContent; btn.textContent = "One sec…";
    try {
      const r = await fetch("/api/signup", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: f.email.value, phone: f.phone.value, smsConsent: true, consentText: $("#consent-text").textContent.trim() }) });
      let j = {}; try { j = await r.json(); } catch (x) {}
      if (r.ok) { done(j.memberNo, j.already); return; }
      err.textContent = j.error || "Something went wrong. Try again.";
    } catch (x) { err.textContent = "Couldn't connect. Check your internet and try again."; }
    btn.disabled = false; btn.textContent = label;
  });
})();
