#!/usr/bin/env node
/*
 * Mutation runner (§4.1c). Every mutation is a CONCRETE PATCH — file, an anchor
 * that must occur exactly once, its replacement — never a sentence. A KILL is
 * defined by four rules, all enforced here:
 *   1. the owning test PASSED unmutated, in this same run;
 *   2. the patch actually CHANGED the file (anchor found exactly once);
 *   3. the run served the MUTATED code — the built bundle's hash moved;
 *   4. a patch that does not compile is DOES NOT BUILD, never a kill.
 * A red run whose output is a build error, a server that never started or a
 * refused connection is classified, not counted. Playwright runs with CI=1 so
 * `reuseExistingServer` is off and no stale server can answer.
 *
 * The records in mutations/observed.json are written by this script from what
 * it ran. Nothing in that file is typed by hand.
 *
 * Usage: node scripts/mutate.mjs            all mutations
 *        node scripts/mutate.mjs M03 M07    selected ids
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

// Both runners treat the name as a REGULAR EXPRESSION. An unescaped "[00]" in a
// test name once matched nothing, ran zero tests and passed — the §4.1e hazard —
// so names are escaped here AND every owner run must report a nonzero count.
const re = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT = (name) => `npx vitest run -t ${JSON.stringify(re(name))}`;
// --retries=0: a retry that passes on a lucky draw would read as a survivor.
const CLAIM = (name) => `npx playwright test --project=claims --retries=0 -g ${JSON.stringify(re(name))}`;
const A11Y = `npx playwright test --project=a11y --retries=0 -g "dark theme$"`;

export const MUTATIONS = [
  {
    id: 'M01', what: 'brief E1: an order is accepted with its last signature unchecked (one signature missing from the chain)',
    file: 'src/proto/sm.ts',
    anchor: '    for (let p = 0; p <= k; p++) {',
    replace: '    for (let p = 0; p < k; p++) {',
    owner: UNIT('FAIL-CLOSED: a chain whose LAST signature is missing'),
  },
  {
    id: 'M02', what: 'brief E2: the signature check is skipped (shown on the page)',
    file: 'src/proto/sm.ts',
    anchor: "      if (!this.verifyCached(env.chain[p], bytes, env.sigs[p])) return { fate: 'bad-signature', relays: [] };",
    replace: "      if (!this.verifyCached(env.chain[p], bytes, env.sigs[p]) && round < 0) return { fate: 'bad-signature', relays: [] };",
    owner: CLAIM('SM(m): every signature re-verified with node:crypto'),
  },
  {
    id: 'M03', what: 'brief E3: a lieutenant relays without adding its own signature',
    file: 'src/proto/sm.ts',
    anchor: '    const sigs = [...env.sigs, own];',
    replace: '    const sigs = own.length ? [...env.sigs] : [];',
    owner: UNIT('equivocating commander, m = 1..5'),
  },
  {
    id: 'M04', what: 'brief E4: the choice function differs between lieutenants (even ones take the first order in V)',
    file: 'src/proto/sm.ts',
    anchor: '    return choice(this.V);',
    replace: '    return this.id % 2 ? choice(this.V) : [...this.V].sort()[0] ?? DEFAULT_ORDER;',
    owner: CLAIM('SM(m): every signature re-verified with node:crypto'),
  },
  {
    id: 'M05', what: 'brief E5: Bracha READY amplification lowered by one from t + 1',
    file: 'src/proto/bracha.ts',
    anchor: '  return { echo: Math.floor((n + t) / 2) + 1, ready: t + 1, accept: 2 * t + 1 };',
    replace: '  return { echo: Math.floor((n + t) / 2) + 1, ready: t, accept: 2 * t + 1 };',
    owner: UNIT('validity: a correct sender’s ATTACK is accepted'),
  },
  {
    id: 'M06', what: 'the round deadline is not enforced: an order arriving after its round is accepted',
    file: 'src/proto/sm.ts',
    anchor: "    if (k !== round) return { fate: 'wrong-round', relays: [] };",
    replace: "    if (k > round) return { fate: 'wrong-round', relays: [] };",
    owner: UNIT('FAIL-CLOSED: an altered order, a repeated signer and an order past its deadline'),
  },
  {
    id: 'M07', what: 'a repeated signer is allowed in a chain',
    file: 'src/proto/sm.ts',
    anchor: "  if (new Set(chain).size !== chain.length) return 'repeated-signer';",
    replace: "  if (new Set(chain).size < chain.length - 1) return 'repeated-signer';",
    owner: UNIT('FAIL-CLOSED: an altered order, a repeated signer and an order past its deadline'),
  },
  {
    id: 'M08', what: 'relaying stops one signature early: SM(m) behaves like SM(m − 1) (shown on the page)',
    file: 'src/proto/sm.ts',
    anchor: "    if (k >= this.relayDepth) return { fate: 'accepted', relays: [] };",
    replace: "    if (k >= this.relayDepth - 1) return { fate: 'accepted', relays: [] };",
    owner: CLAIM('cut short: the late chain splits SM(m − 1) and not SM(m)'),
  },
  {
    id: 'M09', what: 'the late chain reaches its loyal lieutenant one round early (shown on the page)',
    file: 'src/adv/sm.ts',
    anchor: '    if (round !== lts.length || v.loyal.length === 0) return [];',
    replace: '    if (round !== Math.max(0, lts.length - 1) || v.loyal.length === 0) return [];',
    owner: CLAIM('cut short: the late chain splits SM(m − 1) and not SM(m)'),
  },
  {
    id: 'M10', what: 'OM majority takes a tie as a majority',
    file: 'src/proto/oral.ts',
    anchor: '  for (const v of ORDERS) if (values.filter((x) => x === v).length * 2 > values.length) return v;',
    replace: '  for (const v of ORDERS) if (values.filter((x) => x === v).length * 2 >= values.length) return v;',
    owner: UNIT('majority: more than half, otherwise RETREAT'),
  },
  {
    id: 'M11', what: 'a traitorous lieutenant’s report is replaced by the truth (shown on the page)',
    file: 'src/proto/oral.ts',
    anchor: '    const says = s.traitor === l ? s.traitorReports! : heard[l];',
    replace: '    const says = s.traitor === l && l === 1 ? s.traitorReports! : heard[l];',
    owner: CLAIM('three generals: Lieutenant 1’s view is byte-identical'),
  },
  {
    id: 'M12', what: 'Bracha accepts on 2t READY messages instead of 2t + 1',
    file: 'src/proto/bracha.ts',
    anchor: '      const v = values.find((x) => this.count(\'ready\', x) >= this.th.accept) ?? null;',
    replace: '      const v = values.find((x) => this.count(\'ready\', x) >= this.th.accept - 1) ?? null;',
    owner: CLAIM('Bracha: every delivery replayed through a separate implementation'),
  },
  {
    id: 'M13', what: 'the generals table shows OM(m) message counts off by one (display)',
    file: 'src/ui/generalsPanel.ts',
    anchor: "h('td', { class: 'num', 'data-field': 'om-messages' }, String(r.omMessages)),",
    replace: "h('td', { class: 'num', 'data-field': 'om-messages' }, String(r.omMessages + 1)),",
    owner: CLAIM('generals: OM(m) message counts follow'),
  },
  {
    id: 'M14', what: 'negative-claim statement removed from the fixture (§4.1d bite, assertion 3)',
    file: 'src/ui/smPanel.ts',
    anchor: "export const NEGATIVE_CLAIM = 'Every loyal general agreed. Agreement does not make the order right: a traitorous commander’s order is agreed on just as firmly as a loyal one’s, as long as it is consistent.';",
    replace: "export const NEGATIVE_CLAIM = 'Every loyal general agreed.';",
    owner: CLAIM('the negative claim: a traitorous commander’s one consistent order'),
  },
  {
    id: 'M15', what: 'a check inside the fixture not enforced: IC1 (§4.1d bite, assertion 2)',
    file: 'src/proto/sm.ts',
    anchor: "    { key: 'agreement', ok: run.agreement, enforced: true,",
    replace: "    { key: 'agreement', ok: run.agreement, enforced: false,",
    owner: CLAIM('the negative claim: a traitorous commander’s one consistent order'),
  },
  // Review of 2026-12-31 — B1: the outcome mechanism (no delivery, partial, inconclusive).
  {
    id: 'M17', what: 'review B1: a run in which no correct process accepted is reported as delivered (shown on the page)',
    file: 'src/proto/bracha.ts',
    anchor: "        : accepted.length === 0 ? 'no-delivery'",
    replace: "        : accepted.length < 0 ? 'no-delivery'",
    owner: CLAIM('Bracha: every delivery replayed through a separate implementation'),
  },
  {
    id: 'M18', what: 'review B1: a run cut off by its delivery budget is treated as finished',
    file: 'src/proto/bracha.ts',
    anchor: '      completed = false;',
    replace: '      completed = e instanceof Error;',
    owner: UNIT('B1 budget exhaustion is inconclusive'),
  },
  {
    id: 'M19', what: 'review B1: totality ignores a partial acceptance (one of three accepts)',
    file: 'src/proto/bracha.ts',
    anchor: '  const totality = !completed ? null : accepted.length === 0 || accepted.length === correct.length;',
    replace: '  const totality = !completed ? null : accepted.length === 0 || accepted.length >= 1;',
    owner: UNIT('B1 partial acceptance under a deliberately broken threshold'),
  },
  {
    id: 'M20', what: 'review B1: a wrong accept made before the budget ran out is hidden as inconclusive',
    file: 'src/proto/bracha.ts',
    anchor: '  const wrongAccept = senderCorrect && accepted.some((v) => v !== cfg.value);',
    replace: '  const wrongAccept = senderCorrect && completed && accepted.some((v) => v !== cfg.value);',
    owner: UNIT('B1 an accept that is already wrong stays a violation'),
  },
  {
    id: 'M21', what: 'review B1: the delivery line counts correct processes instead of those that accepted (shown on the page)',
    file: 'src/proto/bracha.ts',
    anchor: 'acceptedCount: accepted.length,',
    replace: 'acceptedCount: correct.length,',
    owner: CLAIM('Bracha: every delivery replayed through a separate implementation'),
  },
  // Review B3: malformed ids.
  {
    id: 'M22', what: 'review B3: an out-of-range sender id is accepted',
    file: 'src/proto/bracha.ts',
    anchor: '  if (!isId(sender)) throw new RangeError(BRACHA_IDS);',
    replace: '  if (!isId(sender) && n < 0) throw new RangeError(BRACHA_IDS);',
    owner: UNIT('FAIL-CLOSED B3: an out-of-range or non-integer sender'),
  },
  {
    id: 'M23', what: 'review B3: out-of-range faulty ids are accepted',
    file: 'src/proto/bracha.ts',
    anchor: '  if (!Array.isArray(cfg.faulty) || !cfg.faulty.every(isId)) throw new RangeError(BRACHA_IDS);',
    replace: '  if (!Array.isArray(cfg.faulty)) throw new RangeError(BRACHA_IDS);',
    owner: UNIT('FAIL-CLOSED B3: an out-of-range or non-integer faulty id'),
  },
  {
    id: 'M24', what: 'review B3: a faulty id named twice is accepted',
    file: 'src/proto/bracha.ts',
    anchor: '  if (new Set(cfg.faulty).size !== cfg.faulty.length) throw new RangeError(BRACHA_IDS);',
    replace: '  if (new Set(cfg.faulty).size > cfg.faulty.length) throw new RangeError(BRACHA_IDS);',
    owner: UNIT('FAIL-CLOSED B3: a faulty id named twice'),
  },
  {
    id: 'M25', what: 'review B3: OM(m) accepts a traitor id outside 0..n − 1',
    file: 'src/proto/oral.ts',
    anchor: '  if (!Array.isArray(traitors) || !traitors.every((g) => Number.isInteger(g) && g >= 0 && g < n) || new Set(traitors).size !== traitors.length) {',
    replace: '  if (!Array.isArray(traitors) || !traitors.every((g) => Number.isInteger(g) && g >= 0) || new Set(traitors).size !== traitors.length) {',
    owner: UNIT('FAIL-CLOSED B3: a traitor id outside'),
  },
  // Review B2: the assumptions statement.
  {
    id: 'M26', what: 'review B2: the key-distribution and session sentence dropped from the assumptions note',
    file: 'src/ui/smPanel.ts',
    anchor: ' They are only as good as the public keys: every general must hold every other general’s right key before the run (trusted key distribution), and this page simply hands the keys out. And the signed bytes carry no session identifier.',
    replace: '',
    owner: CLAIM('the assumptions are on the page'),
  },
  {
    id: 'M16', what: 'gate bite: muted text token darkened below 4.5:1',
    file: 'src/style.css',
    anchor: '--text-dim: #b3bdc8;',
    replace: '--text-dim: #4a525c;',
    owner: A11Y,
  },
];

// Vitest colours its summary even through a pipe, and the colour codes sit between
// "Tests" and the count. Strip them here, before anything parses the output.
const sh = (cmd) => {
  try {
    return { ok: true, out: stripVTControlCharacters(execSync(cmd, { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CI: '1' }, maxBuffer: 64 << 20 })) };
  } catch (e) {
    return { ok: false, out: stripVTControlCharacters(`${e.stdout ?? ''}${e.stderr ?? ''}`) };
  }
};
const bundleHash = () => {
  const dir = join('dist', 'assets');
  const h = createHash('md5');
  for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest('hex');
};
/** Tests actually executed, from the runner's own summary line; 0 means the run proved nothing. */
const testsRan = (out) => {
  const v = /Tests\s+(?:\d+ failed \| )?(\d+) passed/.exec(out) ?? /Tests\s+(\d+) failed/.exec(out);
  const p = /(\d+) passed \(/.exec(out) ?? /(\d+) failed/.exec(out);
  return Number((v ?? p)?.[1] ?? 0);
};
const INFRA = /webServer|ECONNREFUSED|was not able to start|Error: Cannot find module|error TS\d+/;

const wanted = process.argv.slice(2);
const list = wanted.length ? MUTATIONS.filter((m) => wanted.includes(m.id)) : MUTATIONS;

const build0 = sh('npm run build');
if (!build0.ok) throw new Error('baseline build fails; refusing to mutate');
const baseHash = bundleHash();
const ownerBaseline = new Map();
for (const owner of new Set(list.map((m) => m.owner))) {
  const r = sh(owner);
  const n = testsRan(r.out);
  ownerBaseline.set(owner, r.ok && n > 0);
  console.log(`baseline ${r.ok ? 'PASS' : 'FAIL'} (${n} test${n === 1 ? '' : 's'})  ${owner}`);
}

const records = [];
for (const m of list) {
  const src = readFileSync(m.file, 'utf8');
  const count = src.split(m.anchor).length - 1;
  const rec = { id: m.id, what: m.what, file: m.file, owner: m.owner, ownerPassedUnmutated: ownerBaseline.get(m.owner) };
  if (count !== 1) {
    records.push({ ...rec, result: `ANCHOR FOUND ${count} TIMES` });
    console.log(`${m.id} ANCHOR FOUND ${count} TIMES`);
    continue;
  }
  let mutated = src.replace(m.anchor, m.replace);
  if (m.prelude) mutated = mutated.replace(m.prelude.anchor, m.prelude.replace);
  writeFileSync(m.file, mutated);
  try {
    const b = sh('npm run build');
    if (!b.ok) {
      records.push({ ...rec, result: 'DOES NOT BUILD' });
      console.log(`${m.id} DOES NOT BUILD`);
      continue;
    }
    const h = bundleHash();
    const t = sh(m.owner);
    const infra = !t.ok && INFRA.test(t.out);
    const killed = rec.ownerPassedUnmutated && h !== baseHash && !t.ok && !infra;
    const result = killed ? 'KILLED' : infra ? 'INCONCLUSIVE (infrastructure failure)' : h === baseHash ? 'INCONCLUSIVE (bundle unchanged)' : 'SURVIVED';
    const failLine = t.out.split('\n').find((l) => /✘|FAIL|AssertionError|Expected|expect\(/.test(l)) ?? '';
    records.push({ ...rec, bundleHashChanged: h !== baseHash, ownerFailedMutated: !t.ok, result, evidence: failLine.trim().slice(0, 240) });
    console.log(`${m.id} ${result}  ${m.what}`);
  } finally {
    writeFileSync(m.file, src);
  }
}
const restored = sh('npm run build');
const restoredHash = restored.ok ? bundleHash() : 'BUILD FAILED';
const summary = {
  ranAt: new Date().toISOString(),
  baselineBundle: baseHash,
  restoredBundleMatches: restoredHash === baseHash,
  killed: records.filter((r) => r.result === 'KILLED').length,
  total: records.length,
  records,
};
mkdirSync('mutations', { recursive: true });
if (!wanted.length) writeFileSync('mutations/observed.json', JSON.stringify(summary, null, 2) + '\n');
console.log(`\n${summary.killed}/${summary.total} killed; restored bundle matches baseline: ${summary.restoredBundleMatches}`);
if (summary.killed !== summary.total || !summary.restoredBundleMatches) process.exit(1);
