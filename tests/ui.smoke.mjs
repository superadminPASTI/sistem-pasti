import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); const { chromium } = require('playwright');
import fs from 'node:fs';
// Ujian UI (Playwright): aliran parent + admin, 360px tanpa skrol mendatar. Jalankan selepas api.test.mjs (guna data ujian).
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const OUT = process.argv[2] || fs.mkdtempSync('/tmp/pasti-ui-');
const errors = [];
const browser = await chromium.launch();
async function newPage(w = 360) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 760 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`[pageerror ${p.url()}] ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(`[console ${p.url()}] ${m.text()}`); });
  p.on('response', (r) => { if (r.status() >= 500) errors.push(`[${r.status()}] ${r.url()}`); });
  return p;
}
async function noHScroll(p, label) {
  const sw = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (sw > 1) errors.push(`[hscroll ${label}] lebih ${sw}px`);
}
// ---- Parent
const p = await newPage(360);
await p.goto(BASE + '/');
await p.waitForSelector('input[name=nilai]');
await noHScroll(p, 'cari');
await p.screenshot({ path: `${OUT}/p1-cari.png`, fullPage: true });
await p.fill('input[name=nilai]', '220202141122');
await p.click('#setuju');
await p.click('button:has-text("Semak Yuran")');
await p.waitForSelector('.child-card', { timeout: 10000 });
await p.screenshot({ path: `${OUT}/p2a-senarai-anak.png`, fullPage: true });
await p.locator('a.child-card:has-text("AMINAH")').click();
await p.waitForSelector('.bill-row', { timeout: 10000 });
await noHScroll(p, 'anak');
await p.screenshot({ path: `${OUT}/p2-anak.png`, fullPage: true });
await p.locator('.bill-row input[type=checkbox]').first().check();
await p.click('.pay-bar button');
await p.waitForSelector('text=Bayar Yuran');
await noHScroll(p, 'bayar');
await p.screenshot({ path: `${OUT}/p3-bayar.png`, fullPage: true });
await p.click('button:has-text("Upload Resit")');
await p.fill('input[name=payer_nama]', 'Abu Bakar');
await p.fill('input[name=payer_telefon]', '0123456789');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
fs.writeFileSync(`${OUT}/bukti.png`, png);
await p.setInputFiles('#bukti', `${OUT}/bukti.png`);
await p.click('button:has-text("Hantar Bukti Bayaran")');
await p.waitForSelector('text=Menunggu pengesahan', { timeout: 15000 });
await p.screenshot({ path: `${OUT}/p4-status.png`, fullPage: true });
const statusUrl = p.url();
// online
await p.goto(BASE + '/#/anak');
await p.waitForTimeout(800);
await p.goto(BASE + '/#/privasi'); await p.waitForSelector('text=Notis Privasi'); await noHScroll(p, 'privasi');

// ---- Admin
const a = await newPage(1280);
await a.goto(BASE + '/admin');
await a.waitForSelector('input[name=login_id]');
await a.fill('input[name=login_id]', 'ujian.super');
await a.fill('input[name=kata_laluan]', 'Ujian#Kata123');
await a.click('button:has-text("Log Masuk")');
await a.waitForSelector('.stat-row', { timeout: 10000 });
await a.screenshot({ path: `${OUT}/a1-dashboard.png`, fullPage: true });
for (const r of ['pelajar', 'import', 'guru', 'bil', 'bayaran', 'transaksi', 'matrix', 'laporan', 'callback', 'cawangan', 'pengguna', 'tetapan', 'audit', 'akaun']) {
  await a.goto(`${BASE}/#/a/${r}`);
  await a.waitForTimeout(900);
  const al = await a.locator('.alert-error:not(.hidden)').count();
  if (al) errors.push(`[alert ${r}] ${await a.locator('.alert-error:not(.hidden)').first().innerText()}`);
  await a.screenshot({ path: `${OUT}/a-${r}.png`, fullPage: true });
}
// approve the pending payment
await a.goto(`${BASE}/#/a/bayaran?status=Menunggu%20Kelulusan`);
await a.waitForSelector('a:has-text("Semak")');
await a.locator('a:has-text("Semak")').first().click();
await a.waitForSelector('button:has-text("Luluskan")');
await a.screenshot({ path: `${OUT}/a-bayaran-detail.png`, fullPage: true });
await a.click('button:has-text("Luluskan & keluarkan resit")');
await a.click('.modal button:has-text("Luluskan")');
await a.waitForSelector(`button:has-text("-${new Date().getFullYear()}-")`, { timeout: 10000 });
await a.locator(`button:has-text("-${new Date().getFullYear()}-")`).first().click();
await a.waitForSelector('.modal .resit');
await a.screenshot({ path: `${OUT}/a-resit.png`, fullPage: true });
// S-23 rekod transaksi: resit dan bukti dalam modal
await a.goto(`${BASE}/#/a/transaksi`);
await a.waitForSelector('tbody tr');
await a.locator('tbody button:has-text("Resit")').first().click();
await a.waitForSelector('.modal .resit');
await a.keyboard.press('Escape');
await a.locator('tbody button:has-text("Bukti")').first().click();
await a.waitForSelector('.modal .file-img, .modal .file-frame', { timeout: 10000 });
await a.screenshot({ path: `${OUT}/a-transaksi-bukti.png`, fullPage: true });
await a.keyboard.press('Escape');
// laporan: pilih lajur
await a.goto(`${BASE}/#/a/laporan`);
await a.click('button:has-text("Jana laporan")');
await a.waitForSelector('.col-picks input');
const nCol = await a.locator('table thead th').count();
await a.locator('.col-picks input').first().uncheck();
if ((await a.locator('table thead th').count()) !== nCol - 1) errors.push('[laporan] nyahpilih lajur tidak buang lajur pratonton');
// pelajar detail
await a.goto(`${BASE}/#/a/pelajar`);
await a.waitForSelector('tbody tr a');
await a.locator('tbody tr a').first().click();
await a.waitForTimeout(1000);
{ // regresi: telefon waris tidak boleh ada '0' berganda (00123...) dalam paparan atau borang edit
  const teks = await a.locator('main').innerText();
  if (/(^|\D)001\d{8,9}(\D|$)/.test(teks)) errors.push('[pelajar] telefon waris dipaparkan dengan 0 berganda');
}
await a.screenshot({ path: `${OUT}/a-pelajar-detail.png`, fullPage: true });
// laporan run
await a.goto(`${BASE}/#/a/laporan`);
await a.waitForSelector('button:has-text("Jana laporan")');
await a.click('button:has-text("Jana laporan")');
await a.waitForTimeout(1000);
await a.screenshot({ path: `${OUT}/a-laporan-run.png`, fullPage: true });
// mobile admin
const m = await newPage(360);
await m.goto(BASE + '/admin');
await m.fill('input[name=login_id]', 'ujian.a');
await m.fill('input[name=kata_laluan]', 'Ujian#Kata123');
await m.click('button:has-text("Log Masuk")');
await m.waitForSelector('.stat-row');
await noHScroll(m, 'admin-mobile-dashboard');
await m.screenshot({ path: `${OUT}/m-dashboard.png`, fullPage: true });
// parent status after approval
await p.goto(statusUrl); await p.waitForTimeout(1200);
await p.screenshot({ path: `${OUT}/p5-status-lulus.png`, fullPage: true });
const lr = await p.locator('button:has-text("Lihat Resit")').count();
if (lr) { await p.click('button:has-text("Lihat Resit")'); await p.waitForSelector('.modal .resit'); await noHScroll(p, 'resit'); await p.screenshot({ path: `${OUT}/p6-resit.png`, fullPage: true }); }
else errors.push('[parent] tiada butang Lihat Resit selepas lulus');
await browser.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`LULUS ujian UI (screenshot: ${OUT})`);
