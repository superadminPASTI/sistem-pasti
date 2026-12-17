// Bayarcash API v3 (F-07). Algoritma checksum diambil daripada SDK PHP rasmi
// webimpian/bayarcash-php-sdk (Actions/ChecksumGenerator.php, Actions/CallbackVerifications.php):
//   payload = medan tertentu, disusun ikut nama kunci (ksort), digabung dengan '|',
//   kemudian HMAC-SHA256 (hex) dengan API secret key.
import { hmacSha256Hex, safeEqual } from './crypto.js';

export const BASE_URL = {
  sandbox: 'https://api.console.bayarcash-sandbox.com/v3/',
  production: 'https://api.console.bayar.cash/v3/',
};

// Status transaksi Bayarcash (Fpx::STATUS_*).
export const BC_STATUS = { NEW: 0, PENDING: 1, FAILED: 2, SUCCESS: 3, CANCELLED: 4, ABANDONED: 5 };

function ksortJoin(obj) {
  return Object.keys(obj).sort().map((k) => (obj[k] === null || obj[k] === undefined ? '' : String(obj[k]))).join('|');
}

/** Checksum payment intent: payment_channel, order_number, amount, payer_name, payer_email. */
export async function paymentIntentChecksum(secretKey, data) {
  let ch = data.payment_channel ?? [];
  ch = Array.isArray(ch) ? ch.join(',') : String(ch);
  return hmacSha256Hex(secretKey, ksortJoin({
    payment_channel: ch,
    order_number: data.order_number,
    amount: data.amount,
    payer_name: data.payer_name,
    payer_email: data.payer_email,
  }));
}

const CALLBACK_FIELDS = [
  'record_type', 'transaction_id', 'exchange_reference_number', 'exchange_transaction_id', 'order_number',
  'currency', 'amount', 'payer_name', 'payer_email', 'payer_bank_name', 'status', 'status_description', 'datetime',
];
const RETURN_FIELDS = [
  'transaction_id', 'exchange_reference_number', 'exchange_transaction_id', 'order_number', 'currency',
  'amount', 'payer_bank_name', 'status', 'status_description',
];

async function verifyFields(fields, data, secretKey) {
  if (!secretKey || !data || !data.checksum) return false;
  const payload = {};
  for (const f of fields) payload[f] = data[f] ?? null;
  const expected = await hmacSha256Hex(secretKey, ksortJoin(payload));
  return safeEqual(expected, String(data.checksum));
}

/** Callback transaksi (server ke server, POST form-encoded). */
export const verifyTransactionCallback = (data, secretKey) => verifyFields(CALLBACK_FIELDS, data, secretKey);
/** Pulangan pelayar ke return_url (GET query pada v3). */
export const verifyReturnUrl = (data, secretKey) => verifyFields(RETURN_FIELDS, data, secretKey);

/** Format sen kepada rentetan dua perpuluhan, cth 12000 -> "120.00". */
export function senToAmount(sen) {
  return (Math.round(sen) / 100).toFixed(2);
}

// Mod 'mock' hanya untuk ujian tempatan: URL mesti localhost supaya tidak boleh tersilap digunakan di production.
function mockBase(env) {
  const u = String(env.BAYARCASH_MOCK_URL || '');
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u) ? u : null;
}
export function bayarcashReady(env) {
  if (env.BAYARCASH_ENV === 'mock') return !!mockBase(env) && !!env.BAYARCASH_API_SECRET_KEY;
  return !!(env.BAYARCASH_PORTAL_KEY && env.BAYARCASH_API_TOKEN && env.BAYARCASH_API_SECRET_KEY);
}
function cfg(env) {
  if (env.BAYARCASH_ENV === 'mock' && mockBase(env)) {
    return { base: mockBase(env), token: env.BAYARCASH_API_TOKEN || 'mock', secret: env.BAYARCASH_API_SECRET_KEY, portal: env.BAYARCASH_PORTAL_KEY || 'mock', mode: 'mock' };
  }
  const mode = env.BAYARCASH_ENV === 'production' ? 'production' : 'sandbox';
  return { base: BASE_URL[mode], token: env.BAYARCASH_API_TOKEN, secret: env.BAYARCASH_API_SECRET_KEY, portal: env.BAYARCASH_PORTAL_KEY, mode };
}

/** Status transaksi sebagai nombor. API boleh pulangkan nombor atau teks; label teks dipetakan secara konservatif. */
export function txStatus(tx) {
  const v = tx && tx.status;
  if (typeof v === 'number') return v;
  if (/^\d+$/.test(String(v ?? ''))) return Number(v);
  const map = { new: 0, pending: 1, failed: 2, unsuccessful: 2, success: 3, successful: 3, cancelled: 4, canceled: 4, abandoned: 5 };
  return map[String(v ?? '').toLowerCase()] ?? -1;
}

async function bcFetch(env, path, init = {}) {
  const c = cfg(env);
  if (!c.token) throw new Error('BAYARCASH_API_TOKEN belum ditetapkan');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  const res = await fetch(c.base + path, {
    signal: ctl.signal,
    ...init,
    headers: { Accept: 'application/json', Authorization: `Bearer ${c.token}`, ...(init.headers || {}) },
  });
  clearTimeout(timer);
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text.slice(0, 500) }; }
  return { status: res.status, body };
}

/** Cipta payment intent. Pulangkan { status, body } (body.url = halaman bayaran). */
export async function createPaymentIntent(env, { order_number, amount, payer_name, payer_email, payer_telephone_number, return_url, callback_url, payment_channel }, idempotencyKey) {
  const c = cfg(env);
  const data = { portal_key: c.portal, order_number, amount, payer_name, payer_email, return_url, callback_url };
  if (payer_telephone_number) data.payer_telephone_number = payer_telephone_number;
  if (payment_channel !== undefined) data.payment_channel = payment_channel;
  data.checksum = await paymentIntentChecksum(c.secret, data);
  return bcFetch(env, 'payment-intents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey || crypto.randomUUID() },
    body: JSON.stringify(data),
  });
}

/** Tanya transaksi ikut order number (sumber kebenaran sebelum tanda bayaran berjaya). */
export async function getTransactionsByOrderNumber(env, orderNumber) {
  return bcFetch(env, 'transactions?order_number=' + encodeURIComponent(orderNumber));
}
