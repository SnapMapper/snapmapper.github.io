// First-run setup: the settings that should be right before the first case, one step at a time.
// Shown on a fresh install (no cases, setup never finished); can be run again from the Data tab.
// Every step can be skipped and changed later on the Data tab.

import * as store from '../store.js';
import { h, guard, toast } from '../ui.js';
import { ipadSideControl } from './start.js';
import { directoryCard } from './data.js';
import * as dir from '../directory.js';
import { icon } from '../icons.js';

const STEPS = ['welcome', 'keep', 'code', 'list', 'side'];
let step = 0;
let persisted = null; // null: not asked this session; true / false: the browser's answer

/** True when this iPad has never finished setup and holds no cases. */
export function needsSetup() {
  return !store.getMeta('setupDone') && !store.allCases().length;
}

/** Start the flow from the beginning (Data tab → Run setup again). */
export function restart(ctx) {
  step = 0;
  ctx.go('#/setup');
}

async function finish(ctx) {
  await guard(() => store.setMeta('setupDone', Date.now()));
  step = 0;
  ctx.go('#/');
}

const isAppleTouch = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isHomeScreenApp = () => navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;

// Neutral words for the iPad code: nothing that could identify a person.
const WORDS = ['KESTREL', 'HERON', 'OSPREY', 'FALCON', 'MERLIN', 'PLOVER', 'CURLEW', 'GANNET', 'AVOCET', 'EGRET',
  'CEDAR', 'ASPEN', 'ROWAN', 'LARCH', 'HAZEL', 'ALDER', 'COBALT', 'TOPAZ', 'QUARTZ', 'GARNET', 'ONYX', 'BASALT', 'GRANITE', 'FLINT'];
const suggestCode = () => {
  const r = crypto.getRandomValues(new Uint32Array(2));
  return `${WORDS[r[0] % WORDS.length]}-${10 + (r[1] % 90)}`;
};

function welcome() {
  const warn = isAppleTouch() && !isHomeScreenApp();
  return [
    h('h1', null, 'Set up Snap Mapper'),
    h('p', { class: 'setup-lead' }, 'Four quick settings before your first case. Each one can be skipped and changed later on the Data tab.'),
    h('ol', { class: 'setup-list' },
      h('li', null, 'Keep data on this iPad'),
      h('li', null, 'This iPad’s code'),
      h('li', null, 'Sites and operators'),
      h('li', null, 'Where this iPad sits')),
    h('p', { class: 'muted' }, 'Moving from another iPad? Skip setup, then use Restore on the Data tab: the backup brings its cases and site and operator list with it.'),
    warn ? h('div', { class: 'setup-warn' },
      h('strong', null, 'Open Snap Mapper from the Home Screen first.'),
      h('p', null, 'You’re in a Safari tab. On an iPad, the Home Screen app keeps its own separate data, so cases '
        + 'and settings made here won’t appear there. In Safari tap Share → Add to Home Screen, then open Snap Mapper from the Home Screen.'))
      : null,
  ];
}

function keep(ctx) {
  const status = persisted == null ? null : persisted
    ? h('p', { class: 'setup-ok' }, icon('check'), ' Done: Safari will keep Snap Mapper’s data.')
    : h('p', { class: 'setup-warn-text' }, 'Safari didn’t agree this time. It usually does once Snap Mapper is opened from the Home Screen. '
      + 'You can ask again later on the Data tab.');
  return [
    h('h1', null, 'Keep data on this iPad'),
    h('p', { class: 'setup-lead' }, 'Cases are stored only on this iPad. When an iPad runs low on space, Safari may clear website data to free some up. '
      + 'Asking now tells Safari to keep Snap Mapper’s cases.'),
    h('button', {
      type: 'button', class: ['btn btn-big', persisted ? '' : 'btn-primary'],
      onclick: async () => { persisted = !!(await store.requestPersist()); ctx.refresh(); },
    }, persisted ? 'Asked' : persisted === false ? 'Ask again' : 'Keep my data'),
    status,
    h('p', { class: 'muted small' }, 'Still export or back up regularly: if the iPad is lost or reset, its cases go with it.'),
  ];
}

function code() {
  const input = h('input', {
    type: 'text', class: 'input setup-code', maxlength: '24', autocomplete: 'off', autocapitalize: 'characters',
    spellcheck: 'false', placeholder: 'e.g. KESTREL-27', value: store.getMeta('deviceLabel') ?? '',
    'aria-label': 'This iPad’s code', id: 'setup-code',
  });
  return [
    h('h1', null, 'This iPad’s code'),
    h('p', { class: 'setup-lead' }, 'A short word stamped on every case from this iPad and exported as "Source", so when cases from several iPads are merged you can tell where each came from.'),
    h('p', { class: 'muted' }, 'Use a word only you would recognise: not your name or initials.'),
    h('div', { class: 'code-row' }, input,
      h('button', { type: 'button', class: 'btn btn-big', onclick: () => { input.value = suggestCode(); input.focus(); } }, 'Suggest one')),
  ];
}

function list(ctx) {
  const d = dir.directory();
  return [
    h('h1', null, 'Sites and operators'),
    h('p', { class: 'setup-lead' }, 'Each case can record its hospital and operator as a short code (S1, OP3). The real names are kept in a list locked with a password, '
      + 'so cases and exports carry only the codes.'),
    d ? null : h('ul', { class: 'setup-list setup-choices' },
      h('li', null, h('strong', null, 'Your team already has a list? '), 'Import the file you were sent, then unlock it with the team’s password.'),
      h('li', null, h('strong', null, 'First iPad on your team? '), 'Set up the list, add your sites and operators, then share it to the others.'),
      h('li', null, h('strong', null, 'Not using site or operator? '), 'Skip this step.')),
    directoryCard(ctx),
  ];
}

function side(ctx) {
  return [
    h('h1', null, 'Where this iPad sits'),
    h('p', { class: 'setup-lead' }, 'During a case the Ablation button sits on the edge nearest you, so you can tap it without reaching across the screen.'),
    h('section', { class: 'card' }, ipadSideControl(ctx)),
  ];
}

export function render(ctx) {
  const key = STEPS[step];
  const body = { welcome, keep, code, list, side }[key](ctx);
  const last = step === STEPS.length - 1;

  const saveCode = async () => {
    const el = document.getElementById('setup-code');
    if (!el) return true;
    const v = el.value.trim().toUpperCase();
    if (v === (store.getMeta('deviceLabel') ?? '')) return true;
    return !!(await guard(async () => { await store.setMeta('deviceLabel', v); return true; }));
  };
  const next = async () => {
    if (key === 'code' && !(await saveCode())) return;
    if (last) { await finish(ctx); toast('Setup done. Ready for your first case.'); return; }
    step += 1;
    ctx.refresh();
  };
  const back = () => { step = Math.max(0, step - 1); ctx.refresh(); };
  const skip = () => {
    if (last) { finish(ctx); return; }
    step += 1;
    ctx.refresh();
  };
  const filled = {
    keep: persisted === true,
    code: !!store.getMeta('deviceLabel'),
    list: !!dir.directory(),
    side: !!store.getMeta('ipadSide'),
  }[key];

  return h('section', { class: 'screen setup' },
    h('div', { class: 'setup-top' },
      h('img', { class: 'setup-icon', src: 'icons/icon.svg', alt: '' }),
      step > 0 ? h('div', { class: 'setup-progress', 'aria-label': `Step ${step} of ${STEPS.length - 1}` },
        STEPS.slice(1).map((_, i) => h('span', { class: ['setup-dot', i + 1 < step && 'is-done', i + 1 === step && 'is-on'] })),
        h('span', { class: 'muted small' }, `Step ${step} of ${STEPS.length - 1}`)) : null),
    h('div', { class: 'setup-body' }, body),
    h('div', { class: 'setup-actions' },
      step > 0 ? h('button', { type: 'button', class: 'btn btn-big btn-ghost', onclick: back }, 'Back') : h('span'),
      h('div', { class: 'btn-row' },
        step > 0 && !filled && key !== 'side' ? h('button', { type: 'button', class: 'btn btn-big', onclick: skip }, 'Skip for now') : null,
        h('button', { type: 'button', class: 'btn btn-big btn-primary', onclick: next },
          step === 0 ? 'Start setup' : last ? 'Finish' : 'Next'))),
    step === 0 ? h('p', { class: 'setup-skip' }, h('button', { type: 'button', class: 'link-btn', onclick: () => finish(ctx) }, 'Skip setup')) : null);
}
