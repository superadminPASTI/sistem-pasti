// F-20 /setup, F-01 log masuk admin, tukar kata laluan, /api/me, /api/config.
import { json, readJson, bad, forbidden, HttpError } from '../lib/http.js';
import { safeEqual, hashPassword, verifyPassword, dummyPasswordWork } from '../lib/crypto.js';
import { str, clientIp, nowIso, normEmail, getSettings } from '../lib/util.js';
import { auditStmt, audit } from '../lib/audit.js';
import { assertNotBlocked, recordFailure, clearFailures, cleanupExpired } from '../lib/ratelimit.js';
import { newAdminSession, getAdminSession, requireAdmin, meView, permsFor, clearAdminCookie } from '../lib/session.js';

const GENERIC_LOGIN = 'ID/emel atau kata laluan tidak sah.';

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Kata laluan mesti sekurang-kurangnya 10 aksara.';
  if (pw.length > 128) return 'Kata laluan terlalu panjang (maks 128).';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Kata laluan mesti ada huruf dan nombor.';
  return null;
}
export function normLoginId(v) {
  return String(v ?? '').trim().toLowerCase();
}
export function validLoginId(id) {
  return /^[a-z0-9._-]{3,40}$/.test(id);
}

export async function usersExist(env) {
  return !!(await env.DB.prepare('SELECT 1 AS x FROM users LIMIT 1').first());
}

/** GET /api/setup/status: untuk halaman /setup. */
export async function setupStatus(request, env) {
  return json({ ok: true, boleh: !!env.SETUP_TOKEN && env.SETUP_TOKEN.length >= 16 && !(await usersExist(env)) });
}

/** POST /api/setup: cipta SuperAdmin pertama, sekali sahaja (F-20). */
export async function setupAdmin(request, env) {
  const ip = clientIp(request);
  const key = `setup|ip:${ip}`;
  await assertNotBlocked(env, [key]);
  const body = await readJson(request);
  if (!env.SETUP_TOKEN || env.SETUP_TOKEN.length < 16) throw new HttpError(404, 'TIDAK_DIJUMPAI', 'Tidak dijumpai.');
  if (await usersExist(env)) throw new HttpError(409, 'SETUP_DIKUNCI', 'Setup telah dikunci.');
  if (!safeEqual(String(body.setup_token || ''), env.SETUP_TOKEN)) {
    await recordFailure(env, key, 5, 15, 60);
    throw forbidden('Token setup tidak sah.');
  }
  const nama = str(body.nama, { min: 3, max: 120, name: 'Nama' });
  if (nama.error) throw bad(nama.error);
  const loginId = normLoginId(body.login_id);
  if (!validLoginId(loginId)) throw bad('ID log masuk 3-40 aksara (huruf kecil, nombor, titik, sengkang).');
  const em = normEmail(body.email);
  if (em.error) throw bad(em.error);
  const pwErr = validatePassword(body.kata_laluan);
  if (pwErr) throw bad(pwErr, 'KATA_LALUAN_LEMAH');
  const { hash, salt } = await hashPassword(body.kata_laluan);
  const id = crypto.randomUUID();
  const ins = await env.DB.prepare(
    `INSERT INTO users (id, login_id, email, nama, role, branch_id, password_hash, password_salt, aktif, must_change_password, created_at)
     SELECT ?, ?, ?, ?, 'superadmin', NULL, ?, ?, 1, 0, ? WHERE NOT EXISTS (SELECT 1 FROM users)`
  ).bind(id, loginId, em.value, nama.value, hash, salt, nowIso()).run();
  if (!ins.meta || ins.meta.changes !== 1) throw new HttpError(409, 'SETUP_DIKUNCI', 'Setup telah dikunci.');
  await audit(env, { user_id: id, tindakan: 'SETUP_SUPERADMIN', entiti: 'users', entiti_id: id, ringkasan: `SuperAdmin pertama: ${loginId}`, ip });
  return json({ ok: true, mesej: 'SuperAdmin dicipta. Log masuk di /admin. Selepas itu padam secret SETUP_TOKEN di Cloudflare.' }, 201);
}

export async function config(request, env) {
  const st = await getSettings(env, ['nama_sistem', 'nama_pusat', 'singkatan', 'warna_utama', 'logo_file_id', 'versi_notis_privasi', 'emel_hubungan', 'telefon_hubungan']);
  return json({ ok: true, nama_sistem: st.nama_sistem || 'Sistem PASTI', nama_pusat: st.nama_pusat || 'PASTI', singkatan: st.singkatan || 'PASTI',
    warna_utama: /^#[0-9a-fA-F]{6}$/.test(st.warna_utama || '') ? st.warna_utama : '#1B5E20', ada_logo: !!st.logo_file_id,
    versi_notis: st.versi_notis_privasi || '1', emel_hubungan: st.emel_hubungan || '', telefon_hubungan: st.telefon_hubungan || '',
    perlu_setup: !(await usersExist(env)) });
}

export async function login(request, env) {
  const ip = clientIp(request);
  const body = await readJson(request);
  const id = normLoginId(body.login_id);
  const pw = typeof body.kata_laluan === 'string' ? body.kata_laluan : '';
  const key = `login:${id.slice(0, 60)}|ip:${ip}`;
  const ipKey = `login|ip:${ip}`;
  try {
    await assertNotBlocked(env, [key, ipKey]);
  } catch (e) {
    await audit(env, { tindakan: 'LOGIN_DISEKAT', entiti: 'users', ringkasan: id.slice(0, 60), ip });
    throw e;
  }
  let user = null;
  if (id && id.length <= 250 && pw && pw.length <= 128) {
    user = await env.DB.prepare('SELECT * FROM users WHERE login_id = ? OR email = ?').bind(id, id).first();
  }
  let ok = false;
  if (user) ok = await verifyPassword(pw, user.password_hash, user.password_salt);
  else await dummyPasswordWork();
  if (!ok || !user.aktif) {
    await recordFailure(env, key, 8);
    await recordFailure(env, ipKey, 30);
    await audit(env, { user_id: user ? user.id : null, tindakan: 'LOGIN_GAGAL', entiti: 'users', entiti_id: user ? user.id : null,
      ringkasan: `${id.slice(0, 60)}${user && !user.aktif ? ' (akaun nyahaktif)' : ''}`, ip });
    throw new HttpError(401, 'LOGIN_GAGAL', GENERIC_LOGIN);
  }
  await clearFailures(env, key);
  const sess = await newAdminSession(env, user, request);
  await env.DB.batch([...sess.stmts, auditStmt(env, { user_id: user.id, tindakan: 'LOGIN_BERJAYA', entiti: 'users', entiti_id: user.id, ip })]);
  await cleanupExpired(env);
  const fake = new Request(request.url, { headers: { Cookie: sess.cookie.split(';')[0] } });
  const s = await getAdminSession(fake, env);
  return json({ ok: true, user: meView(s, await permsFor(env, s)) }, 200, { 'Set-Cookie': sess.cookie });
}

export async function logout(request, env) {
  const s = await getAdminSession(request, env);
  if (s) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(s.token_hash),
      auditStmt(env, { user_id: s.user_id, tindakan: 'LOGOUT', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
    ]);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': clearAdminCookie });
}

export async function me(request, env) {
  const s = await requireAdmin(request, env, { allowIncomplete: true });
  return json({ ok: true, user: meView(s, await permsFor(env, s)) });
}

/** POST /api/account/password { lama, baharu }: tamatkan sesi lain. */
export async function changePassword(request, env) {
  const s = await requireAdmin(request, env, { allowIncomplete: true });
  const b = await readJson(request);
  const u = await env.DB.prepare('SELECT password_hash, password_salt FROM users WHERE id = ?').bind(s.user_id).first();
  const key = `tukar:${s.user_id}`;
  await assertNotBlocked(env, [key]);
  if (!(await verifyPassword(String(b.lama || ''), u.password_hash, u.password_salt))) {
    await recordFailure(env, key, 5);
    throw bad('Kata laluan semasa tidak betul.', 'KATA_LALUAN_SALAH');
  }
  const err = validatePassword(b.baharu);
  if (err) throw bad(err, 'KATA_LALUAN_LEMAH');
  if (b.baharu === b.lama) throw bad('Kata laluan baharu mesti berbeza.');
  const { hash, salt } = await hashPassword(b.baharu);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0 WHERE id = ?').bind(hash, salt, s.user_id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(s.user_id, s.token_hash),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TUKAR_KATA_LALUAN', entiti: 'users', entiti_id: s.user_id, ip: s.ip }),
  ]);
  return json({ ok: true });
}
