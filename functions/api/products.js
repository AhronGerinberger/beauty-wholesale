import { json, bad, readJson, setKV, needAdmin } from "./_lib.js";

/* PUT /api/products [..] – שמירת כל רשימת המוצרים (מנהל בלבד) */
export async function onRequestPut({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 1800000);
    if (r.error) return r.error;
    const list = r.body;
    if (!Array.isArray(list) || list.length > 20000) return bad("רשימת מוצרים לא תקינה");
    for (const p of list) {
      if (!p || typeof p !== "object" || typeof p.id !== "string" || typeof p.name !== "string") return bad("מוצר לא תקין ברשימה");
      if (typeof p.image === "string" && p.image.startsWith("data:")) return bad("תמונה לא הועלתה לשרת");
    }
    await setKV(env, "products", list);
    return json({ ok: true, count: list.length });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
