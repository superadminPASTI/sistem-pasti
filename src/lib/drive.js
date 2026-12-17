// Storan fail: Google Drive API v3 melalui OAuth (Google Cloud Console). Tiada Apps Script.
// Akaun Google PASTI memberi kebenaran sekali (Tetapan > Sambung Google Drive). Scope `drive.file`:
// aplikasi hanya nampak fail/folder yang ia cipta sendiri. Refresh token disulitkan (AES-GCM) dalam D1;
// kunci diterbitkan daripada secret DRIVE_CLIENT_SECRET, jadi salinan D1 sahaja tidak mendedahkan token.
import { HttpError } from './http.js';
import { fromB64, toB64, toB64Url, fromB64Url, randomBytes } from './crypto.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ROOT_NAME = 'Sistem PASTI';
const SUB = { gambar: 'Gambar', bukti: 'Bukti', aset: 'Aset', backup: 'Backup', _arkib: '_arkib' };
const FOLDER_MIME = 'application/vnd.google-apps.folder';

// Mod mock hanya untuk ujian tempatan: URL mesti localhost.
function mockBase(env) {
  const u = env.DRIVE_MOCK_URL;
  return u && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(u) ? u : null;
}
export function urls(env) {
  const m = mockBase(env);
  return m
    ? { auth: m + '/o/oauth2/v2/auth', token: m + '/token', revoke: m + '/revoke', api: m + '/drive/v3', upload: m + '/upload/drive/v3' }
    : { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke',
        api: 'https://www.googleapis.com/drive/v3', upload: 'https://www.googleapis.com/upload/drive/v3' };
}
export const clientId = (env) => env.DRIVE_CLIENT_ID || env.GOOGLE_CLIENT_ID || '';
export const driveSetupReady = (env) => !!(clientId(env) && env.DRIVE_CLIENT_SECRET);

const err = (status, kod, mesej) => new HttpError(status, kod, mesej);
const TERPUTUS = () => err(503, 'DRIVE_TERPUTUS', 'Storan fail (Google Drive) belum disambung atau kebenaran telah ditarik balik. SuperAdmin perlu sambung semula di Tetapan.');

// ---- Penyulitan refresh token ----
async function aesKey(env) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.DRIVE_CLIENT_SECRET || ''), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('pasti-drive-v1'), info: new TextEncoder().encode('refresh-token') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealToken(env, token) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), new TextEncoder().encode(token));
  return `v1.${toB64Url(iv)}.${toB64Url(ct)}`;
}
export async function openToken(env, sealed) {
  const [v, iv, ct] = String(sealed).split('.');
  if (v !== 'v1') return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64Url(iv) }, await aesKey(env), fromB64Url(ct));
    return new TextDecoder().decode(pt);
  } catch { return null; }
}

async function setting(env, k) {
  return (await env.DB.prepare('SELECT nilai FROM settings WHERE kunci = ?').bind(k).first())?.nilai ?? null;
}
async function putSetting(env, k, v) {
  await env.DB.prepare('INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai').bind(k, v).run();
}

/** Refresh token: daripada sambungan dalam aplikasi; jika tiada, secret DRIVE_REFRESH_TOKEN (alternatif). */
async function refreshToken(env) {
  const sealed = await setting(env, 'drive_token_enc');
  if (sealed) { const t = await openToken(env, sealed); if (t) return { token: t, sumber: 'aplikasi' }; }
  if (env.DRIVE_REFRESH_TOKEN) return { token: env.DRIVE_REFRESH_TOKEN, sumber: 'secret' };
  return null;
}

// ---- Access token (cache per isolate) ----
let cache = { access: null, exp: 0, rt: null };
export function resetDriveCache() { cache = { access: null, exp: 0, rt: null }; }

async function tokenRequest(env, params) {
  let res;
  try {
    res = await fetch(urls(env).token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId(env), client_secret: env.DRIVE_CLIENT_SECRET || '', ...params }) });
  } catch (e) {
    console.error('Google OAuth tidak dapat dihubungi', e);
    throw err(502, 'DRIVE_GAGAL', 'Google Drive tidak dapat dihubungi. Cuba lagi.');
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function accessToken(env) {
  if (!driveSetupReady(env)) throw err(503, 'DRIVE_TIADA', 'Storan fail belum dikonfigurasi (DRIVE_CLIENT_SECRET).');
  const rt = await refreshToken(env);
  if (!rt) throw TERPUTUS();
  if (cache.access && cache.rt === rt.token && cache.exp > Date.now() + 60000) return cache.access;
  const r = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: rt.token });
  if (!r.ok || !r.data.access_token) {
    console.error('Refresh token Drive gagal', r.status, r.data && r.data.error);
    if (r.data && r.data.error === 'invalid_grant') throw TERPUTUS();
    throw err(502, 'DRIVE_GAGAL', 'Google Drive menolak permintaan. Cuba lagi.');
  }
  cache = { access: r.data.access_token, exp: Date.now() + (Number(r.data.expires_in) || 3600) * 1000, rt: rt.token };
  return cache.access;
}

/** Panggilan Drive API dengan satu cubaan semula jika access token tamat (401). */
async function api(env, url, init = {}, retry = true) {
  const token = await accessToken(env);
  let res;
  try {
    res = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` } });
  } catch (e) {
    console.error('Drive API tidak dapat dihubungi', e);
    throw err(502, 'DRIVE_GAGAL', 'Google Drive tidak dapat dihubungi. Cuba lagi.');
  }
  if (res.status === 401 && retry) { resetDriveCache(); return api(env, url, init, false); }
  return res;
}
async function apiJson(env, url, init) {
  const res = await api(env, url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error('Drive API ralat', res.status, data && data.error && data.error.message);
    const e = err(res.status === 404 ? 404 : 502, res.status === 404 ? 'DRIVE_TIADA_FAIL' : 'DRIVE_GAGAL', res.status === 404 ? 'Fail tidak dijumpai dalam storan.' : 'Google Drive menolak permintaan.');
    e.driveStatus = res.status;
    throw e;
  }
  return data;
}

// ---- Folder ----
async function createFolder(env, name, parent) {
  const u = urls(env);
  const d = await apiJson(env, `${u.api}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER_MIME, ...(parent ? { parents: [parent] } : {}) }) });
  return d.id;
}

/** Pastikan folder wujud dan boleh dicapai; cipta jika tiada. Pulangkan peta { gambar, slip, ..., _arkib, root }. */
export async function ensureFolders(env, { semak = false } = {}) {
  const raw = await setting(env, 'drive_folders');
  let f = null;
  try { f = raw ? JSON.parse(raw) : null; } catch { f = null; }
  if (f && f.root && semak) {
    try {
      const r = await apiJson(env, `${urls(env).api}/files/${encodeURIComponent(f.root)}?fields=id,trashed`);
      if (r.trashed) f = null;
    } catch (e) { if (e.driveStatus === 404) f = null; else throw e; }
  }
  if (f && f.root && Object.values(SUB).every((s) => f[s])) return f;
  const root = await createFolder(env, ROOT_NAME, null);
  const out = { root };
  for (const s of Object.values(SUB)) out[s] = await createFolder(env, s, root);
  await putSetting(env, 'drive_folders', JSON.stringify(out));
  return out;
}

// ---- Antara muka storan (sama seperti versi gateway) ----
export async function driveUpload(env, { jenis, filename, mime, dataB64 }, retry = true) {
  const folders = await ensureFolders(env);
  const parent = folders[SUB[jenis]];
  if (!parent) throw err(400, 'INPUT_TIDAK_SAH', 'Jenis fail tidak sah.');
  const boundary = 'pst' + toB64Url(randomBytes(12));
  const enc = new TextEncoder();
  const head = enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: filename, parents: [parent], mimeType: mime })}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`);
  const bytes = fromB64(dataB64);
  const tail = enc.encode(`\r\n--${boundary}--\r\n`);
  const body = new Uint8Array(head.length + bytes.length + tail.length);
  body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  try {
    const d = await apiJson(env, `${urls(env).upload}/files?uploadType=multipart&fields=id`, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
    if (!d.id) throw err(502, 'DRIVE_GAGAL', 'Google Drive tidak memulangkan ID fail.');
    return d.id;
  } catch (e) {
    // Folder dipadam di Drive: cipta semula sekali.
    if (retry && e.driveStatus === 404) { await env.DB.prepare("DELETE FROM settings WHERE kunci = 'drive_folders'").run(); return driveUpload(env, { jenis, filename, mime, dataB64 }, false); }
    throw e;
  }
}

export async function driveDownload(env, driveFileId) {
  const res = await api(env, `${urls(env).api}/files/${encodeURIComponent(driveFileId)}?alt=media`);
  if (!res.ok) {
    console.error('Drive muat turun gagal', res.status);
    throw err(res.status === 404 ? 404 : 502, res.status === 404 ? 'TIDAK_DIJUMPAI' : 'DRIVE_GAGAL', res.status === 404 ? 'Fail tidak dijumpai dalam storan.' : 'Gagal membaca fail daripada Google Drive.');
  }
  const mime = (res.headers.get('Content-Type') || 'application/octet-stream').split(';')[0];
  return { mime, dataB64: toB64(await res.arrayBuffer()) };
}

/** "Padam": pindah ke folder _arkib (bukan padam kekal), ikut amalan gateway lama. */
export async function driveDelete(env, driveFileId) {
  const folders = await ensureFolders(env);
  const u = urls(env);
  const f = await apiJson(env, `${u.api}/files/${encodeURIComponent(driveFileId)}?fields=parents`);
  const remove = (f.parents || []).join(',');
  await apiJson(env, `${u.api}/files/${encodeURIComponent(driveFileId)}?addParents=${folders._arkib}${remove ? '&removeParents=' + remove : ''}&fields=id`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{}' });
}

export async function drivePing(env) {
  const folders = await ensureFolders(env, { semak: true });
  return { ok: true, folders: Object.keys(folders).filter((k) => k !== 'root') };
}

/** Tarik balik refresh token di Google (best effort) semasa admin memutuskan sambungan. */
export async function driveRevoke(env, sealed) {
  const t = await openToken(env, sealed);
  if (!t) return;
  await fetch(urls(env).revoke, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t }) });
}

/** Status untuk paparan Tetapan (tanpa memanggil Google). */
export async function driveStatus(env) {
  const rt = await refreshToken(env);
  return { disediakan: driveSetupReady(env), tersambung: !!rt, sumber: rt ? rt.sumber : null, akaun: await setting(env, 'drive_akaun') };
}
