// F-16 tetapan template (S-13), aset logo/QR, backup manual, status sistem.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { str, getSettings, normEmail, intOr } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin } from '../lib/session.js';
import { uploadToDrive, fileInsertStmt, discardDrive } from '../lib/storage.js';
import { driveDownload, driveDelete, driveStatus } from '../lib/drive.js';
import { fromB64 } from '../lib/crypto.js';
import { sniffMime } from '../lib/filecheck.js';
import { backupToDrive, buildBackup } from '../lib/backup.js';
import { bayarcashReady } from '../lib/bayarcash.js';

// Kunci yang boleh diubah dari S-13, dengan had panjang.
const EDITABLE = {
  nama_sistem: 80, nama_pusat: 120, singkatan: 30, alamat_pusat: 300, footer: 300, label_tahunan: 40, label_bulanan: 40,
  bank_nama: 80, bank_akaun: 40, bank_pemegang: 120, warna_utama: 7, emel_hubungan: 120, telefon_hubungan: 30, wa_templat: 600, auto_bil_aktif: 1,
};
const PUBLIC = ['nama_sistem', 'nama_pusat', 'singkatan', 'alamat_pusat', 'footer', 'label_tahunan', 'label_bulanan', 'bank_nama', 'bank_akaun',
  'bank_pemegang', 'qr_file_id', 'logo_file_id', 'warna_utama', 'emel_hubungan', 'telefon_hubungan', 'versi_notis_privasi'];

export async function getAllSettings(request, env) {
  await requireAdmin(request, env, { superOnly: true });
  const st = await getSettings(env, [...Object.keys(EDITABLE), 'qr_file_id', 'logo_file_id', 'versi_notis_privasi', 'backup_terakhir', 'drive_ping_terakhir', 'bil_auto_terakhir']);
  return json({ ok: true, tetapan: st, drive: await driveStatus(env), bayarcash: { sedia: bayarcashReady(env), mod: env.BAYARCASH_ENV || null } });
}

export async function putSettings(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const b = await readJson(request);
  const ralat = {};
  const stmts = [];
  const ubah = [];
  for (const [k, max] of Object.entries(EDITABLE)) {
    if (!(k in b)) continue;
    const v = str(b[k], { max, name: k });
    if (v.error) { ralat[k] = v.error; continue; }
    if (k === 'warna_utama' && v.value && !/^#[0-9a-fA-F]{6}$/.test(v.value)) { ralat[k] = 'Warna mesti format #RRGGBB.'; continue; }
    if (k === 'emel_hubungan' && normEmail(v.value).error) { ralat[k] = 'Emel tidak sah.'; continue; }
    if (['nama_pusat', 'singkatan', 'nama_sistem'].includes(k) && !v.value) { ralat[k] = 'Wajib diisi.'; continue; }
    if (k === 'auto_bil_aktif' && !['0', '1'].includes(v.value)) { ralat[k] = 'Nilai 0 atau 1.'; continue; }
    stmts.push(env.DB.prepare('INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').bind(k, v.value));
    ubah.push(k);
  }
  if (b.naik_versi_notis === true) {
    stmts.push(env.DB.prepare("UPDATE settings SET nilai = CAST(CAST(nilai AS INTEGER) + 1 AS TEXT) WHERE kunci = 'versi_notis_privasi'"));
    ubah.push('versi_notis_privasi');
  }
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila semak tetapan.', { ralat });
  if (stmts.length) {
    stmts.push(auditStmt(env, { user_id: s.user_id, tindakan: 'UBAH_TETAPAN', entiti: 'settings', ringkasan: ubah.join(', '), ip: s.ip }));
    await env.DB.batch(stmts);
  }
  return json({ ok: true });
}

/** GET /api/settings/awam: tetapan untuk portal parent (tiada sesi). */
export async function publicSettings(request, env) {
  const st = await getSettings(env, PUBLIC);
  return json({ ok: true, tetapan: { ...st, ada_qr: !!st.qr_file_id, ada_logo: !!st.logo_file_id, qr_file_id: undefined, logo_file_id: undefined },
    online: bayarcashReady(env) });
}

/** POST /api/settings/aset { jenis: logo|qr, nama_asal, data_base64 } */
export async function uploadAsset(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const b = await readJson(request, 600 * 1024);
  const jenis = b.jenis === 'qr' ? 'qr' : b.jenis === 'logo' ? 'logo' : null;
  if (!jenis) throw bad('Jenis aset tidak sah.');
  const key = `${jenis}_file_id`;
  const old = (await getSettings(env, [key]))[key];
  const f = await uploadToDrive(env, 'aset', b);
  try {
    await env.DB.batch([
      fileInsertStmt(env, f, jenis, s.user_id),
      env.DB.prepare('INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').bind(key, f.id),
      auditStmt(env, { user_id: s.user_id, tindakan: 'MUAT_NAIK_ASET', entiti: 'settings', entiti_id: f.id, ringkasan: `${jenis} ${f.saiz}B`, ip: s.ip }),
    ]);
  } catch (e) { await discardDrive(env, f); throw e; }
  if (old) {
    const of = await env.DB.prepare('SELECT drive_file_id FROM files WHERE id = ?').bind(old).first();
    if (of) { try { await driveDelete(env, of.drive_file_id); await env.DB.prepare('DELETE FROM files WHERE id = ?').bind(old).run(); } catch (e) { console.error('arkib aset lama gagal', e); } }
  }
  return json({ ok: true, id: f.id }, 201);
}

/** GET /api/aset/logo | /api/aset/qr: awam (logo pada resit/portal, QR untuk bayaran). */
/** POST /api/settings/aset/:jenis/buang (F-16): buang logo atau QR; fail dalam Drive dipadam. */
export async function removeAsset(request, env, jenis) {
  const s = await requireAdmin(request, env, { superOnly: true });
  await readJson(request);
  const key = `${jenis}_file_id`;
  const id = (await getSettings(env, [key]))[key];
  if (!id) throw notFound('Tiada aset untuk dibuang.');
  const f = await env.DB.prepare('SELECT id, drive_file_id FROM files WHERE id = ?').bind(id).first();
  await env.DB.batch([
    env.DB.prepare("UPDATE settings SET nilai = '' WHERE kunci = ?").bind(key),
    ...(f ? [env.DB.prepare('DELETE FROM files WHERE id = ?').bind(f.id)] : []),
    auditStmt(env, { user_id: s.user_id, tindakan: 'BUANG_ASET', entiti: 'settings', entiti_id: id, ringkasan: jenis, ip: s.ip }),
  ]);
  if (f) { try { await driveDelete(env, f.drive_file_id); } catch (e) { console.error('padam aset Drive gagal', e); } }
  return json({ ok: true });
}

export async function getAsset(request, env, jenis) {
  const key = `${jenis}_file_id`;
  const id = (await getSettings(env, [key]))[key];
  if (!id) throw notFound('Tiada aset.');
  const f = await env.DB.prepare("SELECT drive_file_id FROM files WHERE id = ? AND jenis = 'aset'").bind(id).first();
  if (!f) throw notFound('Tiada aset.');
  const { dataB64 } = await driveDownload(env, f.drive_file_id);
  const bytes = fromB64(dataB64);
  const mime = sniffMime(bytes);
  if (!mime || mime === 'application/pdf') throw notFound('Tiada aset.');
  return new Response(bytes, { headers: { 'Content-Type': mime, 'Cache-Control': 'public, max-age=600', 'Content-Disposition': `inline; filename="${jenis}"` } });
}

export async function backupNow(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  await readJson(request);
  const r = await backupToDrive(env, s.user_id);
  return json({ ok: true, ...r });
}

/** GET /api/backup/muat-turun: salinan JSON terus ke komputer SuperAdmin. */
export async function backupDownload(request, env) {
  const s = await requireAdmin(request, env, { superOnly: true });
  const data = await buildBackup(env);
  await auditStmt(env, { user_id: s.user_id, tindakan: 'MUAT_TURUN_BACKUP', entiti: 'sistem', ip: s.ip }).run();
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="backup_${data.masa.slice(0, 10)}.json"` } });
}

export async function listBackups(request, env) {
  await requireAdmin(request, env, { superOnly: true });
  const lim = Math.min(50, intOr(new URL(request.url).searchParams.get('had'), 20));
  const r = await env.DB.prepare("SELECT id, nama_asal, saiz, created_at FROM files WHERE jenis = 'backup' ORDER BY created_at DESC LIMIT ?").bind(lim).all();
  return json({ ok: true, items: r.results });
}
