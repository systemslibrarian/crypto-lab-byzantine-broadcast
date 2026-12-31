/**
 * SM(m) — expected outcomes come from LSP §4 (Theorem 2 and the algorithm's steps) and
 * from hand counts written next to each assertion, never from a run of this code.
 * Deterministic correctness and curated adversaries first; seeded fuzzing is labelled.
 */
import { describe, expect, it } from 'vitest';
import { choice, LoyalLieutenant, runSM, VACUOUS_MESSAGE, type SmAdversary, type SmConfig } from './sm';
import { consistentBogus, equivocate, forwardOne, fuzz, lateChain, selective, silent, STRATEGIES, tamper, traitorsFor } from '../adv/sm';
import { keyFromSeed, sign, smSignedBytes, verify } from '../sig/ed25519';
import { seeded, seededBytes } from '../testing/seeded';
import type { Order } from './types';

const seedsFor = (n: number, s = 1): Uint8Array[] => {
  const draw = seededBytes(s);
  return Array.from({ length: n }, () => draw(32));
};
const cfg = (n: number, m: number, traitors: number[], adversary: SmAdversary | undefined, extra: Partial<SmConfig> = {}): SmConfig =>
  ({ n, m, commanderOrder: 'ATTACK', traitors, seeds: seedsFor(n, n * 10 + m), adversary, ...extra });
const loyalChoices = (r: ReturnType<typeof runSM>): (Order | null)[] => r.lieutenants.filter((l) => l.loyal).map((l) => l.choice);
/** n = 7: commander + m − 1 traitor lieutenants (the highest-numbered). */
const commanderPlus = (m: number): number[] => [0, ...Array.from({ length: m - 1 }, (_, i) => 6 - i)].sort((a, b) => a - b);

describe('choice(V) (LSP §4 requirements, Dolev–Strong’s rule)', () => {
  it('choice({v}) = v; choice(∅) = RETREAT; two orders → RETREAT', () => {
    expect(choice(['ATTACK'])).toBe('ATTACK');
    expect(choice(['RETREAT'])).toBe('RETREAT');
    expect(choice([])).toBe('RETREAT');
    expect(choice(['ATTACK', 'RETREAT'])).toBe('RETREAT');
  });
});

describe('SM(m): deterministic correctness', () => {
  it('all loyal, n = 7, m = 0..5: everyone obeys ATTACK in m + 1 rounds; 6 messages for m = 0, else 6 + 6·5 = 36', () => {
    for (let m = 0; m <= 5; m++) {
      const r = runSM(cfg(7, m, [], undefined));
      expect(r.rounds).toBe(m + 1);
      expect(loyalChoices(r)).toEqual(new Array(6).fill('ATTACK'));
      for (const l of r.lieutenants) expect(l.V).toEqual(['ATTACK']);
      // Round 0: the commander's 6. Round 1 (m ≥ 1): each lieutenant relays to the 5 others; all already know ATTACK.
      expect(r.counts.loyalSent).toBe(m === 0 ? 6 : 36);
      expect(r.counts.accepted).toBe(6);
      expect(r.counts.known).toBe(m === 0 ? 0 : 30);
      expect(r.agreement && r.validity).toBe(true);
      expect(r.checks.every((c) => c.ok && c.enforced)).toBe(true);
    }
  });

  it('every signature on every delivered loyal message verifies, and each signer signed exactly the encoding of its prefix', () => {
    const r = runSM(cfg(5, 2, [0], equivocate));
    const pk = r.publicKeys.map((h) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16)));
    const loyalMsgs = r.records.filter((x) => x.sentBy === 'loyal');
    expect(loyalMsgs.length).toBeGreaterThan(0);
    for (const x of loyalMsgs) {
      const sigs = x.sigs.map((s) => Uint8Array.from(s.match(/../g)!, (y) => parseInt(y, 16)));
      x.chain.forEach((g, p) => expect(verify(pk[g], smSignedBytes(x.value, x.chain.slice(0, p + 1), sigs.slice(0, p)), sigs[p])).toBe(true));
      expect(x.chain[x.chain.length - 1]).toBe(x.from);
    }
  });
});

describe('SM(m): curated traitor strategies (acceptance check B, n = 7)', () => {
  it('equivocating commander, m = 1..5: every loyal lieutenant ends with V = {ATTACK, RETREAT} and obeys RETREAT', () => {
    for (let m = 1; m <= 5; m++) {
      const r = runSM(cfg(7, m, commanderPlus(m), equivocate));
      for (const l of r.lieutenants.filter((x) => x.loyal)) expect(l.V, `m=${m} L${l.id}`).toEqual(['ATTACK', 'RETREAT']);
      expect(new Set(loyalChoices(r))).toEqual(new Set(['RETREAT']));
      expect(r.agreement).toBe(true);
    }
  });

  it('silent commander: V = ∅ everywhere, so every loyal lieutenant obeys the default RETREAT', () => {
    for (let m = 1; m <= 5; m++) {
      const r = runSM(cfg(7, m, commanderPlus(m), silent));
      for (const l of r.lieutenants.filter((x) => x.loyal)) expect(l.V).toEqual([]);
      expect(new Set(loyalChoices(r))).toEqual(new Set(['RETREAT']));
    }
  });

  it('selective relaying, forwarding one of two orders, and the late chain: IC1 holds for m = 1..5 (Theorem 2)', () => {
    for (const adv of [selective, forwardOne, lateChain]) {
      for (let m = 1; m <= 5; m++) {
        const r = runSM(cfg(7, m, commanderPlus(m), adv));
        expect(r.agreement, `${adv.id} m=${m}`).toBe(true);
        expect(r.checks.find((c) => c.key === 'relay')!.ok).toBe(true);
      }
    }
  });

  it('a consistent wrong order is agreed on: every loyal V = {RETREAT} when the right order was ATTACK', () => {
    const r = runSM(cfg(7, 2, [0, 6], consistentBogus));
    for (const l of r.lieutenants.filter((x) => x.loyal)) expect(l.V).toEqual(['RETREAT']);
    expect(r.agreement && r.validity).toBe(true);
    expect(r.checks.every((c) => c.ok)).toBe(true);
  });

  it('a loyal commander with m traitor lieutenants: IC2 — every loyal lieutenant obeys ATTACK (m = 1..5)', () => {
    for (let m = 1; m <= 5; m++) {
      const traitors = Array.from({ length: m }, (_, i) => 6 - i);
      for (const adv of [tamper, fuzz(seeded(m))]) {
        const r = runSM(cfg(7, m, traitors, adv));
        expect(new Set(loyalChoices(r)), `${adv.id} m=${m}`).toEqual(new Set(['ATTACK']));
      }
    }
  });

  it('FAIL-CLOSED: an altered order, a repeated signer and an order past its deadline are each dropped and counted (one of each per loyal lieutenant)', () => {
    const r = runSM(cfg(7, 2, [5, 6], tamper));
    // Loyal lieutenants 1..4; traitor 5 sends three bad messages to each.
    expect(r.counts['bad-signature']).toBe(4);
    expect(r.counts['repeated-signer']).toBe(4);
    expect(r.counts['wrong-round']).toBe(4);
    expect(loyalChoices(r)).toEqual(['ATTACK', 'ATTACK', 'ATTACK', 'ATTACK']);
  });

  it('FAIL-CLOSED: a chain whose LAST signature is missing (zero bytes) is dropped as a bad signature', () => {
    const missingLast: SmAdversary = {
      id: 'missing-last',
      send(round, v) {
        if (round !== 1) return [];
        const sigs = v.sign('ATTACK', [0, 6]);
        return [{ from: 6, to: 1, value: 'ATTACK', chain: [0, 6], sigs: [sigs[0], new Uint8Array(64)] }];
      },
    };
    const r = runSM(cfg(7, 2, [0, 6], missingLast));
    expect(r.records.find((x) => x.to === 1 && x.round === 1)!.fate).toBe('bad-signature');
    expect(r.lieutenants.find((l) => l.id === 1)!.V).toEqual([]);
  });

  it('FAIL-CLOSED: traitors cannot make a loyal general’s signature they never received — the order is dropped', () => {
    const forgeLoyal: SmAdversary = {
      id: 'forge-loyal',
      send(round, v) {
        // Claim that loyal Lieutenant 1 relayed ATTACK: L1 never signed it, so v.sign puts zero bytes there.
        return round === 1 ? [{ from: 6, to: 2, value: 'ATTACK', chain: [0, 1], sigs: v.sign('ATTACK', [0, 1]) }] : [];
      },
    };
    const r = runSM(cfg(7, 2, [0, 6], forgeLoyal));
    expect(r.records.filter((x) => x.sentBy === 'traitor').map((x) => x.fate)).toEqual(['bad-signature']);
  });
});

describe('Why enough rounds matter (acceptance check C)', () => {
  it('the late chain with relaying cut to SM(m − 1): exactly the targeted lieutenant obeys ATTACK, the rest RETREAT (m = 1..5)', () => {
    for (let m = 1; m <= 5; m++) {
      const traitors = commanderPlus(m);
      const short = runSM(cfg(7, m, traitors, lateChain, { relayDepth: m - 1 }));
      const loyal = short.lieutenants.filter((l) => l.loyal);
      expect(short.rounds).toBe(m);
      expect(loyal[0].choice, `m=${m}`).toBe('ATTACK');
      for (const l of loyal.slice(1)) expect(l.choice).toBe('RETREAT');
      expect(short.agreement).toBe(false);
      expect(short.checks.find((c) => c.key === 'rounds')!.ok).toBe(false);
      const full = runSM(cfg(7, m, traitors, lateChain));
      expect(full.rounds).toBe(m + 1);
      expect(new Set(loyalChoices(full))).toEqual(new Set(['ATTACK']));
    }
  });
});

describe('Seeded fuzzing (labelled: a sample, not a proof)', () => {
  it('n = 7, m = 0..5, random traitor sets of size m, 12 seeded runs each: IC1 always; IC2 whenever the commander is loyal', () => {
    for (let m = 0; m <= 5; m++) {
      for (let s = 0; s < 12; s++) {
        const rng = seeded(1000 * m + s);
        const pool = [0, 1, 2, 3, 4, 5, 6];
        const traitors: number[] = [];
        while (traitors.length < m) traitors.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
        const order: Order = rng() < 0.5 ? 'ATTACK' : 'RETREAT';
        const r = runSM({ n: 7, m, commanderOrder: order, traitors, seeds: seedsFor(7, s + 77 * m), adversary: fuzz(rng) });
        expect(r.agreement, `m=${m} seed=${s} traitors=${traitors}`).toBe(true);
        expect(r.validity, `m=${m} seed=${s}`).toBe(true);
      }
    }
  }, 120_000);
});

describe('SM(m): edge cases fail closed (named)', () => {
  it('FAIL-CLOSED: m ≥ n − 1 is refused — the problem is vacuous with fewer than m + 2 generals', () => {
    expect(() => runSM(cfg(7, 6, [], undefined))).toThrow(VACUOUS_MESSAGE);
    expect(() => runSM(cfg(3, 2, [], undefined))).toThrow(VACUOUS_MESSAGE);
    expect(() => runSM(cfg(3, 1, [0], equivocate))).not.toThrow();
  });

  it('FAIL-CLOSED: more traitors than m, a relay depth above m, a bad seed, or traitors with no strategy are refused', () => {
    expect(() => runSM(cfg(7, 1, [0, 6], equivocate))).toThrow('at most 1 traitors');
    expect(() => runSM(cfg(7, 1, [], undefined, { relayDepth: 2 }))).toThrow('relay depth');
    expect(() => runSM({ ...cfg(4, 1, [], undefined), seeds: [new Uint8Array(32)] })).toThrow('32-byte seed');
    expect(() => runSM(cfg(7, 1, [0], undefined))).toThrow('adversary');
  });

  it('FAIL-CLOSED: the commander silent — lieutenants output the paper’s default, RETREAT', () => {
    const r = runSM(cfg(4, 1, [0], silent));
    expect(loyalChoices(r)).toEqual(['RETREAT', 'RETREAT', 'RETREAT']);
    expect(r.records).toEqual([]);
  });

  it('INVARIANT 2: each party is a separate state machine, and the adversary speaks only as a traitor', () => {
    const asLoyal: SmAdversary = { id: 'as-loyal', send: (round) => (round === 0 ? [{ from: 1, to: 2, value: 'ATTACK', chain: [0] }] : []) };
    expect(() => runSM(cfg(4, 1, [3], asLoyal))).toThrow('only as a traitor');
    // A lieutenant on its own: it accepts the commander's signed order, signs and relays it, and ignores a repeat.
    const keys = seedsFor(4).map(keyFromSeed);
    const cache = (g: number, b: Uint8Array, s: Uint8Array): boolean => verify(keys[g].publicKey, b, s);
    const lt = new LoyalLieutenant(1, 4, 1, keys[1].secret, cache);
    const sig = sign(keys[0].secret, smSignedBytes('ATTACK', [0], []));
    const first = lt.receive({ round: 0, from: 0, to: 1, value: 'ATTACK', chain: [0], sigs: [sig] }, 0);
    expect(first.fate).toBe('accepted');
    expect(first.relays.map((x) => x.to)).toEqual([2, 3]);
    expect(lt.receive({ round: 0, from: 0, to: 1, value: 'ATTACK', chain: [0], sigs: [sig] }, 0).fate).toBe('known');
    const other = new LoyalLieutenant(2, 4, 1, keys[2].secret, cache);
    expect([...other.V]).toEqual([]);
  });

  it('the page strategies: each names its traitors within m and runs', () => {
    for (const s of STRATEGIES) {
      const t = traitorsFor(s, 7, 2);
      expect(t.length).toBeLessThanOrEqual(2);
      expect(t.includes(0)).toBe(s.commanderTraitor);
      expect(() => runSM(cfg(7, 2, t, s.make()))).not.toThrow();
    }
  });
});
