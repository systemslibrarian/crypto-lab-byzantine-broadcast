/**
 * Algorithm SM(m) — Lamport, Shostak and Pease, "The Byzantine Generals Problem",
 * ACM TOPLAS 4(3), 1982, §4 — transcribed step by step:
 *
 *   Initially V_i = ∅.
 *   (1) The commander signs and sends his value to every lieutenant.
 *   (2) For each i:
 *     (A) If Lieutenant i receives a message of the form v:0 from the commander and he
 *         has not yet received any order, then (i) he lets V_i equal {v}; (ii) he sends
 *         the message v:0:i to every other lieutenant.
 *     (B) If Lieutenant i receives a message of the form v:0:j1:...:jk and v is not in
 *         the set V_i, then (i) he adds v to V_i; (ii) if k < m, then he sends the
 *         message v:0:j1:...:jk:i to every lieutenant other than j1, ..., jk.
 *   (3) For each i: when Lieutenant i will receive no more messages, he obeys the order
 *       choice(V_i).
 *
 * "Lieutenant i ignores any message containing an order v that is already in the set
 * V_i", and "ignores any messages that do not have the proper form of a value followed
 * by a string of signatures". (A) is (B) with k = 0, so one rule covers both here.
 *
 * ROUNDS. §6 fixes when a lieutenant stops waiting: "in Algorithm SM(m) a processor must
 * wait until time T0 + k(μ + τ) for any message having k signatures". Run in lockstep,
 * an order carrying k lieutenants' signatures belongs to round k, so SM(m) runs rounds
 * 0, 1, ..., m: m + 1 rounds. A message that arrives in another round than its k is
 * outside its deadline and is dropped (`wrong-round`) — the deadline is what stops a
 * traitor from handing a loyal lieutenant a fresh order when no round is left to relay it.
 *
 * choice(V). §4 asks only that choice({v}) = v and choice(∅) = RETREAT. This lab uses the
 * rule of Dolev and Strong (1983, Theorem 3's decision function): the single order if V
 * holds exactly one, otherwise the default RETREAT. Two signed orders in V prove the
 * commander a traitor.
 */
import { keyFromSeed, sign, smSignedBytes, verify, SIG_BYTES, type KeyPair } from '../sig/ed25519';
import { LockstepNetwork } from '../net/sim';
import { COMMANDER, DEFAULT_ORDER, hexOf, type CheckRow, type Order } from './types';

export interface SmEnvelope {
  readonly round: number;
  readonly from: number;
  readonly to: number;
  readonly value: Order;
  readonly chain: readonly number[];
  readonly sigs: readonly Uint8Array[];
}

export type Fate =
  | 'accepted' // a new order: added to V (and relayed while k < m)
  | 'known' // a well-formed order already in V: ignored, as §4 says
  | 'bad-signature' // some signature in the chain does not verify
  | 'repeated-signer' // a name appears twice in the chain (or the commander after position 0)
  | 'wrong-round' // k lieutenant signatures, but not delivered in round k
  | 'bad-form' // not "a value followed by a string of signatures"
  | 'at-traitor'; // delivered to a traitor, which does what it likes

export interface SmRecord {
  readonly round: number;
  readonly from: number;
  readonly to: number;
  readonly value: Order;
  readonly chain: readonly number[];
  readonly sigs: readonly string[];
  readonly fate: Fate;
  readonly sentBy: 'loyal' | 'traitor';
}

/** What the traitors may send in a round. Signatures are made for them (see AdversaryView.sign) unless given. */
export interface AdvOrder {
  readonly from: number;
  readonly to: number;
  readonly value: Order;
  readonly chain: readonly number[];
  readonly sigs?: readonly Uint8Array[];
}

export interface AdversaryView {
  readonly n: number;
  readonly m: number;
  readonly relayDepth: number;
  readonly rounds: number;
  readonly traitors: readonly number[];
  readonly loyal: readonly number[];
  readonly commanderOrder: Order;
  /** Every message delivered to a traitor in an earlier round. */
  readonly inbox: readonly SmEnvelope[];
  /**
   * The signatures for `value` along `chain`, as the traitors can make them: a traitor's
   * own position is signed with its key (traitors share keys — LSP's A4 allows that); a
   * loyal general's position is copied from an order a traitor RECEIVED with exactly that
   * prefix; with no such order the traitors cannot make it, and 64 zero bytes go in.
   */
  sign(value: Order, chain: readonly number[]): Uint8Array[];
}

export interface SmAdversary {
  readonly id: string;
  send(round: number, view: AdversaryView): AdvOrder[];
}

export interface SmConfig {
  readonly n: number;
  /** The number of traitors SM is built to survive. */
  readonly m: number;
  /** Run SM(relayDepth) instead of SM(m): Exhibit 04 cuts relaying short. Default m. */
  readonly relayDepth?: number;
  readonly commanderOrder: Order;
  readonly traitors: readonly number[];
  /** One 32-byte Ed25519 seed per general. */
  readonly seeds: readonly Uint8Array[];
  readonly adversary?: SmAdversary;
}

export interface SmLieutenant {
  readonly id: number;
  readonly loyal: boolean;
  readonly V: Order[];
  readonly choice: Order | null;
}

export interface SmRun {
  readonly n: number;
  readonly m: number;
  readonly relayDepth: number;
  readonly rounds: number;
  readonly commander: { readonly loyal: boolean; readonly order: Order };
  readonly traitors: number[];
  readonly loyal: number[];
  readonly publicKeys: string[];
  readonly records: SmRecord[];
  readonly lieutenants: SmLieutenant[];
  readonly agreement: boolean;
  readonly validity: boolean;
  readonly counts: Readonly<Record<Fate, number>> & { readonly loyalSent: number; readonly traitorSent: number; readonly signaturesChecked: number };
  readonly checks: CheckRow[];
}

export const MAX_N = 16;
export const VACUOUS_MESSAGE = 'Refused: with n generals SM(m) needs m ≤ n − 2 — LSP §4: “the problem is vacuous if there are fewer than m + 2 generals.”';

/** choice(V): the single order if V holds exactly one, otherwise RETREAT (choice(∅) = RETREAT). */
export function choice(V: ReadonlySet<Order> | readonly Order[]): Order {
  const values = [...V];
  return values.length === 1 ? values[0] : DEFAULT_ORDER;
}

const ZERO_SIG = new Uint8Array(SIG_BYTES);

/** The shape checks a loyal lieutenant applies before any signature (LSP §4 "proper form"). */
export function formOf(env: Pick<SmEnvelope, 'chain' | 'sigs'>, n: number): 'ok' | 'bad-form' | 'repeated-signer' {
  const { chain, sigs } = env;
  if (!Array.isArray(chain) || chain.length === 0 || chain.length > n) return 'bad-form';
  if (!chain.every((g) => Number.isInteger(g) && g >= 0 && g < n)) return 'bad-form';
  if (chain[0] !== COMMANDER) return 'bad-form';
  if (!Array.isArray(sigs) || sigs.length !== chain.length || !sigs.every((s) => s instanceof Uint8Array && s.length === SIG_BYTES)) return 'bad-form';
  if (new Set(chain).size !== chain.length) return 'repeated-signer';
  return 'ok';
}

/** One loyal lieutenant: its own state machine, its own key, nothing shared. */
export class LoyalLieutenant {
  readonly V = new Set<Order>();
  readonly sent: SmEnvelope[] = [];

  constructor(
    readonly id: number,
    private readonly n: number,
    private readonly relayDepth: number,
    private readonly secret: Uint8Array,
    private readonly verifyCached: (signer: number, bytes: Uint8Array, sig: Uint8Array) => boolean,
  ) {}

  /** Step (2) for one delivered message. Returns its fate and the relays to send next round. */
  receive(env: SmEnvelope, round: number): { fate: Fate; relays: SmEnvelope[] } {
    const form = formOf(env, this.n);
    if (form !== 'ok') return { fate: form, relays: [] };
    const k = env.chain.length - 1;
    if (k !== round) return { fate: 'wrong-round', relays: [] };
    for (let p = 0; p <= k; p++) {
      const bytes = smSignedBytes(env.value, env.chain.slice(0, p + 1), env.sigs.slice(0, p));
      if (!this.verifyCached(env.chain[p], bytes, env.sigs[p])) return { fate: 'bad-signature', relays: [] };
    }
    if (this.V.has(env.value)) return { fate: 'known', relays: [] };
    this.V.add(env.value);
    if (k >= this.relayDepth) return { fate: 'accepted', relays: [] };
    const chain = [...env.chain, this.id];
    const own = sign(this.secret, smSignedBytes(env.value, chain, env.sigs));
    const sigs = [...env.sigs, own];
    const relays: SmEnvelope[] = [];
    for (let to = 1; to < this.n; to++) {
      if (to === this.id || env.chain.includes(to)) continue;
      relays.push({ round: round + 1, from: this.id, to, value: env.value, chain, sigs });
    }
    this.sent.push(...relays);
    return { fate: 'accepted', relays };
  }

  get choice(): Order {
    return choice(this.V);
  }
}

function validate(cfg: SmConfig): { relayDepth: number; traitors: number[] } {
  const { n, m } = cfg;
  if (!Number.isInteger(n) || n < 2 || n > MAX_N) throw new RangeError(`n must be a whole number from 2 to ${MAX_N}.`);
  if (!Number.isInteger(m) || m < 0) throw new RangeError('m must be a whole number, 0 or more.');
  if (m > n - 2) throw new RangeError(VACUOUS_MESSAGE);
  const relayDepth = cfg.relayDepth ?? m;
  if (!Number.isInteger(relayDepth) || relayDepth < 0 || relayDepth > m) throw new RangeError('The relay depth must be from 0 to m.');
  const traitors = [...new Set(cfg.traitors)].sort((a, b) => a - b);
  if (traitors.length !== cfg.traitors.length || !traitors.every((t) => Number.isInteger(t) && t >= 0 && t < n)) throw new RangeError('Traitors must be distinct general ids.');
  if (traitors.length > m) throw new RangeError(`SM(${m}) is built for at most ${m} traitors; ${traitors.length} were named.`);
  if (cfg.seeds.length !== n || !cfg.seeds.every((s) => s instanceof Uint8Array && s.length === 32)) throw new RangeError('Give one 32-byte seed per general.');
  if (traitors.length > 0 && !cfg.adversary) throw new RangeError('Traitors need an adversary strategy.');
  return { relayDepth, traitors };
}

/** Run SM(relayDepth) among n generals with the given traitors. Every signature is real Ed25519. */
export function runSM(cfg: SmConfig): SmRun {
  const { n, m, commanderOrder } = cfg;
  const { relayDepth, traitors } = validate(cfg);
  const rounds = relayDepth + 1;
  const isTraitor = (g: number): boolean => traitors.includes(g);
  const keys: KeyPair[] = cfg.seeds.map(keyFromSeed);
  const publicKeys = keys.map((k) => k.publicKey);
  const cache = new Map<string, boolean>();
  let signaturesChecked = 0;
  const verifyCached = (signer: number, bytes: Uint8Array, sig: Uint8Array): boolean => {
    const key = `${signer}|${hexOf(bytes)}|${hexOf(sig)}`;
    let ok = cache.get(key);
    if (ok === undefined) {
      ok = verify(publicKeys[signer], bytes, sig);
      cache.set(key, ok);
    }
    signaturesChecked++;
    return ok;
  };
  const lieutenants = new Map<number, LoyalLieutenant>();
  for (let i = 1; i < n; i++) if (!isTraitor(i)) lieutenants.set(i, new LoyalLieutenant(i, n, relayDepth, keys[i].secret, verifyCached));
  const loyal = [...lieutenants.keys()];
  const inbox: SmEnvelope[] = [];
  const view: AdversaryView = {
    n, m, relayDepth, rounds, traitors, loyal, commanderOrder, inbox,
    sign(value, chain) {
      const sigs: Uint8Array[] = [];
      for (let p = 0; p < chain.length; p++) {
        const signer = chain[p];
        const prefix = chain.slice(0, p + 1);
        if (isTraitor(signer) && Number.isInteger(signer)) {
          sigs.push(sign(keys[signer].secret, smSignedBytes(value, prefix, sigs)));
          continue;
        }
        const seen = inbox.find((e) => e.value === value && e.chain.length > p && prefix.every((g, i) => e.chain[i] === g) && e.sigs.slice(0, p).every((s, i) => hexOf(s) === hexOf(sigs[i])));
        sigs.push(seen ? seen.sigs[p] : ZERO_SIG);
      }
      return sigs;
    },
  };
  const net = new LockstepNetwork<SmEnvelope & { sentBy: 'loyal' | 'traitor' }>();
  if (!isTraitor(COMMANDER)) {
    const sig = sign(keys[COMMANDER].secret, smSignedBytes(commanderOrder, [COMMANDER], []));
    for (let i = 1; i < n; i++) net.send({ round: 0, from: COMMANDER, to: i, value: commanderOrder, chain: [COMMANDER], sigs: [sig], sentBy: 'loyal' });
  }
  const records: SmRecord[] = [];
  for (let round = 0; round < rounds; round++) {
    // [extension] point: an asynchronous run would replace these lockstep rounds with
    // a scheduler and a common coin (randomized agreement) — not built here.
    for (const o of cfg.adversary?.send(round, view) ?? []) {
      if (!isTraitor(o.from)) throw new Error(`The adversary may speak only as a traitor; general ${o.from} is loyal.`);
      if (!Number.isInteger(o.to) || o.to < 1 || o.to >= n || o.to === o.from) throw new RangeError('A message goes to another lieutenant.');
      net.send({ round, from: o.from, to: o.to, value: o.value, chain: [...o.chain], sigs: o.sigs ? [...o.sigs] : view.sign(o.value, o.chain), sentBy: 'traitor' });
    }
    const now = net.take(round);
    const arrivedAtTraitors: SmEnvelope[] = [];
    for (const env of now) {
      let fate: Fate;
      const lt = lieutenants.get(env.to);
      if (!lt) {
        fate = 'at-traitor';
        arrivedAtTraitors.push(env);
      } else {
        const r = lt.receive(env, round);
        fate = r.fate;
        net.send(...r.relays.map((x) => ({ ...x, sentBy: 'loyal' as const })));
      }
      records.push({ round, from: env.from, to: env.to, value: env.value, chain: [...env.chain], sigs: env.sigs.map(hexOf), fate, sentBy: env.sentBy });
    }
    // Traitors read what reached them only after the round: they act on it next round.
    inbox.push(...arrivedAtTraitors);
  }
  const lts: SmLieutenant[] = [];
  for (let i = 1; i < n; i++) {
    const lt = lieutenants.get(i);
    lts.push(lt ? { id: i, loyal: true, V: [...lt.V].sort(), choice: lt.choice } : { id: i, loyal: false, V: [], choice: null });
  }
  const loyalChoices = lts.filter((l) => l.loyal).map((l) => l.choice);
  const agreement = loyalChoices.every((c) => c === loyalChoices[0]);
  const commanderLoyal = !isTraitor(COMMANDER);
  const validity = !commanderLoyal || loyalChoices.every((c) => c === commanderOrder);
  const fates: Fate[] = ['accepted', 'known', 'bad-signature', 'repeated-signer', 'wrong-round', 'bad-form', 'at-traitor'];
  const counts = {
    ...(Object.fromEntries(fates.map((f) => [f, records.filter((r) => r.fate === f).length])) as Record<Fate, number>),
    loyalSent: records.filter((r) => r.sentBy === 'loyal').length,
    traitorSent: records.filter((r) => r.sentBy === 'traitor').length,
    signaturesChecked,
  };
  const run = {
    n, m, relayDepth, rounds,
    commander: { loyal: commanderLoyal, order: commanderOrder },
    traitors, loyal,
    publicKeys: publicKeys.map(hexOf),
    records, lieutenants: lts, agreement, validity, counts,
    checks: [] as CheckRow[],
  };
  run.checks = smChecks(run);
  return run;
}

/**
 * The page's checklist, re-derived from the record by a second pass (not by reading the
 * lieutenants' own verdicts): every accepted order's signatures re-verified, its form and
 * round, every loyal relay present, and IC1/IC2 from the final choices.
 */
export function smChecks(run: Omit<SmRun, 'checks'>): CheckRow[] {
  const pk = run.publicKeys.map((h) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16)));
  const accepted = run.records.filter((r) => r.fate === 'accepted');
  const sigOk = accepted.every((r) => r.chain.every((signer, p) => {
    const sigs = r.sigs.map((s) => Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16)));
    return verify(pk[signer], smSignedBytes(r.value, r.chain.slice(0, p + 1), sigs.slice(0, p)), sigs[p]);
  }));
  const formOk = accepted.every((r) => r.chain[0] === COMMANDER && new Set(r.chain).size === r.chain.length);
  const roundOk = accepted.every((r) => r.chain.length - 1 === r.round);
  const relayOk = accepted.every((r) => {
    if (r.chain.length - 1 >= run.relayDepth) return true;
    const want = [];
    for (let to = 1; to < run.n; to++) if (to !== r.to && !r.chain.includes(to)) want.push(to);
    return want.every((to) => run.records.some((x) => x.round === r.round + 1 && x.from === r.to && x.to === to && x.value === r.value && x.chain.length === r.chain.length + 1 && x.chain[x.chain.length - 1] === r.to));
  });
  const rows: CheckRow[] = [
    { key: 'signatures', ok: sigOk, enforced: true, text: `Every accepted order carries a valid Ed25519 signature from each name in its chain (${accepted.length} accepted)` },
    { key: 'form', ok: formOk, enforced: true, text: 'Every accepted chain starts with the commander and names no general twice' },
    { key: 'deadline', ok: roundOk, enforced: true, text: 'Every accepted order with k lieutenant signatures arrived in round k' },
    { key: 'relay', ok: relayOk, enforced: true, text: `Every loyal lieutenant signed and relayed each new order while k < ${run.relayDepth}` },
    { key: 'rounds', ok: run.relayDepth === run.m, enforced: true, text: `${run.rounds} rounds were run: relaying went as deep as SM(${run.m}) requires (m + 1 = ${run.m + 1} rounds)` },
    { key: 'agreement', ok: run.agreement, enforced: true, text: 'IC1 — every loyal lieutenant obeys the same order' },
    { key: 'validity', ok: run.validity, enforced: true, text: run.commander.loyal ? 'IC2 — every loyal lieutenant obeys the loyal commander’s order' : 'IC2 — holds vacuously: the commander is a traitor' },
  ];
  return rows;
}
