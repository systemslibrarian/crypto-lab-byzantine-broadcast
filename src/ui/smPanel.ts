import { STRATEGIES, traitorsFor } from '../adv/sm';
import { runSM, VACUOUS_MESSAGE, type SmRun } from '../proto/sm';
import { ORDERS, other, short, type Order } from '../proto/types';
import { randomSeeds } from '../rng';
import { checkList } from './checks';
import { control, evidenceRetired, h, note, panelIntro, rawData, select, selectWrap, threatModel, verdict } from './dom';
import { chainText, fateCell, roleBadge, sigShort } from './fmt';

export const NEGATIVE_CLAIM = 'Every loyal general agreed. Agreement does not make the order right: a traitorous commander’s order is agreed on just as firmly as a loyal one’s, as long as it is consistent.';

/** The round-by-round message table of one SM run. */
export function messageTable(id: string, run: SmRun, label: string): HTMLElement {
  return h(
    'div',
    { class: 'table-wrap', role: 'region', 'aria-label': label, tabindex: '0' },
    h(
      'table',
      { class: 'compare-table msg-table', id },
      h('caption', {}, `${label}. A chain 0:3:5 is an order signed by the commander, then Lieutenant 3, then Lieutenant 5 (LSP’s notation).`),
      h('thead', {}, h('tr', {}, ...['Round', 'From → to', 'Order', 'Chain', 'Signatures', 'What the receiver did'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, ...(run.records.length ? run.records : []).map((r, i) => h('tr', { 'data-row': String(i), 'data-round': String(r.round), 'data-fate': r.fate, class: r.sentBy === 'traitor' ? 'row-traitor' : '' },
        h('td', { class: 'num' }, String(r.round)),
        h('td', {}, short(r.from), r.sentBy === 'traitor' ? h('span', { class: 'msg-flag' }, ' (traitor)') : '', ` → ${short(r.to)}`),
        h('td', {}, r.value),
        h('td', {}, h('code', {}, chainText(r.chain))),
        h('td', {}, h('code', { class: 'sig-list' }, r.sigs.map(sigShort).join(' '))),
        h('td', {}, fateCell(r.fate)),
      ))),
    ),
  );
}

export function lieutenantTable(id: string, run: SmRun, label = 'What each lieutenant ended with'): HTMLElement {
  return h(
    'div',
    { class: 'table-wrap', role: 'region', 'aria-label': label, tabindex: '0' },
    h(
      'table',
      { class: 'compare-table', id },
      h('caption', {}, 'Each lieutenant’s set V of signed orders, and the order it obeys: choice(V) is the single order in V, otherwise RETREAT.'),
      h('thead', {}, h('tr', {}, ...['Lieutenant', 'Role', 'V', 'Obeys'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, ...run.lieutenants.map((l) => h('tr', { 'data-lieutenant': String(l.id), 'data-loyal': String(l.loyal) },
        h('th', { scope: 'row' }, `L${l.id}`),
        h('td', {}, roleBadge(l.loyal)),
        h('td', { 'data-field': 'V' }, l.loyal ? (l.V.length ? `{${l.V.join(', ')}}` : '∅ (empty)') : '—'),
        h('td', { 'data-field': 'choice' }, l.choice ?? '— (does what it likes)'),
      ))),
    ),
  );
}

interface Inputs { n: number; m: number; strategy: string; order: Order }

export function renderSmPanel(root: HTMLElement): void {
  const nSel = select('sm-n', [3, 4, 5, 6, 7].map((x) => [String(x), String(x)]), '7');
  const mSel = select('sm-m', [0, 1, 2, 3, 4, 5, 6].map((x) => [String(x), String(x)]), '2');
  const sSel = select('sm-strategy', STRATEGIES.map((s) => [s.id, s.label]), 'equivocate');
  const oSel = select('sm-order', ORDERS.map((o) => [o, o]), 'ATTACK');
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'sm-run' }, 'Draw fresh keys and run SM(m)');
  const fixture = h('button', { type: 'button', class: 'btn', id: 'sm-fixture' }, 'Load the fixture: a traitorous commander, one consistent wrong order');
  const describe = h('p', { class: 'help', id: 'sm-describe' });
  const out = h('div', { id: 'sm-out', 'aria-live': 'polite' });
  let shown: Inputs | null = null;
  const read = (): Inputs => ({ n: Number(nSel.value), m: Number(mSel.value), strategy: sSel.value, order: oSel.value as Order });
  const same = (a: Inputs, b: Inputs): boolean => a.n === b.n && a.m === b.m && a.strategy === b.strategy && a.order === b.order;

  function describeStrategy(): void {
    describe.textContent = STRATEGIES.find((s) => s.id === sSel.value)!.describe;
  }

  function render(): void {
    const inp = read();
    shown = inp;
    const info = STRATEGIES.find((s) => s.id === inp.strategy)!;
    if (inp.m > inp.n - 2) {
      out.replaceChildren(verdict('fail', `REFUSED — ${VACUOUS_MESSAGE} You asked for ${inp.m} traitors among ${inp.n}: nothing would be left to agree.`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-vacuous');
      return;
    }
    if (info.commanderTraitor && inp.m === 0) {
      out.replaceChildren(verdict('fail', 'REFUSED — this strategy needs a traitorous commander, and m = 0 allows no traitors. Choose m ≥ 1.'));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-no-traitor');
      return;
    }
    if (info.id === 'tamper' && inp.m === 0) {
      out.replaceChildren(verdict('fail', 'REFUSED — tampering needs a traitorous lieutenant, and m = 0 allows no traitors. Choose m ≥ 1.'));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-no-traitor');
      return;
    }
    const traitors = traitorsFor(info, inp.n, inp.m);
    const r = runSM({ n: inp.n, m: inp.m, commanderOrder: inp.order, traitors, seeds: randomSeeds(inp.n), adversary: info.make() });
    const loyalLts = r.lieutenants.filter((l) => l.loyal);
    const agreedOn = loyalLts[0]?.choice ?? null;
    const singleWrong = !r.commander.loyal && r.agreement && loyalLts.every((l) => l.V.length === 1 && l.V[0] === agreedOn) && agreedOn !== inp.order;
    const dropped = r.counts['bad-signature'] + r.counts['repeated-signer'] + r.counts['wrong-round'] + r.counts['bad-form'];
    const allChecks = r.checks.every((c) => c.ok);
    let v: HTMLElement;
    let key: string;
    if (!r.agreement) {
      v = verdict('fail', 'SPLIT — loyal lieutenants obey different orders. That contradicts Theorem 2.');
      key = 'split';
    } else if (r.commander.loyal) {
      v = r.validity ? verdict('pass', `AGREED — every loyal lieutenant obeys ${agreedOn}, the loyal commander’s order.${dropped ? ` ${dropped} tampered messages were dropped on the way.` : ''}`) : verdict('fail', 'DISOBEYED — a loyal lieutenant does not obey the loyal commander.');
      key = r.validity ? 'agreed' : 'disobeyed';
    } else if (singleWrong) {
      v = verdict('pass', `AGREED — ON THE TRAITOR’S ORDER: every loyal lieutenant obeys ${agreedOn}; the right order was ${inp.order}.`);
      key = 'agreed-on-traitors-order';
    } else {
      v = verdict('pass', `AGREED — every loyal lieutenant obeys ${agreedOn}. The commander is a traitor, so IC2 asks nothing of the order itself.`);
      key = 'agreed';
    }
    v.setAttribute('data-verdict', key);
    out.replaceChildren(
      h('dl', { class: 'msg-fields', id: 'sm-summary' },
        h('dt', {}, 'Generals'), h('dd', { 'data-field': 'n' }, `${r.n}: the commander (0) and lieutenants 1–${r.n - 1}`),
        h('dt', {}, 'Traitors'), h('dd', { 'data-field': 'traitors' }, r.traitors.length ? r.traitors.map(short).join(', ') : 'none'),
        h('dt', {}, 'Algorithm'), h('dd', { 'data-field': 'algorithm' }, `SM(${r.m}): rounds 0 to ${r.m}, ${r.rounds} in all`),
        h('dt', {}, 'Messages'), h('dd', { 'data-field': 'counts' }, `${r.counts.loyalSent} sent by loyal generals, ${r.counts.traitorSent} by traitors; ${r.counts.signaturesChecked} signature checks; ${dropped} dropped`),
      ),
      messageTable('sm-table', r, 'Every message in every round'),
      lieutenantTable('sm-lts', r),
      checkList('sm-checks', r.checks, 'What the page checked in this run'),
      v,
      singleWrong && allChecks
        ? h('div', { class: 'negative-claim', 'data-claim': 'negative' }, h('p', { class: 'negative-claim-title negative-head' }, 'What signed agreement does NOT guarantee'), h('p', {}, NEGATIVE_CLAIM), h('p', {}, `Here the commander was bribed: it signed ${other(inp.order)} and sent that one order to everyone. Every signature is genuine, every check passes, and the army retreats together — the wrong way.`))
        : '',
      rawData('sm-raw', 'The run as data: public keys, every message with its signatures, and each lieutenant’s V', { n: r.n, m: r.m, relayDepth: r.relayDepth, rounds: r.rounds, rightOrder: inp.order, commander: r.commander, traitors: r.traitors, publicKeys: r.publicKeys, records: r.records, lieutenants: r.lieutenants, counts: r.counts, checks: r.checks }),
    );
  }

  function retireIfChanged(): void {
    describeStrategy();
    if (shown && same(shown, read())) return;
    out.replaceChildren(evidenceRetired('The settings changed, so the run shown was retired: it belonged to other settings. Press “Draw fresh keys and run SM(m)”.'));
    out.querySelector('.evidence-retired')?.setAttribute('data-verdict', 'retired');
    shown = null;
  }
  for (const s of [nSel, mSel, sSel, oSel]) s.addEventListener('change', retireIfChanged);
  run.addEventListener('click', render);
  fixture.addEventListener('click', () => {
    nSel.value = '7';
    mSel.value = '2';
    sSel.value = 'consistent-bogus';
    oSel.value = 'ATTACK';
    describeStrategy();
    render();
  });
  describeStrategy();
  root.replaceChildren(
    panelIntro(
      'SM(m): signatures as evidence',
      'Now every order is signed. The commander signs its order; each lieutenant that receives an order it has not seen adds its own signature and passes it to everyone who has not signed it yet. A lieutenant keeps the set V of the different signed orders it has received and, at the end, obeys choice(V): the order, if V holds exactly one, otherwise RETREAT.',
      'Why this works: a traitorous commander who signs two different orders has signed evidence against itself, and the loyal lieutenants pass that evidence around until every one of them holds the same V. Run it with real Ed25519 keys, a traitor strategy and up to five traitors.',
    ),
    h('div', { class: 'controls sm-controls' },
      control('sm-n', 'Generals n', selectWrap(nSel)),
      control('sm-m', 'Traitors SM is built for, m', selectWrap(mSel), 'SM(m) needs m ≤ n − 2; larger values are refused.'),
      control('sm-strategy', 'What the traitors do', selectWrap(sSel)),
      control('sm-order', 'The right order (a loyal commander sends it)', selectWrap(oSel)),
    ),
    describe,
    h('div', { class: 'action-row' }, run),
    out,
    h('section', { class: 'fixture-card', 'aria-labelledby': 'sm-fixture-title' },
      h('h3', { id: 'sm-fixture-title' }, 'What agreement does not give you'),
      h('p', {}, 'A traitorous commander does not have to equivocate. If it signs one wrong order and sends it to everyone, the loyal generals agree on it — correctly, by the rules.'),
      fixture,
    ),
    note('info', 'Each message is signed with Ed25519 over a fixed encoding: a domain label, the round, the order, the chain of names so far and every earlier signature. So no one can change the order, drop or reorder a name, or replay an order in another round without breaking a loyal signature. The strategy “Loyal commander; traitors alter, repeat and delay orders” shows all three being dropped.'),
    note('caveat', h('span', { id: 'sm-assumptions' }, 'What the signatures rest on, and what they do not do. They prove who signed an order; they do not deliver it — the lockstep network does, and a silent commander still leaves every lieutenant with RETREAT. They are only as good as the public keys: every general must hold every other general’s right key before the run (trusted key distribution), and this page simply hands the keys out. And the signed bytes carry no session identifier. Each press of “Draw fresh keys and run SM(m)” draws new keys, so an order signed in one run cannot verify in another; a real system with long-lived keys would need a session id in the signed bytes to stop an old run’s orders being replayed, and this page does not build one.')),
    threatModel({
      attacker: 'Up to m generals, possibly including the commander, sharing their keys and sending anything they like.',
      access: 'Every message delivered to a traitor, the traitors’ own keys, and the protocol’s public keys. A loyal general’s signature only by having received it.',
      trusted: 'Ed25519 is unforgeable (LSP’s A4); every general already holds every other general’s correct public key (trusted key distribution, handed out by the page); messages arrive within their round (A1–A3) — the network delivers them, the signatures do not; loyal generals follow SM(m).',
      success: 'Two loyal lieutenants obey different orders, or a loyal lieutenant disobeys a loyal commander.',
      notShown: 'That the agreed order is a good one (see the fixture), that the keys belong to the right people, replay of orders across sessions with long-lived keys (each run here uses fresh keys and no session id), real network timing, or anything with more traitors than m.',
    }),
  );
  render();
}
