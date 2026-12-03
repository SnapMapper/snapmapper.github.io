// Demo mode: made-up cases for showing the app, kept in a separate database ('mapper-log-demo')
// so real cases are never touched. Entering demo mode sets a flag in localStorage and reloads;
// store.js then opens the demo database, and boot() fills it once with about 3 months of cases.
// Leaving deletes the demo database, clears the flag and reloads onto the real cases.
//
// The cases are invented: random but plausible timings (right-skewed, like real procedure
// times), weekdays only, a few sites and operators with obviously made-up names.

import { uuid } from './model.js';

const DAY = 86400000;
const MIN = 60000;
export const DEMO_PASSWORD = 'demo-demo';
export const DEMO_SITES = ['Northgate Hospital (demo)', 'Riverside Clinic (demo)', 'Hillcrest Heart Centre (demo)'];
export const DEMO_OPERATORS = ['Dr Avery (demo)', 'Dr Brooks (demo)', 'Dr Chen (demo)', 'Dr Dalton (demo)'];

function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Three full months of ended cases plus this month so far, and their events. */
export function generate(now = Date.now(), months = 3) {
  const rnd = rng(20261130);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  // Log-normal-ish: most cases near the typical time, a few much longer.
  const skew = (median, spread) => median * Math.exp((rnd() + rnd() + rnd() - 1.5) * spread);
  const cases = [];
  const events = [];
  // Whole months: the last three full months, plus this month up to yesterday.
  const start = new Date(now);
  start.setMonth(start.getMonth() - months, 1);
  start.setHours(0, 0, 0, 0);
  const span = (now - start.getTime()) / DAY;

  for (let d = new Date(start); d.getTime() < now - DAY / 2; d = new Date(d.getTime() + DAY)) {
    const wd = d.getDay();
    if (wd === 0 || wd === 6 || rnd() < 0.3) continue; // weekdays, not every one
    const perDay = rnd() < 0.55 ? 1 : 2;
    let clock = new Date(d).setHours(8, 15 + Math.floor(rnd() * 30), 0, 0);
    for (let n = 0; n < perDay; n += 1) {
      const procedure = pick(['Affera', 'Affera', 'Affera', 'Affera', 'PFA', 'PFA', 'Cryo', 'Focal Cryo']);
      const right = rnd() < 0.08;
      const operatorIdx = Math.floor(rnd() * DEMO_OPERATORS.length);
      const operator = `OP${operatorIdx + 1}`;
      const site = pick(['S1', 'S1', 'S1', 'S2', 'S2', 'S3']);
      // The newest operator gets quicker over the 3 months: something for the dashboard to show.
      const daysIn = (d.getTime() - start.getTime()) / DAY;
      const pace = (operatorIdx === 3 ? 1.25 - 0.25 * (daysIn / span) : 1) * (0.92 + operatorIdx * 0.04);
      const advanced = procedure === 'Affera' && rnd() < 0.4;
      const id = uuid();
      let t = clock;
      const evs = [];
      const add = (fields) => {
        // createdAt orders taps and must never tie, so stamps at the same moment differ by 1 ms.
        const ev = { id: uuid(), caseId: id, createdAt: Math.round(t) + evs.length, time: Math.round(t), ...fields };
        evs.push(ev);
        return ev;
      };
      const step = (median, spread) => { t += skew(median, spread) * pace * MIN; };
      const map = (chamber, minutes) => {
        const m = add({ kind: 'map', chamber, cycleLength: null });
        t += minutes * MIN;
        add({ kind: 'mapEnd', mapId: m.id, chamber });
      };

      // Sedation decides whether there's an Under GA stamp, so pick it first.
      const sedation = pick(['GA', 'GA', 'GA', 'Sedation']);
      add({ kind: 'milestone', milestone: 'patientInRoom' });
      if (sedation === 'GA') { step(8, 0.4); add({ kind: 'milestone', milestone: 'underGA' }); }
      step(sedation === 'GA' ? 6 : 9, 0.4); add({ kind: 'milestone', milestone: 'patientOnTable' });
      step(24, 0.35); add({ kind: 'milestone', milestone: 'cut' });
      if (!right) { step(11, 0.4); add({ kind: 'milestone', milestone: 'transseptalPuncture' }); }
      step(3, 0.5); add({ kind: 'milestone', milestone: 'catheterIn' });
      step(2, 0.5);
      if (procedure === 'Affera' || procedure === 'PFA') map(right ? 'RA' : 'LA', skew(9, 0.3));
      step(3, 0.4);
      if (procedure === 'Affera') {
        if (advanced) {
          // As on the live screen: the first set's Start also marks First lesion.
          const sets = ['leftWaca', 'rightWaca', ...(rnd() < 0.45 ? ['roof', 'floor'] : []), ...(rnd() < 0.3 ? ['cti'] : [])];
          sets.forEach((key, i) => {
            const st = add({ kind: 'set', set: key, phase: 'start' });
            if (i === 0) add({ kind: 'lesion', mark: 'first', auto: true, causedBy: st.id });
            step(key.endsWith('Waca') ? 11 : 6, 0.35);
            add({ kind: 'set', set: key, phase: 'end' });
            if (i < sets.length - 1) step(1.5, 0.5);
          });
          t += 0.5 * MIN;
        } else {
          add({ kind: 'lesion', mark: 'first' });
          step(34, 0.4);
        }
        add({ kind: 'lesion', mark: 'last' });
      } else {
        const count = procedure === 'PFA' ? 8 + Math.floor(rnd() * 10) : 4 + Math.floor(rnd() * 5);
        const each = procedure === 'PFA' ? 2.4 : 5.5;
        for (let i = 0; i < count; i += 1) {
          add({ kind: 'ablation' });
          if (i < count - 1) step(each, 0.35);
        }
      }
      step(4, 0.5);
      if ((procedure === 'Affera' || procedure === 'PFA') && rnd() < 0.5) map(right ? 'RA' : 'LA', skew(6, 0.3));
      if (!right) { step(4, 0.4); add({ kind: 'milestone', milestone: 'laWithdrawal' }); }
      step(4, 0.4); add({ kind: 'milestone', milestone: 'equipmentOut' });
      step(7, 0.35); add({ kind: 'milestone', milestone: 'close' });
      // A couple of cases with a missing stamp, so "Needs attention" has something to show.
      const missingOff = rnd() < 0.04;
      step(9, 0.4);
      if (!missingOff) add({ kind: 'milestone', milestone: 'patientOffTable' });
      if (rnd() < 0.12) add({ kind: 'note', text: pick(['Remap after first set', 'Touch-up on the carina', 'Long transseptal: thick septum', 'Brief AF induced, cardioverted']) });

      cases.push({
        id,
        procedure,
        side: right ? 'right' : 'left',
        source: 'DEMO',
        site,
        operator,
        status: 'ended',
        startedAt: clock,
        endedAt: Math.round(t + 2 * MIN),
        outcome: rnd() < 0.96 ? 'Completed' : 'Not completed',
        notes: '',
        rev: 1,
        mode: advanced ? 'advanced' : 'basic',
        lesionTotal: procedure === 'Affera' ? Math.round(skew(160, 0.3)) : null,
        ablationSeconds: procedure === 'Affera' ? Math.round(skew(900, 0.3)) : null,
        fluoroSeconds: rnd() < 0.9 ? Math.round(skew(240, 0.5)) : null,
        disease: rnd() < 0.9 ? pick(['PAF', 'PAF', 'PAF', 'PersAF', 'PersAF', 'Other']) : null,
        sedation,
        registrySubmitted: rnd() < 0.75,
        stampSet: 2,
      });
      events.push(...evs);
      clock = Math.round(t + skew(35, 0.3) * MIN);
    }
  }
  return { cases, events };
}
