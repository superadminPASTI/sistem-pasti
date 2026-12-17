// Logik bil dan bayaran (BSD s.3): baki dikira, tidak disimpan.
// Baki = charges.jumlah_sen - jumlah payment_items yang bayarannya Diluluskan.
import { placeholders, guardStmt, myToday, myYear, BULAN, getSettings, chunk } from './util.js';
import { auditStmt } from './audit.js';

export const PENDING = ['Menunggu Bayaran', 'Menunggu Kelulusan'];
// UUID v4 dijana dalam SQL (untuk INSERT ... SELECT pukal).
export const SQL_UUID = "lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))),2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))),2) || '-' || lower(hex(randomblob(6)))";
// Tajuk tetap untuk bil sistem (label paparan diambil dari Tetapan, jadi tukar label tidak gandakan bil).
export const TAJUK = { bulanan: 'BULANAN', tahunan: 'TAHUNAN' };

export function chargeLabel(c, labels = {}) {
  if (c.jenis === 'bulanan') return `${labels.label_bulanan || 'Yuran Bulanan'} ${BULAN[c.bulan] || ''} ${c.sesi}`.trim();
  if (c.jenis === 'tahunan') return `${labels.label_tahunan || 'Yuran Tahunan'} ${c.sesi}`;
  return `${c.tajuk} (${c.sesi})`;
}

export async function labels(env) {
  return getSettings(env, ['label_bulanan', 'label_tahunan']);
}

/** Subquery jumlah dibayar/diproses untuk charge c. */
export const SQL_DIBAYAR = `(SELECT COALESCE(SUM(pi.jumlah_sen),0) FROM payment_items pi JOIN payments p ON p.id = pi.payment_id WHERE pi.charge_id = c.id AND p.status = 'Diluluskan')`;
export const SQL_PROSES = `(SELECT COALESCE(SUM(pi.jumlah_sen),0) FROM payment_items pi JOIN payments p ON p.id = pi.payment_id WHERE pi.charge_id = c.id AND p.status IN ('Menunggu Bayaran','Menunggu Kelulusan'))`;

/** Senarai bil seorang pelajar (pilihan: satu sesi) dengan dibayar, dalam_proses dan baki. */
export async function studentCharges(env, studentId, sesi = null) {
  const r = await env.DB.prepare(
    `SELECT c.id, c.jenis, c.sesi, c.bulan, c.tajuk, c.jumlah_sen, c.status, c.created_at, ${SQL_DIBAYAR} AS dibayar_sen, ${SQL_PROSES} AS proses_sen
       FROM charges c WHERE c.student_id = ? ${sesi ? 'AND c.sesi = ?' : ''}
      ORDER BY c.sesi DESC, CASE c.jenis WHEN 'tahunan' THEN 0 WHEN 'bulanan' THEN 1 ELSE 2 END, c.bulan, c.created_at`
  ).bind(...(sesi ? [studentId, sesi] : [studentId])).all();
  const lb = await labels(env);
  return r.results.map((c) => ({ ...c, label: chargeLabel(c, lb), baki_sen: c.status === 'aktif' ? c.jumlah_sen - c.dibayar_sen : 0 }));
}

/**
 * Sahkan item bayaran: [{charge_id, jumlah_sen}] untuk SEORANG pelajar.
 * Setiap item: bil aktif milik pelajar, 0 < jumlah <= baki - dalam proses (elak bayar dua kali serentak).
 */
export async function validateItems(env, studentId, items) {
  if (!Array.isArray(items) || !items.length) return { error: 'Pilih sekurang-kurangnya satu bil.' };
  if (items.length > 40) return { error: 'Terlalu banyak bil dalam satu bayaran (maks 40).' };
  const ids = [...new Set(items.map((i) => String(i.charge_id || '')))];
  if (ids.length !== items.length) return { error: 'Bil berulang dalam senarai.' };
  const r = await env.DB.prepare(
    `SELECT c.id, c.student_id, c.branch_id, c.status, c.jumlah_sen, c.jenis, c.sesi, c.bulan, c.tajuk, ${SQL_DIBAYAR} AS dibayar_sen, ${SQL_PROSES} AS proses_sen
       FROM charges c WHERE c.id IN (${placeholders(ids.length)})`
  ).bind(...ids).all();
  const map = new Map(r.results.map((c) => [c.id, c]));
  let total = 0;
  const out = [];
  for (const it of items) {
    const c = map.get(String(it.charge_id));
    if (!c || c.student_id !== studentId) return { error: 'Bil tidak dijumpai.' };
    if (c.status !== 'aktif') return { error: 'Bil telah dibatalkan.' };
    const amt = Number(it.jumlah_sen);
    if (!Number.isInteger(amt) || amt <= 0) return { error: 'Jumlah bayaran tidak sah.' };
    const avail = c.jumlah_sen - c.dibayar_sen - c.proses_sen;
    if (amt > avail) return { error: avail <= 0 ? 'Sebahagian bil sudah dibayar atau sedang diproses. Muat semula halaman.' : 'Jumlah melebihi baki bil.', kod: 'MELEBIHI_BAKI' };
    total += amt;
    out.push({ charge_id: c.id, jumlah_sen: amt, branch_id: c.branch_id });
  }
  const branches = new Set(out.map((x) => x.branch_id));
  if (branches.size !== 1) return { error: 'Bil dari cawangan berlainan tidak boleh dibayar bersama.' };
  return { items: out, total, branch_id: out[0].branch_id };
}

/** Guard: mana-mana bil (dalam senarai) akan terlebih bayar jika status dalam `statuses` dikira. */
function overpayGuard(env, chargeIds, statuses) {
  return guardStmt(env,
    `EXISTS (SELECT 1 FROM charges c WHERE c.id IN (${placeholders(chargeIds.length)}) AND (c.status != 'aktif' OR c.jumlah_sen <
       (SELECT COALESCE(SUM(pi.jumlah_sen),0) FROM payment_items pi JOIN payments p ON p.id = pi.payment_id
         WHERE pi.charge_id = c.id AND p.status IN (${statuses.map((x) => `'${x}'`).join(',')}))))`, chargeIds);
}

/** Kenyataan cipta bayaran + item. Guard memastikan tiada lebihan (termasuk bayaran lain yang sedang diproses). */
export function createPaymentStmts(env, p, items) {
  const stmts = [
    env.DB.prepare(
      `INSERT INTO payments (id, rujukan, kaedah, status, jumlah_sen, student_id, branch_id, bukti_file_id, payer_nama, payer_telefon, payer_email, tarikh_bayar, catatan, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(p.id, p.rujukan, p.kaedah, p.status, p.jumlah_sen, p.student_id, p.branch_id, p.bukti_file_id ?? null, p.payer_nama ?? null,
      p.payer_telefon ?? null, p.payer_email ?? null, p.tarikh_bayar ?? null, p.catatan ?? null, p.created_at),
  ];
  for (const it of items) {
    stmts.push(env.DB.prepare('INSERT INTO payment_items (payment_id, charge_id, jumlah_sen) VALUES (?,?,?)').bind(p.id, it.charge_id, it.jumlah_sen));
  }
  stmts.push(overpayGuard(env, items.map((i) => i.charge_id), ['Diluluskan', ...PENDING]));
  return stmts;
}

/** Bina snapshot resit (dibaca sebelum batch muktamad). */
export async function receiptSnapshot(env, paymentId) {
  const p = await env.DB.prepare(
    `SELECT p.*, s.nama AS s_nama, s.alamat AS s_alamat, s.umur AS s_umur, s.sesi AS s_sesi, s.kelas AS s_kelas, s.ic_no AS s_ic,
            b.nama AS b_nama, b.kod_resit, b.alamat AS b_alamat, b.telefon AS b_telefon
       FROM payments p JOIN students s ON s.id = p.student_id JOIN branches b ON b.id = p.branch_id WHERE p.id = ?`
  ).bind(paymentId).first();
  if (!p) return null;
  const items = await env.DB.prepare(
    'SELECT pi.jumlah_sen, c.jenis, c.sesi, c.bulan, c.tajuk, c.jumlah_sen AS penuh_sen FROM payment_items pi JOIN charges c ON c.id = pi.charge_id WHERE pi.payment_id = ? ORDER BY c.sesi, c.jenis, c.bulan'
  ).bind(paymentId).all();
  const st = await getSettings(env, ['nama_pusat', 'singkatan', 'footer', 'label_bulanan', 'label_tahunan', 'logo_file_id', 'alamat_pusat']);
  return {
    p,
    snapshot: {
      pusat: st.nama_pusat || 'PASTI',
      alamat_pusat: st.alamat_pusat || '',
      cawangan: { nama: p.b_nama, alamat: p.b_alamat || '', telefon: p.b_telefon || '' },
      pelajar: { nama: p.s_nama, alamat: p.s_alamat || '', umur: p.s_umur, sesi: p.s_sesi, kelas: p.s_kelas || '', ic_akhir: p.s_ic ? p.s_ic.slice(-4) : null },
      items: items.results.map((i) => ({ perkara: chargeLabel(i, st) + (i.jumlah_sen < i.penuh_sen ? ' (sebahagian)' : ''), jumlah_sen: i.jumlah_sen })),
      jumlah_sen: p.jumlah_sen,
      kaedah: p.kaedah === 'bayarcash' ? 'Bayaran Online (Bayarcash)' : 'Pindahan / Bukti Bayaran',
      rujukan: p.rujukan,
      tarikh_bayar: p.tarikh_bayar,
      pegawai: `Admin ${p.b_nama}`,
      footer: st.footer || '',
      logo_file_id: st.logo_file_id || null,
    },
  };
}

/**
 * Muktamadkan: status -> Diluluskan dan jana resit (nombor siri atomik per cawangan per tahun) dalam SATU batch.
 * Hanya berkesan jika status semasa = fromStatus (panggilan berulang tidak buat apa-apa). Guard menghalang terlebih bayar.
 */
export function finalizeStmts(env, { paymentId, fromStatus, branchId, kodResit, chargeIds, snapshot, byUserId, ip, tindakan = 'LULUS_BAYARAN', tarikhBayar = null }) {
  const tahun = myYear();
  const today = myToday();
  const counter = `resit:${branchId}`;
  const pending = 'EXISTS (SELECT 1 FROM payments WHERE id = ? AND status = ?)';
  const snap = { ...snapshot, tarikh_bayar: snapshot.tarikh_bayar || tarikhBayar || today };
  return [
    env.DB.prepare('INSERT OR IGNORE INTO counters (nama, tahun, nilai) VALUES (?, ?, 0)').bind(counter, tahun),
    env.DB.prepare(`UPDATE counters SET nilai = nilai + 1 WHERE nama = ? AND tahun = ? AND ${pending}`).bind(counter, tahun, paymentId, fromStatus),
    env.DB.prepare(
      `INSERT INTO receipts (id, no_resit, payment_id, snapshot_json, tarikh)
       SELECT ?, ? || '-' || ? || '-' || printf('%06d', (SELECT nilai FROM counters WHERE nama = ? AND tahun = ?)), p.id, ?, ?
         FROM payments p WHERE p.id = ? AND p.status = ?`
    ).bind(crypto.randomUUID(), kodResit, String(tahun), counter, tahun, JSON.stringify(snap), today, paymentId, fromStatus),
    env.DB.prepare(
      `UPDATE payments SET status = 'Diluluskan', disemak_oleh = ?, disemak_pada = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
         tarikh_bayar = COALESCE(tarikh_bayar, ?, ?) WHERE id = ? AND status = ?`
    ).bind(byUserId, tarikhBayar, today, paymentId, fromStatus),
    overpayGuard(env, chargeIds, ['Diluluskan']),
    auditStmt(env, { user_id: byUserId === 'SISTEM' ? null : byUserId, tindakan, entiti: 'payments', entiti_id: paymentId, ringkasan: `dari ${fromStatus}`, ip }),
  ];
}

export async function finalizePayment(env, paymentId, fromStatus, opts) {
  const snap = await receiptSnapshot(env, paymentId);
  const ch = await env.DB.prepare('SELECT charge_id FROM payment_items WHERE payment_id = ?').bind(paymentId).all();
  return finalizeStmts(env, { paymentId, fromStatus, branchId: snap.p.branch_id, kodResit: snap.p.kod_resit, chargeIds: ch.results.map((x) => x.charge_id), snapshot: snap.snapshot, ...opts });
}

/** Tetapkan status akhir (Ditolak/Gagal/Dibatalkan). Item kekal untuk sejarah tetapi tidak lagi dikira. */
export function releaseStmts(env, { paymentId, fromStatus, toStatus, byUserId = null, sebab = null }) {
  return [
    env.DB.prepare(
      `UPDATE payments SET status = ?, sebab_tolak = COALESCE(?, sebab_tolak), disemak_oleh = COALESCE(?, disemak_oleh),
         disemak_pada = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ? AND status = ?`
    ).bind(toStatus, sebab, byUserId, paymentId, fromStatus),
  ];
}

/**
 * Jana bil bulanan/tahunan secara idempotent (UNIQUE + INSERT OR IGNORE). Hanya pelajar aktif bagi sesi itu,
 * dengan yuran > 0. Pulangkan bilangan bil baharu.
 */
export async function generateCharges(env, { jenis, sesi, bulan = 0, branchId = null, userId = null }) {
  const col = jenis === 'bulanan' ? 'yuran_bulanan_sen' : 'yuran_tahunan_sen';
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO charges (id, student_id, branch_id, jenis, sesi, bulan, tajuk, jumlah_sen, dicipta_oleh)
     SELECT ${SQL_UUID}, s.id, s.branch_id, ?, ?, ?, ?, s.${col}, ?
       FROM students s WHERE s.status = 'aktif' AND s.sesi = ? AND s.${col} > 0 ${branchId ? 'AND s.branch_id = ?' : ''}`
  ).bind(jenis, sesi, jenis === 'bulanan' ? bulan : 0, TAJUK[jenis], userId, sesi, ...(branchId ? [branchId] : [])).run();
  return r.meta.changes || 0;
}

/** Ringkasan tunggakan (aktif sahaja) untuk satu set pelajar. */
export async function arrearsFor(env, studentIds) {
  const out = {};
  for (const ids of chunk(studentIds, 90)) {
    const r = await env.DB.prepare(
      `SELECT c.student_id, SUM(c.jumlah_sen - ${SQL_DIBAYAR}) AS baki_sen, COUNT(*) AS bil
         FROM charges c WHERE c.status = 'aktif' AND c.student_id IN (${placeholders(ids.length)}) AND c.jumlah_sen > ${SQL_DIBAYAR}
        GROUP BY c.student_id`
    ).bind(...ids).all();
    for (const x of r.results) out[x.student_id] = { baki_sen: x.baki_sen, bil: x.bil };
  }
  return out;
}
