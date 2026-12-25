// Pure logic: dates, typing shortcuts, repeats, bank files and budget math. No page code here.

// ---------- dates (always the local calendar date, never UTC) ----------
export const p2 = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
export const diff = (a, b) => Math.round((day(b) - day(a)) / 864e5);
export const weekStart = s => addDays(s, -((day(s).getDay() + 6) % 7)); // Monday
export const at = (date, time) => { const d = day(date), [h, m] = (time || '09:00').split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const clock = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + p2(m) : ''}${h < 12 ? 'am' : 'pm'}`; };
export const niceDate = (s, today) => {
  const n = diff(today, s), d = day(s);
  if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return DAYS[d.getDay()];
  return `${DAYS[d.getDay()].slice(0, 3)}, ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}${d.getFullYear() !== day(today).getFullYear() ? ' ' + d.getFullYear() : ''}`;
};

// ---------- repeats: {f:'day'|'week'|'month'|'year', n, days:[0-6], dom, until} ----------
export function occurrences(it, from, to, max = 800) {
  if (!it.date) return [];
  const r = it.repeat, skip = new Set(it.skip || []);
  if (!r) return it.date >= from && it.date <= to ? [it.date] : [];
  const out = [], end = r.until && r.until < to ? r.until : to, n = r.n || 1, s = day(it.date);
  const push = d => { if (d >= it.date && d >= from && d <= end && !skip.has(d)) out.push(d); };
  if (r.f === 'day') {
    let k = Math.max(0, Math.floor(diff(it.date, from) / n));
    for (let d = addDays(it.date, k * n); d <= end && out.length < max; d = addDays(d, n)) push(d);
  } else if (r.f === 'week') {
    const days = (r.days?.length ? r.days : [s.getDay()]).map(x => (x + 6) % 7).sort((a, b) => a - b), w0 = weekStart(it.date);
    let k = Math.max(0, Math.floor(diff(w0, from) / 7 / n));
    for (let w = addDays(w0, k * n * 7); w <= end && out.length < max; w = addDays(w, n * 7)) for (const x of days) push(addDays(w, x));
  } else {
    const step = r.f === 'year' ? 12 * n : n, dom = r.dom || s.getDate();
    for (let k = 0; out.length < max; k++) {
      const m = s.getMonth() + k * step, y = s.getFullYear() + Math.floor(m / 12), mm = m % 12;
      const d = `${y}-${p2(mm + 1)}-${p2(Math.min(dom, daysIn(y, mm)))}`;
      if (d > end) break; push(d);
    }
  }
  return out.slice(0, max);
}
// each time an item happens between two dates, including multi-day ones that started earlier
export const lengthOf = it => it.endDate && it.date && it.endDate > it.date ? diff(it.date, it.endDate) : 0;
export const spansIn = (it, from, to) => { const n = lengthOf(it); return occurrences(it, addDays(from, -n), to).map(d => ({ start: d, end: addDays(d, n) })); };
export function nextAfter(it, today) { // next date for a repeating reminder once this one is done
  const from = addDays(it.date, 1) > today ? addDays(it.date, 1) : today;
  return occurrences(it, from, addDays(from, 366 * 5), 1)[0] || null;
}
export function repeatText(r) {
  if (!r) return '';
  const n = r.n || 1, u = r.f + (n > 1 ? 's' : '');
  if (r.f === 'week' && r.days?.length) {
    if (n === 1 && r.days.length === 5 && !r.days.includes(0) && !r.days.includes(6)) return 'every weekday';
    return `every ${n > 1 ? n + ' weeks on ' : ''}${r.days.map(d => DAYS[d].slice(0, r.days.length > 1 ? 3 : 9)).join(', ')}`;
  }
  return n > 1 ? `every ${n} ${u}` : `every ${r.f}`;
}

// ---------- typing shortcuts: "oil change friday 6pm" ----------
const WD = '(sunday|monday|tuesday|wednesday|thursday|friday|saturday)';
const MO = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
export function parseQuick(text, now = new Date()) {
  let s = ' ' + text.trim().replace(/\s+/g, ' ') + ' ', date = null, time = null, repeat = null;
  const today = iso(now), wd = w => DAYS.findIndex(d => d.toLowerCase().startsWith(w.toLowerCase().slice(0, 3)));
  const take = (re, fn) => { const m = s.match(re); if (!m || fn(m) === false) return; s = s.replace(m[0], ' '); };
  // short day names only count beside a word or time that makes them clearly a day
  s = s.replace(/\b(on|next|this|every|and|,) ?(mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\b/gi, (m, a, b) => `${a} ${DAYS[wd(b)]}`)
       .replace(/ (mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)(?= (?:at )?\d|\s*$)/gi, (m, b) => ' ' + DAYS[wd(b)]);
  take(/ (?:every ?day|daily)(?= )/i, () => { repeat = { f: 'day', n: 1 }; });
  if (!repeat) take(/ every weekdays?(?= )/i, () => { repeat = { f: 'week', n: 1, days: [1, 2, 3, 4, 5] }; });
  if (!repeat) take(new RegExp(` every (other )?(${WD}(?:(?:,| and|, and) ?${WD})*)(?= )`, 'i'), m => { repeat = { f: 'week', n: m[1] ? 2 : 1, days: [...m[2].matchAll(new RegExp(WD, 'gi'))].map(x => wd(x[0])) }; });
  if (!repeat) take(/ every (?:(\d+|other) )?(day|week|month|year)s?(?= )/i, m => { repeat = { f: m[2].toLowerCase(), n: m[1] ? (+m[1] || 2) : 1 }; });
  if (!repeat) take(/ (weekly|monthly|yearly)(?= )/i, m => { repeat = { f: m[1].toLowerCase().replace('ly', ''), n: 1 }; });
  take(/ in (\d+|an?|half an) ?(m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?)(?= )/i, m => {
    const half = /half/i.test(m[1]), n = half ? .5 : +m[1] || 1, u = m[2][0].toLowerCase(), d = new Date(now);
    if (u === 'd') { date = addDays(today, n); return; } if (u === 'w') { date = addDays(today, n * 7); return; }
    if (/^mo/i.test(m[2])) { d.setMonth(d.getMonth() + n); date = iso(d); return; }
    d.setMinutes(d.getMinutes() + n * (u === 'h' ? 60 : 1)); date = iso(d); time = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  });
  if (!date) take(/ (\d{4}-\d{2}-\d{2})(?= )/, m => { date = m[1]; });
  const setMD = (mo, d) => { const m = MONTHS.findIndex(x => x.toLowerCase().startsWith(mo.toLowerCase().slice(0, 3))); let y = now.getFullYear(); if (d < 1 || d > daysIn(y, m)) return false; let r = `${y}-${p2(m + 1)}-${p2(d)}`; if (r < today) r = `${y + 1}` + r.slice(4); date = r; };
  if (!date) take(new RegExp(` (?:on )?${MO}\\.? (\\d{1,2})(?:st|nd|rd|th)?(?=[ ,])`, 'i'), m => setMD(m[1], +m[2]));
  if (!date) take(new RegExp(` (?:on )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MO}(?=[ ,])`, 'i'), m => setMD(m[2], +m[1]));
  if (!date) take(/ on the (\d{1,2})(?:st|nd|rd|th)(?= )/i, m => { const x = new Date(now); for (let i = 0; i < 3; i++) { const y = x.getFullYear(), mo = x.getMonth(), r = `${y}-${p2(mo + 1)}-${p2(+m[1])}`; if (+m[1] <= daysIn(y, mo) && r >= today) { date = r; return; } x.setDate(1); x.setMonth(mo + 1); } return false; });
  let wdName = null, part = null;
  if (!date) take(/ (today|tonight|tomorrow|tmrw|tmr)(?: (morning|afternoon|evening|night))?(?= )/i, m => { const t = m[1].toLowerCase(); date = t[0] === 't' && /^(today|tonight)$/.test(t) ? today : addDays(today, 1); part = t === 'tonight' ? 'night' : m[2]; });
  if (!date) take(new RegExp(` (?:on )?(next |this )?${WD}(?: (morning|afternoon|evening|night))?(?= )`, 'i'), m => {
    const w = wd(m[2]); let n = (w - now.getDay() + 7) % 7;
    if (/next/i.test(m[1] || '')) date = addDays(weekStart(today), 7 + (w + 6) % 7); else { wdName = w; date = addDays(today, n); }
    part = m[3];
  });
  take(/ (?:at |@ ?)?(\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.)(?= )/i, m => { let h = +m[1]; if (h < 1 || h > 12) return false; h = h % 12 + (/^p/i.test(m[3]) ? 12 : 0); time = `${p2(h)}:${m[2] || '00'}`; });
  if (!time) take(/ (?:at |@ ?)?([01]?\d|2[0-3]):([0-5]\d)(?= )/, m => { time = `${p2(+m[1])}:${m[2]}`; });
  if (!time) take(/ (?:at |@ ?)(\d{1,2})(?= )/i, m => { let h = +m[1]; if (h > 23) return false; if (h >= 1 && h <= 7) h += 12; time = `${p2(h)}:00`; });
  if (!time) take(/ (?:at )?(noon|midnight)(?= )/i, m => { time = /noon/i.test(m[1]) ? '12:00' : '00:00'; });
  if (!time) take(/ in the (morning|afternoon|evening)(?= )/i, m => { part = m[1]; });
  if (!time && part) time = { morning: '09:00', afternoon: '14:00', evening: '18:00', night: '20:00' }[part.toLowerCase()];
  const nowT = `${p2(now.getHours())}:${p2(now.getMinutes())}`;
  if (wdName !== null && date === today && (!time || time <= nowT)) date = addDays(date, 7);
  if (repeat?.days && !date) { let d = today; for (let i = 0; i < 8; i++, d = addDays(d, 1)) if (repeat.days.includes(day(d).getDay()) && !(d === today && time && time <= nowT)) { date = d; break; } }
  if (!date && time) date = time > nowT ? today : addDays(today, 1);
  if (!date && repeat) date = today;
  if (repeat && ['month', 'year'].includes(repeat.f)) repeat.dom = day(date).getDate();
  const title = s.replace(/\s+/g, ' ').trim().replace(/^(?:remind me to|remind me)\s+/i, '').replace(/[\s,]+(?:on|at|by)?$/i, '').trim();
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', date, time, repeat };
}

// ---------- a typed time: "6:30pm", "630", "18:30", "6", "noon" ----------
export function parseTime(text, after) {
  const s = String(text || '').trim().toLowerCase().replace(/\s+/g, '').replace(/\./g, ''); if (!s) return null;
  if (s === 'noon') return '12:00'; if (s === 'midnight') return '00:00';
  const m = s.match(/^(\d{1,2})(?::?([0-5]\d))?(a|am|p|pm)?$/); if (!m) return undefined;
  let h = +m[1]; const mi = m[2] || '00', ap = m[3]?.[0]; if (h > 23 || (ap && (h < 1 || h > 12))) return undefined;
  if (ap) h = h % 12 + (ap === 'p' ? 12 : 0);
  else if (h >= 1 && h <= 12 && !/^0/.test(s)) { // no am or pm: an end time goes after the start, otherwise assume daytime
    if (after) { const am = `${p2(h % 12)}:${mi}`; h = am > after ? h % 12 : h % 12 + 12; } else if (h <= 6) h += 12;
  }
  return `${p2(h)}:${mi}`;
}

// ---------- when to notify ----------
export function alertTimes(it, now = new Date()) {
  if (!it.remind || it.done || !it.date) return [];
  const from = iso(now) , out = [];
  const dates = it.repeat ? occurrences(it, from, addDays(from, 400), 60) : [it.date];
  for (const d of dates) out.push(new Date(at(d, it.time) - (it.lead || 0) * 6e4));
  if (it.snooze) out.push(new Date(it.snooze));
  return out.filter(t => t > now).sort((a, b) => a - b);
}

// ---------- take-home pay: Ontario, 2027 CRA rates, no extras ----------
const band = (x, t) => { let tax = 0, lo = 0; for (const [hi, r] of t) { if (x > lo) tax += (Math.min(x, hi) - lo) * r; lo = hi; } return tax; };
export function incomeTax(gross, deduct = 0) {
  const cppBase = Math.max(0, Math.min(gross, 76700) - 3500), cpp = cppBase * .0575, cppExtra = cppBase * .01;
  const cpp2 = Math.max(0, Math.min(gross, 87400) - 76700) * .04, ei = Math.min(gross, 70800) * .0164;
  const ti = Math.max(0, gross - cppExtra - cpp2 - deduct), cr = cpp - cppExtra + ei;
  const fed = Math.max(0, band(ti, [[60044, .14], [120088, .205], [186157, .26], [265203, .29], [Infinity, .33]]) - .14 * (16879 + cr + Math.min(1540, gross)));
  let on = Math.max(0, band(ti, [[55023, .0505], [110048, .0915], [150000, .1116], [220000, .1216], [Infinity, .1316]]) - .0505 * (13261 + cr));
  on += Math.max(0, on - 5940) * .2 + Math.max(0, on - 7603) * .36;
  const hp = ti <= 20000 ? 0 : ti <= 36000 ? Math.min(300, (ti - 20000) * .06) : ti <= 48000 ? Math.min(450, 300 + (ti - 36000) * .06) : ti <= 72000 ? Math.min(600, 450 + (ti - 48000) * .25) : ti <= 200000 ? Math.min(750, 600 + (ti - 72000) * .25) : Math.min(900, 750 + (ti - 200000) * .25);
  return { tax: fed + on + hp, cpp: cpp + cpp2, ei };
}
export const netPay = g => { const t = incomeTax(g); return g - t.tax - t.cpp - t.ei; };
export const PAY = { weekly: 52, biweekly: 26, 'twice a month': 24, monthly: 12 };
export const monthlyNet = inc => inc.actual > 0 ? inc.actual * PAY[inc.freq] / 12 : netPay(inc.salary) / 12;

// ---------- the plan: whatever isn't spent goes to the home ----------
export const billMonthly = b => b.amount * ({ weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, yearly: 1 / 12 }[b.freq || 'monthly']);
export function plan(s) {
  const net = monthlyNet(s.income), fixed = s.bills.reduce((a, b) => a + billMonthly(b), 0);
  const safety = s.cats.filter(c => c.save).reduce((a, c) => a + c.limit, 0), flex = s.cats.filter(c => !c.save).reduce((a, c) => a + c.limit, 0);
  const invest = s.invest || 0, spare = net - fixed - flex - safety;
  return { net, fixed, flex, safety, invest, spare, home: spare - invest };
}

// ---------- accounts ----------
export const KINDS = { cash: 'Chequing or cash', invest: 'Investments', safe: 'Emergency fund', owe: 'Card balance you owe' };
export const held = (s, kind) => s.accounts.filter(a => a.kind === kind).reduce((t, a) => t + (a.balance || 0), 0);
export const worth = s => held(s, 'cash') + held(s, 'invest') + held(s, 'safe') - held(s, 'owe');
export const homeSaved = s => { const l = s.accounts.filter(a => a.home && a.kind !== 'owe'); return l.length ? l.reduce((t, a) => t + (a.balance || 0), 0) : s.goal.saved; };
// How much could go to investments without missing the home goal. everyday: typical real spending, if known.
export function investing(s, today, everyday) {
  const p = plan(s), need = homeMath(s, today).monthly, target = (s.safeMonths ?? 3) * (p.fixed + p.flex), safe = held(s, 'safe'), gap = Math.max(0, target - safe);
  const spare = p.spare + (gap ? 0 : p.safety), room = x => Math.max(0, x - need), buffer = p.fixed + p.flex;
  return { need, target, safe, gap, monthsToSafe: gap && p.safety ? Math.ceil(gap / p.safety) : 0, spare, plan: room(spare), real: everyday == null ? null : room(spare + p.flex - everyday), realSpare: everyday == null ? null : spare + p.flex - everyday,
    buffer, lump: Math.max(0, held(s, 'cash') - held(s, 'owe') - buffer), start: s.accounts.filter(a => a.kind === 'invest' && !a.home).reduce((t, a) => t + (a.balance || 0), 0) };
}
export const future = (start, monthly, rate, years) => { const i = rate / 1200, n = years * 12, f = Math.pow(1 + i, n); return start * f + (i ? monthly * (f - 1) / i : monthly * n); };

// ---------- buying a home on this salary ----------
const monthlyRate = r => Math.pow(1 + r / 200, 1 / 6) - 1; // Canadian fixed mortgages compound twice a year
export const loanFor = (pay, r, yrs) => { const i = monthlyRate(r); return pay * (1 - Math.pow(1 + i, -yrs * 12)) / i; };
export function maxMortgage(salary, debts, rate) {
  const m = salary / 12, housing = 450; // property tax + heat allowance
  return Math.max(0, loanFor(Math.min(m * .39, m * .44 - debts) - housing, Math.max(rate + 2, 5.25), 30));
}
export const minDown = p => p >= 15e5 ? p * .2 : Math.min(p, 5e5) * .05 + Math.max(0, p - 5e5) * .1;
const premium = ltv => ltv <= .8 ? 0 : (ltv <= .85 ? .028 : ltv <= .9 ? .031 : .04) + .002;
export const landTax = p => Math.max(0, band(p, [[55000, .005], [250000, .01], [400000, .015], [2e6, .02], [Infinity, .025]]) - 4000);
export function homeMath(s, today) {
  const g = s.goal, pl = plan(s), loan = s.bills.filter(b => b.debt).reduce((a, b) => a + billMonthly(b), 0);
  const max = maxMortgage(g.futureSalary || s.income.salary, loan, g.rate);
  let down = minDown(g.price); while (down < g.price && (g.price - down) * (1 + premium(1 - down / g.price)) > max) down += 250;
  down = Math.min(down, g.price);
  const closing = landTax(g.price) + 3500, need = down + closing;
  const [y, m] = g.by.split('-').map(Number), t = day(today), months = Math.max(1, (y - t.getFullYear()) * 12 + m - 1 - t.getMonth());
  const i = g.growth / 1200, saved = homeSaved(s), grow = n => saved * Math.pow(1 + i, n) + (i ? Math.max(0, pl.home) * (Math.pow(1 + i, n) - 1) / i : Math.max(0, pl.home) * n);
  const f = Math.pow(1 + i, months), monthly = Math.max(0, (need - saved * f) * (i ? i / (f - 1) : 1 / months));
  let hit = null; for (let n = 0; n <= 480; n++) if (grow(n) >= need) { hit = n; break; }
  const reach = grow(months); let price = 5e4;
  const cost = p => { let d = minDown(p); while (d < p && (p - d) * (1 + premium(1 - d / p)) > max) d += 500; return Math.min(d, p) + landTax(p) + 3500; };
  if (cost(price) > reach) price = 0; else while (price < 3e6 && cost(price + 5000) <= reach) price += 5000;
  return { max, down, closing, need, months, monthly, reach, grow, hit, affordable: price };
}

// ---------- spending this month ----------
const NOT_SPENT = new Set(['transfer', 'income', 'benefit']); // benefit: paid by you now, paid back later
// what the plan pays back: everything, unless a percent or an amount was entered
export const backOf = t => { const a = Math.max(0, t.amount); return Math.round(Math.min(a, t.backPct != null ? a * t.backPct / 100 : t.back ?? a) * 100) / 100; };
// a partly covered purchase counts as spending for your share only
export function spendingView(s, tx) {
  const cats = s.cats.filter(c => !c.save), fall = (cats.find(c => c.id === 'health') || cats[0])?.id;
  return tx.map(t => { if (t.cat !== 'benefit' || !(t.amount > 0)) return t; const mine = Math.round((t.amount - backOf(t)) * 100) / 100; return mine > 0 ? { ...t, cat: cats.some(c => c.id === t.shareCat) ? t.shareCat : fall, amount: mine, whole: t.amount } : t; });
}
export function benefits(tx) { const l = tx.filter(t => t.cat === 'benefit'), paid = l.reduce((a, t) => a + backOf(t), 0), back = l.reduce((a, t) => a + Math.max(0, -t.amount), 0); return { list: l, paid, back, waiting: Math.max(0, paid - back) }; }
export function monthStats(s, tx, today) {
  const ym = today.slice(0, 7), by = {}; let loose = 0, unsorted = 0;
  const bills = new Set(s.bills.map(b => b.id)), cats = new Map(s.cats.map(c => [c.id, c]));
  for (const t of spendingView(s, tx)) {
    if (!t.date.startsWith(ym) || NOT_SPENT.has(t.cat)) continue;
    if (bills.has(t.cat) || cats.has(t.cat)) by[t.cat] = (by[t.cat] || 0) + t.amount;
    else { unsorted++; if (t.amount > 0) loose += t.amount; }
  }
  const p = plan(s), spent = s.cats.filter(c => !c.save).reduce((a, c) => a + (by[c.id] || 0), 0) + loose;
  const over = s.bills.reduce((a, b) => a + (b.freq === 'yearly' ? 0 : Math.max(0, (by[b.id] || 0) - billMonthly(b))), 0); // e.g. gas went over
  const [y, m, d] = today.split('-').map(Number), left = daysIn(y, m - 1) - d + 1, toSun = 7 - (day(today).getDay() + 6) % 7;
  const remaining = p.flex - spent - over, span = Math.min(left, toSun);
  return { by, spent, loose, unsorted, over, remaining, left, span, week: remaining / left * span, daily: remaining / left, elapsed: d / daysIn(y, m - 1) };
}

// ---------- what you typically spend ----------
export function monthsBack(today, n) { // "last 3 months" on Dec 25 runs Sep 26 to Dec 25
  const d = day(today), y = d.getFullYear(), m = d.getMonth() - n, f = new Date(y, m, 1); return addDays(iso(new Date(f.getFullYear(), f.getMonth(), Math.min(d.getDate(), daysIn(f.getFullYear(), f.getMonth())))), 1);
}
const counted = s => { const known = new Set([...s.bills.map(b => b.id), ...s.cats.filter(c => !c.save).map(c => c.id)]), saves = new Set(s.cats.filter(c => c.save).map(c => c.id)); return t => NOT_SPENT.has(t.cat) || saves.has(t.cat) ? null : known.has(t.cat) ? t.cat : t.amount > 0 ? '?' : null; };
export function trend(s, tx, sel, today) {
  const key = counted(s), all = spendingView(s, tx).map(t => ({ t, k: key(t) })).filter(x => x.k), first = all.reduce((a, x) => x.t.date < a ? x.t.date : a, '9999');
  if (!all.length) return { empty: true };
  const num = typeof sel.n === 'number', to = sel.n === 'dates' ? sel.to : today, want = num ? monthsBack(today, sel.n) : sel.n === 'dates' ? sel.from : first;
  const start = first > want && diff(want, first) > 5 ? first : want, full = num && start === want, days = Math.max(1, diff(start, to) + 1), months = full ? sel.n : Math.max(1, days / 30.4375);
  const sum = (a, b) => { const by = {}; let total = 0, count = 0, once = 0; for (const { t, k } of all) if (t.date >= a && t.date <= b) { const c = by[k] ||= { total: 0, count: 0, once: 0, list: [] }; if (t.once) { c.once += t.amount; once += t.amount; continue; } c.total += t.amount; total += t.amount; if (t.amount > 0) { c.count++; count++; } c.list.push(t); } return { by, total, count, once }; };
  const now = sum(start, to), pTo = addDays(start, -1), pFrom = full ? monthsBack(pTo, sel.n) : null, prev = full && (first <= pFrom || diff(pFrom, first) <= 5) ? sum(pFrom, pTo) : null;
  const bills = new Set(s.bills.map(b => b.id)), fixed = Object.entries(now.by).reduce((a, [k, c]) => a + (bills.has(k) ? c.total : 0), 0);
  return { ...now, start, to, want, full, short: start !== want, days, months, prev, fixed: fixed / months, everyday: (now.total - fixed) / months, avg: now.total / months, first, all: all.map(x => ({ ...x.t, k: x.k })) };
}
export function stores(list) {
  const m = {}; for (const t of list) { const k = merchantKey(t.desc) || t.desc.toLowerCase(), x = m[k] ||= { key: k, name: storeName(t.desc), total: 0, count: 0, id: t.id, cat: t.cat }; x.total += t.amount; if (t.amount > 0) x.count++; if (storeName(t.desc).length < x.name.length) x.name = storeName(t.desc); }
  return Object.values(m).sort((a, b) => b.total - a.total);
}
export function byMonth(list, first, today, max = 12) {
  const out = [], d = day(first.slice(0, 7) + '-01'), end = today.slice(0, 7); for (; iso(d).slice(0, 7) <= end; d.setMonth(d.getMonth() + 1)) { const ym = iso(d).slice(0, 7); out.push({ ym, total: list.reduce((a, t) => a + (t.date.startsWith(ym) ? t.amount : 0), 0), once: list.reduce((a, t) => a + (t.once && t.date.startsWith(ym) ? t.amount : 0), 0), part: ym === end ? 'so far' : ym === first.slice(0, 7) && +first.slice(8) > 5 ? 'part' : '' }); }
  return out.slice(-max);
}

// ---------- sorting purchases ----------
export const ACCOUNTS = [{ id: 'rogers', name: 'Rogers Mastercard', card: true }, { id: 'tdcredit', name: 'TD credit card', card: true }, { id: 'tddebit', name: 'TD debit' }, { id: 'ws', name: 'Wealthsimple' }, { id: 'cash', name: 'Cash' }];
const plainKey = d => d.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\b(the|inc|ltd|store|on|ca|canada|www|com|sq|tst|pos|purchase|visa|debit|interac)\b/g, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ');
// online stores put a different order code on every purchase
const brand = d => /amazon|amzn/i.test(d) ? (/prime/i.test(d) ? 'Amazon Prime' : 'Amazon') : /^ebay\b/i.test(d) ? 'eBay' : null;
export const merchantKey = d => brand(d)?.toLowerCase() || plainKey(d);
export const storeName = d => brand(d) || d;
const SEED = [
  ['spotify', /spotify/], ['gas', /petro.?can|esso|shell|\bpioneer\b|ultramar|canadian tire gas|costco gas|\bmobil\b|circle k|\bhusky\b|service station|\bgas bar\b|automated fuel/],
  ['phone', /rogers wireless|fido|\bbell mob|telus|koodo|freedom mobile|virgin plus|public mobile|chatr|telecommunication/],
  ['insurance', /insurance|\bintact\b|belair|aviva|desjardins ins|\bcaa ins|co-?operators|economical/], ['loan', /\bosap\b|\bnslsc\b|student loan|loan (?:pmt|payment|repay)/],
  ['groceries', /no ?frills|zehrs|loblaws|food basics|freshco|sobeys|\bmetro\b|walmart|costco|farm boy|superstore|longos|t&t|grocer|supermarket/],
  ['eating', /tim horton|mcdonald|starbucks|subway|wendy|a&w|\bkfc\b|pizza|domino|popeyes|chipotle|osmow|shawarma|sushi|burger|harvey|uber ?eats|doordash|skip ?the ?dishes|restaurant|grill|cafe|coffee|eating places|fast food|\bbar\b|\bpub\b/],
  ['car', /canadian tire|partsource|napa|lordco|rockauto|car wash|midas|mr\.? lube|parking|service ?ontario|automotive|\b407 ?etr/],
  ['fun', /cineplex|netflix|steam|playstation|xbox|nintendo|ticketmaster|golf|bowling|disney ?plus|twitch|lcbo|beer store/],
  ['health', /shoppers|rexall|pharm|dentist|dental|goodlife|fit4less|\bgym\b|barber|hair|optom/],
  ['shopping', /amazon|amzn|best buy|winners|ikea|home depot|lowes|rona|sport ?chek|h&m|zara|uniqlo|old navy|nike|dollarama|bambu|princess auto|department store/],
  ['travel', /air canada|westjet|porter air|airbnb|expedia|hotel|via rail|booking\.com|flair/]
];
export function categorize(t, s) {
  const d = (t.desc + ' ' + (t.hint || '')).toLowerCase(), card = ACCOUNTS.find(a => a.id === t.account)?.card;
  const rule = s.rules?.[merchantKey(t.desc)] || s.rules?.[plainKey(t.desc)]; if (rule) return rule;
  // Paying a card bill or moving your own money is not spending, so it never counts twice.
  if (card && t.amount < 0 && /payment|pymt|paiement|thank you/.test(d)) return 'transfer';
  if (!card && (/rogers ?(?:bank|mastercard|mc)|td (?:visa|credit)|visa payment|mastercard|credit card|\btfr\b|\btransfer (?:to|from)|wealthsimple|\bbuy\b|\bsell\b|\btd bank\b/.test(d) || /^(BUY|SELL|TRFOUT|TRFIN|TRFINTF|CONT)$/i.test(t.code || ''))) return 'transfer';
  if (!card && t.amount < 0 && /payroll|direct deposit|\bpay\b|salary|\baft_in\b/.test(d + ' ' + (t.code || '').toLowerCase())) return 'income';
  if (!card && t.amount < 0 && /interest|dividend|cash ?back/.test(d)) return 'income';
  const ids = new Set([...s.bills, ...s.cats].map(c => c.id));
  for (const [id, re] of SEED) if (ids.has(id) && re.test(d)) return id;
  return null;
}

// ---------- bank files ----------
export function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false; text = text.replace(/^\uFEFF/, '');
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}
export const money = v => { if (v == null) return NaN; const s = String(v).trim(); if (!s) return NaN; const neg = /^\(.*\)$/.test(s) || /[-−]/.test(s) || /\bCR$/i.test(s); let x = s.replace(/[^\d.,]/g, ''); if (/,\d{2}$/.test(x) && !x.includes('.')) x = x.replace(/,(\d{2})$/, '.$1'); x = x.replace(/,/g, ''); return x ? (neg ? -1 : 1) * parseFloat(x) : NaN; };
export function anyDate(v) {
  const s = String(v || '').trim(); let m;
  if (m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)) return ok(+m[1], +m[2], +m[3]);
  if (m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/)) return +m[1] > 12 ? ok(+m[3], +m[2], +m[1]) : ok(+m[3], +m[1], +m[2]);
  if (m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/)) return ok(+m[3], MONTHS.findIndex(x => x.toLowerCase().startsWith(m[1].toLowerCase())) + 1, +m[2]);
  return null;
  function ok(y, mo, d) { return mo >= 1 && mo <= 12 && d >= 1 && d <= daysIn(y, mo - 1) ? `${y}-${p2(mo)}-${p2(d)}` : null; }
}
export function detect(rows) {
  if (!rows.length) return null;
  const h = rows[0].map(x => x.toLowerCase()), find = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
  if (anyDate(rows[0][0]) && rows[0].length >= 4 && rows[0].length <= 6) return { account: 'tdcredit', head: false, date: 0, desc: 1, debit: 2, credit: 3, amount: -1, name: 'TD' };
  const c = { head: true, date: find(/^(transaction )?date$/, /transaction.*date/, /^date/, /date/), desc: find(/merchant name/, /^description/, /payee|merchant$/, /description|details|name/), debit: find(/debit|withdraw|money out/), credit: find(/^credit|deposit|money in/), amount: find(/^amount/, /amount/), ref: find(/reference/), hint: find(/merchant category/, /^category/), code: find(/^transaction$/, /^type$/), status: find(/status/) };
  if (c.date < 0 || c.desc < 0 || (c.amount < 0 && c.debit < 0)) return null;
  const rogers = h.some(x => /merchant category|activity type|rewards/.test(x));
  c.account = rogers ? 'rogers' : c.code >= 0 && h.includes('balance') ? 'ws' : 'rogers'; c.name = rogers ? 'Rogers Bank' : c.account === 'ws' ? 'Wealthsimple' : 'a file with headings';
  return c;
}
export function readRows(rows, map, account, flip = false) {
  const card = ACCOUNTS.find(a => a.id === account)?.card, seen = {}, out = []; let bad = 0;
  for (const r of map.head ? rows.slice(1) : rows) {
    const date = anyDate(r[map.date]); let amt = NaN;
    if (map.amount >= 0) { amt = money(r[map.amount]); if (!card) amt = -amt; }
    else { const d = money(r[map.debit]), c = money(r[map.credit]); amt = !isNaN(d) && d !== 0 ? Math.abs(d) : !isNaN(c) ? -Math.abs(c) : NaN; }
    if (/declined|pending/i.test(r[map.status] || '')) continue;
    if (!date || isNaN(amt)) { bad++; continue; }
    if (flip) amt = -amt; if (!amt) continue;
    amt = Math.round(amt * 100) / 100;
    const desc = (r[map.desc] || 'No description').replace(/\s+/g, ' '), ref = map.ref >= 0 && r[map.ref] ? r[map.ref].replace(/\W/g, '') : '';
    const base = ref ? `${account}|${ref}|${amt}` : `${account}|${date}|${amt}|${desc.toLowerCase()}`; seen[base] = (seen[base] || 0) + 1;
    out.push({ date, desc, amount: amt, account, src: 'file', key: `${base}|${seen[base]}`, hint: map.hint >= 0 ? r[map.hint] : '', code: map.code >= 0 ? r[map.code] : '' });
  }
  return { tx: out, bad };
}
// Skips rows already imported, and joins rows to the same purchase logged by Apple Pay or by hand.
export function matchImport(existing, incoming) {
  const keys = new Set(existing.map(t => t.key).filter(Boolean)), open = existing.filter(t => !t.key && t.src !== 'file'), used = new Set();
  const add = [], join = [], rest = []; let skipped = 0;
  for (const t of incoming) {
    if (keys.has(t.key)) { skipped++; continue; }
    const m = open.filter(o => !used.has(o.id) && o.account === t.account && Math.abs(o.amount - t.amount) < .005 && Math.abs(diff(o.date, t.date)) <= 4).sort((a, b) => (merchantKey(b.desc) === merchantKey(t.desc)) - (merchantKey(a.desc) === merchantKey(t.desc)) || Math.abs(diff(a.date, t.date)) - Math.abs(diff(b.date, t.date)))[0];
    if (m) { used.add(m.id); join.push({ id: m.id, from: t }); } else rest.push(t);
  }
  for (const t of rest) { // tips and gas holds: the final amount differs from the tap
    const m = open.find(o => !used.has(o.id) && o.src === 'tap' && o.account === t.account && t.amount > 0 && merchantKey(o.desc) && merchantKey(o.desc) === merchantKey(t.desc) && diff(o.date, t.date) >= 0 && diff(o.date, t.date) <= 4 && (o.cat === 'gas' || (t.amount >= o.amount && t.amount <= o.amount * 1.3)));
    if (m) { used.add(m.id); join.push({ id: m.id, from: t }); } else add.push(t);
  }
  return { add, join, skipped };
}

// ---------- starting point ----------
export const defaults = () => ({
  income: { salary: 60000, freq: 'twice a month', actual: 0 },
  bills: [
    { id: 'spotify', name: 'Spotify', amount: 15.81, day: 1, freq: 'monthly', guess: true }, { id: 'insurance', name: 'Car insurance', amount: 250, day: 1, freq: 'monthly', guess: true },
    { id: 'gas', name: 'Gas', amount: 250, day: null, freq: 'monthly', guess: true }, { id: 'phone', name: 'Phone bill', amount: 65, day: 15, freq: 'monthly', guess: true },
    { id: 'loan', name: 'Loan repayment', amount: 300, day: 1, freq: 'monthly', guess: true, debt: true }],
  cats: [
    { id: 'groceries', name: 'Groceries', limit: 350 }, { id: 'eating', name: 'Eating out', limit: 200 }, { id: 'shopping', name: 'Shopping', limit: 150 },
    { id: 'fun', name: 'Fun', limit: 150 }, { id: 'car', name: 'Car upkeep', limit: 100 }, { id: 'health', name: 'Health and gym', limit: 70 },
    { id: 'travel', name: 'Gifts and travel', limit: 120 }, { id: 'safety', name: 'Emergency fund', limit: 200, save: true }],
  goal: { price: 500000, by: '2035-01', byGuess: true, saved: 0, growth: 3, rate: 4.6, futureSalary: 0 },
  accounts: [
    { id: 'a-ws', name: 'Wealthsimple chequing', kind: 'cash', balance: null }, { id: 'a-td', name: 'TD chequing', kind: 'cash', balance: null }, { id: 'a-inv', name: 'Wealthsimple investments', kind: 'invest', balance: null },
    { id: 'a-safe', name: 'EQ Bank emergency fund', kind: 'safe', balance: null }, { id: 'a-rog', name: 'Rogers Mastercard', kind: 'owe', balance: null }, { id: 'a-tdc', name: 'TD credit card', kind: 'owe', balance: null }],
  types: [{ id: 'general', name: 'General', color: 'blue' }, { id: 'work', name: 'Work', color: 'grey' }, { id: 'people', name: 'Family and friends', color: 'pink' }, { id: 'trip', name: 'Trips', color: 'teal' }, { id: 'health', name: 'Health', color: 'green' }],
  invest: 0, investGrowth: 5, safeMonths: 3, worth: [],
  v: 2, rules: {}, tz: Intl.DateTimeFormat().resolvedOptions().timeZone
});
