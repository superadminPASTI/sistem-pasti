// Pembantu am: masa, IC, telefon, wang, input.

/** Masa UTC ISO tanpa milisaat: YYYY-MM-DDTHH:MM:SSZ. */
export function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}
export function addMinutes(min, from = new Date()) {
  return nowIso(new Date(from.getTime() + min * 60000));
}

export function normalizeIc(v) {
  return String(v ?? '').replace(/[\s-]/g, '');
}
export function isValidIc(ic) {
  return /^[0-9]{12}$/.test(ic);
}
/** IC bertopeng: ******-**-1234. */
export function maskIc(ic) {
  if (!ic) return null;
  return '******-**-' + String(ic).slice(-4);
}
/** Telefon bertopeng: 012-***4567. */
export function maskPhone(p) {
  if (!p) return null;
  const s = String(p);
  return s.slice(0, 3) + '-***' + s.slice(-4);
}
/** Alamat bertopeng: perkataan pertama + poskod/negeri (bahagian akhir). */
export function maskAddress(a) {
  if (!a) return null;
  const s = String(a).trim();
  if (s.length <= 12) return s.slice(0, 3) + '***';
  const parts = s.split(/,\s*/);
  const tail = parts.length > 1 ? parts.slice(-2).join(', ') : s.slice(-12);
  return '*****, ' + tail;
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For')?.split(',')[0].trim() || '0.0.0.0';
}

export function str(v, { max = 200, min = 0, name = 'Medan' } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') v = String(v);
  v = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (v.length < min) return { error: `${name} wajib diisi.` };
  if (v.length > max) return { error: `${name} terlalu panjang (maks ${max}).` };
  return { value: v };
}

// ---- Tarikh waktu Malaysia (UTC+8) ----
export function myToday(d = new Date()) {
  return new Date(d.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}
export function myYear(d = new Date()) {
  return Number(myToday(d).slice(0, 4));
}
export function myMonth(d = new Date()) {
  return Number(myToday(d).slice(5, 7));
}
export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

/** Buang awalan formula (=, +, -, @) dan aksara kawalan daripada teks import (TRD s.6). */
export function noFormula(v) {
  return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().replace(/^[=+\-@\s]+/, '').trim();
}

export function rm(sen) {
  return 'RM' + (Number(sen || 0) / 100).toFixed(2);
}

/** Terima "230", "230.50", "RM 230", 230 -> sen. Pulangkan null jika tidak sah. */
export function toSen(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null;
  const s = String(v).replace(/rm/i, '').replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Telefon Malaysia dinormalkan kepada 01xxxxxxxx. Terima +60, 60, sengkang, ruang. */
export function normPhone(v) {
  let p = String(v ?? '').replace(/[\s\-()+.]/g, '');
  if (!p) return { value: null };
  if (p.startsWith('60')) p = '0' + p.slice(2);
  if (/^1\d{8,9}$/.test(p)) p = '0' + p;
  if (!/^01\d{8,9}$/.test(p)) return { error: 'No. telefon mesti format 01xxxxxxxx.' };
  return { value: p };
}
export function normEmail(v) {
  const e = String(v ?? '').trim().toLowerCase();
  if (!e) return { value: null };
  if (e.length > 250 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { error: 'Emel tidak sah.' };
  return { value: e };
}

export function placeholders(n) {
  return Array(n).fill('?').join(',');
}
export function pageNum(v, max = 1000) {
  const n = Number.parseInt(String(v ?? '1'), 10);
  return Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : 1;
}
export function intOr(v, def) {
  const n = Number.parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : def;
}
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const BULAN = ['', 'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

/** Bahagi senarai kepada ketulan (had parameter D1 = 100 setiap kenyataan). */
export function chunk(arr, n) {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

export async function getSettings(env, keys) {
  const r = await env.DB.prepare(`SELECT kunci, nilai FROM settings WHERE kunci IN (${placeholders(keys.length)})`).bind(...keys).all();
  return Object.fromEntries(r.results.map((x) => [x.kunci, x.nilai]));
}

/** Kenyataan guard: gagal (CHECK x = 0) jika syarat benar -> seluruh batch D1 dibatalkan. */
export function guardStmt(env, conditionSql, binds = []) {
  return env.DB.prepare(`INSERT INTO _guard (x) SELECT 1 WHERE ${conditionSql}`).bind(...binds);
}
export function isGuardError(e) {
  return /CHECK constraint failed/i.test(String(e && (e.message || e)));
}
