// Sistem Pengurusan PASTI: Worker utama (API + static assets PWA).
import { errorResponse, notFound, HttpError, json } from './lib/http.js';
import { withSecurityHeaders } from './lib/security.js';
import * as auth from './routes/auth.js';
import * as admin from './routes/admin.js';
import * as settings from './routes/settings.js';
import * as drive from './routes/drive-connect.js';
import * as st from './routes/students.js';
import * as ch from './routes/charges.js';
import * as pay from './routes/payments.js';
import * as gw from './routes/gateway.js';
import * as par from './routes/parent.js';
import * as rep from './routes/reports.js';

// Laluan yang menerima POST dari luar (bukan pelayar pengguna): dikecualikan dari semakan Origin.
const EXTERNAL_POST = new Set(['/api/gateway/callback']);
const U = '([0-9a-f-]{36})';
const r = (method, path, handler) => [method, new RegExp(`^/api${path}$`), handler];

const routes = [
  r('GET', '/health', () => json({ ok: true, masa: new Date().toISOString() })),
  r('GET', '/config', auth.config),
  r('GET', '/setup/status', auth.setupStatus),
  r('POST', '/setup', auth.setupAdmin),

  // Fasa 1: auth, admin, kebenaran, cawangan, tetapan, audit
  r('POST', '/auth/login', auth.login),
  r('POST', '/auth/logout', auth.logout),
  r('GET', '/me', auth.me),
  r('POST', '/account/password', auth.changePassword),
  r('GET', '/users', admin.listUsers),
  r('POST', '/users', admin.createUser),
  r('PUT', `/users/${U}`, (q, e, m) => admin.updateUser(q, e, m[1])),
  r('POST', `/users/${U}/aktif`, (q, e, m) => admin.setActive(q, e, m[1])),
  r('POST', `/users/${U}/reset`, (q, e, m) => admin.resetPassword(q, e, m[1])),
  r('GET', '/permissions', admin.listPermissions),
  r('PUT', '/permissions', admin.putPermissions),
  r('GET', '/branches', admin.listBranches),
  r('POST', '/branches', admin.createBranch),
  r('PUT', `/branches/${U}`, (q, e, m) => admin.updateBranch(q, e, m[1])),
  r('GET', '/audit', admin.auditLog),
  r('GET', '/settings', settings.getAllSettings),
  r('PUT', '/settings', settings.putSettings),
  r('GET', '/settings/awam', settings.publicSettings),
  r('POST', '/settings/aset', settings.uploadAsset),
  r('GET', '/aset/(logo|qr)', (q, e, m) => settings.getAsset(q, e, m[1])),
  r('POST', '/settings/aset/(logo|qr)/buang', (q, e, m) => settings.removeAsset(q, e, m[1])),
  r('POST', '/backup', settings.backupNow),
  r('GET', '/backup', settings.listBackups),
  r('GET', '/backup/muat-turun', settings.backupDownload),
  r('GET', '/drive/status', drive.getDriveStatus),
  r('POST', '/drive/sambung', drive.startConnect),
  r('GET', '/drive/callback', drive.connectCallback),
  r('POST', '/drive/putus', drive.disconnect),

  // Fasa 2: pelajar, import, guru, fail
  r('GET', '/students', st.listStudents),
  r('POST', '/students', st.createStudent),
  r('POST', '/students/import', st.importStudents),
  r('GET', '/import-batches', st.listImportBatches),
  r('POST', '/students/naik-sesi', st.promoteSession),
  r('GET', `/students/${U}`, (q, e, m) => st.getStudent(q, e, m[1])),
  r('PUT', `/students/${U}`, (q, e, m) => st.updateStudent(q, e, m[1])),
  r('POST', `/students/${U}/status`, (q, e, m) => st.setStudentStatus(q, e, m[1])),
  r('POST', `/students/${U}/gambar`, (q, e, m) => st.uploadStudentPhoto(q, e, m[1])),
  r('GET', `/students/${U}/wa`, (q, e, m) => st.waReminder(q, e, m[1])),
  r('GET', '/teachers', st.listTeachers),
  r('POST', '/teachers', st.createTeacher),
  r('PUT', `/teachers/${U}`, (q, e, m) => st.updateTeacher(q, e, m[1])),
  r('GET', `/files/${U}`, (q, e, m) => st.adminFile(q, e, m[1])),

  // Fasa 3: bil, matrix, dashboard
  r('POST', '/charges/jana', ch.generate),
  r('POST', '/charges/lain', ch.createOther),
  r('GET', '/charges', ch.listCharges),
  r('POST', `/charges/${U}/batal`, (q, e, m) => ch.cancelCharge(q, e, m[1])),
  r('GET', '/matrix', ch.matrix),
  r('GET', '/dashboard', ch.dashboard),

  // Fasa 4: kelulusan dan resit (admin)
  r('GET', '/payments', pay.listPayments),
  r('GET', `/payments/${U}`, (q, e, m) => pay.getPayment(q, e, m[1])),
  r('POST', `/payments/${U}/lulus`, (q, e, m) => pay.approvePayment(q, e, m[1])),
  r('POST', `/payments/${U}/tolak`, (q, e, m) => pay.rejectPayment(q, e, m[1])),
  r('GET', `/payments/${U}/resit`, (q, e, m) => pay.getReceipt(q, e, m[1])),

  // Fasa 4: portal parent
  r('POST', '/p/cari', par.search),
  r('GET', '/p/sesi', par.session),
  r('POST', '/p/keluar', par.leave),
  r('GET', `/p/anak/${U}`, (q, e, m) => par.child(q, e, m[1])),
  r('PUT', `/p/anak/${U}`, (q, e, m) => par.updateChild(q, e, m[1])),
  r('GET', `/p/anak/${U}/gambar`, (q, e, m) => par.childPhoto(q, e, m[1])),
  r('POST', `/p/anak/${U}/gambar`, (q, e, m) => par.uploadChildPhoto(q, e, m[1])),
  r('POST', '/p/bayar', par.pay),
  r('GET', `/p/bayaran/${U}`, (q, e, m) => par.paymentStatus(q, e, m[1])),
  r('POST', `/p/bayaran/${U}/semak`, (q, e, m) => par.paymentCheck(q, e, m[1])),
  r('GET', `/p/resit/${U}`, (q, e, m) => par.receipt(q, e, m[1])),

  // Fasa 5: Bayarcash
  r('POST', '/gateway/callback', gw.gatewayCallback),
  r('GET', '/gateway/return', gw.gatewayReturn),
  r('POST', `/payments/${U}/semak`, (q, e, m) => gw.adminCheckStatus(q, e, m[1])),
  r('GET', '/gateway/events', gw.listEvents),
  r('POST', '/gateway/events/(PY-\\d{4}-\\d{6})/proses', (q, e, m) => gw.reprocessEvent(q, e, m[1])),

  // Fasa 6: laporan
  r('GET', '/reports', rep.listReports),
  r('GET', '/reports/([a-z]+)', (q, e, m) => rep.runReport(q, e, m[1])),
];

function checkOrigin(request, url) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  if (EXTERNAL_POST.has(url.pathname)) return;
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin) throw new HttpError(403, 'ORIGIN_DITOLAK', 'Permintaan ditolak.');
}

async function handleApi(request, env, url, ctx) {
  checkOrigin(request, url);
  let methodMismatch = false;
  for (const [method, re, handler] of routes) {
    const m = url.pathname.match(re);
    if (!m) continue;
    if (method !== request.method) { methodMismatch = true; continue; }
    return handler(request, env, m, ctx);
  }
  if (methodMismatch) throw new HttpError(405, 'KAEDAH', 'Kaedah tidak dibenarkan.');
  throw notFound('Laluan API tidak wujud.');
}

async function handleSetupPage(request, env, url) {
  if (request.method !== 'GET') return new Response('Kaedah tidak dibenarkan', { status: 405 });
  if (!env.SETUP_TOKEN || (await auth.usersExist(env))) {
    return new Response('Setup telah dikunci.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return env.ASSETS.fetch(new Request(new URL('/setup', url), request));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      let res;
      try { res = await handleApi(request, env, url, ctx); } catch (e) { res = errorResponse(e); }
      return withSecurityHeaders(res, { api: true });
    }
    if (url.pathname === '/setup' || url.pathname === '/setup.html') return withSecurityHeaders(await handleSetupPage(request, env, url));
    // /admin dan /privasi, /terma dihidang oleh SPA yang sama.
    if (url.pathname === '/admin' || url.pathname === '/privasi' || url.pathname === '/terma') {
      return withSecurityHeaders(await env.ASSETS.fetch(new Request(new URL('/', url), request)));
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(rep.runScheduled(env).catch((e) => console.error('Tugas berjadual gagal', e)));
  },
};
