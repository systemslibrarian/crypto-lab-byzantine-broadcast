/**
 * Oral messages — Lamport, Shostak and Pease (1982), §2 and §3.
 *
 * An oral message is "completely under the control of the sender", so a traitor can
 * report anything. Two things live here:
 *
 * 1. THE THREE GENERALS (§2). The commander sends an order to each lieutenant; each
 *    lieutenant tells the other what it heard. A lieutenant's VIEW is the pair
 *    (what the commander said, what the other lieutenant says the commander said).
 *    `threeGenerals` runs one scenario with a decision rule — a function from a view
 *    to an order, the same for both lieutenants — and `everyRule` runs all 16 such
 *    rules against all 12 one-traitor scenarios. That is an exhaustive check of THIS
 *    message pattern, not the theorem: LSP §2 proves no algorithm at all works with
 *    three generals and one traitor (rigorously in Pease, Shostak and Lamport 1980).
 *
 * 2. ALGORITHM OM(m) (§3), transcribed:
 *      OM(0): (1) The commander sends his value to every lieutenant. (2) Each lieutenant
 *             uses the value he receives from the commander, or RETREAT if he receives none.
 *      OM(m), m > 0: (1) The commander sends his value to every lieutenant. (2) For each
 *             i, let v_i be the value Lieutenant i receives from the commander, or else
 *             RETREAT. Lieutenant i acts as the commander in OM(m − 1) to send v_i to each
 *             of the n − 2 other lieutenants. (3) For each i, and each j ≠ i, let v_j be
 *             the value Lieutenant i received from Lieutenant j in step (2) (using
 *             OM(m − 1)), or else RETREAT. Lieutenant i uses majority(v_1, ..., v_{n−1}).
 *    majority is §3's first choice: "the majority value among the v_i if it exists,
 *    otherwise the value RETREAT". Theorem 1: OM(m) satisfies IC1 and IC2 with more than
 *    3m generals and at most m traitors.
 */
import { COMMANDER, DEFAULT_ORDER, ORDERS, type Order } from './types';

/** §3's majority, first definition: a value held by MORE than half, else RETREAT. */
export function majority(values: readonly Order[]): Order {
  for (const v of ORDERS) if (values.filter((x) => x === v).length * 2 > values.length) return v;
  return DEFAULT_ORDER;
}

// ── 1. Three generals ───────────────────────────────────────────────────────

/** A decision rule: (what the commander said, what the other lieutenant reports) → the order to obey. */
export type RuleTable = Readonly<Record<'AA' | 'AR' | 'RA' | 'RR', Order>>;
export const code = (o: Order): 'A' | 'R' => (o === 'ATTACK' ? 'A' : 'R');
export const applyRule = (rule: RuleTable, fromCommander: Order, otherSays: Order): Order => rule[`${code(fromCommander)}${code(otherSays)}` as keyof RuleTable];

export const NAMED_RULES: readonly { id: string; label: string; rule: RuleTable }[] = [
  { id: 'majority', label: 'Majority of the two, RETREAT on a tie (OM(1) with three generals)', rule: { AA: 'ATTACK', AR: 'RETREAT', RA: 'RETREAT', RR: 'RETREAT' } },
  { id: 'commander', label: 'Trust the commander', rule: { AA: 'ATTACK', AR: 'ATTACK', RA: 'RETREAT', RR: 'RETREAT' } },
  { id: 'other', label: 'Trust the other lieutenant’s report', rule: { AA: 'ATTACK', AR: 'RETREAT', RA: 'ATTACK', RR: 'RETREAT' } },
  { id: 'any-attack', label: 'ATTACK if either says ATTACK', rule: { AA: 'ATTACK', AR: 'ATTACK', RA: 'ATTACK', RR: 'RETREAT' } },
];

export interface ThreeScenario {
  readonly id: string;
  /** 0 = the commander, 1 or 2 = a lieutenant. */
  readonly traitor: 0 | 1 | 2;
  /** A loyal commander's order (ignored when the commander is the traitor). */
  readonly order: Order;
  /** What a traitorous commander sends to L1 and to L2. */
  readonly commanderSends?: readonly [Order, Order];
  /** What a traitorous lieutenant tells the other lieutenant the commander said. */
  readonly traitorReports?: Order;
}

/** LSP's Figure 1 (L2 lies), Figure 2 (the commander equivocates) and Figure 1's mirror for L2 (L1 lies). */
export const FIGURES: readonly (ThreeScenario & { label: string })[] = [
  { id: 'fig1', label: 'Figure 1 — the commander is loyal and orders ATTACK; Lieutenant 2 is a traitor and says the commander said RETREAT', traitor: 2, order: 'ATTACK', traitorReports: 'RETREAT' },
  { id: 'fig2', label: 'Figure 2 — the commander is a traitor: ATTACK to Lieutenant 1, RETREAT to Lieutenant 2', traitor: 0, order: 'ATTACK', commanderSends: ['ATTACK', 'RETREAT'] },
  { id: 'fig1-mirror', label: 'Figure 1 seen from Lieutenant 2 — the commander is loyal and orders RETREAT; Lieutenant 1 is a traitor and says the commander said ATTACK', traitor: 1, order: 'RETREAT', traitorReports: 'ATTACK' },
];

export interface ThreeView {
  readonly lieutenant: 1 | 2;
  readonly fromCommander: Order;
  readonly otherSays: Order;
  /** The view as bytes: lieutenant id, then 0x01/0x02 for each order heard. */
  readonly bytes: string;
}

export interface ThreeRun {
  readonly scenario: string;
  readonly traitor: number;
  readonly messages: { from: number; to: number; says: Order }[];
  readonly views: ThreeView[];
  readonly decisions: { lieutenant: number; loyal: boolean; order: Order }[];
  readonly ic1: boolean;
  readonly ic2: boolean;
}

const viewBytes = (l: number, a: Order, b: Order): string => [l, a === 'ATTACK' ? 1 : 2, b === 'ATTACK' ? 1 : 2].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Run one three-general scenario: real messages, each lieutenant deciding from its own view. */
export function threeGenerals(s: ThreeScenario, rule: RuleTable): ThreeRun {
  const messages: { from: number; to: number; says: Order }[] = [];
  const heard: Record<1 | 2, Order> = { 1: DEFAULT_ORDER, 2: DEFAULT_ORDER };
  for (const l of [1, 2] as const) {
    const says = s.traitor === COMMANDER ? s.commanderSends![l - 1] : s.order;
    messages.push({ from: COMMANDER, to: l, says });
    heard[l] = says;
  }
  const report: Record<1 | 2, Order> = { 1: DEFAULT_ORDER, 2: DEFAULT_ORDER };
  for (const l of [1, 2] as const) {
    const to = (3 - l) as 1 | 2;
    const says = s.traitor === l ? s.traitorReports! : heard[l];
    messages.push({ from: l, to, says });
    report[to] = says;
  }
  const views: ThreeView[] = [];
  const decisions: { lieutenant: number; loyal: boolean; order: Order }[] = [];
  for (const l of [1, 2] as const) {
    if (s.traitor === l) continue;
    views.push({ lieutenant: l, fromCommander: heard[l], otherSays: report[l], bytes: viewBytes(l, heard[l], report[l]) });
    decisions.push({ lieutenant: l, loyal: true, order: applyRule(rule, heard[l], report[l]) });
  }
  const ic1 = decisions.every((d) => d.order === decisions[0].order);
  const ic2 = s.traitor === COMMANDER || decisions.every((d) => d.order === s.order);
  return { scenario: s.id, traitor: s.traitor, messages, views, decisions, ic1, ic2 };
}

/** All 12 one-traitor scenarios of the pattern: a traitorous commander (4 ways), or L1 or L2 lying (2 orders × 2 reports each). */
export function allThreeScenarios(): ThreeScenario[] {
  const out: ThreeScenario[] = [];
  for (const a of ORDERS) for (const b of ORDERS) out.push({ id: `C:${code(a)}${code(b)}`, traitor: 0, order: 'ATTACK', commanderSends: [a, b] });
  for (const t of [1, 2] as const) for (const o of ORDERS) for (const r of ORDERS) out.push({ id: `L${t}:${code(o)}${code(r)}`, traitor: t, order: o, traitorReports: r });
  return out;
}

export function allRules(): RuleTable[] {
  const keys = ['AA', 'AR', 'RA', 'RR'] as const;
  return Array.from({ length: 16 }, (_, bits) => Object.fromEntries(keys.map((k, i) => [k, (bits >> i) & 1 ? 'ATTACK' : 'RETREAT'])) as unknown as RuleTable);
}

export interface RuleVerdict {
  readonly rule: RuleTable;
  readonly passes: boolean;
  /** The first scenario that breaks the rule, and which condition it breaks. */
  readonly broken: { scenario: string; condition: 'IC1' | 'IC2' } | null;
}

/** Every one of the 16 decision rules against every one of the 12 scenarios. */
export function everyRule(): RuleVerdict[] {
  const scenarios = allThreeScenarios();
  return allRules().map((rule) => {
    for (const s of scenarios) {
      const r = threeGenerals(s, rule);
      if (!r.ic1) return { rule, passes: false, broken: { scenario: s.id, condition: 'IC1' } };
      if (!r.ic2) return { rule, passes: false, broken: { scenario: s.id, condition: 'IC2' } };
    }
    return { rule, passes: true, broken: null };
  });
}

// ── 2. OM(m) ────────────────────────────────────────────────────────────────

/**
 * What a traitor sends on one message of OM: `path` is the chain of senders so far
 * (the commander first, as §3's "prefix" removes ambiguity), `honest` is what a loyal
 * general would send. Return null to send nothing (the receiver uses RETREAT).
 */
export type OralLie = (path: readonly number[], from: number, to: number, honest: Order) => Order | null;

export interface OralMessage {
  readonly path: readonly number[];
  readonly from: number;
  readonly to: number;
  readonly sent: Order | null;
  readonly used: Order;
}

export interface OralRun {
  readonly n: number;
  readonly m: number;
  readonly commanderOrder: Order;
  readonly traitors: number[];
  readonly messages: OralMessage[];
  readonly outputs: { id: number; loyal: boolean; value: Order }[];
  readonly ic1: boolean;
  readonly ic2: boolean;
}

export const MAX_ORAL_N = 10;
export const ORAL_IDS = 'Traitors must be distinct whole-number general ids from 0 to n − 1.';

/** Run OM(m) among n generals (general 0 commands) with the given traitors and lie function. */
export function runOM(n: number, m: number, commanderOrder: Order, traitors: readonly number[], lie: OralLie): OralRun {
  if (!Number.isInteger(n) || n < 2 || n > MAX_ORAL_N) throw new RangeError(`n must be from 2 to ${MAX_ORAL_N}.`);
  if (!Number.isInteger(m) || m < 0 || m > n - 2) throw new RangeError('OM(m) recursion needs m ≤ n − 2.');
  // Review B3: a traitor id outside 0..n − 1, or named twice, is a malformed run, not a quiet no-op.
  if (!Array.isArray(traitors) || !traitors.every((g) => Number.isInteger(g) && g >= 0 && g < n) || new Set(traitors).size !== traitors.length) {
    throw new RangeError(ORAL_IDS);
  }
  const bad = new Set(traitors);
  const messages: OralMessage[] = [];
  /** One instance of OM(k): returns the value each lieutenant in `lts` obtains from it. */
  const om = (k: number, cmd: number, lts: readonly number[], value: Order, path: readonly number[]): Map<number, Order> => {
    const received = new Map<number, Order>();
    for (const i of lts) {
      const sent = bad.has(cmd) ? lie(path, cmd, i, value) : value;
      const used = sent ?? DEFAULT_ORDER;
      messages.push({ path, from: cmd, to: i, sent, used });
      received.set(i, used);
    }
    if (k === 0) return received;
    const relayed = new Map<number, Map<number, Order>>();
    for (const j of lts) relayed.set(j, om(k - 1, j, lts.filter((x) => x !== j), received.get(j)!, [...path, j]));
    const out = new Map<number, Order>();
    for (const i of lts) out.set(i, majority(lts.map((j) => (j === i ? received.get(i)! : relayed.get(j)!.get(i)!))));
    return out;
  };
  const lieutenants = Array.from({ length: n - 1 }, (_, i) => i + 1);
  const result = om(m, COMMANDER, lieutenants, commanderOrder, [COMMANDER]);
  const outputs = lieutenants.map((id) => ({ id, loyal: !bad.has(id), value: result.get(id)! }));
  const loyal = outputs.filter((o) => o.loyal);
  const ic1 = loyal.every((o) => o.value === loyal[0]?.value);
  const ic2 = bad.has(COMMANDER) || loyal.every((o) => o.value === commanderOrder);
  return { n, m, commanderOrder, traitors: [...bad].sort((a, b) => a - b), messages, outputs, ic1, ic2 };
}

/**
 * Every behaviour of ONE traitor in OM(1) among four generals: the traitor (any of the
 * four) chooses each of its messages freely, for both commander orders. 8 + 3 × 2 × 4 = 32
 * scenarios; Theorem 1 says IC1 and IC2 hold in all of them.
 */
export function everyOM1FourGeneralScenario(): { traitor: number; order: Order; lies: Order[]; run: OralRun }[] {
  const out: { traitor: number; order: Order; lies: Order[]; run: OralRun }[] = [];
  const table = (bits: number, count: number): Order[] => Array.from({ length: count }, (_, i) => ((bits >> i) & 1 ? 'ATTACK' : 'RETREAT'));
  for (let bits = 0; bits < 8; bits++) {
    const lies = table(bits, 3);
    out.push({ traitor: 0, order: 'ATTACK', lies, run: runOM(4, 1, 'ATTACK', [0], (_p, _f, to) => lies[to - 1]) });
  }
  for (const t of [1, 2, 3]) for (const order of ORDERS) for (let bits = 0; bits < 4; bits++) {
    const lies = table(bits, 2);
    const others = [1, 2, 3].filter((x) => x !== t);
    out.push({ traitor: t, order, lies, run: runOM(4, 1, order, [t], (_p, _f, to) => lies[others.indexOf(to)]) });
  }
  return out;
}
