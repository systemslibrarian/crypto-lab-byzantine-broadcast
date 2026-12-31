/**
 * Bracha's broadcast (Fig. 1). Thresholds are pinned from the paper (see bracha.ts);
 * the expected accepts in each constructed schedule are worked by hand in the comments.
 */
import { describe, expect, it } from 'vitest';
import { brokenThresholds, runBracha, thresholds, BRACHA_RESILIENCE, type BrachaConfig } from './bracha';
import { BRACHA_SCENARIOS, fifo, fuzzFaulty, randomScheduler, silentFaulty } from '../adv/bracha';
import { seeded } from '../testing/seeded';

const scenario = (id: string) => BRACHA_SCENARIOS.find((s) => s.id === id)!;
const base = (id: string, extra: Partial<BrachaConfig> = {}): BrachaConfig => {
  const s = scenario(id);
  return { n: 4, t: 1, sender: 0, value: 'ATTACK', faulty: s.faulty, strategy: s.strategy, scheduler: s.adversarial, ...extra };
};
const accepted = (r: ReturnType<typeof runBracha>) => r.processes.filter((p) => p.correct).map((p) => p.accepted);

describe('Bracha thresholds (Fig. 1, Lemmas 1 and 4)', () => {
  it('echo quorum is the least count above (n+t)/2; READY amplification t+1; accept 2t+1', () => {
    expect(thresholds(4, 1)).toEqual({ echo: 3, ready: 2, accept: 3 }); // (4+1)/2 = 2.5 → 3
    expect(thresholds(7, 2)).toEqual({ echo: 5, ready: 3, accept: 5 }); // 4.5 → 5
    expect(thresholds(10, 3)).toEqual({ echo: 7, ready: 4, accept: 7 }); // 6.5 → 7
    expect(thresholds(5, 1)).toEqual({ echo: 4, ready: 2, accept: 3 }); // 3 → more than 3 is 4
  });
});

describe('Bracha: constructed worst-case schedules, n = 4, t = 1 (acceptance check D)', () => {
  it('validity: a correct sender’s ATTACK is accepted by all three correct processes even when the faulty one fakes READY for RETREAT first', () => {
    const r = runBracha(base('fake-ready'));
    expect(accepted(r)).toEqual(['ATTACK', 'ATTACK', 'ATTACK']);
    expect(r.validity && r.agreement && r.totality).toBe(true);
    // The fake READY reached every correct process before anything else, and moved none of them.
    expect(r.steps.slice(0, 3).every((s) => s.from === 3 && s.kind === 'echo')).toBe(true);
  });

  it('BROKEN mode — READY amplification at t: one fake READY makes every correct process accept RETREAT; validity fails', () => {
    const r = runBracha(base('fake-ready', { thresholds: brokenThresholds(4, 1) }));
    expect(r.broken).toBe(true);
    expect(accepted(r)).toEqual(['RETREAT', 'RETREAT', 'RETREAT']);
    expect(r.validity).toBe(false);
  });

  it('agreement: an equivocating sender (ATTACK to 1 and 2, RETREAT to 3) — all three accept ATTACK; RETREAT never reaches the echo quorum', () => {
    const r = runBracha(base('equivocate'));
    expect(accepted(r)).toEqual(['ATTACK', 'ATTACK', 'ATTACK']);
    expect(r.processes[3].echo).toBe('RETREAT');
    expect(r.agreement && r.totality).toBe(true);
  });

  it('totality: process 3 never receives an initial message, is served last, and still accepts — after processes 1 and 2', () => {
    const r = runBracha(base('partial'));
    expect(accepted(r)).toEqual(['ATTACK', 'ATTACK', 'ATTACK']);
    expect(r.steps.some((s) => s.to === 3 && s.kind === 'initial')).toBe(false);
    const at = (id: number) => r.processes[id].acceptedAt!;
    expect(at(3)).toBeGreaterThan(at(1));
    expect(at(3)).toBeGreaterThan(at(2));
    expect(r.totality).toBe(true);
  });

  it('a silent faulty process: the three correct processes (n − t) suffice for every quorum', () => {
    for (const scheduler of [fifo, scenario('silent').adversarial]) {
      const r = runBracha(base('silent', { scheduler }));
      expect(accepted(r)).toEqual(['ATTACK', 'ATTACK', 'ATTACK']);
    }
  });

  it('a correct process sends at most one echo and one ready (Fig. 1): 4 initial + 3×4 echo + 3×4 ready = 28 deliveries with a silent faulty process', () => {
    const r = runBracha(base('silent', { scheduler: fifo }));
    expect(r.messages).toBe(28);
  });
});

describe('Bracha: seeded fuzzing of schedules and faulty behaviour (labelled: a sample, not exhaustive)', () => {
  it('600 runs, n = 4, t = 1, faulty sender or faulty receiver: validity, agreement and totality every time', () => {
    const rng = seeded(42);
    let acceptedSomewhere = 0;
    for (let s = 0; s < 600; s++) {
      const faulty = Math.floor(rng() * 4);
      const r = runBracha({ n: 4, t: 1, sender: 0, value: rng() < 0.5 ? 'ATTACK' : 'RETREAT', faulty: [faulty], strategy: fuzzFaulty(rng), scheduler: randomScheduler(rng) });
      expect(r.validity, `run ${s}`).toBe(true);
      expect(r.agreement, `run ${s}`).toBe(true);
      expect(r.totality, `run ${s}`).toBe(true);
      if (r.processes.some((p) => p.correct && p.accepted)) acceptedSomewhere++;
    }
    expect(acceptedSomewhere).toBeGreaterThan(400);
  });

  it('n = 7, t = 2: 200 fuzzed runs with two faulty processes keep all three properties', () => {
    const rng = seeded(43);
    for (let s = 0; s < 200; s++) {
      const r = runBracha({ n: 7, t: 2, sender: 0, value: 'ATTACK', faulty: rng() < 0.5 ? [0, 6] : [5, 6], strategy: fuzzFaulty(rng, 60), scheduler: randomScheduler(rng) });
      expect(r.validity && r.agreement && r.totality, `run ${s}`).toBe(true);
    }
  });
});

describe('Bracha: fail closed', () => {
  it('FAIL-CLOSED: t ≥ n/3 is refused, as are more faulty processes than t', () => {
    expect(() => runBracha({ ...base('silent'), n: 3, t: 1 })).toThrow(BRACHA_RESILIENCE);
    expect(() => runBracha({ ...base('silent'), faulty: [2, 3] })).toThrow('At most t = 1');
  });

  it('FAIL-CLOSED: a faulty process cannot speak as another; an out-of-range scheduler pick is refused', () => {
    const impostor = { id: 'impostor', start: () => [{ from: 0, to: 1, kind: 'initial' as const, value: 'RETREAT' as const }], onReceive: () => [] };
    expect(() => runBracha({ ...base('silent'), strategy: impostor })).toThrow('only as itself');
    expect(() => runBracha({ ...base('silent'), strategy: silentFaulty, scheduler: () => 99 })).toThrow('not in the pool');
  });
});
