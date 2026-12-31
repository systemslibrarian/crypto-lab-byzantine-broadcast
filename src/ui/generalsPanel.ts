import { runOM } from '../proto/oral';
import { runSM } from '../proto/sm';
import { h, panelIntro, rawData, select, selectWrap, control, note } from './dom';
import { randomSeeds } from '../rng';

const NS = [3, 4, 5, 6, 7];


export function renderGeneralsPanel(root: HTMLElement): void {
  const n = select('gn-n', NS.map((x) => [String(x), `${x} generals`]), '7');
  const out = h('div', { id: 'gn-out', 'aria-live': 'polite' });
  function render(): void {
    const N = Number(n.value);
    const rows = Array.from({ length: N - 1 }, (_, m) => {
      const oral = runOM(N, m, 'ATTACK', [], () => null);
      const signed = runSM({ n: N, m, commanderOrder: 'ATTACK', traitors: [], seeds: randomSeeds(N) });
      return { m, oralBound: N > 3 * m, signedBound: m <= N - 2, rounds: m + 1, omMessages: oral.messages.length, smMessages: signed.counts.loyalSent, smSignatures: signed.counts.signaturesChecked };
    });
    out.replaceChildren(
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'What each approach survives, and what it costs', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'gn-table' },
          h('caption', {}, `${N} generals: the most traitors each approach is proved to survive, and the messages one honest run sends`),
          h('thead', {}, h('tr', {}, ...['Traitors m', 'Oral: n > 3m?', 'Signed: m ≤ n − 2?', 'Rounds (m + 1)', 'OM(m) messages', 'SM(m) messages'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...rows.map((r) => h('tr', { 'data-m': String(r.m) },
            h('th', { scope: 'row' }, String(r.m)),
            h('td', { 'data-field': 'oral' }, r.oralBound ? 'yes — OM(m) works' : 'no — impossible'),
            h('td', { 'data-field': 'signed' }, r.signedBound ? 'yes — SM(m) works' : 'no'),
            h('td', { class: 'num' }, String(r.rounds)),
            h('td', { class: 'num', 'data-field': 'om-messages' }, String(r.omMessages)),
            h('td', { class: 'num', 'data-field': 'sm-messages' }, String(r.smMessages)),
          ))),
        ),
      ),
      h('p', { class: 'help' }, 'The two yes/no columns are the theorems’ conditions (LSP Theorem 1 for oral messages, Theorem 2 for signed ones), not experiments. The message counts are real runs with every general loyal: OM(m) recursively relays every value, so its count grows like a factorial; SM(m) relays each new order once, with real Ed25519 signatures.'),
      rawData('gn-raw', 'The table as data', { n: N, rows }),
    );
  }
  n.addEventListener('change', render);
  root.replaceChildren(
    panelIntro(
      'The generals',
      'Several divisions of an army surround a city. Their generals can talk only by messenger, and they must all attack or all retreat — a split attack is a disaster. One general, the commander, gives the order; the others, the lieutenants, pass on what they heard. Some generals may be traitors who send whatever they like.',
      'Lamport, Shostak and Pease (1982) asked for two things. IC1: every loyal lieutenant obeys the same order. IC2: if the commander is loyal, every loyal lieutenant obeys the order it sent. The generals stand for computers that must agree — the copies of a database, the flight computers of an aircraft — and a traitor for a machine that fails in any way at all, even maliciously.',
    ),
    h('h3', {}, 'Two kinds of message'),
    h('ul', { class: 'plain-list', role: 'list' },
      h('li', {}, h('strong', {}, 'Oral messages'), ' — like a messenger’s spoken report. A traitor can claim it heard anything. Exhibit 02 shows that three generals cannot cope with one traitor this way, and that a fourth general fixes it.'),
      h('li', {}, h('strong', {}, 'Signed messages'), ' — an order carries the signature of everyone who passed it on, and a loyal general’s signature cannot be forged. A lie must now be signed, so it can be shown to others as evidence. Exhibit 03 runs SM(m) with real Ed25519; Exhibit 04 shows why it needs m + 1 rounds.'),
    ),
    h('div', { class: 'controls' }, control('gn-n', 'How many generals?', selectWrap(n))),
    out,
    note('info', 'Exhibit 05 drops the clock altogether: Bracha’s reliable broadcast (1987) works when messages can be delayed for any time, as long as each one eventually arrives. Not built here: randomized asynchronous agreement (such as Cachin, Kursawe and Shoup’s), and real networks — every message on this page travels inside your browser.'),
  );
  render();
}
