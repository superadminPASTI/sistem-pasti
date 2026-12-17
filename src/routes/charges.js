// F-07 bil automatik, F-08 yuran lain-lain (S-07), F-14 matrix (S-09) dan dashboard (S-02).
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { str, toSen, intOr, myYear, myMonth, BULAN, placeholders, chunk, getSettings, UUID_RE } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin, branchScope, assertBranch, can } from '../lib/session.js';
import { generateCharges, SQL_DIBAYAR, SQL_PROSES, SQL_UUID, chargeLabel, labels } from '../lib/billing.js';
import { driveStatus } from '../lib/drive.js';

/** POST /api/charges/jana { jenis: bulanan|tahunan, sesi, bulan?, branch_id? } (idempotent). */
export async function generate(request, env) {
  const s = await requireAdmin(request, env, { perm: 'bil_jana' });
  const b = await readJson(request);
  const jenis = b.jenis === 'tahunan' ? 'tahunan' : b.jenis === 'bulanan' ? 'bulanan' : null;
  if (!jenis) throw bad('Jenis bil tidak sah.');
  const sesi = intOr(b.sesi, 0);
  if (sesi < 2020 || sesi > 2100) throw bad('Sesi tidak sah.');
  const bulan = jenis === 'bulanan' ? intOr(b.bulan, 0) : 0;
  if (jenis === 'bulanan' && (bulan < 1 || bulan > 12)) throw bad('Bulan tidak sah.');
  const branch = branchScope(s, b.branch_id || null);
  const n = await generateCharges(env, { jenis, sesi, bulan, branchId: branch, userId: s.user_id });
  await auditStmt(env, { user_id: s.user_id, tindakan: 'JANA_BIL', entiti: 'charges', ringkasan: `${jenis} ${sesi}${bulan ? '/' + bulan : ''} ${branch || 'semua'}: ${n} baharu`, ip: s.ip }).run();
  return json({ ok: true, baharu: n });
}

/**
 * POST /api/charges/lain { tajuk, jumlah, sesi, sasaran: pelajar|kelas|umur|cawangan, student_id?, kelas?, umur?, branch_id? }
 * Tajuk + sesi unik setiap pelajar (cipta dua kali tidak gandakan).
 */
export async function createOther(request, env) {
  const s = await requireAdmin(request, env, { perm: 'yuran_lain' });
  const b = await readJson(request);
  const ralat = {};
  const tajuk = str(b.tajuk, { min: 3, max: 80, name: 'Tajuk' }); if (tajuk.error) ralat.tajuk = tajuk.error;
  if (['BULANAN', 'TAHUNAN'].includes(String(tajuk.value || '').toUpperCase())) ralat.tajuk = 'Tajuk ini dikhaskan untuk bil sistem.';
  const jumlah = toSen(b.jumlah); if (!jumlah) ralat.jumlah = 'Jumlah tidak sah.';
  const sesi = intOr(b.sesi, myYear()); if (sesi < 2020 || sesi > 2100) ralat.sesi = 'Sesi tidak sah.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak maklumat yuran.', { ralat });
  const where = ["s.status = 'aktif'"]; const binds = [];
  let ringkas;
  if (b.sasaran === 'pelajar') {
    const st = await env.DB.prepare('SELECT id, branch_id, nama FROM students WHERE id = ?').bind(String(b.student_id || '')).first();
    if (!st) throw notFound('Pelajar tidak dijumpai.');
    assertBranch(s, st.branch_id, 'Pelajar');
    where.length = 0; where.push('s.id = ?'); binds.push(st.id); ringkas = st.nama;
  } else {
    const branch = branchScope(s, b.branch_id || null);
    if (!branch) throw bad('Pilih cawangan.');
    where.push('s.branch_id = ?', 's.sesi = ?'); binds.push(branch, sesi);
    if (b.sasaran === 'kelas') { const k = str(b.kelas, { min: 1, max: 40 }); if (k.error) throw bad('Pilih kelas.'); where.push('s.kelas = ?'); binds.push(k.value); ringkas = `kelas ${k.value}`; }
    else if (b.sasaran === 'umur') { const u = intOr(b.umur, 0); if (u < 2 || u > 12) throw bad('Pilih umur.'); where.push('s.umur = ?'); binds.push(u); ringkas = `umur ${u}`; }
    else if (b.sasaran === 'cawangan') ringkas = 'seluruh cawangan';
    else throw bad('Sasaran tidak sah.');
  }
  const r = await env.DB.prepare(
    `INSERT OR IGNORE INTO charges (id, student_id, branch_id, jenis, sesi, bulan, tajuk, jumlah_sen, dicipta_oleh)
     SELECT ${SQL_UUID}, s.id, s.branch_id, 'lain', ?, 0, ?, ?, ? FROM students s WHERE ${where.join(' AND ')}`
  ).bind(sesi, tajuk.value, jumlah, s.user_id, ...binds).run();
  const n = r.meta.changes || 0;
  await auditStmt(env, { user_id: s.user_id, tindakan: 'YURAN_LAIN', entiti: 'charges', ringkasan: `${tajuk.value} RM${(jumlah / 100).toFixed(2)} ${sesi} -> ${ringkas}: ${n} bil`, ip: s.ip }).run();
  return json({ ok: true, baharu: n });
}

/** GET /api/charges?sesi&branch_id&jenis&bulan&tajuk: senarai bil dengan status bayaran. */
export async function listCharges(request, env) {
  const s = await requireAdmin(request, env);
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const sesi = intOr(p.get('sesi'), myYear());
  const where = ['c.sesi = ?']; const binds = [sesi];
  if (branch) { where.push('c.branch_id = ?'); binds.push(branch); }
  if (['bulanan', 'tahunan', 'lain'].includes(p.get('jenis'))) { where.push('c.jenis = ?'); binds.push(p.get('jenis')); }
  if (p.get('bulan')) { where.push('c.bulan = ?'); binds.push(intOr(p.get('bulan'), 0)); }
  if (p.get('tajuk')) { where.push('c.tajuk = ?'); binds.push(String(p.get('tajuk')).slice(0, 80)); }
  const r = await env.DB.prepare(
    `SELECT c.id, c.student_id, s.nama, c.jenis, c.sesi, c.bulan, c.tajuk, c.jumlah_sen, c.status, ${SQL_DIBAYAR} AS dibayar_sen, ${SQL_PROSES} AS proses_sen, b.nama AS branch_nama
       FROM charges c JOIN students s ON s.id = c.student_id JOIN branches b ON b.id = c.branch_id WHERE ${where.join(' AND ')}
      ORDER BY b.nama, s.nama, c.jenis, c.bulan LIMIT 3000`
  ).bind(...binds).all();
  const lb = await labels(env);
  // Ringkasan kumpulan (jenis/bulan/tajuk) untuk paparan S-07.
  const kump = new Map();
  for (const c of r.results) {
    const k = `${c.jenis}|${c.bulan}|${c.tajuk}`;
    const g = kump.get(k) || { jenis: c.jenis, bulan: c.bulan, tajuk: c.tajuk, label: chargeLabel(c, lb), bil: 0, jumlah_sen: 0, dibayar_sen: 0, dibatalkan: 0 };
    if (c.status === 'aktif') { g.bil++; g.jumlah_sen += c.jumlah_sen; g.dibayar_sen += c.dibayar_sen; } else g.dibatalkan++;
    kump.set(k, g);
  }
  return json({ ok: true, sesi, kumpulan: [...kump.values()], items: r.results.map((c) => ({ ...c, label: chargeLabel(c, lb) })) });
}

/** POST /api/charges/:id/batal { sebab }: hanya jika tiada bayaran diluluskan/diproses. */
export async function cancelCharge(request, env, id) {
  const s = await requireAdmin(request, env, { perm: 'bil_batal' });
  if (!UUID_RE.test(id)) throw notFound('Bil tidak dijumpai.');
  const b = await readJson(request);
  const sebab = str(b.sebab, { min: 3, max: 200, name: 'Sebab' });
  if (sebab.error) throw bad(sebab.error);
  const c = await env.DB.prepare(`SELECT c.*, ${SQL_DIBAYAR} AS dibayar_sen, ${SQL_PROSES} AS proses_sen FROM charges c WHERE c.id = ?`).bind(id).first();
  if (!c) throw notFound('Bil tidak dijumpai.');
  assertBranch(s, c.branch_id, 'Bil');
  if (c.status !== 'aktif') throw bad('Bil sudah dibatalkan.');
  if (c.dibayar_sen > 0 || c.proses_sen > 0) throw new HttpError(409, 'ADA_BAYARAN', 'Bil ini sudah ada bayaran. Tidak boleh dibatalkan.');
  await env.DB.batch([
    env.DB.prepare("UPDATE charges SET status = 'dibatalkan' WHERE id = ? AND status = 'aktif'").bind(id),
    auditStmt(env, { user_id: s.user_id, tindakan: 'BATAL_BIL', entiti: 'charges', entiti_id: id, ringkasan: `${c.jenis} ${c.sesi}/${c.bulan} ${c.tajuk}: ${sebab.value}`, ip: s.ip }),
  ]);
  return json({ ok: true });
}

/**
 * GET /api/matrix?sesi&branch_id: status 12 bulan + tahunan + lain-lain bagi setiap pelajar (ikut sesi).
 * Status sel: selesai | separa | proses | belum | tiada | batal.
 */
export async function matrix(request, env) {
  const s = await requireAdmin(request, env, { perm: 'matrix_lihat' });
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const sesi = intOr(p.get('sesi'), myYear());
  const studentsQ = await env.DB.prepare(
    `SELECT s.id, s.nama, s.umur, s.kelas, s.status, b.nama AS branch_nama FROM students s JOIN branches b ON b.id = s.branch_id
      WHERE (s.sesi = ? OR EXISTS (SELECT 1 FROM charges c WHERE c.student_id = s.id AND c.sesi = ?)) ${branch ? 'AND s.branch_id = ?' : ''}
      ORDER BY b.nama, s.nama`
  ).bind(sesi, sesi, ...(branch ? [branch] : [])).all();
  const students = studentsQ.results;
  const cells = new Map();
  for (const ids of chunk(students.map((x) => x.id), 90)) {
    const r = await env.DB.prepare(
      `SELECT c.student_id, c.jenis, c.bulan, c.tajuk, c.jumlah_sen, c.status, ${SQL_DIBAYAR} AS dibayar_sen, ${SQL_PROSES} AS proses_sen
         FROM charges c WHERE c.sesi = ? AND c.student_id IN (${placeholders(ids.length)})`
    ).bind(sesi, ...ids).all();
    for (const c of r.results) {
      const st = c.status !== 'aktif' ? 'batal' : c.dibayar_sen >= c.jumlah_sen ? 'selesai' : c.proses_sen > 0 ? 'proses' : c.dibayar_sen > 0 ? 'separa' : 'belum';
      const m = cells.get(c.student_id) || { bulan: {}, tahunan: null, lain: [], baki_sen: 0 };
      const cell = { status: st, jumlah_sen: c.jumlah_sen, dibayar_sen: c.dibayar_sen };
      if (c.jenis === 'bulanan') m.bulan[c.bulan] = cell;
      else if (c.jenis === 'tahunan') m.tahunan = cell;
      else m.lain.push({ ...cell, tajuk: c.tajuk });
      if (c.status === 'aktif') m.baki_sen += c.jumlah_sen - c.dibayar_sen;
      cells.set(c.student_id, m);
    }
  }
  return json({ ok: true, sesi, rows: students.map((x) => ({ ...x, ...(cells.get(x.id) || { bulan: {}, tahunan: null, lain: [], baki_sen: 0 }) })) });
}

/** GET /api/dashboard?sesi&branch_id */
export async function dashboard(request, env) {
  const s = await requireAdmin(request, env);
  const p = new URL(request.url).searchParams;
  const branch = branchScope(s, p.get('branch_id'));
  const sesi = intOr(p.get('sesi'), myYear());
  const bw = branch ? 'AND x.branch_id = ?' : '';
  const bb = branch ? [branch] : [];
  const [pel, bil, kutipan, pending, bulanan] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n, SUM(x.status = 'aktif') AS aktif FROM students x WHERE x.sesi = ? ${bw}`).bind(sesi, ...bb),
    env.DB.prepare(`SELECT COALESCE(SUM(c.jumlah_sen),0) AS dibil, COALESCE(SUM(${SQL_DIBAYAR}),0) AS dibayar FROM charges c WHERE c.status = 'aktif' AND c.sesi = ? ${branch ? 'AND c.branch_id = ?' : ''}`).bind(sesi, ...bb),
    env.DB.prepare(`SELECT COALESCE(SUM(x.jumlah_sen),0) AS jumlah, COUNT(*) AS bil FROM payments x WHERE x.status = 'Diluluskan' AND substr(x.disemak_pada,1,4) = ? ${bw}`).bind(String(sesi), ...bb),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM payments x WHERE x.status = 'Menunggu Kelulusan' ${bw}`).bind(...bb),
    env.DB.prepare(`SELECT CAST(substr(x.disemak_pada,6,2) AS INTEGER) AS bulan, SUM(x.jumlah_sen) AS jumlah FROM payments x
      WHERE x.status = 'Diluluskan' AND substr(x.disemak_pada,1,4) = ? ${bw} GROUP BY bulan ORDER BY bulan`).bind(String(sesi), ...bb),
  ]);
  const out = {
    sesi, bulan_semasa: myMonth(),
    pelajar: pel.results[0].n, pelajar_aktif: pel.results[0].aktif || 0,
    dibil_sen: bil.results[0].dibil, dibayar_sen: bil.results[0].dibayar, tunggakan_sen: bil.results[0].dibil - bil.results[0].dibayar,
    kutipan_sen: kutipan.results[0].jumlah, bil_bayaran: kutipan.results[0].bil,
    menunggu_kelulusan: pending.results[0].n,
    kutipan_bulanan: Array.from({ length: 12 }, (_, i) => ({ bulan: i + 1, label: BULAN[i + 1], jumlah_sen: (bulanan.results.find((x) => x.bulan === i + 1) || {}).jumlah || 0 })),
    amaran: [],
  };
  // Amaran sistem (SuperAdmin): Drive terputus, backup lama, bank belum diisi.
  if (s.role === 'superadmin') {
    const st = await getSettings(env, ['backup_terakhir', 'drive_ping_terakhir', 'bank_akaun']);
    const d = await driveStatus(env);
    if (!d.tersambung) out.amaran.push({ jenis: 'drive', mesej: 'Google Drive belum disambung. Gambar, bukti bayaran dan backup tidak boleh disimpan.' });
    else if (st.drive_ping_terakhir && st.drive_ping_terakhir.startsWith('GAGAL')) out.amaran.push({ jenis: 'drive', mesej: `Semakan Drive terakhir gagal: ${st.drive_ping_terakhir}. Sambung semula di Tetapan.` });
    if (!st.backup_terakhir || Date.now() - Date.parse(st.backup_terakhir) > 8 * 86400000) out.amaran.push({ jenis: 'backup', mesej: 'Backup mingguan ke Drive belum berjalan dalam 8 hari.' });
    if (!st.bank_akaun) out.amaran.push({ jenis: 'bank', mesej: 'Maklumat bank belum diisi di Tetapan. Parent tidak nampak akaun untuk pindahan.' });
  }
  out.boleh = { jana: await can(env, s, 'bil_jana'), sahkan: await can(env, s, 'bayaran_sahkan') };
  return json({ ok: true, ...out });
}
