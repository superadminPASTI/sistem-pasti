// PWA (F-17): daftar service worker dan sepanduk "Pasang aplikasi".
import { h } from './ui.js';

let deferred = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });

export function registerSW() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export function installBanner() {
  if (isStandalone() || localStorage.getItem('pasti_pasang_tutup') === '1') return null;
  const close = () => { localStorage.setItem('pasti_pasang_tutup', '1'); box.remove(); };
  const btn = h('button', { class: 'btn btn-primary btn-sm' }, 'Pasang');
  btn.addEventListener('click', async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice; deferred = null; close(); }
    else help.classList.remove('hidden');
  });
  const help = h('div', { class: 'caption hidden' }, isIos()
    ? 'iPhone: buka dalam Safari, tekan butang Kongsi, kemudian "Add to Home Screen".'
    : 'Android: buka menu ⋮ dalam Chrome, kemudian pilih "Pasang aplikasi" atau "Add to Home screen".');
  const box = h('div', { class: 'install-banner' },
    h('div', {}, h('strong', {}, 'Pasang aplikasi PASTI'), h('div', { class: 'caption' }, 'Buka terus dari skrin utama telefon anda.'), help),
    h('div', { class: 'row-actions' }, btn, h('button', { class: 'btn btn-ghost btn-sm', onclick: close }, 'Tutup')));
  return box;
}
