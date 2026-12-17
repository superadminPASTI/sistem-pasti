// Shell admin (S-02..S-15). Menu disorok ikut role/kebenaran hanya untuk paparan; server tetap menyemak.
import { h, clear, ROLE_LABEL } from './ui.js';
import { icon } from './icons.js';

// perm: kebenaran admin cawangan (13 toggle). super: SuperAdmin sahaja.
export const MENU = [
  { key: '', label: 'Dashboard', icon: 'home' },
  { key: 'pelajar', label: 'Pelajar', icon: 'users', group: 'Pelajar' },
  { key: 'import', label: 'Import Pelajar', icon: 'upload', group: 'Pelajar', perm: 'pelajar_import' },
  { key: 'guru', label: 'Guru', icon: 'user', group: 'Pelajar' },
  { key: 'bil', label: 'Bil & Yuran', icon: 'clipboard', group: 'Kewangan' },
  { key: 'bayaran', label: 'Bayaran', icon: 'receipt', group: 'Kewangan' },
  { key: 'transaksi', label: 'Rekod Transaksi', icon: 'list', group: 'Kewangan' },
  { key: 'matrix', label: 'Matrix Yuran', icon: 'grid', group: 'Kewangan', perm: 'matrix_lihat' },
  { key: 'laporan', label: 'Laporan', icon: 'chart', group: 'Kewangan', perm: 'laporan_export' },
  { key: 'callback', label: 'Log Bayarcash', icon: 'activity', group: 'Pentadbiran', super: true },
  { key: 'cawangan', label: 'Cawangan', icon: 'list', group: 'Pentadbiran', super: true },
  { key: 'pengguna', label: 'Admin & Kebenaran', icon: 'key', group: 'Pentadbiran', super: true },
  { key: 'tetapan', label: 'Tetapan', icon: 'settings', group: 'Pentadbiran', super: true },
  { key: 'audit', label: 'Audit Log', icon: 'shield', group: 'Pentadbiran', super: true },
  { key: 'akaun', label: 'Akaun Saya', icon: 'user' },
];

export function canPerm(user, perm) {
  return user.role === 'superadmin' || !!(user.kebenaran && user.kebenaran[perm]);
}
export function menuFor(user) {
  return MENU.filter((m) => (m.super ? user.role === 'superadmin' : !m.perm || canPerm(user, m.perm)));
}

export function renderShell(root, user, active, { onLogout, config }) {
  clear(root);
  const items = menuFor(user);
  const link = (m) => h('a', { class: 'nav-link' + (m.key === active ? ' active' : ''), href: '#/a/' + m.key, 'aria-current': m.key === active ? 'page' : null }, icon(m.icon), h('span', {}, m.label));
  const groups = [];
  let cur = null;
  for (const m of items) {
    const g = m.group || '';
    if (!cur || cur.g !== g) { cur = { g, items: [] }; groups.push(cur); }
    cur.items.push(m);
  }
  const sidebar = h('nav', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Menu utama' },
    groups.map((g) => h('div', { class: 'nav-group' }, g.g ? h('div', { class: 'nav-group-title' }, g.g) : null, g.items.map(link))),
    h('button', { class: 'nav-link nav-logout', onclick: onLogout }, icon('logout'), h('span', {}, 'Log keluar')));
  const toggle = h('button', { class: 'btn btn-ghost menu-toggle', 'aria-label': 'Buka menu', 'aria-controls': 'sidebar', 'aria-expanded': 'false' }, icon('menu', 24));
  const scrim = h('div', { class: 'scrim hidden' });
  const setOpen = (open) => { document.body.classList.toggle('drawer-open', open); scrim.classList.toggle('hidden', !open); toggle.setAttribute('aria-expanded', String(open)); };
  toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('drawer-open')));
  scrim.addEventListener('click', () => setOpen(false));
  sidebar.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
  const header = h('header', { class: 'topbar' }, toggle,
    h('a', { class: 'brand', href: '#/a/' }, h('span', { class: 'brand-badge sm' }, h('img', { class: 'brand-logo', src: config.ada_logo ? '/api/aset/logo' : '/icons/logo.png', alt: 'Logo', width: 36, height: 36 })),
      h('span', { class: 'brand-text' }, h('strong', {}, config.nama_sistem || 'Sistem PASTI'), h('small', {}, user.role === 'superadmin' ? (config.nama_pusat || 'PASTI') : (user.branch_nama || '')))),
    h('div', { class: 'who' }, h('span', { class: 'who-name' }, user.nama), h('span', { class: 'badge badge-info' }, ROLE_LABEL[user.role] || user.role)));
  const main = h('main', { class: 'content', id: 'content', tabindex: '-1' });
  root.append(header, h('div', { class: 'layout' }, sidebar, scrim, main));
  return main;
}
