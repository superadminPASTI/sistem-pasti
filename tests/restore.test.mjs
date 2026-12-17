// Buktikan backup boleh dipulihkan (IPD 0.4): muat turun backup dari pelayan ujian, tukar ke SQL,
// jalankan schema.sql + restore.sql pada SQLite kosong, bandingkan bilangan baris setiap jadual.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { assert, ok, done, login, seedBase } from './lib.mjs';
import { toSql } from '../tools/restore.mjs';

seedBase();
const sup = await login('super');
const r = await sup.req('GET', '/api/backup/muat-turun');
assert.equal(r.status, 200);
const backup = JSON.parse(r.text);
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
db.exec(readFileSync(new URL('../db/seed.sql', import.meta.url), 'utf8'));
db.exec(toSql(backup));
for (const [t, rows] of Object.entries(backup.tables)) {
  const n = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
  assert.equal(n, rows.length, `jadual ${t}`);
}
ok(`restore: ${Object.keys(backup.tables).length} jadual, ${Object.values(backup.tables).reduce((a, x) => a + x.length, 0)} baris sepadan`);
const baki = db.prepare(`SELECT SUM(c.jumlah_sen) AS j FROM charges c WHERE c.status = 'aktif'`).get().j;
assert.equal(baki, backup.tables.charges.filter((c) => c.status === 'aktif').reduce((a, c) => a + c.jumlah_sen, 0));
ok('jumlah bil sama selepas restore');
done('restore');
