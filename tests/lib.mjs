// Pembantu ujian. Jalankan pada DB local + wrangler dev port 8787 (lihat tests/run-all.sh).
import { execFileSync } from 'node:child_process';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

export { assert };
export const BASE = process.env.BASE || 'http://127.0.0.1:8787';
let pass = 0;
export const ok = (n) => { pass++; console.log('  ✓', n); };
export const done = (label) => console.log(`\nLULUS ${pass} ujian ${label}`);

export function sql(q) {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'sistem-pasti', '--local', '--json', '--command', q], { stdio: ['ignore', 'pipe', 'pipe'] });
  const j = JSON.parse(out.toString());
  return j[j.length - 1].results;
}
export const esc = (s) => String(s).replace(/'/g, "''");

export class Client {
  constructor(ip) { this.cookies = {}; this.ip = ip || '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250 + 1); }
  async req(method, path, body, extraHeaders = {}) {
    const headers = { 'CF-Connecting-IP': this.ip, ...extraHeaders };
    const ck = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (ck) headers.Cookie = ck;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && !('Origin' in extraHeaders)) headers.Origin = BASE;
    if (extraHeaders.Origin === null) delete headers.Origin;
    const r = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
    for (const sc of r.headers.getSetCookie ? r.headers.getSetCookie() : []) {
      const [kv] = sc.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i); const v = kv.slice(i + 1);
      if (v) this.cookies[k] = v; else delete this.cookies[k];
    }
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, headers: r.headers, text };
  }
  get(p) { return this.req('GET', p); }
  post(p, b = {}, h) { return this.req('POST', p, b, h); }
  put(p, b = {}, h) { return this.req('PUT', p, b, h); }
}

export const PW = 'Ujian#Kata123';
function hashPw(pw) {
  const salt = randomBytes(16);
  const bits = pbkdf2Sync(pw, salt, 1000, 32, 'sha256');
  return { hash: `pbkdf2-sha256$1000$${bits.toString('base64')}`, salt: salt.toString('base64') };
}

// Data ujian tetap: 2 cawangan, SuperAdmin + admin setiap cawangan.
export const B = {
  a: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', nama: "PASTI MU'MIN", kod: 'PASTIMUMIN' },
  b: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', nama: 'PASTI AL FATH', kod: 'PASTIALFATH' },
};
export const USERS = {
  super: { id: '11111111-1111-4111-8111-111111111111', login: 'ujian.super', role: 'superadmin', branch: null },
  adminA: { id: '22222222-2222-4222-8222-222222222222', login: 'ujian.a', role: 'admin', branch: B.a.id },
  adminB: { id: '33333333-3333-4333-8333-333333333333', login: 'ujian.b', role: 'admin', branch: B.b.id },
};

export function seedBase() {
  const s = [];
  for (const b of Object.values(B)) s.push(`INSERT OR IGNORE INTO branches (id, nama, kod_resit, yuran_bulanan_sen, yuran_tahunan_sen) VALUES ('${b.id}', '${esc(b.nama)}', '${b.kod}', 23000, 0)`);
  for (const u of Object.values(USERS)) {
    const { hash, salt } = hashPw(PW);
    s.push(`INSERT INTO users (id, login_id, nama, role, branch_id, password_hash, password_salt, aktif, must_change_password) VALUES ('${u.id}', '${u.login}', 'UJIAN ${u.login}', '${u.role}', ${u.branch ? `'${u.branch}'` : 'NULL'}, '${hash}', '${salt}', 1, 0)
      ON CONFLICT(id) DO UPDATE SET password_hash = excluded.password_hash, password_salt = excluded.password_salt, aktif = 1, must_change_password = 0, branch_id = excluded.branch_id`);
  }
  s.push('DELETE FROM login_attempts');
  s.push('UPDATE permissions SET admin_dibenarkan = 1');
  sql(s.join(';\n'));
}

export async function login(key) {
  const c = new Client();
  const r = await c.post('/api/auth/login', { login_id: USERS[key].login, kata_laluan: PW });
  assert.equal(r.status, 200, `log masuk ${key}: ${JSON.stringify(r.data)}`);
  c.user = r.data.user;
  return c;
}

export function png1x1() {
  const crc = (buf) => { let c; const t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const b of buf) x = t[(x ^ b) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])), chunk('IDAT', deflateSync(Buffer.from([0, 0x1b, 0x5e, 0x43]))), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
export const PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64');
