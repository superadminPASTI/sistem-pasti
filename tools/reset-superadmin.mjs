#!/usr/bin/env node
// Set semula kata laluan SuperAdmin yang terlupa. Menjana SQL untuk dijalankan di D1 Console.
// Kata laluan TIDAK ditulis dalam SQL (hanya hash PBKDF2) dan tidak diterima melalui argumen baris arahan.
// Guna:  node tools/reset-superadmin.mjs        (ditanya kata laluan baharu)
//        PASTI_KATA_LALUAN='...' node tools/reset-superadmin.mjs
// Lupa ID log masuk? Jalankan dahulu di D1 Console:  SELECT login_id, email, nama, role FROM users;
import { createInterface } from 'node:readline/promises';
import { webcrypto as crypto } from 'node:crypto';

const ITER = 100000; // mesti sama dengan PBKDF2_ITERATIONS dalam src/lib/crypto.js
const b64 = (buf) => Buffer.from(buf).toString('base64');

export async function buatHash(kataLaluan) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(kataLaluan), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, key, 256);
  return { hash: `pbkdf2-sha256$${ITER}$${b64(bits)}`, salt: b64(salt) };
}

export function sqlReset({ hash, salt }, loginId) {
  const where = loginId ? `login_id = '${String(loginId).replace(/'/g, "''")}'` : `role = 'superadmin'`;
  return [
    `UPDATE users SET password_hash = '${hash}', password_salt = '${salt}', aktif = 1, must_change_password = 0 WHERE ${where};`,
    `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE ${where});`,
    'DELETE FROM login_attempts;',
    `SELECT login_id, nama, role, aktif FROM users WHERE ${where};`,
  ].join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let pw = process.env.PASTI_KATA_LALUAN;
  if (!pw) {
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    pw = await rl.question('Kata laluan baharu (min 10 aksara, ada huruf dan nombor): ');
    rl.close();
  }
  if (pw.length < 10 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) {
    console.error('Kata laluan lemah: minimum 10 aksara, mesti ada huruf dan nombor.');
    process.exit(1);
  }
  const loginId = process.argv[2] || null; // pilihan: reset pengguna tertentu sahaja
  process.stdout.write(sqlReset(await buatHash(pw), loginId));
}
