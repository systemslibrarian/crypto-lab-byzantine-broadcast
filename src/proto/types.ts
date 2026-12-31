/** The two orders of Lamport, Shostak and Pease. RETREAT is the paper's default order (§3). */
export type Order = 'ATTACK' | 'RETREAT';
export const ORDERS: readonly Order[] = ['ATTACK', 'RETREAT'];
export const DEFAULT_ORDER: Order = 'RETREAT';
export const other = (o: Order): Order => (o === 'ATTACK' ? 'RETREAT' : 'ATTACK');

/** General 0 is the commander; generals 1..n−1 are the lieutenants (LSP §4 numbering). */
export const COMMANDER = 0;
export const name = (g: number): string => (g === COMMANDER ? 'Commander' : `Lieutenant ${g}`);
export const short = (g: number): string => (g === COMMANDER ? 'C' : `L${g}`);

/** One row of a verifier's checklist: enforced checks render pass/fail; switched-off ones are marked as not made. */
export interface CheckRow {
  readonly key: string;
  readonly ok: boolean;
  readonly enforced: boolean;
  readonly text: string;
}

export const hexOf = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
