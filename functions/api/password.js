import { json, bad, readJson, setKV, needAdmin, hashPassword } from "./_lib.js";

/* PUT /api/password {password} – החלפת סיסמת מנהל (מנהל בלבד) */
export async function onRequestPut({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 2000);
    if (r.error) return r.error;
    const pw = r.body && r.body.password;
    if (typeof pw !== "string" || pw.length < 6 || pw.length > 200) return bad("הסיסמה צריכה להיות לפחות 6 תווים");
    await setKV(env, "admin", await hashPassword(pw));
    return json({ ok: true });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
