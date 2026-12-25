// Saves on this device first, then syncs to the database. With no config.js values it runs as a preview on sample data.
import { defaults, iso, addDays, alertTimes, clock, day } from './core.js';
const cfg = window.DAYBOOK || {}, KEY = 'daybook:v1';
export const live = !!(cfg.url && cfg.key);
export const S = { items: {}, tx: {}, settings: defaults() };
export const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
export const sync = { state: 'ok', message: '', user: null };
let sb = null, outbox = [], busy = false, listeners = [];
export const onChange = f => listeners.push(f);
const changed = () => listeners.forEach(f => f());
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, outbox, user: sync.user })); } catch {} };
function recall() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.settings) { Object.assign(S, { items: d.items, tx: d.tx, settings: { ...defaults(), ...d.settings } }); outbox = d.outbox || []; sync.user = d.user || null; return true; } } catch {} return false; }

function queue(op) { if (!live) return; if (op.op !== 'del') outbox = outbox.filter(o => !(o.t === op.t && o.id === op.id && o.op === op.op && !o.sending)); outbox.push(op); }
export function put(table, row) { S[table][row.id] = row; queue({ t: table, op: 'put', id: row.id }); if (table === 'items') queue({ t: 'alerts', op: 'alerts', id: row.id }); keep(); flush(); }
export function putMany(table, rows) { for (const r of rows) { S[table][r.id] = r; queue({ t: table, op: 'put', id: r.id }); } keep(); flush(); }
export function del(table, id) { delete S[table][id]; outbox = outbox.filter(o => o.id !== id || o.sending); queue({ t: table, op: 'del', id }); keep(); flush(); }
export function saveSettings() { queue({ t: 'settings', op: 'put', id: 'settings' }); keep(); flush(); }

const must = r => { if (r.error) throw r.error; return r.data; };
let flushing = null;
export function flush() { if (!live || !sb || !sync.user) return Promise.resolve(); return flushing ||= run().finally(() => { flushing = null; }); }
async function run() {
  while (outbox.length) {
    const o = outbox[0], batch = [o];
    if (o.op === 'put') for (let i = 1; i < outbox.length && batch.length < 300 && outbox[i].t === o.t && outbox[i].op === 'put'; i++) batch.push(outbox[i]);
    batch.forEach(b => b.sending = true);
    try {
      if (o.op === 'del') must(await sb.from(o.t).delete().eq('id', o.id));
      else if (o.op === 'alerts') await pushAlerts(o.id);
      else {
        const rows = o.t === 'settings' ? [{ id: sync.user.id, data: S.settings }] : batch.map(b => S[o.t][b.id]).filter(Boolean).map(d => ({ id: d.id, data: d }));
        if (rows.length) must(await sb.from(o.t).upsert(rows.map(r => ({ ...r, updated_at: new Date().toISOString() }))));
      }
      outbox = outbox.filter(x => !batch.includes(x)); sync.state = 'ok'; sync.message = ''; keep();
    } catch (e) {
      batch.forEach(b => delete b.sending); const off = !navigator.onLine || /fetch|network|load failed/i.test(e.message || '');
      sync.state = off ? 'offline' : 'error'; sync.message = off ? `Offline. ${outbox.length} change${outbox.length > 1 ? 's' : ''} will sync later.` : `Changes aren't syncing: ${e.message}`; keep(); changed(); return;
    }
  }
}
async function pushAlerts(id) {
  const it = S.items[id]; must(await sb.from('alerts').delete().eq('item_id', id).is('sent_at', null)); if (!it) return;
  const lead = it.lead || 0, body = it.kind === 'event' ? (it.time ? `${lead ? 'Starts at ' : ''}${clock(it.time)}` : 'Today') : (it.notes || (it.time ? `Due ${clock(it.time)}` : 'Due today'));
  const rows = alertTimes(it).map(t => ({ item_id: id, fire_at: t.toISOString(), title: it.title, body }));
  if (rows.length) must(await sb.from('alerts').upsert(rows, { onConflict: 'item_id,fire_at', ignoreDuplicates: true }));
}
async function all(table) { const out = []; for (let i = 0; ; i += 1000) { const d = must(await sb.from(table).select('id,data').order('id').range(i, i + 999)); out.push(...d); if (d.length < 1000) return Object.fromEntries(out.map(r => [r.id, r.data])); } }
export async function pull() {
  if (!live || !sb || !sync.user || busy) return; busy = true;
  try {
    await flush(); if (outbox.length) return;
    const [items, tx, set] = await Promise.all([all('items'), all('tx'), sb.from('settings').select('data').eq('id', sync.user.id).then(must)]);
    if (!outbox.length) { // nothing was edited while loading
      S.items = items; S.tx = tx; if (set[0]) {
        S.settings = { ...defaults(), ...set[0].data };
        if (!set[0].data.v) { if (S.settings.income.freq === 'biweekly') S.settings.income.freq = 'twice a month'; saveSettings(); } // first version assumed every two weeks
      } else saveSettings(); keep(); changed();
    }
  } catch (e) { sync.state = navigator.onLine ? 'error' : 'offline'; sync.message = navigator.onLine ? `Couldn't load the latest: ${e.message}` : 'Offline. Showing what was last saved here.'; changed(); } finally { busy = false; }
}

// ---------- sign-in ----------
const home = () => location.origin + location.pathname.replace(/index\.html$/, '');
export async function start() {
  if (!live) { if (!recall()) sample(); return 'ready'; }
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/supabase.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
  sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { flowType: 'pkce' } });
  const cached = recall(), { data } = await sb.auth.getSession();
  if (!data?.session) return cached && sync.user && !navigator.onLine ? 'ready' : 'signin';
  const u = data.session.user; if (sync.user && sync.user.id !== u.id) { Object.assign(S, { items: {}, tx: {}, settings: defaults() }); outbox = []; }
  sync.user = { id: u.id, email: u.email };
  if (navigator.onLine) { const r = await sb.rpc('is_owner'); if (!r.error && r.data === false) return 'stranger'; }
  await pull(); topUp();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pull(); }); addEventListener('online', pull); setInterval(() => { if (!document.hidden) pull(); }, 6e4);
  return 'ready';
}
function topUp() { const t = iso(new Date()); if (S.lastTop === t) return; S.lastTop = t; for (const it of Object.values(S.items)) if (it.repeat && it.remind) queue({ t: 'alerts', op: 'alerts', id: it.id }); keep(); flush(); }
export const signIn = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: home(), queryParams: { prompt: 'select_account' } } });
export async function signOut() { await flush(); await disablePush().catch(() => {}); await sb.auth.signOut(); try { localStorage.removeItem(KEY); } catch {} location.reload(); }
export const pending = () => outbox.length;

// ---------- notifications ----------
export const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export async function pushState() {
  if (!live) return 'preview'; if (!('PushManager' in window) || !('serviceWorker' in navigator)) return /iPhone|iPad/.test(navigator.userAgent) && !standalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription() && Notification.permission === 'granted' ? 'on' : 'off';
}
export async function enablePush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were not allowed. Turn them on in iPhone Settings, Notifications, Daybook.');
  const r = await fetch(`${cfg.url}/functions/v1/send-alerts`); if (!r.ok) throw new Error('The notification sender isn\'t set up yet (step 4 in the guide).');
  const { publicKey } = await r.json(), reg = await navigator.serviceWorker.ready;
  const raw = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const sub = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw })).toJSON();
  must(await sb.from('push_subs').upsert({ endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, app_url: home() }));
}
export async function disablePush() { const reg = await navigator.serviceWorker?.getRegistration(), sub = await reg?.pushManager?.getSubscription(); if (sub) { await sb.from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); } }
export const testPush = async () => must(await sb.from('alerts').insert({ fire_at: new Date().toISOString(), title: 'Notifications work', body: 'Daybook can reach this device.' }));

export async function purchaseKey() {
  const key = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('');
  must(await sb.from('purchase_keys').delete().eq('user_id', sync.user.id)); must(await sb.from('purchase_keys').insert({ hash })); return key;
}
export const purchaseURL = `${cfg.url || 'https://YOUR-PROJECT.supabase.co'}/functions/v1/log-purchase`;

// ---------- preview content ----------
export function clearAll() { Object.assign(S, { items: {}, tx: {}, settings: defaults() }); keep(); changed(); }
export function sample() {
  Object.assign(S, { items: {}, tx: {}, settings: defaults() });
  const t = iso(new Date()), d = n => addDays(t, n), wk = day(t).getDay();
  const I = (o) => { const it = { id: uid(), kind: 'reminder', remind: true, lead: 0, ...o }; S.items[it.id] = it; };
  I({ title: 'Renew licence plate sticker', date: d(-1), time: '10:00' }); I({ title: 'Send in timesheet', date: t, time: '23:45' }); I({ title: 'Put bins out', date: d(1), time: '20:00', repeat: { f: 'week', n: 1, days: [(wk + 1) % 7] } });
  I({ title: 'Pay Rogers Mastercard', date: d(4), time: '09:00', repeat: { f: 'month', n: 1, dom: day(d(4)).getDate() } }); I({ title: 'Book dentist', date: d(6) }); I({ title: 'Look into opening an FHSA', remind: false });
  const E = o => I({ kind: 'event', remind: false, ...o });
  E({ title: 'Dinner with friends', type: 'people', date: d(2), time: '18:30', end: '21:00', remind: true, lead: 60 }); E({ title: 'Gym', type: 'health', date: d(-6), time: '17:30', end: '18:30', repeat: { f: 'week', n: 1, days: [1, 3, 5] } }); E({ title: 'Cottage weekend', type: 'trip', date: d(6), time: '15:00', endDate: d(9), end: '11:00', remind: true, lead: 1440 }); E({ title: 'Haircut', date: d(5), time: '11:00', end: '11:45', remind: true, lead: 30 });
  const T = (n, desc, amount, account, cat, src = 'file') => { const x = d(-n); const id = uid(); S.tx[id] = { id, date: x, desc, amount, account, cat, src }; };
  const n = day(t).getDate();
  [[1, 'Tim Hortons', 6.85, 'rogers', 'eating', 'tap'], [1, 'Petro-Canada', 48.1, 'rogers', 'gas', 'tap'], [2, 'No Frills', 74.32, 'rogers', 'groceries'], [3, 'KW Hobby Supply', 38.4, 'rogers', null], [4, 'Shawarma Plus', 17.5, 'rogers', 'eating'], [5, 'Winners', 52.9, 'tdcredit', 'shopping'], [6, 'Rogers Mastercard payment', 412.6, 'ws', 'transfer'], [6, 'Payment, thank you', -412.6, 'rogers', 'transfer'], [8, 'Zehrs', 61.08, 'rogers', 'groceries'], [9, 'Cineplex', 31.2, 'rogers', 'fun'], [10, 'Payroll deposit', -2055.89, 'ws', 'income'], [11, 'Esso', 51.77, 'rogers', 'gas'], [13, 'Shoppers Drug Mart', 23.45, 'rogers', 'health'], [15, 'Etsy gift', 44, 'tdcredit', 'travel'], [17, 'Costco', 88.6, 'rogers', 'groceries'], [19, 'Canadian Tire', 36.12, 'rogers', 'car'], [21, 'Spotify', 15.81, 'rogers', 'spotify']]
    .forEach(a => { if (a[0] < Math.max(n, 12)) T(...a); });
  // six earlier months, so the trends have something to show
  const shops = [['No Frills', 82, 'groceries', 7], ['Tim Hortons', 7, 'eating', 5], ['Shawarma Plus', 18, 'eating', 9], ['Esso', 52, 'gas', 6], ['Winners', 47, 'shopping', 19], ['Cineplex', 33, 'fun', 23], ['Shoppers Drug Mart', 26, 'health', 21], ['Canadian Tire', 58, 'car', 37]];
  for (let k = 24; k < 190; k++) shops.forEach(([m, a, c, every], i) => { if ((k + i * 2) % every === 0) T(k, m, Math.round(a * (75 + (k * 37 + i * 11) % 50)) / 100, 'rogers', c); });
  for (let k = 40; k < 190; k += 45) T(k, 'KW Hobby Supply', 41.2, 'rogers', null);
  [2400, 600, 8200, 4100, 310, 0].forEach((b, i) => Object.assign(S.settings.accounts[i], { balance: b, asOf: t }));
  keep(); changed();
}
