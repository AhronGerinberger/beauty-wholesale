import { json, bad, readJson, db, needAdmin } from "./_lib.js";

const STATUSES = ["new", "work", "done", "cancel"];

/* GET /api/orders (מנהל בלבד) – ההזמנות האחרונות */
export async function onRequestGet({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const d = await db(env);
    const { results } = await d.prepare("SELECT id, created, status, data FROM orders ORDER BY created DESC LIMIT 300").all();
    const orders = results.map((r) => { let o = null; try { o = JSON.parse(r.data); } catch (e) {} return { id: r.id, created: r.created, status: r.status, order: o }; });
    return json({ ok: true, orders });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}

/* PATCH /api/orders {id, status} (מנהל בלבד) */
export async function onRequestPatch({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 2000);
    if (r.error) return r.error;
    const b = r.body || {};
    if (typeof b.id !== "string" || !STATUSES.includes(b.status)) return bad("בקשה לא תקינה");
    const d = await db(env);
    await d.prepare("UPDATE orders SET status = ? WHERE id = ?").bind(b.status, b.id).run();
    return json({ ok: true });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
