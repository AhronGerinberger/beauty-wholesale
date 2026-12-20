/* ביוטי סיטונאות – כניסה והרשמה של לקוחות. פועל רק בשרת; המוצרים עצמם ננעלים בצד השרת. */
(function () {
  var S = window.BeautyStore, U = window.BeautyUtil;
  if (!S || !S.server) return;
  var esc = U.esc;

  if (!S.locked) {
    if (!S.me) return;                                   // מנהל שצופה באתר
    var box = document.createElement("div");
    box.className = "wh-user";
    box.innerHTML = "<span>שלום, <b>" + esc(S.me.business) + '</b></span><button type="button">יציאה</button>';
    box.querySelector("button").addEventListener("click", function () { S.customerLogout(); location.reload(); });
    var strip = document.querySelector(".ws-strip-in");
    if (strip) strip.appendChild(box);
    return;
  }

  function field(name, label, attrs, optional) {
    return "<label><span>" + label + (optional ? "" : ' <i class="req">*</i>') + '</span><input name="' + name + '" ' + (attrs || "") + (optional ? "" : " required") + "></label>";
  }
  var el = document.createElement("div");
  el.className = "auth";
  el.innerHTML = '<div class="auth-card"><img src="images/logo.svg" alt="ביוטי"><h1>ביוטי סיטונאות</h1>' +
    '<p class="auth-sub">קוסמטיקה, איפור, בישום וטיפוח לספקים ולקוחות עסקיים. הכניסה ללקוחות רשומים.</p>' +
    '<div class="auth-tabs"><button type="button" data-tab="in" aria-selected="true">כניסה</button><button type="button" data-tab="up" aria-selected="false">הרשמה</button></div>' +
    '<form id="authIn" novalidate>' +
      field("username", "שם משתמש", 'autocomplete="username" autocapitalize="none"') +
      field("password", "סיסמה", 'type="password" autocomplete="current-password"') +
      '<button class="btn btn-primary" type="submit">כניסה</button>' +
      '<p class="auth-hint">שכחתם סיסמה? <a id="authForgot" target="_blank" rel="noopener">שלחו לנו הודעה</a></p></form>' +
    '<form id="authUp" novalidate hidden>' +
      field("business", "שם העסק", 'autocomplete="organization"') +
      field("bizId", "ח.פ / עוסק מורשה", 'inputmode="numeric"', true) +
      field("contact", "איש קשר", 'autocomplete="name"') +
      field("phone", "טלפון", 'type="tel" autocomplete="tel"') +
      field("email", "מייל", 'type="email" dir="ltr" autocomplete="email"') +
      field("address", "כתובת לאספקה", 'autocomplete="street-address"', true) +
      field("username", "בחרו שם משתמש", 'autocomplete="username" autocapitalize="none"') +
      field("password", "בחרו סיסמה (6 תווים לפחות)", 'type="password" autocomplete="new-password"') +
      '<button class="btn btn-primary" type="submit">שליחת בקשת הרשמה</button></form>' +
    '<p class="auth-msg" role="alert" hidden></p>' +
    '<a class="auth-admin" href="admin.html">כניסת מנהל</a></div>';
  document.body.appendChild(el);
  document.body.classList.add("locked");

  var msg = el.querySelector(".auth-msg");
  function say(t, ok) { msg.textContent = t; msg.hidden = !t; msg.classList.toggle("ok", !!ok); if (t) msg.scrollIntoView({ block: "nearest" }); }
  var st = S.getSettings();
  el.querySelector("#authForgot").href = "https://wa.me/" + U.waNumber(st.whatsapp) + "?text=" + encodeURIComponent("שלום, שכחתי את הסיסמה לאתר הסיטונאות");

  function show(tab) {
    el.querySelectorAll("[data-tab]").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.tab === tab)); });
    el.querySelector("#authIn").hidden = tab !== "in";
    el.querySelector("#authUp").hidden = tab !== "up";
    say("");
  }
  el.querySelector(".auth-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab); });
  function values(f) { var o = {}; Array.prototype.forEach.call(f.elements, function (i) { if (i.name) o[i.name] = i.value; }); return o; }
  function missing(f) { var m = Array.prototype.filter.call(f.elements, function (i) { return i.required && !i.value.trim(); })[0]; if (m) { m.focus(); say("נא למלא את כל שדות החובה"); } return !!m; }

  el.querySelector("#authIn").addEventListener("submit", function (e) {
    e.preventDefault(); if (missing(this)) return;
    var v = values(this), r = S.customerLogin(v.username, v.password);
    if (r.ok) location.reload(); else say(r.error || "אין חיבור לשרת, נסו שוב");
  });
  el.querySelector("#authUp").addEventListener("submit", function (e) {
    e.preventDefault(); if (missing(this)) return;
    var r = S.register(values(this));
    if (!r.ok) { say(r.error || "אין חיבור לשרת, נסו שוב"); return; }
    this.reset(); show("in"); say("✓ ההרשמה התקבלה. אפשר להתחבר אחרי שנאשר את החשבון.", true);
  });
})();
