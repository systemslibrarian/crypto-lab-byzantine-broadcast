/**
 * Bracha's broadcast (Fig. 1). Thresholds are pinned from the paper (see bracha.ts);
 * the expected accepts in each constructed schedule are worked by hand in the comments.
 */
import { describe, expect, it } from 'vitest';
import { brokenThresholds, runBracha, thresholds, BRACHA_IDS, BRACHA_RESILIENCE, type BMsg, type BrachaConfig, type FaultyStrategy } from './bracha';
import { BRACHA_SCENARIOS, fifo, fuzzFaulty, prioritise, randomScheduler, silentFaulty } from '../adv/bracha';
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

/*
 * Review of 2026-12-31, B1: no delivery is reported apart from delivered agreement; a
 * partial acceptance is a violation; a run cut off by its budget is inconclusive. Every
 * expected value below is worked by hand from Fig. 1 in the comments, not read off a run.
 */
describe('review B1: outcomes — delivered, no delivery, violated, inconclusive', () => {
  it('B1 silent sender: nothing is sent, nothing accepted — outcome no-delivery, not delivered', () => {
    // The faulty sender sends no initial; correct processes only ever react to messages, so
    // nobody sends anything: 0 deliveries, 0 of 3 accept. Agreement and totality hold vacuously.
    const r = runBracha({ n: 4, t: 1, sender: 0, value: 'ATTACK', faulty: [0], strategy: silentFaulty, scheduler: fifo });
    expect(r.messages).toBe(0);
    expect(r.completed).toBe(true);
    expect([r.acceptedCount, r.correctCount]).toEqual([0, 3]);
    expect([r.validity, r.agreement, r.totality]).toEqual([true, true, true]);
    expect(r.outcome).toBe('no-delivery');
    // The page's curated scenario is this run.
    const s = scenario('silent-sender');
    expect(runBracha(base('silent-sender')).outcome).toBe('no-delivery');
    expect([s.senderFaulty, s.faulty]).toEqual([true, [0]]);
  });

  it('B1 honest sender: all three correct processes accept the sender’s value — outcome delivered', () => {
    // Silent faulty process 3, FIFO: 4 initial + 3 × 4 echo + 3 × 4 ready = 28 deliveries.
    const r = runBracha(base('silent', { scheduler: fifo }));
    expect([r.acceptedCount, r.correctCount, r.messages]).toEqual([3, 3, 28]);
    expect(r.outcome).toBe('delivered');
  });

  // A faulty sender: initial and echo ATTACK to processes 1 and 2 only, and one READY ATTACK to process 1.
  const halfSender: FaultyStrategy = {
    id: 'half',
    start: (self) => [
      ...[1, 2].flatMap((to) => [{ from: self, to, kind: 'initial' as const, value: 'ATTACK' as const }, { from: self, to, kind: 'echo' as const, value: 'ATTACK' as const }]),
      { from: self, to: 1, kind: 'ready' as const, value: 'ATTACK' as const },
    ],
    onReceive: () => [],
  };

  it('B1 partial acceptance under a deliberately broken threshold (READY amplification switched off) is a violation, never a delivery', () => {
    // Echo quorum 3, accept 3, amplification off (READY threshold 5 > n). P1 and P2 echo ATTACK
    // on the initial; each sees echoes {P0, P1, P2} = 3 → READY. P3 has no initial and sees only
    // {P1, P2} = 2 echoes → never echoes or readies. READYs: P1 gets {P0, P1, P2} = 3 → accepts;
    // P2 and P3 get {P1, P2} = 2 → never. So 1 of 3 accept: totality is broken.
    const r = runBracha({ n: 4, t: 1, sender: 0, value: 'ATTACK', faulty: [0], strategy: halfSender, scheduler: fifo, thresholds: { echo: 3, ready: 5, accept: 3 } });
    expect(r.broken).toBe(true);
    expect(r.processes.map((p) => p.accepted)).toEqual([null, 'ATTACK', null, null]);
    expect([r.acceptedCount, r.correctCount]).toEqual([1, 3]);
    expect(r.totality).toBe(false);
    expect(r.agreement).toBe(true);
    expect(r.outcome).toBe('violated');
  });

  it('B1 the same faulty sender with Bracha’s thresholds: READY amplification (t + 1 = 2) brings P2 and P3 along — delivered', () => {
    // P3 receives READY from P1 and P2 = 2 = t + 1 → echoes and readies ATTACK; then P2 and P3 each
    // hold READY from {P1, P2, P3} = 3 = 2t + 1 → accept.
    const r = runBracha({ n: 4, t: 1, sender: 0, value: 'ATTACK', faulty: [0], strategy: halfSender, scheduler: fifo });
    expect(r.processes.map((p) => p.accepted)).toEqual([null, 'ATTACK', 'ATTACK', 'ATTACK']);
    expect(r.outcome).toBe('delivered');
  });

  // A faulty process that answers every message it receives with another to itself: the pool never empties.
  const chatter: FaultyStrategy = {
    id: 'chatter',
    start: (self) => [{ from: self, to: self, kind: 'echo', value: 'ATTACK' }],
    onReceive: (self) => [{ from: self, to: self, kind: 'echo', value: 'ATTACK' }],
  };

  it('B1 budget exhaustion is inconclusive: undecided properties, never delivered and never broken', () => {
    // Pool: 4 initials, then P3's echo to itself. Delivering P3's messages first, each delivery
    // makes another, so all 100 deliveries go to P3 and the correct sender’s initials still wait.
    const r = runBracha({ n: 4, t: 1, sender: 0, value: 'ATTACK', faulty: [3], strategy: chatter, scheduler: prioritise((m: BMsg) => m.from === 3), maxSteps: 100 });
    expect(r.completed).toBe(false);
    expect([r.messages, r.budget]).toEqual([100, 100]);
    expect(r.steps.every((s) => s.from === 3 && s.to === 3)).toBe(true);
    expect(r.acceptedCount).toBe(0);
    // Treated as finished, a correct sender with no accepts would read as "validity broken".
    expect([r.validity, r.agreement, r.totality]).toEqual([null, null, null]);
    expect(r.outcome).toBe('inconclusive');
  });

  it('B1 an accept that is already wrong stays a violation when the run is cut short (24 vs 25 deliveries)', () => {
    // Broken mode (READY amplification 1), fake READY delivered first. Pool: initials 0→0..3,
    // P3 echo →0..3, P3 ready →0..3. Steps 1–4 P3's echoes (no effect); 5–7 P3's READY reaches
    // P0, P1, P2: one READY ≥ 1 → each echoes and readies RETREAT; 8 at P3. Then oldest first:
    // 9–12 initials (no effect), 13–16 P0's echo, 17–20 P0's ready (P0 now has READY from
    // {P3, P0} = 2), 21–24 P1's echo, 25 P1's ready reaches P0: 3 = 2t + 1 → P0 accepts RETREAT.
    const cut = (maxSteps: number) => runBracha(base('fake-ready', { thresholds: brokenThresholds(4, 1), maxSteps }));
    const at24 = cut(24);
    expect([at24.completed, at24.acceptedCount, at24.outcome]).toEqual([false, 0, 'inconclusive']);
    const at25 = cut(25);
    expect(at25.completed).toBe(false);
    expect(at25.processes[0]).toMatchObject({ accepted: 'RETREAT', acceptedAt: 25 });
    expect(at25.validity).toBe(false);
    expect(at25.outcome).toBe('violated');
  });
});

describe('review B3: malformed process ids are refused before anything runs', () => {
  it('FAIL-CLOSED B3: an out-of-range or non-integer sender is refused (a phantom sender would otherwise be obeyed)', () => {
    for (const sender of [4, -1, 1.5, Number.NaN, 99]) {
      expect(() => runBracha({ ...base('silent'), sender }), `sender ${sender}`).toThrow(BRACHA_IDS);
    }
  });

  it('FAIL-CLOSED B3: an out-of-range or non-integer faulty id is refused (it would add a phantom fifth voice)', () => {
    for (const faulty of [[4], [-1], [2.5], [Number.NaN]]) {
      expect(() => runBracha({ ...base('silent'), faulty }), `faulty ${faulty}`).toThrow(BRACHA_IDS);
    }
  });

  it('FAIL-CLOSED B3: a faulty id named twice is refused, even when the list is within t', () => {
    expect(() => runBracha({ n: 7, t: 2, sender: 0, value: 'ATTACK', faulty: [5, 5], strategy: silentFaulty, scheduler: fifo })).toThrow(BRACHA_IDS);
    // The well-formed neighbours still run.
    expect(runBracha({ n: 7, t: 2, sender: 0, value: 'ATTACK', faulty: [5, 6], strategy: silentFaulty, scheduler: fifo }).outcome).toBe('delivered');
    expect(runBracha({ n: 4, t: 1, sender: 3, value: 'ATTACK', faulty: [], strategy: silentFaulty, scheduler: fifo }).outcome).toBe('delivered');
  });
});
