/**
 * Bracha's reliable broadcast — G. Bracha, "Asynchronous Byzantine Agreement
 * Protocols", Information and Computation 75(2), 1987, §2, Fig. 1 — transcribed:
 *
 *   step 0 (by the sender p): send (initial, v) to all the processes.
 *   step 1: wait until the receipt of one (initial, v) message or (n+t)/2 (echo, v)
 *           messages or t+1 (ready, v) messages for some v. Send (echo, v) to all.
 *   step 2: wait until the receipt of (n+t)/2 (echo, v) messages or t+1 (ready, v)
 *           messages (including messages received in step 1) for some v.
 *           Send (ready, v) to all.
 *   step 3: wait until the receipt of 2t+1 (ready, v) messages (including messages
 *           received in steps 1 and 2) for some v. Accept v.
 *
 * THRESHOLDS PINNED. Fig. 1 writes "(n+t)/2 (echo, v)"; the proof of Lemma 1 reads it as
 * "more than (n+t)/2", and Lemma 4 uses n − t > (n+t)/2. So the echo quorum here is the
 * least whole number above (n+t)/2: ⌊(n+t)/2⌋ + 1 (3 for n = 4, t = 1). READY
 * amplification is t + 1 (2), acceptance 2t + 1 (3). Correct for 0 ≤ t < n/3 (§2.2).
 *
 * "A correct process sends one message of each type": each process sends at most one
 * echo and one ready. A receiver counts the FIRST message of each type from each sender
 * (a faulty sender's second echo is ignored); an initial counts only from the sender
 * p (the receiver knows who sent a message). Processes send to all n, themselves included.
 *
 * Properties checked (§2): validity — if the sender is correct, every correct process
 * accepts its value; agreement — no two correct processes accept different values;
 * totality — if one correct process accepts, every correct process eventually does.
 */
import { AsyncNetwork, type Scheduler } from '../net/sim';
import type { Order } from './types';

export type Kind = 'initial' | 'echo' | 'ready';
export interface BMsg {
  readonly id: number;
  readonly from: number;
  readonly to: number;
  readonly kind: Kind;
  readonly value: Order;
}

export interface Thresholds {
  readonly echo: number;
  readonly ready: number;
  readonly accept: number;
}

/** The pinned thresholds: echo quorum > (n+t)/2, READY amplification t + 1, acceptance 2t + 1. */
export function thresholds(n: number, t: number): Thresholds {
  return { echo: Math.floor((n + t) / 2) + 1, ready: t + 1, accept: 2 * t + 1 };
}

/** A deliberately BROKEN variant for Exhibit 05: READY amplification one lower than Bracha's. */
export function brokenThresholds(n: number, t: number): Thresholds {
  const good = thresholds(n, t);
  return { ...good, ready: good.ready - 1 };
}

type Out = { kind: Kind; value: Order };

/** One correct process: its own state machine. */
export class BrachaProcess {
  echoSent: Order | null = null;
  readySent: Order | null = null;
  accepted: Order | null = null;
  private initialSeen = false;
  private readonly firsts = new Map<string, Order>(); // `${kind}:${from}` → value of the first such message
  private readonly counts = new Map<string, Set<number>>(); // `${kind}:${value}` → senders

  constructor(readonly id: number, readonly sender: number, private readonly th: Thresholds) {}

  private count(kind: Kind, value: Order): number {
    return this.counts.get(`${kind}:${value}`)?.size ?? 0;
  }

  /** Deliver one message; returns what this process sends (to all) as a result, and whether it accepted. */
  receive(msg: BMsg): { out: Out[]; accepted: Order | null; ignored: boolean } {
    let ignored = false;
    if (msg.kind === 'initial') {
      if (msg.from !== this.sender || this.initialSeen) ignored = true;
      else this.initialSeen = true;
    } else {
      const key = `${msg.kind}:${msg.from}`;
      if (this.firsts.has(key)) ignored = true;
      else {
        this.firsts.set(key, msg.value);
        const c = `${msg.kind}:${msg.value}`;
        if (!this.counts.has(c)) this.counts.set(c, new Set());
        this.counts.get(c)!.add(msg.from);
      }
    }
    const out: Out[] = [];
    let newlyAccepted: Order | null = null;
    if (ignored) return { out, accepted: null, ignored };
    const values: Order[] = ['ATTACK', 'RETREAT'];
    // step 1
    if (this.echoSent === null) {
      const v = (msg.kind === 'initial' ? msg.value : null)
        ?? values.find((x) => this.count('echo', x) >= this.th.echo || this.count('ready', x) >= this.th.ready) ?? null;
      if (v !== null) {
        this.echoSent = v;
        out.push({ kind: 'echo', value: v });
      }
    }
    // step 2
    if (this.readySent === null) {
      const v = values.find((x) => this.count('echo', x) >= this.th.echo || this.count('ready', x) >= this.th.ready) ?? null;
      if (v !== null) {
        this.readySent = v;
        out.push({ kind: 'ready', value: v });
      }
    }
    // step 3
    if (this.accepted === null) {
      const v = values.find((x) => this.count('ready', x) >= this.th.accept) ?? null;
      if (v !== null) {
        this.accepted = v;
        newlyAccepted = v;
      }
    }
    return { out, accepted: newlyAccepted, ignored };
  }
}

/** A faulty process: anything it likes, in reply to anything it receives. */
export interface FaultyStrategy {
  readonly id: string;
  start(self: number, n: number): Omit<BMsg, 'id'>[];
  onReceive(self: number, n: number, msg: BMsg): Omit<BMsg, 'id'>[];
}

export interface BrachaConfig {
  readonly n: number;
  readonly t: number;
  readonly sender: number;
  /** The sender's value, if the sender is correct. */
  readonly value: Order;
  readonly faulty: readonly number[];
  readonly strategy: FaultyStrategy;
  readonly scheduler: Scheduler<BMsg>;
  readonly thresholds?: Thresholds;
  readonly maxSteps?: number;
}

export interface BrachaStep {
  readonly step: number;
  readonly from: number;
  readonly to: number;
  readonly kind: Kind;
  readonly value: Order;
  /** What the receiver did: 'echo ATTACK', 'ready ATTACK', 'accept ATTACK', 'ignored', 'at faulty', '' */
  readonly effect: string;
}

export interface BrachaRun {
  readonly n: number;
  readonly t: number;
  readonly sender: number;
  readonly senderCorrect: boolean;
  readonly value: Order;
  readonly faulty: number[];
  readonly thresholds: Thresholds;
  readonly broken: boolean;
  readonly steps: BrachaStep[];
  readonly processes: { id: number; correct: boolean; echo: Order | null; ready: Order | null; accepted: Order | null; acceptedAt: number | null }[];
  readonly validity: boolean;
  readonly agreement: boolean;
  readonly totality: boolean;
  readonly messages: number;
}

export const BRACHA_RESILIENCE = 'Bracha’s broadcast needs t < n/3: n ≥ 3t + 1.';

export function runBracha(cfg: BrachaConfig): BrachaRun {
  const { n, t, sender } = cfg;
  if (!Number.isInteger(n) || n < 1 || n > 16) throw new RangeError('n must be from 1 to 16.');
  if (!Number.isInteger(t) || t < 0 || 3 * t >= n) throw new RangeError(BRACHA_RESILIENCE);
  if (cfg.faulty.length > t) throw new RangeError(`At most t = ${t} faulty processes.`);
  const th = cfg.thresholds ?? thresholds(n, t);
  const good = thresholds(n, t);
  const broken = th.echo !== good.echo || th.ready !== good.ready || th.accept !== good.accept;
  const faulty = new Set(cfg.faulty);
  const procs = new Map<number, BrachaProcess>();
  for (let i = 0; i < n; i++) if (!faulty.has(i)) procs.set(i, new BrachaProcess(i, sender, th));
  const net = new AsyncNetwork<BMsg>(cfg.scheduler, cfg.maxSteps ?? 20_000);
  let nextId = 0;
  const post = (from: number, out: Out[]): void => {
    for (const o of out) for (let to = 0; to < n; to++) net.send({ id: nextId++, from, to, kind: o.kind, value: o.value });
  };
  const postRaw = (msgs: Omit<BMsg, 'id'>[], self: number): void => {
    for (const m of msgs) {
      if (m.from !== self) throw new Error('A faulty process may speak only as itself.');
      if (!Number.isInteger(m.to) || m.to < 0 || m.to >= n) throw new RangeError('A message goes to one of the n processes.');
      net.send({ ...m, id: nextId++ });
    }
  };
  if (!faulty.has(sender)) post(sender, [{ kind: 'initial', value: cfg.value }]);
  for (const f of [...faulty].sort((a, b) => a - b)) postRaw(cfg.strategy.start(f, n), f);
  // [extension] point: asynchronous Byzantine AGREEMENT would run rounds of this broadcast
  // and break ties with a common coin (Bracha §3–4; Cachin, Kursawe and Shoup) — not built here.
  const steps: BrachaStep[] = [];
  const acceptedAt = new Map<number, number>();
  for (let msg = net.next(); msg; msg = net.next()) {
    const step = steps.length + 1;
    const p = procs.get(msg.to);
    let effect = '';
    if (!p) {
      effect = 'at faulty';
      postRaw(cfg.strategy.onReceive(msg.to, n, msg), msg.to);
    } else {
      const r = p.receive(msg);
      if (r.ignored) effect = 'ignored';
      else {
        effect = [...r.out.map((o) => `${o.kind} ${o.value}`), r.accepted ? `accept ${r.accepted}` : ''].filter(Boolean).join(', ');
        if (r.accepted) acceptedAt.set(p.id, step);
        post(p.id, r.out);
      }
    }
    steps.push({ step, from: msg.from, to: msg.to, kind: msg.kind, value: msg.value, effect });
  }
  const processes = Array.from({ length: n }, (_, id) => {
    const p = procs.get(id);
    return p
      ? { id, correct: true, echo: p.echoSent, ready: p.readySent, accepted: p.accepted, acceptedAt: acceptedAt.get(id) ?? null }
      : { id, correct: false, echo: null, ready: null, accepted: null, acceptedAt: null };
  });
  const correct = processes.filter((p) => p.correct);
  const senderCorrect = !faulty.has(sender);
  const accepted = correct.map((p) => p.accepted).filter((v): v is Order => v !== null);
  const validity = !senderCorrect || correct.every((p) => p.accepted === cfg.value);
  const agreement = accepted.every((v) => v === accepted[0]);
  const totality = accepted.length === 0 || accepted.length === correct.length;
  return { n, t, sender, senderCorrect, value: cfg.value, faulty: [...faulty].sort((a, b) => a - b), thresholds: th, broken, steps, processes, validity, agreement, totality, messages: steps.length };
}
