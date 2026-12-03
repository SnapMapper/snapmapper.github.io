// The Dashboard and Charts sheets of the Excel export.
//
// Dashboard: a dense grid of tiles, tables and charts in the spirit of the Sphere-360 data
// feedback dashboard. The charts are drawn with coloured cells, not Excel chart objects, because
// the iPad and iPhone preview (Quick Look, used by Files, Mail and Messages) draws no charts or
// pictures, only cell fills. Times are written as "m:ss" text because Quick Look misreads the
// [m]:ss number format (111:05 shows as 51:04).
//
// Chart choices follow a review of the data types (docs/excel-dashboard-research.md):
// - Procedure times are right-skewed, so durations lead with the median and the middle half of
//   cases (IQR), with mean ± SD beside them, and a spread bar (10th–90th percentile, IQR, median).
// - Stages that add up to room time: one stacked bar of mean stage times (means add up, medians
//   don't), then a table of each stage with spread bars on a shared scale.
// - Trend: cases per month as stacked columns, and median room time per month as a heat strip
//   beneath (never a second axis).
// - Each case: horizontal stacked bars, grouped by operator, in order within each operator, capped
//   per operator so low-volume operators still show.
// - Operators compared by a heat table of median stage times (stacked bars only share a baseline
//   for their first segment) and by room-time spread bars.
// - Shares (disease, sedation): one 100% stacked bar each. Counts: bars, largest first.
//
// Charts: the same figures as native Excel charts (plus a room-time histogram and a monthly
// median line), for work in Excel or Numbers. The numbers behind them are on "Chart data".
//
// The Dashboard is drawn on a grid of narrow columns: three panels of 30 columns with a
// one-column gutter. Tables span several columns per field; bars fill one cell per step.

import {
  PROCEDURES, DURATIONS, PHASES, WEEKDAYS, DISEASES, SEDATIONS, stats, monthLabel, usesLesionMarks,
} from './model.js';
import { range, colName } from './xlsx.js';

export const DASHBOARD_SHEET = 'Dashboard';
export const CHARTS_SHEET = 'Charts';
export const CHART_DATA_SHEET = 'Chart data';

const NAVY = '1F3A5F';
const INK = '262626';
const MUTED = '6B7280';
const LINE = 'BFC6D1';
const GRID = 'E3E7ED';
const TRACK = 'F1F3F6';
const HEAD_FILL = 'DCE6F2';
const TILE = 'F2F5F9';
const BAR = '4A6A9B';
const WHITE = 'FFFFFF';
const PROC_COLOR = { Affera: '3987E5', PFA: 'D95926', Cryo: '199E70', 'Focal Cryo': 'C98500' };
// Stages: distinct enough to tell apart when stacked; Ablation keeps the app's ablation amber.
const PHASE_COLOR = { arrival: '5FA8A0', prep: '7F9CC9', toAblation: '3F5F8F', ablation: 'F5A524', closing: '9E7BB5', exit: 'AAB2BF' };
const PHASE_LABEL = {
  arrival: 'Arrival: in room → on table',
  prep: 'Prep: on table → cut',
  toAblation: 'To ablation: cut → 1st ablation',
  ablation: 'Ablation: 1st → last ablation',
  closing: 'Closing: last ablation → close',
  exit: 'Exit: close → off table',
};
// Spread bars: 10th–90th percentile pale, middle half mid, median dark.
const SPREAD = { outer: 'C9D6E8', iqr: '7F9CC9', median: NAVY };
// Heat tables: one hue, five steps, light to dark; white text on the two darkest.
const HEAT = ['EEF3FA', 'CADAF0', '98B6E0', '5F8CC8', '2F5F9F'];
const SLICES = ['86CFC6', 'B9A6E0', 'F2A7B8', 'F2D08A'];
const NOT_RECORDED = 'Not recorded';
const NOT_RECORDED_COLOR = 'D9D9D9';
const PER_OPERATOR = 8; // cases per operator in the per-case chart
const MONTH_LIMIT = 12;
const MIN_FOR_SPREAD = 8;
const MIN_FOR_OPERATOR = 5;

// ---- Grid ----
const GW = 1.7; // grid column width
const PANEL = 30;
const panelCol = (i) => 1 + i * (PANEL + 1); // panels start at B, AG, BL
const WIDE = { c: 1, w: PANEL * 2 + 1 }; // panels 1 and 2 together
const P3 = { c: panelCol(2), w: PANEL };
const FULL = { c: 1, w: PANEL * 3 + 2 };
const LAST_COL = FULL.c + FULL.w; // right margin

const box = { border: 'all', borderColor: LINE };
const S = {
  title: { b: true, sz: 18, color: NAVY },
  sub: { sz: 9, color: MUTED },
  tileLabel: { sz: 8, color: MUTED, fill: TILE, h: 'center', v: 'bottom' },
  tileValue: { b: true, sz: 16, color: NAVY, fill: TILE, h: 'center', v: 'center' },
  section: { b: true, color: WHITE, fill: NAVY, indent: 1, v: 'center' },
  head: { ...box, b: true, sz: 8, fill: HEAD_FILL, h: 'center', v: 'center' },
  headLeft: { ...box, b: true, sz: 8, fill: HEAD_FILL, indent: 1, v: 'center' },
  label: { ...box, sz: 9, color: INK, indent: 1, v: 'center' },
  value: { ...box, sz: 9, color: INK, h: 'center', v: 'center' },
  chartTitle: { b: true, color: NAVY, v: 'center', border: 'bottom', borderColor: LINE },
  barLabel: { sz: 8, color: MUTED, h: 'right', v: 'center', indent: 1 },
  barValue: { sz: 8, color: INK, v: 'center', indent: 1 },
  small: { sz: 7, color: MUTED, v: 'center' },
  smallRight: { sz: 7, color: MUTED, h: 'right', v: 'center', indent: 1 },
  legend: { sz: 8, color: MUTED, v: 'center' },
  axis: { sz: 7, color: MUTED, v: 'top' },
  groupHead: { b: true, sz: 8, color: NAVY, v: 'center', border: 'bottom', borderColor: GRID },
  note: { sz: 8, i: true, color: MUTED },
};
const barCell = (color) => ({ fill: color, edges: { top: `medium ${WHITE}`, bottom: `medium ${WHITE}` } });
const tint = (hex) => {
  const n = parseInt(hex, 16);
  const mix = (v) => Math.round(v + (255 - v) * 0.55);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(mix).map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
};

// ---- Numbers ----

/** Minutes -> "66:35" (minutes and seconds), as the Sphere-360 dashboard shows times. */
function mss(min) {
  if (min == null || !Number.isFinite(min)) return null;
  const total = Math.round(min * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const fmtNum = (x) => (x == null ? null : Math.round(x) === x ? String(x) : x.toFixed(1));

function quantile(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** stats() plus the 10th, 25th, 75th and 90th percentiles. */
function spread(values) {
  const v = values.filter((x) => x != null && Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  return { ...stats(v), p10: quantile(v, 0.1), q1: quantile(v, 0.25), q3: quantile(v, 0.75), p90: quantile(v, 0.9) };
}

function meanSd(st, time) {
  if (st.mean == null) return null;
  const f = time ? mss : (x) => x.toFixed(1);
  return st.sd == null ? f(st.mean) : `${f(st.mean)} ± ${f(st.sd)}`;
}

const iqr = (sp, time) => (sp.n < 4 ? '—' : `${(time ? mss : fmtNum)(sp.q1)}–${(time ? mss : fmtNum)(sp.q3)}`);

/** A round scale maximum at or above x. */
function niceMax(x) {
  if (!(x > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(x));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= x) return Math.round(m * p * 1000) / 1000;
  return 10 * p;
}

/** Split `cells` bar cells between segments in proportion (largest remainder), keeping order. */
function allocate(values, cells) {
  const total = values.reduce((a, b) => a + (b > 0 ? b : 0), 0);
  if (!total || !cells) return values.map(() => 0);
  const exact = values.map((v) => (v > 0 ? (v / total) * cells : 0));
  const out = exact.map(Math.floor);
  let left = cells - out.reduce((a, b) => a + b, 0);
  exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r)
    .forEach(({ i }) => { if (left > 0 && values[i] > 0) { out[i] += 1; left -= 1; } });
  return out;
}

const heatBin = (v, lo, hi) => (v == null ? null : hi > lo ? Math.min(4, Math.floor(((v - lo) / (hi - lo)) * 5)) : 2);

const codeOrder = (a, b) => (a === NOT_RECORDED) - (b === NOT_RECORDED)
  || (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0)
  || a.localeCompare(b);

function countBy(rows, key, order, keepEmpty = false) {
  const counts = new Map();
  for (const s of rows) {
    const k = key(s) ?? NOT_RECORDED;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const keys = order ? order.filter((k) => keepEmpty || counts.has(k)) : [...counts.keys()].sort(codeOrder);
  if (counts.has(NOT_RECORDED) && !keys.includes(NOT_RECORDED)) keys.push(NOT_RECORDED);
  return { keys, values: keys.map((k) => counts.get(k) ?? 0) };
}

/** Largest first, "Not recorded" last. */
function byCount(c) {
  const pairs = c.keys.map((k, i) => [k, c.values[i]])
    .sort((a, b) => (a[0] === NOT_RECORDED) - (b[0] === NOT_RECORDED) || b[1] - a[1] || codeOrder(a[0], b[0]));
  return { keys: pairs.map((p) => p[0]), values: pairs.map((p) => p[1]) };
}

const MEASURES = [
  ...DURATIONS.map((d) => ({ name: d.name, value: (s) => s.durations[d.key], time: true })),
  { name: 'Mapping time', value: (s) => s.mappingMinutes, time: true },
  { name: 'Fluoroscopy time', value: (s) => s.fluoroMinutes, time: true },
  { name: 'Lesions (Affera)', value: (s) => s.lesionTotal },
  { name: 'Affera ablation time', value: (s) => s.afferaAblationMinutes, time: true },
  { name: 'Ablations tapped', value: (s) => (usesLesionMarks(s.case.procedure) ? null : s.ablationCount) },
];

const BEST = [
  { name: 'Fastest room time', value: (s) => s.durations.roomTime, time: true },
  { name: 'Fastest procedure time', value: (s) => s.durations.procedureTime, time: true },
  { name: 'Shortest LA dwell', value: (s) => s.durations.laDwell, time: true },
  { name: 'Lowest fluoroscopy time', value: (s) => s.fluoroMinutes, time: true },
  { name: 'Fewest lesions (Affera)', value: (s) => s.lesionTotal },
];

// ---- Figures shared by both sheets ----

function figures(sums) {
  const ended = sums.filter((s) => s.case.status === 'ended');
  const months = [...new Set(ended.map((s) => s.when.month))].sort();
  const procs = PROCEDURES.filter((p) => ended.some((s) => s.case.procedure === p));
  const opKey = (s) => s.case.operator ?? NOT_RECORDED;
  const ops = byCount(countBy(ended, (s) => s.case.operator));
  const opRows = (op) => ended.filter((s) => opKey(s) === op);
  const byProc = procs.map((p) => ({ p, rows: ended.filter((s) => s.case.procedure === p) }));
  const monthRows = (mo) => ended.filter((s) => s.when.month === mo);
  const roomOf = (s) => s.durations.roomTime;
  const phaseTotal = (s) => PHASES.reduce((a, ph) => a + (s.phases[ph.key] > 0 ? s.phases[ph.key] : 0), 0);
  const groups = [...ops.keys].sort(codeOrder).map((op) => ({ op, cases: opRows(op).slice(-PER_OPERATOR) }))
    .filter((g) => g.cases.some((s) => phaseTotal(s) > 0));
  return {
    ended,
    months,
    procs,
    monthly: months.map((mo) => procs.map((p) => monthRows(mo).filter((s) => s.case.procedure === p).length)),
    monthRoom: months.map((mo) => spread(monthRows(mo).map(roomOf))),
    stageSpreads: PHASES.map((ph) => spread(ended.map((s) => s.phases[ph.key]))),
    groups,
    phaseTotal,
    ops,
    opStageMedians: ops.keys.map((op) => PHASES.map((ph) => spread(opRows(op).map((s) => s.phases[ph.key])).median)),
    opRoom: ops.keys.map((op) => spread(opRows(op).map(roomOf))),
    sites: byCount(countBy(ended, (s) => s.case.site)),
    weekdays: countBy(ended, (s) => s.when.weekday, WEEKDAYS.filter((d, i) => i < 5 || ended.some((s) => s.when.weekday === d)), true),
    disease: countBy(ended, (s) => s.case.disease, DISEASES),
    sedation: countBy(ended, (s) => s.case.sedation, SEDATIONS),
    byProc,
    procRoom: byProc.map((x) => spread(x.rows.map(roomOf))),
    roomTimes: ended.map(roomOf).filter((x) => x != null && x >= 0),
  };
}

// ---- Dashboard (cell-drawn) ----

function dashboardSheet(f) {
  const { ended, months } = f;
  const cells = new Map(); // "r:c" -> { r, c, v, style }; later writes merge into earlier ones
  const merges = [];
  const heights = { 0: 28, 1: 16, 3: 20, 4: 30 };
  const put = (r, c, v, style) => {
    const key = `${r}:${c}`;
    const prev = cells.get(key);
    if (!prev) { cells.set(key, { r, c, v, style }); return; }
    if (v != null) prev.v = v;
    prev.style = { ...prev.style, ...style, edges: { ...prev.style?.edges, ...style?.edges } };
  };
  /** One value across columns [c1, c2), merged, every cell styled so borders and fills draw. */
  const span = (r, c1, c2, v, style) => {
    if (c2 <= c1) return;
    for (let c = c1; c < c2; c += 1) put(r, c, c === c1 ? v : null, style);
    if (c2 - c1 > 1) merges.push(`${colName(c1)}${r + 1}:${colName(c2 - 1)}${r + 1}`);
  };
  const setHeight = (r, h) => { heights[r] = Math.max(heights[r] ?? 0, h); };

  /**
   * A spread bar in cells [c0, c0 + w) on a scale of 0..max: 10th–90th percentile pale, middle
   * half darker, the median cell darkest. Empty cells show a faint track.
   */
  const spreadBar = (r, c0, w, sp, max) => {
    const u = max / w;
    const medCell = Math.min(w - 1, Math.max(0, Math.floor(sp.median / u)));
    for (let i = 0; i < w; i += 1) {
      const m = (i + 0.5) * u;
      let color = TRACK;
      if (i === medCell) color = SPREAD.median;
      else if (m >= sp.q1 && m <= sp.q3) color = SPREAD.iqr;
      else if (m >= sp.p10 && m <= sp.p90) color = SPREAD.outer;
      put(r, c0 + i, null, barCell(color));
    }
  };

  /** A table at column c0 of width w: navy title bar, header row, rows. Returns the next free row. */
  const table = (r, c0, w, title, columns, rows) => {
    span(r, c0, c0 + w, title, S.section);
    let c = c0;
    for (const col of columns) {
      span(r + 1, c, c + col.w, col.head, c === c0 ? S.headLeft : S.head);
      c += col.w;
    }
    if (!rows.length) {
      span(r + 2, c0, c0 + w, 'Nothing to show yet.', S.note);
      return r + 3;
    }
    rows.forEach((row, i) => {
      const rr = r + 2 + i;
      let cc = c0;
      columns.forEach((col, j) => {
        if (col.spread) {
          if (row.spread) spreadBar(rr, cc, col.w, row.spread.sp, row.spread.max);
          else span(rr, cc, cc + col.w, `fewer than ${row.spreadMin ?? MIN_FOR_SPREAD} cases`, { ...S.small, h: 'center' });
          put(rr, cc, null, { edges: { left: `thin ${LINE}` } });
          put(rr, cc + col.w - 1, null, { edges: { right: `thin ${LINE}` } });
        } else {
          let from = cc;
          // A colour key: one filled cell before the label (Quick Look draws fills, not coloured edges).
          if (j === 0 && row.accent) {
            put(rr, cc, null, { ...box, fill: row.accent });
            from += 1;
          }
          const heat = row.heat?.[j];
          const style = j === 0 ? S.label
            : heat != null ? { ...S.value, fill: HEAT[heat], color: heat >= 3 ? WHITE : INK } : S.value;
          span(rr, from, cc + col.w, row.cells[j], style);
        }
        cc += col.w;
      });
    });
    return r + 2 + rows.length;
  };

  /** A legend: a colour square and a name per entry, wrapping within the width. Returns the next free row. */
  const legend = (r, c0, w, entries) => {
    let c = c0;
    for (const e of entries) {
      const ew = Math.ceil(e.name.length * 0.55) + 2;
      if (c + ew > c0 + w && c > c0) { r += 1; c = c0; }
      put(r, c, null, barCell(e.color));
      span(r, c + 1, Math.min(c + ew, c0 + w), e.name, S.legend);
      c += ew;
    }
    return r + 1;
  };

  const spreadLegend = (r, c0, w) => legend(r, c0, w, [
    { name: '10th–90th percentile', color: SPREAD.outer },
    { name: 'Middle half (IQR)', color: SPREAD.iqr },
    { name: 'Median', color: SPREAD.median },
  ]);

  /**
   * Horizontal bars at column c0, width w: label, bar of filled cells, value text.
   * items: [{ label, segments: [{ value, color }], text }]. A single-colour bar's last cell is
   * drawn in a lighter tint when the bar ends half way through it. Returns the next free row.
   */
  const hbars = (r, c0, w, title, items, { legendEntries, max } = {}) => {
    const LABEL = 8;
    const VALUE = 5;
    const BAR_W = w - LABEL - VALUE;
    span(r, c0, c0 + w, title, S.chartTitle);
    r += 1;
    if (!items.length) {
      span(r, c0, c0 + w, 'Nothing to show yet.', S.note);
      return r + 2;
    }
    const top = max ?? Math.max(...items.map((it) => it.segments.reduce((a, sg) => a + (sg.value > 0 ? sg.value : 0), 0)), 0);
    for (const it of items) {
      span(r, c0, c0 + LABEL, it.label, S.barLabel);
      const values = it.segments.map((sg) => sg.value ?? 0);
      const total = values.reduce((a, b) => a + (b > 0 ? b : 0), 0);
      const exact = top > 0 ? (total / top) * BAR_W : 0;
      let c = c0 + LABEL;
      if (it.segments.length === 1) {
        const full = Math.floor(exact);
        for (let j = 0; j < full; j += 1) put(r, c + j, null, barCell(it.segments[0].color));
        if (exact - full >= 0.5 || (total > 0 && full === 0)) put(r, c + full, null, barCell(tint(it.segments[0].color)));
      } else {
        const n = total > 0 ? Math.max(1, Math.round(exact)) : 0;
        allocate(values, n).forEach((k, i) => {
          for (let j = 0; j < k; j += 1) {
            put(r, c + j, null, { ...barCell(it.segments[i].color), edges: { top: `medium ${WHITE}`, bottom: `medium ${WHITE}`, ...(j === k - 1 ? { right: `thin ${WHITE}` } : {}) } });
          }
          c += k;
        });
      }
      span(r, c0 + LABEL + BAR_W, c0 + w, it.text, S.barValue);
      r += 1;
    }
    if (legendEntries) r = legend(r, c0 + LABEL, w - LABEL, legendEntries);
    return r + 1;
  };

  /** A 100% stacked bar of shares, percentages beneath each segment, then a legend. */
  const shareBar = (r, c0, w, title, c) => {
    span(r, c0, c0 + w, title, S.chartTitle);
    r += 1;
    const total = c.values.reduce((a, b) => a + b, 0);
    if (!total) { span(r, c0, c0 + w, 'Nothing to show yet.', S.note); return r + 2; }
    const colors = c.keys.map((k, i) => (k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length]));
    const parts = allocate(c.values, w);
    let cc = c0;
    parts.forEach((k, i) => {
      for (let j = 0; j < k; j += 1) put(r, cc + j, null, { ...barCell(colors[i]), edges: { top: `medium ${WHITE}`, bottom: `medium ${WHITE}`, ...(j === k - 1 ? { right: `medium ${WHITE}` } : {}) } });
      if (k >= 3) span(r + 1, cc, cc + k, `${Math.round((c.values[i] / total) * 100)}%`, S.small);
      cc += k;
    });
    setHeight(r, 18);
    return legend(r + 2, c0, w, c.keys.map((k, i) => ({ name: `${k} ${c.values[i]}`, color: colors[i] }))) + 1;
  };

  // ---- Title and tiles ----
  span(0, FULL.c, FULL.c + FULL.w, 'Snap Mapper · Case dashboard', S.title);
  span(1, FULL.c, FULL.c + FULL.w, ended.length
    ? `${ended.length} ended case${ended.length === 1 ? '' : 's'} · ${monthLabel(months[0])}${months.length > 1 ? ` to ${monthLabel(months.at(-1))}` : ''}`
      + ' · Anonymised: weekday and month only · Times in m:ss (minutes:seconds)'
    : 'No ended cases yet. Figures appear here once cases are ended.', S.sub);
  const codes = (key) => new Set(ended.map((s) => s.case[key]).filter(Boolean)).size;
  const reg = ended.filter((s) => s.case.registrySubmitted != null);
  const room = spread(ended.map((s) => s.durations.roomTime));
  const tiles = [
    { label: 'Ended cases', value: ended.length, accent: NAVY },
    ...PROCEDURES.map((p) => ({ label: p, value: ended.filter((s) => s.case.procedure === p).length, accent: PROC_COLOR[p] })),
    { label: 'Operators', value: codes('operator') },
    { label: 'Sites', value: codes('site') },
    { label: 'Median room time', value: mss(room.median) ?? '—', accent: NAVY },
    { label: 'Registry submitted', value: reg.length ? `${Math.round((reg.filter((s) => s.case.registrySubmitted).length / reg.length) * 100)}%` : '—' },
  ];
  const tileW = PANEL / 3;
  tiles.forEach((t, i) => {
    const c = panelCol(Math.floor(i / 3)) + (i % 3) * tileW;
    span(3, c, c + tileW, t.label, t.accent ? { ...S.tileLabel, border: 'top', borderStyle: 'thick', borderColor: t.accent } : S.tileLabel);
    span(4, c, c + tileW, t.value, S.tileValue);
  });

  // ---- Band 1: Key figures (wide) | Best so far ----
  let row = 6;
  const keyRows = MEASURES.map((m) => ({ m, sp: spread(ended.map(m.value)) })).filter((x) => x.sp.n).map(({ m, sp }) => ({
    cells: [m.name, sp.n, (m.time ? mss : fmtNum)(sp.median), iqr(sp, m.time), meanSd(sp, m.time)],
    spread: sp.n >= MIN_FOR_SPREAD ? { sp, max: niceMax(sp.p90 * 1.05) } : null,
  }));
  let endL = table(row, WIDE.c, WIDE.w, 'Key figures', [
    { head: 'Measure', w: 13 }, { head: 'Cases', w: 4 }, { head: 'Median', w: 6 },
    { head: 'Middle half (IQR)', w: 11 }, { head: 'Mean ± SD', w: 11 }, { head: 'Spread (each row from 0)', w: 16, spread: true },
  ], keyRows);
  if (keyRows.some((x) => x.spread)) endL = spreadLegend(endL, WIDE.c + 34, WIDE.w - 34);

  const bestRows = BEST.map((b) => ({ b, st: stats(ended.map(b.value)) })).filter((x) => x.st.n)
    .map(({ b, st }) => ({ cells: [b.name, b.time ? mss(st.min) : st.min] }));
  const endR = table(row, P3.c, P3.w, 'Best so far', [{ head: 'Measure', w: 20 }, { head: 'Value', w: 10 }], bestRows);
  row = Math.max(endL, endR) + 1;

  // ---- Band 2: Case stages (wide) | By procedure type ----
  let endS = row;
  if (ended.length) {
    const means = f.stageSpreads.map((sp) => sp.mean);
    const meanTotal = means.reduce((a, b) => a + (b ?? 0), 0);
    endS = hbars(row, WIDE.c, WIDE.w, 'Case stages: how the average case splits (mean minutes, which add up to the mean room time)', [{
      label: 'Average case',
      segments: PHASES.map((ph, i) => ({ value: means[i], color: PHASE_COLOR[ph.key] })),
      text: mss(meanTotal),
    }], { legendEntries: PHASES.map((ph, i) => ({ name: `${ph.name} ${mss(means[i]) ?? '—'}`, color: PHASE_COLOR[ph.key] })) });
    setHeight(row + 1, 20);
    const stageMax = niceMax(Math.max(...f.stageSpreads.map((sp) => sp.p90 ?? 0)) * 1.05);
    endS = table(endS, WIDE.c, WIDE.w, 'Each stage (shared scale)', [
      { head: 'Stage', w: 17 }, { head: 'Median', w: 6 }, { head: 'Middle half (IQR)', w: 11 },
      { head: 'Mean ± SD', w: 11 }, { head: `Spread (0 to ${stageMax} min)`, w: 16, spread: true },
    ], PHASES.map((ph, i) => ({ ph, sp: f.stageSpreads[i] })).filter((x) => x.sp.n).map(({ ph, sp }) => ({
      accent: PHASE_COLOR[ph.key],
      cells: [PHASE_LABEL[ph.key], mss(sp.median), iqr(sp, true), meanSd(sp, true)],
      spread: sp.n >= MIN_FOR_SPREAD ? { sp, max: stageMax } : null,
    })));
  }
  let endP = table(row, P3.c, P3.w, 'By procedure type (medians)', [
    { head: 'Procedure', w: 9 }, { head: 'Cases', w: 4 }, { head: 'Room time', w: 6 }, { head: 'LA dwell', w: 6 }, { head: 'Fluoro', w: 5 },
  ], f.byProc.map(({ p, rows }) => ({
    accent: PROC_COLOR[p],
    cells: [p, rows.length,
      mss(spread(rows.map((s) => s.durations.roomTime)).median),
      mss(spread(rows.map((s) => s.durations.laDwell)).median),
      mss(spread(rows.map((s) => s.fluoroMinutes)).median)],
  })));
  if (f.byProc.length) {
    const procMax = niceMax(Math.max(...f.procRoom.map((sp) => sp.p90 ?? 0)) * 1.05);
    endP = table(endP + 1, P3.c, P3.w, `Room time by procedure type (0 to ${procMax} min)`, [
      { head: 'Procedure', w: 8 }, { head: 'Spread', w: 13, spread: true }, { head: 'Median (n)', w: 9 },
    ], f.byProc.map((x, i) => ({
      accent: PROC_COLOR[x.p],
      cells: [x.p, null, `${mss(f.procRoom[i].median) ?? '—'} (${x.rows.length})`],
      spread: f.procRoom[i].n >= MIN_FOR_OPERATOR ? { sp: f.procRoom[i], max: procMax } : null,
      spreadMin: MIN_FOR_OPERATOR,
    })));
  }
  row = Math.max(endS, endP) + 1;

  // ---- Band 3: Cases per month with median room time strip (wide) | Disease, sedation ----
  let endM = row;
  if (ended.length) endM = monthChart(row);
  let endD = shareBar(row, P3.c, P3.w, 'Disease treated', f.disease);
  endD = shareBar(endD, P3.c, P3.w, 'Sedation', f.sedation);
  row = Math.max(endM, endD) + 1;

  // ---- Band 4 (full width): each case's stages, grouped by operator ----
  if (f.groups.length) row = perCaseChart(row) + 1;

  // ---- Band 5: Cases by operator | median stage times by operator | room time by operator ----
  const countItems = (c) => c.keys.map((k, i) => ({ label: k, segments: [{ value: c.values[i], color: BAR }], text: String(c.values[i]) }));
  const e0 = hbars(row, panelCol(0), PANEL, 'Cases by operator', countItems(f.ops));
  const lo = PHASES.map((ph, j) => Math.min(...f.opStageMedians.map((m) => m[j] ?? Infinity)));
  const hi = PHASES.map((ph, j) => Math.max(...f.opStageMedians.map((m) => m[j] ?? -Infinity)));
  let e1 = table(row, panelCol(1), PANEL, 'Median stage times by operator', [
    // Fits the panel's 30 columns: 4 for the operator code, 4 for each stage, 6 for "To ablation".
    { head: 'Operator', w: 4 }, ...PHASES.map((ph) => ({ head: ph.name, w: ph.key === 'toAblation' ? 6 : 4 })),
  ], f.ops.keys.map((op, i) => ({
    cells: [op, ...f.opStageMedians[i].map(mss)],
    heat: [null, ...f.opStageMedians[i].map((v, j) => heatBin(v, lo[j], hi[j]))],
  })));
  if (f.ops.keys.length) {
    e1 = legend(e1, panelCol(1), PANEL, [{ name: 'Shorter', color: HEAT[0] }, { name: 'Longer (compared within each stage)', color: HEAT[4] }]);
  }
  const opMax = niceMax(Math.max(0, ...f.opRoom.map((sp) => sp.p90 ?? 0)) * 1.05);
  const opOrder = f.ops.keys.map((op, i) => ({ op, sp: f.opRoom[i] })).sort((a, b) => (a.sp.median ?? Infinity) - (b.sp.median ?? Infinity));
  const e2 = table(row, P3.c, P3.w, `Room time by operator (0 to ${opMax} min)`, [
    { head: 'Operator', w: 6 }, { head: 'Spread', w: 15, spread: true }, { head: 'Median (n)', w: 9 },
  ], opOrder.map(({ op, sp }) => ({
    cells: [op, null, sp.median == null ? '—' : `${mss(sp.median)} (${sp.n})`],
    spread: sp.n >= MIN_FOR_OPERATOR ? { sp, max: opMax } : null,
    spreadMin: MIN_FOR_OPERATOR,
  })));
  row = Math.max(e0, e1 + 1, e2 + 1) + 1;

  // ---- Band 6: Cases by site | by weekday | how to read ----
  const g0 = hbars(row, panelCol(0), PANEL, 'Cases by site', countItems(f.sites));
  const g1 = hbars(row, panelCol(1), PANEL, 'Cases by weekday', countItems(f.weekdays));
  let g2 = row;
  span(g2, P3.c, P3.c + P3.w, 'How to read this sheet', S.chartTitle);
  g2 += 1;
  for (const line of [
    'Median: the middle case; less pulled by a few long cases than the mean.',
    'Middle half (IQR): the range of the middle 50% of cases.',
    'Spread bars: pale 10th–90th percentile, darker middle half, darkest median.',
    `Spread bars need ${MIN_FOR_SPREAD} cases (${MIN_FOR_OPERATOR} per operator or type).`,
    'Charts here are coloured cells, so they show in every viewer.',
    'Excel charts of the same figures are on the Charts sheet.',
  ]) {
    span(g2, P3.c, P3.c + P3.w, line, S.small);
    g2 += 1;
  }
  row = Math.max(g0, g1, g2);

  /** Cases per month: stacked columns by procedure type, median room time strip beneath. */
  function monthChart(r0) {
    const shown = months.slice(-MONTH_LIMIT);
    const idx = shown.map((mo) => months.indexOf(mo));
    span(r0, WIDE.c, WIDE.c + WIDE.w, `Cases per month by procedure type${months.length > MONTH_LIMIT ? ` (latest ${MONTH_LIMIT})` : ''}`, S.chartTitle);
    const AXIS = 3;
    const plotC = WIDE.c + AXIS;
    const plotW = WIDE.w - AXIS;
    const slot = Math.floor(plotW / shown.length);
    const barW = Math.max(2, Math.min(8, slot - 2));
    const totals = idx.map((i) => f.monthly[i].reduce((a, b) => a + b, 0));
    const top = niceMax(Math.max(...totals) * 1.15);
    const ROWS = 12;
    const unit = top / ROWS;
    const first = r0 + 2; // one row for value labels above the tallest column
    for (let k = -1; k < ROWS; k += 1) setHeight(first + k, 10);
    for (const t of Number.isInteger(top / 2) ? [top, top / 2] : [top]) {
      const k = Math.round((top - t) / unit);
      span(first + k, WIDE.c, plotC, fmtNum(t), { ...S.axis, h: 'right' });
      for (let c = plotC; c < plotC + plotW; c += 1) put(first + k, c, null, { edges: { top: `thin ${GRID}` } });
    }
    for (let c = plotC; c < plotC + plotW; c += 1) put(first + ROWS - 1, c, null, { edges: { bottom: `thin ${LINE}` } });
    shown.forEach((mo, m) => {
      const counts = f.monthly[idx[m]];
      const c0 = plotC + m * slot + Math.floor((slot - barW) / 2);
      let acc = 0;
      const bounds = counts.map((n, i) => { acc += n; return { to: acc, color: PROC_COLOR[f.procs[i]] }; });
      let topRow = ROWS;
      for (let k = 0; k < ROWS; k += 1) {
        const mid = top - (k + 0.5) * unit;
        if (mid >= acc) continue;
        topRow = Math.min(topRow, k);
        const color = bounds.find((b) => mid < b.to).color;
        for (let j = 0; j < barW; j += 1) put(first + k, c0 + j, null, { fill: color });
      }
      span(first + topRow - 1, plotC + m * slot, plotC + (m + 1) * slot, String(totals[m]), { ...S.small, h: 'center', v: 'bottom' });
      span(first + ROWS, plotC + m * slot, plotC + (m + 1) * slot, monthLabel(mo).replace(' 20', ' '), { ...S.small, h: 'center' });
    });
    let r = first + ROWS + 1;
    // Median room time per month (3+ months): a heat strip under the columns.
    if (shown.length >= 3) {
      const rooms = idx.map((i) => f.monthRoom[i]);
      const vals = rooms.filter((sp) => sp.n >= MIN_FOR_OPERATOR).map((sp) => sp.median);
      const lo2 = Math.min(...vals);
      const hi2 = Math.max(...vals);
      span(r, plotC, plotC + plotW, `Median room time per month (darker = longer; pale = fewer than ${MIN_FOR_OPERATOR} cases)`, S.small);
      r += 1;
      setHeight(r, 18);
      shown.forEach((mo, m) => {
        const sp = rooms[m];
        const reliable = sp.n >= MIN_FOR_OPERATOR;
        const bin = reliable ? heatBin(sp.median, lo2, hi2) : null;
        span(r, plotC + m * slot, plotC + (m + 1) * slot - 1, mss(sp.median) ?? '—', {
          sz: 8, h: 'center', v: 'center', fill: bin == null ? TRACK : HEAT[bin], color: bin != null && bin >= 3 ? WHITE : (reliable ? INK : MUTED),
        });
      });
      r += 1;
    }
    return legend(r, plotC, plotW, f.procs.map((p) => ({ name: p, color: PROC_COLOR[p] }))) + 1;
  }

  /** Each case's stages as a horizontal stacked bar, grouped by operator. */
  function perCaseChart(r0) {
    const LABEL = 8;
    const VALUE = 6;
    const BAR_W = FULL.w - LABEL - VALUE;
    span(r0, FULL.c, FULL.c + FULL.w, `Stage times per case, grouped by operator (latest ${PER_OPERATOR} per operator, oldest first)`, S.chartTitle);
    const top = niceMax(Math.max(...f.groups.flatMap((g) => g.cases.map(f.phaseTotal))) * 1.02);
    let r = r0 + 1;
    for (const g of f.groups) {
      const opSp = spread(ended.filter((s) => (s.case.operator ?? NOT_RECORDED) === g.op).map((s) => s.durations.roomTime));
      span(r, FULL.c, FULL.c + FULL.w, `${g.op} · ${opSp.n} case${opSp.n === 1 ? '' : 's'} · median room time ${mss(opSp.median) ?? '—'}`, S.groupHead);
      setHeight(r, 14);
      r += 1;
      for (const s of g.cases) {
        setHeight(r, 9);
        span(r, FULL.c, FULL.c + LABEL, `${s.when.weekday} ${monthLabel(s.when.month).slice(0, 3)}`, S.smallRight);
        const values = PHASES.map((ph) => (s.phases[ph.key] > 0 ? s.phases[ph.key] : 0));
        const total = values.reduce((a, b) => a + b, 0);
        const n = total > 0 ? Math.max(1, Math.round((total / top) * BAR_W)) : 0;
        let c = FULL.c + LABEL;
        allocate(values, n).forEach((k, i) => {
          for (let j = 0; j < k; j += 1) {
            put(r, c + j, null, { fill: PHASE_COLOR[PHASES[i].key], edges: j === k - 1 ? { right: `thin ${WHITE}` } : undefined });
          }
          c += k;
        });
        span(r, FULL.c + LABEL + BAR_W, FULL.c + FULL.w, mss(total) ?? '—', S.small);
        r += 1;
      }
    }
    // Axis: tick labels under the bars.
    const step = niceMax(top / 6);
    for (let t = 0; t <= top + 1e-9; t += step) {
      const c = FULL.c + LABEL + Math.round((t / top) * BAR_W);
      span(r, c, Math.min(c + 3, FULL.c + FULL.w), fmtNum(t), S.axis);
    }
    for (let c = FULL.c + LABEL; c < FULL.c + LABEL + BAR_W; c += 1) put(r, c, null, { edges: { top: `thin ${LINE}` } });
    span(r, FULL.c, FULL.c + LABEL, 'minutes', S.smallRight);
    r += 1;
    return legend(r, FULL.c + LABEL, BAR_W, PHASES.map((ph) => ({ name: ph.name, color: PHASE_COLOR[ph.key] })));
  }

  const widths = { 0: 1.5, [LAST_COL]: 1.5 };
  for (let col = FULL.c; col < LAST_COL; col += 1) widths[col] = GW;
  for (let r = 6; r < row; r += 1) heights[r] ??= 15;
  return {
    name: DASHBOARD_SHEET, cells: [...cells.values()], merges, heights, widths, gridlines: false, tabColor: NAVY, fitWidth: true,
  };
}

// ---- Charts (native Excel charts) and Chart data ----

function chartSheets(f) {
  const data = [];
  const dput = (r, c, v, style) => data.push({ r, c, v, style });
  dput(0, 0, 'Numbers behind the charts on the Charts sheet (times in minutes).', S.note);
  let dr = 2;
  const block = (title, headers, keys, columns, fmt = 'General') => {
    dput(dr, 0, title, { b: true, color: NAVY });
    headers.forEach((t, i) => dput(dr + 1, i, t, i ? S.head : S.headLeft));
    keys.forEach((k, j) => {
      dput(dr + 2 + j, 0, k, S.label);
      columns.forEach((col, i) => dput(dr + 2 + j, 1 + i, col[j], { ...S.value, numFmt: fmt }));
    });
    const first = dr + 2;
    const last = dr + 1 + Math.max(keys.length, 1);
    const out = {
      categories: { ref: range(CHART_DATA_SHEET, first, 0, last, 0), values: keys },
      series: columns.map((col, i) => ({
        name: headers[1 + i], nameRef: range(CHART_DATA_SHEET, dr + 1, 1 + i), ref: range(CHART_DATA_SHEET, first, 1 + i, last, 1 + i), values: col,
      })),
    };
    dr = last + 2;
    return out;
  };

  const cells = [
    { r: 0, c: 1, v: 'Snap Mapper · Charts', style: S.title },
    { r: 1, c: 1, v: 'Excel charts of the dashboard figures. The iPad and iPhone preview doesn’t draw these; the Dashboard sheet shows the same figures as coloured bars.', style: S.sub },
  ];
  const charts = [];
  const third = (i) => [1 + i * 6, 7 + i * 6];
  const H = 18;
  const place = (slot, [c1, c2]) => ({ from: [c1, 3 + slot * (H + 1)], to: [c2, 3 + slot * (H + 1) + H] });
  const phaseSeries = (b) => b.series.map((s, i) => ({ ...s, color: PHASE_COLOR[PHASES[i].key] }));

  if (f.ended.length) {
    // Row 0: volume, trend and distribution.
    const monthly = block('Cases per month', ['Month', ...f.procs], f.months.map(monthLabel), f.procs.map((p, i) => f.monthly.map((m) => m[i])));
    charts.push({ type: 'col', stacked: true, title: 'Cases per month', legend: true, ...place(0, third(0)), ...monthly,
      series: monthly.series.map((s, i) => ({ ...s, color: PROC_COLOR[f.procs[i]] })) });
    const trend = block('Median room time per month', ['Month', 'Median room time (min)'], f.months.map(monthLabel), [f.monthRoom.map((sp) => sp.median)], '0.0');
    charts.push({ type: 'line', title: 'Median room time per month (min)', labels: true, numFmt: '0', ...place(0, third(1)), ...trend,
      series: [{ ...trend.series[0], color: NAVY }] });
    const lo = f.roomTimes.length ? Math.floor(Math.min(...f.roomTimes) / 10) * 10 : 0;
    const hi = f.roomTimes.length ? Math.floor(Math.max(...f.roomTimes) / 10) * 10 + 10 : 0;
    const bins = [];
    for (let b = lo; b < hi; b += 10) bins.push(b);
    const hist = block('Room time distribution', ['Room time (min)', 'Cases'], bins.map((b) => `${b}–${b + 10}`),
      [bins.map((b) => f.roomTimes.filter((x) => x >= b && x < b + 10).length)]);
    charts.push({ type: 'col', title: 'Room time distribution (cases per 10 min)', labels: true, numFmt: '0', gap: 8, small: true, ...place(0, third(2)), ...hist,
      series: [{ ...hist.series[0], color: BAR }] });

    // Row 1: stages per case and per operator.
    const recent = f.groups.flatMap((g) => g.cases);
    const perCase = block('Stage times per case', ['Case', ...PHASES.map((ph) => ph.name)],
      recent.map((s) => `${s.case.operator ?? '—'} · ${s.when.weekday} ${monthLabel(s.when.month).slice(0, 3)}`),
      PHASES.map((ph) => recent.map((s) => s.phases[ph.key])), '0.0');
    charts.push({ type: 'bar', stacked: true, title: `Stage times per case, by operator (min, latest ${PER_OPERATOR} each)`, legend: true, small: true, numFmt: '0',
      from: [1, 3 + (H + 1)], to: [13, 3 + (H + 1) + H], ...perCase, series: phaseSeries(perCase), gap: 30 });
    const byOp = block('Median stage times by operator', ['Operator', ...PHASES.map((ph) => ph.name)], f.ops.keys,
      PHASES.map((ph, j) => f.opStageMedians.map((m) => m[j])), '0.0');
    charts.push({ type: 'bar', stacked: true, title: 'Median stage times by operator (min)', legend: true, numFmt: '0', ...place(1, third(2)), ...byOp, series: phaseSeries(byOp) });

    // Row 2: stages and procedure types.
    const stages = block('Average time per stage', ['Stage', 'Mean (min)'], PHASES.map((ph) => ph.name), [f.stageSpreads.map((sp) => sp.mean)], '0.0');
    charts.push({ type: 'bar', title: 'Average time per stage (min)', labels: true, numFmt: '0.0', ...place(2, third(0)), ...stages,
      series: [{ ...stages.series[0], color: '6B788B', pointColors: PHASES.map((ph) => PHASE_COLOR[ph.key]) }] });
    const room = block('Median room time by procedure type', ['Procedure', 'Median room time (min)'], f.byProc.map((x) => x.p), [f.procRoom.map((sp) => sp.median)], '0.0');
    charts.push({ type: 'bar', title: 'Median room time by procedure type (min)', labels: true, numFmt: '0', ...place(2, third(1)), ...room,
      series: [{ ...room.series[0], color: NAVY, pointColors: f.byProc.map((x) => PROC_COLOR[x.p]) }] });
    const counted = (title, c, slot, col) => {
      const b = block(title, [title.replace('Cases by ', '').replace(/^./, (ch) => ch.toUpperCase()), 'Cases'], c.keys, [c.values]);
      charts.push({ type: 'bar', title, labels: true, numFmt: '0', ...place(slot, third(col)), ...b, series: [{ ...b.series[0], color: BAR }] });
    };
    counted('Cases by operator', f.ops, 2, 2);

    // Row 3: counts and shares.
    counted('Cases by site', f.sites, 3, 0);
    const wd = block('Cases by weekday', ['Weekday', 'Cases'], f.weekdays.keys, [f.weekdays.values]);
    charts.push({ type: 'col', title: 'Cases by weekday', labels: true, numFmt: '0', ...place(3, third(1)), ...wd, series: [{ ...wd.series[0], color: BAR }] });
    const doughnut = (title, c, slot, col) => {
      const b = block(title, [title, 'Cases'], c.keys, [c.values]);
      charts.push({ type: 'doughnut', title, legend: true, ...place(slot, third(col)), ...b,
        series: [{ ...b.series[0], pointColors: c.keys.map((k, i) => (k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length])) }] });
    };
    doughnut('Disease treated', f.disease, 3, 2);
    doughnut('Sedation', f.sedation, 4, 0);
  } else {
    cells.push({ r: 3, c: 1, v: 'No ended cases yet.', style: S.note });
  }

  const widths = { 0: 2, 19: 2 };
  for (let c = 1; c < 19; c += 1) widths[c] = 10.5;
  return [
    { name: CHARTS_SHEET, cells, widths, gridlines: false, charts, fitWidth: true },
    { name: CHART_DATA_SHEET, cells: data, widths: { 0: 30, 1: 12, 2: 12, 3: 12, 4: 12, 5: 12 }, gridlines: false },
  ];
}

/** sums: anonymised case summaries with `when`. Returns { dashboard, charts, chartData } sheets. */
export function dashboardSheets(sums) {
  const f = figures(sums);
  const [charts, chartData] = chartSheets(f);
  return { dashboard: dashboardSheet(f), charts, chartData };
}
