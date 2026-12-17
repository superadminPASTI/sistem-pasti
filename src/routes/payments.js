// F-11 bayaran upload resit + kelulusan (S-08), F-13 resit (S-20). Bahagian admin.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { str, pageNum, isGuardError, UUID_RE, isDate, myToday, normPhone, normEmail, toSen, placeholders } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin, branchScope, assertBranch } from '../lib/session.js';
import { nextRef } from '../lib/counters.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';
import { validateItems, createPaymentStmts, finalizePayment, releaseStmts, labels, chargeLabel } from '../lib/billing.js';

const PER = 30;

/**
 * Cipta bayaran manual (upload bukti) untuk seorang pelajar. Dipanggil dari portal parent.
 * Bukti disimpan ke Drive dahulu; jika batch DB gagal, fail Drive diarkibkan.
 */
export async function createManualPayment(env, { studentId, b, ip }) {
  const ralat = {};
  const nama = str(b.payer_nama, { min: 3, max: 120, name: 'Nama pembayar' }); if (nama.error) ralat.payer_nama = nama.error;
  const tel = normPhone(b.payer_telefon); if (tel.error) ralat.payer_telefon = tel.error;
  const em = normEmail(b.payer_email); if (em.error) ralat.payer_email = em.error;
  const tarikh = String(b.tarikh_bayar || '');
  if (!isDate(tarikh) || tarikh > myToday()) ralat.tarikh_bayar = 'Tarikh bayaran tidak sah.';
  const catatan = str(b.catatan, { max: 300, name: 'Catatan' }); if (catatan.error) ralat.catatan = catatan.error;
  if (!b.bukti || !b.bukti.data_base64) ralat.bukti = 'Sila muat naik bukti bayaran.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila lengkapkan maklumat bayaran.', { ralat });
  const v = await validateItems(env, studentId, b.items);
  if (v.error) throw new HttpError(v.kod === 'MELEBIHI_BAKI' ? 409 : 400, v.kod || 'INPUT_TIDAK_SAH', v.error);
  const id = crypto.randomUUID();
  const f = await uploadToDrive(env, 'bukti', b.bukti);
  const rujukan = await nextRef(env, 'bayaran', 'PY', 6);
  const p = { id, rujukan, kaedah: 'manual', status: 'Menunggu Kelulusan', jumlah_sen: v.total, student_id: studentId, branch_id: v.branch_id,
    bukti_file_id: f.id, payer_nama: nama.value, payer_telefon: tel.value, payer_email: em.value, tarikh_bayar: tarikh, catatan: catatan.value || null,
    created_at: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') };
  try {
    await env.DB.batch([
      fileInsertStmt(env, f, id, null),
      ...createPaymentStmts(env, p, v.items),
      auditStmt(env, { tindakan: 'PARENT_UPLOAD_BAYARAN', entiti: 'payments', entiti_id: id, ringkasan: `${rujukan} RM${(v.total / 100).toFixed(2)}`, ip }),
    ]);
  } catch (e) {
    await discardDrive(env, f);
    if (isGuardError(e)) throw new HttpError(409, 'MELEBIHI_BAKI', 'Sebahagian bil sudah dibayar atau sedang diproses. Muat semula halaman.');
    throw e;
  }
  return { id, rujukan, jumlah_sen: v.total };
}

export async function listPayments(request, env) {
  const s = await requireAdmin(request, env);
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const where = []; const binds = [];
  if (branch) { where.push('p.branch_id = ?'); binds.push(branch); }
  const st = p.get('status');
  if (['Menunggu Bayaran', 'Menunggu Kelulusan', 'Diluluskan', 'Ditolak', 'Gagal', 'Dibatalkan'].includes(st)) { where.push('p.status = ?'); binds.push(st); }
  if (['manual', 'bayarcash'].includes(p.get('kaedah'))) { where.push('p.kaedah = ?'); binds.push(p.get('kaedah')); }
  const q = String(p.get('q') || '').trim().slice(0, 60);
  if (q) { where.push('(p.rujukan LIKE ? OR s.nama LIKE ? OR r.no_resit LIKE ?)'); binds.push(`%${q.toUpperCase()}%`, `%${q.toUpperCase()}%`, `%${q.toUpperCase()}%`); }
  // S-23 Rekod Transaksi (F-22): tarikh, jenis bil, keterangan, jumlah.
  const tarikh = "COALESCE(p.tarikh_bayar, substr(p.created_at, 1, 10))";
  if (isDate(p.get('dari'))) { where.push(`${tarikh} >= ?`); binds.push(p.get('dari')); }
  if (isDate(p.get('hingga'))) { where.push(`${tarikh} <= ?`); binds.push(p.get('hingga')); }
  if (['bulanan', 'tahunan', 'lain'].includes(p.get('jenis_bil'))) {
    where.push('EXISTS (SELECT 1 FROM payment_items pi JOIN charges c ON c.id = pi.charge_id WHERE pi.payment_id = p.id AND c.jenis = ?)'); binds.push(p.get('jenis_bil'));
  }
  const ket = String(p.get('keterangan') || '').trim().slice(0, 60);
  if (ket) { where.push('EXISTS (SELECT 1 FROM payment_items pi JOIN charges c ON c.id = pi.charge_id WHERE pi.payment_id = p.id AND c.tajuk LIKE ?)'); binds.push(`%${ket}%`); }
  const jumlah = p.get('jumlah') ? toSen(p.get('jumlah')) : null;
  if (jumlah) { where.push('p.jumlah_sen = ?'); binds.push(jumlah); }
  const page = pageNum(p.get('page'));
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const base = 'FROM payments p JOIN students s ON s.id = p.student_id JOIN branches b ON b.id = p.branch_id LEFT JOIN receipts r ON r.payment_id = p.id';
  const [t, r] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n ${base} ${w}`).bind(...binds),
    env.DB.prepare(`SELECT p.id, p.rujukan, p.kaedah, p.status, p.jumlah_sen, p.tarikh_bayar, p.created_at, p.payer_nama, p.bukti_file_id, s.nama AS pelajar, s.id AS student_id,
        b.nama AS branch_nama, r.no_resit ${base} ${w} ORDER BY CASE p.status WHEN 'Menunggu Kelulusan' THEN 0 ELSE 1 END, p.created_at DESC LIMIT ${PER} OFFSET ${(page - 1) * PER}`).bind(...binds),
  ]);
  // Keterangan: senarai bil dalam setiap bayaran (cth "Yuran Bulanan Januari 2026, Yuran Tahunan 2026").
  const ids = r.results.map((x) => x.id);
  const ket2 = {};
  if (ids.length) {
    const lb = await labels(env);
    const it = await env.DB.prepare(`SELECT pi.payment_id, c.jenis, c.sesi, c.bulan, c.tajuk FROM payment_items pi JOIN charges c ON c.id = pi.charge_id
      WHERE pi.payment_id IN (${placeholders(ids.length)}) ORDER BY c.sesi, c.jenis, c.bulan`).bind(...ids).all();
    for (const x of it.results) (ket2[x.payment_id] = ket2[x.payment_id] || []).push(chargeLabel(x, lb));
  }
  const items = r.results.map((x) => ({ ...x, keterangan: (ket2[x.id] || []).join(', ') }));
  return json({ ok: true, page, per_page: PER, total: t.results[0].n, items });
}

async function loadPayment(env, s, id) {
  if (!UUID_RE.test(id)) throw notFound('Bayaran tidak dijumpai.');
  const p = await env.DB.prepare(
    `SELECT p.*, s.nama AS pelajar, s.ic_no, b.nama AS branch_nama, r.no_resit, u.nama AS penyemak FROM payments p JOIN students s ON s.id = p.student_id
       JOIN branches b ON b.id = p.branch_id LEFT JOIN receipts r ON r.payment_id = p.id LEFT JOIN users u ON u.id = p.disemak_oleh WHERE p.id = ?`
  ).bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  assertBranch(s, p.branch_id, 'Bayaran');
  return p;
}

export async function paymentItems(env, id) {
  const r = await env.DB.prepare('SELECT pi.jumlah_sen, c.id AS charge_id, c.jenis, c.sesi, c.bulan, c.tajuk, c.jumlah_sen AS bil_sen FROM payment_items pi JOIN charges c ON c.id = pi.charge_id WHERE pi.payment_id = ?').bind(id).all();
  const lb = await labels(env);
  return r.results.map((x) => ({ ...x, label: chargeLabel(x, lb) }));
}

export async function getPayment(request, env, id) {
  const s = await requireAdmin(request, env);
  const p = await loadPayment(env, s, id);
  const { ic_no, ...rest } = p;
  return json({ ok: true, bayaran: rest, items: await paymentItems(env, id) });
}

/** POST /api/payments/:id/lulus: baki dikemaskini + resit dicipta dalam satu transaksi. */
export async function approvePayment(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'bayaran_sahkan' });
  await readJson(request);
  const p = await loadPayment(env, s, id);
  if (p.status !== 'Menunggu Kelulusan') throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  const stmts = await finalizePayment(env, id, 'Menunggu Kelulusan', { byUserId: s.user_id, ip: s.ip });
  try { await env.DB.batch(stmts); } catch (e) {
    if (isGuardError(e)) throw new HttpError(409, 'MELEBIHI_BAKI', 'Bil ini sudah dibayar melalui bayaran lain atau telah dibatalkan. Sila tolak bayaran ini.');
    throw e;
  }
  const r = await env.DB.prepare('SELECT no_resit FROM receipts WHERE payment_id = ?').bind(id).first();
  return json({ ok: true, no_resit: r && r.no_resit });
}

export async function rejectPayment(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'bayaran_sahkan' });
  const b = await readJson(request);
  const sebab = str(b.sebab, { min: 5, max: 300, name: 'Sebab' });
  if (sebab.error) throw bad('Sebab penolakan wajib (sekurang-kurangnya 5 aksara).');
  const p = await loadPayment(env, s, id);
  if (p.status !== 'Menunggu Kelulusan') throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  const r = await env.DB.batch([
    ...releaseStmts(env, { paymentId: id, fromStatus: 'Menunggu Kelulusan', toStatus: 'Ditolak', byUserId: s.user_id, sebab: sebab.value }),
    auditStmt(env, { user_id: s.user_id, tindakan: 'TOLAK_BAYARAN', entiti: 'payments', entiti_id: id, ringkasan: `${p.rujukan}: ${sebab.value}`, ip: s.ip }),
  ]);
  if (!r[0].meta.changes) throw new HttpError(409, 'SUDAH_DIPROSES', 'Bayaran ini sudah diproses.');
  return json({ ok: true });
}

export async function receiptView(env, paymentId) {
  const r = await env.DB.prepare('SELECT no_resit, snapshot_json, tarikh FROM receipts WHERE payment_id = ?').bind(paymentId).first();
  if (!r) throw notFound('Resit belum dikeluarkan. Resit hanya wujud selepas bayaran disahkan.');
  return { no_resit: r.no_resit, tarikh: r.tarikh, ...JSON.parse(r.snapshot_json) };
}

export async function getReceipt(request, env, id) {
  const s = await requireAdmin(request, env);
  await loadPayment(env, s, id);
  return json({ ok: true, resit: await receiptView(env, id) });
}

