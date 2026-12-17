// Backup mingguan D1 -> folder Drive "Backup" (TRD ketahanan 3 tahun; D1 percuma hanya pulih 7 hari).
// Format JSON; tukar kepada SQL dengan `node tools/restore.mjs backup.json > restore.sql` (lihat docs/DEPLOY.md).
import { nowIso, getSettings } from './util.js';
import { toB64 } from './crypto.js';
import { driveUpload } from './drive.js';
import { auditStmt } from './audit.js';

// Turutan ikut kebergantungan (foreign key) supaya restore boleh dijalankan terus.
export const BACKUP_TABLES = ['branches', 'users', 'permissions', 'teachers', 'students', 'guardians', 'student_guardians', 'charges',
  'payments', 'payment_items', 'receipts', 'counters', 'gateway_events', 'files', 'settings', 'consents', 'import_batches', 'audit_log'];
const SECRET_SETTINGS = ['drive_token_enc'];

export async function buildBackup(env) {
  const tables = {};
  for (const t of BACKUP_TABLES) {
    let rows = [];
    let offset = 0;
    // Baca berperingkat supaya respons D1 tidak terlalu besar.
    for (;;) {
      const r = await env.DB.prepare(`SELECT * FROM ${t} LIMIT 2000 OFFSET ${offset}`).all();
      rows = rows.concat(r.results);
      if (r.results.length < 2000) break;
      offset += 2000;
    }
    if (t === 'settings') rows = rows.filter((x) => !SECRET_SETTINGS.includes(x.kunci));
    tables[t] = rows;
  }
  return { format: 'sistem-pasti-backup', versi: 1, masa: nowIso(), tables };
}

/** Backup ke Drive. Pulangkan { id, nama, saiz }. */
export async function backupToDrive(env, userId = null) {
  const data = await buildBackup(env);
  const text = JSON.stringify(data);
  const bytes = new TextEncoder().encode(text);
  const st = await getSettings(env, ['singkatan']);
  const nama = `backup_${(st.singkatan || 'pasti').replace(/[^A-Za-z0-9]/g, '')}_${data.masa.slice(0, 10)}_${data.masa.slice(11, 19).replace(/:/g, '')}.json`;
  const driveId = await driveUpload(env, { jenis: 'backup', filename: nama, mime: 'application/json', dataB64: toB64(bytes) });
  const id = crypto.randomUUID();
  const ringkas = Object.entries(data.tables).map(([k, v]) => `${k}:${v.length}`).join(' ');
  await env.DB.batch([
    env.DB.prepare("INSERT INTO files (id, drive_file_id, jenis, kaitan_jenis, kaitan_id, nama_asal, mime, saiz, uploaded_by) VALUES (?, ?, 'backup', 'sistem', NULL, ?, 'application/json', ?, ?)")
      .bind(id, driveId, nama, bytes.length, userId),
    env.DB.prepare("INSERT INTO settings (kunci, nilai) VALUES ('backup_terakhir', ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai").bind(data.masa),
    auditStmt(env, { user_id: userId, tindakan: 'BACKUP_DRIVE', entiti: 'files', entiti_id: id, ringkasan: `${nama} ${bytes.length}B ${ringkas}`.slice(0, 500) }),
  ]);
  return { id, nama, saiz: bytes.length };
}
