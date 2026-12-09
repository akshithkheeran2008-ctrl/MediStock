/**
 * @file auth.js
 * Password hashing (scrypt) and HMAC session tokens for the optional
 * backend. Tokens carry a per-session jti so logout can revoke exactly
 * one session; verification is constant-time and rejects malformed,
 * expired, or non-revocable payloads.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const TOKEN_TTL_SECONDS = 60 * 60;

/** @param {string} password @returns {{ salt: string, hash: string }} */
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return { salt, hash };
}

/** @param {string} password @param {string} salt @param {string} expectedHash @returns {boolean} */
export function verifyPassword(password, salt, expectedHash) {
  if (typeof password !== 'string' || typeof salt !== 'string') return false;
  const actual = Buffer.from(scryptSync(password, salt, KEY_LENGTH).toString('hex'), 'utf8');
  const expected = Buffer.from(String(expectedHash ?? ''), 'utf8');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function base64UrlEncode(value) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function sign(payloadPart, secret) {
  return createHmac('sha256', secret).update(payloadPart).digest('base64url');
}

/** @param {{ username: string, role: string }} user @param {string} secret @param {number} [nowSeconds] @returns {string} */
export function createSessionToken(user, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = {
    sub: user.username,
    role: user.role,
    // Unique per token so logout can revoke exactly this session (denylist
    // keyed by jti) without invalidating the user's other sessions.
    jti: randomBytes(16).toString('hex'),
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_TTL_SECONDS
  };
  const payloadPart = base64UrlEncode(JSON.stringify(payload));
  return `${payloadPart}.${sign(payloadPart, secret)}`;
}

function hasValidIdentity(payload) {
  if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 64)
    return false;
  if (!['admin', 'operator', 'viewer'].includes(payload.role)) return false;
  // Tokens without a well-formed jti (e.g. issued before revocation existed)
  // are rejected: every accepted token must be individually revocable.
  return typeof payload.jti === 'string' && /^[a-f0-9]{32}$/.test(payload.jti);
}

function hasValidTimes(payload, nowSeconds) {
  if (!Number.isInteger(payload.iat) || payload.iat > nowSeconds + 60) return false;
  if (!Number.isInteger(payload.exp) || payload.exp <= nowSeconds) return false;
  return payload.exp - payload.iat <= TOKEN_TTL_SECONDS;
}

function isValidPayload(payload, nowSeconds) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  return hasValidIdentity(payload) && hasValidTimes(payload, nowSeconds);
}

/** @param {string} token @param {string} secret @param {number} [nowSeconds] @returns {{ sub: string, role: string, jti: string, iat: number, exp: number } | null} */
export function verifySessionToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadPart, signature] = parts;
  const expected = Buffer.from(sign(payloadPart, secret), 'utf8');
  const actual = Buffer.from(signature, 'utf8');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  return isValidPayload(payload, nowSeconds) ? payload : null;
}
