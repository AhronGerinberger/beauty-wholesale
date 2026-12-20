import { json, bad, readJson, db, cleanUser, verifyHash, makeCustomerToken } from "./_lib.js";

/* POST /api/customer-login {username, password} */
export async function onRequestPost({ request, env }) {
  try {
    const r = await readJson(request, 2000);
    if (r.error) return r.error;
    const username = cleanUser(r.body && r.body.username), password = r.body && r.body.password;
    const d = await db(env);
    const row = await d.prepare("SELECT * FROM customers WHERE username = ?").bind(username).first();
    if (!row || typeof password !== "string" || password.length > 100 || !(await verifyHash(password, row.salt, row.hash))) {
      await new Promise((res) => setTimeout(res, 700));      // האטה קלה נגד ניחושים
      return bad("שם משתמש או סיסמה שגויים", 401);
    }
    if (row.status === "pending") return bad("החשבון עוד ממתין לאישור. נעדכן אתכם ברגע שיאושר.", 403);
    if (row.status !== "approved") return bad("החשבון חסום. פנו אלינו לבירור.", 403);
    return json({ ok: true, token: await makeCustomerToken(env, row) });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
