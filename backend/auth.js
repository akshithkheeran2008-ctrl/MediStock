import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const KEY_LENGTH = 64;
const TOKEN_TTL_SECONDS = 60 * 60;

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return { salt, hash };
}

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

export function createSessionToken(user, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = {
    sub: user.username,
    role: user.role,
    iat: nowSeconds,
    exp: nowSeconds + TOKEN_TTL_SECONDS
  };
  const payloadPart = base64UrlEncode(JSON.stringify(payload));
  return `${payloadPart}.${sign(payloadPart, secret)}`;
}

function isValidPayload(payload, nowSeconds) {
  if (!payload || typeof payload.sub !== 'string' || payload.sub.length > 64) return false;
  if (!['admin', 'operator', 'viewer'].includes(payload.role)) return false;
  if (!Number.isFinite(payload.iat) || payload.iat > nowSeconds + 60) return false;
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSeconds) return false;
  return payload.exp - payload.iat <= TOKEN_TTL_SECONDS;
}

export function verifySessionToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string') return null;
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
