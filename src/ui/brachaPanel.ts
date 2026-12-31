import { BRACHA_SCENARIOS, fifo, randomScheduler } from '../adv/bracha';
import { brokenThresholds, runBracha, thresholds, type BrachaRun } from '../proto/bracha';
import { DEFAULT_RNG } from '../rng';
import { brokenBadge, control, evidenceRetired, h, note, panelIntro, rawData, select, selectWrap, threatModel, toneChip, verdict } from './dom';
import { roleBadge } from './fmt';

const N = 4;
const T = 1;
interface Inputs { scenario: string; scheduler: string; broken: boolean }

function property(ok: boolean, key: string, good: string, bad: string): HTMLElement {
  return h('li', { 'data-property': key, 'data-ok': String(ok) }, ok ? toneChip('optimal', good, `${key}-holds`) : toneChip('alarm', bad, `${key}-broken`));
}

export function renderBrachaPanel(root: HTMLElement): void {
  const scen = select('br-scenario', BRACHA_SCENARIOS.map((s) => [s.id, s.label]), 'fake-ready');
  const sched = select('br-scheduler', [['adversarial', 'The adversary’s worst case for this scenario'], ['fifo', 'Oldest message first'], ['random', 'Random order (fresh each run)']], 'adversarial');
  const broken = h('input', { type: 'checkbox', id: 'br-broken' }) as HTMLInputElement;
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'br-run' }, 'Run the broadcast');
  const describe = h('p', { class: 'help', id: 'br-describe' });
  const out = h('div', { id: 'br-out', 'aria-live': 'polite' });
  let shown: Inputs | null = null;
  const read = (): Inputs => ({ scenario: scen.value, scheduler: sched.value, broken: broken.checked });

  function render(): void {
    const inp = read();
    shown = inp;
    const s = BRACHA_SCENARIOS.find((x) => x.id === inp.scenario)!;
    const scheduler = inp.scheduler === 'fifo' ? fifo : inp.scheduler === 'random' ? randomScheduler(DEFAULT_RNG) : s.adversarial;
    const th = inp.broken ? brokenThresholds(N, T) : thresholds(N, T);
    const r: BrachaRun = runBracha({ n: N, t: T, sender: 0, value: 'ATTACK', faulty: s.faulty, strategy: s.strategy, scheduler, thresholds: th });
    const correct = r.processes.filter((p) => p.correct);
    const anyAccepted = correct.some((p) => p.accepted);
    let v: HTMLElement;
    if (!r.validity || !r.agreement || !r.totality) {
      v = verdict('alarm', `BROKEN — ${!r.validity ? `the correct sender broadcast ATTACK and the correct processes accepted ${correct.map((p) => p.accepted ?? 'nothing').join(', ')}` : !r.agreement ? 'two correct processes accepted different values' : 'one correct process accepted and another never did'}.${r.broken ? ' One fake READY was enough, because amplification was lowered to t.' : ''}`);
      v.setAttribute('data-verdict', 'broken');
    } else if (anyAccepted) {
      v = verdict('pass', `DELIVERED RELIABLY — all ${correct.length} correct processes accepted ${correct[0].accepted}${r.senderCorrect ? ', the correct sender’s value' : ''}, after ${r.messages} deliveries in the order the scheduler chose.`);
      v.setAttribute('data-verdict', 'delivered');
    } else {
      v = verdict('pass', 'NOTHING ACCEPTED — by any correct process. With a faulty sender that is allowed: all or none.');
      v.setAttribute('data-verdict', 'none-accepted');
    }
    out.replaceChildren(
      r.broken ? brokenBadge(`DELIBERATELY BROKEN: READY amplification at ${th.ready} (t) instead of ${T + 1} (t + 1).`) : '',
      h('p', { id: 'br-thresholds' }, `n = ${N}, t = ${T}. Echo quorum ${th.echo} (more than (n + t)/2 = ${(N + T) / 2}), READY amplification ${th.ready}${r.broken ? '' : ' (t + 1)'}, accept at ${th.accept} READY (2t + 1). ${r.senderCorrect ? 'Process 0 is the correct sender and broadcasts ATTACK.' : 'Process 0, the sender, is faulty.'}`),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Every delivery, in the order the scheduler chose', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'br-log' },
          h('caption', {}, 'Every delivery, in the order the scheduler chose. “What it did” is the receiver’s response; a correct process sends each kind of message to all four processes, itself included.'),
          h('thead', {}, h('tr', {}, ...['Step', 'From → to', 'Message', 'What it did'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...r.steps.map((s2) => h('tr', { 'data-step': String(s2.step), class: s.faulty.includes(s2.from) ? 'row-traitor' : '' },
            h('td', { class: 'num' }, String(s2.step)),
            h('td', {}, `P${s2.from}`, s.faulty.includes(s2.from) ? h('span', { class: 'msg-flag' }, ' (faulty)') : '', ` → P${s2.to}`),
            h('td', {}, `${s2.kind} ${s2.value}`),
            h('td', {}, s2.effect || '—'),
          ))),
        ),
      ),
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Each process at the end', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'br-procs' },
          h('caption', {}, 'Each process at the end: the echo and ready it sent, and what it accepted (at which delivery step).'),
          h('thead', {}, h('tr', {}, ...['Process', 'Role', 'Echo sent', 'Ready sent', 'Accepted'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...r.processes.map((p) => h('tr', { 'data-process': String(p.id), 'data-correct': String(p.correct) },
            h('th', { scope: 'row' }, `P${p.id}${p.id === 0 ? ' (sender)' : ''}`),
            h('td', {}, roleBadge(p.correct, ['correct', 'faulty'])),
            h('td', {}, p.correct ? p.echo ?? 'none' : '—'),
            h('td', {}, p.correct ? p.ready ?? 'none' : '—'),
            h('td', { 'data-field': 'accepted' }, p.correct ? (p.accepted ? `${p.accepted} (step ${p.acceptedAt})` : 'nothing') : '—'),
          ))),
        ),
      ),
      h('ul', { class: 'property-list', role: 'list', id: 'br-properties', 'aria-label': 'The three properties of reliable broadcast' },
        property(r.validity, 'validity', r.senderCorrect ? 'Validity: the correct sender’s value was accepted' : 'Validity: holds vacuously (the sender is faulty)', 'Validity broken: the correct sender’s value was not accepted'),
        property(r.agreement, 'agreement', 'Agreement: no two correct processes accepted different values', 'Agreement broken'),
        property(r.totality, 'totality', anyAccepted ? 'Totality: every correct process accepted' : 'Totality: no correct process accepted, so none had to', 'Totality broken: some accepted, some never did'),
      ),
      v,
      rawData('br-raw', 'The run as data: thresholds, every delivery and every process', r),
    );
  }

  function retireIfChanged(): void {
    describe.textContent = BRACHA_SCENARIOS.find((x) => x.id === scen.value)!.describe + ` The adversary’s schedule: ${BRACHA_SCENARIOS.find((x) => x.id === scen.value)!.adversarialText}.`;
    if (shown && shown.scenario === scen.value && shown.scheduler === sched.value && shown.broken === broken.checked) return;
    out.replaceChildren(evidenceRetired('The settings changed, so the run shown was retired. Press “Run the broadcast”.'));
    out.querySelector('.evidence-retired')?.setAttribute('data-verdict', 'retired');
    shown = null;
  }
  for (const c of [scen, sched, broken]) c.addEventListener('change', retireIfChanged);
  run.addEventListener('click', render);
  retireIfChanged();
  root.replaceChildren(
    panelIntro(
      'Bracha’s reliable broadcast',
      'No clocks now. Messages take as long as an adversary likes and arrive in any order — but each one does arrive. Lamport’s rounds are gone, so a process can never tell a slow general from a silent one. Bracha’s answer (1987) is a broadcast in three waves: the sender’s INITIAL message, then everyone’s ECHO, then everyone’s READY.',
      'A process echoes the first value it hears from the sender, becomes READY once more than (n + t)/2 processes echo one value, and accepts when 2t + 1 are READY. One more rule makes it total: t + 1 READY messages are enough to make a process READY too, because at least one of them is from a correct process. Four processes, one faulty; choose what the faulty one does and who schedules the messages.',
    ),
    h('div', { class: 'controls br-controls' },
      control('br-scenario', 'Scenario', selectWrap(scen)),
      control('br-scheduler', 'Who orders the deliveries', selectWrap(sched)),
      h('div', { class: 'check-control' }, broken, h('label', { for: 'br-broken' }, 'Deliberately break it: READY amplification at t instead of t + 1')),
    ),
    describe,
    h('div', { class: 'action-row' }, run),
    out,
    note('caveat', 'Reliable broadcast is not agreement: a faulty sender may get nothing accepted at all, and with no clock a process cannot wait for it. Asynchronous agreement needs randomness — Bracha’s own protocol tosses coins, Cachin, Kursawe and Shoup use a threshold-signature common coin — and is not built here. Fischer, Lynch and Paterson (1985) proved no deterministic protocol can do it.'),
    threatModel({
      attacker: 'One faulty process (sometimes the sender) and the order of every delivery.',
      access: 'Anything the faulty process sends, to anyone, at any time; the scheduler picks which pending message arrives next.',
      trusted: 'Every message between correct processes is eventually delivered, unaltered, and the receiver knows its sender (authenticated channels; no signatures).',
      success: 'A correct sender’s value not accepted, two correct processes accepting different values, or one accepting while another never does.',
      notShown: 'Termination of agreement (impossible deterministically, FLP), randomized agreement, more than t faulty processes, real networks.',
    }),
  );
  render();
}
