// The Dashboard sheet at the front of the Excel export: headline tiles, key figures (median and
// mean ± SD), stage times, a by-procedure table and native Excel charts. Every figure is worked
// out here from the same anonymised case summaries as the other sheets; the numbers behind the
// charts sit on a "Chart data" sheet at the end, so the charts stay live, editable Excel charts.

import {
  PROCEDURES, DURATIONS, PHASES, WEEKDAYS, DISEASES, SEDATIONS, stats, monthLabel, usesLesionMarks,
} from './model.js';
import { range } from './xlsx.js';

export const DASHBOARD_SHEET = 'Dashboard';
export const CHART_DATA_SHEET = 'Chart data';

const NAVY = '1F3A5F';
const INK = '262626';
const MUTED = '6B7280';
const TILE = 'F2F5F9';
const RULE = 'E3E7ED';
const BAR = '4A6A9B';
const PROC_COLOR = { Affera: '3987E5', PFA: 'D95926', Cryo: '199E70', 'Focal Cryo': 'C98500' };
const PHASE_COLOR = { prep: '8B98AA', toAblation: '6B788B', ablation: 'F5A524', closing: '56637A', exit: '43505F' };
// Doughnut slices: light, distinct, unlike the procedure colours, with dark labels on top.
const SLICES = ['86CFC6', 'B9A6E0', 'F2A7B8', 'F2D08A'];
const NOT_RECORDED = 'Not recorded';
const NOT_RECORDED_COLOR = 'D9D9D9';

const S = {
  title: { b: true, sz: 20, color: NAVY },
  sub: { sz: 10, color: MUTED },
  tileLabel: { sz: 9, color: MUTED, fill: TILE, indent: 1, v: 'bottom', wrap: true },
  tileValue: { b: true, sz: 20, color: NAVY, fill: TILE, indent: 1, h: 'left', v: 'top' },
  section: { b: true, color: 'FFFFFF', fill: NAVY, indent: 1 },
  head: { b: true, sz: 9, color: MUTED, border: 'bottom', borderColor: 'BFC6D1', h: 'right', v: 'bottom', wrap: true },
  headLeft: { b: true, sz: 9, color: MUTED, border: 'bottom', borderColor: 'BFC6D1', indent: 1, v: 'bottom' },
  label: { color: INK, border: 'bottom', borderColor: RULE, indent: 1 },
  cell: (numFmt) => ({ color: INK, border: 'bottom', borderColor: RULE, h: 'right', numFmt }),
  note: { sz: 9, i: true, color: MUTED },
};
const MIN = '0.0';
const SD_MIN = '"± "0.0';
const COUNT = '0';
const SD_COUNT = '"± "0.0';

// Left block: columns B–G. Right block: columns I–L. A, H and M are margins.
const WIDTHS = { 0: 2, 1: 30, 2: 11, 3: 11, 4: 11, 5: 11, 6: 13, 7: 3, 8: 30, 9: 14, 10: 14, 11: 14, 12: 2 };
const LEFT = [1, 7];
const RIGHT = [8, 12];

const MEASURES = [
  ...DURATIONS.map((d) => ({ name: `${d.name} (min)`, value: (s) => s.durations[d.key] })),
  { name: 'Mapping time (min)', value: (s) => s.mappingMinutes },
  { name: 'Fluoroscopy time (min)', value: (s) => s.fluoroMinutes },
  { name: 'Lesions (Affera)', value: (s) => s.lesionTotal, count: true },
  { name: 'Ablation time, Affera (min)', value: (s) => s.afferaAblationMinutes },
  { name: 'Ablations tapped (other types)', value: (s) => (usesLesionMarks(s.case.procedure) ? null : s.ablationCount), count: true },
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
  const put = (r, c, v, style, type) => cells.push({ r, c, v, style, type });
  const span = (r, [c1, c2], v, style) => {
    for (let c = c1; c < c2; c += 1) put(r, c, c === c1 ? v : null, style);
    merges.push(`${colLetter(c1)}${r + 1}:${colLetter(c2 - 1)}${r + 1}`);
  };

  // Title
  const months = [...new Set(ended.map((s) => s.when.month))].sort();
  put(0, 1, 'Mapper Log · Case dashboard', S.title);
  put(1, 1, ended.length
    ? `${ended.length} ended case${ended.length === 1 ? '' : 's'} · ${monthLabel(months[0])}${months.length > 1 ? ` to ${monthLabel(months.at(-1))}` : ''}`
      + ' · Anonymised: weekday and month only, times in minutes'
    : 'No ended cases yet. Figures appear here once cases are ended.', S.sub);
  const heights = { 0: 34, 1: 18, 3: 26, 4: 36, 6: 22, 7: 26 };

  // Tiles
  const tile = (c, label, value, numFmt, accent) => {
    put(3, c, label, accent ? { ...S.tileLabel, border: 'top', borderStyle: 'thick', borderColor: accent } : S.tileLabel);
    put(4, c, value, { ...S.tileValue, numFmt });
  };
  const codes = (key) => new Set(ended.map((s) => s.case[key]).filter(Boolean)).size;
  const reg = ended.filter((s) => s.case.registrySubmitted != null);
  tile(1, 'Ended cases', ended.length, COUNT, NAVY);
  PROCEDURES.forEach((p, i) => tile(2 + i, p, ended.filter((s) => s.case.procedure === p).length, COUNT, PROC_COLOR[p]));
  tile(6, 'Operators', codes('operator'), COUNT);
  tile(8, 'Median room time', stats(ended.map((s) => s.durations.roomTime)).median, '0" min"', NAVY);
  tile(9, 'Median fluoro time', stats(ended.map((s) => s.fluoroMinutes)).median, '0.0" min"');
  tile(10, 'Registry submitted', reg.length ? reg.filter((s) => s.case.registrySubmitted).length / reg.length : null, '0%');
  tile(11, 'Sites', codes('site'), COUNT);

  // Key figures (left)
  span(6, LEFT, 'Key figures', S.section);
  ['Measure', 'Cases', 'Median', 'Mean', '± SD', 'Fastest / lowest'].forEach((t, i) => put(7, 1 + i, t, i ? S.head : S.headLeft));
  let r = 8;
  for (const m of MEASURES) {
    const st = stats(ended.map(m.value));
    if (!st.n) continue;
    put(r, 1, m.name, S.label);
    put(r, 2, st.n, S.cell(COUNT));
    put(r, 3, st.median, S.cell(m.count ? COUNT : MIN));
    put(r, 4, st.mean, S.cell(MIN));
    put(r, 5, st.sd, S.cell(m.count ? SD_COUNT : SD_MIN));
    put(r, 6, st.min, S.cell(m.count ? COUNT : MIN));
    r += 1;
  }
  if (r === 8) { put(8, 1, 'Nothing to show yet.', S.note); r = 9; }
  const leftEnd = r;

  // Case stages (right)
  span(6, RIGHT, 'Case stages (min)', S.section);
  ['Stage', 'Median', 'Mean', '± SD'].forEach((t, i) => put(7, 8 + i, t, i ? S.head : S.headLeft));
  r = 8;
  const stageMeans = [];
  for (const ph of PHASES) {
    const st = stats(ended.map((s) => s.phases[ph.key]));
    stageMeans.push(st.mean);
    put(r, 8, `${ph.name} · ${ph.long.toLowerCase()}`, { ...S.label, border: 'left', borderStyle: 'thick', borderColor: PHASE_COLOR[ph.key] });
    put(r, 9, st.median, S.cell(MIN));
    put(r, 10, st.mean, S.cell(MIN));
    put(r, 11, st.sd, S.cell(SD_MIN));
    r += 1;
  }

  // By procedure type (right)
  r += 1;
  span(r, RIGHT, 'By procedure type (medians)', S.section);
  ['Procedure', 'Cases', 'Room time (min)', 'LA dwell (min)'].forEach((t, i) => put(r + 1, 8 + i, t, i ? S.head : S.headLeft));
  r += 2;
  const byProc = PROCEDURES.map((p) => ({ p, rows: ended.filter((s) => s.case.procedure === p) })).filter((x) => x.rows.length);
  for (const { p, rows } of byProc) {
    put(r, 8, p, { ...S.label, border: 'left', borderStyle: 'thick', borderColor: PROC_COLOR[p] });
    put(r, 9, rows.length, S.cell(COUNT));
    put(r, 10, stats(rows.map((s) => s.durations.roomTime)).median, S.cell(MIN));
    put(r, 11, stats(rows.map((s) => s.durations.laDwell)).median, S.cell(MIN));
    r += 1;
  }
  const top = Math.max(leftEnd, r) + 1;
  // Fixed row heights for both tables, so a wrapped header on one side can't stretch the other.
  for (let row = 8; row < top; row += 1) heights[row] ??= 18;

  // ---- Chart data and charts ----
  const data = [];
  let dr = 0;
  const dput = (row, c, v, style) => data.push({ r: row, c, v, style });
  dput(0, 0, 'Numbers behind the charts on the Dashboard sheet.', S.note);
  dr = 2;
  /** Lay out a block (title, headers, rows) and return refs for a chart. */
  const block = (title, headers, keys, columns, fmt = 'General') => {
    dput(dr, 0, title, { b: true, color: NAVY });
    headers.forEach((t, i) => dput(dr + 1, i, t, i ? S.head : S.headLeft));
    keys.forEach((k, j) => {
      dput(dr + 2 + j, 0, k, S.label);
      columns.forEach((col, i) => dput(dr + 2 + j, 1 + i, col[j], S.cell(fmt)));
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
  const slot = (row, side) => {
    const from = top + row * 19;
    return side === 'left' ? { from: [LEFT[0], from], to: [LEFT[1], from + 18] } : { from: [RIGHT[0], from], to: [RIGHT[1], from + 18] };
  };

  if (ended.length) {
    // Cases per month, stacked by procedure type.
    const procs = PROCEDURES.filter((p) => ended.some((s) => s.case.procedure === p));
    const monthly = block('Cases per month', ['Month', ...procs], months.map(monthLabel),
      procs.map((p) => months.map((mo) => ended.filter((s) => s.when.month === mo && s.case.procedure === p).length)));
    charts.push({
      type: 'col', stacked: true, title: 'Cases per month', legend: true, ...slot(0, 'left'), ...monthly,
      series: monthly.series.map((s, i) => ({ ...s, color: PROC_COLOR[procs[i]] })),
    });

    // Average time per stage.
    const stages = block('Average time per stage', ['Stage', 'Mean (min)'], PHASES.map((ph) => ph.name), [stageMeans], MIN);
    charts.push({
      type: 'bar', title: 'Average time per stage (min)', labels: true, numFmt: '0.0', ...slot(0, 'right'), ...stages,
      series: [{ ...stages.series[0], color: '6B788B', pointColors: PHASES.map((ph) => PHASE_COLOR[ph.key]) }],
    });

    // Median room time by procedure type.
    const room = block('Median room time by procedure type', ['Procedure', 'Median room time (min)'], byProc.map((x) => x.p),
      [byProc.map((x) => stats(x.rows.map((s) => s.durations.roomTime)).median)], MIN);
    charts.push({
      type: 'col', title: 'Median room time by procedure type (min)', labels: true, numFmt: '0', ...slot(1, 'left'), ...room,
      series: [{ ...room.series[0], color: NAVY, pointColors: byProc.map((x) => PROC_COLOR[x.p]) }],
    });

    // Disease treated and sedation.
    const doughnut = (title, key, order, row) => {
      const { keys, values } = countBy(ended, (s) => s.case[key], order);
      const b = block(title, [title, 'Cases'], keys, [values]);
      charts.push({
        type: 'doughnut', title, legend: true, ...slot(row, 'right'), ...b,
        series: [{ ...b.series[0], pointColors: keys.map((k, i) => (k === NOT_RECORDED ? NOT_RECORDED_COLOR : SLICES[i % SLICES.length])) }],
      });
    };
    doughnut('Disease treated', 'disease', DISEASES, 1);

    // Operators and sites (codes only).
    const counted = (title, key, row, side, order) => {
      const { keys, values } = countBy(ended, key, order, !!order);
      const b = block(title, [title.replace('Cases by ', '').replace(/^./, (ch) => ch.toUpperCase()), 'Cases'], keys, [values]);
      charts.push({
        type: 'col', title, labels: true, numFmt: '0', ...slot(row, side), ...b,
        series: [{ ...b.series[0], color: BAR }],
      });
    };
    counted('Cases by operator', (s) => s.case.operator, 2, 'left');
    doughnut('Sedation', 'sedation', SEDATIONS, 2);
    counted('Cases by site', (s) => s.case.site, 3, 'left');
    const usedDays = WEEKDAYS.filter((d, i) => i < 5 || ended.some((s) => s.when.weekday === d));
    counted('Cases by weekday', (s) => s.when.weekday, 3, 'right', usedDays);
  }

  const dashboard = {
    name: DASHBOARD_SHEET, cells, merges, heights, widths: WIDTHS, gridlines: false, charts, tabColor: NAVY, fitWidth: true,
  };
  const chartData = {
    name: CHART_DATA_SHEET, cells: data, widths: { 0: 30, 1: 14, 2: 14, 3: 14, 4: 14 }, gridlines: false,
  };
  return [dashboard, chartData];
}

function colLetter(c) {
  return String.fromCharCode(65 + c);
}
