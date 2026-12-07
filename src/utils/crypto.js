/**
 * Cryptographic Utilities & SHA-256 Hash-Chain Engine.
 * Implements SHA-256 using TextEncoder and DataView word packing.
 */

function rightRotate(value, amount) {
  return (value >>> amount) | (value << (32 - amount));
}

function buildSha256Constants() {
  const maxWord = Math.pow(2, 32);
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = Math.trunc(Math.pow(candidate, 0.5) * maxWord);
      k[primeCounter++] = Math.trunc(Math.pow(candidate, 1 / 3) * maxWord);
    }
  }
  return { initialHash: hash.slice(0, 8), k };
}

const { initialHash: SHA256_INIT_HASH, k: SHA256_K } = buildSha256Constants();

function padSha256Bytes(bytes) {
  const byteLength = bytes.length;
  const bitLength = byteLength * 8;
  const padLength = (56 - ((byteLength + 1) % 64) + 64) % 64;
  const totalBytes = byteLength + 1 + padLength + 8;

  const padded = new Uint8Array(totalBytes);
  padded.set(bytes);
  padded[byteLength] = 0x80;

  const view = new DataView(padded.buffer);
  const maxWord = Math.pow(2, 32);
  const hi = Math.floor(bitLength / maxWord);
  const lo = bitLength >>> 0;
  view.setUint32(totalBytes - 8, hi, false);
  view.setUint32(totalBytes - 4, lo, false);

  const wordCount = totalBytes >> 2;
  const words = new Array(wordCount);
  for (let i = 0; i < wordCount; i++) {
    words[i] = view.getUint32(i * 4, false);
  }
  return words;
}

function computeSha256Round(w, i, hash) {
  const w15 = w[i - 15];
  const w2 = w[i - 2];
  const a = hash[0];
  const e = hash[4];
  const scheduleWord =
    i < 16
      ? w[i]
      : Math.trunc(
          w[i - 16] +
            (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[i - 7] +
            (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
        ) & -1;
  w[i] = scheduleWord;

  const temp1 =
    hash[7] +
    (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
    ((e & hash[5]) ^ (~e & hash[6])) +
    SHA256_K[i] +
    scheduleWord;
  const temp2 =
    (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
    ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

  hash.unshift(Math.trunc(temp1 + temp2) & -1);
  hash.length = 8;
  hash[4] = Math.trunc(hash[4] + temp1) & -1;
}

function processSha256Chunk(w, hash) {
  const oldHash = hash.slice(0, 8);
  for (let i = 0; i < 64; i++) {
    computeSha256Round(w, i, hash);
  }
  for (let i = 0; i < 8; i++) {
    hash[i] = Math.trunc(hash[i] + oldHash[i]) & -1;
  }
}

function formatSha256Digest(hash) {
  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j >= 0; j--) {
      const b = (hash[i] >> (8 * j)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Standard FIPS 180-4 SHA-256 cryptographic hash function using TextEncoder.
 * Outputs genuine 64-character lowercase hexadecimal digest.
 * @param {string|number|object} input - Input to hash
 * @returns {string} 64-character SHA-256 hexadecimal string
 */
export function sha256(input) {
  const raw = typeof input !== 'string' ? String(input ?? '') : input;
  const bytes = new TextEncoder().encode(raw);
  const words = padSha256Bytes(bytes);
  const hash = SHA256_INIT_HASH.slice();

  for (let j = 0; j < words.length;) {
    const chunk = words.slice(j, (j += 16));
    processSha256Chunk(chunk, hash);
  }

  return formatSha256Digest(hash);
}

// Only sha256 is used by MediStock (src/services/audit.js). The AURA-era
// citizen-ledger helpers (sha256Async, computeBlockHash,
// verifyLedgerIntegrity, computeMerkleRoot, repairLedgerChain) were removed
// 2026-12-07: dead code, zero callers in this repo.