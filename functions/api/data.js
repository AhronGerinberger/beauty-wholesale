import { json, getKV, bad } from "./_lib.js";

/* GET /api/data – מה שהאתר הציבורי צריך: מוצרים והגדרות (בלי סיסמאות) */
export async function onRequestGet({ env }) {
  try {
    const [products, settings] = await Promise.all([getKV(env, "products"), getKV(env, "settings")]);
    return json({ ok: true, products: Array.isArray(products) ? products : null, settings: settings || {} });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
