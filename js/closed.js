/* ביוטי – מצב "האתר סגור זמנית". מנהל שמחובר רואה את האתר כרגיל (עם פס אזהרה), שאר הגולשים רואים הודעה. */
(function () {
  var s = window.BeautyStore ? BeautyStore.getSettings() : {};
  if (!s.siteClosed) return;
  var admin = false;
  try { admin = Number(localStorage.getItem("bw_admin_until") || 0) > Date.now(); } catch (e) {}
  var base = "";
  var msg = (s.closedMessage || "").trim() || "האתר סגור זמנית לעדכון מוצרים ומחירים. נחזור בקרוב!";
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var wa = String(s.whatsapp || "").replace(/\D/g, "").replace(/^0/, "972");
  function run() {
    var d = document.createElement("div");
    if (admin) {
      d.style.cssText = "position:fixed;z-index:99999;bottom:0;inset-inline:0;background:#B3261E;color:#fff;text-align:center;padding:8px 12px;font:500 .9rem Rubik,sans-serif";
      d.innerHTML = "האתר סגור כרגע לגולשים – רק את/ה רואה אותו כמנהל. <a href=\"" + base + "admin.html\" style=\"color:#fff;text-decoration:underline\">לפתיחה מחדש ← מסך הניהול</a>";
      document.body.appendChild(d); return;
    }
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;display:grid;place-items:center;padding:24px;text-align:center;font-family:Rubik,sans-serif;color:#3B2231;overflow:auto";
    d.innerHTML = "<div style=\"max-width:460px\"><img src=\"" + base + "images/logo.svg\" alt=\"ביוטי\" style=\"width:170px;margin-bottom:22px\">" +
      "<h1 style=\"font-weight:300;font-size:1.9rem;margin:0 0 12px;letter-spacing:.02em\">האתר סגור זמנית</h1>" +
      "<p style=\"color:#80616F;line-height:1.6;margin:0 0 20px\">" + esc(msg) + "</p>" +
      (wa ? "<a href=\"https://wa.me/" + wa + "\" style=\"display:inline-block;background:#DF4D77;color:#fff;text-decoration:none;font-weight:700;padding:12px 26px;border-radius:4px\">שלחו לנו הודעה בוואטסאפ</a>" : "") + "</div>";
    document.body.appendChild(d); document.documentElement.style.overflow = "hidden";
  }
  if (document.body) run(); else document.addEventListener("DOMContentLoaded", run);
})();
