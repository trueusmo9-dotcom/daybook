// Sends due reminders to your phone. Woken every minute by the database when something is due.
// GET returns the public push key the app needs. The key pair is made here on first use and kept in the database.
const URL_ = Deno.env.get("SUPABASE_URL")!;
const newKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
const KEY = (newKeys && JSON.parse(newKeys)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info" };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors, "content-type": "application/json" } });

async function db(path: string, method = "GET", body?: unknown) {
  const headers: Record<string, string> = { apikey: KEY, "content-type": "application/json" };
  if (KEY.startsWith("eyJ")) headers.authorization = `Bearer ${KEY}`;
  const r = await fetch(`${URL_}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

// ----- Web Push encryption (RFC 8291, aes128gcm) and sender identity (RFC 8292) -----
const enc = new TextEncoder();
type B = Uint8Array<ArrayBuffer>;
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (s: string): B => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cat = (...a: Uint8Array[]): B => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt: B, ikm: B, info: B, len: number): Promise<B> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, len * 8));
}
export async function encrypt(text: string, p256dh: string, auth: string): Promise<B> {
  const ua = un64(p256dh), salt = crypto.getRandomValues(new Uint8Array(16));
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const theirs = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, pair.privateKey, 256));
  const ikm = await hkdf(un64(auth), shared, cat(enc.encode("WebPush: info\0"), ua, mine), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0") as B, 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0") as B, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, body);
}
async function identity(endpoint: string, pub: string, jwk: string, contact: string) {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (o: unknown) => b64(enc.encode(JSON.stringify(o)));
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: contact })}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(body));
  return `vapid t=${body}.${b64(new Uint8Array(sig))}, k=${pub}`;
}
async function config(): Promise<Record<string, string>> {
  let c = await db("rpc/server_config", "POST", {});
  if (!c.push_keys) {
    const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    const pub = b64(new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey)));
    await db("rpc/server_config_once", "POST", { k: "push_keys", v: JSON.stringify({ pub, jwk: JSON.stringify(await crypto.subtle.exportKey("jwk", p.privateKey)) }) });
    c = await db("rpc/server_config", "POST", {}); // re-read, in case two calls raced
  }
  return c;
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const c = await config(), keys = JSON.parse(c.push_keys);
    if (req.method === "GET") return json({ publicKey: keys.pub });
    if (req.headers.get("x-cron-key") !== c.cron_key) return json({ error: "Not allowed" }, 401);
    const due = await db("rpc/claim_alerts", "POST", {}) as { id: number; user_id: string; item_id: string | null; title: string; body: string }[];
    let sent = 0;
    for (const a of due) {
      const subs = await db(`push_subs?user_id=eq.${a.user_id}&select=endpoint,p256dh,auth,app_url`) as { endpoint: string; p256dh: string; auth: string; app_url: string }[];
      let ok = 0, retry = 0;
      await Promise.all(subs.map(async (s) => {
        try {
          const navigate = s.app_url + (a.item_id ? `#item-${a.item_id}` : "");
          const payload = JSON.stringify({ web_push: 8030, notification: { title: a.title, body: a.body, navigate, tag: `alert-${a.id}`, silent: false } });
          const r = await fetch(s.endpoint, { method: "POST", headers: { ttl: "86400", urgency: "high", "content-encoding": "aes128gcm", "content-type": "application/octet-stream", authorization: await identity(s.endpoint, keys.pub, keys.jwk, c.project_url) }, body: await encrypt(payload, s.p256dh, s.auth) });
          await r.body?.cancel();
          if (r.ok) ok++;
          else if (r.status === 404 || r.status === 410) await db(`push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, "DELETE"); // phone unsubscribed
          else { retry++; console.error("push refused", r.status); }
        } catch (e) { retry++; console.error("push failed", String(e)); }
      }));
      if (ok) sent++; else if (retry) await db(`alerts?id=eq.${a.id}`, "PATCH", { sent_at: null }); // try again next minute, up to 5 times
    }
    return json({ due: due.length, sent });
  } catch (e) { console.error(e); return json({ error: "Server error" }, 500); }
}
if (import.meta.main) Deno.serve(handler);
