import { json, bad, readJson, db, needAdmin, hashPassword, profile } from "./_lib.js";

/* GET /api/customers (מנהל) */
export async function onRequestGet({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const d = await db(env);
    const { results } = await d.prepare("SELECT * FROM customers ORDER BY created DESC LIMIT 2000").all();
    return json({ ok: true, customers: results.map((r) => ({ id: r.id, status: r.status, created: r.created, ...profile(r) })) });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}

/* PATCH /api/customers {id, status | password | remove} (מנהל) */
export async function onRequestPatch({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 2000);
    if (r.error) return r.error;
    const b = r.body || {};
    if (typeof b.id !== "string") return bad("בקשה לא תקינה");
    const d = await db(env);
    if (b.remove === true) await d.prepare("DELETE FROM customers WHERE id = ?").bind(b.id).run();
    else if (b.status === "approved" || b.status === "blocked") await d.prepare("UPDATE customers SET status = ? WHERE id = ?").bind(b.status, b.id).run();
    else if (typeof b.password === "string" && b.password.length >= 6 && b.password.length <= 100) {
      const h = await hashPassword(b.password);
      await d.prepare("UPDATE customers SET salt = ?, hash = ? WHERE id = ?").bind(h.salt, h.hash, b.id).run();
    } else return bad("בקשה לא תקינה");
    return json({ ok: true });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
