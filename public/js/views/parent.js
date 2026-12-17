// Portal parent (R-03): S-16 carian, S-17 yuran anak, S-18 bayar, S-19 status, S-20 resit, S-21 kemaskini, S-22 privasi/terma.
import { h, clear, toast, field, alertBox, busy, rm, dmy, todayMy, statusBadge, selectField, textareaField, showFieldErrors, prepareUpload, apiImg, loading, errorState, emptyState } from '../ui.js';
import { api, ApiError } from '../api.js';
import { receiptPage, receiptModal } from '../receipt.js';
import { installBanner } from '../pwa.js';

function logo(ctx, cls = 'brand-badge') {
  return h('span', { class: cls }, h('img', { class: 'brand-logo', src: ctx.config.ada_logo ? '/api/aset/logo' : '/icons/logo.png', alt: 'Logo' }));
}

/** Rangka halaman parent selepas carian: bar atas + kandungan. */
function shell(root, ctx, { back } = {}) {
  clear(root);
  const keluar = h('button', { class: 'btn btn-ghost btn-sm' }, 'Keluar');
  keluar.addEventListener('click', async () => { try { await api('/p/keluar', { method: 'POST', body: {} }); } catch { /* abaikan */ } ctx.parent = null; ctx.go(''); });
  const top = h('header', { class: 'ptop' },
    back ? h('a', { href: back, class: 'btn btn-ghost btn-sm', style: 'margin-left:0', 'aria-label': 'Kembali' }, '‹') : null,
    logo(ctx, 'brand-badge sm'), h('strong', {}, ctx.config.nama_pusat || 'PASTI'), keluar);
  const main = h('main', { class: 'pwrap', id: 'content', tabindex: '-1' });
  root.append(top, main);
  return main;
}

/** Sesi parent tamat (401): kembali ke carian dengan mesej. */
/** F-13: resit dibuka dalam modal. */
async function openResit(id, ctx) {
  try { const r = await api(`/p/resit/${id}`); receiptModal(r.resit, ctx); } catch (e) { toast(e.message, 'error'); }
}

function handleErr(e, ctx, main, retry) {
  if (e instanceof ApiError && e.status === 401) { ctx.parent = null; ctx.flash = 'Sesi semakan tamat (30 minit). Sila cari semula.'; ctx.go(''); return; }
  main.append(errorState(e.message, retry));
}

// ---------- S-16 ----------
export function renderCari(root, ctx) {
  clear(root);
  const box = alertBox();
  if (ctx.flash) { box.show(ctx.flash, 'info'); ctx.flash = null; }
  const f = field({ label: 'No. IC anak atau No. telefon waris', name: 'nilai', required: true, attrs: { inputmode: 'numeric', autocomplete: 'off', class: 'input big-input', placeholder: 'cth 210101141234 atau 0123456789' } });
  const setuju = h('input', { type: 'checkbox', id: 'setuju' });
  const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Semak Yuran');
  const form = h('form', { novalidate: true }, f,
    h('label', { class: 'check-row', for: 'setuju' }, setuju, h('span', {}, 'Saya waris pelajar ini dan bersetuju dengan ', h('a', { href: '#/privasi' }, 'Notis Privasi'), '.')),
    box, btn);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    box.show(''); f.setError('');
    if (!f.input.value.trim()) return f.setError('Masukkan No. IC anak atau No. telefon waris.');
    if (!setuju.checked) return box.show('Sila tanda persetujuan Notis Privasi dahulu.');
    busy(btn, async () => {
      try {
        const r = await api('/p/cari', { method: 'POST', body: { nilai: f.input.value, setuju: true, versi: ctx.config.versi_notis } });
        ctx.parent = { anak: r.anak };
        ctx.go(r.anak.length === 1 ? `anak/${r.anak[0].id}` : 'anak');
      } catch (err) {
        if (err.kod === 'VERSI_BERUBAH') { location.reload(); return; }
        box.show(err.message);
      }
    });
  });
  const banner = installBanner();
  root.append(h('main', { class: 'hero' },
    h('div', { class: 'hero-head' }, logo(ctx), h('h1', {}, ctx.config.nama_pusat || 'PASTI'), h('p', { class: 'muted' }, 'Semak dan bayar yuran anak anda')),
    banner,
    h('div', { class: 'card' }, form,
      h('p', { class: 'caption', style: 'margin-top:12px' }, 'Satu carian memaparkan semua anak yang berdaftar di bawah waris yang sama.')),
    h('div', { class: 'foot-links' }, h('a', { href: '#/privasi' }, 'Privasi'), h('a', { href: '#/terma' }, 'Terma'), h('a', { href: '/admin' }, 'Log masuk admin'))));
  f.input.focus();
}

async function ensureSession(ctx) {
  if (ctx.parent && ctx.parent.anak) return true;
  try { const r = await api('/p/sesi'); ctx.parent = { anak: r.anak }; return true; } catch { return false; }
}

// ---------- S-17 ----------
export async function renderAnak(root, ctx, [id]) {
  if (!(await ensureSession(ctx))) { ctx.flash = 'Sila buat carian dahulu.'; return ctx.go(''); }
  if (!id) {
    const main = shell(root, ctx);
    main.append(h('h1', {}, 'Anak anda'));
    if (!ctx.parent.anak.length) return main.append(emptyState('Tiada rekod.'));
    for (const a of ctx.parent.anak) {
      main.append(h('a', { class: 'card child-card', href: `#/anak/${a.id}` },
        a.ada_gambar ? apiImg(`/p/anak/${a.id}/gambar`, { class: 'avatar' }) : h('span', { class: 'avatar' }, a.nama.slice(0, 1)),
        h('div', { class: 'grow' }, h('strong', {}, a.nama), h('div', { class: 'caption' }, `${a.cawangan} · Sesi ${a.sesi}${a.umur ? ' · ' + a.umur + ' tahun' : ''}`),
          a.status === 'berhenti' ? h('span', { class: 'badge badge-muted' }, 'Berhenti') : null),
        h('div', { class: 'amt' }, a.tunggakan_sen > 0 ? h('span', { style: 'color:var(--danger)' }, rm(a.tunggakan_sen)) : h('span', { class: 'ok-text' }, 'Tiada tunggakan'),
          a.bil_tertunggak ? h('div', { class: 'caption' }, `${a.bil_tertunggak} bil`) : null)));
    }
    return;
  }
  const main = shell(root, ctx, { back: ctx.parent.anak.length > 1 ? '#/anak' : null });
  main.append(loading());
  let d;
  try { d = await api(`/p/anak/${id}`); } catch (e) { clear(main); return handleErr(e, ctx, main, () => renderAnak(root, ctx, [id])); }
  clear(main);
  const p = d.pelajar;
  main.append(h('div', { class: 'card child-card' },
    p.ada_gambar ? apiImg(`/p/anak/${id}/gambar`, { class: 'avatar' }) : h('span', { class: 'avatar' }, p.nama.slice(0, 1)),
    h('div', { class: 'grow' }, h('strong', {}, p.nama), h('div', { class: 'caption' }, `${p.ic_bertopeng || 'Tiada IC'} · ${p.cawangan}`), h('div', { class: 'caption' }, `Sesi ${p.sesi}${p.umur ? ' · ' + p.umur + ' tahun' : ''}${p.kelas ? ' · ' + p.kelas : ''}`)),
    h('a', { class: 'btn btn-secondary btn-sm', href: `#/kemaskini/${id}` }, 'Kemaskini')));

  const sesiList = [...new Set(d.bil.map((b) => b.sesi))].sort((a, b) => b - a);
  const pilih = new Map();
  const total = h('strong', { class: 'pay-total num' }, rm(0));
  const payBtn = h('button', { class: 'btn btn-primary', disabled: true }, 'Bayar');
  const update = () => {
    let t = 0; for (const v of pilih.values()) t += v.jumlah_sen;
    total.textContent = rm(t); payBtn.disabled = t <= 0;
  };
  payBtn.addEventListener('click', () => {
    ctx.cart = { student_id: id, nama: p.nama, items: [...pilih.values()] };
    ctx.go(`bayar/${id}`);
  });
  const billsBox = h('div', {});
  const renderBills = (sesi) => {
    clear(billsBox);
    const list = d.bil.filter((b) => b.sesi === sesi);
    const card = h('div', { class: 'card', style: 'padding:0' });
    if (!list.length) card.append(h('p', { class: 'muted', style: 'padding:16px' }, 'Tiada bil untuk sesi ini.'));
    for (const b of list) {
      const avail = b.baki_sen - b.proses_sen;
      const row = h('div', { class: 'bill-row' + (b.baki_sen <= 0 ? ' paid' : '') });
      let status;
      if (b.baki_sen <= 0) status = h('span', { class: 'badge badge-success' }, 'Selesai');
      else if (b.proses_sen > 0 && avail <= 0) status = h('span', { class: 'badge badge-warning' }, 'Menunggu pengesahan');
      else if (b.dibayar_sen > 0 || b.proses_sen > 0) status = h('span', { class: 'badge badge-warning' }, `Baki ${rm(avail)}`);
      else status = h('span', { class: 'badge badge-muted' }, 'Belum bayar');
      if (avail > 0) {
        const cb = h('input', { type: 'checkbox', 'aria-label': `Pilih ${b.label}` });
        const amt = h('input', { class: 'input input-sm amt-input hidden', type: 'number', min: '1', step: '0.01', 'aria-label': 'Jumlah bayaran' });
        amt.value = (avail / 100).toFixed(2);
        const sebahagian = h('button', { class: 'btn btn-ghost btn-sm hidden', type: 'button' }, 'Bayar sebahagian');
        sebahagian.addEventListener('click', () => { amt.classList.remove('hidden'); sebahagian.classList.add('hidden'); amt.focus(); });
        const sync = () => {
          if (!cb.checked) { pilih.delete(b.id); sebahagian.classList.add('hidden'); amt.classList.add('hidden'); return update(); }
          if (amt.classList.contains('hidden')) sebahagian.classList.remove('hidden');
          let sen = Math.round(Number(amt.value) * 100);
          if (!Number.isFinite(sen) || sen <= 0) sen = 0;
          if (sen > avail) { sen = avail; amt.value = (avail / 100).toFixed(2); }
          if (sen > 0) pilih.set(b.id, { charge_id: b.id, jumlah_sen: sen, label: b.label }); else pilih.delete(b.id);
          update();
        };
        cb.addEventListener('change', sync); amt.addEventListener('input', sync);
        row.append(cb, h('div', { class: 'grow' }, h('div', {}, b.label), status, sebahagian), h('div', { class: 'amt' }, rm(b.jumlah_sen), amt));
      } else {
        row.append(h('span', { style: 'width:24px' }), h('div', { class: 'grow' }, h('div', {}, b.label), status), h('div', { class: 'amt' }, rm(b.jumlah_sen)));
      }
      card.append(row);
    }
    billsBox.append(card);
  };
  const tunggak = d.bil.reduce((a, b) => a + Math.max(0, b.baki_sen), 0);
  main.append(h('div', { class: 'stat-row' },
    h('div', { class: 'stat' }, h('div', { class: 'l' }, 'Jumlah tunggakan'), h('div', { class: 'v', style: tunggak ? 'color:var(--danger)' : '' }, rm(tunggak)))));
  if (sesiList.length > 1) {
    const sel = selectField({ label: 'Sesi', name: 'sesi', options: sesiList.map((s) => ({ value: s, label: String(s) })), value: sesiList[0] });
    sel.input.addEventListener('change', () => { pilih.clear(); update(); renderBills(Number(sel.input.value)); });
    main.append(sel);
  }
  main.append(h('h2', {}, 'Bil yuran'), billsBox);
  renderBills(sesiList[0]);
  if (d.bil.length) main.append(h('div', { class: 'pay-bar' }, h('div', {}, h('div', { class: 'caption' }, 'Dipilih'), total), payBtn));

  main.append(h('h2', { class: 'mt' }, 'Sejarah bayaran'));
  if (!d.bayaran.length) main.append(h('p', { class: 'muted' }, 'Belum ada bayaran.'));
  for (const b of d.bayaran) {
    main.append(h('div', { class: 'card', style: 'margin-bottom:8px;padding:12px 16px' },
      h('div', { class: 'kv' }, h('div', {}, h('strong', {}, rm(b.jumlah_sen)), ' ', statusBadge(b.status), h('div', { class: 'caption' }, `${b.rujukan} · ${b.kaedah === 'bayarcash' ? 'Online' : 'Upload resit'} · ${dmy(b.created_at)}`),
        b.sebab_tolak ? h('div', { class: 'caption', style: 'color:var(--danger)' }, 'Sebab: ' + b.sebab_tolak) : null),
      b.no_resit ? h('button', { class: 'btn btn-secondary btn-sm', onclick: () => openResit(b.id, ctx) }, 'Resit') : b.status === 'Menunggu Bayaran' ? h('a', { class: 'btn btn-ghost btn-sm', href: `#/status/${b.id}` }, 'Semak') : null)));
  }
}

// ---------- S-18 ----------
export async function renderBayar(root, ctx, [id]) {
  if (!ctx.cart || ctx.cart.student_id !== id || !ctx.cart.items.length) return ctx.go(`anak/${id}`);
  const main = shell(root, ctx, { back: `#/anak/${id}` });
  let awam;
  try { awam = await api('/settings/awam'); } catch (e) { return main.append(errorState(e.message)); }
  const st = awam.tetapan;
  const cart = ctx.cart;
  const jumlah = cart.items.reduce((a, i) => a + i.jumlah_sen, 0);
  main.append(h('h1', {}, 'Bayar Yuran'),
    h('div', { class: 'card' }, h('strong', {}, cart.nama), cart.items.map((i) => h('div', { class: 'kv', style: 'margin-top:6px' }, h('span', {}, i.label), h('span', { class: 'num' }, rm(i.jumlah_sen)))),
      h('div', { class: 'receipt-total' }, h('span', {}, 'Jumlah'), h('strong', { class: 'num' }, rm(jumlah)))));
  const area = h('div', { class: 'mt' });
  const choice = h('div', { class: 'choice mt' });
  const bOnline = h('button', { class: 'btn btn-primary', disabled: !awam.online }, h('span', {}, 'Bayar Online'), h('small', {}, awam.online ? 'FPX / kad / e-wallet' : 'Belum tersedia'));
  const bUpload = h('button', { class: 'btn btn-secondary' }, h('span', {}, 'Upload Resit'), h('small', {}, 'Pindahan bank / QR'));
  choice.append(bOnline, bUpload);
  main.append(choice, area);
  const payerFields = (withEmail) => {
    const f = {
      payer_nama: field({ label: 'Nama pembayar', name: 'payer_nama', required: true, attrs: { autocomplete: 'name' } }),
      payer_telefon: field({ label: 'No. telefon', name: 'payer_telefon', required: true, type: 'tel', attrs: { inputmode: 'tel', autocomplete: 'tel' } }),
    };
    if (withEmail) f.payer_email = field({ label: 'Emel', name: 'payer_email', type: 'email', required: true, hint: 'Bayarcash menghantar resit transaksi ke emel ini.', attrs: { autocomplete: 'email' } });
    return f;
  };
  bOnline.addEventListener('click', () => {
    clear(area);
    const f = payerFields(true);
    const box = alertBox();
    const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, `Teruskan ke Bayarcash (${rm(jumlah)})`);
    const form = h('form', { class: 'card', novalidate: true }, h('h2', {}, 'Bayar Online'), ...Object.values(f), box, btn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(btn, async () => {
        try {
          const r = await api('/p/bayar', { method: 'POST', body: { student_id: id, kaedah: 'online', items: cart.items.map(({ charge_id, jumlah_sen }) => ({ charge_id, jumlah_sen })),
            payer_nama: f.payer_nama.input.value, payer_telefon: f.payer_telefon.input.value, payer_email: f.payer_email.input.value } });
          ctx.cart = null;
          location.href = r.url;
        } catch (err) { if (err.status === 401) return handleErr(err, ctx, main); showFieldErrors(f, err, box); }
      });
    });
    area.append(form); f.payer_nama.input.focus();
  });
  bUpload.addEventListener('click', () => {
    clear(area);
    const bank = st.bank_akaun
      ? h('div', { class: 'bank-box' }, h('div', { class: 'caption' }, 'Pindahan ke akaun'), h('div', {}, st.bank_nama), h('div', { class: 'num' }, st.bank_akaun), h('div', {}, st.bank_pemegang),
        h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: () => navigator.clipboard && navigator.clipboard.writeText(st.bank_akaun).then(() => toast('No. akaun disalin.')) }, 'Salin no. akaun'),
        st.ada_qr ? h('img', { class: 'qr-img', src: '/api/aset/qr', alt: 'Kod QR bayaran' }) : null)
      : h('div', { class: 'alert alert-warning' }, 'Maklumat akaun bank belum disediakan. Sila hubungi admin PASTI atau guna Bayar Online.');
    const f = payerFields(false);
    f.tarikh_bayar = field({ label: 'Tarikh bayaran', name: 'tarikh_bayar', type: 'date', required: true, attrs: { max: todayMy(), value: todayMy() } });
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,application/pdf', class: 'input', id: 'bukti' });
    const fErr = h('div', { class: 'field-error hidden' });
    f.bukti = { setError: (m) => { fErr.textContent = m || ''; fErr.classList.toggle('hidden', !m); } };
    f.catatan = textareaField({ label: 'Catatan (pilihan)', name: 'catatan', max: 300 });
    const box = alertBox();
    const btn = h('button', { class: 'btn btn-primary btn-block btn-main', type: 'submit' }, 'Hantar Bukti Bayaran');
    const form = h('form', { class: 'card', novalidate: true }, h('h2', {}, 'Upload Resit'), bank, f.payer_nama, f.payer_telefon, f.tarikh_bayar,
      h('div', { class: 'field' }, h('label', { for: 'bukti' }, 'Bukti bayaran ', h('span', { class: 'req' }, '*')), file, h('div', { class: 'caption' }, 'Gambar (dimampatkan automatik) atau PDF maks 2 MB.'), fErr), f.catatan, box, btn);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(btn, async () => {
        try {
          f.bukti.setError('');
          if (!file.files[0]) { f.bukti.setError('Sila pilih fail bukti bayaran.'); return; }
          let bukti;
          try { bukti = await prepareUpload(file.files[0], { allowPdf: true, maxBytes: 600 * 1024, maxDim: 2000 }); } catch (er) { f.bukti.setError(er.message); return; }
          const r = await api('/p/bayar', { method: 'POST', body: { student_id: id, kaedah: 'manual', items: cart.items.map(({ charge_id, jumlah_sen }) => ({ charge_id, jumlah_sen })),
            payer_nama: f.payer_nama.input.value, payer_telefon: f.payer_telefon.input.value, tarikh_bayar: f.tarikh_bayar.input.value, catatan: f.catatan.input.value, bukti } });
          ctx.cart = null;
          ctx.go(`status/${r.id}`);
        } catch (err) { if (err.status === 401) return handleErr(err, ctx, main); showFieldErrors(f, err, box); }
      });
    });
    area.append(form);
  });
  if (!awam.online) bUpload.click();
}

// ---------- S-19 ----------
export async function renderStatus(root, ctx, [id]) {
  const main = shell(root, ctx, { back: '#/anak' });
  const box = h('div', { class: 'card status-box', style: 'margin:0 auto' }, loading());
  main.append(box);
  let tries = 0;
  const show = async () => {
    let d;
    try { d = await api(`/p/bayaran/${id}`); } catch (e) {
      clear(box);
      if (e.status === 401) return box.append(h('h1', {}, 'Sesi tamat'), h('p', {}, 'Bayaran anda tetap diproses. Sila cari semula untuk lihat status dan resit.'), h('a', { class: 'btn btn-primary', href: '#/' }, 'Cari semula'));
      return box.append(errorState(e.message, show));
    }
    const b = d.bayaran;
    if (b.kaedah === 'bayarcash' && b.status === 'Menunggu Bayaran' && tries < 8) {
      tries++;
      try { const r = await api(`/p/bayaran/${id}/semak`, { method: 'POST', body: {} }); if (r.status !== 'Menunggu Bayaran') return show(); } catch { /* cuba lagi */ }
      clear(box); box.append(loading(), h('p', {}, 'Mengesahkan bayaran dengan Bayarcash...'), h('p', { class: 'caption' }, b.rujukan));
      return setTimeout(show, 4000);
    }
    clear(box);
    const msg = {
      Diluluskan: ['Bayaran berjaya', 'Terima kasih. Resit rasmi telah dikeluarkan.'],
      'Menunggu Kelulusan': ['Menunggu pengesahan', 'Bukti bayaran diterima. Admin PASTI akan menyemak dan mengesahkan. Resit tersedia selepas disahkan.'],
      'Menunggu Bayaran': ['Belum disahkan', 'Bayaran belum disahkan oleh Bayarcash. Jika duit sudah ditolak, status akan dikemaskini secara automatik. Semak semula sebentar lagi.'],
      Gagal: ['Bayaran gagal', 'Transaksi tidak berjaya. Tiada caj dikenakan. Anda boleh cuba lagi.'],
      Dibatalkan: ['Bayaran dibatalkan', 'Transaksi dibatalkan. Anda boleh cuba lagi.'],
      Ditolak: ['Bayaran ditolak', b.sebab_tolak ? `Sebab: ${b.sebab_tolak}` : 'Sila hubungi admin PASTI.'],
    }[b.status] || [b.status, ''];
    box.append(h('h1', { class: b.status === 'Diluluskan' ? 'ok-text' : '' }, msg[0]), statusBadge(b.status), h('p', { class: 'mt' }, msg[1]),
      h('p', { class: 'num' }, `${b.rujukan} · ${rm(b.jumlah_sen)}`),
      h('div', { class: 'actions' },
        b.no_resit ? h('button', { class: 'btn btn-primary', onclick: () => openResit(b.id, ctx) }, 'Lihat Resit') : null,
        b.status === 'Menunggu Bayaran' ? h('button', { class: 'btn btn-secondary', onclick: () => { tries = 0; show(); } }, 'Semak semula') : null,
        h('a', { class: 'btn btn-secondary', href: `#/anak/${b.student_id}` }, 'Kembali ke yuran')));
  };
  show();
}

// ---------- S-20 ----------
export async function renderResitParent(root, ctx, [id]) {
  const main = shell(root, ctx, { back: '#/anak' });
  try {
    const r = await api(`/p/resit/${id}`);
    main.append(receiptPage(r.resit, ctx));
  } catch (e) { handleErr(e, ctx, main); }
}

// ---------- S-21 ----------
export async function renderKemaskini(root, ctx, [id]) {
  if (!(await ensureSession(ctx))) return ctx.go('');
  const main = shell(root, ctx, { back: `#/anak/${id}` });
  let d;
  try { d = await api(`/p/anak/${id}`); } catch (e) { return handleErr(e, ctx, main); }
  const p = d.pelajar;
  main.append(h('h1', {}, 'Kemaskini maklumat'), h('p', { class: 'muted' }, p.nama));
  // Gambar
  const gBox = alertBox();
  const gFile = h('input', { type: 'file', accept: 'image/*', class: 'input', id: 'gambar' });
  const gBtn = h('button', { class: 'btn btn-secondary', type: 'button' }, 'Muat naik gambar');
  gBtn.addEventListener('click', () => busy(gBtn, async () => {
    try {
      if (!gFile.files[0]) return gBox.show('Pilih gambar dahulu.');
      const up = await prepareUpload(gFile.files[0]);
      await api(`/p/anak/${id}/gambar`, { method: 'POST', body: up });
      toast('Gambar dikemaskini.'); renderKemaskini(root, ctx, [id]);
    } catch (e) { gBox.show(e.message); }
  }));
  main.append(h('section', { class: 'card' }, h('h2', {}, 'Gambar'), p.ada_gambar ? apiImg(`/p/anak/${id}/gambar`, { class: 'avatar-lg' }) : h('p', { class: 'muted' }, 'Tiada gambar.'),
    h('div', { class: 'field mt' }, h('label', { for: 'gambar' }, 'Gambar baharu'), gFile, h('div', { class: 'caption' }, 'Dimampatkan automatik sebelum dihantar.')), gBox, gBtn));
  // Alamat
  const aF = textareaField({ label: 'Alamat baharu', name: 'alamat', max: 300, hint: `Semasa: ${p.alamat || '-'}` });
  const aBox = alertBox();
  const aBtn = h('button', { class: 'btn btn-secondary', type: 'button' }, 'Simpan alamat');
  aBtn.addEventListener('click', () => busy(aBtn, async () => {
    try { await api(`/p/anak/${id}`, { method: 'PUT', body: { alamat: aF.input.value } }); toast('Alamat dikemaskini.'); aF.input.value = ''; } catch (e) { aBox.show(e.message); }
  }));
  main.append(h('section', { class: 'card' }, h('h2', {}, 'Alamat'), aF, aBox, aBtn));
  // Telefon
  const opts = p.waris.map((w) => ({ value: w.indeks, label: `${w.nama || 'Waris ' + (w.indeks + 1)} (${w.telefon || 'tiada telefon'})` }));
  if (opts.length < 3) opts.push({ value: opts.length, label: 'Tambah no. telefon baharu' });
  const wSel = selectField({ label: 'Waris', name: 'waris_indeks', options: opts, value: 0 });
  const tF = field({ label: 'No. telefon baharu', name: 'telefon', type: 'tel', attrs: { inputmode: 'tel' } });
  const icF = field({ label: 'Sahkan: No. IC anak', name: 'ic', attrs: { inputmode: 'numeric', autocomplete: 'off' }, hint: 'Untuk keselamatan, tukar telefon perlu No. IC anak.' });
  const tBox = alertBox();
  const tBtn = h('button', { class: 'btn btn-secondary', type: 'button', disabled: !p.ada_ic }, 'Simpan telefon');
  tBtn.addEventListener('click', () => busy(tBtn, async () => {
    try { await api(`/p/anak/${id}`, { method: 'PUT', body: { waris_indeks: Number(wSel.input.value), telefon_baharu: tF.input.value, ic_sah: icF.input.value } }); toast('No. telefon dikemaskini.'); renderKemaskini(root, ctx, [id]); }
    catch (e) { tBox.show(e.message); }
  }));
  main.append(h('section', { class: 'card' }, h('h2', {}, 'No. telefon waris'), p.ada_ic ? null : h('div', { class: 'alert alert-info' }, 'Rekod anak tiada IC. Hubungi admin PASTI untuk tukar telefon.'), wSel, tF, icF, tBox, tBtn));
}

// ---------- S-22 ----------
export function renderPrivasi(root, ctx, { terma = false } = {}) {
  const main = shell(root, ctx, { back: '#/' });
  const c = ctx.config;
  const hubungi = [c.emel_hubungan, c.telefon_hubungan].filter(Boolean).join(' / ') || 'pejabat PASTI';
  const sec = (t, ...p) => h('section', {}, h('h2', {}, t), ...p.map((x) => (typeof x === 'string' ? h('p', {}, x) : x)));
  if (terma) {
    main.append(h('article', { class: 'card prose' }, h('h1', {}, 'Terma Penggunaan'),
      sec('Penggunaan', `Sistem ini disediakan oleh ${c.nama_pusat} untuk waris menyemak dan membayar yuran anak. Hanya waris yang sah boleh membuat carian.`),
      sec('Bayaran', 'Bayaran online diproses oleh Bayarcash. Bayaran melalui upload resit hanya selesai selepas disahkan oleh admin. Resit rasmi dikeluarkan selepas bayaran disahkan.'),
      sec('Tanggungjawab waris', 'Pastikan maklumat yang dikemaskini adalah betul. Jangan kongsi skrin atau pautan sesi dengan orang lain. Sesi tamat selepas 30 minit.'),
      sec('Hubungi', `Pertanyaan: ${hubungi}.`)));
    return;
  }
  main.append(h('article', { class: 'card prose' }, h('h1', {}, 'Notis Privasi'),
    h('p', { class: 'caption' }, `Versi ${c.versi_notis}. Notis ini dibuat selaras dengan Akta Perlindungan Data Peribadi 2010.`),
    sec('Siapa kami', `${c.nama_pusat} ialah pengawal data bagi maklumat pelajar dan waris dalam sistem ini. Pembekal sistem bertindak sebagai pemproses data bagi pihak ${c.nama_pusat}.`),
    sec('Data yang dikumpul', h('ul', {}, ['Nama, No. IC, jantina, umur dan gambar pelajar', 'Nama dan No. telefon waris', 'Alamat', 'Rekod yuran, bayaran dan bukti bayaran'].map((x) => h('li', {}, x)))),
    sec('Tujuan', 'Pendaftaran pelajar, pengurusan yuran, pengesahan bayaran, pengeluaran resit dan menghubungi waris berkaitan yuran.'),
    sec('Siapa boleh akses', 'Pengurus PASTI (SuperAdmin), admin cawangan berkenaan bagi pelajar cawangannya, dan waris bagi anak sendiri. IC, telefon dan alamat dipaparkan bertopeng di portal waris. Fail disimpan dalam Google Drive milik PASTI dan tidak dikongsi secara awam.'),
    sec('Pembayaran online', 'Bayaran online diproses oleh Bayarcash. Nama, emel dan telefon pembayar dihantar kepada Bayarcash untuk memproses transaksi.'),
    sec('Tempoh simpanan', 'Rekod kewangan disimpan mengikut keperluan undang-undang dan audit. Data pelajar yang berhenti disimpan sebagai rekod sejarah.'),
    sec('Hak anda', `Anda boleh meminta akses atau pembetulan data anak anda. Hubungi: ${hubungi}.`),
    sec('Persetujuan', 'Dengan menanda kotak persetujuan semasa carian, anda mengesahkan anda waris pelajar dan bersetuju data diproses untuk tujuan di atas.')));
}
