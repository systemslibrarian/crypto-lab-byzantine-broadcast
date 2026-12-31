import { describe, expect, it } from 'vitest';
import { CLOSED_MESSAGE, EXERCISES, FIRST_MESSAGE, MAX_MESSAGES, RETURN_MESSAGE, SETUP_MESSAGE, createBbGame, gameBytes, messageRule, setupOf, type ExerciseId } from './bb-game';
import { control, starter, worked } from './strategies';

const fixed = (seed: number) => ({ randomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => (seed * 37 + i * 11) & 255) });
async function play(id: ExerciseId, strategy: typeof worked, seed: number): Promise<boolean> {
  const game = await createBbGame(id, fixed(seed));
  return (await game.finish(await strategy(game.oracles as never))).won;
}
const ids = Object.keys(EXERCISES) as ExerciseId[];

describe('The Byzantine Challenge', () => {
  it('the worked program wins exactly as predicted: oral-three 1, oral-four 0, signed-full 0, signed-short 1', async () => {
    const expected: Record<ExerciseId, boolean> = { 'oral-three': true, 'oral-four': false, 'signed-full': false, 'signed-short': true };
    for (const id of ids) for (const seed of [1, 2, 3]) expect(await play(id, worked, seed), `${id} ${seed}`).toBe(expected[id]);
  });

  it('the control and the starter never win', async () => {
    for (const id of ids) for (const seed of [4, 5]) {
      expect(await play(id, control, seed), id).toBe(false);
      expect(await play(id, starter, seed), id).toBe(false);
    }
  });

  it('setup: the traitors, the loyal lieutenants and the rounds; the traitor lieutenant comes from the random byte', async () => {
    const game = await createBbGame('signed-short', fixed(4));
    const s = (await game.oracles.setup([])) as Record<string, unknown>;
    // byte 0 = (4·37) & 255 = 148; 1 + 148 mod 4 = 1.
    expect(s).toMatchObject({ exercise: 'signed-short', n: 5, m: 2, signed: true, rounds: 2, traitors: [0, 1], loyal: [2, 3, 4], commanderLoyal: false, commanderOrder: null });
    const oral = await createBbGame('oral-four', fixed(4));
    // 1 + 148 mod 3 = 2.
    expect(await oral.oracles.setup(undefined)).toMatchObject({ n: 4, rounds: 2, traitors: [2], loyal: [1, 3], commanderLoyal: true, commanderOrder: 'ATTACK' });
  });

  it('the late chain in signed-full is relayed and agreed on; in signed-short it is not relayed and splits the loyal lieutenants', async () => {
    for (const id of ['signed-full', 'signed-short'] as const) {
      const game = await createBbGame(id, fixed(6));
      const outcome = await game.finish(await worked(game.oracles as never));
      expect(outcome.detail).toContain(id === 'signed-full' ? 'IC1 and IC2 held' : 'ATTACK');
    }
  });

  it('FAIL-CLOSED: setup with arguments or twice, an answer before setup, a malformed or rule-breaking plan, sticky failure, a closed game', async () => {
    for (const bad of [1, [1], 'x']) {
      const g = await createBbGame('oral-three', fixed(1));
      await expect(g.oracles.setup(bad)).rejects.toThrow(SETUP_MESSAGE);
      await expect(g.oracles.setup([])).rejects.toThrow(SETUP_MESSAGE);
    }
    const twice = await createBbGame('oral-three', fixed(1));
    await twice.oracles.setup([]);
    await expect(twice.oracles.setup([])).rejects.toThrow(SETUP_MESSAGE);
    const early = await createBbGame('signed-full', fixed(1));
    await expect(early.finish({ messages: [] })).rejects.toThrow(FIRST_MESSAGE);
    for (const bad of [null, 5, [], {}, { messages: 1 }, { messages: [], x: 1 }, { messages: new Array(MAX_MESSAGES + 1).fill({}) }]) {
      const g = await createBbGame('signed-full', fixed(1));
      await g.oracles.setup([]);
      await expect(g.finish(bad as never), JSON.stringify(bad)).rejects.toThrow(RETURN_MESSAGE);
    }
    // fixed(1): byte 0 = 37 → signed traitor lieutenant 1 + 37 mod 4 = 2; oral-three traitor 1 + 37 mod 2 = 2.
    const signedRule = messageRule(true, 5, 3);
    for (const m of [
      { round: 0, from: 1, to: 3, value: 'ATTACK', chain: [0] }, // from a loyal general
      { round: 3, from: 0, to: 3, value: 'ATTACK', chain: [0] }, // no round 3 in SM(2)
      { round: 0, from: 0, to: 0, value: 'ATTACK', chain: [0] }, // to the commander
      { round: 0, from: 2, to: 2, value: 'ATTACK', chain: [0] }, // to itself
      { round: 0, from: 0, to: 3, value: 'attack', chain: [0] },
      { round: 0, from: 0, to: 3, value: 'ATTACK', chain: [] },
      { round: 0, from: 0, to: 3, value: 'ATTACK', chain: [0, 9] },
      { round: 0, from: 0, to: 3, value: 'ATTACK' },
      { round: 0.5, from: 0, to: 3, value: 'ATTACK', chain: [0] },
    ]) {
      const g = await createBbGame('signed-full', fixed(1));
      await g.oracles.setup([]);
      await expect(g.finish({ messages: [m] } as never), JSON.stringify(m)).rejects.toThrow(signedRule);
      await expect(g.oracles.setup([])).rejects.toThrow(signedRule);
    }
    const oralRule = messageRule(false, 3, 2);
    for (const msgs of [[{ round: 0, from: 2, to: 1, value: 'RETREAT' }], [{ round: 1, from: 2, to: 1, value: 'RETREAT', chain: [0] }], [{ round: 1, from: 2, to: 1, value: 'RETREAT' }, { round: 1, from: 2, to: 1, value: 'ATTACK' }]]) {
      const g = await createBbGame('oral-three', fixed(1));
      await g.oracles.setup([]);
      await expect(g.finish({ messages: msgs } as never)).rejects.toThrow(oralRule);
    }
    const done = await createBbGame('oral-three', fixed(1));
    await done.oracles.setup([]);
    await done.finish({ messages: [] });
    await expect(done.oracles.setup([])).rejects.toThrow(CLOSED_MESSAGE);
  });

  it('a chain that claims a loyal signature the traitors never received is dropped, and the game says so', async () => {
    const g = await createBbGame('signed-short', fixed(1)); // traitors [0, 2]; loyal 1, 3, 4
    await g.oracles.setup([]);
    const o = await g.finish({ messages: [{ round: 1, from: 2, to: 3, value: 'ATTACK', chain: [0, 1] }] });
    expect(o.won).toBe(false);
    expect(o.detail).toContain('1 of your messages failed verification');
  });

  it('draws 1 byte per oral game and 1 + 32·5 per signed game, and refuses a bad random source', async () => {
    expect(ids.map(gameBytes)).toEqual([1, 1, 161, 161]);
    let calls = 0;
    await createBbGame('signed-full', { randomBytes: (n) => { calls++; expect(n).toBe(161); return new Uint8Array(n); } });
    expect(calls).toBe(1);
    expect(setupOf('signed-full', new Uint8Array(161)).seeds).toHaveLength(5);
    await expect(createBbGame('oral-four', { randomBytes: () => new Uint8Array(3) })).rejects.toThrow('invalid byte string');
  });
});
