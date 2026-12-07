import { json, bad, readJson, checkPassword, makeToken } from "./_lib.js";

/* POST /api/login {password} */
export async function onRequestPost({ request, env }) {
  try {
    if (!env.ADMIN_PASSWORD && !env.SESSION_SECRET) return bad("לא הוגדרה סיסמת מנהל בשרת (ADMIN_PASSWORD)", 500);
    const r = await readJson(request, 2000);
    if (r.error) return r.error;
    if (await checkPassword(env, r.body && r.body.password)) return json({ ok: true, token: await makeToken(env) });
    await new Promise((res) => setTimeout(res, 700));      // האטה קלה נגד ניחושים
    return bad("סיסמה שגויה", 401);
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
