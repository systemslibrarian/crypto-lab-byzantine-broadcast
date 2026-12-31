/**
 * Shared browser/Python fixtures: games the page played (setup, the plan each program
 * returned, every SM message with its real Ed25519 signatures and fate, and the loyal
 * lieutenants' decisions). The Python kit replays each plan through its OWN OM(1), SM and
 * Ed25519 (RFC 8032 §6) and must reproduce the same setup, the same signatures byte for
 * byte, the same fates and the same decisions.
 * Regenerate with WRITE_FIXTURES=1 npx vitest run src/challenge/fixtures.test.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXERCISES, gameBytes, parsePlan, playPlan, setupOf, type ExerciseId } from './bb-game';
import { control, worked } from './strategies';
import { hexOf } from '../proto/types';

const FILE = resolve('python/fixtures/cases.json');

async function record(id: ExerciseId, strategy: typeof worked, bytes: Uint8Array) {
  const { setup, seeds } = setupOf(id, bytes);
  const plan = parsePlan(await strategy({ setup: async () => setup }), setup);
  const o = playPlan(setup, plan, seeds);
  return { plan: plan.messages, decisions: o.decisions, won: o.won, dropped: o.dropped, records: o.records ?? null, publicKeys: o.publicKeys ?? null };
}

describe('shared browser/Python fixtures', () => {
  it('cases.json: real games, each program’s plan, every signed message and the outcome', async () => {
    if (process.env.WRITE_FIXTURES) {
      const cases = [];
      for (const id of Object.keys(EXERCISES) as ExerciseId[]) {
        for (const s of [1, 2]) {
          const bytes = Uint8Array.from({ length: gameBytes(id) }, (_, i) => (s * 101 + i * 29 + id.length * 7) & 255);
          cases.push({ exercise: id, bytes: hexOf(bytes), setup: setupOf(id, bytes).setup, worked: await record(id, worked, bytes), control: await record(id, control, bytes) });
        }
      }
      writeFileSync(FILE, `${JSON.stringify({ cases }, null, 1)}\n`);
    }
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as { cases: { exercise: ExerciseId; bytes: string; setup: unknown; worked: Awaited<ReturnType<typeof record>>; control: Awaited<ReturnType<typeof record>> }[] };
    expect(data.cases).toHaveLength(8);
    for (const c of data.cases) {
      const bytes = Uint8Array.from(c.bytes.match(/../g)!, (x) => parseInt(x, 16));
      expect(setupOf(c.exercise, bytes).setup).toEqual(c.setup);
      // Replaying the recorded plans gives the recorded outcomes, signatures included.
      for (const which of ['worked', 'control'] as const) {
        expect(await record(c.exercise, which === 'worked' ? worked : control, bytes), `${c.exercise} ${which}`).toEqual(c[which]);
      }
      expect(c.control.won).toBe(false);
    }
    expect(data.cases.map((c) => c.worked.won)).toEqual([true, true, false, false, false, false, true, true]);
  });
});
