// Admin: S-01 log masuk, S-02 dashboard, S-03/S-04 pelajar, S-05 import, S-06 guru, akaun.
import { h, clear, toast, field, alertBox, busy, modal, rm, dmy, fmtDate, yearMy, BULAN, statusBadge, selectField, textareaField, showFieldErrors,
  prepareUpload, apiImg, pager, emptyState, errorState, loading, loadScript, badge, BULAN_PENUH } from '../ui.js';
import { api } from '../api.js';
import { canPerm } from '../nav.js';
import { receiptModal } from '../receipt.js';

// ---------- Pembantu dikongsi ----------
/** F-13: resit admin dibuka dalam modal. */
export async function openResitAdmin(paymentId, ctx) {
  try { const r = await api(`/payments/${paymentId}/resit`); receiptModal(r.resit, ctx); } catch (e) { toast(e.message, 'error'); }
}
export async function branches(ctx) {
  if (!ctx.branches) ctx.branches = (await api('/branches')).items;
  return ctx.branches;
}
/** Penapis cawangan (SuperAdmin sahaja). Pulangkan null untuk admin cawangan. */
export async function branchFilter(ctx, value, onChange, { all = true, label = 'Cawangan' } = {}) {
  if (ctx.state.user.role !== 'superadmin') return null;
  const list = await branches(ctx);
  const sel = selectField({ label, name: 'branch_id', value, options: [...(all ? [{ value: '', label: 'Semua cawangan' }] : [{ value: '', label: 'Pilih cawangan' }]), ...list.map((b) => ({ value: b.id, label: b.nama }))] });
  if (onChange) sel.input.addEventListener('change', () => onChange(sel.input.value));
  return sel;
}
export function sesiOptions(extra = 1) {
  const y = yearMy();
  const out = [];
  for (let s = y + extra; s >= 2024; s--) out.push({ value: s, label: String(s) });
  return out;
}
export function pageHead(title, ...actions) {
  return h('div', { class: 'page-head' }, h('h1', {}, title), actions.length ? h('div', { class: 'row-actions' }, actions) : null);
}
const can = (ctx, p) => canPerm(ctx.state.user, p);

// ---------- S-01 ----------
export function renderLogin(root, ctx, { mesej } = {}) {
  const id = field({ label: 'ID log masuk atau emel', name: 'login_id', required: true, attrs: { autocomplete: 'username', autocapitalize: 'none' } });
  const pw = field({ label: 'Kata laluan', name: 'kata_laluan', type: 'password', required: true, attrs: { autocomplete: 'current-password', maxlength: '128' } });
  const box = alertBox();
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Log Masuk');
  const form = h('form', { novalidate: true }, id, pw, box, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    box.show('');
    if (!id.input.value.trim() || !pw.input.value) return box.show('Masukkan ID dan kata laluan.');
    busy(btn, async () => {
      try {
        const r = await api('/auth/login', { method: 'POST', body: { login_id: id.input.value, kata_laluan: pw.input.value } });
        ctx.state.user = r.user; ctx.branches = null; ctx.go('a/');
      } catch (err) { box.show(err.message); pw.input.value = ''; }
    });
  });
  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('div', { class: 'auth-head' }, h('div', { class: 'brand-badge' }, h('img', { class: 'brand-logo', src: ctx.config.ada_logo ? '/api/aset/logo' : '/icons/logo.png', alt: 'Logo', width: 56, height: 56 })),
      h('div', {}, h('h1', {}, ctx.config.nama_sistem || 'Sistem PASTI'), h('p', { class: 'muted' }, 'Log masuk admin'))),
    mesej ? h('div', { class: 'alert alert-info', role: 'status' }, mesej) : null,
    form,
    h('p', { class: 'auth-foot' }, 'Lupa kata laluan? Minta SuperAdmin tetapkan semula.'),
    h('p', { class: 'auth-foot' }, h('a', { href: '#/' }, 'Ke portal waris')))));
  id.input.focus();
}

export function passwordForm({ onDone, submitLabel = 'Tukar Kata Laluan' }) {
  const f = {
    lama: field({ label: 'Kata laluan semasa', name: 'lama', type: 'password', required: true, attrs: { autocomplete: 'current-password' } }),
    baharu: field({ label: 'Kata laluan baharu', name: 'baharu', type: 'password', required: true, hint: 'Sekurang-kurangnya 10 aksara, ada huruf dan nombor.', attrs: { autocomplete: 'new-password' } }),
    sahkan: field({ label: 'Sahkan kata laluan baharu', name: 'sahkan', type: 'password', required: true, attrs: { autocomplete: 'new-password' } }),
  };
  const box = alertBox();
  const btn = h('button', { class: 'btn btn-primary', type: 'submit' }, submitLabel);
  const form = h('form', { novalidate: true }, ...Object.values(f), box, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    Object.values(f).forEach((x) => x.setError('')); box.show('');
    if (f.baharu.input.value !== f.sahkan.input.value) return f.sahkan.setError('Kata laluan tidak sama.');
    busy(btn, async () => {
      try {
        const r = await api('/account/password', { method: 'POST', body: { lama: f.lama.input.value, baharu: f.baharu.input.value } });
        form.reset(); onDone(r.user);
      } catch (err) {
        if (err.kod === 'KATA_LALUAN_SALAH') f.lama.setError(err.message);
        else if (err.kod === 'KATA_LALUAN_LEMAH') f.baharu.setError(err.message);
        else box.show(err.message);
      }
    });
  });
  return form;
}

export function renderTukarPaksa(root, ctx) {
  root.append(h('main', { class: 'center-page' }, h('div', { class: 'card narrow' },
    h('h1', {}, 'Tukar Kata Laluan'),
    h('p', { class: 'muted' }, 'Anda menggunakan kata laluan sementara. Sila tetapkan kata laluan baharu dahulu.'),
    passwordForm({ submitLabel: 'Simpan dan Teruskan', onDone: async () => { ctx.state.user = (await api('/me')).user; ctx.go('a/'); } }),
    h('p', { class: 'auth-foot' }, h('button', { class: 'btn btn-ghost', onclick: () => ctx.logout() }, 'Log keluar')))));
}

export function renderAkaun(main, ctx) {
  const u = ctx.state.user;
  main.append(pageHead('Akaun Saya'),
    h('div', { class: 'card' }, h('dl', { class: 'dl' },
      h('dt', {}, 'Nama'), h('dd', {}, u.nama), h('dt', {}, 'ID log masuk'), h('dd', {}, u.login_id), h('dt', {}, 'Emel'), h('dd', {}, u.email || '-'),
      h('dt', {}, 'Peranan'), h('dd', {}, u.role === 'superadmin' ? 'SuperAdmin' : `Admin Cawangan (${u.branch_nama})`))),
    h('div', { class: 'card' }, h('h2', {}, 'Tukar kata laluan'), passwordForm({ onDone: () => toast('Kata laluan ditukar.') })));
}

// ---------- S-02 ----------
export async function renderDashboard(main, ctx) {
  const q = ctx.query();
  let sesi = Number(q.get('sesi')) || yearMy();
  let branch = q.get('branch_id') || '';
  const body = h('div', {});
  const sesiSel = selectField({ label: 'Sesi', name: 'sesi', options: sesiOptions(), value: sesi });
  const bf = await branchFilter(ctx, branch, (v) => { branch = v; load(); });
  sesiSel.input.addEventListener('change', () => { sesi = Number(sesiSel.input.value); load(); });
  const cari = field({ label: 'Cari pelajar (nama/IC/telefon)', name: 'cari', attrs: { type: 'search' } });
  cari.input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && cari.input.value.trim()) ctx.go(`a/pelajar?q=${encodeURIComponent(cari.input.value.trim())}`); });
  main.append(pageHead('Dashboard'), h('div', { class: 'filter-grid' }, sesiSel, bf, cari), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api(`/dashboard?sesi=${sesi}&branch_id=${encodeURIComponent(branch)}`); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    for (const a of d.amaran) body.append(h('div', { class: 'alert alert-warning' }, a.mesej, ' ', h('a', { href: '#/a/tetapan' }, 'Ke Tetapan')));
    const stat = (label, value, extra, href) => h(href ? 'a' : 'div', { class: 'stat' + (href ? ' stat-link' : ''), href }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value num' }, value), extra ? h('div', { class: 'caption' }, extra) : null);
    const pct = d.dibil_sen ? Math.round((d.dibayar_sen / d.dibil_sen) * 100) : 0;
    body.append(h('div', { class: 'stat-row' },
      stat('Pelajar aktif', String(d.pelajar_aktif), `${d.pelajar} jumlah sesi ${d.sesi}`, '#/a/pelajar'),
      stat('Kutipan', rm(d.kutipan_sen), `${d.bil_bayaran} bayaran diluluskan`),
      stat('Tunggakan', rm(d.tunggakan_sen), `${pct}% bil telah dibayar`, '#/a/pelajar?tunggak=1'),
      stat('Menunggu pengesahan', String(d.menunggu_kelulusan), 'Bukti bayaran untuk disemak', '#/a/bayaran?status=Menunggu%20Kelulusan')));
    const max = Math.max(1, ...d.kutipan_bulanan.map((x) => x.jumlah_sen));
    body.append(h('div', { class: 'card' }, h('h2', {}, `Kutipan bulanan ${d.sesi}`),
      h('div', { class: 'bar-chart', role: 'img', 'aria-label': 'Carta kutipan bulanan' }, d.kutipan_bulanan.map((x) =>
        h('div', { class: 'bar', title: `${BULAN[x.bulan]}: ${rm(x.jumlah_sen)}` }, h('span', { style: `height:${Math.round((x.jumlah_sen / max) * 100)}%` })))),
      h('div', { class: 'bar-labels' }, d.kutipan_bulanan.map((x) => h('span', {}, BULAN[x.bulan]))),
      h('table', { class: 'table mt' }, h('thead', {}, h('tr', {}, h('th', {}, 'Bulan'), h('th', { class: 'num' }, 'Kutipan'))),
        h('tbody', {}, d.kutipan_bulanan.filter((x) => x.jumlah_sen).map((x) => h('tr', {}, h('td', {}, BULAN_PENUH[x.bulan]), h('td', { class: 'num' }, rm(x.jumlah_sen))))))));
    const sc = [];
    if (d.boleh.jana) sc.push(h('a', { class: 'shortcut', href: '#/a/bil' }, `Jana bil ${BULAN[d.bulan_semasa]}`));
    if (d.boleh.sahkan) sc.push(h('a', { class: 'shortcut', href: '#/a/bayaran?status=Menunggu%20Kelulusan' }, 'Sahkan bayaran'));
    if (can(ctx, 'pelajar_tambah')) sc.push(h('a', { class: 'shortcut', href: '#/a/pelajar?baru=1' }, 'Tambah pelajar'));
    if (can(ctx, 'matrix_lihat')) sc.push(h('a', { class: 'shortcut', href: '#/a/matrix' }, 'Matrix yuran'));
    sc.push(h('a', { class: 'shortcut', href: '#/a/transaksi' }, 'Rekod transaksi'));
    if (can(ctx, 'laporan_export')) sc.push(h('a', { class: 'shortcut', href: '#/a/laporan' }, 'Laporan'));
    if (sc.length) body.append(h('div', { class: 'shortcut-grid' }, sc));
  }
  load();
}

// ---------- S-03 / S-04 ----------
export async function renderPelajar(main, ctx, [id]) {
  if (id) return renderPelajarDetail(main, ctx, id);
  const q = ctx.query();
  const f = { q: q.get('q') || '', status: q.get('status') || 'aktif', sesi: q.get('sesi') || '', branch_id: q.get('branch_id') || '', tunggak: q.get('tunggak') || '', page: 1 };
  const tambah = can(ctx, 'pelajar_tambah') ? h('button', { class: 'btn btn-primary', onclick: () => studentForm(ctx, null, () => load()) }, 'Tambah pelajar') : null;
  main.append(pageHead('Pelajar', tambah, can(ctx, 'pelajar_import') ? h('a', { class: 'btn btn-secondary', href: '#/a/import' }, 'Import') : null));
  const cari = field({ label: 'Cari nama, IC atau telefon', name: 'q', attrs: { value: f.q, type: 'search' } });
  const st = selectField({ label: 'Status', name: 'status', value: f.status, options: [{ value: 'aktif', label: 'Aktif' }, { value: 'berhenti', label: 'Berhenti' }, { value: 'semua', label: 'Semua' }] });
  const ss = selectField({ label: 'Sesi', name: 'sesi', value: f.sesi, options: [{ value: '', label: 'Semua sesi' }, ...sesiOptions()] });
  const tg = selectField({ label: 'Tunggakan', name: 'tunggak', value: f.tunggak, options: [{ value: '', label: 'Semua' }, { value: '1', label: 'Ada tunggakan' }] });
  const bf = await branchFilter(ctx, f.branch_id, (v) => { f.branch_id = v; f.page = 1; load(); });
  let t;
  cari.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { f.q = cari.input.value; f.page = 1; load(); }, 350); });
  for (const [k, el] of [['status', st], ['sesi', ss], ['tunggak', tg]]) el.input.addEventListener('change', () => { f[k] = el.input.value; f.page = 1; load(); });
  const body = h('div', {});
  main.append(h('div', { class: 'filter-grid' }, cari, st, ss, tg, bf), body);
  async function load() {
    clear(body).append(loading());
    const qs = new URLSearchParams({ q: f.q, status: f.status, sesi: f.sesi, branch_id: f.branch_id, tunggak: f.tunggak, page: f.page });
    let d;
    try { d = await api('/students?' + qs); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.items.length) return body.append(emptyState('Tiada pelajar dijumpai.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Nama', 'IC', 'Cawangan', 'Sesi/Umur', 'Waris', 'Tunggakan', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((s) => h('tr', { class: 'clickable', onclick: (e) => { if (!e.target.closest('a,button')) ctx.go(`a/pelajar/${s.id}`); } },
        h('td', {}, h('a', { href: `#/a/pelajar/${s.id}` }, s.nama), s.status === 'berhenti' ? h('div', {}, badge('Berhenti')) : null),
        h('td', { class: 'mono' }, s.ic_no || h('span', { class: 'muted' }, 'Tiada')),
        h('td', {}, s.branch_nama), h('td', {}, `${s.sesi}${s.umur ? ' / ' + s.umur + ' thn' : ''}${s.kelas ? ' · ' + s.kelas : ''}`),
        h('td', {}, s.waris.map((w) => h('div', { class: 'caption' }, `${w.nama || '-'} ${w.telefon ? '0' + w.telefon : ''}`))),
        h('td', { class: 'num' }, s.tunggakan_sen > 0 ? h('span', { style: 'color:var(--danger)' }, rm(s.tunggakan_sen)) : h('span', { class: 'ok-text' }, '0.00')),
        h('td', {}, h('a', { class: 'btn btn-ghost btn-sm', href: `#/a/pelajar/${s.id}` }, 'Buka'))))))),
    pager(d.page, d.per_page, d.total, (p) => { f.page = p; load(); }));
  }
  load();
  if (q.get('baru') === '1' && tambah) studentForm(ctx, null, () => load());
}

/** Borang tambah/kemaskini pelajar (modal). */
async function studentForm(ctx, s, onSaved) {
  const isSuper = ctx.state.user.role === 'superadmin';
  const list = isSuper ? await branches(ctx) : [];
  const teachers = (await api('/teachers')).items.filter((t) => t.aktif);
  const waris = (s && s.waris) || [];
  const f = {
    nama: field({ label: 'Nama pelajar', name: 'nama', required: true, attrs: { value: s ? s.nama : '' } }),
    ic_no: field({ label: 'No. IC / MyKid', name: 'ic_no', hint: 'Boleh dibiarkan kosong; parent kemudian hanya boleh cari guna telefon.', attrs: { value: s ? s.ic_no || '' : '', inputmode: 'numeric', maxlength: '14' } }),
    jantina: selectField({ label: 'Jantina', name: 'jantina', value: s ? s.jantina || '' : '', options: [{ value: '', label: '-' }, { value: 'L', label: 'Lelaki' }, { value: 'P', label: 'Perempuan' }] }),
    branch_id: isSuper ? selectField({ label: 'Cawangan', name: 'branch_id', required: true, value: s ? s.branch_id : '', options: [{ value: '', label: 'Pilih' }, ...list.map((b) => ({ value: b.id, label: b.nama }))] }) : null,
    sesi: selectField({ label: 'Sesi', name: 'sesi', value: s ? s.sesi : yearMy(), options: sesiOptions() }),
    umur: selectField({ label: 'Umur / tahun', name: 'umur', value: s ? s.umur || '' : '', options: [{ value: '', label: '-' }, ...[2, 3, 4, 5, 6, 7].map((x) => ({ value: x, label: `${x} tahun` }))] }),
    kelas: field({ label: 'Nama kelas (pilihan)', name: 'kelas', attrs: { value: s ? s.kelas || '' : '' } }),
    teacher_id: selectField({ label: 'Guru', name: 'teacher_id', value: s ? s.teacher_id || '' : '', options: [{ value: '', label: '-' }, ...teachers.map((t) => ({ value: t.id, label: `${t.nama}${isSuper ? ' (' + t.branch_nama + ')' : ''}` }))] }),
    alamat: textareaField({ label: 'Alamat', name: 'alamat', value: s ? s.alamat || '' : '', max: 300 }),
    yuran_bulanan: field({ label: 'Yuran bulanan (RM)', name: 'yuran_bulanan', type: 'number', hint: 'Kosong = ikut kadar cawangan.', attrs: { step: '0.01', min: '0', value: s ? (s.yuran_bulanan_sen / 100).toFixed(2) : '' } }),
    yuran_tahunan: field({ label: 'Yuran tahunan / pendaftaran (RM)', name: 'yuran_tahunan', type: 'number', hint: 'Kosong = ikut kadar cawangan.', attrs: { step: '0.01', min: '0', value: s ? (s.yuran_tahunan_sen / 100).toFixed(2) : '' } }),
  };
  const wRows = [0, 1, 2].map((i) => {
    const n = field({ label: `Waris ${i + 1}: nama`, name: `wn${i}`, attrs: { value: waris[i] ? waris[i].nama || '' : '' } });
    const t = field({ label: `Waris ${i + 1}: telefon`, name: `wt${i}`, type: 'tel', attrs: { value: waris[i] && waris[i].telefon ? '0' + waris[i].telefon : '', inputmode: 'tel' } });
    return { n, t };
  });
  const wErr = h('div', { class: 'field-error hidden' });
  f.waris = { setError: (m) => { wErr.textContent = m || ''; wErr.classList.toggle('hidden', !m); } };
  const box = alertBox();
  const body = h('div', {}, box, h('div', { class: 'grid-2' }, f.nama, f.ic_no, f.jantina, f.branch_id, f.sesi, f.umur, f.kelas, f.teacher_id, f.yuran_bulanan, f.yuran_tahunan), f.alamat,
    h('h3', {}, 'Waris (maks 3)'), h('div', { class: 'grid-2' }, wRows.flatMap((w) => [w.n, w.t])), wErr);
  modal({ title: s ? 'Kemaskini pelajar' : 'Tambah pelajar', body, wide: true, actions: [
    { label: 'Batal', onClick: (close) => close() },
    { label: 'Simpan', class: 'btn-primary', onClick: (close, btn) => busy(btn, async () => {
      const payload = { nama: f.nama.input.value, ic_no: f.ic_no.input.value, jantina: f.jantina.input.value, sesi: f.sesi.input.value, umur: f.umur.input.value,
        kelas: f.kelas.input.value, teacher_id: f.teacher_id.input.value, alamat: f.alamat.input.value, yuran_bulanan: f.yuran_bulanan.input.value, yuran_tahunan: f.yuran_tahunan.input.value,
        waris: wRows.map((w) => ({ nama: w.n.input.value, telefon: w.t.input.value })) };
      if (f.branch_id) payload.branch_id = f.branch_id.input.value;
      try {
        const r = s ? await api(`/students/${s.id}`, { method: 'PUT', body: payload }) : await api('/students', { method: 'POST', body: payload });
        close(); toast(s ? 'Pelajar dikemaskini.' : 'Pelajar ditambah.');
        if (r.amaran) toast(r.amaran, 'error');
        onSaved(r);
      } catch (err) { showFieldErrors(f, err, box); }
    }) },
  ] });
}

async function renderPelajarDetail(main, ctx, id) {
  main.append(loading());
  let d;
  try { d = await api(`/students/${id}`); } catch (e) { clear(main); return main.append(errorState(e.message)); }
  clear(main);
  const s = d.pelajar;
  const reload = () => { clear(main); renderPelajarDetail(main, ctx, id); };
  const acts = [];
  if (can(ctx, 'pelajar_edit')) acts.push(h('button', { class: 'btn btn-secondary', onclick: () => studentForm(ctx, s, reload) }, 'Kemaskini'));
  if (can(ctx, 'pelajar_status')) acts.push(h('button', { class: 'btn btn-secondary', onclick: () => {
    const to = s.status === 'aktif' ? 'berhenti' : 'aktif';
    modal({ title: to === 'berhenti' ? 'Tandakan berhenti' : 'Aktifkan semula', body: h('p', {}, to === 'berhenti' ? `${s.nama} tidak akan menerima bil baharu. Rekod dan tunggakan lama kekal.` : `${s.nama} akan menerima bil semula.`),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Sahkan', class: to === 'berhenti' ? 'btn-danger' : 'btn-primary', onClick: (c, b) => busy(b, async () => {
        try { await api(`/students/${id}/status`, { method: 'POST', body: { status: to } }); c(); toast('Status dikemaskini.'); reload(); } catch (e) { toast(e.message, 'error'); }
      }) }] });
  } }, s.status === 'aktif' ? 'Tanda berhenti' : 'Aktifkan semula'));
  if (can(ctx, 'whatsapp')) acts.push(h('button', { class: 'btn btn-secondary', onclick: () => waModal(id) }, 'Peringatan WhatsApp'));
  main.append(h('a', { class: 'back', href: '#/a/pelajar' }, '‹ Senarai pelajar'), pageHead(s.nama, ...acts));

  const photo = s.gambar_file_id ? apiImg(`/files/${s.gambar_file_id}`, { class: 'avatar-lg' }) : h('div', { class: 'avatar-lg avatar-empty' }, s.nama.slice(0, 1));
  const gInput = h('input', { type: 'file', accept: 'image/*', class: 'hidden' });
  gInput.addEventListener('change', async () => {
    try { const up = await prepareUpload(gInput.files[0]); await api(`/students/${id}/gambar`, { method: 'POST', body: up }); toast('Gambar dikemaskini.'); reload(); } catch (e) { toast(e.message, 'error'); }
  });
  main.append(h('div', { class: 'card profile' }, h('div', { class: 'photo' }, photo, can(ctx, 'pelajar_gambar') ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => gInput.click() }, 'Tukar gambar') : null, gInput),
    h('dl', { class: 'dl profile-body' },
      h('dt', {}, 'Status'), h('dd', {}, s.status === 'aktif' ? badge('Aktif', 'success') : badge(`Berhenti ${s.tarikh_berhenti ? dmy(s.tarikh_berhenti) : ''}`)),
      h('dt', {}, 'No. IC'), h('dd', { class: 'mono' }, s.ic_no || 'Tiada'),
      h('dt', {}, 'Jantina'), h('dd', {}, s.jantina === 'L' ? 'Lelaki' : s.jantina === 'P' ? 'Perempuan' : '-'),
      h('dt', {}, 'Cawangan'), h('dd', {}, s.branch_nama),
      h('dt', {}, 'Sesi / umur'), h('dd', {}, `${s.sesi}${s.umur ? ' / ' + s.umur + ' tahun' : ''}${s.kelas ? ' · ' + s.kelas : ''}`),
      h('dt', {}, 'Guru'), h('dd', {}, s.guru || '-'),
      h('dt', {}, 'Yuran'), h('dd', {}, `Bulanan ${rm(s.yuran_bulanan_sen)} · Tahunan ${rm(s.yuran_tahunan_sen)}`),
      h('dt', {}, 'Alamat'), h('dd', {}, s.alamat || '-'),
      h('dt', {}, 'Waris'), h('dd', {}, s.waris.length ? s.waris.map((w) => h('div', {}, `${w.nama || '-'} · ${w.telefon ? '0' + w.telefon : 'tiada telefon'}`)) : '-'),
      d.adik_beradik.length ? [h('dt', {}, 'Adik-beradik'), h('dd', {}, d.adik_beradik.map((a) => h('div', {}, h('a', { href: `#/a/pelajar/${a.id}` }, a.nama))))] : null)));

  const tunggak = d.bil.reduce((a, c) => a + Math.max(0, c.baki_sen), 0);
  const tambahLain = can(ctx, 'yuran_lain') ? h('a', { class: 'btn btn-secondary btn-sm', href: `#/a/bil?pelajar=${id}` }, 'Tambah yuran lain') : null;
  main.append(h('div', { class: 'page-head' }, h('h2', {}, `Bil (tunggakan ${rm(tunggak)})`), tambahLain));
  if (!d.bil.length) main.append(emptyState('Tiada bil.'));
  else main.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, ['Bil', 'Sesi', 'Jumlah', 'Dibayar', 'Proses', 'Baki', 'Status', ''].map((x) => h('th', {}, x)))),
    h('tbody', {}, d.bil.map((c) => h('tr', {},
      h('td', {}, c.label), h('td', {}, c.sesi), h('td', { class: 'num' }, rm(c.jumlah_sen)), h('td', { class: 'num' }, rm(c.dibayar_sen)),
      h('td', { class: 'num' }, c.proses_sen ? rm(c.proses_sen) : '-'), h('td', { class: 'num' }, rm(c.baki_sen)),
      h('td', {}, c.status !== 'aktif' ? badge('Dibatalkan') : c.baki_sen <= 0 ? badge('Selesai', 'success') : c.dibayar_sen > 0 ? badge('Separa', 'warning') : badge('Belum', 'danger')),
      h('td', {}, c.status === 'aktif' && !c.dibayar_sen && !c.proses_sen && can(ctx, 'bil_batal') ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => cancelChargeModal(c, reload) }, 'Batal') : null)))))));

  main.append(h('h2', { class: 'mt' }, 'Bayaran'));
  if (!d.bayaran.length) main.append(emptyState('Belum ada bayaran.'));
  else main.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, ['Rujukan', 'Tarikh', 'Kaedah', 'Jumlah', 'Status', 'Resit'].map((x) => h('th', {}, x)))),
    h('tbody', {}, d.bayaran.map((p) => h('tr', {},
      h('td', {}, h('a', { href: `#/a/bayaran/${p.id}` }, p.rujukan)), h('td', {}, dmy(p.tarikh_bayar || p.created_at)), h('td', {}, p.kaedah === 'bayarcash' ? 'Online' : 'Upload resit'),
      h('td', { class: 'num' }, rm(p.jumlah_sen)), h('td', {}, statusBadge(p.status)), h('td', {}, p.no_resit ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => openResitAdmin(p.id, ctx) }, p.no_resit) : '-')))))));
}

export function cancelChargeModal(c, done) {
  const sebab = textareaField({ label: 'Sebab pembatalan', name: 'sebab', required: true, max: 200 });
  modal({ title: `Batal bil: ${c.label}`, body: h('div', {}, h('p', {}, 'Bil yang dibatalkan tidak dikira dalam tunggakan. Tindakan ini direkod dalam audit log.'), sebab), actions: [
    { label: 'Tutup', onClick: (cl) => cl() },
    { label: 'Batalkan bil', class: 'btn-danger', onClick: (cl, b) => busy(b, async () => {
      try { await api(`/charges/${c.id}/batal`, { method: 'POST', body: { sebab: sebab.input.value } }); cl(); toast('Bil dibatalkan.'); done(); } catch (e) { sebab.setError(e.message); }
    }) }] });
}

/** F-21: pilih bulan / yuran tahunan yang dimasukkan dalam mesej, kemudian buka wa.me. */
async function waModal(id) {
  let d;
  try { d = await api(`/students/${id}/wa`); } catch (e) { return toast(e.message, 'error'); }
  const boxes = d.bil.map((b) => ({ b, cb: h('input', { type: 'checkbox', checked: true }) }));
  const out = h('div', {});
  const draw = (x) => {
    clear(out).append(h('p', {}, `Jumlah dalam mesej: ${rm(x.jumlah_sen)}`),
      x.links.map((l) => h('div', { class: 'card', style: 'padding:12px' }, h('strong', {}, `${l.nama || 'Waris'} (0${l.telefon})`), h('p', { class: 'caption pre' }, l.mesej),
        h('a', { class: 'btn btn-primary btn-sm', href: l.url, target: '_blank', rel: 'noopener' }, 'Buka WhatsApp'))));
  };
  let t;
  const refresh = () => { clearTimeout(t); t = setTimeout(async () => {
    const ids = boxes.filter((x) => x.cb.checked).map((x) => x.b.id);
    if (!ids.length) { clear(out).append(h('p', { class: 'caption' }, 'Pilih sekurang-kurangnya satu bil.')); return; }
    try { draw(await api(`/students/${id}/wa?bil=${ids.join(',')}`)); } catch (e) { clear(out).append(errorState(e.message)); }
  }, 300); };
  boxes.forEach((x) => x.cb.addEventListener('change', refresh));
  draw(d);
  modal({ title: 'Peringatan WhatsApp', wide: true, body: h('div', {},
    h('p', { class: 'caption' }, 'Pilih bil yang mahu dimasukkan dalam mesej:'),
    h('div', { class: 'col-picks' }, boxes.map((x) => h('label', {}, x.cb, `${x.b.label} (${rm(x.b.baki_sen)})`))), out) });
}

// ---------- S-05 Import ----------
export async function renderImport(main, ctx) {
  main.append(pageHead('Import Pelajar'),
    h('div', { class: 'card' }, h('p', {}, 'Muat naik fail Excel (.xlsx) atau CSV. Header yang dikenali:'),
      h('p', { class: 'caption' }, 'Nama, IC (atau No IC/MyKid), Jantina, Tahun (sesi), Kelas (umur), Cawangan (nama atau kod resit), Nama Waris, No Tel Waris (boleh beberapa nombor dipisah koma atau format ["012..","013.."]), Alamat, Yuran Pendaftaran, Yuran Bulanan, Nama Kelas.'),
      h('p', { class: 'caption' }, 'Sistem papar pratonton dahulu. Hanya baris tanpa ralat disimpan. Baris dengan IC yang sudah wujud ditolak.')));
  const file = h('input', { type: 'file', accept: '.xlsx,.xls,.csv', class: 'input', id: 'fail' });
  const bf = await branchFilter(ctx, '', null, { all: false, label: 'Cawangan lalai (jika lajur Cawangan kosong)' });
  const sesi = selectField({ label: 'Sesi lalai (jika lajur Tahun kosong)', name: 'sesi_default', options: sesiOptions(), value: yearMy() });
  const box = alertBox();
  const btn = h('button', { class: 'btn btn-primary' }, 'Semak fail');
  const out = h('div', {});
  main.append(h('div', { class: 'card' }, h('div', { class: 'field' }, h('label', { for: 'fail' }, 'Fail'), file), h('div', { class: 'grid-2' }, bf, sesi), box, btn), out);
  let rows = null; let nama = '';
  const send = (simpan) => api('/students/import', { method: 'POST', body: { rows, nama_fail: nama, simpan, sesi_default: sesi.input.value, branch_default: bf ? bf.input.value || null : null } });
  btn.addEventListener('click', () => busy(btn, async () => {
    box.show(''); clear(out);
    try {
      if (!file.files[0]) return box.show('Pilih fail dahulu.');
      await loadScript('/vendor/xlsx.full.min.js');
      nama = file.files[0].name;
      const wb = window.XLSX.read(await file.files[0].arrayBuffer(), { type: 'array' });
      rows = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      if (!rows.length) return box.show('Fail kosong.');
      const r = await send(false);
      const ring = r.ringkasan;
      const simpan = h('button', { class: 'btn btn-primary', disabled: !(ring.ok + ring.amaran) }, `Simpan ${ring.ok + ring.amaran} baris`);
      simpan.addEventListener('click', () => busy(simpan, async () => {
        try {
          const s = await send(true);
          clear(out).append(h('div', { class: 'alert alert-success' }, `${s.berjaya} pelajar diimport.`),
            s.ralat.length ? h('div', { class: 'card' }, h('h3', {}, `${s.ralat.length} baris tidak diimport`), h('ul', {}, s.ralat.map((x) => h('li', {}, `Baris ${x.baris}: ${x.mesej}`)))) : null,
            h('a', { class: 'btn btn-secondary', href: '#/a/pelajar' }, 'Lihat senarai pelajar'));
          rows = null; file.value = '';
        } catch (e) { toast(e.message, 'error'); }
      }));
      out.append(h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, 'Jumlah baris'), h('div', { class: 'stat-value' }, String(ring.jumlah))),
        h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, 'OK'), h('div', { class: 'stat-value ok-text' }, String(ring.ok))),
        h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, 'Amaran'), h('div', { class: 'stat-value' }, String(ring.amaran))),
        h('div', { class: 'stat' }, h('div', { class: 'stat-label' }, 'Ralat'), h('div', { class: 'stat-value', style: 'color:var(--danger)' }, String(ring.ralat)))),
        h('div', { class: 'actions' }, simpan),
        h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, ['Baris', 'Status', 'Nama', 'IC', 'Cawangan', 'Sesi/Umur', 'Waris', 'Bulanan', 'Tahunan', 'Mesej'].map((x) => h('th', {}, x)))),
          h('tbody', {}, r.rows.map((x) => h('tr', {}, h('td', {}, x.baris),
            h('td', {}, x.status === 'ok' ? badge('OK', 'success') : x.status === 'amaran' ? badge('Amaran', 'warning') : badge('Ralat', 'danger')),
            h('td', {}, x.nama), h('td', { class: 'mono' }, x.ic_bertopeng || '-'), h('td', {}, x.cawangan || '-'), h('td', {}, `${x.sesi}${x.umur ? '/' + x.umur : ''}`),
            h('td', {}, x.bil_waris), h('td', { class: 'num' }, x.yuran_bulanan_sen !== null ? rm(x.yuran_bulanan_sen) : '-'), h('td', { class: 'num' }, x.yuran_tahunan_sen !== null ? rm(x.yuran_tahunan_sen) : '-'),
            h('td', { class: 'caption' }, x.mesej.join(' '))))))));
    } catch (e) { box.show(e.message); }
  }));

  // Naik sesi (akhir tahun)
  const dari = selectField({ label: 'Dari sesi', name: 'dari', options: sesiOptions(0), value: yearMy() });
  const tamat = h('input', { type: 'checkbox', id: 'tamat' });
  const umurTamat = field({ label: 'Umur tamat', name: 'umur_tamat', type: 'number', attrs: { value: '6', min: '4', max: '8' } });
  const bf2 = await branchFilter(ctx, '', null);
  const nbtn = h('button', { class: 'btn btn-secondary' }, 'Naikkan sesi');
  nbtn.addEventListener('click', () => {
    const d = Number(dari.input.value);
    modal({ title: 'Sahkan naik sesi', body: h('p', {}, `Semua pelajar aktif sesi ${d} akan dipindah ke sesi ${d + 1} dan umur dinaikkan satu tahun.${tamat.checked ? ` Pelajar berumur ${umurTamat.input.value} tahun ke atas ditanda berhenti (tamat).` : ''}`),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Sahkan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        try {
          const r = await api('/students/naik-sesi', { method: 'POST', body: { dari: d, ke: d + 1, naik_umur: true, tamatkan: tamat.checked, umur_tamat: umurTamat.input.value, branch_id: bf2 ? bf2.input.value || null : null } });
          c(); toast(`${r.dinaikkan} pelajar dinaikkan${r.ditamatkan ? `, ${r.ditamatkan} tamat` : ''}.`);
        } catch (e) { toast(e.message, 'error'); }
      }) }] });
  });
  main.append(h('div', { class: 'card mt' }, h('h2', {}, 'Naik sesi (hujung tahun)'), h('p', { class: 'caption' }, 'Guna selepas sesi tamat. Bil sesi lama dan tunggakan kekal.'),
    h('div', { class: 'grid-2' }, dari, bf2, umurTamat), h('label', { class: 'check-row', for: 'tamat' }, tamat, h('span', {}, 'Tandakan pelajar umur tamat sebagai berhenti')), nbtn));

  // Sejarah import
  try {
    const hst = await api('/import-batches');
    if (hst.items.length) main.append(h('div', { class: 'card mt' }, h('h2', {}, 'Sejarah import'), h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Tarikh', 'Fail', 'Berjaya', 'Ralat', 'Oleh'].map((x) => h('th', {}, x)))),
      h('tbody', {}, hst.items.map((x) => h('tr', {}, h('td', {}, fmtDate(x.created_at, true)), h('td', {}, x.nama_fail), h('td', {}, x.bil_berjaya), h('td', {}, x.bil_ralat), h('td', {}, x.oleh || '-'))))))));
  } catch { /* abaikan */ }
}

// ---------- S-06 Guru ----------
export async function renderGuru(main, ctx) {
  const isSuper = ctx.state.user.role === 'superadmin';
  const boleh = can(ctx, 'guru_urus');
  const body = h('div', {});
  main.append(pageHead('Guru', boleh ? h('button', { class: 'btn btn-primary', onclick: () => form(null) }, 'Tambah guru') : null), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api('/teachers'); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.items.length) return body.append(emptyState('Belum ada guru.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Nama', 'Telefon', 'Kelas', isSuper ? 'Cawangan' : null, 'Pelajar', 'Status', ''].filter(Boolean).map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((t) => h('tr', {}, h('td', {}, t.nama), h('td', {}, t.telefon ? '0' + t.telefon : '-'), h('td', {}, t.kelas || '-'), isSuper ? h('td', {}, t.branch_nama) : null,
        h('td', {}, t.bil_pelajar), h('td', {}, t.aktif ? badge('Aktif', 'success') : badge('Tidak aktif')),
        h('td', {}, boleh ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => form(t) }, 'Edit') : null)))))));
  }
  async function form(t) {
    const list = isSuper ? await branches(ctx) : [];
    const f = {
      nama: field({ label: 'Nama', name: 'nama', required: true, attrs: { value: t ? t.nama : '' } }),
      telefon: field({ label: 'Telefon', name: 'telefon', type: 'tel', attrs: { value: t && t.telefon ? '0' + t.telefon : '' } }),
      kelas: field({ label: 'Kelas', name: 'kelas', attrs: { value: t ? t.kelas || '' : '' } }),
      branch_id: isSuper ? selectField({ label: 'Cawangan', name: 'branch_id', value: t ? t.branch_id : '', options: [{ value: '', label: 'Pilih' }, ...list.map((b) => ({ value: b.id, label: b.nama }))] }) : null,
      aktif: selectField({ label: 'Status', name: 'aktif', value: t ? String(t.aktif) : '1', options: [{ value: '1', label: 'Aktif' }, { value: '0', label: 'Tidak aktif' }] }),
    };
    const box = alertBox();
    modal({ title: t ? 'Edit guru' : 'Tambah guru', body: h('div', {}, box, ...Object.values(f)), actions: [
      { label: 'Batal', onClick: (c) => c() },
      { label: 'Simpan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        const p = { nama: f.nama.input.value, telefon: f.telefon.input.value, kelas: f.kelas.input.value, aktif: f.aktif.input.value === '1', branch_id: f.branch_id ? f.branch_id.input.value : undefined };
        try { await (t ? api(`/teachers/${t.id}`, { method: 'PUT', body: p }) : api('/teachers', { method: 'POST', body: p })); c(); toast('Disimpan.'); load(); } catch (e) { showFieldErrors(f, e, box); }
      }) }] });
  }
  load();
}
