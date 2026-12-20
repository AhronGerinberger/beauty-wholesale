import { json, bad, readJson, db, hashPassword, cleanUser, randomId } from "./_lib.js";

/* POST /api/register – הרשמת לקוח. החשבון ממתין לאישור המנהל. */
const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function onRequestPost({ request, env }) {
  try {
    const r = await readJson(request, 5000);
    if (r.error) return r.error;
    const b = r.body || {};
    const username = cleanUser(b.username), password = typeof b.password === "string" ? b.password : "";
    if (!/^[\p{L}\p{N}._@'"׳״ -]{3,40}$/u.test(username)) return bad("שם משתמש: 3–40 תווים (אותיות, מספרים ורווחים)");
    if (password.length < 6 || password.length > 100) return bad("הסיסמה צריכה להיות לפחות 6 תווים");
    const data = { business: str(b.business, 120), bizId: str(b.bizId, 40), contact: str(b.username, 80).replace(/\s+/g, " "), phone: str(b.phone, 40), email: str(b.email, 120), address: str(b.address, 200) };
    if (!data.business || !data.phone) return bad("נא למלא שם עסק וטלפון");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return bad("כתובת המייל לא תקינה");

    const d = await db(env);
    if (await d.prepare("SELECT id FROM customers WHERE username = ?").bind(username).first()) return bad("שם המשתמש תפוס, בחרו שם אחר", 409);
    const waiting = await d.prepare("SELECT COUNT(*) AS n FROM customers WHERE status = 'pending'").first();
    if (waiting && waiting.n >= 300) return bad("יש כרגע יותר מדי בקשות, נסו מאוחר יותר", 429);
    const h = await hashPassword(password);
    await d.prepare("INSERT INTO customers (id, username, salt, hash, status, created, data) VALUES (?, ?, ?, ?, 'pending', ?, ?)")
      .bind(randomId(), username, h.salt, h.hash, Date.now(), JSON.stringify(data)).run();
    return json({ ok: true });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
