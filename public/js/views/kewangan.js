// Admin kewangan: S-07 bil & yuran, S-08 bayaran & pengesahan, S-09 matrix, S-10 laporan, resit, log Bayarcash.
import { h, clear, toast, field, alertBox, busy, modal, rm, dmy, fmtDate, yearMy, BULAN, BULAN_PENUH, statusBadge, selectField, textareaField, showFieldErrors,
  pager, emptyState, errorState, loading, badge, exportXlsx, exportPdf, todayMy, previewFile } from '../ui.js';
import { api } from '../api.js';
import { canPerm } from '../nav.js';
import { branchFilter, sesiOptions, pageHead, cancelChargeModal, openResitAdmin } from './admin.js';
import { receiptPage } from '../receipt.js';

const can = (ctx, p) => canPerm(ctx.state.user, p);

// ---------- S-07 ----------
export async function renderBil(main, ctx) {
  const q = ctx.query();
  const isSuper = ctx.state.user.role === 'superadmin';
  let sesi = yearMy(); let branch = '';
  main.append(pageHead('Bil & Yuran'));

  if (can(ctx, 'bil_jana')) {
    const jenis = selectField({ label: 'Jenis bil', name: 'jenis', value: 'bulanan', options: [{ value: 'bulanan', label: 'Bulanan' }, { value: 'tahunan', label: 'Tahunan / pendaftaran' }] });
    const js = selectField({ label: 'Sesi', name: 'sesi', options: sesiOptions(), value: yearMy() });
    const bl = selectField({ label: 'Bulan', name: 'bulan', value: new Date().getMonth() + 1, options: BULAN_PENUH.slice(1).map((b, i) => ({ value: i + 1, label: b })) });
    const jb = await branchFilter(ctx, '', null);
    jenis.input.addEventListener('change', () => bl.classList.toggle('hidden', jenis.input.value !== 'bulanan'));
    const btn = h('button', { class: 'btn btn-primary' }, 'Jana bil');
    btn.addEventListener('click', () => busy(btn, async () => {
      try {
        const r = await api('/charges/jana', { method: 'POST', body: { jenis: jenis.input.value, sesi: js.input.value, bulan: bl.input.value, branch_id: jb ? jb.input.value || null : null } });
        toast(r.baharu ? `${r.baharu} bil baharu dijana.` : 'Tiada bil baharu (semua sudah dijana atau yuran RM0).'); load();
      } catch (e) { toast(e.message, 'error'); }
    }));
    main.append(h('div', { class: 'card' }, h('h2', {}, 'Jana bil'),
      h('p', { class: 'caption' }, 'Bil bulanan dijana automatik pada 1 haribulan setiap bulan. Jana manual di sini jika perlu (contohnya bil tahunan awal sesi). Menjana dua kali tidak menggandakan bil.'),
      h('div', { class: 'grid-2' }, jenis, js, bl, jb), btn));
  }

  if (can(ctx, 'yuran_lain')) {
    const pelajarId = q.get('pelajar');
    const tajuk = field({ label: 'Tajuk', name: 'tajuk', required: true, attrs: { placeholder: 'cth Yuran Lawatan, Baju Sukan' } });
    const jumlah = field({ label: 'Jumlah (RM)', name: 'jumlah', type: 'number', required: true, attrs: { step: '0.01', min: '0.01' } });
    const ls = selectField({ label: 'Sesi', name: 'sesi', options: sesiOptions(), value: yearMy() });
    const sasaran = selectField({ label: 'Kenakan kepada', name: 'sasaran', value: pelajarId ? 'pelajar' : 'cawangan', options: [
      ...(pelajarId ? [{ value: 'pelajar', label: 'Pelajar ini sahaja' }] : []), { value: 'cawangan', label: 'Semua pelajar aktif cawangan' }, { value: 'umur', label: 'Umur tertentu' }, { value: 'kelas', label: 'Kelas tertentu' }] });
    const lb = isSuper ? await branchFilter(ctx, '', null, { all: false }) : null;
    const umur = selectField({ label: 'Umur', name: 'umur', options: [4, 5, 6].map((x) => ({ value: x, label: `${x} tahun` })), value: 5 });
    const kelas = field({ label: 'Nama kelas', name: 'kelas' });
    const sync = () => { const v = sasaran.input.value; umur.classList.toggle('hidden', v !== 'umur'); kelas.classList.toggle('hidden', v !== 'kelas'); if (lb) lb.classList.toggle('hidden', v === 'pelajar'); };
    sasaran.input.addEventListener('change', sync); sync();
    const f = { tajuk, jumlah, sesi: ls };
    const box = alertBox();
    const btn = h('button', { class: 'btn btn-primary' }, 'Cipta yuran');
    btn.addEventListener('click', () => busy(btn, async () => {
      try {
        const r = await api('/charges/lain', { method: 'POST', body: { tajuk: tajuk.input.value, jumlah: jumlah.input.value, sesi: ls.input.value, sasaran: sasaran.input.value,
          student_id: pelajarId, umur: umur.input.value, kelas: kelas.input.value, branch_id: lb ? lb.input.value : undefined } });
        box.show(''); toast(`${r.baharu} bil dicipta.`); tajuk.input.value = ''; jumlah.input.value = ''; load();
      } catch (e) { showFieldErrors(f, e, box); }
    }));
    main.append(h('div', { class: 'card' }, h('h2', {}, 'Yuran lain-lain'), pelajarId ? h('p', { class: 'caption' }, 'Untuk seorang pelajar. ', h('a', { href: `#/a/pelajar/${pelajarId}` }, 'Kembali ke profil')) : null,
      h('div', { class: 'grid-2' }, tajuk, jumlah, ls, sasaran, lb, umur, kelas), box, btn));
  }

  const ss = selectField({ label: 'Sesi', name: 'sesi_lihat', options: sesiOptions(), value: sesi });
  const bf = await branchFilter(ctx, branch, (v) => { branch = v; load(); });
  ss.input.addEventListener('change', () => { sesi = Number(ss.input.value); load(); });
  const body = h('div', {});
  main.append(h('h2', { class: 'mt' }, 'Ringkasan bil'), h('div', { class: 'filter-grid' }, ss, bf), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api(`/charges?sesi=${sesi}&branch_id=${encodeURIComponent(branch)}`); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.kumpulan.length) return body.append(emptyState('Tiada bil untuk sesi ini.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Bil', 'Bil. pelajar', 'Jumlah', 'Dibayar', 'Baki', 'Batal', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.kumpulan.map((g) => h('tr', {}, h('td', {}, g.label), h('td', {}, g.bil), h('td', { class: 'num' }, rm(g.jumlah_sen)), h('td', { class: 'num' }, rm(g.dibayar_sen)),
        h('td', { class: 'num' }, rm(g.jumlah_sen - g.dibayar_sen)), h('td', {}, g.dibatalkan || '-'),
        h('td', {}, h('button', { class: 'btn btn-ghost btn-sm', onclick: () => detail(g, d.items) }, 'Butiran'))))))));
  }
  function detail(g, items) {
    const list = items.filter((c) => c.jenis === g.jenis && c.bulan === g.bulan && c.tajuk === g.tajuk);
    let close;
    const body2 = h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Pelajar', 'Cawangan', 'Jumlah', 'Dibayar', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, list.map((c) => h('tr', {}, h('td', {}, h('a', { href: `#/a/pelajar/${c.student_id}`, onclick: () => close() }, c.nama)), h('td', {}, c.branch_nama),
        h('td', { class: 'num' }, rm(c.jumlah_sen)), h('td', { class: 'num' }, rm(c.dibayar_sen)),
        h('td', {}, c.status !== 'aktif' ? badge('Dibatalkan') : c.dibayar_sen >= c.jumlah_sen ? badge('Selesai', 'success') : c.proses_sen ? badge('Proses', 'info') : c.dibayar_sen ? badge('Separa', 'warning') : badge('Belum', 'danger')),
        h('td', {}, c.status === 'aktif' && !c.dibayar_sen && !c.proses_sen && can(ctx, 'bil_batal') ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { close(); cancelChargeModal(c, load); } }, 'Batal') : null))))));
    close = modal({ title: g.label, body: body2, wide: true });
  }
  load();
}

// ---------- S-08 ----------
export async function renderBayaran(main, ctx, [id]) {
  if (id) return renderBayaranDetail(main, ctx, id);
  const q = ctx.query();
  const f = { status: q.get('status') || '', kaedah: '', q: '', branch_id: '', page: 1 };
  main.append(pageHead('Bayaran'));
  const st = selectField({ label: 'Status', name: 'status', value: f.status, options: [{ value: '', label: 'Semua' }, ...['Menunggu Kelulusan', 'Menunggu Bayaran', 'Diluluskan', 'Ditolak', 'Gagal', 'Dibatalkan'].map((x) => ({ value: x, label: x }))] });
  const kd = selectField({ label: 'Kaedah', name: 'kaedah', value: '', options: [{ value: '', label: 'Semua' }, { value: 'manual', label: 'Upload resit' }, { value: 'bayarcash', label: 'Online (Bayarcash)' }] });
  const cari = field({ label: 'Cari rujukan, nama atau no. resit', name: 'q', attrs: { type: 'search' } });
  const bf = await branchFilter(ctx, '', (v) => { f.branch_id = v; f.page = 1; load(); });
  st.input.addEventListener('change', () => { f.status = st.input.value; f.page = 1; load(); });
  kd.input.addEventListener('change', () => { f.kaedah = kd.input.value; f.page = 1; load(); });
  let t; cari.input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { f.q = cari.input.value; f.page = 1; load(); }, 350); });
  const body = h('div', {});
  main.append(h('div', { class: 'filter-grid' }, st, kd, cari, bf), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api('/payments?' + new URLSearchParams(f)); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.items.length) return body.append(emptyState('Tiada bayaran.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Rujukan', 'Tarikh', 'Pelajar', 'Cawangan', 'Kaedah', 'Jumlah', 'Status', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((p) => h('tr', {}, h('td', { class: 'mono' }, p.rujukan), h('td', {}, dmy(p.tarikh_bayar || p.created_at)), h('td', {}, p.pelajar), h('td', {}, p.branch_nama),
        h('td', {}, p.kaedah === 'bayarcash' ? 'Online' : 'Upload resit'), h('td', { class: 'num' }, rm(p.jumlah_sen)), h('td', {}, statusBadge(p.status)),
        h('td', {}, h('a', { class: 'btn btn-' + (p.status === 'Menunggu Kelulusan' ? 'primary' : 'ghost') + ' btn-sm', href: `#/a/bayaran/${p.id}` }, p.status === 'Menunggu Kelulusan' ? 'Semak' : 'Buka')))))),
      pager(d.page, d.per_page, d.total, (pg) => { f.page = pg; load(); })));
  }
  load();
}

async function renderBayaranDetail(main, ctx, id) {
  main.append(loading());
  let d;
  try { d = await api(`/payments/${id}`); } catch (e) { clear(main); return main.append(errorState(e.message)); }
  clear(main);
  const p = d.bayaran;
  const reload = () => { clear(main); renderBayaranDetail(main, ctx, id); };
  main.append(h('a', { class: 'back', href: '#/a/bayaran' }, '‹ Senarai bayaran'), pageHead(`Bayaran ${p.rujukan}`, statusBadge(p.status)));
  const bukti = p.bukti_file_id ? h('button', { class: 'btn btn-secondary btn-sm', onclick: () => previewFile(`/files/${p.bukti_file_id}`) }, 'Buka bukti bayaran') : null;
  main.append(h('div', { class: 'card' }, h('dl', { class: 'dl' },
    h('dt', {}, 'Pelajar'), h('dd', {}, h('a', { href: `#/a/pelajar/${p.student_id}` }, p.pelajar), ` · ${p.branch_nama}`),
    h('dt', {}, 'Kaedah'), h('dd', {}, p.kaedah === 'bayarcash' ? 'Online (Bayarcash)' : 'Upload resit'),
    h('dt', {}, 'Jumlah'), h('dd', { class: 'num' }, rm(p.jumlah_sen)),
    h('dt', {}, 'Pembayar'), h('dd', {}, `${p.payer_nama || '-'} · ${p.payer_telefon ? '0' + p.payer_telefon : '-'}${p.payer_email ? ' · ' + p.payer_email : ''}`),
    h('dt', {}, 'Tarikh bayar'), h('dd', {}, dmy(p.tarikh_bayar) || '-'),
    h('dt', {}, 'Dihantar'), h('dd', {}, fmtDate(p.created_at, true)),
    p.catatan ? [h('dt', {}, 'Catatan'), h('dd', {}, p.catatan)] : null,
    p.penyemak ? [h('dt', {}, 'Disemak oleh'), h('dd', {}, `${p.penyemak} · ${fmtDate(p.disemak_pada, true)}`)] : null,
    p.sebab_tolak ? [h('dt', {}, 'Sebab tolak'), h('dd', {}, p.sebab_tolak)] : null,
    p.no_resit ? [h('dt', {}, 'Resit'), h('dd', {}, h('button', { class: 'btn btn-ghost btn-sm', onclick: () => openResitAdmin(p.id, ctx) }, p.no_resit))] : null), bukti));
  main.append(h('h2', {}, 'Butiran bil'), h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Bil'), h('th', { class: 'num' }, 'Amaun bil'), h('th', { class: 'num' }, 'Dibayar'))),
    h('tbody', {}, d.items.map((x) => h('tr', {}, h('td', {}, x.label), h('td', { class: 'num' }, rm(x.bil_sen)), h('td', { class: 'num' }, rm(x.jumlah_sen))))))));

  const acts = h('div', { class: 'actions' });
  if (p.status === 'Menunggu Kelulusan' && can(ctx, 'bayaran_sahkan')) {
    const lulus = h('button', { class: 'btn btn-primary' }, 'Luluskan & keluarkan resit');
    lulus.addEventListener('click', () => modal({ title: 'Luluskan bayaran', body: h('p', {}, `Sahkan RM ${(p.jumlah_sen / 100).toFixed(2)} telah diterima dalam akaun PASTI. Resit rasmi akan dikeluarkan dan tidak boleh dibatalkan.`),
      actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Luluskan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
        try { const r = await api(`/payments/${id}/lulus`, { method: 'POST', body: {} }); c(); toast(`Diluluskan. Resit ${r.no_resit}.`); reload(); } catch (e) { c(); toast(e.message, 'error'); }
      }) }] }));
    const tolak = h('button', { class: 'btn btn-danger' }, 'Tolak');
    tolak.addEventListener('click', () => {
      const sebab = textareaField({ label: 'Sebab penolakan (dipaparkan kepada waris)', name: 'sebab', required: true, max: 300 });
      modal({ title: 'Tolak bayaran', body: sebab, actions: [{ label: 'Batal', onClick: (c) => c() }, { label: 'Tolak bayaran', class: 'btn-danger', onClick: (c, b) => busy(b, async () => {
        try { await api(`/payments/${id}/tolak`, { method: 'POST', body: { sebab: sebab.input.value } }); c(); toast('Bayaran ditolak.'); reload(); } catch (e) { sebab.setError(e.message); }
      }) }] });
    });
    acts.append(lulus, tolak);
  }
  if (p.kaedah === 'bayarcash' && p.status === 'Menunggu Bayaran') {
    const semak = h('button', { class: 'btn btn-secondary' }, 'Semak status dengan Bayarcash');
    semak.addEventListener('click', () => busy(semak, async () => {
      try { const r = await api(`/payments/${id}/semak`, { method: 'POST', body: {} }); toast(r.ralat ? r.ralat : `Status: ${r.status}`, r.ralat ? 'error' : 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
    }));
    acts.append(semak);
  }
  if (acts.childNodes.length) main.append(acts);
}

export async function renderResitAdmin(main, ctx, [id]) {
  main.append(h('a', { class: 'back no-print', href: `#/a/bayaran/${id}` }, '‹ Bayaran'));
  try { const r = await api(`/payments/${id}/resit`); main.append(receiptPage(r.resit, ctx)); } catch (e) { main.append(errorState(e.message)); }
}

// ---------- S-09 ----------
const CELL = { selesai: ['cell-paid', '✓', 'Selesai'], separa: ['cell-partial', '½', 'Separa'], proses: ['cell-pending', '…', 'Dalam proses'], belum: ['cell-unpaid', '✗', 'Belum bayar'], batal: ['cell-exempt', '–', 'Dibatalkan'] };
function cell(c) {
  if (!c) return h('td', { class: 'cell-none', title: 'Tiada bil' }, '');
  const [cls, sym, lbl] = CELL[c.status] || CELL.belum;
  return h('td', { class: cls, title: `${lbl}: ${rm(c.dibayar_sen)} / ${rm(c.jumlah_sen)}` }, sym);
}
export async function renderMatrix(main, ctx) {
  let sesi = yearMy(); let branch = '';
  const ss = selectField({ label: 'Sesi', name: 'sesi', options: sesiOptions(), value: sesi });
  const bf = await branchFilter(ctx, '', (v) => { branch = v; load(); });
  ss.input.addEventListener('change', () => { sesi = Number(ss.input.value); load(); });
  const body = h('div', {});
  let data = null; let nama = '';
  const cari = field({ label: 'Cari nama pelajar', name: 'nama', attrs: { type: 'search' } });
  let tm; cari.input.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { nama = cari.input.value.trim().toUpperCase(); draw(); }, 250); });
  const shown = () => ({ ...data, rows: data.rows.filter((r) => !nama || r.nama.includes(nama)) });
  const xl = h('button', { class: 'btn btn-secondary', onclick: () => data && exportXlsx(`matrix_${sesi}.xlsx`, ...matrixTable(shown()), 'Matrix') }, 'Excel');
  main.append(pageHead('Matrix Yuran', can(ctx, 'laporan_export') ? xl : null), h('div', { class: 'filter-grid' }, ss, bf, cari),
    h('div', { class: 'legend' }, Object.values(CELL).map(([cls, sym, lbl]) => h('span', {}, h('span', { class: cls + ' month' }, sym), ' ', lbl))), body);
  async function load() {
    clear(body).append(loading());
    try { data = await api(`/matrix?sesi=${sesi}&branch_id=${encodeURIComponent(branch)}`); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    draw();
  }
  function draw() {
    clear(body);
    if (!data) return;
    const v = shown();
    if (!v.rows.length) return body.append(emptyState(data.rows.length ? 'Tiada pelajar sepadan dengan nama.' : 'Tiada pelajar untuk sesi ini.'));
    const lainTajuk = [...new Set(v.rows.flatMap((r) => r.lain.map((l) => l.tajuk)))];
    body.append(h('div', { class: 'matrix-wrap' }, h('table', { class: 'table matrix' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Pelajar'), h('th', {}, 'Thn'), BULAN.slice(1).map((b) => h('th', {}, b)), lainTajuk.map((t) => h('th', { title: t }, t.slice(0, 10))), h('th', {}, 'Baki'))),
      h('tbody', {}, v.rows.map((r) => h('tr', {},
        h('th', { scope: 'row' }, h('a', { href: `#/a/pelajar/${r.id}` }, r.nama), h('div', { class: 'caption' }, `${r.branch_nama}${r.umur ? ' · ' + r.umur + ' thn' : ''}${r.status === 'berhenti' ? ' · berhenti' : ''}`)),
        cell(r.tahunan), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => cell(r.bulan[m])), lainTajuk.map((t) => cell(r.lain.find((l) => l.tajuk === t))),
        h('td', { class: 'num' }, r.baki_sen > 0 ? rm(r.baki_sen) : '0.00')))))));
  }
  load();
}
function matrixTable(d) {
  const lainTajuk = [...new Set(d.rows.flatMap((r) => r.lain.map((l) => l.tajuk)))];
  const lbl = (c) => (c ? (CELL[c.status] || CELL.belum)[2] : '');
  const cols = ['Pelajar', 'Cawangan', 'Umur', 'Tahunan', ...BULAN.slice(1), ...lainTajuk, 'Baki (RM)'];
  const rows = d.rows.map((r) => [r.nama, r.branch_nama, r.umur || '', lbl(r.tahunan), ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => lbl(r.bulan[m])),
    ...lainTajuk.map((t) => lbl(r.lain.find((l) => l.tajuk === t))), Number((r.baki_sen / 100).toFixed(2))]);
  return [cols, rows];
}

// ---------- S-10 ----------
export async function renderLaporan(main, ctx) {
  const list = (await api('/reports')).items;
  const jenis = selectField({ label: 'Laporan', name: 'jenis', options: list.map((r) => ({ value: r.kunci, label: r.nama })), value: list[0].kunci });
  const ss = selectField({ label: 'Sesi', name: 'sesi', options: sesiOptions(), value: yearMy() });
  const dari = field({ label: 'Dari (kutipan sahaja)', name: 'dari', type: 'date' });
  const hingga = field({ label: 'Hingga', name: 'hingga', type: 'date', attrs: { max: todayMy() } });
  const bf = await branchFilter(ctx, '', null);
  const penuh = ctx.state.user.role === 'superadmin' ? h('input', { type: 'checkbox', id: 'ic_penuh' }) : null;
  const btn = h('button', { class: 'btn btn-primary' }, 'Jana laporan');
  const out = h('div', {});
  main.append(pageHead('Laporan'), h('div', { class: 'card' }, h('div', { class: 'grid-2' }, jenis, ss, dari, hingga, bf),
    penuh ? h('label', { class: 'check-row', for: 'ic_penuh' }, penuh, h('span', {}, 'Papar IC penuh (direkod dalam audit log)')) : null, btn), out);
  btn.addEventListener('click', () => busy(btn, async () => {
    clear(out);
    const qs = new URLSearchParams({ sesi: ss.input.value, dari: dari.input.value, hingga: hingga.input.value, branch_id: bf ? bf.input.value : '', ic_penuh: penuh && penuh.checked ? '1' : '' });
    let d;
    try { d = await api(`/reports/${jenis.input.value}?${qs}`); } catch (e) { return out.append(errorState(e.message)); }
    // F-15: pilih lajur sebelum export; pratonton ikut lajur yang dipilih.
    const pilih = d.columns.map(() => true);
    const picks = h('div', { class: 'col-picks' }, d.columns.map((c, i) => {
      const cb = h('input', { type: 'checkbox', checked: true });
      cb.addEventListener('change', () => { pilih[i] = cb.checked; drawTable(); });
      return h('label', {}, cb, c);
    }));
    const sel = () => ({ columns: d.columns.filter((_, i) => pilih[i]), rows: d.rows.map((r) => r.filter((_, i) => pilih[i])) });
    const fname = `${jenis.input.value}_${d.sesi}`;
    const sub = `Sesi ${d.sesi}${jenis.input.value === 'kutipan' ? ` · ${dmy(d.dari)} hingga ${dmy(d.hingga)}` : ''}`;
    out.append(h('div', { class: 'page-head mt' }, h('h2', {}, `${d.tajuk} (${d.rows.length})`), h('div', { class: 'row-actions' },
      h('button', { class: 'btn btn-secondary', onclick: () => { const x = sel(); if (!x.columns.length) return toast('Pilih sekurang-kurangnya satu lajur.', 'error'); exportXlsx(`${fname}.xlsx`, x.columns, x.rows); } }, 'Excel'),
      h('button', { class: 'btn btn-secondary', onclick: () => { const x = sel(); if (!x.columns.length) return toast('Pilih sekurang-kurangnya satu lajur.', 'error'); exportPdf(`${fname}.pdf`, d.tajuk, x.columns, x.rows, sub); } }, 'PDF'))));
    if (!d.rows.length) return out.append(emptyState('Tiada data.'));
    const tbl = h('div', {});
    out.append(h('p', { class: 'caption' }, 'Lajur untuk export dan pratonton:'), picks, tbl);
    function drawTable() {
      const x = sel();
      clear(tbl);
      if (!x.columns.length) return tbl.append(emptyState('Tiada lajur dipilih.'));
      const numCol = x.columns.map((c) => /RM/.test(c));
      const total = numCol.map((isN, i) => (isN ? x.rows.reduce((a, r) => a + (Number(r[i]) || 0), 0) : null));
      tbl.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, x.columns.map((c) => h('th', {}, c)))),
        h('tbody', {}, x.rows.slice(0, 500).map((r) => h('tr', {}, r.map((v, i) => h('td', { class: numCol[i] ? 'num' : '', 'data-label': x.columns[i] }, numCol[i] ? Number(v).toFixed(2) : v ?? ''))))),
        h('tfoot', {}, h('tr', {}, total.map((t, i) => h('th', { class: 'num' }, i === 0 ? 'Jumlah' : t !== null ? t.toFixed(2) : '')))))),
        x.rows.length > 500 ? h('p', { class: 'caption' }, 'Pratonton terhad 500 baris. Export mengandungi semua baris.') : null);
    }
    drawTable();
  }));
}

// ---------- Log Bayarcash (SuperAdmin) ----------
export async function renderCallback(main) {
  const f = { status: '', page: 1 };
  const st = selectField({ label: 'Status', name: 'status', value: '', options: [{ value: '', label: 'Semua' }, ...['Belum Disahkan', 'Berjaya', 'Gagal', 'Dibatalkan', 'Tidak Sepadan', 'Checksum Tidak Sah'].map((x) => ({ value: x, label: x }))] });
  st.input.addEventListener('change', () => { f.status = st.input.value; f.page = 1; load(); });
  const body = h('div', {});
  main.append(pageHead('Log Bayarcash'), h('p', { class: 'caption' }, 'Setiap callback dan semakan disahkan semula dengan API Bayarcash sebelum bayaran ditanda berjaya.'), h('div', { class: 'filter-grid' }, st), body);
  async function load() {
    clear(body).append(loading());
    let d;
    try { d = await api('/gateway/events?' + new URLSearchParams(f)); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    if (!d.items.length) return body.append(emptyState('Tiada rekod.'));
    body.append(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Order', 'Masa', 'Pelajar', 'Jumlah', 'Sumber', 'Status sahih', 'Status bayaran', 'Ralat', ''].map((x) => h('th', {}, x)))),
      h('tbody', {}, d.items.map((e) => h('tr', {}, h('td', { class: 'mono' }, e.payment_id ? h('a', { href: `#/a/bayaran/${e.payment_id}` }, e.order_no) : e.order_no), h('td', {}, fmtDate(e.created_at, true)),
        h('td', {}, e.nama || '-'), h('td', { class: 'num' }, e.jumlah_sen ? rm(e.jumlah_sen) : '-'), h('td', {}, e.sumber_terakhir || '-'), h('td', {}, e.status_sahih || '-'),
        h('td', {}, e.status_bayaran ? statusBadge(e.status_bayaran) : '-'), h('td', { class: 'caption' }, e.ralat || ''),
        h('td', {}, e.status_bayaran === 'Menunggu Bayaran' ? h('button', { class: 'btn btn-ghost btn-sm', onclick: async (ev) => {
          const b = ev.currentTarget; await busy(b, async () => { try { await api(`/gateway/events/${e.order_no}/proses`, { method: 'POST', body: {} }); toast('Diproses semula.'); load(); } catch (er) { toast(er.message, 'error'); } });
        } }, 'Proses semula') : null)))))),
      pager(d.page, d.per_page, d.total, (p) => { f.page = p; load(); }));
  }
  load();
}

// ---------- S-23 Rekod Transaksi (F-22) ----------
/** Tukar status bayaran ikut aliran yang sah sahaja: Menunggu Kelulusan -> Diluluskan/Ditolak; online Menunggu Bayaran -> semak Bayarcash. */
function statusModal(p, ctx, done) {
  const body = h('div', {}, h('p', {}, `${p.rujukan} · ${p.pelajar} · ${rm(p.jumlah_sen)}`), h('p', {}, 'Status semasa: ', statusBadge(p.status)));
  const actions = [{ label: 'Tutup', onClick: (c) => c() }];
  if (p.status === 'Menunggu Kelulusan' && can(ctx, 'bayaran_sahkan')) {
    const sebab = textareaField({ label: 'Sebab (wajib jika tolak; dipaparkan kepada waris)', name: 'sebab', max: 300 });
    body.append(p.bukti_file_id ? h('button', { class: 'btn btn-secondary btn-sm', onclick: () => previewFile(`/files/${p.bukti_file_id}`) }, 'Lihat bukti') : null, sebab);
    actions.push({ label: 'Tolak', class: 'btn-danger', onClick: (c, b) => busy(b, async () => {
      try { await api(`/payments/${p.id}/tolak`, { method: 'POST', body: { sebab: sebab.input.value } }); c(); toast('Bayaran ditolak.'); done(); } catch (e) { sebab.setError(e.message); }
    }) });
    actions.push({ label: 'Luluskan', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
      try { const r = await api(`/payments/${p.id}/lulus`, { method: 'POST', body: {} }); c(); toast(`Diluluskan. Resit ${r.no_resit}.`); done(); } catch (e) { c(); toast(e.message, 'error'); }
    }) });
  } else if (p.status === 'Menunggu Bayaran' && p.kaedah === 'bayarcash') {
    body.append(h('p', { class: 'caption' }, 'Status bayaran online hanya boleh ditukar melalui pengesahan Bayarcash.'));
    actions.push({ label: 'Semak dengan Bayarcash', class: 'btn-primary', onClick: (c, b) => busy(b, async () => {
      try { const r = await api(`/payments/${p.id}/semak`, { method: 'POST', body: {} }); c(); toast(r.ralat || `Status: ${r.status}`, r.ralat ? 'error' : 'success'); done(); } catch (e) { c(); toast(e.message, 'error'); }
    }) });
  } else {
    body.append(h('p', { class: 'caption' }, 'Status ini muktamad. Resit yang dikeluarkan tidak boleh dibatalkan; bayaran ditolak/gagal tidak menjejaskan baki.'));
  }
  modal({ title: 'Tukar status bayaran', body, actions });
}

export async function renderTransaksi(main, ctx) {
  const f = { dari: '', hingga: '', q: '', kaedah: '', jenis_bil: '', keterangan: '', jumlah: '', status: '', branch_id: '', page: 1 };
  const F = {
    dari: field({ label: 'Dari tarikh', name: 'dari', type: 'date' }),
    hingga: field({ label: 'Hingga tarikh', name: 'hingga', type: 'date' }),
    q: field({ label: 'Nama / rujukan / no. resit', name: 'q', attrs: { type: 'search' } }),
    kaedah: selectField({ label: 'Jenis bayaran', name: 'kaedah', value: '', options: [{ value: '', label: 'Semua' }, { value: 'manual', label: 'Upload resit' }, { value: 'bayarcash', label: 'Online (Bayarcash)' }] }),
    jenis_bil: selectField({ label: 'Jenis yuran', name: 'jenis_bil', value: '', options: [{ value: '', label: 'Semua' }, { value: 'bulanan', label: 'Bulanan' }, { value: 'tahunan', label: 'Tahunan' }, { value: 'lain', label: 'Lain-lain' }] }),
    keterangan: field({ label: 'Keterangan (tajuk yuran lain)', name: 'keterangan' }),
    jumlah: field({ label: 'Jumlah (RM)', name: 'jumlah', type: 'number', attrs: { step: '0.01', min: '0' } }),
    status: selectField({ label: 'Status', name: 'status', value: '', options: [{ value: '', label: 'Semua' }, ...['Menunggu Kelulusan', 'Menunggu Bayaran', 'Diluluskan', 'Ditolak', 'Gagal', 'Dibatalkan'].map((x) => ({ value: x, label: x }))] }),
  };
  const bf = await branchFilter(ctx, '', null);
  const tapis = h('button', { class: 'btn btn-primary' }, 'Tapis');
  const reset = h('button', { class: 'btn btn-ghost' }, 'Set semula');
  const apply = () => { for (const k of Object.keys(F)) f[k] = F[k].input.value; f.branch_id = bf ? bf.input.value : ''; f.page = 1; load(); };
  tapis.addEventListener('click', apply);
  reset.addEventListener('click', () => { for (const k of Object.keys(F)) F[k].input.value = ''; if (bf) bf.input.value = ''; apply(); });
  for (const k of ['kaedah', 'jenis_bil', 'status']) F[k].input.addEventListener('change', apply);
  if (bf) bf.input.addEventListener('change', apply);
  for (const k of ['q', 'keterangan', 'jumlah']) F[k].input.addEventListener('keydown', (e) => { if (e.key === 'Enter') apply(); });
  let last = null;
  const xl = h('button', { class: 'btn btn-secondary', onclick: () => last && exportXlsx('rekod_transaksi.xlsx', COLS, last.items.map(rowOf)) }, 'Excel (halaman ini)');
  const body = h('div', {});
  main.append(pageHead('Rekod Transaksi', can(ctx, 'laporan_export') ? xl : null),
    h('div', { class: 'card' }, h('div', { class: 'filter-grid' }, ...Object.values(F), bf), h('div', { class: 'row-actions' }, tapis, reset)), body);
  const COLS = ['Tarikh', 'Rujukan', 'Pelajar', 'Cawangan', 'Keterangan', 'Jenis', 'Jumlah (RM)', 'Status', 'No. Resit'];
  const rowOf = (p) => [p.tarikh_bayar || p.created_at.slice(0, 10), p.rujukan, p.pelajar, p.branch_nama, p.keterangan, p.kaedah === 'bayarcash' ? 'Online' : 'Upload resit', Number((p.jumlah_sen / 100).toFixed(2)), p.status, p.no_resit || ''];
  async function load() {
    clear(body).append(loading());
    try { last = await api('/payments?' + new URLSearchParams(f)); } catch (e) { clear(body); return body.append(errorState(e.message, load)); }
    clear(body);
    const d = last;
    if (!d.items.length) return body.append(emptyState('Tiada transaksi untuk tapisan ini.'));
    const jumlah = d.items.reduce((a, p) => a + (p.status === 'Diluluskan' ? p.jumlah_sen : 0), 0);
    body.append(h('p', { class: 'caption' }, `${d.total} transaksi. Diluluskan dalam halaman ini: ${rm(jumlah)}`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', {}, h('tr', {}, ['Tarikh', 'Rujukan', 'Pelajar', 'Keterangan', 'Jenis', 'Jumlah', 'Status', 'Tindakan'].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.items.map((p) => h('tr', {},
          h('td', { 'data-label': 'Tarikh' }, dmy(p.tarikh_bayar || p.created_at)),
          h('td', { class: 'mono', 'data-label': 'Rujukan' }, h('a', { href: `#/a/bayaran/${p.id}` }, p.rujukan)),
          h('td', { 'data-label': 'Pelajar' }, p.pelajar, h('div', { class: 'caption' }, p.branch_nama)),
          h('td', { class: 'caption', 'data-label': 'Keterangan' }, p.keterangan || '-'),
          h('td', { 'data-label': 'Jenis' }, p.kaedah === 'bayarcash' ? 'Online' : 'Upload resit'),
          h('td', { class: 'num', 'data-label': 'Jumlah' }, rm(p.jumlah_sen)),
          h('td', { 'data-label': 'Status' }, statusBadge(p.status)),
          h('td', {}, h('div', { class: 'row-actions' },
            p.no_resit ? h('button', { class: 'btn btn-secondary btn-sm', onclick: () => openResitAdmin(p.id, ctx) }, 'Resit') : null,
            p.bukti_file_id ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => previewFile(`/files/${p.bukti_file_id}`) }, 'Bukti') : null,
            ['Menunggu Kelulusan', 'Menunggu Bayaran'].includes(p.status) ? h('button', { class: 'btn btn-ghost btn-sm', onclick: () => statusModal(p, ctx, load) }, 'Tukar status') : null))))))),
      pager(d.page, d.per_page, d.total, (pg) => { f.page = pg; load(); }));
  }
  load();
}
