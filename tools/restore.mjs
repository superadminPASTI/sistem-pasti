#!/usr/bin/env node
// Tukar fail backup JSON (dari Drive folder "Backup" atau Tetapan > Muat turun backup) kepada SQL untuk D1.
// Guna:  node tools/restore.mjs backup_XXX.json > restore.sql
// Kemudian pada database D1 BAHARU yang kosong: jalankan db/schema.sql, kemudian restore.sql
// (konsol D1, atau: npx wrangler d1 execute <nama-db> --remote --file restore.sql). Lihat docs/DEPLOY.md bahagian G.
import { readFileSync } from 'node:fs';

const ORDER = ['branches', 'users', 'permissions', 'teachers', 'students', 'guardians', 'student_guardians', 'charges',
  'payments', 'payment_items', 'receipts', 'counters', 'gateway_events', 'files', 'settings', 'consents', 'import_batches', 'audit_log'];

export function toSql(backup) {
  if (!backup || backup.format !== 'sistem-pasti-backup') throw new Error('Bukan fail backup Sistem PASTI.');
  const lit = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  const out = [`-- Restore Sistem PASTI dari backup ${backup.masa}. Jalankan SELEPAS db/schema.sql pada database kosong.`];
  // Jadual yang ada data seed (permissions, settings) dikosongkan dahulu supaya nilai backup digunakan.
  out.push('DELETE FROM permissions;', 'DELETE FROM settings;');
  for (const t of ORDER) {
    const rows = backup.tables[t] || [];
    for (const row of rows) {
      const cols = Object.keys(row);
      out.push(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map((c) => lit(row[c])).join(', ')});`);
    }
  }
  return out.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const f = process.argv[2];
  if (!f) { console.error('Guna: node tools/restore.mjs <backup.json> > restore.sql'); process.exit(1); }
  process.stdout.write(toSql(JSON.parse(readFileSync(f, 'utf8'))));
}
