import assert from 'node:assert/strict'; import * as c from '../js/core.js';
const now = new Date(2026, 11, 24, 23, 30), q = (t, n = now) => c.parseQuick(t, n); // a Thursday
const eq = (t, title, date, time = null, rep) => { const r = q(t); assert.deepEqual([r.title, r.date, r.time], [title, date, time], t + ' ' + JSON.stringify(r)); if (rep) assert.deepEqual(r.repeat, rep, t); };
eq('oil change friday 6pm', 'Oil change', '2026-12-25', '18:00'); eq('oil change Fri 6pm', 'Oil change', '2026-12-25', '18:00');
eq('call mom tomorrow', 'Call mom', '2026-12-25'); eq('remind me to pay visa on jan 5 at 9', 'Pay visa', '2027-01-05', '09:00');
eq('gym every monday and thursday 7am', 'Gym', '2026-12-28', '07:00', { f: 'week', n: 1, days: [1, 4] });
eq('take out garbage every wed', 'Take out garbage', '2026-12-30', null, { f: 'week', n: 1, days: [3] });
eq('rent every month on the 1st', 'Rent', '2027-01-01', null, { f: 'month', n: 1, dom: 1 });
eq('stretch in 45 min', 'Stretch', '2026-12-25', '00:15'); eq('dentist next tuesday at 2:30pm', 'Dentist', '2026-12-29', '14:30');
eq('buy milk', 'Buy milk', null); eq('meet sam at 5', 'Meet sam', '2026-12-25', '17:00'); eq('submit timesheet thursday', 'Submit timesheet', '2026-12-31');
eq('sun cream', 'Sun cream', null); eq('may need new tires', 'May need new tires', null); eq('buy 2 filters', 'Buy 2 filters', null); eq('vitamins daily 8am', 'Vitamins', '2026-12-25', '08:00', { f: 'day', n: 1 });
eq('laundry tomorrow morning', 'Laundry', '2026-12-25', '09:00'); eq('trip 14 march', 'Trip', '2027-03-14'); eq('fix 6:45 train app', 'Fix train app', '2026-12-25', '06:45');
// repeats
assert.deepEqual(c.occurrences({ date: '2027-01-31', repeat: { f: 'month', n: 1, dom: 31 } }, '2027-01-01', '2027-04-30'), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
assert.deepEqual(c.occurrences({ date: '2026-12-24', repeat: { f: 'week', n: 2, days: [1, 4] } }, '2026-12-24', '2027-01-12'), ['2026-12-24', '2027-01-04', '2027-01-07']);
assert.deepEqual(c.occurrences({ date: '2024-02-29', repeat: { f: 'year', n: 1 , dom: 29} }, '2025-01-01', '2028-12-31'), ['2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']);
assert.equal(c.occurrences({ date: '2026-01-01', repeat: { f: 'day', n: 3 } }, '2026-12-20', '2026-12-31')[0], '2026-12-21');
assert.equal(c.nextAfter({ date: '2026-12-21', repeat: { f: 'week', n: 1, days: [1] } }, '2026-12-23'), '2026-12-28'); assert.equal(c.nextAfter({ date: '2026-12-20', repeat: { f: 'day', n: 1 } }, '2026-12-23'), '2026-12-23');
// DST: a daily 9am stays at 9am local
{ const t = c.alertTimes({ date: '2027-03-12', time: '09:00', remind: true, repeat: { f: 'day', n: 1 } }, new Date(2027, 2, 12, 8)); assert.ok(t.slice(0, 5).every(x => x.getHours() === 9)); assert.equal(t.length, 60); }
assert.equal(c.alertTimes({ date: '2026-12-25', time: '10:00', lead: 30, remind: true }, now)[0].getHours(), 9); assert.equal(c.alertTimes({ date: '2026-12-25', remind: false }, now).length, 0);
// tax vs two published 2027 Ontario calculators
console.log('net 60k', c.netPay(60000), '75k', c.netPay(75000), 'vs 57227; 100k', c.netPay(100000), 'vs 74436');
assert.ok(Math.abs(c.netPay(75000) - 57227) < 5); assert.ok(Math.abs(c.netPay(100000) - 74436) < 5);
console.log('8k FHSA refund', c.incomeTax(60000).tax - c.incomeTax(60000, 8000).tax);
// mortgage: published example 4.59% / 6.59% test
console.log('max mortgage', c.maxMortgage(60000, 300, 4.6), 'land tax 500k', c.landTax(500000));
assert.equal(c.landTax(500000), 2475);
const s = c.defaults(), h = c.homeMath(s, '2026-12-24'); console.log(c.plan(s), h);
{ let b = 0, i = .03 / 12; for (let n = 0; n < h.months; n++) b = b * (1 + i) + c.plan(s).home; assert.ok(Math.abs(b - h.reach) < 1); b = 0; for (let n = 0; n < h.months; n++) b = b * (1 + i) + h.monthly; assert.ok(Math.abs(b - h.need) < 1); }
// bank files
const td = '12/01/2026,"TIM HORTONS #123",4.50,,500.00\n12/01/2026,"TIM HORTONS #123",4.50,,504.50\n12/03/2026,"PAYMENT - THANK YOU",,300.00,204.50\n12/05/2026,"SPORT CHEK, CAMBRIDGE",89.99,,294.49\n';
let r = c.parseCSV(td), m = c.detect(r), x = c.readRows(r, m, 'tdcredit'); assert.equal(m.name, 'TD'); assert.equal(x.tx.length, 4); assert.equal(x.tx[2].amount, -300); assert.equal(new Set(x.tx.map(t => t.key)).size, 4); assert.equal(c.categorize(x.tx[2], s), 'transfer'); assert.equal(c.categorize(x.tx[0], s), 'eating');
let a = c.matchImport([], x.tx); assert.equal(a.add.length, 4); a = c.matchImport(x.tx.map((t, i) => ({ ...t, id: i })), x.tx); assert.equal(a.skipped, 4); assert.equal(a.add.length, 0);
const ro = 'Date,Posted Date,Reference Number,Activity Type,Activity Status,Card Number,Merchant Category Description,Merchant Name,Merchant City,Amount,Rewards\n2026-12-02,2026-12-04,"""555""",TRANS,APPROVED,****1,Service Stations,PETRO-CANADA 4412,Cambridge,$52.10,\n2026-12-06,2026-12-08,"""556""",TRANS,APPROVED,****1,Eating Places,LOCAL SPOT,Guelph,$46.00,\n2026-12-08,2026-12-08,"""557""",PAYMENT,APPROVED,****1,,"PAYMENT, THANK YOU",,-$400.00,';
r = c.parseCSV(ro); m = c.detect(r); x = c.readRows(r, m, m.account); assert.equal(m.account, 'rogers'); assert.deepEqual(x.tx.map(t => c.categorize(t, s)), ['gas', 'eating', 'transfer']);
const ex = [{ id: 'a', src: 'tap', account: 'rogers', date: '2026-12-02', desc: 'Petro-Canada', amount: 1, cat: 'gas' }, { id: 'b', src: 'tap', account: 'rogers', date: '2026-12-06', desc: 'Local Spot', amount: 40, cat: 'eating' }, { id: 'c', src: 'manual', account: 'cash', date: '2026-12-02', desc: 'x', amount: 52.1 }];
a = c.matchImport(ex, x.tx); assert.deepEqual(a.join.map(j => j.id), ['a', 'b']); assert.equal(a.add.length, 1);
const ws = '"date","transaction","description","amount","balance"\n"2026-12-04","AFT_IN","Direct deposit from ACME","2050.11","2100"\n"2026-12-05","SPEND","Costco Wholesale","-80.00","2020"\n"2026-12-06","AFT_OUT","Pre-authorized Debit to ROGERS BANK","-400.00","1620"\n"2026-12-07","INT","Interest earned","1.20","1621"';
r = c.parseCSV(ws); m = c.detect(r); assert.equal(m.account, 'ws'); x = c.readRows(r, m, 'ws'); assert.deepEqual(x.tx.map(t => [t.amount, c.categorize(t, s)]), [[-2050.11, 'income'], [80, 'groceries'], [400, 'transfer'], [-1.2, 'income']]);
assert.equal(c.money('CA$1,234.56'), 1234.56); assert.equal(c.money('12,34 $'), 12.34);
// month stats: a card payment never counts, unsorted spending does, refunds reduce
const st = c.monthStats(s, [{ date: '2026-12-02', cat: 'groceries', amount: 100 }, { date: '2026-12-03', cat: 'groceries', amount: -20 }, { date: '2026-12-03', cat: null, amount: 10 }, { date: '2026-12-03', cat: 'transfer', amount: 900 }, { date: '2026-12-03', cat: 'gas', amount: 270 }, { date: '2026-11-03', cat: 'fun', amount: 270 }], '2026-12-24');
assert.equal(st.spent, 90); assert.equal(st.over, 20); assert.equal(st.remaining, 1140 - 110); assert.equal(st.left, 8); assert.equal(st.span, 4);
// typical spending: rolling windows, honest averages, no transfers
{ const s2 = c.defaults(), T = (date, amount, cat, desc = 'x') => ({ id: date + amount + cat, date, amount, cat, desc }), today = '2026-12-25';
  assert.equal(c.monthsBack('2026-12-25', 3), '2026-09-26'); assert.equal(c.monthsBack('2027-05-31', 3), '2027-03-01');
  const tx = [T('2026-06-26', 60, 'groceries'), T('2026-08-01', 120, 'groceries'), T('2026-09-26', 300, 'groceries'), T('2026-10-10', -30, 'groceries'), T('2026-11-10', 90, 'gas'), T('2026-11-10', 999, 'transfer'), T('2026-11-15', -2000, 'income'), T('2026-12-25', 45, null, 'Odd Shop 1'), T('2026-12-01', 15, null, 'ODD SHOP 22')];
  let r = c.trend(s2, tx, { n: 3 }, today); assert.equal(r.total, 420); assert.equal(r.avg, 140); assert.equal(r.fixed, 30); assert.equal(r.everyday, 110); assert.equal(r.by.groceries.total, 270); assert.equal(r.by['?'].total, 60); assert.equal(r.prev.total, 180); assert.equal(r.short, false);
  r = c.trend(s2, tx, { n: 6 }, today); assert.equal(r.avg, 100); assert.equal(r.prev, null);
  r = c.trend(s2, tx, { n: 12 }, today); assert.ok(r.short && Math.abs(r.avg - 600 / (183 / 30.4375)) < 1e-9, 'a year with 6 months of data divides by 6 months');
  r = c.trend(s2, tx, { n: 'dates', from: '2026-09-01', to: '2026-09-30' }, today); assert.equal(r.total, 300); assert.equal(r.months, 1); assert.ok(c.trend(s2, [], { n: 3 }, today).empty);
  const st2 = c.stores(tx.filter(t => !t.cat)); assert.equal(st2.length, 1); assert.equal(st2[0].count, 2);
  const m = c.byMonth(tx.filter(t => t.cat === 'groceries'), '2026-06-26', today); assert.deepEqual(m.map(x => x.total), [60, 0, 120, 300, -30, 0, 0]); assert.equal(m[0].part, 'part'); assert.equal(m[6].part, 'so far'); }
// accounts and investing
{ const s3 = c.defaults(), set = (id, b, home) => Object.assign(s3.accounts.find(a => a.id === id), { balance: b, home }); set('a-ws', 5000); set('a-inv', 10000); set('a-safe', 1000); set('a-rog', 700);
  assert.equal(c.worth(s3), 15300); const p = c.plan(s3), v = c.investing(s3, '2026-12-25', 1340); assert.ok(Math.abs(v.plan - Math.max(0, p.spare - v.need)) < 1e-9); assert.ok(Math.abs(v.realSpare - (p.spare - 200)) < 1e-9); assert.ok(Math.abs(v.lump - (5000 - 700 - p.fixed - p.flex)) < 1e-9);
  set('a-safe', 99999); assert.ok(Math.abs(c.investing(s3, '2026-12-25').spare - (p.spare + p.safety)) < 1e-9, 'a full emergency fund frees its monthly amount');
  const before = c.homeMath(s3, '2026-12-25').monthly; set('a-inv', 10000, true); assert.equal(c.homeSaved(s3), 10000); assert.ok(c.homeMath(s3, '2026-12-25').monthly < before); assert.equal(c.investing(s3, '2026-12-25').start, 0, 'home money is not projected twice');
  s3.invest = 100; assert.ok(Math.abs(c.plan(s3).home - (p.spare - 100)) < 1e-9);
  let b = 1000; for (let i = 0; i < 120; i++) b = b * (1 + .05 / 12) + 200; assert.ok(Math.abs(c.future(1000, 200, 5, 10) - b) < .01); }
// benefits are never spending; order codes don't split a store
{ const s4 = c.defaults(), tx = [{ id: 1, date: '2026-12-02', desc: 'Clinic', amount: 200, cat: 'benefit' }, { id: 2, date: '2026-12-09', desc: 'Insurer', amount: -160, cat: 'benefit' }, { id: 3, date: '2026-12-03', desc: 'AMZN Mktp CA*8E4CQ6883', amount: 10, cat: 'shopping' }, { id: 4, date: '2026-12-04', desc: 'Amazon.ca*B364M11S3', amount: 20, cat: 'shopping' }, { id: 5, date: '2026-12-05', desc: 'Amazon.ca Prime Member', amount: 5, cat: 'shopping' }];
  assert.equal(c.monthStats(s4, tx, '2026-12-25').spent, 35); assert.equal(c.monthStats(s4, tx, '2026-12-25').unsorted, 0); assert.equal(c.trend(s4, tx, { n: 1 }, '2026-12-25').total, 35); assert.equal(c.benefits(tx).waiting, 40);
  assert.deepEqual(c.stores(tx.slice(2)).map(x => [x.name, x.total]), [['Amazon', 30], ['Amazon Prime', 5]]);
  s4.rules['amzn mktp'] = 'fun'; assert.equal(c.categorize({ desc: 'AMZN Mktp CA*ZZ1', amount: 5, account: 'rogers' }, s4), 'fun', 'choices saved earlier still apply'); }
// partial coverage and one-time purchases
{ const s5 = c.defaults(), B = x => ({ id: Math.random(), date: '2026-12-10', desc: 'Clinic', cat: 'benefit', amount: 200, ...x }), tx = [B({ backPct: 80, shareCat: 'fun' }), B({ back: 150 }), B({}), B({ amount: -100 }), { id: 9, date: '2026-12-11', desc: 'Printer Shop', cat: 'shopping', amount: 578, once: true }, { id: 10, date: '2026-12-12', desc: 'Winners', cat: 'shopping', amount: 90 }];
  const st = c.monthStats(s5, tx, '2026-12-25'), r = c.trend(s5, tx, { n: 1 }, '2026-12-25'); assert.equal(st.by.fun, 40); assert.equal(st.by.health, 50); assert.equal(st.spent, 40 + 50 + 578 + 90, 'one-time money is still gone this month');
  assert.equal(r.total, 180); assert.equal(r.once, 578); assert.equal(r.by.shopping.total, 90); assert.equal(r.by.shopping.once, 578); assert.equal(c.benefits(tx).waiting, 160 + 150 + 200 - 100); assert.equal(c.backOf(B({ back: 999 })), 200);
  const m = c.byMonth(r.all, r.first, '2026-12-25'); assert.equal(m[0].total, 758); assert.equal(m[0].once, 578); assert.equal(c.monthStats(s5, [B({ backPct: 50, shareCat: 'gone' })], '2026-12-25').by.health, 100, 'a deleted category falls back'); }
// typed times and multi-day events
for (const [a, b, after] of [['6:30pm', '18:30'], ['630', '18:30'], ['6', '18:00'], ['9', '09:00'], ['9 a.m.', '09:00'], ['18:30', '18:30'], ['12', '12:00'], ['12am', '00:00'], ['noon', '12:00'], ['06:15', '06:15'], ['1', '13:00', '11:00'], ['11', '11:00', '09:00'], ['8', '20:00', '18:00'], ['5', '05:00', '04:00'], ['', null], ['25', undefined], ['13pm', undefined], ['soon', undefined], ['6:75', undefined]]) assert.equal(c.parseTime(a, after), b, a);
for (let h = 0; h < 24; h++) for (const m of ['00', '15', '59']) { const v = `${c.p2(h)}:${m}`; assert.equal(c.parseTime(c.clock(v)), v); }
assert.deepEqual(c.spansIn({ date: '2026-12-26', endDate: '2026-12-29' }, '2026-12-28', '2027-01-03'), [{ start: '2026-12-26', end: '2026-12-29' }]);
assert.deepEqual(c.spansIn({ date: '2026-12-04', endDate: '2026-12-06', repeat: { f: 'week', n: 2, days: [5] } }, '2026-12-20', '2027-01-02').map(x => x.start), ['2026-12-18', '2027-01-01']);
console.log('all core checks passed');
