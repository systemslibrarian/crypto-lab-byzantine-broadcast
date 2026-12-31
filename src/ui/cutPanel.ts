import { lateChain } from '../adv/sm';
import { runSM, type SmRun } from '../proto/sm';
import { short } from '../proto/types';
import { randomSeeds } from '../rng';
import { checkList } from './checks';
import { control, evidenceRetired, h, panelIntro, rawData, select, selectWrap, threatModel, verdict } from './dom';
import { lieutenantTable, messageTable } from './smPanel';

const N = 7;

function column(id: string, title: string, run: SmRun): HTMLElement {
  const loyal = run.lieutenants.filter((l) => l.loyal);
  const attackers = loyal.filter((l) => l.choice === 'ATTACK').map((l) => `L${l.id}`);
  const v = run.agreement
    ? verdict('pass', `AGREED — every loyal lieutenant obeys ${loyal[0].choice}. The late order still had a round left to be relayed.`)
    : verdict('fail', `SPLIT — ${attackers.join(', ')} ${attackers.length === 1 ? 'obeys' : 'obey'} ATTACK, the other loyal lieutenants RETREAT. The order arrived in the last round with ${run.relayDepth} lieutenant signature${run.relayDepth === 1 ? '' : 's'}, and SM(${run.relayDepth}) does not relay it.`);
  v.setAttribute('data-verdict', run.agreement ? 'agreed' : 'split');
  return h(
    'section',
    { class: 'cut-column', id, 'aria-labelledby': `${id}-title` },
    h('h3', { id: `${id}-title` }, title),
    messageTable(`${id}-table`, run, `${title}: every message`),
    lieutenantTable(`${id}-lts`, run, `${title}: what each lieutenant ended with`),
    checkList(`${id}-checks`, run.checks, `${title}: what the page checked`),
    v,
  );
}

export function renderCutPanel(root: HTMLElement): void {
  const mSel = select('cut-m', [1, 2, 3, 4, 5].map((x) => [String(x), String(x)]), '2');
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'cut-run' }, 'Draw fresh keys and run both');
  const out = h('div', { id: 'cut-out', 'aria-live': 'polite' });
  let shown: number | null = null;

  function render(): void {
    const m = Number(mSel.value);
    shown = m;
    const traitors = [0, ...Array.from({ length: m - 1 }, (_, i) => N - 1 - i)].sort((a, b) => a - b);
    const seeds = randomSeeds(N);
    const full = runSM({ n: N, m, commanderOrder: 'ATTACK', traitors, seeds, adversary: lateChain });
    const cut = runSM({ n: N, m, relayDepth: m - 1, commanderOrder: 'ATTACK', traitors, seeds, adversary: lateChain });
    out.replaceChildren(
      h('p', { id: 'cut-setup' }, `Seven generals; the traitors are ${traitors.map(short).join(', ')} (${m} in all). The commander signs ATTACK, ${m > 1 ? `the ${m - 1} traitor lieutenant${m > 2 ? 's add their' : ' adds its'} signature${m > 2 ? 's' : ''}, ` : ''}and the order goes to one loyal lieutenant only — in round ${m - 1}, the last round its chain allows. Nobody else hears anything.`),
      h('div', { class: 'cut-grid' }, column('cut-full', `SM(${m}): ${m + 1} rounds`, full), column('cut-short', `SM(${m - 1}): ${m} rounds — one too few`, cut)),
      rawData('cut-raw', 'Both runs as data', { m, traitors, full: { relayDepth: full.relayDepth, rounds: full.rounds, publicKeys: full.publicKeys, records: full.records, lieutenants: full.lieutenants, agreement: full.agreement }, short: { relayDepth: cut.relayDepth, rounds: cut.rounds, publicKeys: cut.publicKeys, records: cut.records, lieutenants: cut.lieutenants, agreement: cut.agreement } }),
    );
  }
  mSel.addEventListener('change', () => {
    if (shown === Number(mSel.value)) return;
    out.replaceChildren(evidenceRetired('The number of traitors changed, so the runs shown were retired. Press “Draw fresh keys and run both”.'));
    out.querySelector('.evidence-retired')?.setAttribute('data-verdict', 'retired');
    shown = null;
  });
  run.addEventListener('click', render);
  root.replaceChildren(
    panelIntro(
      'Why enough rounds matter',
      'SM(m) relays an order until it carries m lieutenants’ signatures, so it runs m + 1 rounds. Why so many? Because traitors can pass a signed order among themselves and hand it to a single loyal lieutenant as late as possible. That lieutenant must still have a round left to tell everyone else.',
      'With m traitors — the commander and m − 1 lieutenants — the chain can reach a loyal lieutenant in round m − 1 with m − 1 lieutenant signatures. SM(m) relays it in round m. Cut relaying one round short, to SM(m − 1), and the order is stuck with one general.',
    ),
    h('div', { class: 'controls' }, control('cut-m', 'Traitors m (among seven generals)', selectWrap(mSel))),
    h('div', { class: 'action-row' }, run),
    out,
    h('p', { class: 'help' }, 'This is one constructed schedule against one shortened algorithm. Dolev and Strong (1983, Theorem 2) prove the general fact: no algorithm reaches Byzantine agreement against t faults within t or fewer rounds, signatures or not.'),
    threatModel({
      attacker: 'The commander and m − 1 lieutenants, sharing keys.',
      access: 'Their own keys and the timing of their own messages.',
      trusted: 'Ed25519; the loyal lieutenants follow SM — in full, or cut one round short.',
      success: 'Two loyal lieutenants obey different orders.',
      notShown: 'Every possible schedule; the lower bound itself (Dolev and Strong); anything about asynchronous networks.',
    }),
  );
  render();
}
