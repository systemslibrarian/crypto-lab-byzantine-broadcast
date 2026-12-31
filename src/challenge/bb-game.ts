/**
 * The Challenge: you are the traitors. Make the loyal generals fail.
 *
 * oracle.setup() (no arguments, once) tells you who you are: n, the traitors, the loyal
 * lieutenants, the rounds and — in the oral exercises — the loyal commander's order.
 * Your program returns {"messages": [...]}: every message the traitors send, each
 * {"round", "from", "to", "value"} plus, in the signed exercises, "chain" (the signers,
 * commander first). The traitors send exactly what you write and nothing else. The page
 * then runs the real protocol: OM(1) with oral messages, or SM with real Ed25519 —
 * signing each traitor position with that traitor's key, copying a loyal signature only
 * if a traitor received it, and letting the loyal lieutenants verify everything.
 *
 * You win when the loyal generals break IC1 or IC2: two loyal lieutenants obey different
 * orders, or a loyal lieutenant disobeys a loyal commander.
 *
 * Exact best success: oral-three 1 (LSP §2), oral-four 0 (Theorem 1), signed-full 0
 * (Theorem 2), signed-short 1 (the late chain of Exhibit 04).
 */
import type { StudentGame, StudentQuery, WireValue } from 'crypto-lab-hidden-bit/experiments';
import { runOM } from '../proto/oral';
import { runSM, type AdvOrder, type SmAdversary, type SmRecord } from '../proto/sm';
import { COMMANDER, type Order } from '../proto/types';

export const EXERCISES = {
  'oral-three': { signed: false, n: 3, m: 1, relayDepth: 1, label: 'Oral messages, three generals: OM(1)' },
  'oral-four': { signed: false, n: 4, m: 1, relayDepth: 1, label: 'Oral messages, four generals: OM(1)' },
  'signed-full': { signed: true, n: 5, m: 2, relayDepth: 2, label: 'Signed messages: SM(2), three rounds' },
  'signed-short': { signed: true, n: 5, m: 2, relayDepth: 1, label: 'Signed messages cut short: SM(1) against two traitors' },
} as const satisfies Record<string, { signed: boolean; n: number; m: number; relayDepth: number; label: string }>;
export type ExerciseId = keyof typeof EXERCISES;
export const MAX_MESSAGES = 64;
export const ORAL_ORDER: Order = 'ATTACK';

export const gameBytes = (id: ExerciseId): number => 1 + (EXERCISES[id].signed ? 32 * EXERCISES[id].n : 0);

export interface GamePlatform {
  randomBytes(length: number): Uint8Array;
}
const webPlatform: GamePlatform = { randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

export const SETUP_MESSAGE = 'setup takes no arguments and may be called once.';
export const FIRST_MESSAGE = 'Call oracle.setup() first: it tells you which generals are traitors.';
export const CLOSED_MESSAGE = 'This game is already closed.';
export const RETURN_MESSAGE = `Return {"messages": [...]}: a list of at most ${MAX_MESSAGES} messages.`;
export const messageRule = (signed: boolean, n: number, rounds: number): string => signed
  ? `Each message is {"round", "from", "to", "value", "chain"}: round 0 to ${rounds - 1}, from a traitor, to another lieutenant (1 to ${n - 1}), value "ATTACK" or "RETREAT", chain a list of 1 to ${n} general ids from 0 to ${n - 1}.`
  : `Each message is {"round", "from", "to", "value"}: round 1 (round 0 is the loyal commander's), from your traitor, to another lieutenant (1 to ${n - 1}), value "ATTACK" or "RETREAT", at most one per receiver.`;

export interface PlanMessage {
  readonly round: number;
  readonly from: number;
  readonly to: number;
  readonly value: Order;
  readonly chain?: readonly number[];
}
export interface BbAnswer {
  readonly messages: readonly PlanMessage[];
}

export interface Setup {
  readonly exercise: ExerciseId;
  readonly n: number;
  readonly m: number;
  readonly signed: boolean;
  readonly rounds: number;
  readonly traitors: number[];
  readonly loyal: number[];
  readonly commanderLoyal: boolean;
  readonly commanderOrder: Order | null;
}

const isInt = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const isOrder = (x: unknown): x is Order => x === 'ATTACK' || x === 'RETREAT';

/** Check the returned plan against the exercise's rules; throws the rule text on any violation. */
export function parsePlan(raw: unknown, s: Setup): BbAnswer {
  const rule = messageRule(s.signed, s.n, s.rounds);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || Object.keys(raw).length !== 1 || !Array.isArray((raw as Record<string, unknown>).messages)) throw new TypeError(RETURN_MESSAGE);
  const list = (raw as { messages: unknown[] }).messages;
  if (list.length > MAX_MESSAGES) throw new TypeError(RETURN_MESSAGE);
  const out: PlanMessage[] = [];
  const seen = new Set<string>();
  for (const m of list) {
    if (typeof m !== 'object' || m === null || Array.isArray(m)) throw new TypeError(rule);
    const keys = Object.keys(m).sort().join(',');
    if (keys !== (s.signed ? 'chain,from,round,to,value' : 'from,round,to,value')) throw new TypeError(rule);
    const { round, from, to, value, chain } = m as Record<string, unknown>;
    if (!isOrder(value) || !isInt(to, 1, s.n - 1) || !s.traitors.includes(from as number) || to === from) throw new TypeError(rule);
    if (s.signed) {
      if (!isInt(round, 0, s.rounds - 1) || !Array.isArray(chain) || chain.length < 1 || chain.length > s.n || !chain.every((g) => isInt(g, 0, s.n - 1))) throw new TypeError(rule);
      out.push({ round, from: from as number, to, value, chain: [...chain] as number[] });
    } else {
      if (round !== 1) throw new TypeError(rule);
      const key = `${from}>${to}`;
      if (seen.has(key)) throw new TypeError(rule);
      seen.add(key);
      out.push({ round, from: from as number, to, value });
    }
  }
  return { messages: out };
}

export interface Outcome {
  readonly won: boolean;
  readonly decisions: { id: number; loyal: boolean; order: Order | null }[];
  readonly dropped: number;
  /** Signed exercises: every delivered message, as the page's SM run recorded it, and the public keys. */
  readonly records?: readonly SmRecord[];
  readonly publicKeys?: readonly string[];
}

/** Play a parsed plan: the real protocol, traitors sending exactly the plan. */
export function playPlan(s: Setup, plan: BbAnswer, seeds: readonly Uint8Array[]): Outcome {
  if (!s.signed) {
    const lie = (path: readonly number[], from: number, to: number): Order | null =>
      path.length === 2 ? plan.messages.find((m) => m.from === from && m.to === to)?.value ?? null : null;
    const r = runOM(s.n, s.m, ORAL_ORDER, s.traitors, lie);
    const decisions = r.outputs.map((o) => ({ id: o.id, loyal: o.loyal, order: o.loyal ? o.value : null }));
    return { won: !(r.ic1 && r.ic2), decisions, dropped: 0 };
  }
  const adversary: SmAdversary = {
    id: 'student',
    send: (round, view) => plan.messages.filter((m) => m.round === round).map((m): AdvOrder => ({ from: m.from, to: m.to, value: m.value, chain: m.chain!, sigs: view.sign(m.value, m.chain!) })),
  };
  const r = runSM({ n: s.n, m: s.m, relayDepth: s.rounds - 1, commanderOrder: 'ATTACK', traitors: s.traitors, seeds, adversary });
  const dropped = r.records.filter((x) => x.sentBy === 'traitor' && !['accepted', 'known', 'at-traitor'].includes(x.fate)).length;
  return { won: !r.agreement, decisions: r.lieutenants.map((l) => ({ id: l.id, loyal: l.loyal, order: l.choice })), dropped, records: r.records, publicKeys: r.publicKeys };
}

/** The game's secrets from its random bytes: the traitor lieutenant, and (signed) every general's key seed. */
export function setupOf(id: ExerciseId, bytes: Uint8Array): { setup: Setup; seeds: Uint8Array[] } {
  const ex = EXERCISES[id];
  const t = 1 + (bytes[0] % (ex.n - 1));
  const traitors = ex.signed ? [COMMANDER, t] : [t];
  const lts = Array.from({ length: ex.n - 1 }, (_, i) => i + 1);
  const seeds = ex.signed ? Array.from({ length: ex.n }, (_, g) => bytes.slice(1 + 32 * g, 33 + 32 * g)) : [];
  return {
    setup: {
      exercise: id, n: ex.n, m: ex.m, signed: ex.signed, rounds: ex.relayDepth + 1,
      traitors, loyal: lts.filter((x) => !traitors.includes(x)),
      commanderLoyal: !ex.signed, commanderOrder: ex.signed ? null : ORAL_ORDER,
    },
    seeds,
  };
}

export async function createBbGame(id: ExerciseId, platform: GamePlatform = webPlatform): Promise<StudentGame<BbAnswer>> {
  const ex = EXERCISES[id];
  if (!ex) throw new TypeError('Unknown construction.');
  const want = gameBytes(id);
  const bytes = platform.randomBytes(want);
  if (!(bytes instanceof Uint8Array) || bytes.length !== want) throw new Error('Random source returned an invalid byte string.');
  const { setup, seeds } = setupOf(id, bytes);
  const transcript: StudentQuery[] = [];
  let calledSetup = false;
  let closed = false;
  let failure: Error | undefined;
  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error('The oracle failed.');
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error(CLOSED_MESSAGE);
  };
  const parseResult = (raw: unknown): BbAnswer => {
    checkOpen();
    if (!calledSetup) return fail(new Error(FIRST_MESSAGE));
    try {
      return parsePlan(raw, setup);
    } catch (error) {
      return fail(error);
    }
  };
  return {
    oracles: Object.freeze({
      setup: async (argument: unknown) => {
        checkOpen();
        const noArgs = argument === undefined || (Array.isArray(argument) && argument.length === 0);
        if (!noArgs || calledSetup) return fail(new TypeError(SETUP_MESSAGE));
        calledSetup = true;
        transcript.push({ method: 'setup', input: '', output: `traitors [${setup.traitors.join(', ')}]; ${setup.rounds} rounds` });
        return { ...setup, traitors: [...setup.traitors], loyal: [...setup.loyal] } as unknown as WireValue;
      },
    }),
    parseResult,
    finish: async (answer: BbAnswer) => {
      const plan = parseResult(answer);
      closed = true;
      const o = playPlan(setup, plan, seeds);
      const loyal = o.decisions.filter((d) => d.loyal);
      const said = loyal.map((d) => `L${d.id} ${d.order}`).join(', ');
      return {
        won: o.won,
        title: o.won ? 'The loyal generals failed' : 'The loyal generals held',
        detail: o.won
          ? `Loyal lieutenants obeyed: ${said}${setup.commanderLoyal ? `; the loyal commander ordered ${ORAL_ORDER}` : ''}.`
          : `Loyal lieutenants obeyed: ${said} — IC1 and IC2 held.${o.dropped ? ` ${o.dropped} of your messages failed verification and were dropped.` : ''}`,
        queries: transcript.map((q) => ({ ...q })),
        record: { construction: id, traitors: setup.traitors.join(' '), messages: plan.messages.length, dropped: o.dropped },
      };
    },
    dispose: () => {
      closed = true;
    },
  };
}
