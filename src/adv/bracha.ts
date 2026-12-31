/**
 * Faulty processes and schedulers for Bracha's broadcast (n = 4, t = 1 on the page).
 * The adversary controls the faulty process and the ORDER of delivery; it cannot drop
 * or alter a message between correct processes (eventual delivery).
 */
import type { Scheduler } from '../net/sim';
import type { BMsg, FaultyStrategy, Kind } from '../proto/bracha';
import { ORDERS, type Order } from '../proto/types';
import type { Rng } from '../rng';

const toAll = (from: number, n: number, kind: Kind, value: Order, only?: (to: number) => boolean): Omit<BMsg, 'id'>[] =>
  Array.from({ length: n }, (_, to) => ({ from, to, kind, value })).filter((m) => !only || only(m.to));

export const silentFaulty: FaultyStrategy = { id: 'silent', start: () => [], onReceive: () => [] };

/** The faulty process claims, before anyone else speaks, that it has seen RETREAT echoed and is ready for it. */
export const fakeReady: FaultyStrategy = {
  id: 'fake-ready',
  start: (self, n) => [...toAll(self, n, 'echo', 'RETREAT'), ...toAll(self, n, 'ready', 'RETREAT')],
  onReceive: () => [],
};

/** A faulty SENDER: ATTACK to processes 1 and 2, RETREAT to process 3, and echoes and readies to match. */
export const equivocatingSender: FaultyStrategy = {
  id: 'equivocate',
  start: (self, n) => {
    const v = (to: number): Order => (to === n - 1 ? 'RETREAT' : 'ATTACK');
    return (['initial', 'echo', 'ready'] as const).flatMap((kind) => Array.from({ length: n }, (_, to) => ({ from: self, to, kind, value: v(to) })));
  },
  onReceive: () => [],
};

/** A faulty SENDER that reaches only processes 1 and 2: process 3 never gets an initial message. */
export const partialSender: FaultyStrategy = {
  id: 'partial',
  start: (self, n) => (['initial', 'echo', 'ready'] as const).flatMap((kind) => toAll(self, n, kind, 'ATTACK', (to) => to !== 0 && to !== n - 1)),
  onReceive: () => [],
};

export const fifo: Scheduler<BMsg> = () => 0;

export function randomScheduler(rng: Rng): Scheduler<BMsg> {
  return (pool) => Math.floor(rng() * pool.length);
}

/** Deliver the first message that `first` prefers; otherwise the oldest. */
export function prioritise(first: (m: BMsg) => boolean): Scheduler<BMsg> {
  return (pool) => {
    const i = pool.findIndex(first);
    return i >= 0 ? i : 0;
  };
}

export interface BrachaScenario {
  readonly id: string;
  readonly label: string;
  readonly senderFaulty: boolean;
  readonly faulty: number[];
  readonly strategy: FaultyStrategy;
  /** The constructed worst-case schedule for this scenario. */
  readonly adversarial: Scheduler<BMsg>;
  readonly adversarialText: string;
  readonly describe: string;
}

export const BRACHA_SCENARIOS: readonly BrachaScenario[] = [
  {
    id: 'fake-ready', label: 'Correct sender; process 3 is faulty and fakes READY for RETREAT', senderFaulty: false, faulty: [3], strategy: fakeReady,
    adversarial: prioritise((m) => m.from === 3), adversarialText: 'every message from process 3 is delivered before anything else',
    describe: 'Process 0 broadcasts ATTACK. Process 3 tells everyone, first, that it echoes RETREAT and is ready to accept it. One READY is fewer than t + 1 = 2, so no correct process is moved.',
  },
  {
    id: 'equivocate', label: 'Faulty sender: ATTACK to processes 1 and 2, RETREAT to process 3', senderFaulty: true, faulty: [0], strategy: equivocatingSender,
    adversarial: prioritise((m) => m.from === 0), adversarialText: 'the faulty sender’s messages are delivered first',
    describe: 'The sender equivocates. RETREAT can gather at most two echoes (process 3 and the sender), short of the quorum of three, so no correct process can become ready for it.',
  },
  {
    id: 'partial', label: 'Faulty sender reaches only processes 1 and 2; process 3 is starved', senderFaulty: true, faulty: [0], strategy: partialSender,
    adversarial: prioritise((m) => m.to !== 3), adversarialText: 'every message to process 3 waits until nothing else is left',
    describe: 'Process 3 never receives an initial message and is the last to hear anything. Totality: once processes 1 and 2 accept, their two READY messages (t + 1) bring process 3 along.',
  },
  {
    id: 'silent-sender', label: 'Faulty sender that stays silent: no initial message at all', senderFaulty: true, faulty: [0], strategy: silentFaulty,
    adversarial: fifo, adversarialText: 'there is nothing to schedule: no message is ever sent',
    describe: 'The sender is faulty and sends nothing. No correct process has anything to echo, so none accepts — reliable broadcast allows that, and the page reports it as no delivery, not as agreement reached.',
  },
  {
    id: 'silent', label: 'Correct sender; process 3 is faulty and silent', senderFaulty: false, faulty: [3], strategy: silentFaulty,
    adversarial: prioritise((m) => m.to !== 1), adversarialText: 'every message to process 1 waits until nothing else is left',
    describe: 'Process 3 sends nothing. The three correct processes are exactly n − t, enough for every quorum.',
  },
];

/**
 * Seeded fuzzing (tests only): the faulty process sends a random message of a random
 * kind and value to a random process at the start and after some deliveries, at most
 * `budget` times in all, so a run ends.
 */
export function fuzzFaulty(rng: Rng, budget = 30): FaultyStrategy {
  let left = budget;
  const kinds: Kind[] = ['initial', 'echo', 'ready'];
  const burst = (self: number, n: number): Omit<BMsg, 'id'>[] => {
    const out: Omit<BMsg, 'id'>[] = [];
    const count = Math.floor(rng() * 4);
    for (let i = 0; i < count && left > 0; i++, left--) {
      out.push({ from: self, to: Math.floor(rng() * n), kind: kinds[Math.floor(rng() * 3)], value: ORDERS[Math.floor(rng() * 2)] });
    }
    return out;
  };
  return { id: 'fuzz', start: burst, onReceive: (self, n) => (rng() < 0.3 ? burst(self, n) : []) };
}
