// SuperAdmin: S-12 cawangan, S-11 admin & kebenaran, S-13 tetapan (Drive, backup, aset), S-14 audit log.
import { h, clear, toast, field, alertBox, busy, modal, rm, fmtDate, selectField, textareaField, showFieldErrors, prepareUpload, pager, emptyState, errorState, loading, badge } from '../ui.js';
import { api } from '../api.js';
import { pageHead, branches } from './admin.js';

// ---------- S-12 ----------
export async function renderCawangan(main, ctx) {
  const body = h('div', {});
  main.append(pageHead('Cawangan', h('button', { class: 'btn btn-primary', onclick: () => form(null) }, 'Tambah cawangan')), body);
  async function load() {
    ctx.branches = null;
    clear(body).append(loading());
    let list;
    try { list = await branches(ctx); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!list.length) return body.append(emptyState('Belum ada cawangan. Tambah cawangan dahulu sebelum import pelajar.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Nama', 'Kod resit', 'Bulanan', 'Tahunan', 'Pelajar aktif', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, list.map((b) => h('tr', {}, h('td', {}, b.nama, b.telefon ? h('div', { class: 'caption' }, b.telefon) : null), h('td', { class: 'mono' }, b.kod_resit),
        h('td', { class: 'num' }, rm(b.yuran_bulanan_sen)), h('td', { class: 'num' }, rm(b.yuran_tahunan_sen)), h('td', {}, b.bil_pelajar),
        h('td', {}, b.aktif ? badge('Aktif', 'success') : badge('Tidak aktif')), h('td', {}, h('button', { class: 'btn btn-ghost btn-sm', onclick: () => form(b) }, 'Edit'))))))));
  }
  function form(b) {
    const f = {
      nama: field({ label: 'Nama cawangan', name: 'nama', required: true, attrs: { value: b ? b.nama : '', placeholder: "cth PASTI AL-FATH" } }),
      kod_resit: field({ label: 'Kod resit', name: 'kod_resit', required: true, hint: 'Huruf/nombor sahaja. Resit: KOD-TAHUN-000001. Tidak boleh ditukar selepas resit pertama.', attrs: { value: b ? b.kod_resit : '' } }),
      yuran_bulanan: field({ label: 'Yuran bulanan lalai (RM)', name: 'yuran_bulanan', type: 'number', attrs: { step: '0.01', min: '0', value: b ? (b.yuran_bulanan_sen / 100).toFixed(2) : '' } }),
      yuran_tahunan: field({ label: 'Yuran tahunan / pendaftaran lalai (RM)', name: 'yuran_tahunan', type: 'number', attrs: { step: '0.01', min: '0', value: b ? (b.yuran_tahunan_sen / 100).toFixed(2) : '' } }),
      telefon: field({ label: 'Telefon', name: 'telefon', attrs: { value: b ? b.telefon || '' : '' } }),
      alamat: textareaField({ label: 'Alamat (dicetak pada resit)', name: 'alamat', value: b ? b.alamat || '' : '', max: 300 }),
      aktif: selectField({ label: 'Status', name: 'aktif', value: b ? String(b.aktif) : '1', options: [{ value: '1', label: 'Aktif' }, { value: '0', label: 'Tidak aktif' }] }),
    };
    const box = alertBox();
    modal({ title: b ? 'Edit cawangan' : 'Tambah cawangan', body: h('div', {}, box, ...Object.values(f)), actions: [
      { label: 'Batal', onClick: (c) => c() },
      { label: 'Simpan', class: 'btn-primary', onClick: (c, btn) => busy(btn, async () => {
        const p = { nama: f.nama.input.value, kod_resit: f.kod_resit.input.value, yuran_bulanan: f.yuran_bulanan.input.value || 0, yuran_tahunan: f.yuran_tahunan.input.value || 0,
          telefon: f.telefon.input.value, alamat: f.alamat.input.value, aktif: f.aktif.input.value === '1' };
        try { await (b ? api(`/branches/${b.id}`, { method: 'PUT', body: p }) : api('/branches', { method: 'POST', body: p })); c(); toast('Disimpan.'); load(); } catch (e) { showFieldErrors(f, e, box); }
      }) }] });
  }
  load();
}

// ---------- S-11 ----------
function tempPasswordModal(nama, pw) {
  modal({ title: 'Kata laluan sementara', body: h('div', {},
    h('p', {}, `Berikan kata laluan ini kepada ${nama} secara peribadi (bersemuka atau panggilan). Ia dipaparkan sekali sahaja. Pengguna wajib menukarnya semasa log masuk pertama.`),
    h('p', { class: 'code', style: 'font-size:1.3rem' }, pw),
    h('button', { class: 'btn btn-secondary btn-sm', onclick: () => navigator.clipboard && navigator.clipboard.writeText(pw).then(() => toast('Disalin.')) }, 'Salin')) });
}

export async function renderPengguna(main, ctx) {
  const body = h('div', {});
  const permBox = h('div', {});
  main.append(pageHead('Admin & Kebenaran', h('button', { class: 'btn btn-primary', onclick: () => form(null) }, 'Tambah admin')), body,
    h('h2', { class: 'mt' }, 'Kebenaran Admin Cawangan'), h('p', { class: 'caption' }, 'Terpakai kepada semua admin cawangan. SuperAdmin sentiasa boleh semua. Admin hanya nampak data cawangan sendiri.'), permBox);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api('/users'); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Nama', 'ID', 'Peranan', 'Cawangan', 'Log masuk terakhir', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((u) => h('tr', {}, h('td', {}, u.nama, u.email ? h('div', { class: 'caption' }, u.email) : null), h('td', { class: 'mono' }, u.login_id),
        h('td', {}, u.role === 'superadmin' ? 'SuperAdmin' : 'Admin Cawangan'), h('td', {}, u.branch_nama || '-'), h('td', {}, fmtDate(u.last_login_at, true)),
        h('td', {}, u.aktif ? badge('Aktif', 'success') : badge('Dinyahaktif', 'danger'), u.must_change_password ? h('div', { class: 'caption' }, 'Belum tukar kata laluan') : null),
        h('td', {}, h('div', { class: 'row-actions' },
          h('button', { class: 'btn btn-ghost btn-sm', onclick: () => form(u) }, 'Edit'),
          u.id !== ctx.state.user.id ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => toggle(u) }, u.aktif ? 'Nyahaktif' : 'Aktifkan') : null,
          u.id !== ctx.state.user.id ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => reset(u) }, 'Reset kata laluan') : null))))))));
  }
  async function form(u) {
    const list = await branches(ctx);
    const f = {
      nama: field({ label: 'Nama', name: 'nama', required: true, attrs: { value: u ? u.nama : '' } }),
      login_id: u ? null : field({ label: 'ID log masuk', name: 'login_id', required: true, hint: 'Huruf kecil, nombor, titik, sengkang. Contoh: admin.alfath', attrs: { autocapitalize: 'none' } }),
      email: field({ label: 'Emel (pilihan)', name: 'email', type: 'email', attrs: { value: u ? u.email || '' : '' } }),
      role: selectField({ label: 'Peranan', name: 'role', value: u ? u.role : 'admin', options: [{ value: 'admin', label: 'Admin Cawangan' }, { value: 'superadmin', label: 'SuperAdmin' }] }),
      branch_id: selectField({ label: 'Cawangan', name: 'branch_id', value: u ? u.branch_id || '' : '', options: [{ value: '', label: 'Pilih' }, ...list.map((b) => ({ value: b.id, label: b.nama }))] }),
    };
    const sync = () => f.branch_id.classList.toggle('hidden', f.role.input.value !== 'admin');
    f.role.input.addEventListener('change', sync); sync();
    const box = alertBox();
    modal({ title: u ? 'Edit admin' : 'Tambah admin', body: h('div', {}, box, ...Object.values(f)), actions: [
      { label: 'Batal', onClick: (c) => c() },
      { label: 'Simpan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        const p = { nama: f.nama.input.value, email: f.email.input.value, role: f.role.input.value, branch_id: f.branch_id.input.value };
        if (f.login_id) p.login_id = f.login_id.input.value;
        try {
          if (u) { await api(`/users/${u.id}`, { method: 'PUT', body: p }); c(); toast('Disimpan.'); }
          else { const r = await api('/users', { method: 'POST', body: p }); c(); tempPasswordModal(p.nama, r.kata_laluan_sementara); }
          load();
        } catch (e) { showFieldErrors(f, e, box); }
      }) }] });
  }
  function toggle(u) {
    modal({ title: u.aktif ? 'Nyahaktif admin' : 'Aktifkan admin', body: h('p', {}, u.aktif ? `${u.nama} akan dilog keluar serta-merta dan tidak boleh log masuk.` : `${u.nama} boleh log masuk semula.`),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Sahkan', class: u.aktif ? 'btn-danger' : 'btn-primary', onClick: (c, b) => busy(b, async () => {
        try { await api(`/users/${u.id}/aktif`, { method: 'POST', body: { aktif: !u.aktif } }); c(); toast('Dikemaskini.'); load(); } catch (e) { c(); toast(e.message, 'error'); }
      }) }] });
  }
  function reset(u) {
    modal({ title: 'Reset kata laluan', body: h('p', {}, `Jana kata laluan sementara baharu untuk ${u.nama}? Semua sesi aktifnya akan ditamatkan.`),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Reset', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        try { const r = await api(`/users/${u.id}/reset`, { method: 'POST', body: {} }); c(); tempPasswordModal(u.nama, r.kata_laluan_sementara); load(); } catch (e) { c(); toast(e.message, 'error'); }
      }) }] });
  }
  async function loadPerms() {
    clear(permBox).append(loading());
    let d;
    try { d = await api('/permissions'); } catch (e) { clear(permBox); return permBox.append(errorState(e.message, loadPerms)); }
    clear(permBox);
    const boxes = {};
    const card = h('div', { class: 'card' }, d.items.map((p) => {
      const cb = h('input', { type: 'checkbox', id: `perm-${p.tindakan}`, checked: !!p.admin_dibenarkan });
      boxes[p.tindakan] = cb;
      return h('label', { class: 'perm-row', for: `perm-${p.tindakan}` }, h('span', {}, p.label || p.tindakan), cb);
    }));
    const btn = h('button', { class: 'btn btn-primary' }, 'Simpan kebenaran');
    btn.addEventListener('click', () => busy(btn, async () => {
      try { const r = await api('/permissions', { method: 'PUT', body: Object.fromEntries(Object.entries(boxes).map(([k, v]) => [k, v.checked])) }); toast(`${r.diubah} kebenaran diubah.`); } catch (e) { toast(e.message, 'error'); }
    }));
    card.append(btn);
    permBox.append(card);
  }
  load(); loadPerms();
}

// ---------- S-13 ----------
const LABEL = {
  nama_sistem: 'Nama sistem', nama_pusat: 'Nama pusat / organisasi', singkatan: 'Singkatan', alamat_pusat: 'Alamat pusat (resit)', footer: 'Nota kaki resit',
  label_tahunan: 'Label yuran tahunan', label_bulanan: 'Label yuran bulanan', bank_nama: 'Nama bank', bank_akaun: 'No. akaun bank', bank_pemegang: 'Nama pemegang akaun',
  warna_utama: 'Warna utama (#RRGGBB)', emel_hubungan: 'Emel untuk dihubungi', telefon_hubungan: 'Telefon untuk dihubungi', wa_templat: 'Templat mesej WhatsApp',
};
const LONG = new Set(['alamat_pusat', 'footer', 'wa_templat']);

export async function renderTetapan(main, ctx) {
  const q = ctx.query();
  if (q.get('drive') === 'ok') toast('Google Drive berjaya disambung.');
  else if (q.get('drive')) toast(`Sambungan Drive gagal: ${q.get('sebab') || q.get('drive')}`, 'error');
  if (q.get('drive')) history.replaceState(null, '', '#/a/tetapan');
  main.append(loading());
  let d;
  try { d = await api('/settings'); } catch (e) { clear(main); return main.append(errorState(e.message)); }
  clear(main);
  const t = d.tetapan;
  main.append(pageHead('Tetapan'));

  // Status sambungan
  const dr = d.drive;
  const driveCard = h('div', { class: 'card' }, h('h2', {}, 'Google Drive'),
    h('p', {}, dr.tersambung ? h('span', {}, badge('Tersambung', 'success'), ` ${dr.akaun || ''} (${dr.sumber === 'secret' ? 'secret Cloudflare' : 'disambung dari sini'})`) : badge('Belum disambung', 'danger')),
    !dr.disediakan ? h('div', { class: 'alert alert-warning' }, 'DRIVE_CLIENT_SECRET / GOOGLE_CLIENT_ID belum ditetapkan di Cloudflare. Lihat docs/DEPLOY.md langkah Google Cloud.') : null,
    h('p', { class: 'caption' }, `Semakan terakhir: ${t.drive_ping_terakhir || '-'}. Backup terakhir: ${t.backup_terakhir ? fmtDate(t.backup_terakhir, true) : 'belum pernah'}.`));
  const acts = h('div', { class: 'actions' });
  if (dr.disediakan) {
    const sambung = h('button', { class: 'btn btn-primary' }, dr.tersambung ? 'Sambung semula' : 'Sambung Google Drive');
    sambung.addEventListener('click', () => busy(sambung, async () => { try { const r = await api('/drive/sambung', { method: 'POST', body: {} }); location.href = r.url; } catch (e) { toast(e.message, 'error'); } }));
    acts.append(sambung);
  }
  if (dr.tersambung) {
    const uji = h('button', { class: 'btn btn-secondary' }, 'Uji sambungan');
    uji.addEventListener('click', () => busy(uji, async () => { try { const r = await api('/drive/status?uji=1'); toast(r.uji === 'ok' ? 'Drive OK.' : `Gagal: ${r.uji}`, r.uji === 'ok' ? 'success' : 'error'); } catch (e) { toast(e.message, 'error'); } }));
    const putus = h('button', { class: 'btn btn-ghost' }, 'Putuskan');
    putus.addEventListener('click', () => modal({ title: 'Putuskan Google Drive', body: h('p', {}, 'Fail sedia ada kekal dalam Drive, tetapi gambar, bukti dan backup baharu tidak boleh disimpan sehingga disambung semula.'),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Putuskan', class: 'btn-danger', onClick: (c, b) => busy(b, async () => {
        try { await api('/drive/putus', { method: 'POST', body: { sahkan: true } }); c(); toast('Drive diputuskan.'); ctx.go('a/tetapan'); } catch (e) { c(); toast(e.message, 'error'); } }) }] }));
    acts.append(uji, putus);
  }
  driveCard.append(acts);

  const bc = d.bayarcash;
  const bcCard = h('div', { class: 'card' }, h('h2', {}, 'Bayarcash'),
    h('p', {}, bc.sedia ? h('span', {}, badge('Sedia', 'success'), ` Mod: ${bc.mod || 'production'}`) : badge('Belum dikonfigurasi', 'warning')),
    h('p', { class: 'caption' }, `Callback URL: ${location.origin}/api/gateway/callback · Return URL: ${location.origin}/api/gateway/return`),
    !bc.sedia ? h('p', { class: 'caption' }, 'Tetapkan secret BAYARCASH_API_TOKEN, BAYARCASH_API_SECRET_KEY dan BAYARCASH_PORTAL_KEY di Cloudflare. Sehingga itu parent hanya boleh upload resit.') : null);

  // Backup
  const bkList = h('div', {});
  const bkNow = h('button', { class: 'btn btn-primary' }, 'Backup ke Drive sekarang');
  bkNow.addEventListener('click', () => busy(bkNow, async () => { try { const r = await api('/backup', { method: 'POST', body: {} }); toast(`Backup disimpan (${r.baris || ''} baris).`); loadBk(); } catch (e) { toast(e.message, 'error'); } }));
  const bkCard = h('div', { class: 'card' }, h('h2', {}, 'Backup'), h('p', { class: 'caption' }, 'Backup automatik setiap Ahad ke folder Backup dalam Drive. Simpan juga salinan ke komputer sebulan sekali.'),
    h('div', { class: 'actions' }, bkNow, h('a', { class: 'btn btn-secondary', href: '/api/backup/muat-turun' }, 'Muat turun ke komputer')), bkList);
  async function loadBk() {
    try {
      const r = await api('/backup?had=5');
      clear(bkList).append(r.items.length ? h('ul', {}, r.items.map((x) => h('li', { class: 'caption' }, `${fmtDate(x.created_at, true)} · ${x.nama_asal} · ${Math.round(x.saiz / 1024)} KB`))) : h('p', { class: 'caption' }, 'Belum ada backup dalam Drive.'));
    } catch { /* abaikan */ }
  }
  loadBk();

  // Aset
  // F-16: pilih fail -> pratonton -> muat naik; boleh buang.
  const asset = (jenis, label, ada) => {
    const inp = h('input', { type: 'file', accept: 'image/png,image/jpeg', class: 'input' });
    const prev = h('img', { class: 'asset-preview hidden', alt: `Pratonton ${label}` });
    const cur = ada ? h('img', { src: `/api/aset/${jenis}?v=${Date.now()}`, alt: label, class: 'asset-preview' }) : h('p', { class: 'caption' }, 'Belum ada.');
    inp.addEventListener('change', () => {
      if (prev.src) URL.revokeObjectURL(prev.src);
      if (inp.files[0]) { prev.src = URL.createObjectURL(inp.files[0]); prev.classList.remove('hidden'); } else prev.classList.add('hidden');
    });
    const b = h('button', { class: 'btn btn-primary btn-sm' }, `Muat naik ${label}`);
    b.addEventListener('click', () => busy(b, async () => {
      try {
        if (!inp.files[0]) return toast('Pilih fail dahulu.', 'error');
        const up = await prepareUpload(inp.files[0], { maxBytes: 340 * 1024, maxDim: 1000 });
        await api('/settings/aset', { method: 'POST', body: { jenis, ...up } }); toast(`${label} dikemaskini.`); ctx.config = await api('/config'); ctx.go('a/tetapan');
      } catch (e) { toast(e.message, 'error'); }
    }));
    const buang = ada ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => modal({ title: `Buang ${label}`, body: h('p', {}, jenis === 'qr' ? 'Parent tidak lagi nampak kod QR semasa Upload Resit.' : 'Logo lalai akan digunakan pada header dan resit.'),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Buang', class: 'btn-danger', onClick: (c, bt) => busy(bt, async () => {
        try { await api(`/settings/aset/${jenis}/buang`, { method: 'POST', body: {} }); c(); toast(`${label} dibuang.`); ctx.config = await api('/config'); ctx.go('a/tetapan'); } catch (e) { c(); toast(e.message, 'error'); }
      }) }] }) }, 'Buang') : null;
    return h('div', { class: 'field' }, h('label', {}, label), h('div', { class: 'caption' }, 'Semasa:'), cur, inp, prev, h('div', { class: 'row-actions' }, b, buang));
  };
  const asetCard = h('div', { class: 'card' }, h('h2', {}, 'Logo & QR bayaran'), h('div', { class: 'grid-2' }, asset('logo', 'Logo', !!t.logo_file_id), asset('qr', 'Kod QR (DuitNow)', !!t.qr_file_id)));

  // Tetapan teks
  const f = {};
  for (const k of Object.keys(LABEL)) f[k] = LONG.has(k) ? textareaField({ label: LABEL[k], name: k, value: t[k] || '', max: k === 'wa_templat' ? 600 : 300 }) : field({ label: LABEL[k], name: k, attrs: { value: t[k] || '' } });
  f.wa_templat.append(h('div', { class: 'caption' }, 'Pemboleh ubah: {waris} {pelajar} {pusat} {jumlah} {butiran} {pautan}'));
  const naik = h('input', { type: 'checkbox', id: 'naik_versi' });
  const box = alertBox();
  const save = h('button', { class: 'btn btn-primary' }, 'Simpan tetapan');
  save.addEventListener('click', () => busy(save, async () => {
    try {
      const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.input.value]));
      if (naik.checked) body.naik_versi_notis = true;
      await api('/settings', { method: 'PUT', body }); box.show(''); toast('Tetapan disimpan.');
      ctx.config = await api('/config');
    } catch (e) { showFieldErrors(f, e, box); }
  }));
  const formCard = h('div', { class: 'card' }, h('h2', {}, 'Maklumat pusat, resit dan bank'), h('div', { class: 'grid-2' }, Object.entries(f).filter(([k]) => !LONG.has(k)).map(([, v]) => v)),
    f.alamat_pusat, f.footer, f.wa_templat,
    h('label', { class: 'check-row', for: 'naik_versi' }, naik, h('span', {}, `Naikkan versi notis privasi (semasa: ${t.versi_notis_privasi || '1'}). Waris perlu bersetuju semula.`)), box, save);

  // F-07: hidup/matikan bil automatik + Jana Sekarang.
  const autoOn = t.auto_bil_aktif !== '0';
  const autoBtn = h('button', { class: `btn ${autoOn ? 'btn-secondary' : 'btn-primary'}` }, autoOn ? 'Matikan bil automatik' : 'Hidupkan bil automatik');
  autoBtn.addEventListener('click', () => busy(autoBtn, async () => {
    try { await api('/settings', { method: 'PUT', body: { auto_bil_aktif: autoOn ? '0' : '1' } }); toast(autoOn ? 'Bil automatik dimatikan.' : 'Bil automatik dihidupkan.'); ctx.go('a/tetapan'); } catch (e) { toast(e.message, 'error'); }
  }));
  const now = new Date(Date.now() + 8 * 3600000);
  const jana = h('button', { class: 'btn btn-primary' }, 'Jana Sekarang');
  jana.addEventListener('click', () => modal({ title: 'Jana bil bulan ini', body: h('p', {}, `Jana bil bulanan ${now.getUTCMonth() + 1}/${now.getUTCFullYear()} untuk semua pelajar aktif di semua cawangan. Bil yang sudah wujud tidak digandakan.`),
    actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Jana', class: 'btn-primary', onClick: (c, bt) => busy(bt, async () => {
      try { const r = await api('/charges/jana', { method: 'POST', body: { jenis: 'bulanan', sesi: now.getUTCFullYear(), bulan: now.getUTCMonth() + 1 } }); c(); toast(`${r.baharu} bil baharu dijana.`); } catch (e) { c(); toast(e.message, 'error'); }
    }) }] }));
  const bilCard = h('div', { class: 'card' }, h('h2', {}, 'Bil automatik'),
    h('p', {}, autoOn ? badge('Hidup', 'success') : badge('Mati', 'warning'), ' Bil bulanan dijana setiap hari pada 01:17 pagi untuk bulan semasa (pelajar aktif, yuran lebih RM0).'),
    h('p', { class: 'caption' }, `Jana automatik terakhir: ${t.bil_auto_terakhir || '-'}`),
    h('div', { class: 'actions' }, autoBtn, jana));
  main.append(driveCard, bcCard, bilCard, bkCard, asetCard, formCard);
}

// ---------- S-14 ----------
export async function renderAudit(main) {
  const f = { tindakan: '', dari: '', hingga: '', page: 1 };
  const t = field({ label: 'Tindakan (cth LULUS_BAYARAN)', name: 'tindakan' });
  const dari = field({ label: 'Dari', name: 'dari', type: 'date' });
  const hingga = field({ label: 'Hingga', name: 'hingga', type: 'date' });
  const btn = h('button', { class: 'btn btn-secondary' }, 'Tapis');
  btn.addEventListener('click', () => { Object.assign(f, { tindakan: t.input.value, dari: dari.input.value, hingga: hingga.input.value, page: 1 }); load(); });
  const body = h('div', {});
  main.append(pageHead('Audit Log'), h('p', { class: 'caption' }, 'Rekod tidak boleh diubah atau dipadam.'), h('div', { class: 'filter-grid' }, t, dari, hingga, h('div', { class: 'field' }, h('label', {}, ' '), btn)), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api('/audit?' + new URLSearchParams(f)); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.items.length) return body.append(emptyState('Tiada rekod.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Masa', 'Oleh', 'Tindakan', 'Entiti', 'Ringkasan', 'IP'].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((a) => h('tr', {}, h('td', {}, fmtDate(a.masa, true)), h('td', {}, a.oleh || 'Sistem/Waris'), h('td', { class: 'mono' }, a.tindakan),
        h('td', {}, a.entiti || '-'), h('td', { class: 'caption' }, a.ringkasan || ''), h('td', { class: 'mono caption' }, a.ip || '')))))),
      pager(d.page, d.per_page, d.total, (p) => { f.page = p; load(); }));
  }
  load();
}
