// Kriptografi: token rawak, SHA-256, HMAC, PBKDF2 (WebCrypto).

const enc = new TextEncoder();

export function randomBytes(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}

export function toHex(buf) {
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function toB64(buf) {
  let s = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function toB64Url(buf) {
  return toB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64Url(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return fromB64(s);
}

export async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', typeof text === 'string' ? enc.encode(text) : text));
}

export async function hmacSha256Hex(key, message) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toHex(await crypto.subtle.sign('HMAC', k, enc.encode(message)));
}

/** Perbandingan masa-tetap untuk rentetan. */
export function safeEqual(a, b) {
  a = String(a ?? '');
  b = String(b ?? '');
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

/** Token rawak 32 bait (sesi). */
export function randomToken() {
  return toB64Url(randomBytes(32));
}

// Kod aktivasi: 8 aksara, tanpa huruf/nombor yang mengelirukan (0/O, 1/I/L).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomCode(len = 8) {
  const out = [];
  // Tolak sampel berat sebelah (rejection sampling).
  const limit = 256 - (256 % CODE_ALPHABET.length);
  while (out.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < limit && out.length < len) out.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
    }
  }
  return out.join('');
}

export function normalizeCode(c) {
  return String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ---- Kata laluan: PBKDF2-SHA256, salt unik per pengguna (TRD s.5) ----
// Iterasi disimpan bersama hash (format: pbkdf2-sha256$<iterasi>$<hash b64>)
// supaya nilai boleh dilaras kemudian tanpa memecahkan hash lama.
// Workers mengehadkan PBKDF2 kepada maks 100000 iterasi.
export const PBKDF2_ITERATIONS = 100000;

async function pbkdf2(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations }, key, 256);
}

export async function hashPassword(password, iterations = PBKDF2_ITERATIONS) {
  const salt = randomBytes(16);
  const bits = await pbkdf2(password, salt, iterations);
  return { hash: `pbkdf2-sha256$${iterations}$${toB64(bits)}`, salt: toB64(salt) };
}

export async function verifyPassword(password, storedHash, saltB64) {
  const parts = String(storedHash || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2-sha256' || !saltB64) return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 100000) return false;
  const bits = await pbkdf2(password, fromB64(saltB64), iterations);
  return safeEqual(toB64(bits), parts[2]);
}

/** Jalankan PBKDF2 palsu supaya masa respons sama bila pengguna tidak wujud. */
export async function dummyPasswordWork() {
  await pbkdf2('dummy-password', new Uint8Array(16), PBKDF2_ITERATIONS);
}
