import { json, bad, readJson, db, getKV, isAdmin, getCustomer, profile, sendMail } from "./_lib.js";

/* POST /api/order {order, pdf} – הזמנה מהאתר (לקוח מאושר בלבד; פרטי העסק נלקחים מהחשבון).
   ההזמנה נשמרת תמיד במסד הנתונים; מייל נשלח דרך ה-Gmail של החנות אם הוגדרו MAIL_WEBHOOK_URL ו-MAIL_WEBHOOK_SECRET
   (הסקריפט: docs/gmail-script.gs). */

const str = (v, n = 300) => (typeof v === "string" ? v.slice(0, n) : "");
const money = (n) => "₪" + (Number(n) % 1 ? Number(n).toFixed(2) : Number(n));

function clean(o) {
  if (!o || typeof o !== "object" || !Array.isArray(o.items) || !o.items.length || o.items.length > 300) return null;
  const biz = o.biz || {};
  const out = {
    no: str(o.no, 40), date: str(o.date, 60),
    biz: { business: str(biz.business, 120), bizId: str(biz.bizId, 40), contact: str(biz.contact, 120), phone: str(biz.phone, 40), email: str(biz.email, 120), address: str(biz.address, 200), notes: str(biz.notes, 1500) },
    items: o.items.map((it) => ({
      name: str(it.name, 200), brand: str(it.brand, 100), opt: str(it.opt, 120), sku: str(it.sku, 130),
      qty: Math.max(0, Math.min(100000, Math.round(Number(it.qty) || 0))),
      unit: it.unit === null || it.unit === undefined ? null : Number(it.unit) || 0,
      total: it.total === null || it.total === undefined ? null : Number(it.total) || 0
    })),
    sum: Number(o.sum) || 0, missing: Number(o.missing) || 0, units: Number(o.units) || 0
  };
  if (!out.no || !out.biz.business || !out.biz.contact || !out.biz.phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.biz.email)) return null;
  return out;
}

function totalsText(o, rate) {
  if (!o.sum) return "";
  const r = parseFloat(rate) >= 0 && parseFloat(rate) <= 100 ? parseFloat(rate) : 18;
  const vat = Math.round(o.sum * r) / 100;
  return "\nסה״כ לפני מע״מ: " + money(o.sum) + "\nמע״מ " + r + "%: " + money(vat) + "\nסה״כ כולל מע״מ: " + money(Math.round((o.sum + vat) * 100) / 100);
}

function textOf(o, rate) {
  return "הזמנת סיטונאות " + o.no + " · " + o.date + "\n\n" +
    o.items.map((it, i) => (i + 1) + ". " + it.brand + " – " + it.name + (it.opt ? " (" + it.opt + ")" : "") + (it.sku ? " [מק״ט " + it.sku + "]" : "") + " × " + it.qty + (it.unit !== null ? " = " + money(it.total) : " (מחיר לפי הצעה)")).join("\n") +
    "\n\nסה״כ: " + o.units + " יח׳" + (o.missing ? " (+ " + o.missing + " פריטים במחיר לפי הצעה, לא כלולים בסכום)" : "") + totalsText(o, rate) +
    "\n\nעסק: " + o.biz.business + (o.biz.bizId ? " (ח.פ./ע.מ. " + o.biz.bizId + ")" : "") +
    "\nאיש קשר: " + o.biz.contact + "\nטלפון: " + o.biz.phone + "\nמייל: " + o.biz.email +
    (o.biz.address ? "\nכתובת: " + o.biz.address : "") + (o.biz.notes ? "\nהערות: " + o.biz.notes : "");
}

/* עותק ללקוח נבנה רק מנתוני הקטלוג, כדי שאי אפשר יהיה לשלוח טקסט חופשי מה-Gmail של החנות */
function customerCopy(o, products) {
  if (!/^W[0-9-]{5,30}$/.test(o.no)) return null;
  const lines = [];
  o.items.forEach((it) => {
    const p = products.find((x) => x.name === it.name && (x.brand || "") === it.brand);
    if (!p) return;
    const opts = [...(p.sizes || []).map((s) => s.label), ...(p.colors || []).map((c) => c.name)].filter((v) => v && it.opt.includes(v));
    lines.push((lines.length + 1) + ". " + (p.brand ? p.brand + " – " : "") + p.name + (opts.length ? " (" + opts.join(", ") + ")" : "") + " × " + it.qty);
  });
  if (!lines.length) return null;
  return {
    to: o.biz.email,
    subject: "העתק הזמנה " + o.no + " – ביוטי סיטונאות",
    text: "תודה על הזמנתך! קיבלנו את ההזמנה ונחזור אליך בהקדם.\n\nמספר הזמנה: " + o.no + "\n\n" + lines.join("\n")
  };
}

export async function onRequestPost({ request, env }) {
  try {
    const r = await readJson(request, 4500000);
    if (r.error) return r.error;
    const customer = await getCustomer(request, env);
    if (!customer && !(await isAdmin(request, env))) return bad("נדרשת התחברות", 401);
    const raw = r.body && r.body.order;
    if (customer && raw && typeof raw === "object") {
      const me = profile(customer);
      raw.biz = { ...(raw.biz || {}), business: me.business, bizId: me.bizId, contact: me.contact, phone: me.phone, email: me.email };
    }
    const o = clean(raw);
    if (!o) return bad("פרטי ההזמנה לא תקינים");
    let pdf = typeof (r.body && r.body.pdf) === "string" ? r.body.pdf : "";
    if (pdf.startsWith("data:")) pdf = pdf.slice(pdf.indexOf(",") + 1);
    if (!/^[A-Za-z0-9+/=]*$/.test(pdf) || pdf.length > 3800000) pdf = "";

    const d = await db(env);
    const ins = await d.prepare("INSERT OR IGNORE INTO orders (id, created, status, data) VALUES (?, ?, 'new', ?)").bind(o.no, Date.now(), JSON.stringify(o)).run();

    let mailed = false;
    const duplicate = !!(ins && ins.meta && ins.meta.changes === 0);   // אותה הזמנה נשלחה שוב – בלי מייל נוסף
    if (!duplicate && env.MAIL_WEBHOOK_URL) {
      try {
        mailed = await sendMail(env, {
          subject: "הזמנת סיטונאות " + o.no + " – " + o.biz.business,
          text: textOf(o, ((await getKV(env, "settings")) || {}).vatRate), replyTo: o.biz.email, pdf, filename: "הזמנה-" + o.no + ".pdf",
          customer: customerCopy(o, (await getKV(env, "products")) || [])
        });
      } catch (e) { mailed = false; }
    }
    return json({ ok: true, mailed });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
