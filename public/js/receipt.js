// Resit rasmi (S-20, DBD s.6): paparan HTML + PDF (jsPDF) daripada snapshot. Dikongsi parent dan admin.
import { h, rm, dmy, loadScript, modal } from './ui.js';

function logoSrc(ctx) {
  return ctx && ctx.config && ctx.config.ada_logo ? '/api/aset/logo' : '/icons/logo.png';
}

export function renderReceipt(r, ctx) {
  const row = (k, v) => h('div', { class: 'resit-row' }, h('span', {}, k), h('strong', {}, v || '-'));
  return h('article', { class: 'resit', 'aria-label': 'Resit rasmi' },
    h('img', { class: 'resit-logo', src: logoSrc(ctx), alt: 'Logo' }),
    h('p', { class: 'resit-title' }, 'RESIT RASMI'),
    h('p', { class: 'resit-pusat' }, r.pusat),
    h('p', { class: 'resit-sub' }, [r.cawangan.nama, r.cawangan.alamat, r.cawangan.telefon ? 'Tel: ' + r.cawangan.telefon : ''].filter(Boolean).join(' · ')),
    h('div', { class: 'resit-meta' }, h('div', {}, 'No. L: ', h('b', {}, r.no_resit)), h('div', {}, 'Tarikh: ', dmy(r.tarikh))),
    row('Diterima daripada', r.pelajar.nama),
    row('Alamat', r.pelajar.alamat),
    row('Tahun (Umur)', r.pelajar.umur ? `${r.pelajar.umur} Tahun` : '-'),
    row('Sesi', String(r.pelajar.sesi || '-')),
    row('Kaedah', `${r.kaedah} · ${r.rujukan}`),
    h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Kerana Bayaran'), h('th', { class: 'rm' }, 'RM'))),
      h('tbody', {}, r.items.map((i) => h('tr', {}, h('td', {}, i.perkara), h('td', { class: 'rm' }, (i.jumlah_sen / 100).toFixed(2))))),
      h('tfoot', {}, h('tr', {}, h('td', {}, 'JUMLAH'), h('td', { class: 'rm' }, (r.jumlah_sen / 100).toFixed(2))))),
    h('div', { class: 'resit-sign' }, 'Pegawai: ', h('strong', {}, r.pegawai)),
    h('p', { class: 'resit-note' }, r.footer || 'Resit ini dijana oleh komputer.'));
}

async function imgData(src) {
  try {
    const res = await fetch(src, { credentials: 'same-origin' });
    if (!res.ok) return null;
    const b = await res.blob();
    return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(null); fr.readAsDataURL(b); });
  } catch { return null; }
}

/** PDF A5 menegak, gaya sama dengan paparan. */
export async function downloadReceiptPdf(r, ctx) {
  await loadScript('/vendor/jspdf.umd.min.js');
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a5' });
  const W = 148; const G = [27, 94, 32];
  doc.setDrawColor(...G); doc.setLineWidth(1); doc.rect(5, 5, W - 10, 200);
  doc.setLineWidth(0.3); doc.rect(7, 7, W - 14, 196);
  const logo = await imgData(logoSrc(ctx));
  if (logo) { try { doc.addImage(logo, logo.includes('image/png') ? 'PNG' : 'JPEG', W / 2 - 10, 11, 20, 20); } catch { /* abaikan logo rosak */ } }
  doc.setFont('times', 'bold'); doc.setTextColor(...G); doc.setFontSize(16); doc.text('RESIT RASMI', W / 2, 38, { align: 'center' });
  doc.setTextColor(0, 0, 0); doc.setFontSize(11); doc.text(String(r.pusat), W / 2, 44, { align: 'center' });
  doc.setFont('times', 'normal'); doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize([r.cawangan.nama, r.cawangan.alamat].filter(Boolean).join(', '), W - 30), W / 2, 49, { align: 'center' });
  doc.setFontSize(10);
  doc.text(`No. L: ${r.no_resit}`, W - 12, 60, { align: 'right' });
  doc.text(`Tarikh: ${dmy(r.tarikh)}`, W - 12, 65, { align: 'right' });
  let y = 73;
  const line = (k, v) => {
    doc.setFont('times', 'normal'); doc.text(k, 12, y);
    doc.setFont('times', 'bold'); const t = doc.splitTextToSize(String(v || '-'), W - 60); doc.text(t, 50, y);
    y += 5.5 * t.length; doc.setDrawColor(150); doc.setLineDashPattern([0.5, 0.8], 0); doc.line(12, y - 3.5, W - 12, y - 3.5); doc.setLineDashPattern([], 0);
  };
  line('Diterima daripada', r.pelajar.nama);
  line('Alamat', r.pelajar.alamat);
  line('Tahun (Umur)', r.pelajar.umur ? `${r.pelajar.umur} Tahun` : '-');
  line('Kaedah', `${r.kaedah} (${r.rujukan})`);
  y += 2;
  doc.setDrawColor(...G); doc.setFillColor(232, 245, 233); doc.rect(12, y, W - 24, 7, 'FD');
  doc.setFont('times', 'bold'); doc.text('Kerana Bayaran', 14, y + 5); doc.text('RM', W - 14, y + 5, { align: 'right' });
  y += 7; doc.setFont('times', 'normal');
  for (const i of r.items) {
    const t = doc.splitTextToSize(i.perkara, W - 60);
    const hgt = 6 * t.length;
    doc.rect(12, y, W - 24, hgt); doc.text(t, 14, y + 4.5); doc.text((i.jumlah_sen / 100).toFixed(2), W - 14, y + 4.5, { align: 'right' });
    y += hgt;
  }
  doc.setFont('times', 'bold'); doc.rect(12, y, W - 24, 7); doc.text('JUMLAH', 14, y + 5); doc.text((r.jumlah_sen / 100).toFixed(2), W - 14, y + 5, { align: 'right' });
  y += 14; doc.setFont('times', 'normal'); doc.text('Pegawai: ', 12, y); doc.setFont('times', 'bold'); doc.text(r.pegawai, 28, y);
  doc.setFont('times', 'italic'); doc.setFontSize(8); doc.text(doc.splitTextToSize(r.footer || 'Resit ini dijana oleh komputer.', W - 30), W / 2, 196, { align: 'center' });
  doc.save(`${r.no_resit}.pdf`);
}

/** Kad resit lengkap dengan butang cetak dan PDF. */
export function receiptPage(r, ctx) {
  const btnPdf = h('button', { class: 'btn btn-primary' }, 'Muat turun PDF');
  btnPdf.addEventListener('click', async () => { btnPdf.disabled = true; try { await downloadReceiptPdf(r, ctx); } finally { btnPdf.disabled = false; } });
  return h('div', {},
    renderReceipt(r, ctx),
    h('div', { class: 'actions no-print', style: 'justify-content:center' }, btnPdf, h('button', { class: 'btn btn-secondary', onclick: () => window.print() }, 'Cetak')),
    h('p', { class: 'caption no-print', style: 'text-align:center' }, `Jumlah: ${rm(r.jumlah_sen)}`));
}

/** F-13: resit dibuka dalam app (modal pratonton) dengan butang PDF dan Cetak. */
export function receiptModal(r, ctx) {
  const btnPdf = h('button', { class: 'btn btn-primary' }, 'Muat turun PDF');
  btnPdf.addEventListener('click', async () => { btnPdf.disabled = true; try { await downloadReceiptPdf(r, ctx); } finally { btnPdf.disabled = false; } });
  const cetak = () => {
    document.body.classList.add('print-modal');
    const off = () => { document.body.classList.remove('print-modal'); window.removeEventListener('afterprint', off); };
    window.addEventListener('afterprint', off);
    window.print();
  };
  return modal({ title: `Resit ${r.no_resit}`, wide: true,
    body: h('div', {}, renderReceipt(r, ctx), h('div', { class: 'actions no-print', style: 'justify-content:center' }, btnPdf, h('button', { class: 'btn btn-secondary', onclick: cetak }, 'Cetak'))) });
}
