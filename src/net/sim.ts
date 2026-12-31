/**
 * The two networks the protocols run on. Each party is its own state machine; the
 * network only moves messages. The adversary controls the faulty parties and, in the
 * asynchronous network, the order of delivery — nothing else.
 *
 * - LockstepNetwork: synchronous rounds (LSP's assumptions A1–A3). Every message sent
 *   in round r is delivered in round r, in the order it was sent, and a missing
 *   message is noticed at the round's end (A3).
 * - AsyncNetwork: no rounds and no clocks (Bracha §1). Messages wait in a pool and a
 *   scheduler picks which one is delivered next. Eventual delivery: the run ends only
 *   when the pool is empty, so every message sent is delivered at some point.
 */
export class LockstepNetwork<M extends { round: number }> {
  private queued: M[] = [];
  readonly delivered: M[] = [];

  /** Queue messages for the round given in each message. */
  send(...messages: M[]): void {
    this.queued.push(...messages);
  }

  /** Everything queued for `round`, in sending order; it leaves the queue. */
  take(round: number): M[] {
    const now = this.queued.filter((m) => m.round === round);
    this.queued = this.queued.filter((m) => m.round !== round);
    this.delivered.push(...now);
    return now;
  }

  get pending(): number {
    return this.queued.length;
  }
}

/** Picks the index of the next message to deliver from the pool. */
export type Scheduler<M> = (pool: readonly M[], step: number) => number;

export class AsyncNetwork<M> {
  private pool: M[] = [];
  private delivered = 0;

  constructor(private readonly scheduler: Scheduler<M>, private readonly maxSteps = 10_000) {}

  send(...messages: M[]): void {
    this.pool.push(...messages);
  }

  get pending(): readonly M[] {
    return this.pool;
  }

  /** Deliver one message chosen by the scheduler; undefined when the pool is empty. */
  next(): M | undefined {
    if (this.pool.length === 0) return undefined;
    if (this.delivered >= this.maxSteps) throw new Error(`not finished within the budget of ${this.maxSteps} deliveries`);
    const i = this.scheduler(this.pool, this.delivered);
    if (!Number.isInteger(i) || i < 0 || i >= this.pool.length) throw new RangeError('The scheduler picked a message that is not in the pool.');
    this.delivered++;
    return this.pool.splice(i, 1)[0];
  }
}
