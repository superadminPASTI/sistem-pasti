// Simpan fail ke Google Drive (Drive API) dan sediakan kenyataan INSERT files. Dikongsi /api/files, slip, lampiran.
import { bad, HttpError } from './http.js';
import { fromB64 } from './crypto.js';
import { nowIso } from './util.js';
import { FILE_RULES, JENIS_KAITAN, sniffMime, EXT, sanitizeFilename } from './filecheck.js';
import { driveUpload, driveDelete } from './drive.js';

/** Sahkan dan muat naik. Pulangkan { id, drive_file_id, jenis, mime, saiz, nama_asal }. */
export async function uploadToDrive(env, jenis, { nama_asal, data_base64 }) {
  const rule = FILE_RULES[jenis];
  if (!rule) throw bad('Jenis fail tidak sah.');
  let bytes;
  try { bytes = fromB64(String(data_base64 || '')); } catch { throw bad('Data fail tidak sah.'); }
  if (bytes.length === 0) throw bad('Fail kosong.');
  if (bytes.length > rule.max) throw new HttpError(413, 'FAIL_TERLALU_BESAR', `Fail terlalu besar (maks ${Math.round(rule.max / 1024)} KB).`);
  const mime = sniffMime(bytes);
  if (!mime || !rule.mimes.includes(mime)) throw new HttpError(415, 'JENIS_FAIL', 'Jenis fail tidak dibenarkan. Hanya JPEG, PNG atau PDF.');
  const id = crypto.randomUUID();
  const drive_file_id = await driveUpload(env, { jenis, filename: `${jenis}_${id}.${EXT[mime]}`, mime, dataB64: String(data_base64) });
  return { id, drive_file_id, jenis, mime, saiz: bytes.length, nama_asal: sanitizeFilename(nama_asal) };
}

export function fileInsertStmt(env, f, kaitan_id, userId) {
  return env.DB.prepare(
    'INSERT INTO files (id, drive_file_id, jenis, kaitan_jenis, kaitan_id, nama_asal, mime, saiz, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)'
  ).bind(f.id, f.drive_file_id, f.jenis, JENIS_KAITAN[f.jenis], kaitan_id, f.nama_asal, f.mime, f.saiz, userId, nowIso());
}

/** Buang fail Drive yang tidak jadi disimpan (contoh: transaksi DB gagal). */
export async function discardDrive(env, f) {
  try { await driveDelete(env, f.drive_file_id); } catch (e) { console.error('Gagal buang fail Drive yatim', e); }
}
