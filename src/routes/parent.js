// Portal parent (R-03), tiada akaun: F-09 carian + sesi 30 minit, F-10 kemaskini, F-11/F-12 bayar, F-13 resit, F-18 persetujuan.
// Semua endpoint selepas carian guna senarai anak dari SESI (bukan IC/ID yang dihantar pelayar).
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { normalizeIc, isValidIc, normPhone, maskIc, maskPhone, maskAddress, clientIp, str, nowIso, getSettings, intOr, placeholders, UUID_RE } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { hit } from '../lib/ratelimit.js';
import { newParentSession, requireParent, assertChild, getParentSession, clearParentCookie } from '../lib/session.js';
import { studentCharges, arrearsFor } from '../lib/billing.js';
import { createManualPayment, paymentItems, receiptView } from './payments.js';
import { createOnlinePayment, checkOrderThrottled } from './gateway.js';
import { saveStudentPhoto, streamFile } from './students.js';

const TIADA = 'Tiada rekod dijumpai. Semak semula No. IC anak atau No. telefon waris, atau hubungi pihak PASTI.';

async function childrenSummary(env, ids) {
  if (!ids.length) return [];
  const r = await env.DB.prepare(
    `SELECT s.id, s.nama, s.ic_no, s.sesi, s.umur, s.kelas, s.status, s.gambar_file_id, b.nama AS cawangan FROM students s JOIN branches b ON b.id = s.branch_id
      WHERE s.id IN (${placeholders(ids.length)}) ORDER BY s.nama`
  ).bind(...ids).all();
  const arr = await arrearsFor(env, ids);
  return r.results.map((s) => ({ id: s.id, nama: s.nama, ic_bertopeng: maskIc(s.ic_no), sesi: s.sesi, umur: s.umur, kelas: s.kelas, status: s.status,
    cawangan: s.cawangan, ada_gambar: !!s.gambar_file_id, tunggakan_sen: arr[s.id] ? arr[s.id].baki_sen : 0, bil_tertunggak: arr[s.id] ? arr[s.id].bil : 0 }));
}

/** POST /api/p/cari { nilai, setuju, versi } */
export async function search(request, env) {
  const ip = clientIp(request);
  const b = await readJson(request, 4096);
  const raw = String(b.nilai || '').trim().slice(0, 30);
  const ic = normalizeIc(raw);
  const ph = normPhone(raw);
  const nilai = isValidIc(ic) ? ic : ph.value || raw.replace(/\D/g, '').slice(0, 15);
  // Had: 10 carian / 10 minit setiap IP, 5 / 10 minit setiap nilai carian. Semua carian dikira (berjaya atau tidak).
  await hit(env, [{ key: `cari|ip:${ip}`, max: 10 }, { key: `cari|v:${nilai}`, max: 5 }], { windowMin: 10, blockMin: 15 });
  const versi = (await getSettings(env, ['versi_notis_privasi'])).versi_notis_privasi || '1';
  if (b.setuju !== true) throw bad('Sila baca dan bersetuju dengan notis privasi dahulu.', 'PERLU_PERSETUJUAN');
  if (String(b.versi || '') !== versi) throw new HttpError(409, 'VERSI_BERUBAH', 'Notis privasi telah dikemas kini. Sila muat semula halaman.');

  let ids = [];
  let guardianIds = [];
  if (isValidIc(ic)) {
    const st = await env.DB.prepare('SELECT id FROM students WHERE ic_no = ?').bind(ic).first();
    if (st) {
      // Termasuk adik-beradik yang berkongsi waris (bertelefon).
      const sib = await env.DB.prepare(
        `SELECT DISTINCT b2.student_id AS id, b2.guardian_id FROM student_guardians a JOIN guardians g ON g.id = a.guardian_id AND g.telefon IS NOT NULL
           JOIN student_guardians b2 ON b2.guardian_id = a.guardian_id WHERE a.student_id = ?`).bind(st.id).all();
      ids = [st.id, ...sib.results.map((x) => x.id)];
      guardianIds = sib.results.map((x) => x.guardian_id);
    }
  } else if (ph.value) {
    const r = await env.DB.prepare('SELECT sg.student_id AS id, g.id AS gid FROM guardians g JOIN student_guardians sg ON sg.guardian_id = g.id WHERE g.telefon = ?').bind(ph.value).all();
    ids = r.results.map((x) => x.id);
    guardianIds = r.results.map((x) => x.gid);
  }
  ids = [...new Set(ids)];
  if (!ids.length) {
    await auditStmt(env, { tindakan: 'CARIAN_PARENT_GAGAL', entiti: 'students', ringkasan: isValidIc(ic) ? `IC ${maskIc(ic)}` : `tel ${maskPhone(nilai)}`, ip }).run();
    throw new HttpError(404, 'TIADA_REKOD', TIADA);
  }
  const sess = await newParentSession(env, ids, request);
  const stmts = [sess.stmt];
  const gset = [...new Set(guardianIds)];
  if (gset.length) for (const g of gset) stmts.push(env.DB.prepare('INSERT INTO consents (guardian_id, student_id, versi_notis, ip) VALUES (?, ?, ?, ?)').bind(g, ids[0], versi, ip));
  else stmts.push(env.DB.prepare('INSERT INTO consents (student_id, versi_notis, ip) VALUES (?, ?, ?)').bind(ids[0], versi, ip));
  stmts.push(auditStmt(env, { tindakan: 'CARIAN_PARENT', entiti: 'students', entiti_id: ids[0], ringkasan: `${ids.length} anak, ${isValidIc(ic) ? 'IC' : 'telefon'}`, ip }));
  await env.DB.batch(stmts);
  return json({ ok: true, anak: await childrenSummary(env, ids) }, 200, { 'Set-Cookie': sess.cookie });
}

export async function session(request, env) {
  const p = await requireParent(request, env);
  return json({ ok: true, tamat: p.expires_at, anak: await childrenSummary(env, p.student_ids) });
}

export async function leave(request, env) {
  const p = await getParentSession(request, env);
  if (p) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(p.token_hash).run();
  return json({ ok: true }, 200, { 'Set-Cookie': clearParentCookie });
}

async function guardiansMasked(env, id) {
  const r = await env.DB.prepare('SELECT g.nama, g.telefon FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.created_at, sg.rowid').bind(id).all();
  return r.results.map((g, i) => ({ indeks: i, nama: g.nama, telefon: maskPhone(g.telefon) }));
}

/** GET /api/p/anak/:id?sesi= : yuran, bayaran, maklumat bertopeng. */
export async function child(request, env, id) {
  const p = await requireParent(request, env);
  assertChild(p, id);
  const s = await env.DB.prepare('SELECT s.*, b.nama AS cawangan FROM students s JOIN branches b ON b.id = s.branch_id WHERE s.id = ?').bind(id).first();
  if (!s) throw notFound('Rekod tidak dijumpai.');
  const sesi = intOr(new URL(request.url).searchParams.get('sesi'), 0) || null;
  const bil = (await studentCharges(env, id, sesi)).filter((c) => c.status === 'aktif');
  const pays = await env.DB.prepare(`SELECT p.id, p.rujukan, p.kaedah, p.status, p.jumlah_sen, p.tarikh_bayar, p.created_at, p.sebab_tolak, r.no_resit
    FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.student_id = ? ORDER BY p.created_at DESC LIMIT 50`).bind(id).all();
  return json({ ok: true,
    pelajar: { id: s.id, nama: s.nama, ic_bertopeng: maskIc(s.ic_no), sesi: s.sesi, umur: s.umur, kelas: s.kelas, cawangan: s.cawangan, status: s.status,
      alamat: maskAddress(s.alamat), ada_gambar: !!s.gambar_file_id, ada_ic: !!s.ic_no, waris: await guardiansMasked(env, id) },
    bil: bil.map((c) => ({ id: c.id, label: c.label, jenis: c.jenis, sesi: c.sesi, bulan: c.bulan, jumlah_sen: c.jumlah_sen, dibayar_sen: c.dibayar_sen, proses_sen: c.proses_sen, baki_sen: c.baki_sen })),
    bayaran: pays.results });
}

/**
 * PUT /api/p/anak/:id { alamat?, waris_indeks?, telefon_baharu?, ic_sah? }
 * Tukar telefon perlu taip IC anak sekali lagi. Setiap kemaskini direkod dalam audit log.
 */
export async function updateChild(request, env, id) {
  const p = await requireParent(request, env);
  assertChild(p, id);
  const b = await readJson(request);
  const s = await env.DB.prepare('SELECT id, ic_no, nama FROM students WHERE id = ?').bind(id).first();
  if (!s) throw notFound('Rekod tidak dijumpai.');
  const stmts = [];
  const ubah = [];
  if (b.alamat !== undefined) {
    const a = str(b.alamat, { min: 10, max: 300, name: 'Alamat' });
    if (a.error) throw bad(a.error);
    stmts.push(env.DB.prepare('UPDATE students SET alamat = ?, updated_at = ? WHERE id = ?').bind(a.value, nowIso(), id));
    ubah.push('alamat');
  }
  if (b.telefon_baharu !== undefined) {
    const key = `ubahtel|${id}`;
    await hit(env, [{ key, max: 5 }], { windowMin: 30, blockMin: 30 });
    if (!s.ic_no) throw bad('Pelajar ini tiada IC dalam rekod. Sila hubungi admin PASTI untuk tukar telefon.');
    if (normalizeIc(b.ic_sah) !== s.ic_no) throw bad('No. IC anak tidak sepadan.', 'IC_TIDAK_SEPADAN');
    const tel = normPhone(b.telefon_baharu);
    if (tel.error || !tel.value) throw bad(tel.error || 'No. telefon wajib.');
    const gs = await env.DB.prepare('SELECT g.id, g.telefon FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = ? ORDER BY sg.created_at, sg.rowid').bind(id).all();
    const idx = intOr(b.waris_indeks, 0);
    const g = gs.results[idx];
    const other = await env.DB.prepare('SELECT id FROM guardians WHERE telefon = ?').bind(tel.value).first();
    if (other && (!g || other.id !== g.id)) throw new HttpError(409, 'TELEFON_DIGUNAKAN', 'No. telefon ini sudah didaftarkan untuk waris lain. Sila hubungi admin PASTI.');
    if (g) stmts.push(env.DB.prepare('UPDATE guardians SET telefon = ? WHERE id = ?').bind(tel.value, g.id));
    else {
      if (gs.results.length >= 3) throw bad('Maksimum 3 waris.');
      const gid = crypto.randomUUID();
      stmts.push(env.DB.prepare('INSERT INTO guardians (id, nama, telefon) VALUES (?, NULL, ?)').bind(gid, tel.value));
      stmts.push(env.DB.prepare('INSERT INTO student_guardians (student_id, guardian_id) VALUES (?, ?)').bind(id, gid));
    }
    ubah.push(`telefon waris ${idx + 1} -> ${maskPhone(tel.value)}`);
  }
  if (!stmts.length) throw bad('Tiada perubahan.');
  stmts.push(auditStmt(env, { tindakan: 'PARENT_KEMASKINI', entiti: 'students', entiti_id: id, ringkasan: ubah.join(', '), ip: p.ip }));
  await env.DB.batch(stmts);
  return json({ ok: true });
}

export async function uploadChildPhoto(request, env, id) {
  const p = await requireParent(request, env);
  assertChild(p, id);
  await hit(env, [{ key: `gambar|${id}`, max: 5 }], { windowMin: 60, blockMin: 60 });
  const body = await readJson(request, 600 * 1024);
  await saveStudentPhoto(env, id, body, null, p.ip, 'PARENT_GAMBAR');
  return json({ ok: true }, 201);
}

/** POST /api/p/bayar { student_id, kaedah: manual|online, items, ... } */
export async function pay(request, env) {
  const p = await requireParent(request, env);
  const b = await readJson(request, 3 * 1024 * 1024);
  const studentId = String(b.student_id || '');
  assertChild(p, studentId);
  await hit(env, [{ key: `bayar|${p.token_hash.slice(0, 16)}`, max: 10 }], { windowMin: 10, blockMin: 10 });
  if (b.kaedah === 'online') {
    const r = await createOnlinePayment(env, request, { studentId, b, ip: p.ip });
    return json({ ok: true, ...r }, 201);
  }
  if (b.kaedah === 'manual') {
    const r = await createManualPayment(env, { studentId, b, ip: p.ip });
    return json({ ok: true, ...r }, 201);
  }
  throw bad('Pilih kaedah bayaran.');
}

async function ownPayment(env, p, id) {
  if (!UUID_RE.test(id)) throw notFound('Bayaran tidak dijumpai.');
  const pay = await env.DB.prepare('SELECT p.*, r.no_resit FROM payments p LEFT JOIN receipts r ON r.payment_id = p.id WHERE p.id = ?').bind(id).first();
  if (!pay || !p.student_ids.includes(pay.student_id)) throw notFound('Bayaran tidak dijumpai.');
  return pay;
}

/** GET /api/p/bayaran/:id : S-19 status. */
export async function paymentStatus(request, env, id) {
  const p = await requireParent(request, env);
  const pay = await ownPayment(env, p, id);
  return json({ ok: true, bayaran: { id: pay.id, rujukan: pay.rujukan, kaedah: pay.kaedah, status: pay.status, jumlah_sen: pay.jumlah_sen, no_resit: pay.no_resit,
    sebab_tolak: pay.sebab_tolak, student_id: pay.student_id, created_at: pay.created_at }, items: (await paymentItems(env, id)).map((x) => ({ label: x.label, jumlah_sen: x.jumlah_sen })) });
}

export async function paymentCheck(request, env, id) {
  const p = await requireParent(request, env);
  await readJson(request);
  const pay = await ownPayment(env, p, id);
  return json({ ok: true, ...(await checkOrderThrottled(env, pay, { ip: p.ip })) });
}

export async function receipt(request, env, id) {
  const p = await requireParent(request, env);
  await ownPayment(env, p, id);
  return json({ ok: true, resit: await receiptView(env, id) });
}

/** GET /api/p/fail/:id : gambar anak sendiri sahaja. */
export async function parentFile(request, env, id) {
  const p = await requireParent(request, env);
  if (!UUID_RE.test(id)) throw notFound('Fail tidak dijumpai.');
  const f = await env.DB.prepare("SELECT * FROM files WHERE id = ? AND jenis = 'gambar'").bind(id).first();
  if (!f || !p.student_ids.includes(f.kaitan_id)) throw notFound('Fail tidak dijumpai.');
  return streamFile(env, f);
}

/** GET /api/p/anak/:id/gambar */
export async function childPhoto(request, env, id) {
  const p = await requireParent(request, env);
  assertChild(p, id);
  const f = await env.DB.prepare("SELECT f.* FROM students s JOIN files f ON f.id = s.gambar_file_id WHERE s.id = ?").bind(id).first();
  if (!f) throw notFound('Tiada gambar.');
  return streamFile(env, f);
}
