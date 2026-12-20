import { json, getKV, bad, isAdmin, getCustomer, profile } from "./_lib.js";

/* GET /api/data – מוצרים והגדרות. רק למנהל או ללקוח מאושר; לכל השאר האתר נעול. */
export async function onRequestGet({ request, env }) {
  try {
    const admin = await isAdmin(request, env);
    const customer = admin ? null : await getCustomer(request, env);
    const settings = (await getKV(env, "settings")) || {};
    if (!admin && !customer) {
      const open = {};                     // מה שמותר לראות לפני התחברות
      ["whatsapp", "phoneDisplay", "siteClosed", "closedMessage"].forEach((k) => { if (k in settings) open[k] = settings[k]; });
      return json({ ok: true, locked: true, products: [], settings: open });
    }
    const products = await getKV(env, "products");
    return json({ ok: true, products: Array.isArray(products) ? products : null, settings, customer: customer ? profile(customer) : null });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
