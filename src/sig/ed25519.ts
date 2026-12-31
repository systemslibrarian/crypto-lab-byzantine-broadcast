/**
 * Ed25519 (RFC 8032) for the signed-message algorithm SM(m).
 *
 * The signatures are real Ed25519, computed by @noble/curves (Paul Miller's audited,
 * dependency-free implementation; chosen over WebCrypto because Ed25519 in WebCrypto
 * is asynchronous and not yet in every browser this lab supports, and SM(m) is run
 * round by round in ordinary synchronous code). Verification is strict RFC 8032
 * (zip215 off). src/sig/ed25519.test.ts pins the RFC 8032 §7.1 vectors, including the
 * 1023-byte message, and checks every signature again with node:crypto.
 *
 * EXACT ENCODING of what general j signs when it adds its name to an order
 * (LSP §4: "v:0:j1:...:jk"). With chain = [0, j1, ..., jk] (the signers so far, j = jk)
 * and sigs = the k signatures already on the order (0's, j1's, ..., j(k−1)'s):
 *
 *   ASCII "crypto-lab-byzantine-broadcast/SM/v1"   36 bytes, the domain label
 *   0x00                                             1 byte, ends the label
 *   k                                                1 byte, the signer's position = the round it is sent in
 *   value code                                       1 byte, 0x01 ATTACK, 0x02 RETREAT
 *   chain length (k + 1)                             1 byte
 *   chain[0..k]                                      one byte per general id
 *   sigs[0..k−1]                                     64 bytes each, in chain order
 *
 * So each signature covers the round, the order, every name before it and every
 * signature before it: no one can change the order, drop or reorder a name, or
 * move the order to another round without breaking a loyal general's signature.
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import type { Order } from '../proto/types';

export const SM_LABEL = 'crypto-lab-byzantine-broadcast/SM/v1';
export const VALUE_CODE: Readonly<Record<Order, number>> = { ATTACK: 1, RETREAT: 2 };
export const SIG_BYTES = 64;

export interface KeyPair {
  readonly secret: Uint8Array;
  readonly publicKey: Uint8Array;
}

/** A key pair from a 32-byte seed (RFC 8032 "secret key"). */
export function keyFromSeed(seed: Uint8Array): KeyPair {
  if (!(seed instanceof Uint8Array) || seed.length !== 32) throw new TypeError('An Ed25519 secret key is 32 bytes.');
  return { secret: seed, publicKey: ed25519.getPublicKey(seed) };
}

export function sign(secret: Uint8Array, message: Uint8Array): Uint8Array {
  return ed25519.sign(message, secret);
}

/** Strict RFC 8032 verification; any malformed input is simply "not valid". */
export function verify(publicKey: Uint8Array, message: Uint8Array, signature: Uint8Array): boolean {
  if (signature.length !== SIG_BYTES || publicKey.length !== 32) return false;
  try {
    return ed25519.verify(signature, message, publicKey, { zip215: false });
  } catch {
    return false;
  }
}

/** The bytes the last general in `chain` signs (see the encoding above). */
export function smSignedBytes(value: Order, chain: readonly number[], prevSigs: readonly Uint8Array[]): Uint8Array {
  const k = chain.length - 1;
  if (k < 0 || prevSigs.length !== k) throw new RangeError('A chain of k + 1 names carries k earlier signatures.');
  const label = new TextEncoder().encode(SM_LABEL);
  const out = new Uint8Array(label.length + 4 + chain.length + SIG_BYTES * k);
  let at = 0;
  out.set(label, at); at += label.length;
  out[at++] = 0x00;
  out[at++] = k;
  out[at++] = VALUE_CODE[value];
  out[at++] = chain.length;
  for (const g of chain) out[at++] = g;
  for (const s of prevSigs) { out.set(s, at); at += SIG_BYTES; }
  return out;
}
