// Receives an Apple Pay purchase from the iPhone Shortcut and adds it to the budget.
// Body: { "merchant": "Tim Hortons", "amount": "$4.50", "card": "Rogers Mastercard" }   Header: x-key
const URL_ = Deno.env.get("SUPABASE_URL")!;
const newKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
const KEY = (newKeys && JSON.parse(newKeys)["default"]) || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const say = (message: string, status = 200) => new Response(JSON.stringify({ message }), { status, headers: { "content-type": "application/json" } });

async function db(path: string, method = "GET", body?: unknown) {
  const headers: Record<string, string> = { apikey: KEY, "content-type": "application/json" };
  if (KEY.startsWith("eyJ")) headers.authorization = `Bearer ${KEY}`;
  const r = await fetch(`${URL_}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error(`database ${r.status}: ${await r.text()}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
export function amountOf(v: unknown): number {
  let x = String(v ?? "").replace(/[^\d.,]/g, "");
  if (/,\d{1,2}$/.test(x) && !x.includes(".")) x = x.replace(/,(\d{1,2})$/, ".$1");
  return Math.round(parseFloat(x.replace(/,/g, "")) * 100) / 100;
}
export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return say("Send a purchase with POST", 405);
  try {
    const key = req.headers.get("x-key") || "";
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const owner = key.length >= 32 && (await db(`purchase_keys?hash=eq.${hash}&select=user_id`))[0];
    if (!owner) return say("That key isn't valid. Make a new one in Daybook settings.", 401);
    let b: Record<string, unknown>; try { b = await req.json(); } catch { return say("The purchase details didn't arrive as JSON", 400); }
    const amount = amountOf(b.amount), desc = String(b.merchant ?? "").trim().slice(0, 120), card = String(b.card ?? "").toLowerCase();
    if (!(amount > 0) || amount > 100000) return say("The amount was missing, so nothing was added", 400);
    const s = (await db(`settings?user_id=eq.${owner.user_id}&select=data&limit=1`))[0]?.data || {}, now = new Date();
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: s.tz || "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
    const account = /rogers/.test(card) ? "rogers" : /wealthsimple/.test(card) ? "ws" : /td/.test(card) ? (/debit|access/.test(card) ? "tddebit" : "tdcredit") : "rogers";
    // The Shortcut sometimes fires twice for one tap.
    const recent = await db(`tx?user_id=eq.${owner.user_id}&updated_at=gte.${new Date(+now - 120000).toISOString()}&select=data`) as { data: { desc: string; amount: number; src: string } }[];
    if (recent.some((r) => r.data.src === "tap" && r.data.amount === amount && r.data.desc === (desc || "Apple Pay purchase"))) return say("Already added");
    const id = crypto.randomUUID();
    await db("tx", "POST", { id, user_id: owner.user_id, data: { id, date, desc: desc || "Apple Pay purchase", amount, account, cat: null, src: "tap", fresh: true } });
    return say(`Added $${amount.toFixed(2)}${desc ? " at " + desc : ""}`);
  } catch (e) { console.error(e); return say("Server error, try again", 500); }
}
if (import.meta.main) Deno.serve(handler);
