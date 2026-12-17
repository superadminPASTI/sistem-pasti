// /setup: cipta SuperAdmin pertama dengan SETUP_TOKEN (sekali sahaja; dikunci selepas pengguna pertama wujud).
import { h, field, alertBox, busy } from './ui.js';
import { api } from './api.js';

const root = document.getElementById('app');
const f = {
  setup_token: field({ label: 'Setup token', name: 'setup_token', type: 'password', required: true, hint: 'Nilai secret SETUP_TOKEN yang anda tetapkan di Cloudflare.', attrs: { autocomplete: 'off' } }),
  nama: field({ label: 'Nama penuh', name: 'nama', required: true, attrs: { autocomplete: 'name' } }),
  login_id: field({ label: 'ID log masuk', name: 'login_id', required: true, hint: 'Huruf kecil, nombor, titik atau sengkang. Contoh: pengurus.pasti', attrs: { autocomplete: 'username', autocapitalize: 'none' } }),
  email: field({ label: 'Emel (pilihan)', name: 'email', type: 'email', attrs: { autocomplete: 'email' } }),
  kata_laluan: field({ label: 'Kata laluan', name: 'kata_laluan', type: 'password', required: true, hint: 'Sekurang-kurangnya 10 aksara, ada huruf dan nombor.', attrs: { autocomplete: 'new-password' } }),
  sahkan: field({ label: 'Sahkan kata laluan', name: 'sahkan', type: 'password', required: true, attrs: { autocomplete: 'new-password' } }),
};
const box = alertBox();
const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Cipta SuperAdmin');
const form = h('form', { novalidate: true }, ...Object.values(f), box, btn);
const card = h('div', { class: 'card narrow' }, h('h1', {}, 'Setup Sistem PASTI'), h('p', { class: 'muted' }, 'Cipta akaun SuperAdmin pertama. Halaman ini dikunci selepas akaun pertama wujud.'), form);
root.append(h('main', { class: 'center-page' }, card));

form.addEventListener('submit', (e) => {
  e.preventDefault();
  Object.values(f).forEach((x) => x.setError(''));
  box.show('');
  if (f.kata_laluan.input.value !== f.sahkan.input.value) return f.sahkan.setError('Kata laluan tidak sama.');
  busy(btn, async () => {
    try {
      const r = await api('/setup', { method: 'POST', body: { setup_token: f.setup_token.input.value, nama: f.nama.input.value, login_id: f.login_id.input.value,
        email: f.email.input.value, kata_laluan: f.kata_laluan.input.value } });
      card.replaceChildren(h('h1', {}, 'SuperAdmin dicipta'), h('div', { class: 'alert alert-success' }, r.mesej),
        h('ol', {}, h('li', {}, 'Log masuk di /admin.'), h('li', {}, 'Padam secret SETUP_TOKEN di Cloudflare (Workers > sistem-pasti > Settings > Variables and Secrets).')),
        h('a', { class: 'btn btn-primary', href: '/admin' }, 'Pergi ke log masuk admin'));
    } catch (err) { box.show(err.message); }
  });
});
