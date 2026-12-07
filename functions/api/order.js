import { json, bad, readJson, db, getKV } from "./_lib.js";

/* POST /api/order {order, pdf} – הזמנה מהאתר (פתוח לכולם).
   ההזמנה נשמרת תמיד במסד הנתונים; מייל נשלח אם הוגדר RESEND_API_KEY. */

const str = (v, n = 300) => (typeof v === "string" ? v.slice(0, n) : "");
const money = (n) => "₪" + (Number(n) % 1 ? Number(n).toFixed(2) : Number(n));

function clean(o) {
  if (!o || typeof o !== "object" || !Array.isArray(o.items) || !o.items.length || o.items.length > 300) return null;
  const biz = o.biz || {};
  const out = {
    no: str(o.no, 40), date: str(o.date, 60),
    biz: { business: str(biz.business, 120), bizId: str(biz.bizId, 40), contact: str(biz.contact, 120), phone: str(biz.phone, 40), email: str(biz.email, 120), address: str(biz.address, 200), notes: str(biz.notes, 1500) },
    items: o.items.map((it) => ({
      name: str(it.name, 200), brand: str(it.brand, 100), opt: str(it.opt, 120),
      qty: Math.max(0, Math.min(100000, Math.round(Number(it.qty) || 0))),
      unit: it.unit === null || it.unit === undefined ? null : Number(it.unit) || 0,
      total: it.total === null || it.total === undefined ? null : Number(it.total) || 0
    })),
    sum: Number(o.sum) || 0, missing: Number(o.missing) || 0, units: Number(o.units) || 0
  };
  if (!out.no || !out.biz.business || !out.biz.contact || !out.biz.phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.biz.email)) return null;
  return out;
}

function textOf(o) {
  return "הזמנת סיטונאות " + o.no + " · " + o.date + "\n\n" +
    o.items.map((it, i) => (i + 1) + ". " + it.brand + " – " + it.name + (it.opt ? " (" + it.opt + ")" : "") + " × " + it.qty + (it.unit !== null ? " = " + money(it.total) : " (מחיר לפי הצעה)")).join("\n") +
    "\n\nסה״כ: " + o.units + " יח׳" + (o.sum ? " · " + money(o.sum) : "") + (o.missing ? " (+ " + o.missing + " פריטים במחיר לפי הצעה)" : "") +
    "\n\nעסק: " + o.biz.business + (o.biz.bizId ? " (ח.פ./ע.מ. " + o.biz.bizId + ")" : "") +
    "\nאיש קשר: " + o.biz.contact + "\nטלפון: " + o.biz.phone + "\nמייל: " + o.biz.email +
    (o.biz.address ? "\nכתובת: " + o.biz.address : "") + (o.biz.notes ? "\nהערות: " + o.biz.notes : "");
}

async function sendMail(env, { to, subject, text, replyTo, pdf, filename }) {
  const body = {
    from: env.MAIL_FROM || "ביוטי סיטונאות <onboarding@resend.dev>",
    to: [to], subject, text
  };
  if (replyTo) body.reply_to = replyTo;
  if (pdf) body.attachments = [{ filename, content: pdf }];
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return r.ok;
}

export async function onRequestPost({ request, env }) {
  try {
    const r = await readJson(request, 4500000);
    if (r.error) return r.error;
    const o = clean(r.body && r.body.order);
    if (!o) return bad("פרטי ההזמנה לא תקינים");
    let pdf = typeof (r.body && r.body.pdf) === "string" ? r.body.pdf : "";
    if (pdf.startsWith("data:")) pdf = pdf.slice(pdf.indexOf(",") + 1);
    if (!/^[A-Za-z0-9+/=]*$/.test(pdf) || pdf.length > 3800000) pdf = "";

    const d = await db(env);
    await d.prepare("INSERT OR IGNORE INTO orders (id, created, status, data) VALUES (?, ?, 'new', ?)").bind(o.no, Date.now(), JSON.stringify(o)).run();

    let mailed = false;
    if (env.RESEND_API_KEY) {
      const settings = (await getKV(env, "settings")) || {};
      const shop = String(env.ORDER_EMAIL || settings.orderEmail || "").trim();
      const subject = "הזמנת סיטונאות " + o.no + " – " + o.biz.business;
      const filename = "הזמנה-" + o.no + ".pdf";
      if (shop) {
        try { mailed = await sendMail(env, { to: shop, subject, text: textOf(o), replyTo: o.biz.email, pdf, filename }); } catch (e) { mailed = false; }
      }
      /* עותק ללקוח – רק אם הוגדר דומיין מאומת ב-Resend (MAIL_FROM) */
      if (env.MAIL_FROM && env.CUSTOMER_COPY !== "0") {
        try { await sendMail(env, { to: o.biz.email, subject: "העתק הזמנה " + o.no + " – ביוטי", text: "תודה על הזמנתך! קיבלנו את ההזמנה ונחזור אליך בהקדם.\n\n" + textOf(o), pdf, filename }); } catch (e) {}
      }
    }
    return json({ ok: true, mailed });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
