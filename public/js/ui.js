// Pembantu UI. Data pengguna sentiasa dipaparkan dengan textContent (tiada innerHTML untuk data).

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

export function mount(el, ...children) { append(el, children); return el; }
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export const ROLE_LABEL = { superadmin: 'SuperAdmin', admin: 'Admin Cawangan' };

/** DD/MM/YYYY (waktu Malaysia) daripada ISO UTC. */
export function fmtDate(iso, withTime = false) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d)) return '-';
  const opt = { timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: '2-digit', year: 'numeric' };
  if (withTime) Object.assign(opt, { hour: '2-digit', minute: '2-digit', hour12: false });
  return new Intl.DateTimeFormat('en-GB', opt).format(d).replace(',', '');
}

// ---- Toast ----
let toastBox;
export function toast(msg, type = 'success') {
  if (!toastBox) { toastBox = h('div', { class: 'toast-box', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  const t = h('div', { class: `toast toast-${type}` }, h('span', {}, msg), h('button', { class: 'toast-x', 'aria-label': 'Tutup', onclick: () => t.remove() }, '×'));
  toastBox.append(t);
  if (type !== 'error') setTimeout(() => t.remove(), 5000);
}

// ---- Modal (fokus dikunci, Escape menutup) ----
export function modal({ title, body, actions = [], onClose, wide = false }) {
  const prev = document.activeElement;
  const box = h('div', { class: `modal${wide ? ' modal-wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => { if (!overlay.isConnected) return; overlay.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); prev && prev.focus && prev.focus(); onClose && onClose(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      const f = [...box.querySelectorAll('button, [href], input, select, textarea')].filter((x) => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  box.append(
    h('div', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'btn btn-ghost modal-x', 'aria-label': 'Tutup', onclick: close }, '×')),
    h('div', { class: 'modal-body' }, body),
    actions.length ? h('div', { class: 'modal-actions' }, actions.map((a) => { const b = h('button', { class: `btn ${a.class || 'btn-secondary'}` }, a.label); b.addEventListener('click', () => a.onClick(close, b)); return b; })) : null,
  );
  const overlay = h('div', { class: 'modal-overlay', onclick: (e) => e.target === overlay && close() }, box);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close); // tukar halaman menutup modal
  setTimeout(() => (box.querySelector('input, button:not(.modal-x)') || box).focus(), 0);
  return close;
}

// ---- Borang ----
export function field({ label, name, type = 'text', required = false, attrs = {}, hint }) {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const input = h('input', { class: 'input', id, name, type, required, ...attrs });
  const err = h('div', { class: 'field-error hidden', id: id + '-err' });
  const wrap = h('div', { class: 'field' },
    h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
    input, hint ? h('div', { class: 'caption' }, hint) : null, err);
  wrap.input = input;
  wrap.setError = (msg) => {
    err.textContent = msg || '';
    err.classList.toggle('hidden', !msg);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) input.setAttribute('aria-describedby', err.id); else input.removeAttribute('aria-describedby');
  };
  return wrap;
}

export function alertBox(type = 'error') {
  const el = h('div', { class: `alert alert-${type} hidden`, role: 'alert' });
  el.show = (msg, t) => { if (t) el.className = `alert alert-${t}`; el.textContent = msg; el.classList.toggle('hidden', !msg); };
  return el;
}

/** Butang "Memproses..." dan dinyahaktif semasa hantar (elak klik dua kali). */
export async function busy(btn, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Memproses...';
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; }
}

export function badge(text, kind = 'muted') {
  return h('span', { class: `badge badge-${kind}` }, text);
}

/** Sel CSV dengan sanitasi formula (=, +, -, @) untuk Excel. */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

export function downloadCsv(filename, rows) {
  const text = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Tambahan Sistem PASTI ----
export const BULAN = ['', 'Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];
export const BULAN_PENUH = ['', 'Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'];

export function rm(sen) {
  const n = Number(sen || 0) / 100;
  return 'RM' + n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function dmy(isoDate) {
  if (!isoDate) return '-';
  const s = String(isoDate);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return fmtDate(s);
}
export function todayMy() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}
export function yearMy() { return Number(todayMy().slice(0, 4)); }

export const STATUS_BADGE = {
  'Menunggu Kelulusan': 'warning', 'Menunggu Bayaran': 'warning', Diluluskan: 'success', Ditolak: 'danger', Gagal: 'danger', Dibatalkan: 'muted',
};
export function statusBadge(st) {
  const label = { 'Menunggu Kelulusan': 'Menunggu pengesahan', Diluluskan: 'Selesai' }[st] || st;
  return badge(label, STATUS_BADGE[st] || 'muted');
}

/** Pilihan <select> dalam .field. options: [{value,label}] */
export function selectField({ label, name, options, value, required = false, hint }) {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const sel = h('select', { class: 'input', id, name, required }, options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label)));
  const err = h('div', { class: 'field-error hidden' });
  const wrap = h('div', { class: 'field' }, h('label', { for: id }, label, required ? h('span', { class: 'req' }, ' *') : null), sel, hint ? h('div', { class: 'caption' }, hint) : null, err);
  wrap.input = sel;
  wrap.setError = (m) => { err.textContent = m || ''; err.classList.toggle('hidden', !m); };
  return wrap;
}
export function textareaField({ label, name, value = '', required = false, hint, max = 600 }) {
  const id = `f-${name}-${Math.random().toString(36).slice(2, 7)}`;
  const ta = h('textarea', { class: 'input', id, name, required, maxlength: max });
  ta.value = value || '';
  const err = h('div', { class: 'field-error hidden' });
  const wrap = h('div', { class: 'field' }, h('label', { for: id }, label, required ? h('span', { class: 'req' }, ' *') : null), ta, hint ? h('div', { class: 'caption' }, hint) : null, err);
  wrap.input = ta;
  wrap.setError = (m) => { err.textContent = m || ''; err.classList.toggle('hidden', !m); };
  return wrap;
}
/** Papar ralat per medan dari respons VALIDASI. fields: {nama: fieldWrap} */
export function showFieldErrors(fields, err, box) {
  Object.values(fields).forEach((f) => f.setError && f.setError(''));
  const r = err && err.data && err.data.ralat;
  if (r) for (const [k, m] of Object.entries(r)) if (fields[k]) fields[k].setError(m);
  if (box) box.show(err.message || 'Ralat.');
}

export function fileToB64(file) {
  return new Promise((ok, no) => {
    const fr = new FileReader();
    fr.onload = () => ok(String(fr.result).split(',')[1]);
    fr.onerror = () => no(new Error('Fail tidak dapat dibaca.'));
    fr.readAsDataURL(file);
  });
}

/** Mampatkan imej ke JPEG <= maxBytes (default 300 KB), sisi maksimum maxDim. PDF dihantar tanpa ubah. */
export async function prepareUpload(file, { maxBytes = 300 * 1024, maxDim = 1600, allowPdf = false } = {}) {
  if (!file) throw new Error('Tiada fail dipilih.');
  if (file.type === 'application/pdf') {
    if (!allowPdf) throw new Error('Hanya gambar (JPG/PNG) dibenarkan.');
    if (file.size > 2 * 1024 * 1024) throw new Error('PDF melebihi 2 MB.');
    return { nama_asal: file.name, data_base64: await fileToB64(file) };
  }
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !/\.(jpe?g|png|webp|heic)$/i.test(file.name)) throw new Error('Jenis fail tidak dibenarkan. Guna JPG, PNG atau PDF.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Imej tidak dapat dibaca. Cuba ambil gambar semula.')); i.src = url; });
    let dim = maxDim;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, dim / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.7, 0.55]) {
        const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
        if (blob && blob.size <= maxBytes) return { nama_asal: file.name.replace(/\.\w+$/, '') + '.jpg', data_base64: await fileToB64(blob) };
      }
      dim = Math.round(dim * 0.75);
    }
    throw new Error('Imej terlalu besar walaupun selepas dimampatkan.');
  } finally { URL.revokeObjectURL(url); }
}

/** Muat skrip vendor sekali sahaja (jsPDF, SheetJS), dihost sendiri. */
const loaded = {};
export function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Gagal memuat ' + src)); document.head.append(s); });
  return loaded[src];
}

/** Imej dari API (blob URL) supaya cookie sesi dihantar dan fail tidak terdedah. */
export function apiImg(path, attrs = {}) {
  const img = h('img', { alt: '', ...attrs });
  fetch('/api' + path, { credentials: 'same-origin' }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) img.src = URL.createObjectURL(b); else img.classList.add('hidden'); }).catch(() => img.classList.add('hidden'));
  return img;
}

export function pager(page, perPage, total, onGo) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  return h('div', { class: 'pager' },
    h('span', { class: 'caption' }, `${total} rekod · halaman ${page}/${pages}`),
    h('div', { class: 'row-actions' },
      h('button', { class: 'btn btn-secondary btn-sm', disabled: page <= 1, onclick: () => onGo(page - 1) }, '‹ Sebelum'),
      h('button', { class: 'btn btn-secondary btn-sm', disabled: page >= pages, onclick: () => onGo(page + 1) }, 'Seterus ›')));
}

export function emptyState(msg, action) {
  return h('div', { class: 'card', style: 'text-align:center' }, h('p', { class: 'muted' }, msg), action || null);
}
export function errorState(msg, retry) {
  return h('div', { class: 'alert alert-error' }, h('div', {}, msg || 'Ralat memuatkan data.'), retry ? h('button', { class: 'btn btn-secondary btn-sm', style: 'margin-top:8px', onclick: retry }, 'Cuba semula') : null);
}
export function loading() { return h('div', { class: 'spinner', role: 'status', 'aria-label': 'Memuatkan' }); }

/** Excel (SheetJS) dengan sanitasi formula. */
export async function exportXlsx(filename, columns, rows, sheet = 'Laporan') {
  await loadScript('/vendor/xlsx.full.min.js');
  const safe = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v);
  const ws = window.XLSX.utils.aoa_to_sheet([columns, ...rows.map((r) => r.map(safe))]);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  window.XLSX.writeFile(wb, filename);
}
export async function exportPdf(filename, title, columns, rows, subtitle = '') {
  await loadScript('/vendor/jspdf.umd.min.js');
  await loadScript('/vendor/jspdf.plugin.autotable.min.js');
  const doc = new window.jspdf.jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  doc.setFontSize(13); doc.text(title, 14, 14);
  if (subtitle) { doc.setFontSize(9); doc.text(subtitle, 14, 20); }
  doc.autoTable({ head: [columns], body: rows.map((r) => r.map((v) => (v === null || v === undefined ? '' : String(v)))), startY: subtitle ? 24 : 20, styles: { fontSize: 8 }, headStyles: { fillColor: [27, 94, 32] } });
  doc.save(filename);
}

/** F-13: buka fail (bukti bayaran/gambar) dalam modal. Gambar dipapar terus; PDF dalam iframe blob. */
export async function previewFile(path, title = 'Bukti bayaran') {
  let blob;
  try {
    const r = await fetch('/api' + path, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('Fail tidak dapat dibuka.');
    blob = await r.blob();
  } catch (e) { toast(e.message, 'error'); return; }
  const url = URL.createObjectURL(blob);
  const isPdf = blob.type === 'application/pdf';
  const view = isPdf ? h('iframe', { src: url, class: 'file-frame', title }) : h('img', { src: url, alt: title, class: 'file-img' });
  modal({ title, wide: true, onClose: () => URL.revokeObjectURL(url),
    body: h('div', {}, view, h('div', { class: 'actions' }, h('a', { class: 'btn btn-secondary btn-sm', href: url, download: isPdf ? 'bukti.pdf' : 'bukti.jpg' }, 'Muat turun'))) });
}
