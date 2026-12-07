import { json, bad, readJson, setKV, needAdmin, cleanSettings } from "./_lib.js";

/* PUT /api/settings {...} (מנהל בלבד) */
export async function onRequestPut({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 20000);
    if (r.error) return r.error;
    if (!r.body || typeof r.body !== "object") return bad("הגדרות לא תקינות");
    const s = cleanSettings(r.body);
    await setKV(env, "settings", s);
    return json({ ok: true, settings: s });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
