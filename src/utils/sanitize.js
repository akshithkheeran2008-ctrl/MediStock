/**
 * @file sanitize.js
 * Security utility for input sanitization, XSS neutralization,
 * HTML escaping, and input validation.
 * Cryptographic hashing and ledger integrity live in ./crypto.js and are
 * imported from there directly — never re-exported through this module.
 */

/** @type {Record<string, string>} */
const HTML_ENTITY_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#x60;'
};

/**
 * Escapes dangerous HTML characters to prevent XSS injection attacks.
 * @param {string} str - Raw user input
 * @returns {string} Sanitized string
 */
export function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/[&<>"'`/]/g, (char) => HTML_ENTITY_MAP[char] || char);
}

/**
 * Removes blocks delimited by openTag and closeTag in linear time using indexOf.
 * If closeTag or the closing delimiter is not found, truncates to the end.
 * @param {string} str - Input string
 * @param {string} openTag - e.g. '<script'
 * @param {string} closeTag - e.g. '</script'
 * @returns {string} Cleaned string
 */
function removeBlock(str, openTag, closeTag) {
  const lower = str.toLowerCase();
  const chunks = [];
  let startIdx = 0;

  while (startIdx < str.length) {
    const openIdx = lower.indexOf(openTag, startIdx);
    if (openIdx === -1) {
      chunks.push(str.slice(startIdx));
      break;
    }
    chunks.push(str.slice(startIdx, openIdx));
    const closeIdx = lower.indexOf(closeTag, openIdx + openTag.length);
    if (closeIdx === -1) {
      break;
    }
    const endOfClose = lower.indexOf('>', closeIdx + closeTag.length);
    if (endOfClose === -1) {
      break;
    }
    startIdx = endOfClose + 1;
  }
  return chunks.join('');
}

/**
 * Strips all HTML tags and script/style elements completely via linear string scan.
 * @param {string} str - Input with potential HTML
 * @returns {string} Plain text with tags removed
 */
export function stripHtmlTags(str) {
  if (typeof str !== 'string') return '';
  const input = str.length > 50000 ? str.slice(0, 50000) : str;
  let text = removeBlock(input, '<script', '</script');
  text = removeBlock(text, '<style', '</style');

  const chars = [];
  let inTag = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '<') {
      inTag = true;
    } else if (ch === '>') {
      inTag = false;
    } else if (!inTag) {
      chars.push(ch);
    }
  }
  return chars.join('').trim();
}

/**
 * Sanitizes user input for forms and terminal commands:
 * 1. Strips HTML tags
 * 2. Neutralizes javascript: or data: URI schemes
 * 3. Removes event handlers like onclick, onerror
 * 4. Truncates to max allowable length
 * @param {string} input - Raw user input
 * @param {number} maxLength - Maximum allowable length (default: 500)
 * @returns {string} Clean, safe text
 */
export function sanitizeInput(input, maxLength = 500) {
  if (!input || typeof input !== 'string') return '';

  let clean = stripHtmlTags(input)
    .replace(/(?:javascript|vbscript|data):/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();

  if (clean.length > maxLength) {
    clean = clean.slice(0, maxLength);
  }

  return clean;
}
