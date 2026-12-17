// F-15 laporan (S-10) dan tugas berjadual harian (AFD s.7).
import { json, bad } from '../lib/http.js';
import { intOr, myYear, myMonth, nowIso, addMinutes, isDate, maskIc } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin, branchScope } from '../lib/session.js';
import { generateCharges, SQL_DIBAYAR, labels, chargeLabel } from '../lib/billing.js';
import { sweepStaleOnline } from './gateway.js';
import { drivePing, driveStatus } from '../lib/drive.js';
import { backupToDrive } from '../lib/backup.js';
import { getSettings } from '../lib/util.js';

const REPORTS = {
  kutipan: 'Kutipan (bayaran diluluskan)',
  tunggakan: 'Tunggakan setiap pelajar',
  bil: 'Senarai bil mengikut sesi',
  pelajar: 'Senarai pelajar dan waris',
  bayaran: 'Semua bayaran (semua status)',
};

export async function listReports(request, env) {
  await requireAdmin(request, env, { perm: 'laporan_export' });
  return json({ ok: true, items: Object.entries(REPORTS).map(([k, v]) => ({ kunci: k, nama: v })) });
}

export async function runReport(request, env, jenis) {
  const s = await requireAdmin(request, env, { perm: 'laporan_export' });
  if (!REPORTS[jenis]) throw bad('Laporan tidak wujud.');
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const sesi = intOr(p.get('sesi'), myYear());
  const dari = isDate(p.get('dari')) ? p.get('dari') : `${sesi}-01-01`;
  const hingga = isDate(p.get('hingga')) ? p.get('hingga') : `${sesi}-12-31`;
  const bw = (a) => (branch ? `AND ${a}.branch_id = ?` : '');
  const bb = branch ? [branch] : [];
  const rm = (sen) => Number((Number(sen || 0) / 100).toFixed(2));
  let columns; let rows;
  if (jenis === 'kutipan') {
    const r = await env.DB.prepare(
      `SELECT r.no_resit, r.tarikh, p.rujukan, p.kaedah, s.nama, b.nama AS cawangan, p.jumlah_sen, p.tarikh_bayar
         FROM payments p JOIN receipts r ON r.payment_id = p.id JOIN students s ON s.id = p.student_id JOIN branches b ON b.id = p.branch_id
        WHERE p.status = 'Diluluskan' AND r.tarikh BETWEEN ? AND ? ${bw('p')} ORDER BY r.tarikh, r.no_resit`
    ).bind(dari, hingga, ...bb).all();
    columns = ['No. Resit', 'Tarikh Resit', 'Rujukan', 'Kaedah', 'Pelajar', 'Cawangan', 'Jumlah (RM)', 'Tarikh Bayar'];
    rows = r.results.map((x) => [x.no_resit, x.tarikh, x.rujukan, x.kaedah === 'bayarcash' ? 'Online' : 'Upload resit', x.nama, x.cawangan, rm(x.jumlah_sen), x.tarikh_bayar]);
  } else if (jenis === 'tunggakan') {
    const r = await env.DB.prepare(
      `SELECT s.nama, s.status, b.nama AS cawangan, s.umur, COUNT(c.id) AS bil, SUM(c.jumlah_sen - ${SQL_DIBAYAR}) AS baki,
          (SELECT group_concat(g.telefon, ' / ') FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = s.id) AS telefon
         FROM charges c JOIN students s ON s.id = c.student_id JOIN branches b ON b.id = c.branch_id
        WHERE c.status = 'aktif' AND c.sesi = ? AND c.jumlah_sen > ${SQL_DIBAYAR} ${bw('c')}
        GROUP BY s.id ORDER BY b.nama, baki DESC`
    ).bind(sesi, ...bb).all();
    columns = ['Pelajar', 'Status', 'Cawangan', 'Umur', 'Bil Tertunggak', 'Baki (RM)', 'Telefon Waris'];
    rows = r.results.map((x) => [x.nama, x.status, x.cawangan, x.umur, x.bil, rm(x.baki), x.telefon || '']);
  } else if (jenis === 'bil') {
    const r = await env.DB.prepare(
      `SELECT s.nama, b.nama AS cawangan, c.jenis, c.sesi, c.bulan, c.tajuk, c.jumlah_sen, c.status, ${SQL_DIBAYAR} AS dibayar
         FROM charges c JOIN students s ON s.id = c.student_id JOIN branches b ON b.id = c.branch_id WHERE c.sesi = ? ${bw('c')}
        ORDER BY b.nama, s.nama, c.jenis, c.bulan`
    ).bind(sesi, ...bb).all();
    const lb = await labels(env);
    columns = ['Pelajar', 'Cawangan', 'Perkara', 'Status Bil', 'Jumlah (RM)', 'Dibayar (RM)', 'Baki (RM)'];
    rows = r.results.map((x) => [x.nama, x.cawangan, chargeLabel(x, lb), x.status, rm(x.jumlah_sen), rm(x.dibayar), rm(x.status === 'aktif' ? x.jumlah_sen - x.dibayar : 0)]);
  } else if (jenis === 'pelajar') {
    const r = await env.DB.prepare(
      `SELECT s.nama, s.ic_no, s.jantina, s.sesi, s.umur, s.kelas, s.status, b.nama AS cawangan, s.yuran_bulanan_sen, s.yuran_tahunan_sen, s.alamat,
          (SELECT group_concat(COALESCE(g.nama,'-') || ' (' || COALESCE(g.telefon,'-') || ')', '; ') FROM student_guardians sg JOIN guardians g ON g.id = sg.guardian_id WHERE sg.student_id = s.id) AS waris
         FROM students s JOIN branches b ON b.id = s.branch_id WHERE s.sesi = ? ${bw('s')} ORDER BY b.nama, s.nama`
    ).bind(sesi, ...bb).all();
    const penuh = p.get('ic_penuh') === '1' && s.role === 'superadmin';
    columns = ['Nama', 'IC', 'Jantina', 'Sesi', 'Umur', 'Kelas', 'Status', 'Cawangan', 'Yuran Bulanan (RM)', 'Yuran Tahunan (RM)', 'Alamat', 'Waris'];
    rows = r.results.map((x) => [x.nama, penuh ? x.ic_no || '' : maskIc(x.ic_no) || '', x.jantina || '', x.sesi, x.umur, x.kelas || '', x.status, x.cawangan,
      rm(x.yuran_bulanan_sen), rm(x.yuran_tahunan_sen), x.alamat || '', x.waris || '']);
  } else {
    const r = await env.DB.prepare(
      `SELECT p.rujukan, p.created_at, p.kaedah, p.status, s.nama, b.nama AS cawangan, p.jumlah_sen, p.sebab_tolak, rc.no_resit
         FROM payments p JOIN students s ON s.id = p.student_id JOIN branches b ON b.id = p.branch_id LEFT JOIN receipts rc ON rc.payment_id = p.id
        WHERE substr(p.created_at,1,10) BETWEEN ? AND ? ${bw('p')} ORDER BY p.created_at`
    ).bind(dari, hingga, ...bb).all();
    columns = ['Rujukan', 'Dicipta', 'Kaedah', 'Status', 'Pelajar', 'Cawangan', 'Jumlah (RM)', 'No. Resit', 'Sebab Tolak'];
    rows = r.results.map((x) => [x.rujukan, x.created_at, x.kaedah === 'bayarcash' ? 'Online' : 'Upload resit', x.status, x.nama, x.cawangan, rm(x.jumlah_sen), x.no_resit || '', x.sebab_tolak || '']);
  }
  await auditStmt(env, { user_id: s.user_id, tindakan: 'LAPORAN', entiti: 'reports', entiti_id: jenis, ringkasan: `${sesi} ${branch || 'semua'} ${rows.length} baris`, ip: s.ip }).run();
  return json({ ok: true, tajuk: REPORTS[jenis], sesi, dari, hingga, columns, rows });
}

/** Cron harian 01:17 waktu Malaysia. Setiap langkah berasingan supaya satu kegagalan tidak menghentikan yang lain. */
export async function runScheduled(env, now = new Date()) {
  const hasil = {};
  const sesi = myYear(now); const bulan = myMonth(now);
  // F-07: SuperAdmin boleh matikan bil automatik (Tetapan). Jana Sekarang masih boleh digunakan.
  const auto = (await getSettings(env, ['auto_bil_aktif'])).auto_bil_aktif;
  if (auto === '0') hasil.bil_bulanan = 'dimatikan';
  else {
    try {
      hasil.bil_bulanan = await generateCharges(env, { jenis: 'bulanan', sesi, bulan, userId: null });
      await env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('bil_auto_terakhir', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(`${nowIso()} ${sesi}/${bulan}: ${hasil.bil_bulanan} baharu`).run();
    } catch (e) { hasil.bil_ralat = String(e.message || e).slice(0, 200); }
  }
  try {
    const t = nowIso();
    hasil.sesi_dibuang = (await env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(t).run()).meta.changes;
    await env.DB.prepare('DELETE FROM login_attempts WHERE mula < ? AND (disekat_hingga IS NULL OR disekat_hingga < ?)').bind(addMinutes(-24 * 60), t).run();
  } catch (e) { hasil.sesi_ralat = String(e.message || e).slice(0, 200); }
  try { hasil.online = await sweepStaleOnline(env); } catch (e) { hasil.online_ralat = String(e.message || e).slice(0, 200); }
  // Guna token Drive setiap hari supaya tidak luput kerana tidak aktif; rekod status untuk amaran dashboard.
  const d = await driveStatus(env);
  if (d.tersambung) {
    let ping;
    try { await drivePing(env); ping = `OK ${nowIso()}`; } catch (e) { ping = `GAGAL ${nowIso()} ${String(e.message || e).slice(0, 120)}`; }
    await env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('drive_ping_terakhir', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(ping).run();
    hasil.drive = ping.startsWith('OK') ? 'ok' : 'gagal';
    const st = await getSettings(env, ['backup_terakhir']);
    if (ping.startsWith('OK') && (!st.backup_terakhir || Date.now() - Date.parse(st.backup_terakhir) >= 7 * 86400000 - 3600000)) {
      try { hasil.backup = (await backupToDrive(env, null)).nama; } catch (e) { hasil.backup_ralat = String(e.message || e).slice(0, 200); }
    }
  } else hasil.drive = 'tiada';
  await auditStmt(env, { tindakan: 'TUGAS_BERJADUAL', entiti: 'sistem', ringkasan: JSON.stringify(hasil) }).run();
  return hasil;
}
