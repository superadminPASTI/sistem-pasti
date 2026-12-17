// Sesi (TRD s.5): token 32 bait rawak dalam cookie HttpOnly, hanya hash SHA-256 disimpan dalam D1.
// Dua jenis: admin (SuperAdmin 4 jam, admin 12 jam) dan parent (30 minit, terikat kepada senarai anak).
import { randomToken, sha256Hex } from './crypto.js';
import { nowIso, addMinutes, clientIp } from './util.js';
import { unauthorized, forbidden, notFound } from './http.js';

export const ADMIN_COOKIE = '__Host-sesi';
export const PARENT_COOKIE = '__Host-waris';
export const PARENT_TTL_MIN = 30;

export function ttlHours(role) {
  return role === 'superadmin' ? 4 : 12;
}

function cookieStr(name, token, maxAge) {
  return `${name}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
export const clearAdminCookie = cookieStr(ADMIN_COOKIE, '', 0);
export const clearParentCookie = cookieStr(PARENT_COOKIE, '', 0);

function readCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export async function newAdminSession(env, user, request) {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const hours = ttlHours(user.role);
  const now = nowIso();
  const stmts = [
    env.DB.prepare("INSERT INTO sessions (token_hash, jenis, user_id, expires_at, ip, user_agent, created_at) VALUES (?, 'admin', ?, ?, ?, ?, ?)")
      .bind(tokenHash, user.id, addMinutes(hours * 60), clientIp(request), (request.headers.get('User-Agent') || '').slice(0, 200), now),
    env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(now, user.id),
  ];
  return { cookie: cookieStr(ADMIN_COOKIE, token, hours * 3600), stmts };
}

export async function newParentSession(env, studentIds, request) {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const stmt = env.DB.prepare("INSERT INTO sessions (token_hash, jenis, student_ids, expires_at, ip, user_agent, created_at) VALUES (?, 'parent', ?, ?, ?, ?, ?)")
    .bind(tokenHash, JSON.stringify(studentIds), addMinutes(PARENT_TTL_MIN), clientIp(request), (request.headers.get('User-Agent') || '').slice(0, 200), nowIso());
  return { cookie: cookieStr(PARENT_COOKIE, token, PARENT_TTL_MIN * 60), stmt, tokenHash };
}

/** Sesi admin dari D1 (setiap permintaan). null jika tiada/tamat/akaun nyahaktif. */
export async function getAdminSession(request, env) {
  const token = readCookie(request, ADMIN_COOKIE);
  if (!token || token.length > 100) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.expires_at, u.id, u.login_id, u.nama, u.email, u.role, u.branch_id, u.aktif, u.must_change_password, b.nama AS branch_nama
       FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN branches b ON b.id = u.branch_id
      WHERE s.token_hash = ? AND s.jenis = 'admin'`
  ).bind(tokenHash).first();
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  if (!row.aktif) return null;
  return {
    user_id: row.id, login_id: row.login_id, nama: row.nama, email: row.email, role: row.role,
    branch_id: row.branch_id, branch_nama: row.branch_nama,
    must_change_password: !!row.must_change_password, token_hash: tokenHash, ip: clientIp(request),
  };
}

/**
 * Sahkan sesi admin di server. perm: nama toggle kebenaran (admin cawangan perlu dibenarkan).
 * superOnly: hanya SuperAdmin. allowIncomplete: benarkan walaupun belum tukar kata laluan sementara.
 */
export async function requireAdmin(request, env, { perm = null, superOnly = false, allowIncomplete = false } = {}) {
  const s = await getAdminSession(request, env);
  if (!s) throw unauthorized();
  if (!allowIncomplete && s.must_change_password) throw forbidden('Sila tukar kata laluan sementara dahulu.', 'TUKAR_KATA_LALUAN');
  if (superOnly && s.role !== 'superadmin') throw forbidden();
  if (perm && !(await can(env, s, perm))) throw forbidden('Fungsi ini dimatikan untuk admin cawangan. Hubungi SuperAdmin.', 'TIADA_KEBENARAN');
  return s;
}

export async function can(env, s, perm) {
  if (s.role === 'superadmin') return true;
  const r = await env.DB.prepare('SELECT admin_dibenarkan FROM permissions WHERE tindakan = ?').bind(perm).first();
  return !!(r && r.admin_dibenarkan);
}

export async function permsFor(env, s) {
  const r = await env.DB.prepare('SELECT tindakan, admin_dibenarkan FROM permissions').all();
  return Object.fromEntries(r.results.map((x) => [x.tindakan, s.role === 'superadmin' ? true : !!x.admin_dibenarkan]));
}

/**
 * Skop cawangan: admin cawangan sentiasa cawangan sendiri (nilai dari request diabaikan/ditolak);
 * SuperAdmin boleh pilih satu cawangan atau semua (null).
 */
export function branchScope(s, requested) {
  if (s.role === 'superadmin') return requested || null;
  if (requested && requested !== s.branch_id) throw forbidden('Anda hanya boleh mengakses data cawangan sendiri.');
  return s.branch_id;
}

/** Pastikan rekod (dengan branch_id) boleh diakses; 404 supaya kewujudan tidak didedahkan. */
export function assertBranch(s, rowBranchId, what = 'Rekod') {
  if (s.role !== 'superadmin' && rowBranchId !== s.branch_id) throw notFound(`${what} tidak dijumpai.`);
}

export function meView(s, perms) {
  return { id: s.user_id, login_id: s.login_id, nama: s.nama, email: s.email, role: s.role, branch_id: s.branch_id,
    branch_nama: s.branch_nama, must_change_password: s.must_change_password, kebenaran: perms };
}

// ---------- Parent ----------
export async function getParentSession(request, env) {
  const token = readCookie(request, PARENT_COOKIE);
  if (!token || token.length > 100) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare("SELECT student_ids, expires_at FROM sessions WHERE token_hash = ? AND jenis = 'parent'").bind(tokenHash).first();
  if (!row) return null;
  if (row.expires_at <= nowIso()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    return null;
  }
  let ids = [];
  try { ids = JSON.parse(row.student_ids || '[]'); } catch { ids = []; }
  return { student_ids: ids, token_hash: tokenHash, ip: clientIp(request), expires_at: row.expires_at };
}

export async function requireParent(request, env) {
  const p = await getParentSession(request, env);
  if (!p) throw unauthorized('Sesi semakan tamat. Sila cari semula.');
  return p;
}

/** Anak mesti dalam senarai sesi; jika tidak, 404 (tidak dedahkan kewujudan). */
export function assertChild(p, studentId) {
  if (!p.student_ids.includes(studentId)) throw notFound('Rekod tidak dijumpai.');
}
