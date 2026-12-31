import { everyOM1FourGeneralScenario, everyRule, FIGURES, NAMED_RULES, threeGenerals, type RuleTable, type ThreeRun } from '../proto/oral';
import { name } from '../proto/types';
import { control, h, note, panelIntro, rawData, select, selectWrap, threatModel, toneChip, verdict } from './dom';

const ruleText = (r: RuleTable): string => `AA→${r.AA[0]} AR→${r.AR[0]} RA→${r.RA[0]} RR→${r.RR[0]}`;

function figureCard(f: (typeof FIGURES)[number], run: ThreeRun): HTMLElement {
  return h(
    'article',
    { class: 'figure-card', id: `tg-${f.id}`, 'data-figure': f.id, 'data-ic1': String(run.ic1), 'data-ic2': String(run.ic2) },
    h('h4', {}, f.label),
    h('ol', { class: 'msg-steps', role: 'list', 'aria-label': 'Messages, in order' },
      ...run.messages.map((m) => h('li', { 'data-from': String(m.from), 'data-to': String(m.to) },
        `${name(m.from)} → ${name(m.to)}: `,
        m.from === 0 ? h('strong', {}, m.says) : h('span', {}, '“the commander said ', h('strong', {}, m.says), '”'),
        run.traitor === m.from ? h('span', { class: 'msg-flag' }, ' (traitor)') : '',
      ))),
    h('dl', { class: 'msg-fields' },
      ...run.views.flatMap((v) => [
        h('dt', {}, `L${v.lieutenant}’s view`),
        h('dd', { 'data-view': String(v.lieutenant) }, `commander said ${v.fromCommander}, the other says ${v.otherSays} — bytes `, h('code', {}, v.bytes)),
      ]),
      ...run.decisions.flatMap((d) => [h('dt', {}, `L${d.lieutenant} obeys`), h('dd', { 'data-decision': String(d.lieutenant) }, d.order)]),
    ),
    h('p', { class: 'chip-row' },
      run.ic1 ? toneChip('optimal', 'IC1 holds', 'ic1-holds') : toneChip('alarm', 'IC1 broken: loyal lieutenants disagree', 'ic1-broken'),
      ' ',
      run.ic2 ? toneChip('optimal', run.traitor === 0 ? 'IC2 holds (vacuous: the commander is the traitor)' : 'IC2 holds', 'ic2-holds') : toneChip('alarm', 'IC2 broken: a loyal lieutenant disobeys the loyal commander', 'ic2-broken'),
    ),
  );
}

export function renderThreePanel(root: HTMLElement): void {
  const rule = select('tg-rule', NAMED_RULES.map((r) => [r.id, r.label]), 'majority');
  const out = h('div', { id: 'tg-out', 'aria-live': 'polite' });
  const allRun = h('button', { type: 'button', class: 'btn', id: 'tg-all-run' }, 'Run all 16 decision rules against all 12 one-traitor scenarios');
  const allOut = h('div', { id: 'tg-all-out', 'aria-live': 'polite' });
  const fourRun = h('button', { type: 'button', class: 'btn', id: 'tg-four-run' }, 'Add a fourth general: run OM(1) against every behaviour of one traitor');
  const fourOut = h('div', { id: 'tg-four-out', 'aria-live': 'polite' });

  function render(): void {
    const chosen = NAMED_RULES.find((r) => r.id === rule.value)!;
    const runs = FIGURES.map((f) => threeGenerals(f, chosen.rule));
    const [f1, f2, f3] = runs;
    const l1Same = f1.views.find((v) => v.lieutenant === 1)!.bytes === f2.views.find((v) => v.lieutenant === 1)!.bytes;
    const l2Same = f2.views.find((v) => v.lieutenant === 2)!.bytes === f3.views.find((v) => v.lieutenant === 2)!.bytes;
    const broken = runs.find((r) => !r.ic1 || !r.ic2);
    const which = broken ? FIGURES[runs.indexOf(broken)] : null;
    out.replaceChildren(
      h('ul', { class: 'check-list', role: 'list', 'aria-label': 'The same view in two scenarios', id: 'tg-same' },
        h('li', { class: `check ${l1Same ? 'check-pass' : 'check-fail'}`, 'data-check': 'l1-same', 'data-ok': String(l1Same) }, h('span', { class: 'check-icon', 'aria-hidden': 'true' }, l1Same ? '=' : '≠'), h('span', {}, `Lieutenant 1 sees the same bytes in Figure 1 and Figure 2: `, h('code', {}, f1.views[0].bytes), l1Same ? ' in both' : ' — they differ')),
        h('li', { class: `check ${l2Same ? 'check-pass' : 'check-fail'}`, 'data-check': 'l2-same', 'data-ok': String(l2Same) }, h('span', { class: 'check-icon', 'aria-hidden': 'true' }, l2Same ? '=' : '≠'), h('span', {}, `Lieutenant 2 sees the same bytes in Figure 2 and its mirror: `, h('code', {}, f3.views[0].bytes), l2Same ? ' in both' : ' — they differ')),
      ),
      h('div', { class: 'figure-grid' }, ...FIGURES.map((f, i) => figureCard(f, runs[i]))),
      broken && which
        ? verdict('alarm', `THIS RULE FAILS — ${which.id === 'fig2' ? 'in Figure 2' : which.id === 'fig1' ? 'in Figure 1' : 'in Figure 1’s mirror'}, ${!broken.ic1 ? 'the loyal lieutenants disagree (IC1)' : 'a loyal lieutenant disobeys the loyal commander (IC2)'}. Whatever a lieutenant decides on a view, it decides in every scenario that gives it that view.`)
        : verdict('pass', 'THIS RULE PASSED THESE THREE FIGURES.'),
      rawData('tg-raw', 'The three scenarios as data', { rule: chosen.id, table: chosen.rule, runs }),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', broken ? 'rule-fails' : 'rule-passes');
  }

  function runAll(): void {
    const verdicts = everyRule();
    const passing = verdicts.filter((v) => v.passes).length;
    allOut.replaceChildren(
      h(
        'div',
        { class: 'table-wrap', role: 'region', 'aria-label': 'Every decision rule and the first scenario that breaks it', tabindex: '0' },
        h(
          'table',
          { class: 'compare-table', id: 'tg-all' },
          h('caption', {}, 'Each rule maps a view (commander said, other lieutenant says) to an order: A = ATTACK, R = RETREAT. The first of the 12 scenarios that breaks it is shown.'),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Rule'), h('th', { scope: 'col' }, 'First broken scenario'), h('th', { scope: 'col' }, 'Result'))),
          h('tbody', {}, ...verdicts.map((v, i) => h('tr', { 'data-rule': String(i), 'data-passes': String(v.passes) },
            h('th', { scope: 'row' }, h('code', {}, ruleText(v.rule))),
            h('td', {}, v.broken ? `${v.broken.scenario} breaks ${v.broken.condition}` : '—'),
            h('td', {}, v.passes ? toneChip('optimal', 'survives', 'survives') : toneChip('alarm', 'fails', 'fails')),
          ))),
        ),
      ),
      passing === 0
        ? verdict('alarm', `NO RULE SURVIVES — 0 of 16 decision rules satisfy IC1 and IC2 in all 12 scenarios of this message pattern.`)
        : verdict('fail', `${passing} of 16 rules survived — that contradicts LSP §2.`),
      rawData('tg-all-raw', 'Every rule’s verdict as data', verdicts),
    );
    allOut.querySelector('.verdict')?.setAttribute('data-verdict', passing === 0 ? 'no-rule-survives' : 'a-rule-survives');
  }

  function runFour(): void {
    const all = everyOM1FourGeneralScenario();
    const ok = all.filter((s) => s.run.ic1 && s.run.ic2).length;
    const example = all.find((s) => s.traitor === 0 && s.lies.join() === 'ATTACK,ATTACK,RETREAT')!;
    fourOut.replaceChildren(
      h('p', {}, `Example: a traitorous commander tells L1 and L2 ATTACK and L3 RETREAT. Every lieutenant then relays what it heard, and each takes the majority of three values.`),
      h('dl', { class: 'msg-fields', id: 'tg-four-example' },
        ...example.run.outputs.flatMap((o) => [h('dt', {}, `L${o.id} obeys`), h('dd', {}, o.value)]),
      ),
      ok === all.length
        ? verdict('pass', `OM(1) HOLDS — IC1 and IC2 in all ${all.length} behaviours of one traitor among four generals: the traitor is any of the four and chooses each of its messages freely.`)
        : verdict('fail', `OM(1) failed in ${all.length - ok} of ${all.length} scenarios.`),
      rawData('tg-four-raw', 'Every four-general scenario as data', all.map((s) => ({ traitor: s.traitor, order: s.order, lies: s.lies, outputs: s.run.outputs, ic1: s.run.ic1, ic2: s.run.ic2 }))),
    );
    fourOut.querySelector('.verdict')?.setAttribute('data-verdict', ok === all.length ? 'om1-holds' : 'om1-fails');
  }

  rule.addEventListener('change', render);
  allRun.addEventListener('click', runAll);
  fourRun.addEventListener('click', runFour);
  root.replaceChildren(
    panelIntro(
      'Three generals, one traitor',
      'A commander and two lieutenants; one of the three is a traitor, and messages are oral. The commander sends its order; each lieutenant tells the other what it heard. Then each lieutenant decides — and it can only use what it saw.',
      'In Figure 1 the commander is loyal and says ATTACK, and Lieutenant 2 lies that it heard RETREAT. In Figure 2 the commander is the traitor and tells each lieutenant something different. Lieutenant 1 sees exactly the same thing in both. Pick the rule the lieutenants use and watch at least one figure fail.',
    ),
    h('div', { class: 'controls' }, control('tg-rule', 'The lieutenants’ decision rule', selectWrap(rule), 'Each loyal lieutenant applies this rule to its own view: what the commander said, and what the other lieutenant says the commander said.')),
    out,
    h('h3', {}, 'Every rule, not just four'),
    h('p', {}, 'A view is one of four pairs, so there are 16 possible rules. The scenarios are every way one traitor can act here: a traitorous commander sends any pair of orders (4), or a lieutenant lies about either order (2 × 2 × 2). IC2 against a lying lieutenant forces “trust the commander”; that rule then splits the lieutenants of an equivocating commander.'),
    h('div', { class: 'action-row' }, allRun),
    allOut,
    note('caveat', 'This checks every decision rule for THIS message pattern — one order, one report. The theorem says more: no algorithm at all, with any number of rounds, lets three generals cope with one traitor using oral messages, and no algorithm lets fewer than 3m + 1 generals cope with m (LSP §2, by having each of three generals simulate a third of the others; Pease, Shostak and Lamport 1980 give the rigorous proof).'),
    h('h3', {}, 'A fourth general'),
    h('p', {}, 'With four generals and one traitor, OM(1) works: each lieutenant hears the commander once and the other three lieutenants’ reports, and takes the majority (RETREAT if there is none). Two loyal voices outvote one lie.'),
    h('div', { class: 'action-row' }, fourRun),
    fourOut,
    threatModel({
      attacker: 'One general — the commander or a lieutenant — sending any oral messages it likes.',
      access: 'Every message it sends. Oral messages carry no proof of what anyone else said.',
      trusted: 'Messages arrive, and the receiver knows the sender (LSP’s A1–A3).',
      success: 'A loyal lieutenant disobeys a loyal commander, or two loyal lieutenants obey different orders.',
      notShown: 'Algorithms with more rounds or other message patterns — for those, the proof by simulation in LSP §2. Signed messages are Exhibit 03.',
    }),
  );
  render();
}
