/**
 * Cryptographic Utilities & SHA-256 Hash-Chain Engine.
 * Implements SHA-256 using TextEncoder and DataView word packing.
 */

/**
 * @param {number} value
 * @param {number} amount
 * @returns {number}
 */
function rightRotate(value, amount) {
  return (value >>> amount) | (value << (32 - amount));
}

/** @returns {{ initialHash: number[], k: number[] }} */
function buildSha256Constants() {
  const maxWord = Math.pow(2, 32);
  /** @type {number[]} */
  const hash = [];
  /** @type {number[]} */
  const k = [];
  let primeCounter = 0;
  /** @type {Record<number, number>} */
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

/**
 * @param {Uint8Array} bytes
 * @returns {number[]}
 */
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
  /** @type {number[]} */
  const words = new Array(wordCount);
  for (let i = 0; i < wordCount; i++) {
    words[i] = view.getUint32(i * 4, false);
  }
  return words;
}

/**
 * @param {number[]} w
 * @param {number} i
 * @returns {number}
 */
function sha256ScheduleWord(w, i) {
  const w15 = w[i - 15] ?? 0;
  const w2 = w[i - 2] ?? 0;
  return i < 16
    ? (w[i] ?? 0)
    : Math.trunc(
        (w[i - 16] ?? 0) +
          (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
          (w[i - 7] ?? 0) +
          (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
      ) & -1;
}

/**
 * @param {number[]} hash
 * @param {number} i
 * @param {number} scheduleWord
 * @returns {number}
 */
function sha256Temp1(hash, i, scheduleWord) {
  const e = hash[4] ?? 0;
  return (
    (hash[7] ?? 0) +
    (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
    ((e & (hash[5] ?? 0)) ^ (~e & (hash[6] ?? 0))) +
    (SHA256_K[i] ?? 0) +
    scheduleWord
  );
}

/**
 * @param {number[]} hash
 * @returns {number}
 */
function sha256Temp2(hash) {
  const a = hash[0] ?? 0;
  return (
    (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
    ((a & (hash[1] ?? 0)) ^ (a & (hash[2] ?? 0)) ^ ((hash[1] ?? 0) & (hash[2] ?? 0)))
  );
}

/**
 * @param {number[]} w
 * @param {number} i
 * @param {number[]} hash
 */
function computeSha256Round(w, i, hash) {
  const scheduleWord = sha256ScheduleWord(w, i);
  w[i] = scheduleWord;

  const temp1 = sha256Temp1(hash, i, scheduleWord);
  const temp2 = sha256Temp2(hash);

  hash.unshift(Math.trunc(temp1 + temp2) & -1);
  hash.length = 8;
  hash[4] = Math.trunc((hash[4] ?? 0) + temp1) & -1;
}

/**
 * @param {number[]} w
 * @param {number[]} hash
 */
function processSha256Chunk(w, hash) {
  const oldHash = hash.slice(0, 8);
  for (let i = 0; i < 64; i++) {
    computeSha256Round(w, i, hash);
  }
  for (let i = 0; i < 8; i++) {
    hash[i] = Math.trunc((hash[i] ?? 0) + (oldHash[i] ?? 0)) & -1;
  }
}

/**
 * @param {number[]} hash
 * @returns {string}
 */
function formatSha256Digest(hash) {
  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j >= 0; j--) {
      const b = ((hash[i] ?? 0) >> (8 * j)) & 255;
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
