import * as C from './calc.js';

const KEY = 'fahrzeugkosten.v1';
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app'), sheet = $('#sheet');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);

/* ---------- Daten ---------- */
let state = load();
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); return raw ? C.normalizeState(JSON.parse(raw)) : C.emptyState(); }
  catch {
    try { if (raw) localStorage.setItem(KEY + '.defekt', raw); } catch { /* Speicher gesperrt */ }
    setTimeout(() => toast('Gespeicherte Daten waren nicht lesbar. Bitte Sicherung einlesen.'), 300);
    return C.emptyState();
  }
}
// Änderung erst speichern, dann übernehmen: Scheitert das Speichern, bleibt alles beim Alten.
function commit(change) {
  const next = structuredClone(state);
  change(next);
  C.storeOdos(next);
  try { localStorage.setItem(KEY, JSON.stringify(next)); }
  catch { toast('Speichern fehlgeschlagen. Der Speicher ist voll oder gesperrt.'); return false; }
  state = next;
  return true;
}
const vehicle = id => state.vehicles.find(v => v.id === id);
const category = id => state.categories.find(c => c.id === id);
const entriesOf = id => state.entries.filter(e => e.vehicleId === id);
const energyCats = v => state.categories.filter(c => c.unit && (v.drive === 'hybrid' || v.drive === c.id));

/* ---------- Formate ---------- */
const nf = (d, min = d) => new Intl.NumberFormat('de-DE', { minimumFractionDigits: min, maximumFractionDigits: d });
const eurF = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const eur = c => eurF.format(c / 100);
const ct = c => nf(2).format(c) + '\u00a0ct';   // je km: ganze Cent wären zu grob
const km = n => nf(0).format(n) + '\u00a0km';
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 'en'}`;
const deDate = d => d.split('-').reverse().join('.');
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const keyName = k => k.length === 4 ? k : `${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
const asInput = (n, d = 2) => n == null ? '' : new Intl.NumberFormat('de-DE', { useGrouping: false, maximumFractionDigits: d }).format(n);
let toastTimer;
function toast(t) {
  const el = $('#toast'), host = sheet.open ? sheet : document.body;
  host.append(el); el.textContent = t; el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 3500);
}

/* ---------- Zeiträume ---------- */
const now = () => C.todayIso();
const mkMonth = i => ({ mode: 'month', from: C.monthStart(i), to: C.monthEnd(i) });
const mkYear = y => ({ mode: 'year', from: `${y}-01-01`, to: `${y}-12-31` });
const custom = (from, to) => ({ mode: 'custom', from, to });
const thisMonth = () => C.monthIndex(now()), thisYear = () => +now().slice(0, 4);
const periodName = p => p.mode === 'month' ? keyName(p.from.slice(0, 7)) : p.mode === 'year' ? p.from.slice(0, 4) : `${deDate(p.from)} – ${deDate(p.to)}`;
const isRunning = p => p.from <= now() && p.to > now();

const ui = { tab: 'overview', period: mkMonth(thisMonth()), a: mkMonth(thisMonth()), b: mkMonth(thisMonth() - 1), preset: 'mm', cat: null, bar: null };
const PRESETS = {
  mm: ['Dieser Monat und Vormonat', () => [mkMonth(thisMonth()), mkMonth(thisMonth() - 1)]],
  my: ['Dieser Monat und Vorjahresmonat', () => [mkMonth(thisMonth()), mkMonth(thisMonth() - 12)]],
  ytd: ['Jahr bis heute und Vorjahr bis zum selben Tag', () => [custom(`${thisYear()}-01-01`, now()), custom(`${thisYear() - 1}-01-01`, C.addMonths(now(), -12))]],
  yy: ['Letztes Jahr und Jahr davor', () => [mkYear(thisYear() - 1), mkYear(thisYear() - 2)]],
};
function periodPicker(id, label) {
  const p = ui[id], y = +p.from.slice(0, 4);
  const mode = (m, t) => `<button data-act="mode" data-p="${id}" data-m="${m}" aria-pressed="${p.mode === m}">${t}</button>`;
  const arrow = (n, t, l) => `<button class="link" data-act="step" data-p="${id}" data-n="${n}" aria-label="${l}">${t}</button>`;
  let body;
  if (p.mode === 'custom') body = `<div class="two"><label>Von<input type="date" data-chg="from" data-p="${id}" value="${p.from}"></label><label>Bis<input type="date" data-chg="to" data-p="${id}" value="${p.to}"></label></div>`;
  else {
    const years = []; for (let i = Math.max(thisYear() + 1, y); i >= Math.min(thisYear() - 15, y); i--) years.push(i);
    body = `<div class="step">${arrow(-1, '‹', 'Zurück')}${p.mode === 'month'
      ? `<input type="month" aria-label="Monat" data-chg="month" data-p="${id}" value="${p.from.slice(0, 7)}">`
      : `<select aria-label="Jahr" data-chg="year" data-p="${id}">${years.map(i => `<option ${i === y ? 'selected' : ''}>${i}</option>`).join('')}</select>`}${arrow(1, '›', 'Weiter')}</div>`;
  }
  return `<div class="period card" role="group" aria-label="${label}"><div class="seg">${mode('month', 'Monat')}${mode('year', 'Jahr')}${mode('custom', 'Benutzerdefiniert')}</div>${body}</div>`;
}
function setPeriod(id, p) { ui[id] = p; ui.bar = null; if (id !== 'period') ui.preset = ''; render(); }

/* ---------- Übersicht ---------- */
const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
function installHint() {
  return isIos && !standalone() ? `<div class="card install"><strong>App installieren</strong><p>Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Gib deine Daten erst in der installierten App ein, denn Safari und die App speichern getrennt.</p></div>` : '';
}
function energyFacts(v, list, from, to, showKm) {
  return energyCats(v).map(c => {
    const s = C.energyStats(v, list, c.id, from, to);
    return { c, s, html: `<div><dt>${esc(c.name)}kosten pro 100 km</dt><dd>${s.per100 == null ? '–' : eur(s.per100)}<small>${s.per100 == null
      ? 'Zu wenig km-Stände oder Mengen'
      : `${nf(1).format(s.qtyPer100)} ${c.unit}/100 km${s.provisional ? '<br>teils vorläufig' : ''}${showKm && s.byAmount ? `<br>Strecke nach Menge: ${km(s.km)}` : ''}`}</small></dd></div>` };
  });
}
function amountFacts(v, list, p, small) {
  return energyCats(v).map(c => {
    const a = C.energyAmount(list, c.id, p.from, p.to), power = c.id === 'power', q = n => `${nf(2, 0).format(n)}\u00a0${c.unit}`;
    return `<div><dt>${power ? 'Geladen' : 'Getankt'} ${periodName(p)}</dt><dd>${q(a.qty)}<small>${small ? `${periodName(small)}: ${q(C.energyAmount(list, c.id, small.from, small.to).qty)}`
      : `${a.count} ${power ? 'Ladung' : 'Tankung'}${a.count === 1 ? '' : 'en'}`}</small></dd></div>`;
  }).join('');
}
function splitFacts(list, p) {
  const s = C.chargeSplit(list, p.from, p.to);
  if (!s.supercharger.count && !s.home.count) return '';
  const tile = (n, x) => `<div><dt>${n}</dt><dd>${eur(x.cents)}<small>${nf(2, 0).format(x.qty)} kWh${x.qty ? `<br>Ø ${nf(3).format(x.cents / 100 / x.qty)} €/kWh` : ''}</small></dd></div>`;
  return `<dl class="facts split" aria-label="Stromkosten nach Ladeort">${tile('Supercharger', s.supercharger)}${tile('Zuhause', s.home)}</dl>`;
}
function splitSmall(list, p) {
  const s = C.chargeSplit(list, p.from, p.to);
  if (!s.supercharger.count && !s.home.count) return '';
  const row = (n, x) => `<span><span>${n}</span><span class="num">${nf(2, 0).format(x.qty)} kWh</span><span class="num">${eur(x.cents)}</span></span>`;
  return `<div class="splitsmall"><span>Stromkosten ${periodName(p)}</span>${row('Supercharger', s.supercharger)}${row('Zuhause', s.home)}</div>`;
}
function lifeLines(v, list) {
  const life = C.lifetime(v, list);
  if (!life) return '';
  const d = C.duration(life.since, now()), r = C.readings(v, list), driven = r.length ? r.at(-1).odo - r[0].odo : 0;
  const part = (n, one, many) => n ? `${n}\u00a0${n === 1 ? one : many}` : '';
  // Ab einem Jahr sind einzelne Tage unwichtig.
  const time = d && ([part(d.years, 'Jahr', 'Jahre'), part(d.months, 'Monat', 'Monate'), d.years ? '' : part(d.days, 'Tag', 'Tage')].filter(Boolean).join(', ') || 'seit heute');
  const line = (n, x) => `<span>${n}</span><span class="num">${x}</span>`;
  return `<div class="life">${line(`Gesamtkosten seit ${deDate(life.since)}`, eur(life.cents))}${time ? line('Gesamtlaufzeit', time) : ''}${driven > 0 ? line('Gefahren', km(driven)) : ''}</div>`;
}
function viewHome() {
  const m = mkMonth(thisMonth()), y = mkYear(thisYear());
  const cards = state.vehicles.map(v => {
    const list = entriesOf(v.id), odo = C.currentOdo(v, list);
    return `<a class="card vehicle" href="#/v/${esc(v.id)}"><h2>${esc(v.name)}</h2>
      <span class="muted">${[esc(v.plate), odo == null ? '' : km(odo)].filter(Boolean).join(' · ')}</span>
      <dl class="facts"><div><dt>${periodName(m)}</dt><dd>${eur(C.totals(list, m.from, m.to).total)}</dd></div>
      <div><dt>Jahr ${periodName(y)}</dt><dd>${eur(C.totals(list, y.from, y.to).total)}</dd></div>
      ${energyFacts(v, list, C.addDays(C.addMonths(now(), -12), 1), now()).map(x => x.html).join('')}${amountFacts(v, list, y, m)}</dl>${splitSmall(list, y)}${lifeLines(v, list)}</a>`;
  }).join('');
  const any = state.vehicles.length;
  app.innerHTML = `<div class="bar"><h1>Fahrzeuge</h1><a class="link" href="#/settings">Einstellungen</a></div>${installHint()}
    ${any ? cards + '<p class="muted">Werte pro 100 km: Durchschnitt der letzten 12 Monate.</p><button class="btn fab" data-act="vehicle">Fahrzeug hinzufügen</button>'
      : '<div class="card empty"><strong>Noch kein Fahrzeug</strong><p class="muted">Lege dein erstes Fahrzeug an. Danach kannst du Kosten eintragen.</p><button class="btn" data-act="vehicle">Fahrzeug hinzufügen</button></div>'}`;
}

/* ---------- Fahrzeug ---------- */
function viewVehicle(v) {
  const tab = (t, n) => `<button data-act="tab" data-t="${t}" aria-pressed="${ui.tab === t}">${n}</button>`;
  const list = entriesOf(v.id);
  app.innerHTML = `<a class="link back" href="#/">‹ Fahrzeuge</a>
    <div class="bar"><div><h1>${esc(v.name)}</h1><span class="muted">${esc(v.plate)}</span>
      <div class="muted">${v.startKm == null ? 'Anfangsstand fehlt, bitte unter „Bearbeiten“ eintragen' : `Anfangsstand am ${deDate(v.startDate)}: ${km(v.startKm)}`}</div></div><button class="link" data-act="vehicle" data-id="${esc(v.id)}">Bearbeiten</button></div>
    <div class="seg">${tab('overview', 'Kosten')}${tab('entries', 'Buchungen')}${tab('compare', 'Vergleich')}</div>
    ${ui.tab === 'compare' ? compare(v, list) : periodPicker('period', 'Zeitraum') + (ui.tab === 'entries' ? bookings(v, list) : overview(v, list))}
    <button class="btn fab" data-act="entry">Kosten eintragen</button>`;
}
// Der laufende Monat ist die Grenze für verteilte und wiederkehrende Kosten.
const futureNote = (list, p) => p.to > C.monthEnd(thisMonth()) && list.some(e => e.interval !== 'once')
  ? '<p class="muted">Wiederkehrende und verteilte Kosten sind bis zum laufenden Monat enthalten.</p>' : '';

function overview(v, list) {
  const p = ui.period, t = C.totals(list, p.from, p.to), d = C.distance(v, list, p.from, p.to);
  const cats = state.categories.filter(c => t.byCat[c.id] != null || c.unit ? t.byCat[c.id] != null || energyCats(v).includes(c) : true)
    .map(c => [c, t.byCat[c.id] ?? 0]).sort((a, b) => b[1] - a[1]);
  const top = Math.max(1, ...cats.map(c => c[1]));
  return `<div class="card"><span class="muted">Gesamtkosten ${periodName(p)}</span><div class="big">${eur(t.total)}</div>${splitFacts(list, p)}${futureNote(list, p)}
      <dl class="facts">${energyFacts(v, list, p.from, p.to, true).map(x => x.html).join('')}${amountFacts(v, list, p)}
      <div><dt>Gesamtkosten pro km</dt><dd>${d.centsPerKm == null ? '–' : ct(d.centsPerKm)}<small>${d.km ? `${km(d.km)}, ${deDate(d.from)} – ${deDate(d.to)}${d.provisional ? '<br>teils vorläufig' : ''}` : 'Keine km-Stände im Zeitraum'}</small></dd></div></dl></div>
    <h2>Kostenstellen</h2><div class="card">${cats.map(([c, x]) => `<button class="cat" data-act="cat" data-id="${esc(c.id)}"><span><span>${esc(c.name)}</span><span class="num">${eur(x)}${t.total ? ` <span class="muted">${nf(0).format(x / t.total * 100)} %</span>` : ''}</span></span>
      <span class="track">${x ? `<i style="width:${x / top * 100}%"></i>` : ''}</span></button>`).join('')}</div>${trend(v, list, p)}`;
}
// Balken: Gesamtkosten. Linie darüber: Energiekosten pro 100 km, mit eigenem Bereich und
// eigener Skala über denselben Monaten, damit niemand € und €/100 km an einer Achse abliest.
function trend(v, list, p) {
  const span = p.mode === 'month' ? { from: C.addMonths(p.from, -11), to: p.to } : p;
  const data = C.series(list, span.from, span.to), top = Math.max(1, ...data.map(d => d.cents)), n = data.length;
  if (n < 2) return '';
  const clip = k => [k.length === 4 ? `${k}-01-01` : `${k}-01`, k.length === 4 ? `${k}-12-31` : C.monthEnd(C.monthIndex(k))]
    .map((d, i) => i ? (d > span.to ? span.to : d) : (d < span.from ? span.from : d));
  const lines = energyCats(v).map(c => ({ c, name: `${c.name}kosten pro 100 km`, pts: data.map(d => C.energyStats(v, list, c.id, ...clip(d.key))) }))
    .filter(l => l.pts.some(x => x.per100 != null));
  const sel = data.find(d => d.key === ui.bar) ?? (p.mode === 'month' ? data.at(-1) : null);
  const rate = (i, sep) => lines.map(l => { const x = l.pts[i]; return x.per100 == null ? '' : `${sep}${lines.length > 1 ? esc(l.c.name) + ' ' : ''}${eur(x.per100)} pro 100 km${x.provisional ? ' (vorläufig)' : ''}`; }).join('');
  const every = Math.ceil(n / 12);
  return `<h2>Kostenverlauf</h2><div class="card"><div class="legend">${lines.map((l, i) => `<span><i class="lk l${i}"></i>${esc(l.name)}</span>`).join('')}<span><i class="key"></i>Gesamtkosten</span></div>
    <div aria-live="polite">${sel ? `${keyName(sel.key)}: <strong class="num">${eur(sel.cents)}</strong><span class="muted rate">${rate(data.indexOf(sel), '<br>').replace('<br>', '')}</span>` : '<span class="muted">Tippe auf einen Monat für die Werte.</span>'}</div>
    <div class="chart ${lines.length ? 'withline' : ''}">${lines.length ? linePlot(lines, n, data.indexOf(sel)) : ''}${data.map((d, i) => `<button data-act="bar" data-k="${d.key}" aria-pressed="${sel ? sel.key === d.key : false}" aria-label="${keyName(d.key)}: ${eur(d.cents)}${rate(i, ', ')}"><span class="plot">${d.cents ? `<i style="height:${Math.max(2, d.cents / top * 100)}%"></i>` : ''}</span><span class="tick">${i % every ? '' : d.key.length === 4 ? d.key.slice(n > 8 ? 2 : 0) : MONTHS[+d.key.slice(5) - 1].slice(0, n > 9 ? 1 : 3)}</span></button>`).join('')}</div>
    <details><summary>Als Tabelle anzeigen</summary><table><thead><tr><th></th><th>Gesamtkosten</th>${lines.map(l => `<th>${esc(l.name)}</th>`).join('')}</tr></thead><tbody>${data.map((d, i) => `<tr><td>${keyName(d.key)}</td><td>${eur(d.cents)}</td>${lines.map(l => `<td>${l.pts[i].per100 == null ? '–' : eur(l.pts[i].per100)}</td>`).join('')}</tr>`).join('')}</tbody></table></details></div>`;
}
function linePlot(lines, n, selected) {
  const all = lines.flatMap(l => l.pts.map(x => x.per100).filter(x => x != null));
  const hi = Math.max(...all), lo = Math.min(...all), mid = (hi + lo) / 2;
  const range = Math.max(hi - lo, hi * .25, 1);          // kleine Schwankungen nicht aufblasen
  const x = i => (i + .5) / n * 100, y = z => 50 - (z - mid) / range * 50;
  return `<div class="line" aria-hidden="true">${lines.map((l, k) => {
    // Monate ohne Wert unterbrechen die Linie.
    let path = '', pen = false;
    l.pts.forEach((q, i) => { if (q.per100 == null) pen = false; else { path += `${pen ? 'L' : 'M'}${x(i).toFixed(2)} ${y(q.per100).toFixed(2)}`; pen = true; } });
    const own = l.pts.map(q => q.per100), iMax = own.indexOf(hi), iMin = own.lastIndexOf(lo);
    const label = i => lines.length > 1 ? '' : i === iMax ? `<b class="above">${eur(own[i])}</b>` : i === iMin ? `<b class="below">${eur(own[i])}</b>` : '';
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="l${k}" d="${path}"/></svg>${own.map((z, i) => z == null ? '' : `<span class="dot l${k} ${i === selected ? 'on' : ''}" style="left:${x(i)}%;top:${y(z)}%">${label(i)}</span>`).join('')}`;
  }).join('')}</div>`;
}

function bookings(v, list) {
  const p = ui.period, cat = category(ui.cat), src = cat ? list.filter(e => e.categoryId === cat.id) : list;
  const desc = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.odo ?? b.odoCalc ?? 0) - (a.odo ?? a.odoCalc ?? 0);
  const inP = [], planned = [];
  for (const e of src) {
    const ps = C.postings(e, p.from, p.to);
    if (ps.length) inP.push([e, C.sum(ps)]);
    else if (e.date > now()) planned.push([e, e.cents]);
  }
  const row = ([e, c]) => {
    const k = category(e.categoryId), info = [deDate(e.date)];
    if (e.interval !== 'once') info.push(`${eur(e.cents)} ${C.INTERVALS[e.interval].label.toLowerCase()}${e.spread ? ', verteilt' : ''}`);
    if (e.qty) info.push(`${nf(2, 0).format(e.qty)} ${k.unit}`, `${nf(3).format(e.unitPrice ?? e.cents / 100 / e.qty)} €/${k.unit}`);
    if (e.odo != null) info.push(km(e.odo));
    else if (e.odoCalc != null) info.push(`${km(e.odoCalc)} (${e.odoProvisional ? 'vorläufig' : 'berechnet'})`);
    return `<button class="row" data-act="entry" data-id="${esc(e.id)}"><span>${esc(k.name)}${k.id === 'power' ? (e.supercharger ? ' · Supercharger' : ' · Zuhause') : ''}<span class="muted">${info.join(' · ')}</span>${e.note ? `<span class="muted">${esc(e.note)}</span>` : ''}</span><span class="num">${eur(c)}</span></button>`;
  };
  const block = l => `<div class="list">${l.sort((a, b) => desc(a[0], b[0])).map(row).join('')}</div>`;
  return `${cat ? `<button class="chip" data-act="cat" data-id="" aria-label="Filter ${esc(cat.name)} entfernen">${esc(cat.name)} ✕</button>` : ''}
    ${inP.length ? `<p class="muted">Summe ${periodName(p)}: <strong class="num">${eur(inP.reduce((s, x) => s + x[1], 0))}</strong></p>${block(inP)}`
      : '<div class="card empty"><strong>Keine Buchungen in diesem Zeitraum</strong></div>'}
    ${!cat && v.startKm != null && v.startDate >= p.from && v.startDate <= p.to ? `<div class="list"><button class="row" data-act="vehicle" data-id="${esc(v.id)}"><span>Anfangsstand<span class="muted">Anschaffung am ${deDate(v.startDate)}</span></span><span class="num">${km(v.startKm)}</span></button></div>` : ''}
    ${planned.length ? `<h2>Geplant</h2>${block(planned)}` : ''}`;
}

/* ---------- Vergleich ---------- */
function compare(v, list) {
  const [a, b] = [ui.a, ui.b].map(p => ({ p, t: C.totals(list, p.from, p.to), d: C.distance(v, list, p.from, p.to) }));
  const cats = state.categories.filter(c => a.t.byCat[c.id] || b.t.byCat[c.id]);
  const top = Math.max(1, ...cats.flatMap(c => [a.t.byCat[c.id] ?? 0, b.t.byCat[c.id] ?? 0]));
  const diff = (x, y, fmt = eur) => {
    if (x == null || y == null) return '–';
    const d = x - y, s = fmt(Math.abs(d));
    if (s === fmt(0)) return 'gleich';
    return `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${s}${y ? `<br><small>${d > 0 ? '+' : '−'}${nf(0).format(Math.abs(d / y * 100))} %</small>` : ''}</span>`;
  };
  const row = (n, x, y, fmt = eur, cls = '', unit = 1) => {
    [x, y] = [x, y].map(z => z == null ? null : Math.round(z / unit) * unit);   // Differenz passt so zu den angezeigten Werten
    return `<tr class="${cls}"><td>${esc(n)}</td><td>${x == null ? '–' : fmt(x)}</td><td>${y == null ? '–' : fmt(y)}</td><td>${diff(x, y, fmt)}</td></tr>`;
  };
  const head = '<thead><tr><th></th><th><span class="key"></span>A</th><th><span class="key b"></span>B</th><th>Differenz</th></tr></thead>';
  const use = energyCats(v).map(c => {
    const [x, y] = [a, b].map(q => C.energyStats(v, list, c.id, q.p.from, q.p.to));
    return row(`${c.name}kosten pro 100 km`, x.per100, y.per100) + row(`${c.unit} pro 100 km`, x.qtyPer100, y.qtyPer100, n => nf(1).format(n), '', 0.1);
  }).join('');
  const delta = a.t.total - b.t.total;
  const running = [['A', a.p], ['B', b.p]].filter(x => isRunning(x[1])).map(x => x[0]);
  return `<label class="field">Schnellauswahl<select data-chg="preset"><option value="">Eigene Auswahl</option>${Object.entries(PRESETS).map(([k, x]) => `<option value="${k}" ${ui.preset === k ? 'selected' : ''}>${x[0]}</option>`).join('')}</select></label>
    <h2><span class="key"></span>Zeitraum A</h2>${periodPicker('a', 'Zeitraum A')}
    <h2><span class="key b"></span>Zeitraum B</h2>${periodPicker('b', 'Zeitraum B')}
    <h2>Ergebnis</h2><div class="card"><p style="margin-top:0">${delta === 0 ? 'Beide Zeiträume kosten gleich viel.' : `Zeitraum A kostet <strong class="num">${eur(Math.abs(delta))}</strong> ${delta > 0 ? 'mehr' : 'weniger'} als Zeitraum B.`}</p>
      ${running.length ? `<p class="muted">Zeitraum ${running.join(' und ')} läuft noch, die Kosten sind also unvollständig.</p>` : ''}
      <table>${head}<tbody>${cats.map(c => row(c.name, a.t.byCat[c.id] ?? 0, b.t.byCat[c.id] ?? 0)).join('')}${row('Gesamt', a.t.total, b.t.total, eur, 'total')}</tbody></table></div>
    ${cats.length ? `<div class="card">${cats.map(c => `<div class="cat"><span><span>${esc(c.name)}</span></span>${[a, b].map((q, i) => `<span class="track ${i ? 'b' : ''}">${q.t.byCat[c.id] ? `<i style="width:${q.t.byCat[c.id] / top * 100}%"></i>` : ''}</span>`).join('')}</div>`).join('')}</div>` : ''}
    <h2>Verbrauch und Strecke</h2><div class="card"><table>${head}<tbody>${use}${row('Gefahrene km', a.d.km || null, b.d.km || null, n => nf(0).format(n), 'neutral')}${row('Kosten pro km', a.d.centsPerKm, b.d.centsPerKm, ct, '', 0.01)}</tbody></table></div>`;
}

/* ---------- Einstellungen ---------- */
function viewSettings() {
  app.innerHTML = `<a class="link back" href="#/">‹ Fahrzeuge</a><div class="bar"><h1>Einstellungen</h1></div>
    <h2>Kostenstellen</h2><div class="list">${state.categories.map(c => `<button class="row" data-act="category" data-id="${esc(c.id)}"><span>${esc(c.name)}</span><span class="muted">${count(state.entries.filter(e => e.categoryId === c.id).length, 'Buchung')}</span></button>`).join('')}</div>
    <button class="btn sec" data-act="category">Kostenstelle hinzufügen</button>
    <h2>Datensicherung</h2><div class="card"><p style="margin-top:0">Deine Daten liegen nur auf diesem Gerät. Speichere regelmäßig eine Sicherung, zum Beispiel in iCloud Drive.</p>
      <p class="muted">Letzte Sicherung: ${state.lastBackup ? deDate(state.lastBackup) : 'noch keine'}</p>
      <button class="btn" data-act="backup">Sicherung erstellen</button><button class="btn sec" data-act="restore">Sicherung einlesen</button>
      <input type="file" id="file" accept=".json,application/json" hidden></div>
    <h2>Excel</h2><div class="card"><p style="margin-top:0">Alle Buchungen als CSV-Tabelle, eine Zeile pro Zahlung.</p><button class="btn sec" data-act="csv">CSV exportieren</button></div>
    <h2>App-Version</h2><div class="card"><p style="margin-top:0">Installiert: Version <span id="version">–</span></p><button class="btn sec" data-act="update">Nach Update suchen</button></div>`;
  globalThis.caches?.keys().then(ks => {
    const n = Math.max(...ks.filter(k => k.startsWith('fahrzeugkosten-')).map(k => +k.split('-')[1]));
    if (n > 0 && $('#version')) $('#version').textContent = n;
  }).catch(() => {});
}
async function exportFile(name, type, text) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
async function restore(input) {
  const f = input.files[0]; input.value = '';
  if (!f) return;
  let next;
  try { next = C.normalizeState(JSON.parse(await f.text())); }
  catch (e) { alert(e instanceof SyntaxError ? 'Die Datei ist keine Sicherung dieser App.' : e.message); return; }
  if (!confirm(`Sicherung einlesen (Fahrzeuge: ${next.vehicles.length}, Buchungen: ${next.entries.length})? Alle jetzigen Daten werden ersetzt.`)) return;
  if (commit(s => Object.assign(s, next))) { render(); toast('Sicherung eingelesen'); }
}

/* ---------- Formulare ---------- */
function openSheet(title, body, onSave, onDelete, delText) {
  sheet.innerHTML = `<form novalidate autocomplete="off"><div class="sheethead"><button type="button" class="link" data-x>Abbrechen</button><strong>${title}</strong><button class="link">Sichern</button></div>${body}<p class="error" role="alert"></p><button class="btn">Sichern</button>${onDelete ? `<button type="button" class="danger" data-del>${delText}</button>` : ''}</form>`;
  const form = $('form', sheet), close = () => { document.body.append($('#toast')); sheet.close(); };
  $('[data-x]', form).onclick = close;
  form.onsubmit = ev => {
    ev.preventDefault();
    const err = onSave(form.elements);
    if (err) { $('.error', form).textContent = err; $('.error', form).scrollIntoView({ block: 'center' }); }
    else if (err === '') { close(); render(); }
  };
  if (onDelete) $('[data-del]', form).onclick = () => { if (onDelete(form.elements)) { close(); render(); } };
  sheet.showModal(); sheet.scrollTop = 0;
  return form;
}
const field = (label, name, attrs) => `<label class="field">${label}<input name="${name}" ${attrs}></label>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
const done = ok => ok ? '' : 'Speichern fehlgeschlagen. Der Speicher ist voll oder gesperrt.';

function vehicleForm(id) {
  const v = vehicle(id), d = v ?? { name: '', plate: '', drive: 'fuel', startKm: null, startDate: now() };
  openSheet(v ? 'Fahrzeug bearbeiten' : 'Neues Fahrzeug',
    field('Name', 'name', `value="${esc(d.name)}" maxlength="60" placeholder="z. B. VW Golf"`) +
    field('Kennzeichen (optional)', 'plate', `value="${esc(d.plate)}" maxlength="20" autocapitalize="characters"`) +
    `<label class="field">Antrieb<select name="drive">${options([['fuel', 'Verbrenner (Liter)'], ['power', 'Elektro (kWh)'], ['hybrid', 'Plug-in-Hybrid (Liter und kWh)']], d.drive)}</select></label>
    <div class="two">${field('Anfangs-km-Stand', 'km', `value="${asInput(d.startKm, 0)}" inputmode="numeric"`)}${field('Anschaffungstag', 'date', `type="date" value="${d.startDate}"`)}</div><p class="muted">Ab diesem Stand werden Verbrauch und fehlende km-Stände berechnet.</p>`,
    f => {
      const name = f.name.value.trim(), startKm = f.km.value.trim() ? C.parseNumber(f.km.value, 0) : null, startDate = f.date.value;
      if (!name) return 'Bitte einen Namen eingeben.';
      if (f.km.value.trim() && startKm == null) return 'Der Kilometerstand ist keine gültige Zahl.';
      if (!C.isDate(startDate)) return 'Bitte ein gültiges Datum wählen.';
      const n = { id: v?.id ?? uid(), name, plate: f.plate.value.trim(), drive: f.drive.value, startKm, startDate };
      const c = C.odoConflict({}, v ? entriesOf(v.id) : [], { date: startDate, odo: startKm });
      if (c) return `Der Anfangsstand passt nicht zu ${km(c.odo)} vom ${deDate(c.date)}.`;
      return done(commit(s => { const i = s.vehicles.findIndex(x => x.id === n.id); i < 0 ? s.vehicles.push(n) : s.vehicles[i] = n; }));
    },
    v && (() => {
      if (!confirm(`„${v.name}“ und alle Buchungen dazu (${entriesOf(v.id).length}) endgültig löschen?`)) return false;
      const ok = commit(s => { s.vehicles = s.vehicles.filter(x => x.id !== v.id); s.entries = s.entries.filter(x => x.vehicleId !== v.id); });
      if (ok) location.hash = '#/';
      return ok;
    }), 'Fahrzeug löschen');
}

function categoryForm(id) {
  const c = category(id), used = c ? state.entries.filter(e => e.categoryId === c.id).length : 0;
  const others = state.categories.filter(x => x !== c && !x.unit).map(x => [x.id, x.name]);
  const canDel = c && !c.unit && (!used || others.length);
  openSheet(c ? 'Kostenstelle' : 'Neue Kostenstelle',
    field('Name', 'name', `value="${esc(c?.name)}" maxlength="40" placeholder="z. B. Steuer, Parken, Wäsche"`) +
    (c?.unit ? '<p class="muted">Diese Kostenstelle wird für den Verbrauch benötigt und kann nicht gelöscht werden.</p>' : '') +
    (canDel && used ? `<label class="field">Beim Löschen ${count(used, 'Buchung')} verschieben nach<select name="target">${options(others)}</select></label>` : ''),
    f => {
      const name = f.name.value.trim();
      if (!name) return 'Bitte einen Namen eingeben.';
      if (state.categories.some(x => x !== c && x.name.toLowerCase() === name.toLowerCase())) return 'Diese Kostenstelle gibt es schon.';
      return done(commit(s => { c ? s.categories.find(x => x.id === c.id).name = name : s.categories.push({ id: uid(), name }); }));
    },
    canDel && (f => {
      const to = used ? f.target.value : null;
      if (!confirm(`Kostenstelle „${c.name}“ löschen?${used ? ` Die Buchungen dazu (${used}) kommen zu „${category(to).name}“.` : ''}`)) return false;
      return commit(s => { s.categories = s.categories.filter(x => x.id !== c.id); for (const e of s.entries) if (e.categoryId === c.id) e.categoryId = to; });
    }), 'Kostenstelle löschen');
}

function entryForm(vid, id) {
  const v = vehicle(vid), e = state.entries.find(x => x.id === id);
  const allowed = state.categories.filter(c => !c.unit || energyCats(v).includes(c) || c.id === e?.categoryId);
  const first = category(ui.cat) && allowed.includes(category(ui.cat)) ? ui.cat : energyCats(v)[0].id;
  const d = e ?? { categoryId: first, date: now(), cents: null, note: '', interval: 'once', spread: true, until: null, qty: null, odo: null };
  // Neue Buchung: dieselbe Preisangabe wie bei der zuletzt erfassten Tankung vorschlagen.
  const byUnit = (e?.qty ? e : entriesOf(vid).filter(x => x.qty).at(-1))?.unitPrice != null;
  const last = C.currentOdo(v, entriesOf(vid));
  const form = openSheet(e ? 'Buchung bearbeiten' : 'Kosten eintragen',
    `<label class="field">Kostenstelle<select name="cat">${options(allowed.map(c => [c.id, c.name]), d.categoryId)}</select></label>
    <label class="field" data-energy>Preisangabe<select name="mode">${options([['total', 'Gesamtbetrag'], ['unit', 'Preis pro Einheit']], byUnit ? 'unit' : 'total')}</select></label>
    <div class="two"><div data-unit>${field('Preis', 'price', `value="${asInput(d.unitPrice, 3)}" inputmode="decimal"`)}</div><div data-total>${field('Betrag in €', 'amount', `value="${d.cents == null ? '' : asInput(d.cents / 100)}" inputmode="decimal" placeholder="0,00"`)}</div>${field('Datum', 'date', `type="date" value="${d.date}"`)}</div>
    <div data-energy>${field('Menge', 'qty', `value="${asInput(d.qty)}" inputmode="decimal"`)}<p class="muted field" data-calc aria-live="polite"></p></div>
    <label class="check" data-charger><input type="checkbox" name="charger" ${d.supercharger ? 'checked' : ''}><span>Supercharger</span></label>
    <div data-once>${field('Kilometerstand (optional)', 'odo', `value="${asInput(d.odo, 0)}" inputmode="numeric" ${e?.odoCalc != null ? `placeholder="berechnet: ${nf(0).format(e.odoCalc)}"` : last != null ? `placeholder="zuletzt ${nf(0).format(last)}"` : ''}`)}<p class="muted field" data-energy>Leer lassen geht: Die Strecke wird dann aus der getankten Menge und den bekannten km-Ständen berechnet.</p></div>
    <div data-other><label class="field">Rhythmus<select name="interval">${options(Object.entries(C.INTERVALS).map(([k, x]) => [k, x.label]), d.interval)}</select></label></div>
    <div data-spread><label class="check"><input type="checkbox" name="spread" ${d.spread ? 'checked' : ''}><span>Gleichmäßig auf die Monate verteilen</span></label><p class="muted" data-hint></p></div>
    <div data-recur>${field('Letzte Zahlung (optional)', 'until', `type="date" value="${d.until ?? ''}"`)}<p class="muted">Weitere Zahlungen werden automatisch gebucht. Ändert sich der Betrag, trage hier das Datum der letzten alten Zahlung ein und lege eine neue Buchung an.</p></div>
    ${field('Notiz (optional)', 'note', `value="${esc(d.note)}" maxlength="200"`)}`,
    f => {
      const c = category(f.cat.value), energy = !!c.unit, interval = energy ? 'once' : f.interval.value, once = interval === 'once';
      const unit = energy && f.mode.value === 'unit', unitPrice = unit ? C.parseNumber(f.price.value, 3) : null;
      const amount = unit ? unitPrice : C.parseNumber(f.amount.value), odoText = once ? f.odo.value.trim() : '', qtyText = energy ? f.qty.value.trim() : '';
      if (unit && (unitPrice == null || unitPrice > 10)) return `Bitte den Preis pro ${c.unit} in Euro eingeben, zum Beispiel ${c.id === 'power' ? '0,39' : '1,759'}.`;
      if (amount == null) return 'Bitte einen gültigen Betrag eingeben, zum Beispiel 45,90.';
      if (!C.isDate(f.date.value)) return 'Bitte ein gültiges Datum wählen.';
      const qty = qtyText ? C.parseNumber(qtyText, 2) : null, odo = odoText ? C.parseNumber(odoText, 0) : null;
      if (energy && !qty) return `Bitte die Menge in ${c.unit} eingeben.`;
      if (odoText && odo == null) return 'Der Kilometerstand ist keine gültige Zahl.';
      const until = !once && f.until.value ? f.until.value : null;
      if (until && (!C.isDate(until) || until < f.date.value)) return 'Die letzte Zahlung darf nicht vor der ersten liegen.';
      const n = { id: e?.id ?? uid(), vehicleId: vid, categoryId: c.id, date: f.date.value, cents: Math.round((unit ? unitPrice * qty : amount) * 100), note: f.note.value.trim(),
        interval, spread: C.INTERVALS[interval].months > 1 && f.spread.checked, until, qty, odo, unitPrice, supercharger: c.id === 'power' && f.charger.checked };
      const x = C.odoConflict(v, entriesOf(vid), n);
      if (x) return `Der Kilometerstand passt nicht zu ${km(x.odo)} vom ${deDate(x.date)}.`;
      const ok = commit(s => { const i = s.entries.findIndex(y => y.id === n.id); i < 0 ? s.entries.push(n) : s.entries[i] = n; });
      if (ok) {
        const p = ui.period, shown = ui.tab === 'compare' || C.postings(n, p.from, p.to).length;
        setTimeout(() => toast(shown ? 'Gespeichert' : `Gespeichert. Liegt nicht im Zeitraum ${periodName(p)}.`));
      }
      return done(ok);
    },
    e && (() => confirm(e.interval === 'once' ? 'Buchung löschen?' : 'Buchung mit allen wiederkehrenden Zahlungen löschen?') && commit(s => { s.entries = s.entries.filter(x => x.id !== e.id); })),
    'Buchung löschen');
  const f = form.elements;
  const sync = ev => {
    const c = category(f.cat.value), energy = !!c.unit, n = energy ? 0 : C.INTERVALS[f.interval.value].months;
    form.querySelectorAll('[data-energy]').forEach(x => x.hidden = !energy);
    $('[data-charger]', form).hidden = c.id !== 'power';
    $('[data-once]', form).hidden = n > 0;
    $('[data-other]', form).hidden = energy; $('[data-recur]', form).hidden = !n; $('[data-spread]', form).hidden = n < 2;
    const unit = energy && f.mode.value === 'unit', qty = C.parseNumber(f.qty.value);
    $('[data-unit]', form).hidden = !unit; $('[data-total]', form).hidden = unit;
    if (energy) {
      const other = f.mode.options[1]; other.textContent = `Preis pro ${c.id === 'power' ? 'kWh' : 'Liter'}`;
      f.price.parentNode.firstChild.data = `Preis in €/${c.unit}`;
      f.price.placeholder = c.id === 'power' ? '0,39' : '1,759';
      // Beim Umschalten den schon eingegebenen Wert umrechnen.
      if (ev?.type === 'change' && ev.target === f.mode && qty) {
        const x = unit ? C.parseNumber(f.amount.value) : C.parseNumber(f.price.value, 3);
        if (x != null) unit ? f.price.value = asInput(x / qty, 3) : f.amount.value = asInput(x * qty);
      }
      const p = C.parseNumber(f.price.value, 3), t = C.parseNumber(f.amount.value);
      $('[data-calc]', form).textContent = !qty ? '' : unit ? (p == null ? '' : `Gesamtbetrag: ${eur(Math.round(p * qty * 100))}`) : t == null ? '' : `Entspricht ${nf(3).format(t / qty)} €/${c.unit}`;
      f.qty.parentNode.firstChild.data = `Menge in ${c.unit}`;
    }
    const a = C.parseNumber(f.amount.value);
    $('[data-hint]', form).textContent = n < 2 ? '' : f.spread.checked ? (a ? `Zählt mit ${eur(Math.round(a * 100 / n))} pro Monat, ${n} Monate ab dem Zahlungsmonat.` : '') : 'Zählt voll im Zahlungsmonat.';
  };
  form.addEventListener('input', sync); form.addEventListener('change', sync); sync();
}

/* ---------- Steuerung ---------- */
const route = () => { const m = location.hash.match(/^#\/v\/(.+)$/); return m ? { v: vehicle(decodeURIComponent(m[1])) } : { settings: location.hash === '#/settings' }; };
function render() {
  const r = route();
  r.v ? viewVehicle(r.v) : r.settings ? viewSettings() : viewHome();
}
const actions = {
  vehicle: d => vehicleForm(d.id),
  category: d => categoryForm(d.id),
  entry: d => entryForm(route().v.id, d.id),
  tab: d => { ui.tab = d.t; ui.cat = null; render(); },
  cat: d => { ui.cat = d.id || null; ui.tab = 'entries'; render(); scrollTo(0, 0); },
  bar: d => { ui.bar = d.k; render(); $(`[data-k="${d.k}"]`)?.focus({ preventScroll: true }); },
  mode: d => {
    const p = ui[d.p], i = C.monthIndex(p.from);
    if (d.m === p.mode) return;
    setPeriod(d.p, d.m === 'month' ? mkMonth(p.mode === 'year' && +p.from.slice(0, 4) === thisYear() ? thisMonth() : i) : d.m === 'year' ? mkYear(+p.from.slice(0, 4)) : custom(p.from, p.to));
  },
  step: d => {
    const p = ui[d.p], y = +p.from.slice(0, 4), n = p.mode === 'month' ? mkMonth(C.monthIndex(p.from) + +d.n) : mkYear(y + +d.n);
    if (C.isDate(n.from)) setPeriod(d.p, n);
  },
  backup: async () => {
    const day = now(), copy = { ...state, lastBackup: day };
    if (await exportFile(`fahrzeugkosten-${day}.json`, 'application/json', JSON.stringify(copy, null, 1)) && commit(s => { s.lastBackup = day; })) render();
  },
  csv: () => exportFile(`fahrzeugkosten-${now()}.csv`, 'text/csv', C.toCsv(state)),
  restore: () => $('#file').click(),
  update: async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return toast('Updates sind hier nicht möglich. Bitte die App neu öffnen.');
    toast('Suche nach Update …');
    try { await reg.update(); } catch { return toast('Keine Verbindung. Bitte später noch einmal versuchen.'); }
    toast(reg.installing || reg.waiting ? 'Neue Version wird geladen …' : 'Du hast die neueste Version.');
  },
};
app.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) actions[b.dataset.act](b.dataset); });
app.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'file') return restore(t);
  if (d.chg === 'preset') { if (PRESETS[t.value]) [ui.a, ui.b] = PRESETS[t.value][1](); ui.preset = t.value; return render(); }
  if (!d.chg) return;
  const p = ui[d.p];
  if (d.chg === 'month') return C.isDate(t.value + '-01') ? setPeriod(d.p, mkMonth(C.monthIndex(t.value))) : render();
  if (d.chg === 'year') return setPeriod(d.p, mkYear(+t.value));
  if (!C.isDate(t.value)) return render();
  const n = { ...p, [d.chg]: t.value };
  if (n.from > n.to) d.chg === 'from' ? n.to = n.from : n.from = n.to;
  setPeriod(d.p, n);
});
addEventListener('hashchange', () => { if (sheet.open) sheet.close(); ui.tab = 'overview'; ui.cat = ui.bar = null; render(); scrollTo(0, 0); });
// Nach längerer Pause neu zeichnen, damit Datum und automatische Buchungen stimmen.
let drawn = now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  checkUpdate();
  if (drawn === now()) return;
  drawn = now();
  if (!sheet.open) render();
});
render();
navigator.storage?.persist?.().catch(() => {});

/* ---------- Updates ---------- */
// iOS holt die App oft nur zurück, statt sie neu zu starten. Deshalb bei jeder Rückkehr nachsehen.
function checkUpdate() { navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); }
if (navigator.serviceWorker) {
  let updating = !!navigator.serviceWorker.controller;   // beim allerersten Start nicht neu laden
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating) { updating = true; return; }
    // Ein offenes Formular nicht verwerfen, sondern erst nach dem Schließen neu laden.
    sheet.open ? sheet.addEventListener('close', () => location.reload(), { once: true }) : location.reload();
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
