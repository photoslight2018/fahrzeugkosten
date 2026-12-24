import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../calc.js';
const T = '2026-06-15';
const e = o => ({ id: 'e' + Math.random(), vehicleId: 'v', categoryId: 'insurance', date: '2026-01-01', cents: 60000, note: '', interval: 'once', spread: false, until: null, qty: null, odo: null, unitPrice: null, supercharger: false, ...o });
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
const f = (date, odo, qty, cents) => e({ categoryId: 'fuel', date, odo, qty, cents });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} statt ${b}`);
test('Strecke wird nach getankter Menge auf die Tankungen verteilt', () => {
  const v = { startKm: 1000, startDate: '2026-01-01' };
  const list = [f('2026-01-10', null, 20, 4000), f('2026-01-12', null, 50, 9000), f('2026-02-05', 2000, 30, 6000)];
  const st = (a, b) => c.fillStats(v, list, 'fuel', a, b), all = st('2026-01-01', '2026-12-31');
  near(all.km, 1000); near(all.qtyPer100, 10); near(all.per100, 1900);
  const jan = st('2026-01-01', '2026-01-31');
  near(jan.km, 700); near(jan.qtyPer100, 10); near(jan.per100, 13000 / 7); assert.equal(jan.provisional, false);
  near(c.fillDistances(v, list, 'fuel').get(list[0].id).odo, 1200);
  // nach dem letzten Stand: vorläufig mit zuletzt ermitteltem Verbrauch
  list.push(f('2026-03-01', null, 40, 7200));
  near(st('2026-03-01', '2026-03-31').km, 400); near(st('2026-03-01', '2026-03-31').per100, 1800);
  assert.equal(st('2026-03-01', '2026-03-31').provisional, true);
  // neuer Stand aus einer anderen Buchung ersetzt den vorläufigen Wert
  list.push(e({ date: '2026-03-20', categoryId: 'service', odo: 2500 }));
  near(st('2026-03-01', '2026-03-31').km, 500); assert.equal(st('2026-03-01', '2026-03-31').provisional, false);
});
test('Berechnete km-Stände werden gespeichert und bei neuem Stand nachgetragen', () => {
  const s = c.emptyState();
  s.vehicles.push({ id: 'v', name: 'E', drive: 'power', startKm: 1000, startDate: '2026-01-01' });
  const p = (id, date, odo, qty) => e({ id, categoryId: 'power', date, odo, qty, cents: 1000 });
  s.entries.push(p('a', '2026-01-01', null, 9), p('b', '2026-01-05', null, 20), p('c', '2026-01-09', null, 30));
  const calc = () => c.storeOdos(s).entries.map(x => [x.odoCalc, x.odoProvisional]);
  assert.deepEqual(calc(), [[1000, false], [undefined, undefined], [undefined, undefined]]);
  s.entries.push(p('d', '2026-01-20', 1500, 50), p('e', '2026-01-25', null, 10));     // 500 km / 100 kWh = 5
  assert.deepEqual(calc(), [[1000, false], [1100, false], [1250, false], [undefined, undefined], [1550, true]]);
  s.entries.push(p('f', '2026-02-01', 1700, 30));                                      // 200 km / 40 kWh = 5
  s.entries[4].qty = 20;                                                               // 200 km / 50 kWh = 4
  assert.deepEqual(calc()[4], [1580, false]);
  assert.equal(s.entries[3].odo, 1500);
  assert.ok(c.toCsv(s, T).includes(';1100;berechnet;'));
  assert.deepEqual(c.normalizeState(JSON.parse(JSON.stringify(s))).entries.map(x => x.odoCalc), s.entries.map(x => x.odoCalc));
});
test('Zwischenstand ohne Tankung verkürzt die Strecke nicht', () => {
  const list = [f('2026-01-01', 1000, 50, 1), e({ date: '2026-01-15', odo: 1500 }), f('2026-02-01', 2000, 60, 12000)];
  near(c.fillStats({}, list, 'fuel', '2026-01-01', '2026-12-31').per100, 1200);
});
test('Ohne zweiten km-Stand kein Wert', () => {
  const list = [f('2026-01-01', 1000, 50, 1), f('2026-02-01', null, 60, 1)];
  assert.equal(c.fillStats({}, list, 'fuel', '2026-01-01', '2026-12-31').per100, null);
  assert.equal(c.fillStats({}, [], 'fuel', '2026-01-01', '2026-12-31').per100, null);
});
const real = () => {
  const p = (id, date, odo, qty, cents) => e({ id, categoryId: 'power', date, odo, qty, cents });
  return [{ id: 'v', name: 'E', drive: 'power', startKm: 82286, startDate: '2026-10-01' }, [
    p('okt', '2026-10-31', 82286, 211, 6330), p('n1', '2026-11-30', null, 367, 11010), p('n2', '2026-11-30', null, 30, 1170),
    p('d1', '2026-12-23', null, 74, 3182), p('d2', '2026-12-23', 85325, 383, 11490)]];
};
test('Echte Werte: Menge seit letztem km-Stand, Monate passen zusammen', () => {
  const [v, list] = real(), T2 = '2026-12-24', rate = 3039 / 854;   // Oktober ohne Strecke zählt nicht mit
  const nov = ['2026-11-01', '2026-11-30'], dez = ['2026-12-01', '2026-12-31'];
  const n = c.energyStats(v, list, 'power', ...nov), z = c.energyStats(v, list, 'power', ...dez);
  const dn = c.distance(v, list, ...nov, T2), dz = c.distance(v, list, ...dez, T2);
  near(n.km, 397 * rate); near(dn.km, n.km); near(n.per100, 12180 / n.km * 100); near(n.qtyPer100, 854 / 30.39); near(dn.centsPerKm, 12180 / n.km);
  near(z.km, 457 * rate); near(dz.km, z.km); near(z.per100, 14672 / z.km * 100); near(dz.centsPerKm, 14672 / z.km);
  near(n.km + z.km, 3039);
  assert.equal(c.energyStats(v, list, 'power', '2026-10-01', '2026-10-31').per100, null);
  near(c.energyStats(v, list, 'power', '2026-01-01', '2026-12-31').per100, 26852 / 30.39);
  const s = c.storeOdos({ ...c.emptyState(), vehicles: [v], entries: list });
  assert.deepEqual(s.entries.map(x => x.odoCalc), [undefined, 83592, 83699, 83962, undefined]);
});
test('Tanken mitten im Monat verzerrt die Monatswerte nicht', () => {
  const v = { startKm: 50000, startDate: '2026-01-01' }, list = [1, 2, 3].map(m => f(`2026-0${m}-05`, 50000 + m * 700, 45.5, 7000));
  for (const [a, b] of [['2026-01-01', '2026-01-31'], ['2026-02-01', '2026-02-28'], ['2026-03-01', '2026-03-31']]) {
    near(c.energyStats(v, list, 'fuel', a, b).per100, 1000); near(c.distance(v, list, a, b, T).centsPerKm, 10);
  }
});
test('Laufzeit in Jahren, Monaten und Tagen', () => {
  const d = (a, b) => Object.values(c.duration(a, b) ?? {});
  assert.deepEqual(d('2026-10-01', '2026-12-24'), [0, 2, 23]);
  assert.deepEqual(d('2026-10-01', '2027-10-01'), [1, 0, 0]);
  assert.deepEqual(d('2026-01-31', '2026-02-28'), [0, 1, 0]);
  assert.deepEqual(d('2026-01-31', '2026-03-30'), [0, 1, 30]);
  assert.deepEqual(d('2024-02-29', '2026-03-01'), [2, 0, 1]);
  assert.deepEqual(d('2026-12-24', '2026-12-24'), [0, 0, 0]);
  assert.equal(c.duration('2026-12-25', '2026-12-24'), null);
});
test('Gesamtkosten seit Erfassung', () => {
  const [v, list] = real();
  assert.deepEqual(c.lifetime(v, list, '2026-12-24'), { since: '2026-10-01', cents: 33182 });
  assert.deepEqual(c.lifetime(v, list, '2027-02-01'), { since: '2026-10-01', cents: 33182 });   // auch über den Jahreswechsel
  assert.equal(c.lifetime(v, [...list, e({ date: '2026-09-15', cents: 1000 })], '2026-12-24').since, '2026-09-15');
  assert.equal(c.lifetime(v, [], '2026-12-24'), null);
});
test('Aufteilung Supercharger und Zuhause ergibt die Stromkosten', () => {
  const [v, list] = real(); list[2].supercharger = list[3].supercharger = true;
  assert.deepEqual(c.chargeSplit(list, '2026-11-01', '2026-11-30'), { supercharger: { cents: 1170, qty: 30, count: 1 }, home: { cents: 11010, qty: 367, count: 1 } });
  const y = c.chargeSplit(list, '2026-01-01', '2026-12-31');
  assert.equal(y.supercharger.cents + y.home.cents, c.totals(list, '2026-01-01', '2026-12-31', T).total);
  const s = c.normalizeState({ ...c.emptyState(), vehicles: [v], entries: list.map(({ supercharger, ...x }, i) => i === 2 ? { ...x, supercharger } : x) });
  assert.deepEqual(s.entries.map(x => x.supercharger), [false, false, true, false, false]);   // alte Buchungen: Zuhause
  assert.ok(c.toCsv(s, T.replace('06', '12')).includes(';kWh;Supercharger;'));
});
test('Monat ganz nach dem letzten km-Stand ist vorläufig', () => {
  const [v, list] = real(); list.push(e({ id: 'j', categoryId: 'power', date: '2027-01-31', qty: 100, cents: 3000 }));
  const j = c.energyStats(v, list, 'power', '2027-01-01', '2027-01-31');
  assert.equal(j.provisional, true); assert.ok(j.per100 > 0);
});
test('Gesamtmenge zählt alle Tankungen im Zeitraum', () => {
  const list = [f('2026-01-01', 1000, 50, 1), f('2026-01-10', null, 10.5, 1), f('2026-02-01', 2000, 60, 1), e({ date: '2026-01-05' })];
  assert.deepEqual(c.energyAmount(list, 'fuel', '2026-01-01', '2026-01-31'), { qty: 60.5, count: 2 });
  assert.deepEqual(c.energyAmount(list, 'power', '2026-01-01', '2026-12-31'), { qty: 0, count: 0 });
});
test('Kilometer und Kosten je km nur im bekannten Bereich', () => {
  const v = { startKm: 1000, startDate: '2026-01-01' };
  const list = [f('2026-01-01', 1000, 50, 7777), f('2026-01-11', 2000, 50, 10000), e({ date: '2026-01-05', cents: 5000 }), e({ date: '2026-05-01', cents: 99999 })];
  const d = c.distance(v, list, '2026-01-01', '2026-12-31', T);
  assert.equal(d.km, 1000); assert.equal(d.centsPerKm, 15);
  assert.equal(c.distance(v, list.slice(1), '2026-01-01', '2026-12-31', T).centsPerKm, 15); // Anfangsstand genügt
  // Tankung nur am Ausgangspunkt: Spritverbrauch unbekannt, also kein Wert
  assert.equal(c.distance(v, [list[0], e({ date: '2026-01-20', odo: 1500 })], '2026-01-01', '2026-12-31', T).centsPerKm, null);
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
