import { json, bad, readJson, db, needAdmin } from "./_lib.js";

/* POST /api/image {data: "data:image/jpeg;base64,..."} (מנהל בלבד) → {url} */
export async function onRequestPost({ request, env }) {
  try {
    const no = await needAdmin(request, env); if (no) return no;
    const r = await readJson(request, 1100000);
    if (r.error) return r.error;
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec((r.body && r.body.data) || "");
    if (!m) return bad("קובץ תמונה לא תקין");
    const id = [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const d = await db(env);
    await d.prepare("INSERT INTO images (id, type, data, created) VALUES (?, ?, ?, ?)").bind(id, m[1], m[2], Date.now()).run();
    return json({ ok: true, url: "/api/img/" + id });
  } catch (e) { return bad("שגיאת שרת: " + e.message, 500); }
}
