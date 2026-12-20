import { db, approveRow, profile } from "./_lib.js";

/* הקישור מהמייל. GET רק מציג את הפרטים; האישור עצמו בלחיצה (POST),
   כדי שסורק קישורים של המייל לא יאשר לקוח מעצמו. */
const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function page(title, body, status = 200) {
  return new Response('<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>' + title + "</title><style>" +
    "body{font-family:Rubik,Arial,sans-serif;background:#FBF2F6;color:#3B2231;margin:0;padding:24px;display:flex;min-height:90vh}main{margin:auto;background:#fff;border-radius:10px;padding:28px;max-width:420px;width:100%;text-align:center}" +
    "dl{text-align:right;line-height:1.7}button{background:#DF4D77;color:#fff;border:0;border-radius:6px;padding:14px 30px;font:700 1rem inherit;cursor:pointer;width:100%}a{color:#80616F;display:inline-block;margin-top:16px}</style></head><body><main><h2>" +
    title + "</h2>" + body + '<a href="/admin.html">למסך הניהול</a></main></body></html>',
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "X-Frame-Options": "DENY" } });
}
const invalid = () => page("הקישור לא בתוקף", "<p>ייתכן שפג תוקפו או שהחשבון נמחק. אפשר לאשר במסך הניהול, בלשונית ״לקוחות״.</p>", 404);
const approved = (who) => page("✓ הלקוח אושר", "<p><b>" + esc(who) + "</b> יכול עכשיו להתחבר לאתר. כדאי לעדכן אותו.</p>");

export async function onRequestGet({ request, env }) {
  try {
    const row = await approveRow(request, env);
    if (!row) return invalid();
    const p = profile(row);
    if (row.status === "approved") return approved(p.business);
    if (row.status !== "pending") return page("החשבון חסום", "<p>לשינוי היכנסו למסך הניהול.</p>");
    const rows = [["שם העסק", p.business], ["שם משתמש", p.username], ["טלפון", p.phone], ["מייל", p.email], ["ח.פ./ע.מ.", p.bizId], ["כתובת", p.address]];
    return page("אישור לקוח חדש", "<dl>" + rows.filter((r) => r[1]).map((r) => "<div><b>" + r[0] + ":</b> " + esc(r[1]) + "</div>").join("") +
      '</dl><form method="post"><button type="submit">אישור הלקוח</button></form>');
  } catch (e) { return page("שגיאה", "<p>נסו שוב בעוד רגע.</p>", 500); }
}

export async function onRequestPost({ request, env }) {
  try {
    const row = await approveRow(request, env);
    if (!row) return invalid();
    const d = await db(env);
    await d.prepare("UPDATE customers SET status = 'approved' WHERE id = ? AND status = 'pending'").bind(row.id).run();
    if (row.status === "blocked") return page("החשבון חסום", "<p>לשינוי היכנסו למסך הניהול.</p>");
    return approved(profile(row).business);
  } catch (e) { return page("שגיאה", "<p>נסו שוב בעוד רגע.</p>", 500); }
}
