// Router SPA (hash). Portal parent: '#/...'. Admin: '#/a/...' (laluan /admin dihala ke '#/a/').
import { h, clear, toast } from './ui.js';
import { api, onAuthProblem } from './api.js';
import { renderShell, MENU, menuFor } from './nav.js';
import { registerSW } from './pwa.js';
import * as P from './views/parent.js';
import * as A from './views/admin.js';
import * as K from './views/kewangan.js';
import * as T from './views/tetapan.js';

const root = document.getElementById('app');
const state = { user: null, flash: null };

const ADMIN_VIEWS = {
  '': A.renderDashboard, pelajar: A.renderPelajar, import: A.renderImport, guru: A.renderGuru, akaun: A.renderAkaun,
  bil: K.renderBil, bayaran: K.renderBayaran, transaksi: K.renderTransaksi, matrix: K.renderMatrix, laporan: K.renderLaporan, resit: K.renderResitAdmin, callback: K.renderCallback,
  cawangan: T.renderCawangan, pengguna: T.renderPengguna, tetapan: T.renderTetapan, audit: T.renderAudit,
};
// Halaman tanpa menu sendiri: aktifkan menu induk.
const HIDDEN = { resit: { label: 'Resit', parent: 'bayaran' } };

const ctx = {
  state, config: {}, parent: null, cart: null, flash: null,
  go: (route) => { if (location.hash === '#/' + route) render(); else location.hash = '#/' + route; },
  signedOut: (mesej) => { state.user = null; state.flash = mesej || null; ctx.go('a/log-masuk'); },
  logout: async () => { try { await api('/auth/logout', { method: 'POST', body: {} }); } catch { /* abaikan */ } ctx.signedOut('Anda telah log keluar.'); },
};

onAuthProblem((err) => {
  if (!isAdminRoute(currentRoute())) return; // ralat sesi parent diurus dalam paparan parent
  if (err.status === 401) { if (state.user) ctx.signedOut('Sesi tamat. Sila log masuk semula.'); }
  else if (err.kod === 'TUKAR_KATA_LALUAN' && state.user) { state.user.must_change_password = true; ctx.go('a/tukar-kata-laluan'); }
});

const isAdminRoute = (r) => r === 'a' || r.startsWith('a/');
function currentRoute() { return (location.hash || '#/').replace(/^#\/?/, '').split('?')[0]; }
function query() { return new URLSearchParams((location.hash.split('?')[1]) || ''); }
ctx.query = query;

function applyColour() {
  const c = ctx.config.warna_utama;
  if (c && /^#[0-9a-fA-F]{6}$/.test(c) && c.toUpperCase() !== '#1B5E20') {
    document.documentElement.style.setProperty('--primary', c);
    document.documentElement.style.setProperty('--primary-hover', c);
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', c);
  }
}

async function renderAdmin(route) {
  const sub = route.slice(2);
  const pusat = ctx.config.nama_sistem || 'Sistem PASTI';
  if (!state.user) {
    if (sub !== 'log-masuk') history.replaceState(null, '', '#/a/log-masuk');
    const mesej = state.flash; state.flash = null;
    document.title = `Log Masuk · ${pusat}`;
    return A.renderLogin(root, ctx, { mesej });
  }
  const u = state.user;
  if (u.must_change_password) {
    if (sub !== 'tukar-kata-laluan') history.replaceState(null, '', '#/a/tukar-kata-laluan');
    return A.renderTukarPaksa(root, ctx);
  }
  if (sub === 'log-masuk' || sub === 'tukar-kata-laluan') { history.replaceState(null, '', '#/a/'); return render(); }
  const [base, ...rest] = sub.split('/');
  const params = rest.map((x) => decodeURIComponent(x));
  const item = MENU.find((m) => m.key === base) || HIDDEN[base];
  const main = renderShell(root, u, item && item.parent !== undefined ? item.parent : base, { onLogout: ctx.logout, config: ctx.config });
  if (!item) { main.append(h('h1', {}, 'Halaman tidak dijumpai'), h('a', { href: '#/a/' }, 'Kembali ke Dashboard')); return; }
  if (!HIDDEN[base] && !menuFor(u).some((m) => m.key === base)) { main.append(h('h1', {}, 'Tiada kebenaran'), h('p', { class: 'muted' }, 'Anda tidak mempunyai kebenaran untuk halaman ini.')); return; }
  document.title = `${item.label} · ${pusat}`;
  try { await ADMIN_VIEWS[base](main, ctx, params); } catch (e) { main.append(h('div', { class: 'alert alert-error' }, e.message || 'Ralat memuatkan halaman.')); }
  main.focus({ preventScroll: true });
}

async function render() {
  const route = currentRoute();
  window.scrollTo(0, 0);
  document.body.classList.remove('drawer-open');
  clear(root);
  if (route === 'a' || route.startsWith('a/')) return renderAdmin(route === 'a' ? 'a/' : route);
  const [base, ...rest] = route.split('/');
  const params = rest.map((x) => decodeURIComponent(x));
  document.title = ctx.config.nama_pusat || 'PASTI';
  try {
    switch (base) {
      case '': return P.renderCari(root, ctx);
      case 'anak': return await P.renderAnak(root, ctx, params);
      case 'bayar': return await P.renderBayar(root, ctx, params);
      case 'status': return await P.renderStatus(root, ctx, params);
      case 'resit': return await P.renderResitParent(root, ctx, params);
      case 'kemaskini': return await P.renderKemaskini(root, ctx, params);
      case 'privasi': return P.renderPrivasi(root, ctx);
      case 'terma': return P.renderPrivasi(root, ctx, { terma: true });
      default: history.replaceState(null, '', '#/'); return P.renderCari(root, ctx);
    }
  } catch (e) { root.append(h('div', { class: 'alert alert-error' }, e.message || 'Ralat.')); }
}

async function boot() {
  registerSW();
  // Laluan bersih -> hash.
  if (location.pathname === '/admin' || location.pathname === '/admin/') history.replaceState(null, '', '/#/a/' + (location.hash.replace(/^#\/?(a\/?)?/, '')));
  else if (location.pathname === '/privasi' || location.pathname === '/terma') history.replaceState(null, '', '/#/' + location.pathname.slice(1));
  try { ctx.config = await api('/config'); } catch { ctx.config = {}; }
  applyColour();
  if (isAdminRoute(currentRoute())) { try { state.user = (await api('/me')).user; } catch { state.user = null; } }
  window.addEventListener('hashchange', async () => {
    if (isAdminRoute(currentRoute()) && !state.user && currentRoute() !== 'a/log-masuk') { try { state.user = (await api('/me')).user; } catch { state.user = null; } }
    render();
  });
  window.addEventListener('offline', () => toast('Tiada sambungan internet.', 'error'));
  render();
}
boot();
