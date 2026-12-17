// F-02 urus admin & kebenaran, F-03 cawangan, F-17 audit log. Semua SuperAdmin sahaja kecuali senarai cawangan.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { hashPassword, randomCode } from '../lib/crypto.js';
import { str, nowIso, normEmail, toSen, pageNum, UUID_RE } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin } from '../lib/session.js';
import { normLoginId, validLoginId } from './auth.js';

const PER = 50;

// ---------- Admin (S-11) ----------
export async function listUsers(request, env) {
  await requireAdmin(request, env, { superOnly: true });
  const r = await env.DB.prepare(
    `SELECT u.id, u.login_id, u.email, u.nama, u.role, u.branch_id, b.nama AS branch_nama, u.aktif, u.must_change_password, u.last_login_at, u.created_at
       FROM users u LEFT JOIN branches b ON b.id = u.branch_id ORDER BY u.role DESC, b.nama, u.nama`
  ).all();
  return json({ ok: true, items: r.results });
}

async function readUser(env, b, { creating }) {
  const ralat = {};
  const nama = str(b.nama, { min: 3, max: 120, name: 'Nama' }); if (nama.error) ralat.nama = nama.error;
  const em = normEmail(b.email); if (em.error) ralat.email = em.error;
  const role = b.role === 'superadmin' ? 'superadmin' : 'admin';
  let branch = null;
  if (role === 'admin') {
    branch = await env.DB.prepare('SELECT id FROM branches WHERE id = ?').bind(String(b.branch_id || '')).first();
    if (!branch) ralat.branch_id = 'Pilih cawangan.';
  }
  let loginId = null;
  if (creating) {
    loginId = normLoginId(b.login_id);
    if (!validLoginId(loginId)) ralat.login_id = 'ID 3-40 aksara (huruf kecil, nombor, titik, sengkang).';
  }
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak maklumat.', { ralat });
  return { nama: nama.value, email: em.value, role, branch_id: branch ? branch.id : null, login_id: loginId };
}

/** POST /api/users: cipta admin; kata laluan sementara dipaparkan sekali. */
export async function createUser(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const u = await readUser(env, await readJson(request), { creating: true });
  const temp = randomCode(12);
  const { hash, salt } = await hashPassword(temp);
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO users (id, login_id, email, nama, role, branch_id, password_hash, password_salt, aktif, must_change_password, created_at)
        VALUES (?,?,?,?,?,?,?,?,1,1,?)`).bind(id, u.login_id, u.email, u.nama, u.role, u.branch_id, hash, salt, nowIso()),
      auditStmt(env, { user_id: s.user_id, tindakan: 'CIPTA_ADMIN', entiti: 'users', entiti_id: id, ringkasan: `${u.login_id} (${u.role})`, ip: s.ip }),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'PENDUA', 'ID log masuk atau emel sudah digunakan.');
    throw e;
  }
  return json({ ok: true, id, kata_laluan_sementara: temp }, 201);
}

export async function updateUser(request, env, id) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const cur = await env.DB.prepare('SELECT id, role FROM users WHERE id = ?').bind(id).first();
  if (!cur) throw notFound('Admin tidak dijumpai.');
  const u = await readUser(env, await readJson(request), { creating: false });
  if (cur.role === 'superadmin' && u.role !== 'superadmin') await assertNotLastSuper(env, id);
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET nama = ?, email = ?, role = ?, branch_id = ? WHERE id = ?').bind(u.nama, u.email, u.role, u.branch_id, id),
      // Tukar cawangan/role: tamatkan sesi supaya skop baharu berkuat kuasa serta-merta.
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(id, s.token_hash),
      auditStmt(env, { user_id: s.user_id, tindakan: 'KEMASKINI_ADMIN', entiti: 'users', entiti_id: id, ringkasan: `${u.role} ${u.branch_id || ''}`, ip: s.ip }),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'PENDUA', 'Emel sudah digunakan.');
    throw e;
  }
  return json({ ok: true });
}

async function assertNotLastSuper(env, id) {
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'superadmin' AND aktif = 1 AND id != ?").bind(id).first()).n;
  if (n < 1) throw bad('Mesti ada sekurang-kurangnya satu SuperAdmin aktif.');
}

/** POST /api/users/:id/aktif { aktif }: nyahaktif hilang akses serta-merta (sesi dipadam). */
export async function setActive(request, env, id) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const b = await readJson(request);
  const u = await env.DB.prepare('SELECT id, role, login_id FROM users WHERE id = ?').bind(id).first();
  if (!u) throw notFound('Admin tidak dijumpai.');
  if (id === s.user_id) throw bad('Anda tidak boleh menyahaktifkan akaun sendiri.');
  const aktif = b.aktif ? 1 : 0;
  if (!aktif && u.role === 'superadmin') await assertNotLastSuper(env, id);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET aktif = ? WHERE id = ?').bind(aktif, id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id),
    auditStmt(env, { user_id: s.user_id, tindakan: aktif ? 'AKTIFKAN_ADMIN' : 'NYAHAKTIF_ADMIN', entiti: 'users', entiti_id: id, ringkasan: u.login_id, ip: s.ip }),
  ]);
  return json({ ok: true });
}

/** POST /api/users/:id/reset: kata laluan sementara baharu, sesi lama ditamatkan. */
export async function resetPassword(request, env, id) {
  const s = await requireAdmin(request, env, { superOnly: true });
  await readJson(request);
  const u = await env.DB.prepare('SELECT id, login_id FROM users WHERE id = ?').bind(id).first();
  if (!u) throw notFound('Admin tidak dijumpai.');
  const temp = randomCode(12);
  const { hash, salt } = await hashPassword(temp);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 1 WHERE id = ?').bind(hash, salt, id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(id, s.token_hash),
    auditStmt(env, { user_id: s.user_id, tindakan: 'RESET_KATA_LALUAN', entiti: 'users', entiti_id: id, ringkasan: u.login_id, ip: s.ip }),
  ]);
  return json({ ok: true, kata_laluan_sementara: temp });
}

// ---------- Kebenaran ----------
export async function listPermissions(request, env) {
  await requireAdmin(request, env);
  const r = await env.DB.prepare('SELECT tindakan, label, admin_dibenarkan FROM permissions ORDER BY susunan, id').all();
  return json({ ok: true, items: r.results });
}

export async function putPermissions(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const b = await readJson(request);
  const cur = await env.DB.prepare('SELECT tindakan, admin_dibenarkan FROM permissions').all();
  const stmts = [];
  const ubah = [];
  for (const p of cur.results) {
    if (!(p.tindakan in b)) continue;
    const v = b[p.tindakan] ? 1 : 0;
    if (v !== p.admin_dibenarkan) {
      stmts.push(env.DB.prepare('UPDATE permissions SET admin_dibenarkan = ? WHERE tindakan = ?').bind(v, p.tindakan));
      ubah.push(`${p.tindakan}=${v}`);
    }
  }
  if (stmts.length) {
    stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_KEBENARAN', entiti: 'permissions', ringkasan: ubah.join(', '), ip: s.ip }));
    await env.DB.batch(stmts);
  }
  return json({ ok: true, diubah: ubah.length });
}

// ---------- Cawangan (S-12) ----------
export async function listBranches(request, env) {
  const s = await requireAdmin(request, env);
  const r = await env.DB.prepare(
    `SELECT b.*, (SELECT COUNT(*) FROM students st WHERE st.branch_id = b.id AND st.status = 'aktif') AS bil_pelajar
       FROM branches b ${s.role === 'superadmin' ? '' : 'WHERE b.id = ?'} ORDER BY b.nama`
  ).bind(...(s.role === 'superadmin' ? [] : [s.branch_id])).all();
  return json({ ok: true, items: r.results });
}

function readBranch(b) {
  const ralat = {};
  const nama = str(b.nama, { min: 3, max: 100, name: 'Nama' }); if (nama.error) ralat.nama = nama.error;
  const kod = String(b.kod_resit || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (kod.length < 2 || kod.length > 20) ralat.kod_resit = 'Kod resit 2-20 huruf/nombor (cth PASTIMUMIN).';
  const bul = toSen(b.yuran_bulanan ?? 0); if (bul === null) ralat.yuran_bulanan = 'Jumlah tidak sah.';
  const thn = toSen(b.yuran_tahunan ?? 0); if (thn === null) ralat.yuran_tahunan = 'Jumlah tidak sah.';
  const alamat = str(b.alamat, { max: 300, name: 'Alamat' }); if (alamat.error) ralat.alamat = alamat.error;
  const tel = str(b.telefon, { max: 30, name: 'Telefon' }); if (tel.error) ralat.telefon = tel.error;
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak maklumat.', { ralat });
  return { nama: nama.value, kod_resit: kod, yuran_bulanan_sen: bul, yuran_tahunan_sen: thn, alamat: alamat.value || null, telefon: tel.value || null, aktif: b.aktif === false ? 0 : 1 };
}

export async function createBranch(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const v = readBranch(await readJson(request));
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO branches (id, nama, kod_resit, alamat, telefon, yuran_bulanan_sen, yuran_tahunan_sen, aktif) VALUES (?,?,?,?,?,?,?,?)')
        .bind(id, v.nama, v.kod_resit, v.alamat, v.telefon, v.yuran_bulanan_sen, v.yuran_tahunan_sen, v.aktif),
      auditStmt(env, { user_id: s.user_id, tindakan: 'CIPTA_CAWANGAN', entiti: 'branches', entiti_id: id, ringkasan: `${v.nama} (${v.kod_resit})`, ip: s.ip }),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'PENDUA', 'Nama atau kod resit cawangan sudah wujud.');
    throw e;
  }
  return json({ ok: true, id }, 201);
}

export async function updateBranch(request, env, id) {
  const s = await requireAdmin(request, env, { superOnly: true });
  if (!UUID_RE.test(id)) throw notFound('Cawangan tidak dijumpai.');
  const v = readBranch(await readJson(request));
  const cur = await env.DB.prepare('SELECT kod_resit FROM branches WHERE id = ?').bind(id).first();
  if (!cur) throw notFound('Cawangan tidak dijumpai.');
  if (cur.kod_resit !== v.kod_resit) {
    const ada = await env.DB.prepare('SELECT 1 FROM receipts r JOIN payments p ON p.id = r.payment_id WHERE p.branch_id = ? LIMIT 1').bind(id).first();
    if (ada) throw bad('Kod resit tidak boleh ditukar selepas resit pertama dikeluarkan.');
  }
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE branches SET nama = ?, kod_resit = ?, alamat = ?, telefon = ?, yuran_bulanan_sen = ?, yuran_tahunan_sen = ?, aktif = ? WHERE id = ?')
        .bind(v.nama, v.kod_resit, v.alamat, v.telefon, v.yuran_bulanan_sen, v.yuran_tahunan_sen, v.aktif, id),
      auditStmt(env, { user_id: s.user_id, tindakan: 'KEMASKINI_CAWANGAN', entiti: 'branches', entiti_id: id, ringkasan: v.nama, ip: s.ip }),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'PENDUA', 'Nama atau kod resit cawangan sudah wujud.');
    throw e;
  }
  return json({ ok: true });
}

// ---------- Audit log (S-14) ----------
export async function auditLog(request, env) {
  await requireAdmin(request, env, { superOnly: true });
  const p = new URL(request.url).searchParams;
  const page = pageNum(p.get('page'));
  const where = []; const binds = [];
  if (p.get('tindakan')) { where.push('a.tindakan = ?'); binds.push(String(p.get('tindakan')).toUpperCase().slice(0, 40)); }
  if (p.get('dari')) { where.push('a.masa >= ?'); binds.push(String(p.get('dari')).slice(0, 10)); }
  if (p.get('hingga')) { where.push('a.masa < ?'); binds.push(String(p.get('hingga')).slice(0, 10) + 'T99'); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [t, r] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_log a ${w}`).bind(...binds),
    env.DB.prepare(`SELECT a.id, a.masa, a.tindakan, a.entiti, a.entiti_id, a.ringkasan, a.ip, u.nama AS oleh
      FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${w} ORDER BY a.id DESC LIMIT ${PER} OFFSET ${(page - 1) * PER}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: PER, total: t.results[0].n, items: r.results });
}
