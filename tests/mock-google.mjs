// Mock Google OAuth 2.0 + Drive API v3 untuk ujian tempatan (port 8790).
// Meniru tingkah laku penting: authorization code -> refresh token, refresh -> access token, revoke,
// invalid_grant selepas revoke, dan had scope drive.file (akaun hanya nampak fail yang ia cipta melalui aplikasi).
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.MOCK_PORT || 8790);
const CLIENT_SECRET = process.env.DRIVE_CLIENT_SECRET || 'dev-drive-client-secret-abcdefghijklmnop';
const STATIC_RT = process.env.DRIVE_REFRESH_TOKEN || 'mock-static-refresh-token';
const DEFAULT_EMAIL = 'persatuan@gmail.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';

const codes = new Map();      // code -> { email, scope, redirect_uri }
const refresh = new Map([[STATIC_RT, { email: DEFAULT_EMAIL, scope: `openid email ${SCOPE}`, revoked: false }]]);
const access = new Map();     // at -> { email, rt }
const files = new Map();      // id -> { name, mime, parents, owner, trashed, data(Buffer), folder }

let gmailBox = []; let gmailTolak = 0;
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const send = (res, status, obj, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(obj)); };
const gerr = (res, status, message) => send(res, status, { error: { code: status, message } });

function readBody(req) {
  return new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
}

function who(req) {
  const at = (req.headers.authorization || '').replace(/^Bearer /, '');
  const a = access.get(at);
  if (!a) return null;
  const r = refresh.get(a.rt);
  if (!r || r.revoked) return null;
  return a.email;
}
const visible = (f, email) => f && f.owner === email;

function parseMultipart(buf, boundary) {
  const sep = Buffer.from(`--${boundary}`);
  const parts = [];
  let i = buf.indexOf(sep);
  while (i !== -1) {
    const start = i + sep.length;
    if (buf.slice(start, start + 2).toString() === '--') break;
    const next = buf.indexOf(sep, start);
    const part = buf.slice(start + 2, next - 2); // buang \r\n awal dan \r\n sebelum sempadan
    const h = part.indexOf('\r\n\r\n');
    parts.push({ headers: part.slice(0, h).toString(), body: part.slice(h + 4) });
    i = next;
  }
  return parts;
}

http.createServer(async (req, res) => {
  res.setHeader('Connection', 'close'); // sambungan tidak dikekalkan: elak ralat 'other side closed' pada klien ujian
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const body = req.method === 'GET' ? Buffer.alloc(0) : await readBody(req);

  // ---- OAuth ----
  if (p === '/o/oauth2/v2/auth') {
    const q = url.searchParams;
    const red = new URL(q.get('redirect_uri'));
    if (q.get('tolak') === '1') { red.searchParams.set('error', 'access_denied'); }
    else {
      const code = 'code-' + randomUUID();
      // ?tanpa_drive=1 meniru pengguna yang tidak menanda kotak kebenaran Drive.
      const scope = q.get('tanpa_drive') === '1' ? 'openid email' : q.get('scope');
      codes.set(code, { email: q.get('login_hint') || DEFAULT_EMAIL, scope, redirect_uri: q.get('redirect_uri') });
      red.searchParams.set('code', code);
    }
    red.searchParams.set('state', q.get('state') || '');
    res.writeHead(302, { Location: red.toString() }); return res.end();
  }
  if (p === '/token' && req.method === 'POST') {
    const f = new URLSearchParams(body.toString());
    if (f.get('client_secret') !== CLIENT_SECRET) return send(res, 401, { error: 'invalid_client' });
    if (f.get('grant_type') === 'authorization_code') {
      const c = codes.get(f.get('code'));
      codes.delete(f.get('code'));
      if (!c || c.redirect_uri !== f.get('redirect_uri')) return send(res, 400, { error: 'invalid_grant' });
      const rt = 'rt-' + randomUUID(); const at = 'at-' + randomUUID();
      refresh.set(rt, { email: c.email, scope: c.scope, revoked: false });
      access.set(at, { email: c.email, rt });
      return send(res, 200, { access_token: at, expires_in: 3599, refresh_token: rt, scope: c.scope, token_type: 'Bearer',
        id_token: `${b64u({ alg: 'none' })}.${b64u({ email: c.email, email_verified: true })}.x` });
    }
    if (f.get('grant_type') === 'refresh_token') {
      const r = refresh.get(f.get('refresh_token'));
      if (!r || r.revoked) return send(res, 400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
      const at = 'at-' + randomUUID();
      access.set(at, { email: r.email, rt: f.get('refresh_token') });
      return send(res, 200, { access_token: at, expires_in: 3599, scope: r.scope, token_type: 'Bearer' });
    }
    return send(res, 400, { error: 'unsupported_grant_type' });
  }
  if (p === '/revoke' && req.method === 'POST') {
    const t = new URLSearchParams(body.toString()).get('token');
    const r = refresh.get(t);
    if (r) r.revoked = true;
    return send(res, r ? 200 : 400, {});
  }

  // ---- Gmail API (messages.send) ----
  if (p === '/gmail/v1/users/me/messages/send' && req.method === 'POST') {
    const at = (req.headers.authorization || '').replace(/^Bearer /, '');
    const a = access.get(at); const r = a && refresh.get(a.rt);
    if (!r || r.revoked) return gerr(res, 401, 'Invalid Credentials');
    if (!String(r.scope).includes('gmail.send')) return gerr(res, 403, 'Request had insufficient authentication scopes.');
    if (gmailTolak > 0) { gmailTolak--; return gerr(res, 500, 'Backend Error (ujian)'); }
    const raw = Buffer.from(String(JSON.parse(body.toString()).raw || ''), 'base64url').toString('utf8');
    gmailBox.push({ akaun: a.email, raw, masa: Date.now() });
    return send(res, 200, { id: 'g' + gmailBox.length, threadId: 't' + gmailBox.length, labelIds: ['SENT'] });
  }
  if (p === '/_gmail_outbox') return send(res, 200, gmailBox);
  if (p === '/_gmail_reset' && req.method === 'POST') { gmailBox = []; gmailTolak = 0; return send(res, 200, {}); }
  if (p === '/_gmail_gagal' && req.method === 'POST') { gmailTolak = Number(url.searchParams.get('n') || 1); return send(res, 200, {}); }

  // ---- Kawalan ujian ----
  if (p === '/_stats') {
    const name = (id) => files.get(id)?.name;
    return send(res, 200, {
      files: [...files.entries()].filter(([, f]) => !f.folder).map(([id, f]) => ({ id, name: f.name, owner: f.owner, folder: name(f.parents[0]), root: name(files.get(f.parents[0])?.parents?.[0]) })),
      folders: [...files.entries()].filter(([, f]) => f.folder).map(([id, f]) => ({ id, name: f.name, owner: f.owner, trashed: f.trashed, parent: name(f.parents[0]) })),
      issued: [...refresh.entries()].map(([t, r]) => ({ token: t, email: r.email, revoked: r.revoked })),
    });
  }
  if (p === '/__revoke-all' && req.method === 'POST') { for (const r of refresh.values()) r.revoked = true; return send(res, 200, {}); }
  if (p.startsWith('/__trash/') && req.method === 'POST') { const f = files.get(p.slice(9)); if (f) f.trashed = true; return send(res, f ? 200 : 404, {}); }

  // ---- Drive API ----
  if (p.startsWith('/drive/v3/files') || p.startsWith('/upload/drive/v3/files')) {
    const email = who(req);
    if (!email) return gerr(res, 401, 'Invalid Credentials');
    const id = p.split('/files/')[1];
    if (p === '/upload/drive/v3/files' && req.method === 'POST') {
      const ct = req.headers['content-type'] || '';
      const m = ct.match(/^multipart\/related; boundary=(.+)$/);
      if (url.searchParams.get('uploadType') !== 'multipart' || !m) return gerr(res, 400, 'bad upload');
      const [meta, media] = parseMultipart(body, m[1]);
      const md = JSON.parse(meta.body.toString());
      const parent = files.get(md.parents?.[0]);
      if (!visible(parent, email) || parent.trashed) return gerr(res, 404, 'File not found: parent');
      const fid = 'f' + randomUUID().replace(/-/g, '');
      files.set(fid, { name: md.name, mime: md.mimeType, parents: [md.parents[0]], owner: email, trashed: false, data: media.body });
      return send(res, 200, { id: fid });
    }
    if (p === '/drive/v3/files' && req.method === 'POST') {
      const md = JSON.parse(body.toString() || '{}');
      if (md.parents?.length && !visible(files.get(md.parents[0]), email)) return gerr(res, 404, 'File not found: parent');
      const fid = 'd' + randomUUID().replace(/-/g, '');
      files.set(fid, { name: md.name, mime: md.mimeType, parents: md.parents || ['root'], owner: email, trashed: false, folder: md.mimeType === 'application/vnd.google-apps.folder' });
      return send(res, 200, { id: fid });
    }
    const f = files.get(id);
    if (!visible(f, email)) return gerr(res, 404, `File not found: ${id}`);
    if (req.method === 'GET') {
      if (url.searchParams.get('alt') === 'media') { res.writeHead(200, { 'Content-Type': f.mime }); return res.end(f.data); }
      return send(res, 200, { id, parents: f.parents, trashed: f.trashed });
    }
    if (req.method === 'PATCH') {
      const add = url.searchParams.get('addParents'); const rem = (url.searchParams.get('removeParents') || '').split(',').filter(Boolean);
      if (add && !visible(files.get(add), email)) return gerr(res, 404, 'File not found: parent');
      f.parents = [...f.parents.filter((x) => !rem.includes(x)), ...(add ? [add] : [])];
      return send(res, 200, { id });
    }
  }
  res.writeHead(404); res.end();
}).listen(PORT, '127.0.0.1', () => console.log('mock google on', PORT));
