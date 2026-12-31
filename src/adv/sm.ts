/**
 * Traitor strategies for SM(m). Each one speaks only as the traitors and signs only
 * through AdversaryView.sign, so a loyal general's signature can appear in a traitor's
 * message only if a traitor really received it. The curated set is the one the brief's
 * acceptance check B lists, plus the attacks Exhibit 03 shows being dropped.
 */
import type { AdvOrder, AdversaryView, SmAdversary } from '../proto/sm';
import { COMMANDER, ORDERS, other, type Order } from '../proto/types';
import type { Rng } from '../rng';

const lieutenantTraitors = (v: AdversaryView): number[] => v.traitors.filter((t) => t !== COMMANDER);
const signed = (v: AdversaryView, from: number, to: number, value: Order, chain: readonly number[]): AdvOrder => ({ from, to, value, chain, sigs: v.sign(value, chain) });

export interface StrategyInfo {
  readonly id: string;
  readonly label: string;
  /** Whether the commander is one of the traitors. */
  readonly commanderTraitor: boolean;
  readonly describe: string;
  make(): SmAdversary;
}

/** Commander traitor: ATTACK to odd-numbered lieutenants, RETREAT to even. Traitor lieutenants stay silent. */
export const equivocate: SmAdversary = {
  id: 'equivocate',
  send(round, v) {
    if (round !== 0) return [];
    const out: AdvOrder[] = [];
    for (let i = 1; i < v.n; i++) out.push(signed(v, COMMANDER, i, i % 2 ? 'ATTACK' : 'RETREAT', [COMMANDER]));
    return out;
  },
};

/** Commander traitor sends nothing at all: every loyal lieutenant ends with V = ∅ and obeys RETREAT. */
export const silent: SmAdversary = { id: 'silent', send: () => [] };

/** Commander traitor signs one consistent order (the opposite of the right one) and sends it to everyone. */
export const consistentBogus: SmAdversary = {
  id: 'consistent-bogus',
  send(round, v) {
    if (round !== 0) return [];
    const bogus = other(v.commanderOrder);
    return Array.from({ length: v.n - 1 }, (_, i) => signed(v, COMMANDER, i + 1, bogus, [COMMANDER]));
  },
};

/**
 * The late chain: a signed ATTACK passes only through traitors — commander, then each
 * traitor lieutenant adding its name — and reaches ONE loyal lieutenant in the last round
 * the traitors can reach, carrying as many lieutenant signatures as there are traitor
 * lieutenants. Everyone else hears nothing and obeys RETREAT. Under SM(m) the loyal
 * lieutenant still has a round to relay it; with relaying cut short it does not.
 */
export const lateChain: SmAdversary = {
  id: 'late-chain',
  send(round, v) {
    const lts = lieutenantTraitors(v);
    if (round !== lts.length || v.loyal.length === 0) return [];
    const chain = [COMMANDER, ...lts];
    return [signed(v, lts.length ? lts[lts.length - 1] : COMMANDER, v.loyal[0], 'ATTACK', chain)];
  },
};

/**
 * Selective relaying: the commander signs ATTACK for one loyal lieutenant and RETREAT for
 * its fellow traitors only; each traitor lieutenant passes RETREAT on to one other loyal
 * lieutenant, as late as its chain allows.
 */
export const selective: SmAdversary = {
  id: 'selective',
  send(round, v) {
    const lts = lieutenantTraitors(v);
    const out: AdvOrder[] = [];
    if (round === 0) {
      if (v.loyal.length) out.push(signed(v, COMMANDER, v.loyal[0], 'ATTACK', [COMMANDER]));
      for (const t of lts) out.push(signed(v, COMMANDER, t, 'RETREAT', [COMMANDER]));
    }
    if (lts.length && round === lts.length && v.loyal.length > 1) {
      out.push(signed(v, lts[lts.length - 1], v.loyal[v.loyal.length - 1], 'RETREAT', [COMMANDER, ...lts]));
    }
    return out;
  },
};

/**
 * Forwarding only one of two orders: the commander equivocates (ATTACK to loyal
 * lieutenants, RETREAT to traitors), and the traitor lieutenants forward only RETREAT,
 * to every loyal lieutenant, never the ATTACK they could also have relayed.
 */
export const forwardOne: SmAdversary = {
  id: 'forward-one',
  send(round, v) {
    const lts = lieutenantTraitors(v);
    const out: AdvOrder[] = [];
    if (round === 0) {
      for (const i of v.loyal) out.push(signed(v, COMMANDER, i, 'ATTACK', [COMMANDER]));
      for (const t of lts) out.push(signed(v, COMMANDER, t, 'RETREAT', [COMMANDER]));
    }
    if (round === 1 && lts.length) for (const i of v.loyal) out.push(signed(v, lts[0], i, 'RETREAT', [COMMANDER, lts[0]]));
    return out;
  },
};

/**
 * Tampering, with a LOYAL commander: traitor lieutenants take the signed order they
 * received and (a) change its value but keep every signature, (b) sign twice, and
 * (c) deliver the commander's own signed order a round late. Each arrives; each is
 * dropped by the loyal lieutenants, and the page counts and shows it.
 */
export const tamper: SmAdversary = {
  id: 'tamper',
  send(round, v) {
    const lts = lieutenantTraitors(v);
    if (round !== 1 || !lts.length) return [];
    const got = v.inbox.find((e) => e.chain.length === 1 && e.to === lts[0]);
    if (!got) return [];
    const t = lts[0];
    const out: AdvOrder[] = [];
    for (const i of v.loyal) {
      const altered = other(got.value);
      // (a) the loyal commander's signature, kept, on a changed order: it no longer verifies.
      const real = v.sign(got.value, [COMMANDER, t]);
      out.push({ from: t, to: i, value: altered, chain: [COMMANDER, t], sigs: [got.sigs[0], real[1]] });
      // (b) the traitor's name twice.
      out.push({ from: t, to: i, value: got.value, chain: [COMMANDER, t, t], sigs: [...real, real[1]] });
      // (c) the commander's genuine order, one round after its deadline.
      out.push({ from: t, to: i, value: got.value, chain: [COMMANDER], sigs: [got.sigs[0]] });
    }
    return out;
  },
};

/**
 * Seeded fuzzing (tests only — given a test RNG): every round each traitor sends a few
 * orders with random values, random chains built from traitor names and from prefixes the
 * traitors received, to random lieutenants, sometimes in the wrong round.
 */
export function fuzz(rng: Rng): SmAdversary {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
  return {
    id: 'fuzz',
    send(round, v) {
      const out: AdvOrder[] = [];
      for (const from of v.traitors) {
        const count = Math.floor(rng() * 4);
        for (let c = 0; c < count; c++) {
          const value = pick(ORDERS);
          let chain: number[];
          const base = v.inbox.length && rng() < 0.6 ? pick(v.inbox) : null;
          if (base) chain = [...base.chain];
          else chain = [COMMANDER];
          const want = rng() < 0.85 ? round : Math.floor(rng() * v.rounds);
          const pool = v.traitors.filter((t) => t !== COMMANDER && !chain.includes(t));
          while (chain.length - 1 < want && pool.length) chain.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
          const to = 1 + Math.floor(rng() * (v.n - 1));
          if (to === from) continue;
          out.push({ from, to, value: base && rng() < 0.7 ? base.value : value, chain, sigs: v.sign(base && rng() < 0.7 ? base.value : value, chain) });
        }
      }
      return out;
    },
  };
}

export const STRATEGIES: readonly StrategyInfo[] = [
  { id: 'none', label: 'No traitors (all loyal)', commanderTraitor: false, describe: 'Everyone follows SM(m). The commander’s signed order reaches every lieutenant in round 0.', make: () => silent },
  { id: 'equivocate', label: 'Traitorous commander: different signed orders', commanderTraitor: true, describe: 'The commander signs ATTACK for odd-numbered lieutenants and RETREAT for even ones. The lieutenants relay; every loyal one ends with both orders in V.', make: () => equivocate },
  { id: 'silent', label: 'Traitorous commander: silent', commanderTraitor: true, describe: 'The commander sends nothing. V stays empty and every loyal lieutenant obeys the default, RETREAT.', make: () => silent },
  { id: 'selective', label: 'Traitors relay selectively', commanderTraitor: true, describe: 'The commander signs ATTACK for one loyal lieutenant and RETREAT for its fellow traitors, who pass RETREAT to one other loyal lieutenant as late as they can.', make: () => selective },
  { id: 'forward-one', label: 'Traitors forward only one of two orders', commanderTraitor: true, describe: 'The commander equivocates; the traitor lieutenants forward only RETREAT, never ATTACK.', make: () => forwardOne },
  { id: 'late-chain', label: 'A signed order through traitors only, delivered late', commanderTraitor: true, describe: 'A signed ATTACK passes only through traitors and reaches one loyal lieutenant in the last round the traitors can reach. Exhibit 04 runs this against relaying cut short.', make: () => lateChain },
  { id: 'tamper', label: 'Loyal commander; traitors alter, repeat and delay orders', commanderTraitor: false, describe: 'The traitor lieutenants change the value under a loyal signature, sign twice, and deliver the commander’s order a round late. Every such message is dropped.', make: () => tamper },
  { id: 'consistent-bogus', label: 'Traitorous commander: one consistent wrong order', commanderTraitor: true, describe: 'The commander signs the WRONG order — the opposite of the right one — and sends that same order to everyone.', make: () => consistentBogus },
];

/** The traitors a strategy uses among n generals with up to m of them: the commander if it needs it, then the highest-numbered lieutenants. */
export function traitorsFor(info: StrategyInfo, n: number, m: number): number[] {
  if (info.id === 'none') return [];
  const out: number[] = info.commanderTraitor ? [COMMANDER] : [];
  for (let i = n - 1; out.length < m && i >= 1; i--) out.push(i);
  return out.sort((a, b) => a - b);
}
