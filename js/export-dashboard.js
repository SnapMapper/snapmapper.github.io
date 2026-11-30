// The Dashboard and Charts sheets of the Excel export.
//
// Dashboard: laid out like the Sphere-360 data feedback dashboard, a dense grid of tiles, boxed
// tables and charts. The charts are drawn with coloured cells, not Excel chart objects, because
// the iPad and iPhone preview (Quick Look, used by Files, Mail and Messages) draws no charts or
// pictures, only cell fills. Cell-drawn charts show the same in Quick Look, Numbers, Excel and
// Google Sheets. Times are written as "m:ss" text for the same reason: Quick Look misreads the
// [m]:ss number format (111:05 shows as 51:04).
//
// Charts: the same figures as native Excel charts, for anyone working in Excel or Numbers.
// The numbers behind them sit on the "Chart data" sheet at the end (in minutes).
//
// The sheet is drawn on a grid of narrow columns: three panels of 30 columns with a one-column
// gutter between them. Tables span several columns per field; bars fill one cell per step.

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
const HEAD_FILL = 'DCE6F2';
const TILE = 'F2F5F9';
const BAR = '4A6A9B';
const WHITE = 'FFFFFF';
const PROC_COLOR = { Affera: '3987E5', PFA: 'D95926', Cryo: '199E70', 'Focal Cryo': 'C98500' };
// Stages: distinct enough to tell apart when stacked; Ablation keeps the app's ablation amber.
const PHASE_COLOR = { prep: '7F9CC9', toAblation: '3F5F8F', ablation: 'F5A524', closing: '9E7BB5', exit: 'AAB2BF' };
const PHASE_LABEL = {
  prep: 'Prep: on table → cut',
  toAblation: 'To ablation: cut → 1st ablation',
  ablation: 'Ablation: 1st → last ablation',
  closing: 'Closing: last ablation → close',
  exit: 'Exit: close → off table',
};
const SLICES = ['86CFC6', 'B9A6E0', 'F2A7B8', 'F2D08A'];
const NOT_RECORDED = 'Not recorded';
const NOT_RECORDED_COLOR = 'D9D9D9';
const PER_CASE_LIMIT = 40;
const MONTH_LIMIT = 12;

// ---- Grid ----
const GW = 1.7; // grid column width
const PANEL = 30;
const panelCol = (i) => 1 + i * (PANEL + 1); // panels start at B, AG, BL
const FULL = { c: 1, w: PANEL * 3 + 2 };
const LAST_COL = FULL.c + FULL.w; // right margin
// A horizontal bar chart in a panel: label, bar, value.
const LABEL_W = 9;
const BAR_W = 16;
const VALUE_W = PANEL - LABEL_W - BAR_W;

const box = { border: 'all', borderColor: LINE };
const S = {
  title: { b: true, sz: 18, color: NAVY },
  sub: { sz: 9, color: MUTED },
  tileLabel: { sz: 8, color: MUTED, fill: TILE, h: 'center', v: 'bottom' },
  tileValue: { b: true, sz: 16, color: NAVY, fill: TILE, h: 'center', v: 'center' },
  section: { b: true, color: WHITE, fill: NAVY, indent: 1, v: 'center' },
  head: { ...box, b: true, sz: 9, fill: HEAD_FILL, h: 'center', v: 'center' },
  headLeft: { ...box, b: true, sz: 9, fill: HEAD_FILL, indent: 1, v: 'center' },
  label: { ...box, sz: 9, color: INK, indent: 1, v: 'center' },
  value: { ...box, sz: 9, color: INK, h: 'center', v: 'center' },
  chartTitle: { b: true, color: NAVY, v: 'center', border: 'bottom', borderColor: LINE },
  barLabel: { sz: 8, color: MUTED, h: 'right', v: 'center', indent: 1 },
  barValue: { sz: 8, color: INK, v: 'center', indent: 1 },
  legend: { sz: 8, color: MUTED, v: 'center' },
  axis: { sz: 7, color: MUTED, h: 'right', v: 'top' },
  groupLabel: { sz: 8, b: true, color: MUTED, h: 'center', v: 'center', border: 'top', borderColor: LINE },
  note: { sz: 8, i: true, color: MUTED },
};
const barCell = (color) => ({ fill: color, edges: { top: `medium ${WHITE}`, bottom: `medium ${WHITE}` } });

/** Minutes -> "66:35" (minutes and seconds), as the Sphere-360 dashboard shows times. */
function mss(min) {
  if (min == null || !Number.isFinite(min)) return null;
  const total = Math.round(min * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function meanSd(st, time) {
  if (st.mean == null) return null;
  const f = time ? mss : (x) => x.toFixed(1);
  return st.sd == null ? f(st.mean) : `${f(st.mean)} ± ${f(st.sd)}`;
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
  { name: 'Shortest LA dwell', value: (s) => s.durations.laDwell, time: true },
  { name: 'Lowest fluoroscopy time', value: (s) => s.fluoroMinutes, time: true },
  { name: 'Fewest lesions (Affera)', value: (s) => s.lesionTotal },
];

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

/** A round axis maximum (minutes) at or above `max`. */
function niceMax(max) {
  const steps = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480];
  return steps.find((x) => x >= max) ?? Math.ceil(max / 60) * 60;
}

// ---- Figures shared by both sheets ----

function figures(sums) {
  const ended = sums.filter((s) => s.case.status === 'ended');
  const months = [...new Set(ended.map((s) => s.when.month))].sort();
  const procs = PROCEDURES.filter((p) => ended.some((s) => s.case.procedure === p));
  const stageStats = PHASES.map((ph) => stats(ended.map((s) => s.phases[ph.key])));
  const recent = ended.slice(-PER_CASE_LIMIT)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => codeOrder(a.s.case.operator ?? NOT_RECORDED, b.s.case.operator ?? NOT_RECORDED) || a.i - b.i)
    .map((x) => x.s);
  const ops = countBy(ended, (s) => s.case.operator);
  const opStageMeans = ops.keys.map((op) => {
    const rows = ended.filter((s) => (s.case.operator ?? NOT_RECORDED) === op);
    return PHASES.map((ph) => stats(rows.map((s) => s.phases[ph.key])).mean);
  });
  const byProc = PROCEDURES.map((p) => ({ p, rows: ended.filter((s) => s.case.procedure === p) })).filter((x) => x.rows.length);
  return {
    ended,
    months,
    procs,
    monthly: months.map((mo) => procs.map((p) => ended.filter((s) => s.when.month === mo && s.case.procedure === p).length)),
    stageStats,
    recent,
    ops,
    opStageMeans,
    sites: countBy(ended, (s) => s.case.site),
    weekdays: countBy(ended, (s) => s.when.weekday, WEEKDAYS.filter((d, i) => i < 5 || ended.some((s) => s.when.weekday === d)), true),
    disease: countBy(ended, (s) => s.case.disease, DISEASES),
    sedation: countBy(ended, (s) => s.case.sedation, SEDATIONS),
    byProc,
    roomByProc: byProc.map((x) => stats(x.rows.map((s) => s.durations.roomTime)).median),
  };
}

// ---- Dashboard (cell-drawn) ----

function dashboardSheet(f) {
  const { ended, months } = f;
  const cells = [];
  const merges = [];
  const heights = { 0: 28, 1: 16, 3: 20, 4: 30 };
  const put = (r, c, v, style) => cells.push({ r, c, v, style });
  /** One value across columns [c1, c2), merged, every cell styled so borders and fills draw. */
  const span = (r, c1, c2, v, style) => {
    for (let c = c1; c < c2; c += 1) put(r, c, c === c1 ? v : null, style);
    if (c2 - c1 > 1) merges.push(`${colName(c1)}${r + 1}:${colName(c2 - 1)}${r + 1}`);
  };

  /** A boxed table at column c0: navy title bar, header row, then rows. Returns the next free row. */
  const table = (r, c0, title, columns, rows) => {
    span(r, c0, c0 + PANEL, title, S.section);
    let c = c0;
    for (const col of columns) {
      span(r + 1, c, c + col.w, col.head, c === c0 ? S.headLeft : S.head);
      c += col.w;
    }
    if (!rows.length) {
      span(r + 2, c0, c0 + PANEL, 'Nothing to show yet.', S.note);
      return r + 3;
    }
    rows.forEach((row, i) => {
      let cc = c0;
      columns.forEach((col, j) => {
        let from = cc;
        // A colour key: one filled cell before the label (Quick Look draws fills, not coloured edges).
        if (j === 0 && row.accent) {
          put(r + 2 + i, cc, null, { ...box, fill: row.accent });
          from += 1;
        }
        span(r + 2 + i, from, cc + col.w, row.cells[j], j === 0 ? S.label : S.value);
        cc += col.w;
      });
    });
    return r + 2 + rows.length;
  };

  /** A legend row (or rows): a colour square and a name per entry. Returns the next free row. */
  const legend = (r, c0, width, entries) => {
    let c = c0;
    for (const e of entries) {
      const w = Math.ceil(e.name.length * 0.55) + 2;
      if (c + w > c0 + width && c > c0) { r += 1; c = c0; }
      put(r, c, null, barCell(e.color));
      span(r, c + 1, Math.min(c + w, c0 + width), e.name, S.legend);
      c += w;
    }
    return r + 1;
  };

  /**
   * A horizontal bar chart in a panel: one row per item, its bar made of filled cells.
   * items: [{ label, segments: [{ value, color }], text }]. Returns the next free row.
   */
  const hbars = (r, c0, title, items, { legendEntries, max } = {}) => {
    span(r, c0, c0 + PANEL, title, S.chartTitle);
    r += 1;
    if (!items.length) {
      span(r, c0, c0 + PANEL, 'Nothing to show yet.', S.note);
      return r + 2;
    }
    const top = max ?? Math.max(...items.map((it) => it.segments.reduce((a, sg) => a + (sg.value > 0 ? sg.value : 0), 0)), 0);
    for (const it of items) {
      span(r, c0, c0 + LABEL_W, it.label, S.barLabel);
      const values = it.segments.map((sg) => sg.value ?? 0);
      const total = values.reduce((a, b) => a + (b > 0 ? b : 0), 0);
      const n = top > 0 && total > 0 ? Math.max(1, Math.round((total / top) * BAR_W)) : 0;
      const parts = allocate(values, n);
      let c = c0 + LABEL_W;
      parts.forEach((k, i) => {
        for (let j = 0; j < k; j += 1) put(r, c + j, null, barCell(it.segments[i].color));
        c += k;
      });
      span(r, c0 + LABEL_W + BAR_W, c0 + PANEL, it.text, S.barValue);
      r += 1;
    }
    if (legendEntries) r = legend(r, c0 + LABEL_W, PANEL - LABEL_W, legendEntries);
    return r + 1;
  };

  // Title
  span(0, FULL.c, FULL.c + FULL.w, 'Snap Mapper · Case dashboard', S.title);
  span(1, FULL.c, FULL.c + FULL.w, ended.length
    ? `${ended.length} ended case${ended.length === 1 ? '' : 's'} · ${monthLabel(months[0])}${months.length > 1 ? ` to ${monthLabel(months.at(-1))}` : ''}`
      + ' · Anonymised: weekday and month only · Times in m:ss (minutes:seconds), mean ± SD'
    : 'No ended cases yet. Figures appear here once cases are ended.', S.sub);

  // Tiles: three per panel.
  const codes = (key) => new Set(ended.map((s) => s.case[key]).filter(Boolean)).size;
  const reg = ended.filter((s) => s.case.registrySubmitted != null);
  const tiles = [
    { label: 'Ended cases', value: ended.length, accent: NAVY },
    ...PROCEDURES.map((p) => ({ label: p, value: ended.filter((s) => s.case.procedure === p).length, accent: PROC_COLOR[p] })),
    { label: 'Operators', value: codes('operator') },
    { label: 'Sites', value: codes('site') },
    { label: 'Median room time', value: mss(stats(ended.map((s) => s.durations.roomTime)).median) ?? '—', accent: NAVY },
    { label: 'Registry submitted', value: reg.length ? `${Math.round((reg.filter((s) => s.case.registrySubmitted).length / reg.length) * 100)}%` : '—' },
  ];
  const tileW = PANEL / 3;
  tiles.forEach((t, i) => {
    const c = panelCol(Math.floor(i / 3)) + (i % 3) * tileW;
    span(3, c, c + tileW, t.label, t.accent ? { ...S.tileLabel, border: 'top', borderStyle: 'thick', borderColor: t.accent } : S.tileLabel);
    span(4, c, c + tileW, t.value, S.tileValue);
  });

  // Band 1: Key figures + Best so far | Case stages + By procedure type | Cases per month.
  let row = 6;
  const keyRows = MEASURES.map((m) => ({ m, st: stats(ended.map(m.value)) })).filter((x) => x.st.n).map(({ m, st }) => ({
    cells: [m.name, st.n, m.time ? mss(st.median) : st.median, meanSd(st, m.time)],
  }));
  let end0 = table(row, panelCol(0), 'Key figures', [
    { head: 'Measure', w: 12 }, { head: 'Cases', w: 4 }, { head: 'Median', w: 5 }, { head: 'Mean ± SD', w: 9 },
  ], keyRows);
  const bestRows = BEST.map((b) => ({ b, st: stats(ended.map(b.value)) })).filter((x) => x.st.n)
    .map(({ b, st }) => ({ cells: [b.name, b.time ? mss(st.min) : st.min] }));
  end0 = table(end0 + 1, panelCol(0), 'Best so far', [{ head: 'Measure', w: 21 }, { head: 'Value', w: 9 }], bestRows);

  let end1 = table(row, panelCol(1), 'Case stages', [
    { head: 'Stage', w: 17 }, { head: 'Median', w: 5 }, { head: 'Mean ± SD', w: 8 },
  ], PHASES.map((ph, i) => ({ ph, st: f.stageStats[i] })).filter((x) => x.st.n).map(({ ph, st }) => ({
    accent: PHASE_COLOR[ph.key], cells: [PHASE_LABEL[ph.key], mss(st.median), meanSd(st, true)],
  })));
  end1 = table(end1 + 1, panelCol(1), 'By procedure type (medians)', [
    { head: 'Procedure', w: 9 }, { head: 'Cases', w: 4 }, { head: 'Room time', w: 6 }, { head: 'LA dwell', w: 6 }, { head: 'Fluoro', w: 5 },
  ], f.byProc.map(({ p, rows }) => ({
    accent: PROC_COLOR[p],
    cells: [p, rows.length,
      mss(stats(rows.map((s) => s.durations.roomTime)).median),
      mss(stats(rows.map((s) => s.durations.laDwell)).median),
      mss(stats(rows.map((s) => s.fluoroMinutes)).median)],
  })));

  const shownMonths = months.slice(-MONTH_LIMIT);
  let end2 = hbars(row, panelCol(2), `Cases per month${months.length > MONTH_LIMIT ? ` (latest ${MONTH_LIMIT})` : ''}`,
    shownMonths.map((mo) => {
      const counts = f.monthly[months.indexOf(mo)];
      return {
        label: monthLabel(mo),
        segments: f.procs.map((p, i) => ({ value: counts[i], color: PROC_COLOR[p] })),
        text: String(counts.reduce((a, b) => a + b, 0)),
      };
    }), { legendEntries: f.procs.map((p) => ({ name: p, color: PROC_COLOR[p] })) });
  end2 = hbars(end2, panelCol(2), 'Median room time by procedure type',
    f.byProc.map((x, i) => ({ label: x.p, segments: [{ value: f.roomByProc[i], color: PROC_COLOR[x.p] }], text: mss(f.roomByProc[i]) })));
  row = Math.max(end0, end1, end2) + 1;

  // Band 2 (full width): each case's stage times stacked, grouped by operator.
  if (ended.length) row = perCaseChart(row) + 1;

  // Band 3: Average time per stage | Average stage times by operator | Disease treated + Sedation.
  const stageItems = PHASES.map((ph, i) => ({
    label: ph.name, segments: [{ value: f.stageStats[i].mean, color: PHASE_COLOR[ph.key] }], text: mss(f.stageStats[i].mean),
  })).filter((it) => it.segments[0].value != null);
  const b0 = hbars(row, panelCol(0), 'Average time per stage (mean)', stageItems);
  const b1 = hbars(row, panelCol(1), 'Average stage times by operator',
    f.ops.keys.map((op, i) => {
      const means = f.opStageMeans[i];
      return {
        label: op,
        segments: PHASES.map((ph, j) => ({ value: means[j], color: PHASE_COLOR[ph.key] })),
        text: mss(means.reduce((a, b) => a + (b ?? 0), 0)),
      };
    }), { legendEntries: PHASES.map((ph) => ({ name: ph.name, color: PHASE_COLOR[ph.key] })) });
  const share = (n) => (ended.length ? `${n} · ${Math.round((n / ended.length) * 100)}%` : String(n));
  const sliceItems = (c) => c.keys.map((k, i) => ({
    label: k, segments: [{ value: c.values[i], color: k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length] }], text: share(c.values[i]),
  }));
  let b2 = hbars(row, panelCol(2), 'Disease treated', sliceItems(f.disease), { max: ended.length });
  b2 = hbars(b2, panelCol(2), 'Sedation', sliceItems(f.sedation), { max: ended.length });
  row = Math.max(b0, b1, b2) + 1;

  // Band 4: Cases by operator | by site | by weekday.
  const countItems = (c) => c.keys.map((k, i) => ({ label: k, segments: [{ value: c.values[i], color: BAR }], text: String(c.values[i]) }));
  const e0 = hbars(row, panelCol(0), 'Cases by operator', countItems(f.ops));
  const e1 = hbars(row, panelCol(1), 'Cases by site', countItems(f.sites));
  const e2 = hbars(row, panelCol(2), 'Cases by weekday', countItems(f.weekdays));
  row = Math.max(e0, e1, e2);
  put(row, FULL.c, 'The same figures as Excel charts are on the Charts sheet. Chart data has the numbers behind them, in minutes.', S.note);

  /** Stacked columns, one per case, built from cells; grouped by operator. Returns the next free row. */
  function perCaseChart(r0) {
    const cases = f.recent;
    span(r0, FULL.c, FULL.c + FULL.w, `Stage times per case, grouped by operator (minutes${ended.length > PER_CASE_LIMIT ? `, latest ${PER_CASE_LIMIT} cases` : ''})`, S.chartTitle);
    const AXIS_W = 3;
    const plotC = FULL.c + AXIS_W;
    const plotW = FULL.w - AXIS_W;
    const groups = [];
    for (const s of cases) {
      const op = s.case.operator ?? NOT_RECORDED;
      if (groups.at(-1)?.op !== op) groups.push({ op, cases: [] });
      groups.at(-1).cases.push(s);
    }
    const w = Math.max(1, Math.min(3, Math.floor((plotW - (groups.length - 1)) / Math.max(cases.length, 1))));
    const totals = cases.map((s) => PHASES.reduce((a, ph) => a + (s.phases[ph.key] > 0 ? s.phases[ph.key] : 0), 0));
    const top = niceMax(Math.max(...totals, 1));
    const ROWS = 20;
    const unit = top / ROWS;
    const first = r0 + 1;
    for (let k = 0; k < ROWS; k += 1) heights[first + k] = 8;
    // Axis labels and faint gridlines at each third of the scale.
    const ticks = [top, (top * 2) / 3, top / 3];
    for (const t of ticks) {
      const k = Math.round((top - t) / unit);
      span(first + k, FULL.c, plotC, String(Math.round(t)), S.axis);
      for (let c = plotC; c < plotC + plotW; c += 1) put(first + k, c, null, { edges: { top: `thin ${GRID}` } });
    }
    for (let c = plotC; c < plotC + plotW; c += 1) put(first + ROWS - 1, c, null, { edges: { bottom: `thin ${LINE}` } });
    span(first + ROWS - 1, FULL.c, plotC, '0', { ...S.axis, v: 'bottom' });
    // Columns.
    let c = plotC;
    const labelRow = first + ROWS;
    heights[labelRow] = 14;
    for (const g of groups) {
      const start = c;
      for (const s of g.cases) {
        let acc = 0;
        const bounds = PHASES.map((ph) => {
          const v = s.phases[ph.key] > 0 ? s.phases[ph.key] : 0;
          acc += v;
          return { to: acc, color: PHASE_COLOR[ph.key] };
        });
        for (let k = 0; k < ROWS; k += 1) {
          const mid = top - (k + 0.5) * unit;
          if (mid >= acc) continue;
          const color = bounds.find((b) => mid < b.to).color;
          for (let j = 0; j < w; j += 1) {
            put(first + k, c + j, null, { fill: color, edges: j === w - 1 ? { right: `thin ${WHITE}` } : undefined });
          }
        }
        c += w;
      }
      span(labelRow, start, c, g.op === NOT_RECORDED ? '—' : g.op, S.groupLabel);
      c += 1; // gap between operators
    }
    return legend(labelRow + 1, plotC, plotW, PHASES.map((ph) => ({ name: ph.name, color: PHASE_COLOR[ph.key] })));
  }

  const widths = { 0: 1.5, [LAST_COL]: 1.5 };
  for (let col = FULL.c; col < LAST_COL; col += 1) widths[col] = GW;
  // Later puts on the same cell (gridlines, then bars) win: keep the last style per cell.
  const seen = new Map();
  for (const cl of cells) {
    const key = `${cl.r}:${cl.c}`;
    const prev = seen.get(key);
    if (prev && prev.v != null && cl.v == null) { prev.style = { ...prev.style, ...cl.style }; continue; }
    if (prev && cl.v == null && prev.v == null) { prev.style = { ...prev.style, ...cl.style, edges: { ...prev.style?.edges, ...cl.style?.edges } }; continue; }
    seen.set(key, cl);
  }
  for (let r = 6; r < row; r += 1) heights[r] ??= 16;
  return {
    name: DASHBOARD_SHEET, cells: [...seen.values()], merges, heights, widths, gridlines: false, tabColor: NAVY, fitWidth: true,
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
    const monthly = block('Cases per month', ['Month', ...f.procs], f.months.map(monthLabel), f.procs.map((p, i) => f.monthly.map((m) => m[i])));
    charts.push({ type: 'col', stacked: true, title: 'Cases per month', legend: true, ...place(0, third(0)), ...monthly,
      series: monthly.series.map((s, i) => ({ ...s, color: PROC_COLOR[f.procs[i]] })) });
    const stages = block('Average time per stage', ['Stage', 'Mean (min)'], PHASES.map((ph) => ph.name), [f.stageStats.map((st) => st.mean)], '0.0');
    charts.push({ type: 'bar', title: 'Average time per stage (min)', labels: true, numFmt: '0.0', ...place(0, third(1)), ...stages,
      series: [{ ...stages.series[0], color: '6B788B', pointColors: PHASES.map((ph) => PHASE_COLOR[ph.key]) }] });
    const room = block('Median room time by procedure type', ['Procedure', 'Median room time (min)'], f.byProc.map((x) => x.p), [f.roomByProc], '0.0');
    charts.push({ type: 'col', title: 'Median room time by procedure type (min)', labels: true, numFmt: '0', ...place(0, third(2)), ...room,
      series: [{ ...room.series[0], color: NAVY, pointColors: f.byProc.map((x) => PROC_COLOR[x.p]) }] });

    const perCase = block('Stage times per case', ['Case', ...PHASES.map((ph) => ph.name)],
      f.recent.map((s) => `${s.case.operator ?? '—'} · ${s.when.weekday} ${monthLabel(s.when.month).slice(0, 3)}`),
      PHASES.map((ph) => f.recent.map((s) => s.phases[ph.key])), '0.0');
    charts.push({ type: 'col', stacked: true, title: 'Stage times per case, by operator (min)', legend: true, rotate: true, small: true, numFmt: '0',
      from: [1, 3 + (H + 1)], to: [13, 3 + (H + 1) + H], ...perCase, series: phaseSeries(perCase) });
    const byOp = block('Average stage times by operator', ['Operator', ...PHASES.map((ph) => ph.name)], f.ops.keys,
      PHASES.map((ph, j) => f.opStageMeans.map((m) => m[j])), '0.0');
    charts.push({ type: 'bar', stacked: true, title: 'Average stage times by operator (min)', legend: true, numFmt: '0', ...place(1, third(2)), ...byOp, series: phaseSeries(byOp) });

    const counted = (title, c, slot, col) => {
      const b = block(title, [title.replace('Cases by ', '').replace(/^./, (ch) => ch.toUpperCase()), 'Cases'], c.keys, [c.values]);
      charts.push({ type: 'col', title, labels: true, numFmt: '0', ...place(slot, third(col)), ...b, series: [{ ...b.series[0], color: BAR }] });
    };
    counted('Cases by operator', f.ops, 2, 0);
    counted('Cases by site', f.sites, 2, 1);
    counted('Cases by weekday', f.weekdays, 2, 2);
    const doughnut = (title, c, col) => {
      const b = block(title, [title, 'Cases'], c.keys, [c.values]);
      charts.push({ type: 'doughnut', title, legend: true, ...place(3, third(col)), ...b,
        series: [{ ...b.series[0], pointColors: c.keys.map((k, i) => (k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length])) }] });
    };
    doughnut('Disease treated', f.disease, 0);
    doughnut('Sedation', f.sedation, 1);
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
