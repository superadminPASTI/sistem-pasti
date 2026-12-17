// F-04 pelajar (S-03, S-04), F-05 import (S-05), F-06 guru (S-06), F-21 WhatsApp, fail admin.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { str, nowIso, normalizeIc, isValidIc, maskIc, normPhone, toSen, noFormula, pageNum, intOr, myYear, placeholders, chunk, UUID_RE, getSettings, rm } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin, branchScope, assertBranch } from '../lib/session.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';
import { driveDownload, driveDelete } from '../lib/drive.js';
import { fromB64 } from '../lib/crypto.js';
import { sniffMime, EXT } from '../lib/filecheck.js';
import { arrearsFor, studentCharges, SQL_DIBAYAR } from '../lib/billing.js';

const PER = 50;

function parseJantina(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (['L', 'LELAKI', 'M', 'MALE'].includes(s)) return 'L';
  if (['P', 'PEREMPUAN', 'F', 'FEMALE'].includes(s)) return 'P';
  return null;
}

/** Waris: [{nama, telefon}] maks 3. Telefon dinormalkan. */
function readGuardians(list) {
  if (!Array.isArray(list)) return { value: [] };
  const out = [];
  const seen = new Set();
  for (const g of list.slice(0, 5)) {
    const nama = str(g && g.nama, { max: 120, name: 'Nama waris' });
    if (nama.error) return { error: nama.error };
    const tel = normPhone(g && g.telefon);
    if (tel.error) return { error: `Waris ${out.length + 1}: ${tel.error}` };
    if (!nama.value && !tel.value) continue;
    if (tel.value && seen.has(tel.value)) continue;
    if (tel.value) seen.add(tel.value);
    out.push({ nama: nama.value || null, telefon: tel.value });
  }
  if (out.length > 3) return { error: 'Maksimum 3 waris setiap pelajar.' };
  return { value: out };
}

/** Kenyataan pautkan waris kepada pelajar (ganti senarai lama). */
function guardianStmts(env, studentId, guardians, { replace }) {
  const stmts = [];
  if (replace) stmts.push(env.DB.prepare('DELETE FROM student_guardians WHERE student_id = ?').bind(studentId));
  for (const g of guardians) {
    if (g.telefon) {
      stmts.push(env.DB.prepare(
        'INSERT INTO guardians (id, nama, telefon) VALUES (?, ?, ?) ON CONFLICT(telefon) DO UPDATE SET nama = COALESCE(excluded.nama, guardians.nama)'
      ).bind(crypto.randomUUID(), g.nama, g.telefon));
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO student_guardians (student_id, guardian_id) SELECT ?, id FROM guardians WHERE telefon = ?').bind(studentId, g.telefon));
    } else {
      const gid = crypto.randomUUID();
      stmts.push(env.DB.prepare('INSERT INTO guardians (id, nama, telefon) VALUES (?, ?, NULL)').bind(gid, g.nama));
      stmts.push(env.DB.prepare('INSERT INTO student_guardians (student_id, guardian_id) VALUES (?, ?)').bind(studentId, gid));
    }
  }
  return stmts;
}

async function getBranch(env, id) {
  return env.DB.prepare('SELECT * FROM branches WHERE id = ?').bind(String(id || '')).first();
}

/** Baca dan sahkan borang pelajar. */
async function readStudent(env, s, b0, cur = null) {
  // Kemaskini: medan yang tidak dihantar kekal dengan nilai semasa (elak IC/waris terpadam tanpa sengaja).
  const b = { ...b0 };
  if (cur) {
    for (const k of ['nama', 'ic_no', 'jantina', 'sesi', 'umur', 'kelas', 'alamat', 'teacher_id']) if (b[k] === undefined) b[k] = cur[k];
  }
  const ralat = {};
  const nama = str(b.nama, { min: 3, max: 150, name: 'Nama' }); if (nama.error) ralat.nama = nama.error;
  let ic = normalizeIc(b.ic_no);
  if (!ic) ic = null; else if (!isValidIc(ic)) ralat.ic_no = 'No. IC mesti 12 digit.';
  const jantina = b.jantina ? parseJantina(b.jantina) : null;
  if (b.jantina && !jantina) ralat.jantina = 'Pilih L atau P.';
  const sesi = intOr(b.sesi, myYear()); if (sesi < 2020 || sesi > 2100) ralat.sesi = 'Sesi tidak sah.';
  const umur = b.umur === '' || b.umur === null || b.umur === undefined ? null : intOr(b.umur, -1);
  if (umur !== null && (umur < 2 || umur > 12)) ralat.umur = 'Umur 2-12.';
  const kelas = str(b.kelas, { max: 40, name: 'Kelas' }); if (kelas.error) ralat.kelas = kelas.error;
  const alamat = str(b.alamat, { max: 300, name: 'Alamat' }); if (alamat.error) ralat.alamat = alamat.error;
  const branchId = s.role === 'superadmin' ? String(b.branch_id || (cur && cur.branch_id) || '') : s.branch_id;
  const branch = await getBranch(env, branchId);
  if (!branch) ralat.branch_id = 'Pilih cawangan.';
  let bul = b.yuran_bulanan === '' || b.yuran_bulanan === undefined || b.yuran_bulanan === null ? null : toSen(b.yuran_bulanan);
  let thn = b.yuran_tahunan === '' || b.yuran_tahunan === undefined || b.yuran_tahunan === null ? null : toSen(b.yuran_tahunan);
  if (b.yuran_bulanan && bul === null) ralat.yuran_bulanan = 'Jumlah tidak sah.';
  if (b.yuran_tahunan && thn === null) ralat.yuran_tahunan = 'Jumlah tidak sah.';
  if (bul === null) bul = cur ? cur.yuran_bulanan_sen : branch ? branch.yuran_bulanan_sen : 0;
  if (thn === null) thn = cur ? cur.yuran_tahunan_sen : branch ? branch.yuran_tahunan_sen : 0;
  let teacherId = b.teacher_id ? String(b.teacher_id) : null;
  if (teacherId) {
    const t = await env.DB.prepare('SELECT branch_id FROM teachers WHERE id = ?').bind(teacherId).first();
    if (!t || (branch && t.branch_id !== branch.id)) ralat.teacher_id = 'Guru tidak sah untuk cawangan ini.';
  }
  const g = b.waris === undefined && cur ? { value: undefined } : readGuardians(b.waris);
  if (g.error) ralat.waris = g.error;
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak maklumat pelajar.', { ralat });
  return { nama: nama.value.toUpperCase(), ic_no: ic, jantina, sesi, umur, kelas: kelas.value || null, alamat: alamat.value || null,
    branch_id: branch.id, yuran_bulanan_sen: bul, yuran_tahunan_sen: thn, teacher_id: teacherId, waris: g.value };
}

function uniqueErr(e) {
  if (/UNIQUE.*ic_no/i.test(String(e.message))) return new HttpError(409, 'IC_PENDUA', 'No. IC ini sudah didaftarkan.');
  if (/MAKS_3_WARIS/.test(String(e.message))) return bad('Maksimum 3 waris setiap pelajar.');
  return e;
}

// ---------- S-03 Senarai ----------
export async function listStudents(request, env) {
  const s = await requireAdmin(request, env);
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const where = []; const binds = [];
  if (branch) { where.push('s.branch_id = ?'); binds.push(branch); }
  const status = p.get('status') || 'aktif';
  if (['aktif', 'berhenti'].includes(status)) { where.push('s.status = ?'); binds.push(status); }
  if (p.get('sesi')) { where.push('s.sesi = ?'); binds.push(intOr(p.get('sesi'), 0)); }
  if (p.get('umur')) { where.push('s.umur = ?'); binds.push(intOr(p.get('umur'), 0)); }
  if (p.get('kelas')) { where.push('s.kelas = ?'); binds.push(String(p.get('kelas')).slice(0, 40)); }
  const q = String(p.get('q') || '').trim().slice(0, 60);
  if (q) {
    const digits = q.replace(/\D/g, '');
    if (digits.length >= 4) {
      where.push('(s.ic_no LIKE ? OR EXISTS (SELECT 1 FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = s.id AND g.telefon LIKE ?))');
      binds.push(`%${digits}%`, `%${digits}%`);
    } else { where.push('s.nama LIKE ?'); binds.push(`%${q.toUpperCase()}%`); }
  }
  if (p.get('tunggak') === '1') where.push(`EXISTS (SELECT 1 FROM charges c WHERE c.student_id = s.id AND c.status = 'aktif' AND c.jumlah_sen > ${SQL_DIBAYAR})`);
  const page = pageNum(p.get('page'));
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [t, r] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM students s ${w}`).bind(...binds),
    env.DB.prepare(`SELECT s.id, s.nama, s.ic_no, s.jantina, s.sesi, s.umur, s.kelas, s.status, s.branch_id, b.nama AS branch_nama, s.gambar_file_id,
        s.yuran_bulanan_sen, s.yuran_tahunan_sen, t.nama AS guru,
        (SELECT group_concat(COALESCE(g.nama,'') || '|' || COALESCE(g.telefon,''), ';') FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = s.id) AS waris_raw
      FROM students s JOIN branches b ON b.id = s.branch_id LEFT JOIN teachers t ON t.id = s.teacher_id ${w}
      ORDER BY b.nama, s.nama LIMIT ${PER} OFFSET ${(page - 1) * PER}`).bind(...binds),
  ]);
  const arr = await arrearsFor(env, r.results.map((x) => x.id));
  const items = r.results.map(({ waris_raw, ...x }) => ({
    ...x,
    waris: waris_raw ? waris_raw.split(';').map((w2) => { const [nama, telefon] = w2.split('|'); return { nama: nama || null, telefon: telefon || null }; }) : [],
    tunggakan_sen: arr[x.id] ? arr[x.id].baki_sen : 0,
  }));
  return json({ ok: true, page, per_page: PER, total: t.results[0].n, items });
}

async function loadStudent(env, s, id) {
  if (!UUID_RE.test(id)) throw notFound('Pelajar tidak dijumpai.');
  const st = await env.DB.prepare('SELECT s.*, b.nama AS branch_nama, t.nama AS guru FROM students s JOIN branches b ON b.id = s.branch_id LEFT JOIN teachers t ON t.id = s.teacher_id WHERE s.id = ?').bind(id).first();
  if (!st) throw notFound('Pelajar tidak dijumpai.');
  assertBranch(s, st.branch_id, 'Pelajar');
  return st;
}

async function guardiansOf(env, id) {
  return (await env.DB.prepare('SELECT g.id, g.nama, g.telefon FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.created_at, sg.rowid').bind(id).all()).results;
}

// ---------- S-04 Profil ----------
export async function getStudent(request, env, id) {
  const s = await requireAdmin(request, env);
  const st = await loadStudent(env, s, id);
  const sesi = intOr(new URL(request.url).searchParams.get('sesi'), 0) || null;
  const [waris, charges, pays] = await Promise.all([
    guardiansOf(env, id),
    studentCharges(env, id, sesi),
    env.DB.prepare(`SELECT p.id, p.rujukan, p.kaedah, p.status, p.jumlah_sen, p.tarikh_bayar, p.created_at, r.no_resit
      FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.student_id = ? ORDER BY p.created_at DESC LIMIT 100`).bind(id).all(),
  ]);
  const adik = await env.DB.prepare(
    `SELECT DISTINCT s2.id, s2.nama FROM student_guardians a JOIN student_guardians b2 ON b2.guardian_id = a.guardian_id JOIN students s2 ON s2.id = b2.student_id
      WHERE a.student_id = ? AND s2.id != ?`).bind(id, id).all();
  return json({ ok: true, pelajar: { ...st, waris }, bil: charges, bayaran: pays.results, adik_beradik: adik.results });
}

export async function createStudent(request, env) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_tambah' });
  const v = await readStudent(env, s, await readJson(request));
  const id = crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO students (id, branch_id, nama, ic_no, jantina, sesi, umur, kelas, teacher_id, alamat, yuran_bulanan_sen, yuran_tahunan_sen, status, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'aktif',?)`).bind(id, v.branch_id, v.nama, v.ic_no, v.jantina, v.sesi, v.umur, v.kelas, v.teacher_id, v.alamat, v.yuran_bulanan_sen, v.yuran_tahunan_sen, nowIso()),
      ...guardianStmts(env, id, v.waris, { replace: false }),
      auditStmt(env, { user_id: s.user_id, tindakan: 'TAMBAH_PELAJAR', entiti: 'students', entiti_id: id, ringkasan: `${v.nama} ${maskIc(v.ic_no) || '(tiada IC)'}`, ip: s.ip }),
    ]);
  } catch (e) { throw uniqueErr(e); }
  return json({ ok: true, id, amaran: v.ic_no ? null : 'Tiada IC: parent hanya boleh cari guna telefon.' }, 201);
}

export async function updateStudent(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_edit' });
  const cur = await loadStudent(env, s, id);
  const v = await readStudent(env, s, await readJson(request), cur);
  try {
    await env.DB.batch([
      env.DB.prepare(`UPDATE students SET branch_id = ?, nama = ?, ic_no = ?, jantina = ?, sesi = ?, umur = ?, kelas = ?, teacher_id = ?, alamat = ?,
          yuran_bulanan_sen = ?, yuran_tahunan_sen = ?, updated_at = ? WHERE id = ?`)
        .bind(v.branch_id, v.nama, v.ic_no, v.jantina, v.sesi, v.umur, v.kelas, v.teacher_id, v.alamat, v.yuran_bulanan_sen, v.yuran_tahunan_sen, nowIso(), id),
      ...(v.waris === undefined ? [] : guardianStmts(env, id, v.waris, { replace: true })),
      auditStmt(env, { user_id: s.user_id, tindakan: 'EDIT_PELAJAR', entiti: 'students', entiti_id: id, ringkasan: v.nama, ip: s.ip }),
    ]);
  } catch (e) { throw uniqueErr(e); }
  return json({ ok: true });
}

/** POST /api/students/:id/status { status: aktif|berhenti }. Pelajar tidak dipadam. */
export async function setStudentStatus(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_status' });
  await loadStudent(env, s, id);
  const b = await readJson(request);
  const status = b.status === 'berhenti' ? 'berhenti' : b.status === 'aktif' ? 'aktif' : null;
  if (!status) throw bad('Status tidak sah.');
  await env.DB.batch([
    env.DB.prepare('UPDATE students SET status = ?, tarikh_berhenti = ?, updated_at = ? WHERE id = ?').bind(status, status === 'berhenti' ? nowIso().slice(0, 10) : null, nowIso(), id),
    auditStmt(env, { user_id: s.user_id, tindakan: status === 'berhenti' ? 'PELAJAR_BERHENTI' : 'PELAJAR_AKTIF', entiti: 'students', entiti_id: id, ip: s.ip }),
  ]);
  return json({ ok: true });
}

/** Simpan gambar (dimampat di pelayar) dan arkib gambar lama. Dikongsi dengan portal parent. */
export async function saveStudentPhoto(env, studentId, body, userId, ip, tindakan = 'GAMBAR_PELAJAR') {
  const f = await uploadToDrive(env, 'gambar', body);
  const old = await env.DB.prepare('SELECT f.id, f.drive_file_id FROM students s JOIN files f ON f.id = s.gambar_file_id WHERE s.id = ?').bind(studentId).first();
  try {
    await env.DB.batch([
      fileInsertStmt(env, f, studentId, userId),
      env.DB.prepare('UPDATE students SET gambar_file_id = ?, updated_at = ? WHERE id = ?').bind(f.id, nowIso(), studentId),
      auditStmt(env, { user_id: userId, tindakan, entiti: 'students', entiti_id: studentId, ringkasan: `${f.saiz}B`, ip }),
    ]);
  } catch (e) { await discardDrive(env, f); throw e; }
  if (old) { try { await driveDelete(env, old.drive_file_id); await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(old.id).run(); } catch (e) { console.error('arkib gambar lama gagal', e); } }
  return f.id;
}

export async function uploadStudentPhoto(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_gambar' });
  await loadStudent(env, s, id);
  const body = await readJson(request, 600 * 1024);
  const fid = await saveStudentPhoto(env, id, body, s.user_id, s.ip);
  return json({ ok: true, id: fid }, 201);
}

// ---------- S-05 Import ----------
const HEAD = {
  nama: ['nama', 'nama pelajar', 'name'], ic: ['ic', 'no ic', 'no. ic', 'ic pelajar', 'mykid', 'no mykid'], jantina: ['jantina', 'gender'],
  sesi: ['tahun', 'sesi'], umur: ['kelas', 'umur'], cawangan: ['cawangan', 'pasti', 'pusat'], waris: ['nama waris', 'waris', 'nama bapa/ibu'],
  telefon: ['no tel waris', 'no. tel waris', 'telefon waris', 'no telefon', 'telefon', 'no tel'], alamat: ['alamat'],
  tahunan: ['yuran pendaftaran', 'yuran tahunan'], bulanan: ['yuran bulanan', 'yuran'], kelas_nama: ['nama kelas'],
};
function pick(row, keys) {
  const norm = {};
  for (const [k, v] of Object.entries(row || {})) norm[String(k).trim().toLowerCase().replace(/\s+/g, ' ')] = v;
  for (const k of keys) if (k in norm && norm[k] !== null && String(norm[k]).trim() !== '') return norm[k];
  return null;
}
/** No telefon waris: JSON '["012..","013.."]', atau dipisah koma/slash/baris. */
function splitPhones(v) {
  if (v === null || v === undefined) return [];
  let s = String(v).trim();
  if (s.startsWith('[')) { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String); } catch { /* teruskan */ } }
  return s.split(/[,;/\n|]+/).map((x) => x.trim()).filter(Boolean);
}
function splitNames(v) {
  if (v === null || v === undefined) return [];
  const s = String(v).trim();
  if (s.startsWith('[')) { try { const a = JSON.parse(s); if (Array.isArray(a)) return a.map(String); } catch { /* teruskan */ } }
  return s.split(/[;\n|]+|\s+&\s+|\s+dan\s+/i).map((x) => x.trim()).filter(Boolean);
}

/**
 * POST /api/students/import { nama_fail, rows: [obj ikut header], simpan: bool }
 * Pratonton (simpan=false) memulangkan status setiap baris. Simpan hanya baris tanpa ralat.
 */
export async function importStudents(request, env) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_import' });
  const b = await readJson(request, 2 * 1024 * 1024);
  if (!Array.isArray(b.rows) || !b.rows.length) throw bad('Tiada baris untuk diimport.');
  if (b.rows.length > 2000) throw bad('Maksimum 2000 baris setiap import.');
  const branches = (await env.DB.prepare('SELECT * FROM branches').all()).results;
  const byName = new Map();
  for (const br of branches) { byName.set(br.nama.toUpperCase(), br); byName.set(br.kod_resit.toUpperCase(), br); }
  const defaultBranch = s.role === 'superadmin' ? (b.branch_default ? branches.find((x) => x.id === b.branch_default) : null) : branches.find((x) => x.id === s.branch_id);
  const ics = b.rows.map((r) => normalizeIc(pick(r, HEAD.ic))).filter((x) => isValidIc(x));
  const existing = new Set();
  for (const part of chunk([...new Set(ics)], 90)) {
    const r = await env.DB.prepare(`SELECT ic_no FROM students WHERE ic_no IN (${placeholders(part.length)})`).bind(...part).all();
    for (const x of r.results) existing.add(x.ic_no);
  }
  const seenIc = new Map();
  const hasil = [];
  b.rows.forEach((row, i) => {
    const baris = i + 2; // baris 1 = header
    const mesej = []; const amaran = [];
    const nama = noFormula(pick(row, HEAD.nama)).toUpperCase().slice(0, 150);
    if (nama.length < 3) mesej.push('Nama kosong atau terlalu pendek.');
    let ic = normalizeIc(noFormula(pick(row, HEAD.ic)));
    if (!ic) { ic = null; amaran.push('IC kosong: parent hanya boleh cari guna telefon.'); }
    else if (!isValidIc(ic)) mesej.push('IC mesti 12 digit.');
    else if (existing.has(ic)) mesej.push('IC sudah wujud dalam sistem.');
    else if (seenIc.has(ic)) mesej.push(`IC pendua dengan baris ${seenIc.get(ic)}.`);
    if (ic && isValidIc(ic) && !seenIc.has(ic)) seenIc.set(ic, baris);
    const jRaw = pick(row, HEAD.jantina);
    const jantina = jRaw ? parseJantina(jRaw) : null;
    if (jRaw && !jantina) amaran.push('Jantina tidak dikenali (dibiarkan kosong).');
    const sesi = intOr(pick(row, HEAD.sesi), b.sesi_default ? intOr(b.sesi_default, myYear()) : myYear());
    if (sesi < 2020 || sesi > 2100) mesej.push('Tahun/sesi tidak sah.');
    const umurRaw = pick(row, HEAD.umur);
    const umur = umurRaw === null ? null : intOr(String(umurRaw).replace(/\D/g, ''), -1);
    if (umur !== null && (umur < 2 || umur > 12)) mesej.push('Kelas/umur mesti 2-12.');
    const cw = noFormula(pick(row, HEAD.cawangan)).toUpperCase();
    let branch = cw ? byName.get(cw) : defaultBranch;
    if (!branch) mesej.push(cw ? `Cawangan "${cw}" tidak wujud. Cipta di menu Cawangan dahulu.` : 'Cawangan kosong.');
    else if (s.role !== 'superadmin' && branch.id !== s.branch_id) { mesej.push('Bukan cawangan anda.'); branch = null; }
    const phones = splitPhones(pick(row, HEAD.telefon));
    const names = splitNames(noFormula(pick(row, HEAD.waris)));
    const waris = [];
    phones.slice(0, 3).forEach((ph, k) => {
      const n = normPhone(ph);
      if (n.error) amaran.push(`Telefon "${String(ph).slice(0, 20)}" tidak sah (diabaikan).`);
      else if (n.value && !waris.some((w) => w.telefon === n.value)) waris.push({ nama: names[k] || names[0] || null, telefon: n.value });
    });
    if (!waris.length && names.length) waris.push({ nama: names[0].slice(0, 120), telefon: null });
    if (!ic && !waris.some((w) => w.telefon)) amaran.push('Tiada IC dan tiada telefon: parent tidak boleh membuat carian.');
    const bulRaw = pick(row, HEAD.bulanan); const thnRaw = pick(row, HEAD.tahunan);
    let bul = bulRaw === null ? null : toSen(bulRaw); let thn = thnRaw === null ? null : toSen(thnRaw);
    if (bulRaw !== null && bul === null) mesej.push('Yuran bulanan tidak sah.');
    if (thnRaw !== null && thn === null) mesej.push('Yuran pendaftaran/tahunan tidak sah.');
    if (bul === null && branch) bul = branch.yuran_bulanan_sen;
    if (thn === null && branch) thn = branch.yuran_tahunan_sen;
    const alamat = noFormula(pick(row, HEAD.alamat)).slice(0, 300) || null;
    const kelasNama = noFormula(pick(row, HEAD.kelas_nama)).slice(0, 40) || null;
    hasil.push({ baris, nama, ic_bertopeng: maskIc(ic), cawangan: branch ? branch.nama : cw || null, sesi, umur, bil_waris: waris.length,
      yuran_bulanan_sen: bul, yuran_tahunan_sen: thn, status: mesej.length ? 'ralat' : amaran.length ? 'amaran' : 'ok', mesej: [...mesej, ...amaran],
      _data: mesej.length ? null : { nama, ic, jantina, sesi, umur, alamat, kelas: kelasNama, branch_id: branch.id, bul: bul || 0, thn: thn || 0, waris } });
  });
  const ringkasan = { jumlah: hasil.length, ok: hasil.filter((x) => x.status === 'ok').length, amaran: hasil.filter((x) => x.status === 'amaran').length, ralat: hasil.filter((x) => x.status === 'ralat').length };
  const papar = hasil.map(({ _data, ...x }) => x);
  if (b.simpan !== true) return json({ ok: true, pratonton: true, ringkasan, rows: papar });

  let berjaya = 0;
  const gagal = [];
  for (const part of chunk(hasil.filter((x) => x._data), 20)) {
    const build = (x) => {
      const d = x._data; const id = crypto.randomUUID();
      return [
        env.DB.prepare(`INSERT INTO students (id, branch_id, nama, ic_no, jantina, sesi, umur, kelas, alamat, yuran_bulanan_sen, yuran_tahunan_sen, status, created_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,'aktif',?)`).bind(id, d.branch_id, d.nama, d.ic, d.jantina, d.sesi, d.umur, d.kelas, d.alamat, d.bul, d.thn, nowIso()),
        ...guardianStmts(env, id, d.waris, { replace: false }),
      ];
    };
    try {
      await env.DB.batch(part.flatMap(build));
      berjaya += part.length;
    } catch {
      for (const x of part) {
        try { await env.DB.batch(build(x)); berjaya++; } catch (e) { gagal.push({ baris: x.baris, mesej: uniqueErr(e).message }); }
      }
    }
  }
  const ralatList = [...hasil.filter((x) => x.status === 'ralat').map((x) => ({ baris: x.baris, mesej: x.mesej.join(' ') })), ...gagal];
  const batchId = crypto.randomUUID();
  const namaFail = str(b.nama_fail, { max: 150 }).value || 'import';
  await env.DB.batch([
    env.DB.prepare('INSERT INTO import_batches (id, nama_fail, bil_berjaya, bil_ralat, ralat_json, user_id) VALUES (?,?,?,?,?,?)')
      .bind(batchId, namaFail, berjaya, ralatList.length, JSON.stringify(ralatList).slice(0, 50000), s.user_id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'IMPORT_PELAJAR', entiti: 'import_batches', entiti_id: batchId, ringkasan: `${namaFail}: ${berjaya} berjaya, ${ralatList.length} ralat`, ip: s.ip }),
  ]);
  return json({ ok: true, pratonton: false, berjaya, ralat: ralatList, batch_id: batchId });
}

export async function listImportBatches(request, env) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_import' });
  const r = await env.DB.prepare(`SELECT i.id, i.nama_fail, i.bil_berjaya, i.bil_ralat, i.ralat_json, i.created_at, u.nama AS oleh FROM import_batches i LEFT JOIN users u ON u.id = i.user_id
    ${s.role === 'superadmin' ? '' : 'WHERE i.user_id = ?'} ORDER BY i.created_at DESC LIMIT 20`).bind(...(s.role === 'superadmin' ? [] : [s.user_id])).all();
  return json({ ok: true, items: r.results });
}

/** POST /api/students/naik-sesi { dari, ke, branch_id?, naik_umur }: pelajar aktif sesi lama -> sesi baharu. */
export async function promoteSession(request, env) {
  const s = await requireAdmin(request, env, { perm: 'pelajar_import' });
  const b = await readJson(request);
  const dari = intOr(b.dari, 0); const ke = intOr(b.ke, 0);
  if (dari < 2020 || ke !== dari + 1) throw bad('Sesi baharu mesti satu tahun selepas sesi lama.');
  const branch = branchScope(s, b.branch_id || null);
  const umurMaks = intOr(b.umur_tamat, 6);
  const where = `status = 'aktif' AND sesi = ? ${branch ? 'AND branch_id = ?' : ''}`;
  const binds = [dari, ...(branch ? [branch] : [])];
  const stmts = [];
  // Pelajar yang sudah mencapai umur tamat ditanda berhenti (tamat pengajian) jika diminta.
  if (b.tamatkan === true) stmts.push(env.DB.prepare(`UPDATE students SET status = 'berhenti', tarikh_berhenti = ?, updated_at = ? WHERE ${where} AND umur >= ?`).bind(nowIso().slice(0, 10), nowIso(), ...binds, umurMaks));
  stmts.push(env.DB.prepare(`UPDATE students SET sesi = ?, umur = CASE WHEN umur IS NULL THEN NULL WHEN ? THEN umur + 1 ELSE umur END, updated_at = ? WHERE ${where}`)
    .bind(ke, b.naik_umur === false ? 0 : 1, nowIso(), ...binds));
  stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'NAIK_SESI', entiti: 'students', ringkasan: `${dari} -> ${ke} ${branch || 'semua'}`, ip: s.ip }));
  const r = await env.DB.batch(stmts);
  return json({ ok: true, dinaikkan: r[b.tamatkan === true ? 1 : 0].meta.changes, ditamatkan: b.tamatkan === true ? r[0].meta.changes : 0 });
}

// ---------- F-21 WhatsApp ----------
export async function waReminder(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'whatsapp' });
  const st = await loadStudent(env, s, id);
  const waris = (await guardiansOf(env, id)).filter((g) => g.telefon);
  if (!waris.length) throw bad('Tiada no. telefon waris untuk pelajar ini.');
  const semua = (await studentCharges(env, id)).filter((c) => c.status === 'aktif' && c.baki_sen > 0);
  if (!semua.length) throw bad('Tiada tunggakan.');
  // F-21: admin boleh pilih bulan / yuran tahunan yang dimasukkan dalam mesej (?bil=id,id). Kosong = semua.
  const pilih = String(new URL(request.url).searchParams.get('bil') || '').split(',').filter((x) => UUID_RE.test(x));
  const ch = pilih.length ? semua.filter((c) => pilih.includes(c.id)) : semua;
  if (!ch.length) throw bad('Pilih sekurang-kurangnya satu bil.');
  const jumlah = ch.reduce((a, c) => a + c.baki_sen, 0);
  const cfg = await getSettings(env, ['wa_templat', 'nama_pusat']);
  const butiran = ch.slice(0, 8).map((c) => c.label).join(', ') + (ch.length > 8 ? ` dan ${ch.length - 8} lagi` : '');
  const pautan = new URL('/', request.url).origin;
  const links = waris.map((g) => {
    const msg = String(cfg.wa_templat || '').replace(/\{waris\}/g, g.nama || 'Tuan/Puan').replace(/\{pelajar\}/g, st.nama).replace(/\{pusat\}/g, st.branch_nama || cfg.nama_pusat || '')
      .replace(/\{jumlah\}/g, rm(jumlah)).replace(/\{butiran\}/g, butiran).replace(/\{pautan\}/g, pautan);
    return { nama: g.nama, telefon: g.telefon, url: `https://wa.me/6${g.telefon}?text=${encodeURIComponent(msg)}`, mesej: msg };
  });
  await auditStmt(env, { user_id: s.user_id, tindakan: 'PERINGATAN_WA', entiti: 'students', entiti_id: id, ringkasan: rm(jumlah), ip: s.ip }).run();
  return json({ ok: true, jumlah_sen: jumlah, links, bil: semua.map((c) => ({ id: c.id, label: c.label, jenis: c.jenis, baki_sen: c.baki_sen, dipilih: ch.includes(c) })) });
}

// ---------- F-06 Guru (S-06) ----------
export async function listTeachers(request, env) {
  const s = await requireAdmin(request, env);
  const branch = branchScope(s, new URL(request.url).searchParams.get('branch_id'));
  const r = await env.DB.prepare(`SELECT t.*, b.nama AS branch_nama, (SELECT COUNT(*) FROM students st WHERE st.teacher_id = t.id AND st.status = 'aktif') AS bil_pelajar
    FROM teachers t JOIN branches b ON b.id = t.branch_id ${branch ? 'WHERE t.branch_id = ?' : ''} ORDER BY b.nama, t.kelas, t.nama`).bind(...(branch ? [branch] : [])).all();
  return json({ ok: true, items: r.results });
}

async function readTeacher(env, s, b) {
  const ralat = {};
  const nama = str(b.nama, { min: 3, max: 120, name: 'Nama' }); if (nama.error) ralat.nama = nama.error;
  const tel = normPhone(b.telefon); if (tel.error) ralat.telefon = tel.error;
  const kelas = str(b.kelas, { max: 40, name: 'Kelas' }); if (kelas.error) ralat.kelas = kelas.error;
  const branchId = s.role === 'superadmin' ? String(b.branch_id || '') : s.branch_id;
  if (!(await getBranch(env, branchId))) ralat.branch_id = 'Pilih cawangan.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak maklumat guru.', { ralat });
  return { nama: nama.value.toUpperCase(), telefon: tel.value, kelas: kelas.value || null, branch_id: branchId, aktif: b.aktif === false ? 0 : 1 };
}

export async function createTeacher(request, env) {
  const s = await requireAdmin(request, env, { perm: 'guru_urus' });
  const v = await readTeacher(env, s, await readJson(request));
  const id = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO teachers (id, branch_id, nama, telefon, kelas, aktif) VALUES (?,?,?,?,?,?)').bind(id, v.branch_id, v.nama, v.telefon, v.kelas, v.aktif),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TAMBAH_GURU', entiti: 'teachers', entiti_id: id, ringkasan: v.nama, ip: s.ip }),
  ]);
  return json({ ok: true, id }, 201);
}

export async function updateTeacher(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'guru_urus' });
  const t = await env.DB.prepare('SELECT branch_id FROM teachers WHERE id = ?').bind(id).first();
  if (!t) throw notFound('Guru tidak dijumpai.');
  assertBranch(s, t.branch_id, 'Guru');
  const v = await readTeacher(env, s, await readJson(request));
  await env.DB.batch([
    env.DB.prepare('UPDATE teachers SET branch_id = ?, nama = ?, telefon = ?, kelas = ?, aktif = ? WHERE id = ?').bind(v.branch_id, v.nama, v.telefon, v.kelas, v.aktif, id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'EDIT_GURU', entiti: 'teachers', entiti_id: id, ringkasan: v.nama, ip: s.ip }),
  ]);
  return json({ ok: true });
}

// ---------- Fail (admin) ----------
export async function adminFile(request, env, id) {
  const s = await requireAdmin(request, env);
  const f = await env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(id).first();
  if (!f) throw notFound('Fail tidak dijumpai.');
  let branchId = null;
  if (f.jenis === 'gambar') branchId = (await env.DB.prepare('SELECT branch_id FROM students WHERE id = ?').bind(f.kaitan_id).first())?.branch_id;
  else if (f.jenis === 'bukti') branchId = (await env.DB.prepare('SELECT branch_id FROM payments WHERE id = ?').bind(f.kaitan_id).first())?.branch_id;
  else if (f.jenis === 'backup' && s.role !== 'superadmin') throw notFound('Fail tidak dijumpai.');
  if (['gambar', 'bukti'].includes(f.jenis)) {
    if (!branchId) throw notFound('Fail tidak dijumpai.');
    assertBranch(s, branchId, 'Fail');
  }
  return streamFile(env, f);
}

export async function streamFile(env, f) {
  const { dataB64 } = await driveDownload(env, f.drive_file_id);
  const bytes = fromB64(dataB64);
  const mime = f.jenis === 'backup' ? 'application/json' : sniffMime(bytes) || 'application/octet-stream';
  return new Response(bytes, { headers: { 'Content-Type': mime, 'Content-Length': String(bytes.length),
    'Content-Disposition': `${f.jenis === 'backup' ? 'attachment' : 'inline'}; filename="${f.jenis === 'backup' ? f.nama_asal : f.jenis + '.' + (EXT[mime] || 'bin')}"`,
    'Cache-Control': 'private, no-store' } });
}

