import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../calc.js';
const T = '2026-06-15';
const e = o => ({ id: 'e' + Math.random(), vehicleId: 'v', categoryId: 'insurance', date: '2026-01-01', cents: 60000, note: '', interval: 'once', spread: false, until: null, qty: null, odo: null, full: false, unitPrice: null, ...o });
const tot = (x, a, b, t = T) => c.totals([x], a, b, t).total;

test('Jahreszahlung verteilt', () => {
  const x = e({ interval: 'yearly', spread: true, date: '2025-03-10' });
  assert.equal(tot(x, '2025-03-01', '2025-03-31'), 5000);
  assert.equal(tot(x, '2025-02-01', '2025-02-28'), 0);
  assert.equal(tot(x, '2025-01-01', '2025-12-31'), 50000);
  assert.equal(tot(x, '2026-01-01', '2026-12-31'), 30000); // nur bis Juni
  assert.equal(tot(x, '2026-06-01', '2026-06-15'), 2500);
  assert.equal(tot(x, '2026-07-01', '2026-07-31'), 0);
});
test('Jahreszahlung voll im Zahlungsmonat', () => {
  const x = e({ interval: 'yearly', date: '2025-03-10' });
  assert.equal(tot(x, '2026-03-01', '2026-03-31'), 60000);
  assert.equal(tot(x, '2026-04-01', '2026-04-30'), 0);
});
test('Verteilung ist centgenau', () => {
  const x = e({ interval: 'yearly', spread: true, date: '2025-01-31', cents: 10001, until: '2025-12-31' });
  assert.equal(tot(x, '2025-01-01', '2026-06-30'), 10001);
});
test('Verteilung beginnt im Monat vor Tag der Zahlung', () => {
  const x = e({ interval: 'yearly', spread: true, date: '2025-03-20' });
  assert.equal(tot(x, '2025-03-01', '2025-03-10'), Math.round(5000 * 10 / 31));
});
test('Monatsletzter und Ende', () => {
  const x = e({ interval: 'monthly', date: '2026-01-31', until: '2026-04-30' });
  assert.deepEqual(c.postings(x, '2026-01-01', '2026-12-31', T).map(p => p.date), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
});
test('Reihe summiert zur Gesamtsumme, auch in Jahren', () => {
  const list = [e({ interval: 'yearly', spread: true, date: '2022-05-05', cents: 77777 }), e({ date: '2024-02-29' })];
  for (const [a, b] of [['2022-01-10', '2026-12-31'], ['2024-01-10', '2024-11-20']])
    assert.equal(c.series(list, a, b, T).reduce((s, x) => s + x.cents, 0), c.totals(list, a, b, T).total);
});
const f = (date, odo, qty, cents, full = true) => e({ categoryId: 'fuel', date, odo, qty, cents, full });
test('Spritkosten je 100 km, Teiltankung zählt mit', () => {
  const list = [f('2026-01-01', 1000, 50, 9000), f('2026-01-10', 1300, 10, 2000, false), f('2026-02-01', 2000, 60, 10000)];
  const s = c.energyStats({}, list, 'fuel', '2026-01-01', '2026-12-31');
  assert.equal(s.km, 1000); assert.equal(s.per100, 1200); assert.ok(Math.abs(s.qtyPer100 - 7) < 1e-9);
  assert.equal(c.energyStats({}, list.slice(0, 2), 'fuel', '2026-01-01', '2026-12-31').per100, null);
  assert.equal(c.energyStats({}, list, 'fuel', '2026-01-01', '2026-01-31').per100, null);
});
test('Fehlende km-Stände werden nach Datum zwischen bekannten geschätzt', () => {
  const v = { startKm: 1000, startDate: '2026-01-01' };
  const list = [f('2026-01-01', null, 50, 9000), f('2026-01-11', null, 30, 6000), f('2026-01-21', 3000, 60, 12000), f('2026-02-10', null, 40, 8000)];
  const st = (...a) => c.energyStats(v, list, 'fuel', ...a);
  assert.deepEqual([st('2026-01-01', '2026-01-15').km, st('2026-01-01', '2026-01-15').per100, st('2026-01-01', '2026-01-15').estimated], [1000, 600, true]);
  assert.equal(st('2026-01-01', '2026-12-31').km, 2000);
  assert.equal(st('2026-02-01', '2026-02-28').per100, null); // nach dem letzten bekannten Stand
  list.push(e({ date: '2026-03-02', categoryId: 'service', odo: 5000 })); // auch andere Buchungen liefern Stände
  assert.equal(st('2026-02-01', '2026-02-28').km, 1000);
});
test('Zwei Tankungen am selben Tag ohne km-Stand verlieren keine Menge', () => {
  const list = [f('2026-01-01', 1000, 50, 1), f('2026-01-11', null, 20, 2000), f('2026-01-11', null, 10, 1000), f('2026-01-21', 2000, 40, 4000)];
  const s = c.energyStats({}, list, 'fuel', '2026-01-01', '2026-12-31');
  assert.equal(s.km, 1000); assert.equal(s.qty, 70); assert.equal(s.cents, 7000);
});
test('Gesamtmenge zählt alle Tankungen im Zeitraum', () => {
  const list = [f('2026-01-01', 1000, 50, 1), f('2026-01-10', null, 10.5, 1, false), f('2026-02-01', 2000, 60, 1), e({ date: '2026-01-05' })];
  assert.deepEqual(c.energyAmount(list, 'fuel', '2026-01-01', '2026-01-31'), { qty: 60.5, count: 2 });
  assert.deepEqual(c.energyAmount(list, 'power', '2026-01-01', '2026-12-31'), { qty: 0, count: 0 });
});
test('Kilometer und Kosten je km nur im bekannten Bereich', () => {
  const v = { startKm: 1000, startDate: '2026-01-01' };
  const list = [f('2026-01-01', 1000, 50, 7777), f('2026-01-11', 2000, 50, 10000), e({ date: '2026-01-05', cents: 5000 }), e({ date: '2026-05-01', cents: 99999 })];
  const d = c.distance(v, list, '2026-01-01', '2026-12-31', T);
  assert.equal(d.km, 1000); assert.equal(d.centsPerKm, 15);
  assert.equal(c.distance(v, list.slice(1), '2026-01-01', '2026-12-31', T).centsPerKm, null);
  assert.equal(c.distance(v, list, '2026-01-02', '2026-01-06', T).km, 500);
  assert.equal(c.distance(v, list, '2026-02-01', '2026-02-28', T).km, 0);
});
test('Kilometerstand-Konflikt', () => {
  const v = { startKm: 1000, startDate: '2026-01-01' }, list = [f('2026-03-01', 3000, 5, 5)];
  assert.ok(c.odoConflict(v, list, f('2026-02-01', 3500, 1, 1)));
  assert.ok(c.odoConflict(v, list, f('2026-04-01', 2000, 1, 1)));
  assert.equal(c.odoConflict(v, list, f('2026-02-01', 2000, 1, 1)), null);
});
test('Zahleneingabe', () => {
  const p = c.parseNumber;
  assert.equal(p('1.234,56'), 1234.56); assert.equal(p('12.5'), 12.5); assert.equal(p('1.234'), 1234);
  assert.equal(p('123.456', 0), 123456); assert.equal(p('45,'), 45); assert.equal(p('abc'), null);
  assert.equal(p('1,2,3'), null); assert.equal(p('-5'), null); assert.equal(p(''), null);
});
test('Literpreis mit drei Nachkommastellen, alte Sicherung ohne Literpreis', () => {
  assert.equal(c.parseNumber('1,759', 3), 1.759); assert.equal(c.parseNumber('1.759', 3), 1.759);
  const s = c.emptyState(), old = e({ id: 'x' }); delete old.unitPrice;
  s.vehicles.push({ id: 'v', name: 'A' }); s.entries.push(old);
  assert.equal(c.normalizeState(s).entries[0].unitPrice, null);
  old.unitPrice = 1.759; assert.equal(c.normalizeState(s).entries[0].unitPrice, 1.759);
});
test('Datum prüfen', () => { assert.ok(c.isDate('2024-02-29')); assert.ok(!c.isDate('2025-02-29')); });
test('Sicherung: Rundreise und Ablehnung', () => {
  const s = c.emptyState();
  s.vehicles.push({ id: 'v', name: 'A', plate: '', drive: 'fuel', startKm: 1, startDate: '2026-01-01' });
  s.entries.push(e({ id: 'x' }));
  assert.deepEqual(c.normalizeState(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => c.normalizeState({}));
  assert.throws(() => c.normalizeState({ ...s, entries: [e({ vehicleId: 'weg' })] }));
});
test('CSV', () => {
  const s = c.emptyState();
  s.vehicles.push({ id: 'v', name: 'A;B', plate: '' });
  s.entries.push(e({ interval: 'monthly', date: '2026-05-20', note: '=1+1' }));
  const l = c.toCsv(s, T).split('\r\n');
  assert.equal(l.length, 3); // Kopf, eine Zahlung bis heute, Leerzeile
  assert.ok(l[1].includes('"A;B"') && l[1].includes('600,00') && l[1].endsWith("'=1+1"));
});
