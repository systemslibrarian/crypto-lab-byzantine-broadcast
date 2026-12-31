import { createPublicKey, verify as nodeVerify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import vectors from './rfc8032-vectors.json';
import { keyFromSeed, sign, SM_LABEL, smSignedBytes, verify } from './ed25519';
import { fromHex, hexOf } from '../proto/types';

const nodeKey = (pub: Uint8Array) => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub)]), format: 'der', type: 'spki' });

describe('Ed25519 known answers (RFC 8032 §7.1)', () => {
  it('the five RFC 8032 Ed25519 vectors, including the 1023-byte message: public key and signature match the RFC', () => {
    expect(vectors.vectors.map((v) => v.name)).toEqual(['TEST 1', 'TEST 2', 'TEST 3', 'TEST 1024', 'TEST SHA(abc)']);
    expect(vectors.vectors[3].message.length / 2).toBe(1023);
    for (const v of vectors.vectors) {
      const k = keyFromSeed(fromHex(v.secret));
      expect(hexOf(k.publicKey), v.name).toBe(v.public);
      const sig = sign(k.secret, fromHex(v.message));
      expect(hexOf(sig), v.name).toBe(v.signature);
      expect(verify(k.publicKey, fromHex(v.message), sig)).toBe(true);
    }
  });

  it('rejects a flipped bit in the message, the signature or the key, and malformed lengths', () => {
    const v = vectors.vectors[2];
    const pub = fromHex(v.public);
    const msg = fromHex(v.message);
    const sig = fromHex(v.signature);
    expect(verify(pub, msg, sig)).toBe(true);
    expect(verify(pub, Uint8Array.from(msg, (b, i) => (i === 0 ? b ^ 1 : b)), sig)).toBe(false);
    expect(verify(pub, msg, Uint8Array.from(sig, (b, i) => (i === 40 ? b ^ 1 : b)))).toBe(false);
    expect(verify(fromHex(vectors.vectors[1].public), msg, sig)).toBe(false);
    expect(verify(pub, msg, sig.subarray(0, 63))).toBe(false);
    expect(verify(pub, msg, new Uint8Array(64))).toBe(false);
    expect(() => keyFromSeed(new Uint8Array(31))).toThrow('32 bytes');
  });
});

describe('the SM(m) signed encoding', () => {
  it('lays out label, 0x00, position k, value code, chain length, chain, earlier signatures — byte for byte', () => {
    const label = Buffer.from(SM_LABEL, 'ascii');
    expect(label.length).toBe(36);
    const s1 = new Uint8Array(64).fill(0xaa);
    const s2 = new Uint8Array(64).fill(0xbb);
    const b = smSignedBytes('RETREAT', [0, 4, 2], [s1, s2]);
    const expected = Buffer.concat([label, Buffer.from([0x00, 2, 0x02, 3, 0, 4, 2]), s1, s2]);
    expect(Buffer.from(b).equals(expected)).toBe(true);
    expect(hexOf(smSignedBytes('ATTACK', [0], [])).slice(-10)).toBe('0000010100');
    expect(() => smSignedBytes('ATTACK', [0, 1], [])).toThrow('k earlier signatures');
  });

  it('every signature the lab makes over that encoding also verifies under node:crypto (independent implementation)', () => {
    const k = keyFromSeed(Uint8Array.from({ length: 32 }, (_, i) => i * 7));
    const b = smSignedBytes('ATTACK', [0, 3], [new Uint8Array(64).fill(1)]);
    const sig = sign(k.secret, b);
    expect(nodeVerify(null, Buffer.from(b), nodeKey(k.publicKey), Buffer.from(sig))).toBe(true);
  });
});
