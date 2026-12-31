/**
 * Oral messages. Expected outcomes are LSP §2's argument and Theorem 1, worked by hand:
 * IC2 against a lying L2 forces a rule to obey the commander whatever L2 says; that rule
 * then splits the lieutenants of an equivocating commander — so no rule passes.
 */
import { describe, expect, it } from 'vitest';
import { allRules, allThreeScenarios, applyRule, everyOM1FourGeneralScenario, everyRule, FIGURES, majority, NAMED_RULES, ORAL_IDS, runOM, threeGenerals } from './oral';
import { ORDERS, type Order } from './types';
import { seeded } from '../testing/seeded';

describe('Three generals, one traitor (LSP §2) — acceptance check A', () => {
  it('Lieutenant 1’s view is byte-for-byte the same in Figure 1 and Figure 2; Lieutenant 2’s in Figure 2 and its mirror', () => {
    const rule = NAMED_RULES[0].rule;
    const [f1, f2, f3] = FIGURES.map((f) => threeGenerals(f, rule));
    const view = (r: typeof f1, l: number) => r.views.find((v) => v.lieutenant === l)!.bytes;
    // L1 heard ATTACK from the commander (0x01) and "he said RETREAT" (0x02) from L2.
    expect(view(f1, 1)).toBe('010102');
    expect(view(f2, 1)).toBe('010102');
    expect(view(f2, 2)).toBe('020201');
    expect(view(f3, 2)).toBe('020201');
  });

  it('so whatever L1 decides on that view is decided in both — and the correct outputs differ: ATTACK in Figure 1 (IC2), and in Figure 2 it must match L2', () => {
    for (const { rule } of NAMED_RULES) {
      const [f1, f2] = FIGURES.map((f) => threeGenerals(f, rule));
      expect(f1.decisions.find((d) => d.lieutenant === 1)!.order).toBe(f2.decisions.find((d) => d.lieutenant === 1)!.order);
    }
    // Trust the commander: Figure 1 passes, Figure 2 splits (IC1).
    const trust = NAMED_RULES.find((r) => r.id === 'commander')!.rule;
    expect(threeGenerals(FIGURES[0], trust).ic2).toBe(true);
    expect(threeGenerals(FIGURES[1], trust).ic1).toBe(false);
    // Majority with RETREAT on a tie: Figure 2 agrees, Figure 1 disobeys the loyal commander (IC2).
    const maj = NAMED_RULES[0].rule;
    expect(threeGenerals(FIGURES[1], maj).ic1).toBe(true);
    expect(threeGenerals(FIGURES[0], maj).ic2).toBe(false);
  });

  it('all 16 decision rules × all 12 one-traitor scenarios: no rule satisfies IC1 and IC2 in every scenario', () => {
    expect(allRules()).toHaveLength(16);
    expect(new Set(allRules().map((r) => JSON.stringify(r))).size).toBe(16);
    expect(allThreeScenarios()).toHaveLength(12);
    const verdicts = everyRule();
    expect(verdicts.filter((v) => v.passes)).toHaveLength(0);
    // The only rule that survives every lying lieutenant is "trust the commander", and it fails IC1.
    const trust = verdicts.find((v) => ORDERS.every((a) => ORDERS.every((b) => applyRule(v.rule, a, b) === a)))!;
    expect(trust.broken!.condition).toBe('IC1');
    const ic2Everywhere = allRules().filter((rule) => allThreeScenarios().every((s) => threeGenerals(s, rule).ic2));
    expect(ic2Everywhere).toEqual([trust.rule]);
  });
});

describe('OM(m) (LSP §3)', () => {
  it('majority: more than half, otherwise RETREAT', () => {
    expect(majority(['ATTACK', 'ATTACK', 'RETREAT'])).toBe('ATTACK');
    expect(majority(['ATTACK', 'RETREAT'])).toBe('RETREAT');
    expect(majority(['ATTACK', 'ATTACK', 'RETREAT', 'RETREAT'])).toBe('RETREAT');
    expect(majority([])).toBe('RETREAT');
  });

  it('message count: (n − 1) + (n − 1)(n − 2) + … — 9 for OM(1) with n = 4, 156 for OM(2) with n = 7', () => {
    expect(runOM(4, 1, 'ATTACK', [], () => null).messages).toHaveLength(3 + 3 * 2);
    expect(runOM(7, 2, 'ATTACK', [], () => null).messages).toHaveLength(6 + 6 * 5 + 6 * 5 * 4);
  });

  it('four generals, one traitor: all 32 behaviours of the traitor keep IC1 and IC2 (Theorem 1)', () => {
    const all = everyOM1FourGeneralScenario();
    expect(all).toHaveLength(32);
    for (const s of all) expect(s.run.ic1 && s.run.ic2, `${s.traitor} ${s.order} ${s.lies}`).toBe(true);
  });

  it('a traitorous commander of four sends ATTACK, ATTACK, RETREAT: each loyal lieutenant takes majority(A, A, R) = ATTACK', () => {
    const r = runOM(4, 1, 'ATTACK', [0], (_p, _f, to) => (to === 3 ? 'RETREAT' : 'ATTACK'));
    expect(r.outputs.map((o) => o.value)).toEqual(['ATTACK', 'ATTACK', 'ATTACK']);
  });

  it('seeded fuzzing (a sample): OM(2) with seven generals and two random liars keeps IC1 and IC2 in 200 runs', () => {
    const rng = seeded(7);
    for (let s = 0; s < 200; s++) {
      const pool = [0, 1, 2, 3, 4, 5, 6];
      const traitors = [pool.splice(Math.floor(rng() * 7), 1)[0], pool.splice(Math.floor(rng() * 6), 1)[0]];
      const order: Order = rng() < 0.5 ? 'ATTACK' : 'RETREAT';
      const r = runOM(7, 2, order, traitors, () => (rng() < 0.1 ? null : rng() < 0.5 ? 'ATTACK' : 'RETREAT'));
      expect(r.ic1 && r.ic2, `run ${s}`).toBe(true);
    }
  });

  it('FAIL-CLOSED: OM(m) refuses m > n − 2 and n outside 2..10', () => {
    expect(() => runOM(3, 2, 'ATTACK', [], () => null)).toThrow('m ≤ n − 2');
    expect(() => runOM(11, 1, 'ATTACK', [], () => null)).toThrow('n must be');
  });
});

describe('review B3: OM(m) refuses malformed traitor ids', () => {
  it('FAIL-CLOSED B3: a traitor id outside 0..n − 1, non-integer or named twice is refused', () => {
    for (const traitors of [[4], [-1], [1.5], [2, 2]]) {
      expect(() => runOM(4, 1, 'ATTACK', traitors, () => 'RETREAT'), `traitors ${traitors}`).toThrow(ORAL_IDS);
    }
    // Well-formed: one traitor among four, OM(1) — IC1 and IC2 (Theorem 1).
    const ok = runOM(4, 1, 'ATTACK', [3], () => 'RETREAT');
    expect(ok.ic1 && ok.ic2).toBe(true);
  });
});
