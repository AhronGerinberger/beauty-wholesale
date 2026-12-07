import { db } from "../_lib.js";

/* GET /api/img/:id – הגשת תמונה ששמורה במסד הנתונים */
export async function onRequestGet({ params, env }) {
  try {
    const id = String(params.id || "");
    if (!/^[a-f0-9]{8,32}$/.test(id)) return new Response("not found", { status: 404 });
    const d = await db(env);
    const row = await d.prepare("SELECT type, data FROM images WHERE id = ?").bind(id).first();
    if (!row) return new Response("not found", { status: 404 });
    const bin = atob(row.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Response(bytes, { headers: { "Content-Type": row.type, "Cache-Control": "public, max-age=31536000, immutable" } });
  } catch (e) { return new Response("error", { status: 500 }); }
}
