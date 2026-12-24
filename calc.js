// Reine Rechenlogik ohne Oberfläche. Beträge in Cent, Daten als 'JJJJ-MM-TT'.

export const INTERVALS = {
  once: { months: 0, label: 'Einmalig' },
  monthly: { months: 1, label: 'Monatlich' },
  quarterly: { months: 3, label: 'Vierteljährlich' },
  halfyear: { months: 6, label: 'Halbjährlich' },
  yearly: { months: 12, label: 'Jährlich' },
};
export const DEFAULT_CATEGORIES = [
  { id: 'fuel', name: 'Sprit', unit: 'l' },
  { id: 'power', name: 'Strom', unit: 'kWh' },
  { id: 'service', name: 'Wartung' },
  { id: 'insurance', name: 'Versicherung' },
  { id: 'tyres', name: 'Reifen' },
];
export const emptyState = () => ({
  version: 1, vehicles: [], categories: DEFAULT_CATEGORIES.map(c => ({ ...c })), entries: [], lastBackup: null,
});

/* ---------- Datum ---------- */
const pad = (n, l = 2) => String(n).padStart(l, '0');
export const iso = (y, m, d) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
export const todayIso = (d = new Date()) => iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const monthIndex = date => +date.slice(0, 4) * 12 + +date.slice(5, 7) - 1;
export const monthStart = i => iso(Math.floor(i / 12), i % 12 + 1, 1);
export const monthEnd = i => iso(Math.floor(i / 12), i % 12 + 1, daysInMonth(Math.floor(i / 12), i % 12 + 1));
export const dayNumber = date => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 864e5;
export const addDays = (date, n) => new Date((dayNumber(date) + n) * 864e5).toISOString().slice(0, 10);
export function addMonths(date, n) {
  const i = monthIndex(date) + n, y = Math.floor(i / 12), m = i % 12 + 1;
  return iso(y, m, Math.min(+date.slice(8, 10), daysInMonth(y, m)));
}
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const y = +s.slice(0, 4), m = +s.slice(5, 7), d = +s.slice(8, 10);
  return y >= 1950 && y <= 2199 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}
const max = (a, b) => a > b ? a : b, min = (a, b) => a < b ? a : b;

/* ---------- Zahleneingabe (deutsch) ---------- */
// decimals = 0: ganze Zahl, Punkte sind Tausenderpunkte. Liefert null bei ungültiger Eingabe.
export function parseNumber(text, decimals = 2) {
  let s = String(text ?? '').replace(/[\s€]/g, '');
  if (!s) return null;
  if (s.includes(',')) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d*$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s) && decimals !== 3) {
    s = s.replace(/\./g, '');
  } else if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const f = 10 ** decimals, n = Math.round(Number(s) * f) / f;
  return Number.isFinite(n) && n < 1e8 ? n : null;
}

/* ---------- Kosten ---------- */
// Alle Kostenanteile einer Buchung im Zeitraum. Wiederkehrende und verteilte
// Kosten zählen höchstens bis zum Ende des laufenden Monats.
export function postings(e, from, to, today = todayIso()) {
  const n = INTERVALS[e.interval]?.months ?? 0;
  if (!n) return e.date >= from && e.date <= to ? [{ date: e.date, cents: e.cents }] : [];
  const cap = monthEnd(monthIndex(today)), out = [];
  for (let k = 0; ; k++) {
    const d = addMonths(e.date, k * n);
    if (d > cap || d > to && monthIndex(d) > monthIndex(to) || e.until && d > e.until) break;
    if (!e.spread || n === 1) {
      if (d >= from && d <= to) out.push({ date: d, cents: e.cents });
      continue;
    }
    const base = Math.floor(e.cents / n), rest = e.cents - base * n;
    for (let i = 0; i < n; i++) {
      const mi = monthIndex(d) + i, ms = monthStart(mi), me = monthEnd(mi);
      if (ms > cap || ms > to) break;
      if (me < from) continue;
      const a = max(ms, from), b = min(me, to), share = base + (i < rest ? 1 : 0);
      const part = (dayNumber(b) - dayNumber(a) + 1) / +me.slice(8);
      out.push({ date: a, cents: part === 1 ? share : Math.round(share * part) });
    }
  }
  return out;
}

export const sum = list => list.reduce((s, p) => s + p.cents, 0);

export function totals(entries, from, to, today) {
  const byCat = {};
  let total = 0;
  for (const e of entries) {
    const list = postings(e, from, to, today);
    if (!list.length) continue;
    const c = sum(list);
    byCat[e.categoryId] = (byCat[e.categoryId] ?? 0) + c;
    total += c;
  }
  return { total, byCat };
}

// Zeitspanne in ganzen Jahren, Monaten und Resttagen.
export function duration(from, to) {
  if (from > to) return null;
  let m = monthIndex(to) - monthIndex(from);
  if (addMonths(from, m) > to) m--;
  return { years: Math.floor(m / 12), months: m % 12, days: dayNumber(to) - dayNumber(addMonths(from, m)) };
}

// Gesamtkosten seit der Anschaffung bzw. der ersten Buchung bis zum laufenden Monat.
export function lifetime(vehicle, entries, today = todayIso()) {
  if (!entries.length) return null;
  const since = entries.reduce((d, e) => min(d, e.date), vehicle.startDate ?? entries[0].date);
  return { since, cents: totals(entries, since, monthEnd(monthIndex(today)), today).total };
}

export function series(entries, from, to, today) {
  const a = monthIndex(from), b = monthIndex(to), months = new Array(b - a + 1).fill(0);
  for (const e of entries) for (const p of postings(e, from, to, today)) months[monthIndex(p.date) - a] += p.cents;
  if (months.length <= 24) return months.map((cents, i) => ({ key: monthStart(a + i).slice(0, 7), cents }));
  const years = new Map();
  months.forEach((c, i) => { const y = String(Math.floor((a + i) / 12)); years.set(y, (years.get(y) ?? 0) + c); });
  return [...years].map(([key, cents]) => ({ key, cents }));
}

/* ---------- Kilometer und Verbrauch ---------- */
const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.odo ?? 0) - (b.odo ?? 0);

// Ordnet jeder Tankung ihre Strecke zu: Kilometer zwischen zwei bekannten Ständen geteilt
// durch die dazwischen getankte Menge ergibt km je Einheit; mal eigener Menge = Strecke.
// Die Tankung am Tag des ersten Standes ist der Ausgangspunkt, die am Tag des späteren zählt mit.
// Tankungen nach dem letzten Stand rechnen vorläufig mit dem zuletzt ermittelten Verbrauch.
export function fillDistances(vehicle, entries, categoryId) {
  const known = readings(vehicle, entries), out = new Map();
  if (!known.length) return out;
  let start = known[0], rate = null;
  let open = entries.filter(e => e.categoryId === categoryId && e.qty > 0 && e.date > start.date).sort(byDate);
  const assign = (list, provisional) => {
    let odo = start.odo;
    for (const e of list) { odo += e.qty * rate; out.set(e.id, { km: e.qty * rate, odo, provisional }); }
  };
  for (const r of known.slice(1)) {
    const list = open.filter(e => e.date <= r.date);
    if (r.odo <= start.odo) {   // gleicher Stand noch einmal: keine Strecke, die Zählung beginnt hier neu
      for (const e of list) out.set(e.id, { km: 0, odo: start.odo, provisional: false });
      open = open.filter(e => e.date > r.date);
      start = r;
      continue;
    }
    if (!list.length) continue;   // ohne Tankung zählt die Strecke zum nächsten Abschnitt
    rate = (r.odo - start.odo) / list.reduce((s, e) => s + e.qty, 0);
    assign(list, false);
    open = open.filter(e => e.date > r.date);
    start = r;
  }
  if (rate) assign(open, true);
  return out;
}

// Speichert bei jeder Tankung ohne eingetragenen km-Stand den berechneten (odoCalc).
// Eingetragene Stände (odo) bleiben unverändert und sind allein die Rechengrundlage,
// deshalb werden die berechneten nach jeder Änderung neu bestimmt.
export function storeOdos(state) {
  for (const e of state.entries) { delete e.odoCalc; delete e.odoProvisional; }
  for (const v of state.vehicles) {
    const list = state.entries.filter(e => e.vehicleId === v.id), first = readings(v, list)[0];
    if (!first) continue;
    for (const c of state.categories.filter(c => c.unit)) {
      const dist = fillDistances(v, list, c.id);
      for (const e of list) {
        if (e.categoryId !== c.id || !(e.qty > 0) || e.odo != null) continue;
        const d = dist.get(e.id);
        if (d) { e.odoCalc = Math.round(d.odo); e.odoProvisional = d.provisional; }
        else if (e.date === first.date) { e.odoCalc = first.odo; e.odoProvisional = false; }
      }
    }
  }
  return state;
}

// Verbrauch der Tankungen im Zeitraum, Strecke nach getankter Menge zugeteilt.
export function fillStats(vehicle, entries, categoryId, from, to) {
  const dist = fillDistances(vehicle, entries, categoryId);
  const r = { km: 0, qty: 0, cents: 0, provisional: false, per100: null, qtyPer100: null };
  for (const e of entries) {
    const d = dist.get(e.id);
    if (!d?.km || e.date < from || e.date > to) continue;
    r.km += d.km; r.qty += e.qty; r.cents += e.cents;
    r.provisional ||= d.provisional;
  }
  if (r.km) { r.per100 = r.cents / r.km * 100; r.qtyPer100 = r.qty / r.km * 100; }
  return r;
}

// Gesamte getankte bzw. geladene Menge im Zeitraum.
export function energyAmount(entries, categoryId, from, to) {
  const list = entries.filter(e => e.categoryId === categoryId && e.qty > 0 && e.date >= from && e.date <= to);
  return { qty: list.reduce((s, e) => s + e.qty, 0), count: list.length };
}

// Stromkosten und Lademenge im Zeitraum, getrennt nach Supercharger und Zuhause.
export function chargeSplit(entries, from, to) {
  const r = { supercharger: { cents: 0, qty: 0, count: 0 }, home: { cents: 0, qty: 0, count: 0 } };
  for (const e of entries) {
    if (e.categoryId !== 'power' || e.date < from || e.date > to) continue;
    const x = r[e.supercharger ? 'supercharger' : 'home'];
    x.cents += e.cents; x.qty += e.qty ?? 0; x.count++;
  }
  return r;
}

export function readings(vehicle, entries) {
  const m = new Map();
  const add = (d, km) => { if (km != null) m.set(d, Math.max(km, m.get(d) ?? 0)); };
  add(vehicle.startDate, vehicle.startKm);
  for (const e of entries) add(e.date, e.odo);
  return [...m].map(([date, odo]) => ({ date, odo })).sort(byDate);
}
export const currentOdo = (vehicle, entries) => readings(vehicle, entries).at(-1)?.odo ?? null;

function odoAt(list, date) {
  const i = list.findIndex(r => r.date >= date);
  if (list[i].date === date || i === 0) return list[i].odo;
  const a = list[i - 1], b = list[i];
  return a.odo + (b.odo - a.odo) * (dayNumber(date) - dayNumber(a.date)) / (dayNumber(b.date) - dayNumber(a.date));
}

// Alle km-Stände: eingetragene und die je Tankung berechneten. Bei Plug-in-Hybriden nur die
// eingetragenen, weil Sprit- und Strommenge dort verschiedene Stände ergeben würden.
function allReadings(vehicle, entries) {
  const real = readings(vehicle, entries), days = new Map(real.map(r => [r.date, r.odo]));
  const ids = DEFAULT_CATEGORIES.filter(c => c.unit && entries.some(e => e.categoryId === c.id && e.qty > 0)).map(c => c.id);
  if (ids.length === 1) {
    const dist = fillDistances(vehicle, entries, ids[0]), realDays = new Set(days.keys());
    for (const e of entries) {
      const d = dist.get(e.id);
      if (d && !realDays.has(e.date)) days.set(e.date, Math.max(d.odo, days.get(e.date) ?? 0));
    }
  }
  return { list: [...days].map(([date, odo]) => ({ date, odo })).sort(byDate), lastReal: real.at(-1)?.date };
}

// Gefahrene Kilometer im Zeitraum. Liegt eine Grenze zwischen zwei km-Ständen, wird nach Datum geschätzt.
function driven(vehicle, entries, from, to) {
  const { list, lastReal } = allReadings(vehicle, entries);
  if (list.length < 2) return null;
  const a = max(addDays(from, -1), list[0].date), b = min(to, list.at(-1).date);
  if (a >= b) return null;
  const km = odoAt(list, b) - odoAt(list, a);
  return km > 0 ? { km, provisional: b > lastReal, from: max(from, addDays(a, 1)), to: b } : null;
}

// Energiekosten immer über die nach Menge zugeteilte Strecke: Kosten geteilt durch Monats-km
// wäre verzerrt, wenn mitten im Monat getankt wird. byAmount: Strecke weicht von den
// gefahrenen km im Zeitraum ab und sollte deshalb mit angezeigt werden.
export function energyStats(vehicle, entries, categoryId, from, to) {
  const s = fillStats(vehicle, entries, categoryId, from, to);
  return { ...s, byAmount: s.km > 0 && Math.abs(s.km - (driven(vehicle, entries, from, to)?.km ?? 0)) >= 1 };
}

// Kosten je km = Energiekosten je km + übrige Kosten geteilt durch gefahrene km.
export function distance(vehicle, entries, from, to, today) {
  const d = driven(vehicle, entries, from, to);
  if (!d) return { km: 0, centsPerKm: null };
  const energyIds = DEFAULT_CATEGORIES.filter(c => c.unit).map(c => c.id);
  let centsPerKm = totals(entries.filter(e => !energyIds.includes(e.categoryId)), d.from, d.to, today).total / d.km;
  for (const id of energyIds) {
    if (!entries.some(e => e.categoryId === id)) continue;
    const s = fillStats(vehicle, entries, id, from, to);
    centsPerKm = s.per100 == null || centsPerKm == null ? null : centsPerKm + s.per100 / 100;
  }
  return { ...d, centsPerKm };
}

// Prüft, ob ein Kilometerstand zur zeitlichen Reihenfolge passt.
export function odoConflict(vehicle, entries, entry) {
  if (entry.odo == null) return null;
  for (const r of readings(vehicle, entries.filter(e => e.id !== entry.id))) {
    if (r.date < entry.date && r.odo > entry.odo || r.date > entry.date && r.odo < entry.odo) return r;
  }
  return null;
}

/* ---------- Sicherung und CSV ---------- */
export function normalizeState(raw) {
  const bad = m => { throw new Error(m); };
  if (!raw || raw.version !== 1 || !['vehicles', 'categories', 'entries'].every(k => Array.isArray(raw[k])))
    bad('Das ist keine gültige Sicherung dieser App.');
  const id = x => typeof x === 'string' && x ? x : bad('Die Sicherung enthält einen Eintrag ohne Kennung.');
  const str = x => typeof x === 'string' ? x : '';
  const num = x => typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : null;
  const vehicles = raw.vehicles.map(v => ({
    id: id(v.id), name: str(v.name) || 'Fahrzeug', plate: str(v.plate),
    drive: ['fuel', 'power', 'hybrid'].includes(v.drive) ? v.drive : 'fuel',
    startKm: num(v.startKm), startDate: isDate(v.startDate) ? v.startDate : todayIso(),
  }));
  const categories = raw.categories.map(c => {
    const d = DEFAULT_CATEGORIES.find(x => x.id === c.id && x.unit);
    return { id: id(c.id), name: str(c.name) || 'Ohne Namen', ...(d && { unit: d.unit }) };
  });
  for (const d of DEFAULT_CATEGORIES) if (d.unit && !categories.some(c => c.id === d.id)) categories.unshift({ ...d });
  const vs = new Set(vehicles.map(v => v.id)), cs = new Set(categories.map(c => c.id));
  const entries = raw.entries.map(e => {
    if (!vs.has(e.vehicleId) || !cs.has(e.categoryId) || !isDate(e.date) || !Number.isInteger(e.cents) || e.cents < 0)
      bad('Die Sicherung enthält eine beschädigte Buchung.');
    return {
      id: id(e.id), vehicleId: e.vehicleId, categoryId: e.categoryId, date: e.date, cents: e.cents, note: str(e.note),
      interval: Object.hasOwn(INTERVALS, e.interval) ? e.interval : 'once', spread: !!e.spread,
      until: isDate(e.until) ? e.until : null, qty: num(e.qty), odo: num(e.odo),
      supercharger: e.categoryId === 'power' && e.supercharger === true,
      unitPrice: num(e.unitPrice), // € je l bzw. kWh, null = Gesamtbetrag eingegeben
    };
  });
  return storeOdos({ version: 1, vehicles, categories, entries, lastBackup: isDate(raw.lastBackup) ? raw.lastBackup : null });
}

const dec = (n, d) => n == null ? '' : n.toFixed(d).replace('.', ',');
const deDate = d => d.split('-').reverse().join('.');
// Eine Zeile je Zahlung; wiederkehrende Zahlungen werden bis heute einzeln aufgeführt.
export function toCsv(state, today = todayIso()) {
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // Excel soll Text nie als Formel ausführen
    return /[";\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const rows = [];
  for (const e of state.entries) {
    const v = state.vehicles.find(x => x.id === e.vehicleId), c = state.categories.find(x => x.id === e.categoryId);
    const end = e.interval === 'once' ? e.date : today;
    for (const p of postings({ ...e, spread: false }, e.date, end, today)) rows.push([p.date, [
      deDate(p.date), v.name, v.plate, c.name, dec(p.cents / 100, 2), INTERVALS[e.interval].label,
      e.spread ? 'ja' : 'nein', dec(e.qty, 2), e.qty ? c.unit : '', c.id === 'power' ? (e.supercharger ? 'Supercharger' : 'Zuhause') : '', e.odo ?? e.odoCalc ?? '',
      e.odo != null ? 'eingetragen' : e.odoCalc == null ? '' : e.odoProvisional ? 'vorläufig' : 'berechnet', e.note]]);
  }
  rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  const head = ['Datum', 'Fahrzeug', 'Kennzeichen', 'Kostenstelle', 'Betrag EUR', 'Rhythmus', 'Auf Monate verteilt', 'Menge', 'Einheit', 'Ladeort', 'Kilometerstand', 'km-Stand Art', 'Notiz'];
  return '\ufeff' + [head, ...rows.map(r => r[1])].map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
