/* ביוטי סיטונאות – כלים משותפים לפונקציות השרת (Cloudflare Pages Functions + D1) */

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
export const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

/* ---------- מסד נתונים: טבלאות נוצרות אוטומטית בפעם הראשונה ---------- */
let ready = false;
export async function db(env) {
  if (!env.DB) throw new Error("חסר חיבור למסד הנתונים (D1 binding בשם DB)");
  if (!ready) {
    await env.DB.batch([
      env.DB.prepare("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, type TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, created INTEGER NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL)"),
      env.DB.prepare("CREATE TABLE IF NOT EXISTS customers (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL, data TEXT NOT NULL)")
    ]);
    ready = true;
  }
  return env.DB;
}
export async function getKV(env, k) {
  const d = await db(env);
  const row = await d.prepare("SELECT v FROM kv WHERE k = ?").bind(k).first();
  if (!row) return null;
  try { return JSON.parse(row.v); } catch (e) { return null; }
}
export async function setKV(env, k, value) {
  const d = await db(env);
  await d.prepare("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)").bind(k, JSON.stringify(value)).run();
}

/* ---------- הצפנה: סיסמה וטוקן כניסה ---------- */
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function unhex(s) { const a = new Uint8Array(s.length / 2); for (let i = 0; i < a.length; i++) a[i] = parseInt(s.substr(i * 2, 2), 16); return a; }

async function sha256(s) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(s))); }
function same(a, b) {            // השוואה בזמן קבוע
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function pbkdf2(pw, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unhex(saltHex), iterations: 100000 }, key, 256));
}
export async function hashPassword(pw) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await pbkdf2(pw, salt) };
}
export async function checkPassword(env, pw) {
  if (typeof pw !== "string" || !pw || pw.length > 200) return false;
  const stored = await getKV(env, "admin");
  if (stored && stored.salt && stored.hash) return same(await pbkdf2(pw, stored.salt), stored.hash);
  if (!env.ADMIN_PASSWORD) return false;
  return same(await sha256(pw), await sha256(String(env.ADMIN_PASSWORD)));
}

function secret(env) { return String(env.SESSION_SECRET || env.ADMIN_PASSWORD || ""); }
async function hmac(env, msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
export async function makeToken(env, hours = 12) {
  const exp = String(Date.now() + hours * 3600e3);
  return exp + "." + (await hmac(env, exp));
}
export async function isAdmin(request, env) {
  if (!secret(env)) return false;
  const h = request.headers.get("Authorization") || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  const i = t.indexOf(".");
  if (i < 1) return false;
  const exp = t.slice(0, i);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return same(t.slice(i + 1), await hmac(env, exp));
}
export async function needAdmin(request, env) {
  return (await isAdmin(request, env)) ? null : bad("נדרשת התחברות", 401);
}

export async function readJson(request, maxBytes) {
  const text = await request.text();
  if (text.length > maxBytes) return { error: bad("הבקשה גדולה מדי", 413) };
  try { return { body: JSON.parse(text) }; } catch (e) { return { error: bad("בקשה לא תקינה") }; }
}

/* הגדרות שמותר לשמור, ומה מהן ציבורי */
export const SETTING_KEYS = ["whatsapp", "phoneDisplay", "orderEmail", "wholesaleNote", "closedMessage", "vatRate"];
export function cleanSettings(input) {
  const out = {};
  SETTING_KEYS.forEach((k) => { if (typeof input[k] === "string") out[k] = input[k].slice(0, 2000); });
  out.siteClosed = input.siteClosed === true;
  return out;
}

/* ---------- לקוחות ---------- */
export const cleanUser = (u) => String(u || "").trim().replace(/\s+/g, " ").toLowerCase();
export async function verifyHash(pw, salt, hash) { return same(await pbkdf2(pw, salt), hash); }
export const randomId = () => hex(crypto.getRandomValues(new Uint8Array(12)));
/* הטוקן קשור לסיסמה: איפוס סיסמה מנתק את הלקוח. חסימה נבדקת בכל בקשה. */
const custSig = (env, id, exp, hash) => hmac(env, "cust|" + id + "|" + exp + "|" + hash);
export async function makeCustomerToken(env, row, hours = 12) {
  const exp = String(Date.now() + hours * 3600e3);
  return "c." + row.id + "." + exp + "." + (await custSig(env, row.id, exp, row.hash));
}
export function profile(row) {
  let d = {}; try { d = JSON.parse(row.data) || {}; } catch (e) {}
  return { ...d, username: row.username };
}
export async function getCustomer(request, env) {
  if (!secret(env)) return null;
  const h = request.headers.get("Authorization") || "";
  const m = /^Bearer c\.([a-f0-9]{24})\.(\d+)\.([a-f0-9]{64})$/.exec(h);
  if (!m || Number(m[2]) < Date.now()) return null;
  const d = await db(env);
  const row = await d.prepare("SELECT * FROM customers WHERE id = ?").bind(m[1]).first();
  if (!row || row.status !== "approved" || !same(m[3], await custSig(env, row.id, m[2], row.hash))) return null;
  return row;
}

/* ---------- מייל (דרך ה-Gmail של החנות) ---------- */
export async function sendMail(env, payload) {
  const url = String(env.MAIL_WEBHOOK_URL || "").trim();
  const key = String(env.MAIL_WEBHOOK_SECRET || "").trim();
  if (!url.startsWith("https://script.google.com/") || !key) return false;
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain; charset=utf-8" },
    body: JSON.stringify({ ...payload, secret: key })
  });
  const j = await r.json();
  return j.ok === true;
}

/* קישור אישור לקוח שנשלח במייל לבעל האתר: חתום, תקף 30 יום */
export const approveSig = (env, id, exp, hash) => hmac(env, "approve|" + id + "|" + exp + "|" + hash);
export async function approveLink(env, origin, id, hash) {
  const exp = String(Date.now() + 30 * 86400e3);
  return origin + "/api/approve?id=" + id + "&exp=" + exp + "&sig=" + (await approveSig(env, id, exp, hash));
}
export async function approveRow(request, env) {
  if (!secret(env)) return null;
  const q = new URL(request.url).searchParams;
  const id = q.get("id") || "", exp = q.get("exp") || "", sig = q.get("sig") || "";
  if (!/^[a-f0-9]{24}$/.test(id) || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  const d = await db(env);
  const row = await d.prepare("SELECT * FROM customers WHERE id = ?").bind(id).first();
  return row && same(sig, await approveSig(env, id, exp, row.hash)) ? row : null;
}
