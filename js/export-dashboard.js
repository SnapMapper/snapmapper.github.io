// The Dashboard sheet at the front of the Excel export, laid out like the Sphere-360 data
// feedback dashboard: a dense grid of boxed tables and charts that prints one landscape page
// wide. Times read as m:ss with "mean ± SD" in one cell; the charts include each case's stage
// times stacked and grouped by operator.
//
// Every figure is worked out here from the same anonymised case summaries as the other sheets.
// The numbers behind the charts sit on a "Chart data" sheet at the end (in minutes), so the
// charts stay live, editable Excel charts.

import {
  PROCEDURES, DURATIONS, PHASES, WEEKDAYS, DISEASES, SEDATIONS, stats, monthLabel, usesLesionMarks,
} from './model.js';
import { range, colName } from './xlsx.js';

export const DASHBOARD_SHEET = 'Dashboard';
export const CHART_DATA_SHEET = 'Chart data';

const NAVY = '1F3A5F';
const INK = '262626';
const MUTED = '6B7280';
const LINE = 'BFC6D1';
const HEAD_FILL = 'DCE6F2';
const TILE = 'F2F5F9';
const BAR = '4A6A9B';
const PROC_COLOR = { Affera: '3987E5', PFA: 'D95926', Cryo: '199E70', 'Focal Cryo': 'C98500' };
// Stages: distinct enough to tell apart when stacked; Ablation keeps the app's ablation amber.
const PHASE_COLOR = { prep: '7F9CC9', toAblation: '3F5F8F', ablation: 'F5A524', closing: '9E7BB5', exit: 'AAB2BF' };
const SLICES = ['86CFC6', 'B9A6E0', 'F2A7B8', 'F2D08A'];
const NOT_RECORDED = 'Not recorded';
const NOT_RECORDED_COLOR = 'D9D9D9';
const PER_CASE_LIMIT = 40;

// Grid: column A is a margin, then 18 equal columns (B–S) that make three chart columns of six.
const COLS = 18;
const WIDTH = 10.5;
const C1 = 1; // B
const third = (i) => [C1 + i * 6, C1 + i * 6 + 6]; // [first col, col after last]
const CHART_ROWS = 18;

const box = { border: 'all', borderColor: LINE };
const S = {
  title: { b: true, sz: 18, color: NAVY },
  sub: { sz: 9, color: MUTED },
  tileLabel: { sz: 8, color: MUTED, fill: TILE, h: 'center', v: 'bottom', wrap: true },
  tileValue: { b: true, sz: 16, color: NAVY, fill: TILE, h: 'center', v: 'center' },
  section: { b: true, color: 'FFFFFF', fill: NAVY, indent: 1, v: 'center' },
  head: { ...box, b: true, sz: 9, fill: HEAD_FILL, h: 'center', v: 'center', wrap: true },
  headLeft: { ...box, b: true, sz: 9, fill: HEAD_FILL, indent: 1, v: 'center' },
  label: { ...box, sz: 9, color: INK, indent: 1, v: 'center' },
  value: (numFmt) => ({ ...box, sz: 9, color: INK, h: 'center', v: 'center', numFmt }),
  note: { sz: 8, i: true, color: MUTED },
};
const MS = '[m]:ss';
const COUNT = '0';

/** Minutes -> "66:35" (minutes and seconds), as the Sphere-360 dashboard shows times. */
function mss(min) {
  if (min == null || !Number.isFinite(min)) return null;
  const total = Math.round(min * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
// Excel keeps times as fractions of a day; with the [m]:ss format they read as minutes:seconds.
const dayFraction = (min) => (min == null ? null : min / 1440);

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
  { name: 'Ablation time (Affera)', value: (s) => s.afferaAblationMinutes, time: true },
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

/** sums: anonymised case summaries with `when`. Returns [dashboardSheet, chartDataSheet]. */
export function dashboardSheets(sums) {
  const ended = sums.filter((s) => s.case.status === 'ended');
  const cells = [];
  const merges = [];
  const heights = { 0: 28, 1: 16, 3: 24, 4: 30 };
  const put = (r, c, v, style) => cells.push({ r, c, v, style });
  /** One value across columns [c1, c2), merged, every cell styled so the borders draw. */
  const span = (r, c1, c2, v, style) => {
    for (let c = c1; c < c2; c += 1) put(r, c, c === c1 ? v : null, style);
    if (c2 - c1 > 1) merges.push(`${colName(c1)}${r + 1}:${colName(c2 - 1)}${r + 1}`);
  };
  /** A boxed table: a navy title bar, a header row, then one row per entry. Returns the next free row. */
  const table = (r, [c1, c2], title, columns, rows) => {
    span(r, c1, c2, title, S.section);
    let c = c1;
    for (const col of columns) {
      span(r + 1, c, c + col.span, col.head, c === c1 ? S.headLeft : S.head);
      c += col.span;
    }
    if (!rows.length) {
      span(r + 2, c1, c2, 'Nothing to show yet.', S.note);
      return r + 3;
    }
    rows.forEach((row, i) => {
      let cc = c1;
      columns.forEach((col, j) => {
        const style = j === 0
          ? (row.accent ? { ...S.label, leftColor: row.accent } : S.label)
          : S.value(col.fmt?.(row));
        span(r + 2 + i, cc, cc + col.span, row.cells[j], style);
        cc += col.span;
      });
    });
    return r + 2 + rows.length;
  };

  // Title
  const months = [...new Set(ended.map((s) => s.when.month))].sort();
  span(0, C1, C1 + COLS, 'Mapper Log · Case dashboard', S.title);
  span(1, C1, C1 + COLS, ended.length
    ? `${ended.length} ended case${ended.length === 1 ? '' : 's'} · ${monthLabel(months[0])}${months.length > 1 ? ` to ${monthLabel(months.at(-1))}` : ''}`
      + ' · Anonymised: weekday and month only · Times in m:ss (minutes:seconds), mean ± SD'
    : 'No ended cases yet. Figures appear here once cases are ended.', S.sub);

  // Tiles: nine across, two columns each.
  const codes = (key) => new Set(ended.map((s) => s.case[key]).filter(Boolean)).size;
  const reg = ended.filter((s) => s.case.registrySubmitted != null);
  const tiles = [
    { label: 'Ended cases', value: ended.length, fmt: COUNT, accent: NAVY },
    ...PROCEDURES.map((p) => ({ label: p, value: ended.filter((s) => s.case.procedure === p).length, fmt: COUNT, accent: PROC_COLOR[p] })),
    { label: 'Operators', value: codes('operator'), fmt: COUNT },
    { label: 'Sites', value: codes('site'), fmt: COUNT },
    { label: 'Median room time', value: dayFraction(stats(ended.map((s) => s.durations.roomTime)).median), fmt: MS, accent: NAVY },
    { label: 'Registry submitted', value: reg.length ? reg.filter((s) => s.case.registrySubmitted).length / reg.length : null, fmt: '0%' },
  ];
  tiles.forEach((t, i) => {
    const c = C1 + i * 2;
    span(3, c, c + 2, t.label, t.accent ? { ...S.tileLabel, border: 'top', borderStyle: 'thick', borderColor: t.accent } : S.tileLabel);
    span(4, c, c + 2, t.value, { ...S.tileValue, numFmt: t.fmt });
  });

  // Tables: left (B–G) and middle (H–M). The top-right chart sits beside them.
  const keyRows = MEASURES.map((m) => ({ m, st: stats(ended.map(m.value)) })).filter((x) => x.st.n).map(({ m, st }) => ({
    time: m.time,
    cells: [m.name, st.n, m.time ? dayFraction(st.median) : st.median, meanSd(st, m.time)],
  }));
  let leftEnd = table(6, third(0), 'Key figures', [
    { head: 'Measure', span: 2 },
    { head: 'Cases', span: 1, fmt: () => COUNT },
    { head: 'Median', span: 1, fmt: (row) => (row.time ? MS : COUNT) },
    { head: 'Mean ± SD', span: 2, fmt: () => '@' },
  ], keyRows);

  const bestRows = BEST.map((b) => ({ b, st: stats(ended.map(b.value)) })).filter((x) => x.st.n).map(({ b, st }) => ({
    time: b.time, cells: [b.name, b.time ? dayFraction(st.min) : st.min],
  }));
  leftEnd = table(leftEnd + 1, third(0), 'Best so far', [
    { head: 'Measure', span: 4 },
    { head: 'Value', span: 2, fmt: (row) => (row.time ? MS : COUNT) },
  ], bestRows);

  const stageStats = PHASES.map((ph) => stats(ended.map((s) => s.phases[ph.key])));
  let midEnd = table(6, third(1), 'Case stages', [
    { head: 'Stage', span: 3 },
    { head: 'Median', span: 1, fmt: () => MS },
    { head: 'Mean ± SD', span: 2, fmt: () => '@' },
  ], PHASES.map((ph, i) => ({
    accent: PHASE_COLOR[ph.key],
    cells: [`${ph.name}: ${ph.long.toLowerCase()}`, dayFraction(stageStats[i].median), meanSd(stageStats[i], true)],
  })).filter((row, i) => stageStats[i].n));

  const byProc = PROCEDURES.map((p) => ({ p, rows: ended.filter((s) => s.case.procedure === p) })).filter((x) => x.rows.length);
  midEnd = table(midEnd + 1, third(1), 'By procedure type (medians)', [
    { head: 'Procedure', span: 2 },
    { head: 'Cases', span: 1, fmt: () => COUNT },
    { head: 'Room time', span: 1, fmt: () => MS },
    { head: 'LA dwell', span: 1, fmt: () => MS },
    { head: 'Fluoro', span: 1, fmt: () => MS },
  ], byProc.map(({ p, rows }) => ({
    accent: PROC_COLOR[p],
    cells: [p, rows.length,
      dayFraction(stats(rows.map((s) => s.durations.roomTime)).median),
      dayFraction(stats(rows.map((s) => s.durations.laDwell)).median),
      dayFraction(stats(rows.map((s) => s.fluoroMinutes)).median)],
  })));

  const topEnd = Math.max(leftEnd, midEnd, 6 + CHART_ROWS);
  // One row height for both table columns, so tables side by side line up.
  for (let row = 6; row < topEnd; row += 1) heights[row] = 17;

  // ---- Chart data and charts ----
  const data = [];
  const dput = (row, c, v, style) => data.push({ r: row, c, v, style });
  dput(0, 0, 'Numbers behind the charts on the Dashboard sheet (times in minutes).', S.note);
  let dr = 2;
  /** Lay out a block (title, headers, rows) and return refs for a chart. */
  const block = (title, headers, keys, columns, fmt = 'General') => {
    dput(dr, 0, title, { b: true, color: NAVY });
    headers.forEach((t, i) => dput(dr + 1, i, t, i ? S.head : S.headLeft));
    keys.forEach((k, j) => {
      dput(dr + 2 + j, 0, k, S.label);
      columns.forEach((col, i) => dput(dr + 2 + j, 1 + i, col[j], S.value(fmt)));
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

  const charts = [];
  const place = (row, [c1, c2], rows = CHART_ROWS) => ({ from: [c1, row], to: [c2, row + rows] });
  const phaseSeries = (b) => b.series.map((s, i) => ({ ...s, color: PHASE_COLOR[PHASES[i].key] }));

  if (ended.length) {
    // Top right, beside the tables: cases per month by procedure type.
    const procs = PROCEDURES.filter((p) => ended.some((s) => s.case.procedure === p));
    const monthly = block('Cases per month', ['Month', ...procs], months.map(monthLabel),
      procs.map((p) => months.map((mo) => ended.filter((s) => s.when.month === mo && s.case.procedure === p).length)));
    charts.push({
      type: 'col', stacked: true, title: 'Cases per month', legend: true, ...place(6, third(2), topEnd - 6), ...monthly,
      series: monthly.series.map((s, i) => ({ ...s, color: PROC_COLOR[procs[i]] })),
    });

    // Row 1: each case's stage times stacked, grouped by operator (the latest cases), and the
    // average time per stage.
    let row = topEnd + 1;
    const recent = ended.slice(-PER_CASE_LIMIT)
      .map((s, i) => ({ s, i }))
      .sort((a, b) => codeOrder(a.s.case.operator ?? NOT_RECORDED, b.s.case.operator ?? NOT_RECORDED) || a.i - b.i)
      .map((x) => x.s);
    const perCase = block('Stage times per case', ['Case', ...PHASES.map((ph) => ph.name)],
      recent.map((s) => `${s.case.operator ?? '—'} · ${s.when.weekday} ${monthLabel(s.when.month).slice(0, 3)}`),
      PHASES.map((ph) => recent.map((s) => s.phases[ph.key])), '0.0');
    charts.push({
      type: 'col', stacked: true,
      title: `Stage times per case, by operator (min${ended.length > PER_CASE_LIMIT ? `, latest ${PER_CASE_LIMIT} cases` : ''})`,
      legend: true, rotate: true, small: true, numFmt: '0', ...place(row, [third(0)[0], third(1)[1]]), ...perCase, series: phaseSeries(perCase),
    });
    const stages = block('Average time per stage', ['Stage', 'Mean (min)'], PHASES.map((ph) => ph.name), [stageStats.map((st) => st.mean)], '0.0');
    charts.push({
      type: 'bar', title: 'Average time per stage (min)', labels: true, numFmt: '0.0', ...place(row, third(2)), ...stages,
      series: [{ ...stages.series[0], color: '6B788B', pointColors: PHASES.map((ph) => PHASE_COLOR[ph.key]) }],
    });

    // Row 2: cases by operator, average stage times by operator, disease treated.
    row += CHART_ROWS;
    const counted = (title, key, at, order) => {
      const { keys, values } = countBy(ended, key, order, !!order);
      const b = block(title, [title.replace('Cases by ', '').replace(/^./, (ch) => ch.toUpperCase()), 'Cases'], keys, [values]);
      charts.push({ type: 'col', title, labels: true, numFmt: '0', ...at, ...b, series: [{ ...b.series[0], color: BAR }] });
    };
    const doughnut = (title, key, order, at) => {
      const { keys, values } = countBy(ended, (s) => s.case[key], order);
      const b = block(title, [title, 'Cases'], keys, [values]);
      charts.push({
        type: 'doughnut', title, legend: true, ...at, ...b,
        series: [{ ...b.series[0], pointColors: keys.map((k, i) => (k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length])) }],
      });
    };
    counted('Cases by operator', (s) => s.case.operator, place(row, third(0)));
    const ops = countBy(ended, (s) => s.case.operator).keys;
    const opRows = (op) => ended.filter((s) => (s.case.operator ?? NOT_RECORDED) === op);
    const byOp = block('Average stage times by operator', ['Operator', ...PHASES.map((ph) => ph.name)], ops,
      PHASES.map((ph) => ops.map((op) => stats(opRows(op).map((s) => s.phases[ph.key])).mean)), '0.0');
    charts.push({
      type: 'bar', stacked: true, title: 'Average stage times by operator (min)', legend: true, numFmt: '0',
      ...place(row, third(1)), ...byOp, series: phaseSeries(byOp),
    });
    doughnut('Disease treated', 'disease', DISEASES, place(row, third(2)));

    // Row 3: cases by site, by weekday, sedation.
    row += CHART_ROWS;
    counted('Cases by site', (s) => s.case.site, place(row, third(0)));
    counted('Cases by weekday', (s) => s.when.weekday, place(row, third(1)),
      WEEKDAYS.filter((d, i) => i < 5 || ended.some((s) => s.when.weekday === d)));
    doughnut('Sedation', 'sedation', SEDATIONS, place(row, third(2)));
  }

  const widths = { 0: 2, [C1 + COLS]: 2 };
  for (let c = C1; c < C1 + COLS; c += 1) widths[c] = WIDTH;
  const dashboard = {
    name: DASHBOARD_SHEET, cells, merges, heights, widths, gridlines: false, charts, tabColor: NAVY, fitWidth: true,
  };
  const chartData = {
    name: CHART_DATA_SHEET, cells: data, widths: { 0: 30, 1: 12, 2: 12, 3: 12, 4: 12, 5: 12 }, gridlines: false,
  };
  return [dashboard, chartData];
}
