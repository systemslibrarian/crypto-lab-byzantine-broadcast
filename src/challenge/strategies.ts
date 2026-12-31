/**
 * The worked program, the control and the starter, written once in TypeScript so the
 * unit tests and the shared fixtures run exactly what python/solutions/*.py and
 * python/starters/traitors.py do.
 */
import type { PlanMessage, Setup } from './bb-game';

type Oracle = { setup(): Promise<unknown> };

/** Oral: lie about the commander's order. Signed: a signed ATTACK through traitors only, delivered to one loyal lieutenant as late as the chain allows. */
export async function worked(oracle: Oracle): Promise<{ messages: PlanMessage[] }> {
  const g = (await oracle.setup()) as Setup;
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: 'RETREAT' })) };
  return { messages: [{ round: me.length, from: me[me.length - 1], to: g.loyal[0], value: 'ATTACK', chain: [0, ...me] }] };
}

/** Control. Oral: tell the truth. Signed: the commander equivocates in round 0, where every loyal lieutenant can still relay. */
export async function control(oracle: Oracle): Promise<{ messages: PlanMessage[] }> {
  const g = (await oracle.setup()) as Setup;
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: g.commanderOrder! })) };
  return { messages: g.loyal.map((to, i) => ({ round: 0, from: 0, to, value: i === 0 ? 'ATTACK' : 'RETREAT', chain: [0] })) };
}

/** Starter: behave like loyal generals. */
export async function starter(oracle: Oracle): Promise<{ messages: PlanMessage[] }> {
  const g = (await oracle.setup()) as Setup;
  const me = g.traitors.filter((t) => t !== 0);
  if (!g.signed) return { messages: g.loyal.map((to) => ({ round: 1, from: me[0], to, value: g.commanderOrder! })) };
  return { messages: [...g.loyal, ...me].map((to) => ({ round: 0, from: 0, to, value: 'ATTACK', chain: [0] })) };
}
