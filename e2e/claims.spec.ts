import { createPublicKey, verify as edVerify } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { boot } from './gate';

/**
 * The claims suite (§4.1b): what the page SAYS, re-derived here by separate code.
 * Every exhibit publishes its evidence as JSON. This file re-verifies every Ed25519
 * signature with node:crypto over an encoding it builds itself, replays every message a
 * loyal lieutenant received through its own SM(m) rules, recounts OM(m) messages from
 * LSP's formula, enumerates all 16 three-general rules itself, and replays every Bracha
 * delivery through its own state machine with thresholds taken from the paper.
 */
type Order = 'ATTACK' | 'RETREAT';
type Rec = { round: number; from: number; to: number; value: Order; chain: number[]; sigs: string[]; fate: string; sentBy: string };
type Lt = { id: number; loyal: boolean; V: Order[]; choice: Order | null };
type SmData = { n: number; m: number; relayDepth: number; rounds: number; rightOrder?: Order; commander: { loyal: boolean; order: Order }; traitors: number[]; publicKeys: string[]; records: Rec[]; lieutenants: Lt[] };

const LABEL = Buffer.from('crypto-lab-byzantine-broadcast/SM/v1', 'ascii');
const encode = (value: Order, chain: number[], prev: string[]): Buffer =>
  Buffer.concat([LABEL, Buffer.from([0, chain.length - 1, value === 'ATTACK' ? 1 : 2, chain.length, ...chain]), ...prev.map((s) => Buffer.from(s, 'hex'))]);
const key = (hex: string) => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(hex, 'hex')]), format: 'der', type: 'spki' });
const sigOk = (pub: string, msg: Buffer, sig: string): boolean => {
  try { return edVerify(null, msg, key(pub), Buffer.from(sig, 'hex')); } catch { return false; }
};

/** SM(m) from LSP §4, written again here: what each loyal lieutenant should have done with what it received. */
function replaySM(d: SmData): { fates: string[]; V: Map<number, Set<Order>> } {
  const V = new Map<number, Set<Order>>();
  for (const l of d.lieutenants) if (l.loyal) V.set(l.id, new Set());
  const fates = d.records.map((r) => {
    const mine = V.get(r.to);
    if (!mine) return 'at-traitor';
    if (r.chain.length === 0 || r.chain[0] !== 0 || r.sigs.length !== r.chain.length) return 'bad-form';
    if (new Set(r.chain).size !== r.chain.length) return 'repeated-signer';
    if (r.chain.length - 1 !== r.round) return 'wrong-round';
    for (let p = 0; p < r.chain.length; p++) if (!sigOk(d.publicKeys[r.chain[p]], encode(r.value, r.chain.slice(0, p + 1), r.sigs.slice(0, p)), r.sigs[p])) return 'bad-signature';
    if (mine.has(r.value)) return 'known';
    mine.add(r.value);
    return 'accepted';
  });
  return { fates, V };
}
const choiceOf = (v: Set<Order>): Order => (v.size === 1 ? [...v][0] : 'RETREAT');

async function raw<T>(page: Page, id: string): Promise<T> {
  return JSON.parse((await page.locator(`#${id} pre`).textContent()) ?? 'null') as T;
}
async function openTab(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}

/** Everything a replay must agree with: fates, V, choices, relays, IC1, IC2. */
function checkSM(d: SmData): { agreement: boolean } {
  const { fates, V } = replaySM(d);
  expect(d.records.map((r) => r.fate)).toEqual(fates);
  for (const l of d.lieutenants.filter((x) => x.loyal)) {
    expect(l.V, `L${l.id}`).toEqual([...V.get(l.id)!].sort());
    expect(l.choice, `L${l.id}`).toBe(choiceOf(V.get(l.id)!));
  }
  // Every accepted order with k < relayDepth is signed by its receiver and relayed in round k + 1 to every lieutenant not on it.
  d.records.forEach((r, i) => {
    if (fates[i] !== 'accepted' || r.chain.length - 1 >= d.relayDepth) return;
    for (let to = 1; to < d.n; to++) {
      if (to === r.to || r.chain.includes(to)) continue;
      const relay = d.records.find((x) => x.round === r.round + 1 && x.from === r.to && x.to === to && x.value === r.value && x.chain.join() === [...r.chain, r.to].join());
      expect(relay, `relay of ${r.value} by L${r.to} to L${to}`).toBeTruthy();
      expect(sigOk(d.publicKeys[r.to], encode(r.value, relay!.chain, relay!.sigs.slice(0, -1)), relay!.sigs.at(-1)!)).toBe(true);
    }
  });
  const loyal = d.lieutenants.filter((l) => l.loyal).map((l) => l.choice);
  expect(d.rounds).toBe(d.relayDepth + 1);
  return { agreement: loyal.every((c) => c === loyal[0]) };
}

test.describe('displayed claims', () => {
  test('generals: OM(m) message counts follow (n − 1) + (n − 1)(n − 2) + … and the bounds follow n > 3m and m ≤ n − 2', async ({ page }) => {
    await boot(page, 'dark');
    for (const n of [7, 4]) {
      await page.locator('#gn-n').selectOption(String(n));
      await expect(page.locator('#gn-table tbody tr')).toHaveCount(n - 1);
      const d = await raw<{ n: number; rows: { m: number; oralBound: boolean; signedBound: boolean; rounds: number; omMessages: number; smMessages: number }[] }>(page, 'gn-raw');
      expect(d.n).toBe(n);
      for (const r of d.rows) {
        let total = 0;
        let term = 1;
        for (let k = 1; k <= r.m + 1; k++) { term *= n - k; total += term; }
        expect(r.omMessages, `n=${n} m=${r.m}`).toBe(total);
        // All loyal: n − 1 from the commander, then (m ≥ 1) each lieutenant relays to the n − 2 others once.
        expect(r.smMessages).toBe(r.m === 0 ? n - 1 : (n - 1) + (n - 1) * (n - 2));
        expect(r.oralBound).toBe(n > 3 * r.m);
        expect(r.signedBound).toBe(true);
        expect(r.rounds).toBe(r.m + 1);
        await expect(page.locator(`#gn-table tr[data-m="${r.m}"] [data-field="om-messages"]`)).toHaveText(String(total));
      }
    }
  });

  test('three generals: Lieutenant 1’s view is byte-identical in Figures 1 and 2, and every rule re-checked outside the page', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Three generals, one traitor/);
    type Run = { scenario: string; traitor: number; views: { lieutenant: number; fromCommander: Order; otherSays: Order; bytes: string }[]; decisions: { lieutenant: number; order: Order }[]; ic1: boolean; ic2: boolean };
    const code = (o: Order): string => (o === 'ATTACK' ? '01' : '02');
    for (const rule of ['majority', 'commander', 'other', 'any-attack']) {
      await page.locator('#tg-rule').selectOption(rule);
      await expect.poll(async () => (await raw<{ rule: string }>(page, 'tg-raw')).rule).toBe(rule);
      const d = await raw<{ table: Record<string, Order>; runs: Run[] }>(page, 'tg-raw');
      const [f1, f2, f3] = d.runs;
      for (const r of d.runs) for (const v of r.views) expect(v.bytes).toBe(`0${v.lieutenant}${code(v.fromCommander)}${code(v.otherSays)}`);
      expect(f1.views.find((v) => v.lieutenant === 1)!.bytes).toBe('010102');
      expect(f2.views.find((v) => v.lieutenant === 1)!.bytes).toBe('010102');
      expect(f2.views.find((v) => v.lieutenant === 2)!.bytes).toBe('020201');
      expect(f3.views.find((v) => v.lieutenant === 2)!.bytes).toBe('020201');
      // Same view, same decision; and the rule's table decides it.
      const decide = (v: Run['views'][number]) => d.table[`${v.fromCommander[0]}${v.otherSays[0]}`];
      for (const r of d.runs) for (const v of r.views) expect(r.decisions.find((x) => x.lieutenant === v.lieutenant)!.order).toBe(decide(v));
      // Figure 1 needs ATTACK (IC2); Figure 2 needs L1 = L2; mirror needs RETREAT. Some figure must fail.
      const ok1 = decide(f1.views[0]) === 'ATTACK';
      const ok2 = decide(f2.views[0]) === decide(f2.views[1]);
      const ok3 = decide(f3.views[0]) === 'RETREAT';
      expect(f1.ic2).toBe(ok1);
      expect(f2.ic1).toBe(ok2);
      expect(f3.ic2).toBe(ok3);
      expect(ok1 && ok2 && ok3).toBe(false);
      await expect(page.locator('#tg-out .verdict[data-verdict="rule-fails"]')).toBeVisible();
    }
    await page.locator('#tg-all-run').click();
    await expect(page.locator('#tg-all-out .verdict[data-verdict="no-rule-survives"]')).toBeVisible();
    const all = await raw<{ rule: Record<string, Order>; passes: boolean }[]>(page, 'tg-all-raw');
    expect(all).toHaveLength(16);
    expect(new Set(all.map((v) => JSON.stringify(v.rule))).size).toBe(16);
    const orders: Order[] = ['ATTACK', 'RETREAT'];
    for (const v of all) {
      const f = (a: Order, b: Order): Order => v.rule[`${a[0]}${b[0]}`];
      let passes = true;
      for (const a of orders) for (const b of orders) if (f(a, b) !== f(b, a)) passes = false; // traitorous commander: L1 sees (a, b), L2 sees (b, a)
      for (const o of orders) for (const lie of orders) if (f(o, lie) !== o) passes = false; // lying lieutenant: the loyal one sees (o, lie)
      expect(v.passes).toBe(passes);
      expect(passes).toBe(false);
    }
    await page.locator('#tg-four-run').click();
    await expect(page.locator('#tg-four-out .verdict[data-verdict="om1-holds"]')).toBeVisible();
    const four = await raw<{ traitor: number; order: Order; lies: Order[]; outputs: { id: number; loyal: boolean; value: Order }[] }[]>(page, 'tg-four-raw');
    expect(four).toHaveLength(32);
    for (const s of four) {
      // OM(1), four generals, written again: each loyal lieutenant takes majority(commander's value, two relays).
      const fromC = (i: number): Order => (s.traitor === 0 ? s.lies[i - 1] : s.order);
      const relay = (j: number, i: number): Order => (j === s.traitor ? s.lies[[1, 2, 3].filter((x) => x !== j).indexOf(i)] : fromC(j));
      const maj = (xs: Order[]): Order => (xs.filter((x) => x === 'ATTACK').length >= 2 ? 'ATTACK' : 'RETREAT');
      const loyal = [1, 2, 3].filter((i) => i !== s.traitor).map((i) => maj([fromC(i), ...[1, 2, 3].filter((j) => j !== i).map((j) => relay(j, i))]));
      expect(s.outputs.filter((o) => o.loyal).map((o) => o.value)).toEqual(loyal);
      expect(new Set(loyal).size).toBe(1);
      if (s.traitor !== 0) expect(loyal[0]).toBe(s.order);
    }
  });

  test('SM(m): every signature re-verified with node:crypto and every V re-derived outside the page', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Signed messages SM\(m\)/);
    await expect(page.locator('#sm-out .verdict[data-verdict="agreed"]')).toBeVisible({ timeout: 30_000 });
    const first = await raw<SmData>(page, 'sm-raw');
    expect(first).toMatchObject({ n: 7, m: 2, traitors: [0, 6] });
    // The equivocating commander: every loyal lieutenant ends with both orders.
    expect(checkSM(first).agreement).toBe(true);
    for (const l of first.lieutenants.filter((x) => x.loyal)) expect(l.V).toEqual(['ATTACK', 'RETREAT']);
    // No-op guard: re-selecting the same value keeps the fresh run.
    await page.locator('#sm-m').selectOption('2');
    await page.locator('#sm-m').dispatchEvent('change');
    await expect(page.locator('#sm-out .verdict[data-verdict="agreed"]')).toBeVisible();
    for (const [n, m, strategy] of [[7, 5, 'equivocate'], [7, 3, 'selective'], [6, 4, 'forward-one'], [5, 2, 'tamper'], [4, 1, 'silent'], [7, 0, 'none'], [3, 1, 'late-chain']] as const) {
      await page.locator('#sm-n').selectOption(String(n));
      await page.locator('#sm-m').selectOption(String(m));
      await page.locator('#sm-strategy').selectOption(strategy);
      // Retirement: a changed setting retires the old run and says so.
      await expect(page.locator('#sm-out [data-verdict="retired"]')).toContainText('retired');
      await expect(page.locator('#sm-out .verdict')).toHaveCount(0);
      await page.locator('#sm-run').click();
      await expect.poll(async () => { const d = await raw<SmData | null>(page, 'sm-raw'); return d && `${d.n}/${d.m}`; }, { timeout: 30_000 }).toBe(`${n}/${m}`);
      const d = await raw<SmData>(page, 'sm-raw');
      expect(d.rounds).toBe(m + 1);
      expect(checkSM(d).agreement, `${strategy} n=${n} m=${m}`).toBe(true);
      if (d.commander.loyal) for (const l of d.lieutenants.filter((x) => x.loyal)) expect(l.choice).toBe(d.commander.order);
      if (strategy === 'tamper') {
        const bad = d.records.filter((r) => r.sentBy === 'traitor').map((r) => r.fate).sort();
        expect(new Set(bad)).toEqual(new Set(['bad-signature', 'repeated-signer', 'wrong-round']));
        await expect(page.locator('#sm-out .verdict')).toContainText('tampered messages were dropped');
      }
      if (strategy === 'silent') for (const l of d.lieutenants.filter((x) => x.loyal)) expect(l.choice).toBe('RETREAT');
    }
    // FAIL-CLOSED: m ≥ n − 1 is refused, with the paper's reason.
    await page.locator('#sm-n').selectOption('5');
    await page.locator('#sm-m').selectOption('4');
    await page.locator('#sm-run').click();
    await expect(page.locator('#sm-out .verdict[data-verdict="refused-vacuous"]')).toContainText('vacuous if there are fewer than m + 2 generals');
  });

  test('cut short: the late chain splits SM(m − 1) and not SM(m), re-derived for m = 1 to 5', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Why enough rounds matter/);
    for (const m of [2, 1, 3, 5]) {
      if (m !== 2) {
        await page.locator('#cut-m').selectOption(String(m));
        await expect(page.locator('#cut-out [data-verdict="retired"]')).toBeVisible();
        await page.locator('#cut-run').click();
      }
      await expect.poll(async () => (await raw<{ m: number } | null>(page, 'cut-raw'))?.m, { timeout: 30_000 }).toBe(m);
      type Half = Omit<SmData, 'n' | 'm' | 'commander' | 'traitors'> & { agreement: boolean };
      const d = await raw<{ m: number; traitors: number[]; full: Half; short: Half }>(page, 'cut-raw');
      expect(d.traitors).toHaveLength(m);
      expect(d.traitors).toContain(0);
      const as = (h: Half): SmData => ({ ...h, n: 7, m, commander: { loyal: false, order: 'ATTACK' }, traitors: d.traitors });
      expect(d.full.rounds).toBe(m + 1);
      expect(d.short.rounds).toBe(m);
      expect(checkSM(as(d.full)).agreement).toBe(true);
      expect(checkSM(as(d.short)).agreement).toBe(false);
      const shortLoyal = d.short.lieutenants.filter((l) => l.loyal);
      expect(shortLoyal.filter((l) => l.choice === 'ATTACK')).toHaveLength(1);
      expect(d.full.lieutenants.filter((l) => l.loyal).every((l) => l.choice === 'ATTACK')).toBe(true);
      // The one traitor message arrives in round m − 1 carrying m − 1 lieutenant signatures.
      const late = d.short.records.filter((r) => r.sentBy === 'traitor');
      expect(late.map((r) => [r.round, r.chain.length - 1])).toEqual([[m - 1, m - 1]]);
      await expect(page.locator('#cut-short .verdict[data-verdict="split"]')).toBeVisible();
      await expect(page.locator('#cut-full .verdict[data-verdict="agreed"]')).toBeVisible();
    }
  });

  test('Bracha: every delivery replayed through a separate implementation, with the paper’s thresholds', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Bracha broadcast/);
    type Step = { step: number; from: number; to: number; kind: 'initial' | 'echo' | 'ready'; value: Order; effect: string };
    type Br = { n: number; t: number; sender: number; senderCorrect: boolean; faulty: number[]; thresholds: { echo: number; ready: number; accept: number }; broken: boolean; steps: Step[]; processes: { id: number; correct: boolean; accepted: Order | null }[]; validity: boolean | null; agreement: boolean | null; totality: boolean | null; completed: boolean; acceptedCount: number; correctCount: number; outcome: string };
    const cases: [string, string, boolean, (d: Br) => void][] = [
      ['fake-ready', 'adversarial', false, (d) => expect(d.processes.filter((p) => p.correct).map((p) => p.accepted)).toEqual(['ATTACK', 'ATTACK', 'ATTACK'])],
      ['fake-ready', 'adversarial', true, (d) => { expect(d.validity).toBe(false); expect(d.processes.filter((p) => p.correct).map((p) => p.accepted)).toEqual(['RETREAT', 'RETREAT', 'RETREAT']); }],
      ['equivocate', 'adversarial', false, (d) => expect(d.agreement && d.totality).toBe(true)],
      ['partial', 'adversarial', false, (d) => { expect(d.steps.some((s) => s.to === 3 && s.kind === 'initial')).toBe(false); expect(d.processes[3].accepted).toBe('ATTACK'); }],
      ['silent', 'random', false, (d) => expect(d.processes.filter((p) => p.correct).every((p) => p.accepted === 'ATTACK')).toBe(true)],
      // Review B1: a silent faulty sender — nothing is sent, so nothing can be accepted.
      ['silent-sender', 'adversarial', false, (d) => { expect(d.steps).toHaveLength(0); expect(d.senderCorrect).toBe(false); }],
    ];
    for (const [scenario, scheduler, broken, extra] of cases) {
      await page.locator('#br-scenario').selectOption(scenario);
      await page.locator('#br-scheduler').selectOption(scheduler);
      await page.locator('#br-broken').setChecked(broken);
      await page.locator('#br-run').click();
      await expect(page.locator('#br-out .verdict')).toBeVisible();
      const d = await raw<Br>(page, 'br-raw');
      // Bracha Fig. 1: echo quorum > (n + t)/2, READY amplification t + 1, accept 2t + 1 — unless deliberately broken.
      expect(d.thresholds).toEqual({ echo: Math.floor((d.n + d.t) / 2) + 1, ready: d.t + (broken ? 0 : 1), accept: 2 * d.t + 1 });
      expect(d.broken).toBe(broken);
      // Replay: our own process, counting the first message of each kind from each sender.
      const st = new Map<number, { echo?: Order; ready?: Order; accepted?: Order; initial: boolean; first: Set<string>; cnt: Map<string, number> }>();
      for (const p of d.processes) if (p.correct) st.set(p.id, { initial: false, first: new Set(), cnt: new Map() });
      const count = (s: { cnt: Map<string, number> }, k: string, v: Order) => s.cnt.get(`${k}:${v}`) ?? 0;
      for (const s of d.steps) {
        const p = st.get(s.to);
        if (!p) { expect(s.effect).toBe('at faulty'); continue; }
        let ignored = false;
        if (s.kind === 'initial') { if (s.from !== d.sender || p.initial) ignored = true; else p.initial = true; }
        else if (p.first.has(`${s.kind}:${s.from}`)) ignored = true;
        else { p.first.add(`${s.kind}:${s.from}`); p.cnt.set(`${s.kind}:${s.value}`, count(p, s.kind, s.value) + 1); }
        if (ignored) { expect(s.effect).toBe('ignored'); continue; }
        const effects: string[] = [];
        const hot = (['ATTACK', 'RETREAT'] as Order[]).find((v) => count(p, 'echo', v) >= d.thresholds.echo || count(p, 'ready', v) >= d.thresholds.ready);
        if (!p.echo) { const v = s.kind === 'initial' ? s.value : hot; if (v) { p.echo = v; effects.push(`echo ${v}`); } }
        if (!p.ready && hot) { p.ready = hot; effects.push(`ready ${hot}`); }
        if (!p.accepted) { const v = (['ATTACK', 'RETREAT'] as Order[]).find((x) => count(p, 'ready', x) >= d.thresholds.accept); if (v) { p.accepted = v; effects.push(`accept ${v}`); } }
        expect(s.effect, `step ${s.step}`).toBe(effects.join(', '));
      }
      // Every message a correct process sent was delivered: one echo and one ready to each of the n.
      for (const [id, p] of st) {
        expect(d.processes[id].accepted).toBe(p.accepted ?? null);
        if (p.echo) expect(d.steps.filter((s) => s.from === id && s.kind === 'echo')).toHaveLength(d.n);
        if (p.ready) expect(d.steps.filter((s) => s.from === id && s.kind === 'ready')).toHaveLength(d.n);
      }
      const acc = [...st.values()].map((p) => p.accepted ?? null);
      const nAcc = acc.filter((a) => a !== null).length;
      const agreement = new Set(acc.filter(Boolean)).size <= 1;
      const totality = nAcc === 0 || nAcc === acc.length;
      const validity = !d.senderCorrect || acc.every((a) => a === 'ATTACK');
      // Every curated run drains the pool: no message is left waiting (each one was replayed above).
      expect(d.completed).toBe(true);
      expect(d.agreement).toBe(agreement);
      expect(d.totality).toBe(totality);
      expect(d.validity).toBe(validity);
      extra(d);
      // Review B1: four outcomes, re-derived here from the replay — no delivery is not delivered agreement.
      const want = !validity || !agreement || !totality ? 'broken' : nAcc === 0 ? 'no-delivery' : 'delivered';
      await expect(page.locator('#br-out .verdict')).toHaveAttribute('data-verdict', want);
      await expect(page.locator('#br-delivery')).toHaveAttribute('data-accepted', String(nAcc));
      await expect(page.locator('#br-delivery')).toHaveAttribute('data-correct', String(acc.length));
      if (want === 'no-delivery') {
        await expect(page.locator('#br-out .verdict')).toContainText('NO DELIVERY');
        await expect(page.locator('#br-out .verdict')).toContainText('only conditionally');
        await expect(page.locator('#br-delivery')).toContainText('Delivery: none');
        await expect(page.locator('#br-log-empty')).toBeVisible();
        for (const k of ['agreement', 'totality']) await expect(page.locator(`#br-properties [data-property="${k}"]`)).toHaveAttribute('data-state', 'conditional');
        await expect(page.locator('#br-out .verdict-pass')).toHaveCount(0);
      } else if (want === 'delivered') {
        await expect(page.locator('#br-properties [data-state="conditional"]')).toHaveCount(0);
      }
      if (broken) await expect(page.locator('#br-out .broken-badge')).toContainText('DELIBERATELY BROKEN');
    }
  });

  test('the assumptions are on the page: signatures do not deliver, keys need trusted distribution, no session id; broadcast is not consensus (review B2, B3)', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Signed messages SM\(m\)/);
    const a = page.locator('#sm-assumptions');
    await expect(a).toBeVisible();
    await expect(a).toContainText('they do not deliver it');
    await expect(a).toContainText('trusted key distribution');
    await expect(a).toContainText('no session identifier');
    await expect(a).toContainText('draws new keys');
    await page.locator('#panel-sm details.threat > summary').click();
    await expect(page.locator('#panel-sm details.threat')).toContainText('trusted key distribution');
    await openTab(page, /Bracha broadcast/);
    await expect(page.locator('#panel-bracha .callout-caveat')).toContainText('Reliable broadcast is not consensus');
    await page.locator('#panel-bracha details.threat > summary').click();
    const tm = page.locator('#panel-bracha details.threat');
    await expect(tm).toContainText('eventual delivery is assumed');
    await expect(tm).toContainText('authenticated point-to-point channels');
    await expect(tm).toContainText('agreement is about sameness, not correctness');
  });

  test('the negative claim: a traitorous commander’s one consistent order passes every check and is agreed on', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Signed messages SM\(m\)/);
    await page.locator('#sm-fixture').click();
    const out = page.locator('#sm-out');
    // 1. Reached.
    await expect(out.locator('.verdict[data-verdict="agreed-on-traitors-order"]')).toBeVisible({ timeout: 30_000 });
    await expect(out.locator('.verdict')).toContainText('AGREED — ON THE TRAITOR’S ORDER');
    // 2. Every check the page makes is enforced and green — and the record agrees, re-derived here.
    const keys = await out.locator('#sm-checks [data-check]').evaluateAll((n) => n.map((e) => `${(e as HTMLElement).dataset.check}:${(e as HTMLElement).dataset.ok}`));
    expect(keys.length).toBeGreaterThanOrEqual(7);
    for (const k of keys) expect(k.endsWith(':true'), k).toBe(true);
    await expect(out.locator('#sm-checks [data-enforced="false"]')).toHaveCount(0);
    const d = await raw<SmData>(page, 'sm-raw');
    expect(checkSM(d).agreement).toBe(true);
    expect(d.commander.loyal).toBe(false);
    expect(d.rightOrder).toBe('ATTACK');
    for (const l of d.lieutenants.filter((x) => x.loyal)) expect(l.V).toEqual(['RETREAT']);
    expect(d.records.every((r) => r.fate === 'accepted' || r.fate === 'known' || r.fate === 'at-traitor')).toBe(true);
    // 3. The limitation is stated, visibly, in this state.
    const claim = out.locator('.negative-claim[data-claim="negative"]');
    await expect(claim).toBeVisible();
    await expect(claim).toContainText('Agreement does not make the order right: a traitorous commander’s order is agreed on just as firmly as a loyal one’s, as long as it is consistent.');
    await expect(claim).toContainText('Every signature is genuine, every check passes');
  });
});
