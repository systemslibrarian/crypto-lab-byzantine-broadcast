/** Small display helpers shared by the panels. */
import type { Fate } from '../proto/sm';
import { short } from '../proto/types';
import { h } from './dom';

export const FATE: Readonly<Record<Fate, { icon: string; text: string; tone: 'ok' | 'info' | 'bad' }>> = {
  accepted: { icon: '✓', text: 'accepted: a new order for V', tone: 'ok' },
  known: { icon: '•', text: 'ignored: already in V', tone: 'info' },
  'bad-signature': { icon: '✕', text: 'dropped: a signature does not verify', tone: 'bad' },
  'repeated-signer': { icon: '✕', text: 'dropped: a name appears twice', tone: 'bad' },
  'wrong-round': { icon: '✕', text: 'dropped: outside its round', tone: 'bad' },
  'bad-form': { icon: '✕', text: 'dropped: not a signed order', tone: 'bad' },
  'at-traitor': { icon: '→', text: 'reached a traitor', tone: 'info' },
};

export function fateCell(f: Fate): HTMLElement {
  const x = FATE[f];
  return h('span', { class: `fate fate-${x.tone}`, 'data-fate': f }, h('span', { 'aria-hidden': 'true' }, `${x.icon} `), x.text);
}

/** "0:3:5" — LSP's notation for an order signed by 0, then 3, then 5. */
export const chainText = (chain: readonly number[]): string => chain.join(':');
export const who = (g: number): string => short(g);
export const sigShort = (hex: string): string => (/^0+$/.test(hex) ? '00…00 (none)' : `${hex.slice(0, 8)}…`);

/** A role badge: icon + word, never colour alone. */
export function roleBadge(loyal: boolean, words: readonly [string, string] = ['loyal', 'traitor']): HTMLElement {
  return h('span', { class: `role role-${loyal ? 'loyal' : 'traitor'}`, 'data-role': loyal ? 'loyal' : 'traitor' }, h('span', { 'aria-hidden': 'true' }, loyal ? '● ' : '◆ '), loyal ? words[0] : words[1]);
}
