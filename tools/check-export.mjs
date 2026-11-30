// Build a sample .xlsx with the app's own export code (no browser needed), then check it with
// tools/check-xlsx.py.
//   node tools/check-export.mjs out.xlsx && python3 tools/check-xlsx.py out.xlsx
// Options: --demo N (N made-up cases), --json (also write the cases as out.xlsx.json).

import { writeFileSync } from 'node:fs';
import { buildXlsx } from '../js/xlsx.js';
import { buildSheets } from '../js/export-map.js';

const out = process.argv[2] ?? 'sample.xlsx';
const base = new Date(2026, 10, 23, 7, 30, 0).getTime();
const min = 60000;
const c1 = {
  id: 'case-1', procedure: 'Affera', side: 'left', status: 'ended', startedAt: base, endedAt: base + 150 * min,
  outcome: 'Completed', mode: 'advanced', lesionTotal: 212, ablationSeconds: 1125, fluoroSeconds: 335, disease: 'PAF', sedation: 'GA', registrySubmitted: true, site: 'S1', operator: 'OP2', notes: 'Smooth case & <quick> "PV" isolation\nline two', createdAt: base, updatedAt: base,
};
const c2 = {
  id: 'case-2', procedure: 'Focal Cryo', side: 'right', status: 'ended', startedAt: base + 300 * min, endedAt: null,
  outcome: null, notes: '', createdAt: base, updatedAt: base,
};
let n = 0;
const ev = (caseId, t, fields) => ({ id: `e${n += 1}`, caseId, createdAt: base + t * min, time: base + t * min, ...fields });
const events = [
  ev('case-1', 0, { kind: 'milestone', milestone: 'patientOnTable' }),
  ev('case-1', 20, { kind: 'milestone', milestone: 'cut' }),
  ev('case-1', 32, { kind: 'milestone', milestone: 'transseptalPuncture' }),
  ev('case-1', 35, { kind: 'map', chamber: 'LA' }),
  ev('case-1', 38.5, { kind: 'mapEnd', mapId: 'e4', chamber: 'LA' }),
  ev('case-1', 40, { kind: 'lesion', mark: 'first' }),
  ev('case-1', 40.5, { kind: 'set', set: 'leftWaca', phase: 'start' }),
  ev('case-1', 52, { kind: 'set', set: 'leftWaca', phase: 'end' }),
  ev('case-1', 55, { kind: 'set', set: 'floor', phase: 'start' }),
  ev('case-1', 62, { kind: 'set', set: 'floor', phase: 'end' }),
  ev('case-1', 64, { kind: 'lesion', mark: 'last' }),
  ev('case-1', 70, { kind: 'lesion', mark: 'last' }),
  ev('case-1', 75, { kind: 'note', text: 'CL changed to 300 — check' }),
  ev('case-1', 90, { kind: 'milestone', milestone: 'laWithdrawal' }),
  ev('case-1', 100, { kind: 'milestone', milestone: 'equipmentOut' }),
  ev('case-1', 110, { kind: 'milestone', milestone: 'close' }),
  ev('case-1', 120, { kind: 'milestone', milestone: 'patientOffTable' }),
  ev('case-2', 300, { kind: 'milestone', milestone: 'patientOnTable' }),
  ev('case-2', 330, { kind: 'map', chamber: 'RA', cycleLength: null }),
  ev('case-2', 335, { kind: 'ablation' }),
  ev('case-2', 340, { kind: 'ablation' }),
];
let items = [c1, c2].map((c) => ({ case: c, events: events.filter((e) => e.caseId === c.id) }));

// --demo N: N made-up ended cases over the last few months, to see the Dashboard sheet filled in.
const demo = process.argv.indexOf('--demo');
if (demo > 0) {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const around = (mean, spread) => Math.max(1, mean + (rnd() + rnd() + rnd() - 1.5) * spread);
  items = [];
  for (let i = 0; i < Number(process.argv[demo + 1] ?? 40); i += 1) {
    const procedure = pick(['Affera', 'Affera', 'Affera', 'PFA', 'Cryo', 'Focal Cryo']);
    const day = new Date(2026, 6 + Math.floor(rnd() * 5), 1 + Math.floor(rnd() * 27), 8).getTime();
    const right = procedure === 'Focal Cryo' && rnd() < 0.5;
    const id = `demo-${i}`;
    let t = 0;
    const evs = [];
    const add = (fields) => evs.push({ id: `${id}-${evs.length}`, caseId: id, createdAt: day + t * min, time: day + t * min, ...fields });
    add({ kind: 'milestone', milestone: 'patientOnTable' });
    t += around(22, 10); add({ kind: 'milestone', milestone: 'cut' });
    if (!right) { t += around(12, 6); add({ kind: 'milestone', milestone: 'transseptalPuncture' }); }
    t += around(15, 8);
    if (procedure === 'Affera') add({ kind: 'lesion', mark: 'first' }); else add({ kind: 'ablation' });
    t += around(procedure === 'Affera' ? 38 : 25, 14);
    if (procedure === 'Affera') add({ kind: 'lesion', mark: 'last' }); else add({ kind: 'ablation' });
    if (!right) { t += around(6, 3); add({ kind: 'milestone', milestone: 'laWithdrawal' }); }
    t += around(5, 3); add({ kind: 'milestone', milestone: 'equipmentOut' });
    t += around(8, 4); add({ kind: 'milestone', milestone: 'close' });
    t += around(10, 5); add({ kind: 'milestone', milestone: 'patientOffTable' });
    items.push({
      case: {
        id, procedure, side: right ? 'right' : 'left', status: 'ended', startedAt: day, endedAt: day + t * min,
        mode: 'basic', outcome: 'Completed', disease: rnd() < 0.85 ? pick(['PAF', 'PAF', 'PersAF', 'Other']) : null,
        sedation: pick(['GA', 'GA', 'Sedation']), registrySubmitted: rnd() < 0.7, site: pick(['S1', 'S1', 'S2', 'S3']),
        operator: pick(['OP1', 'OP2', 'OP3', 'OP4', 'OP5']), fluoroSeconds: Math.round(around(300, 200)),
        lesionTotal: procedure === 'Affera' ? Math.round(around(180, 80)) : null,
        ablationSeconds: procedure === 'Affera' ? Math.round(around(1000, 400)) : null,
        createdAt: day, updatedAt: day,
      },
      events: evs,
    });
  }
}
if (process.argv.includes('--json')) writeFileSync(`${out}.json`, JSON.stringify(items));
writeFileSync(out, buildXlsx(buildSheets(items)));
console.log('wrote', out);
