// Ujian API semua fasa (IPD s.6 dan PRD s.7). Perlu: wrangler dev + mock Google + mock Bayarcash (tests/run-all.sh).
import { assert, ok, done, sql, esc, Client, login, seedBase, B, USERS, PW, png1x1, PDF_B64, BASE } from './lib.mjs';
import { hmacSha256Hex } from '../src/lib/crypto.js';

const BC_SECRET = 'mock-secret-key-123';
const MOCK_BC = 'http://127.0.0.1:8791';
const ksort = (o) => Object.keys(o).sort().map((k) => (o[k] ?? '')).join('|');
const CB_FIELDS = ['record_type', 'transaction_id', 'exchange_reference_number', 'exchange_transaction_id', 'order_number', 'currency', 'amount', 'payer_name', 'payer_email', 'payer_bank_name', 'status', 'status_description', 'datetime'];
async function callback(order, amount, status = '3', secret = BC_SECRET) {
  const d = { record_type: 'transaction', transaction_id: 'trx_x', exchange_reference_number: '1', exchange_transaction_id: 'X', order_number: order, currency: 'MYR', amount, payer_name: 'A', payer_email: 'a@b.com', payer_bank_name: 'Mock', status, status_description: 'ok', datetime: '2027-01-05 10:00:00' };
  const pick = {}; for (const f of CB_FIELDS) pick[f] = d[f];
  d.checksum = await hmacSha256Hex(secret, ksort(pick));
  const r = await fetch(BASE + '/api/gateway/callback', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(d) });
  return r.status;
}
const baki = (studentId) => sql(`SELECT COALESCE(SUM(c.jumlah_sen - (SELECT COALESCE(SUM(pi.jumlah_sen),0) FROM payment_items pi JOIN payments p ON p.id = pi.payment_id WHERE pi.charge_id = c.id AND p.status = 'Diluluskan')),0) AS b FROM charges c WHERE c.student_id = '${studentId}' AND c.status = 'aktif'`)[0].b;

console.log('Fasa 0: setup, config, header');
seedBase();
const anon = new Client();
let r = await anon.get('/api/config');
assert.equal(r.status, 200); assert.equal(r.data.perlu_setup, false); ok('config: setup tidak lagi diperlukan');
r = await anon.req('GET', '/setup'); assert.equal(r.status, 404); ok('/setup dikunci selepas pengguna wujud');
r = await anon.post('/api/setup', { setup_token: 'ujian-setup-token-1234567890', nama: 'X', login_id: 'xx1', kata_laluan: 'abc12345678' });
assert.equal(r.status, 409); ok('POST /api/setup ditolak (409) selepas dikunci');
r = await anon.req('GET', '/');
assert.match(r.headers.get('content-security-policy'), /script-src 'self'/); assert.equal(r.headers.get('x-frame-options'), 'DENY'); ok('CSP ketat + X-Frame-Options pada halaman statik');
r = await anon.post('/api/auth/login', { login_id: 'x', kata_laluan: 'y' }, { Origin: 'https://jahat.com' });
assert.equal(r.status, 403); ok('POST dari Origin lain ditolak');

console.log('Fasa 1: auth, kebenaran, cawangan, isolasi');
r = await anon.post('/api/auth/login', { login_id: USERS.adminA.login, kata_laluan: 'salah-salah1' });
assert.equal(r.status, 401); ok('kata laluan salah -> 401 mesej generik');
const sup = await login('super');
const a = await login('adminA');
const bAdm = await login('adminB');
assert.equal(sup.user.role, 'superadmin'); assert.equal(a.user.branch_id, B.a.id); ok('log masuk SuperAdmin dan admin cawangan');
assert.match(String((await sup.get('/api/me')).headers.get('cache-control')), /no-store/); ok('respons API no-store');
r = await sup.post('/api/users', { login_id: 'admin.baru', nama: 'ADMIN BARU', role: 'admin', branch_id: B.a.id });
assert.equal(r.status, 201); const temp = r.data.kata_laluan_sementara; const newId = r.data.id; ok('SuperAdmin cipta admin (kata laluan sementara)');
const nb = new Client();
r = await nb.post('/api/auth/login', { login_id: 'admin.baru', kata_laluan: temp }); assert.equal(r.status, 200);
r = await nb.get('/api/students'); assert.equal(r.status, 403); assert.equal(r.data.kod, 'TUKAR_KATA_LALUAN'); ok('admin baharu wajib tukar kata laluan sementara');
r = await nb.post('/api/account/password', { lama: temp, baharu: 'pendek' }); assert.equal(r.status, 400); ok('kata laluan lemah ditolak');
r = await nb.post('/api/account/password', { lama: temp, baharu: 'KataBaru12345' }); assert.equal(r.status, 200);
r = await nb.get('/api/students'); assert.equal(r.status, 200); ok('selepas tukar, akses dibenarkan');
r = await sup.post(`/api/users/${newId}/aktif`, { aktif: false }); assert.equal(r.status, 200);
r = await nb.get('/api/students'); assert.equal(r.status, 401); ok('admin dinyahaktif hilang akses serta-merta');
r = await a.get('/api/users'); assert.equal(r.status, 403); ok('admin cawangan tidak boleh urus admin');
r = await a.get('/api/audit'); assert.equal(r.status, 403); ok('audit log SuperAdmin sahaja');
r = await sup.post('/api/branches', { nama: 'PASTI AL FURQAN', kod_resit: 'pasti-al-furqan', yuran_bulanan: '450', yuran_tahunan: 0 });
assert.equal(r.status, 201); const brC = r.data.id;
assert.equal(sql(`SELECT kod_resit FROM branches WHERE id='${brC}'`)[0].kod_resit, 'PASTIALFURQAN'); ok('cawangan dicipta, kod resit dinormalkan');
r = await sup.post('/api/branches', { nama: 'PASTI AL FURQAN', kod_resit: 'LAIN' }); assert.equal(r.status, 409); ok('nama cawangan pendua ditolak');
r = await a.get('/api/branches'); assert.equal(r.data.items.length, 1); ok('admin nampak cawangan sendiri sahaja');
r = await a.get(`/api/students?branch_id=${B.b.id}`); assert.equal(r.status, 403); ok('admin A minta senarai cawangan B melalui API -> 403');
r = await sup.put('/api/settings', { nama_pusat: 'PASTI LEMBAH PANTAI', singkatan: 'PLP', warna_utama: 'merah' }); assert.equal(r.status, 400); ok('warna tidak sah ditolak');
r = await sup.put('/api/settings', { nama_pusat: 'PASTI LEMBAH PANTAI', singkatan: 'PLP', bank_nama: 'Bank Islam', bank_akaun: '1234567890', bank_pemegang: 'PASTI LP' }); assert.equal(r.status, 200);
r = await anon.get('/api/settings/awam'); assert.equal(r.data.tetapan.bank_akaun, '1234567890'); assert.equal(r.data.tetapan.drive_token_enc, undefined); ok('tetapan disimpan, tetapan awam terhad');
r = await a.put('/api/settings', { nama_pusat: 'X' }); assert.equal(r.status, 403); ok('admin cawangan tidak boleh ubah tetapan');
r = await sup.put('/api/permissions', { pelajar_tambah: false }); assert.equal(r.status, 200);
r = await a.post('/api/students', { nama: 'TEST TOGGLE', sesi: 2026 }); assert.equal(r.status, 403); assert.equal(r.data.kod, 'TIADA_KEBENARAN');
r = await a.get('/api/me'); assert.equal(r.data.user.kebenaran.pelajar_tambah, false); ok('toggle kebenaran dimatikan: disekat di server + menu tahu');
await sup.put('/api/permissions', { pelajar_tambah: true });

console.log('Fasa 2: pelajar, waris, guru, import, gambar');
r = await a.post('/api/teachers', { nama: 'Ustazah Aminah', telefon: '0131112222', kelas: '5 Tahun' }); assert.equal(r.status, 201); const tA = r.data.id;
r = await bAdm.put(`/api/teachers/${tA}`, { nama: 'X', kelas: 'x' }); assert.equal(r.status, 404); ok('guru: cipta, cawangan lain tidak boleh edit');
r = await a.post('/api/students', { nama: 'Ali bin Abu', ic_no: '210101-14-1111', jantina: 'L', sesi: 2026, umur: 5, kelas: '5 Tahun', teacher_id: tA, alamat: 'No 1, Jalan Mawar, 59200 Kuala Lumpur', yuran_bulanan: '230',
  waris: [{ nama: 'Abu bin Ali', telefon: '012-345 6789' }, { nama: 'Siti', telefon: '+60198887777' }] });
assert.equal(r.status, 201); const sAli = r.data.id;
r = await a.post('/api/students', { nama: 'Aminah binti Abu', ic_no: '220202141122', jantina: 'P', sesi: 2026, umur: 4, yuran_bulanan: 230, waris: [{ nama: 'Abu bin Ali', telefon: '0123456789' }] });
assert.equal(r.status, 201); const sAminah = r.data.id;
r = await a.post('/api/students', { nama: 'Pendua IC', ic_no: '210101141111', sesi: 2026 }); assert.equal(r.status, 409); ok('IC pendua ditolak');
r = await a.post('/api/students', { nama: 'Tiada IC', sesi: 2026, waris: [{ nama: 'W', telefon: '0111111111' }, { telefon: '0111111112' }, { telefon: '0111111113' }, { telefon: '0111111114' }] });
assert.equal(r.status, 400); ok('maksimum 3 waris');
assert.equal(sql(`SELECT COUNT(*) n FROM guardians WHERE telefon='0123456789'`)[0].n, 1); ok('telefon waris dinormal dan dikongsi adik-beradik (satu rekod waris)');
r = await a.get(`/api/students/${sAli}`); assert.equal(r.data.pelajar.waris.length, 2); assert.equal(r.data.adik_beradik.length, 1); assert.equal(r.data.pelajar.yuran_bulanan_sen, 23000); ok('profil: waris + adik-beradik');
r = await a.post('/api/students', { nama: 'Default Yuran', ic_no: '200303141133', sesi: 2026, umur: 6 }); assert.equal(r.status, 201);
assert.equal(sql(`SELECT yuran_bulanan_sen y FROM students WHERE id='${r.data.id}'`)[0].y, 23000); ok('yuran kosong -> ikut nilai lalai cawangan');
r = await bAdm.post('/api/students', { nama: 'Budak Cawangan B', ic_no: '190909149999', sesi: 2026, umur: 6, yuran_bulanan: 450, waris: [{ nama: 'Bapa B', telefon: '0177777777' }] });
assert.equal(r.status, 201); const sB = r.data.id;
r = await a.get(`/api/students/${sB}`); assert.equal(r.status, 404); ok('admin A baca pelajar cawangan B terus melalui ID -> 404');
r = await a.put(`/api/students/${sB}`, { nama: 'Ubah', sesi: 2026 }); assert.equal(r.status, 404); ok('admin A edit pelajar B -> 404');
r = await a.post('/api/students', { nama: 'Cuba Cawangan B', ic_no: '180808148888', sesi: 2026, branch_id: B.b.id }); assert.equal(r.status, 201);
assert.equal(sql(`SELECT branch_id FROM students WHERE id='${r.data.id}'`)[0].branch_id, B.a.id); ok('branch_id dari request diabaikan untuk admin cawangan (ambil dari sesi)');
r = await a.post(`/api/students/${sAli}/gambar`, { nama_asal: 'ali.png', data_base64: png1x1() }); assert.equal(r.status, 201); const gambarId = r.data.id;
r = await a.req('GET', `/api/files/${gambarId}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png');
r = await bAdm.req('GET', `/api/files/${gambarId}`); assert.equal(r.status, 404); ok('gambar ke Drive (mock), dihidang melalui Worker, cawangan lain 404');
r = await a.post(`/api/students/${sAli}/gambar`, { nama_asal: 'x.png', data_base64: Buffer.from('<script>alert(1)</script>').toString('base64') }); assert.equal(r.status, 415); ok('magic bytes: bukan imej ditolak');

// Import 115 baris (format export sedia ada).
const rows = [];
for (let i = 0; i < 115; i++) {
  const br = ["PASTI MU'MIN", 'PASTI AL FATH', 'PASTI AL FURQAN'][i % 3];
  rows.push({ Nama: `Pelajar Import ${i + 1}`, IC: i === 7 ? '' : `1901011${String(40000 + i).padStart(5, '0')}`, Jantina: i % 2 ? 'Perempuan' : 'Lelaki', Tahun: 2027, Kelas: 4 + (i % 3), Cawangan: br,
    'Nama Waris': `Waris ${i + 1}`, 'No Tel Waris': i < 28 ? JSON.stringify([`01${String(20000000 + i)}`, i % 5 === 0 ? `01${String(30000000 + i)}` : '']) : '', Alamat: `No ${i}, Jalan Ujian`,
    'Yuran Pendaftaran': 0, 'Yuran Bulanan': [230, 430, 450][i % 3] });
}
rows.push({ Nama: 'Pendua Dalam Fail', IC: rows[0].IC, Tahun: 2027, Kelas: 5, Cawangan: "PASTI MU'MIN" });
rows.push({ Nama: '=HYPERLINK("x")', IC: '123', Tahun: 2027, Kelas: 5, Cawangan: 'TIADA' });
r = await sup.post('/api/students/import', { nama_fail: 'export.xlsx', rows });
assert.equal(r.status, 200); assert.equal(r.data.pratonton, true);
assert.equal(r.data.ringkasan.jumlah, 117); assert.equal(r.data.ringkasan.ralat, 2);
assert.ok(r.data.rows.find((x) => x.baris === 9).mesej.some((m) => /IC kosong/.test(m))); ok('pratonton import: 117 baris, IC pendua dan IC/cawangan salah = ralat, IC kosong = amaran');
assert.equal(sql('SELECT COUNT(*) n FROM students WHERE sesi = 2027')[0].n, 0); ok('pratonton tidak menyimpan apa-apa');
r = await sup.post('/api/students/import', { nama_fail: 'export.xlsx', rows, simpan: true });
assert.equal(r.data.berjaya, 115); assert.equal(r.data.ralat.length, 2);
assert.equal(sql('SELECT COUNT(*) n FROM students WHERE sesi = 2027')[0].n, 115); ok('import: 115 pelajar masuk, 2 ralat dilaporkan per baris');
assert.equal(sql("SELECT COUNT(*) n FROM import_batches")[0].n, 1); ok('import_batches direkod');
r = await a.post('/api/students/import', { rows: [{ Nama: 'Bukan Cawangan', IC: '170707147777', Tahun: 2027, Kelas: 5, Cawangan: 'PASTI AL FATH' }] });
assert.equal(r.data.ringkasan.ralat, 1); ok('admin cawangan tidak boleh import ke cawangan lain');

console.log('Fasa 3: bil, yuran lain, matrix, dashboard');
r = await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 1 }); assert.equal(r.status, 200); const n1 = r.data.baharu;
r = await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 1 }); assert.equal(r.data.baharu, 0);
assert.ok(n1 >= 4); ok(`jana bil Jan 2026 dua kali: ${n1} kali pertama, 0 kali kedua (tiada pendua)`);
assert.equal(sql(`SELECT COUNT(*) n FROM charges WHERE branch_id = '${B.b.id}'`)[0].n, 0); ok('admin A jana bil cawangan sendiri sahaja');
r = await sup.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2027, bulan: 1 }); assert.equal(r.data.baharu, 115);
assert.equal(sql(`SELECT COUNT(*) n FROM charges WHERE student_id='${sAli}' AND bulan = 1`)[0].n, 1);
assert.equal(sql("SELECT COUNT(*) n FROM charges WHERE sesi = 2027 AND bulan = 1")[0].n, 115); ok('Januari 2027 berasingan daripada Januari 2026');
await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 2 });
r = await a.post('/api/charges/jana', { jenis: 'tahunan', sesi: 2026 }); assert.equal(r.data.baharu, 0); ok('yuran tahunan RM0 tidak dibilkan');
r = await a.post('/api/charges/lain', { tajuk: 'Baju Sukan', jumlah: '35', sesi: 2026, sasaran: 'umur', umur: 5, branch_id: B.a.id }); assert.equal(r.status, 200); const nBaju = r.data.baharu;
r = await a.post('/api/charges/lain', { tajuk: 'Baju Sukan', jumlah: '35', sesi: 2026, sasaran: 'umur', umur: 5 }); assert.equal(r.data.baharu, 0); ok(`yuran lain untuk umur 5: ${nBaju} bil, ulang tidak gandakan`);
r = await a.post('/api/charges/lain', { tajuk: 'Lawatan', jumlah: '20', sesi: 2026, sasaran: 'pelajar', student_id: sB }); assert.equal(r.status, 404); ok('yuran lain untuk pelajar cawangan lain ditolak');
r = await a.post('/api/charges/lain', { tajuk: 'Aktiviti Hari Guru', jumlah: '10', sesi: 2026, sasaran: 'pelajar', student_id: sAminah }); assert.equal(r.data.baharu, 1);
r = await a.get('/api/matrix?sesi=2026'); assert.equal(r.status, 200);
const rowAli = r.data.rows.find((x) => x.id === sAli); assert.equal(rowAli.bulan[1].status, 'belum'); assert.equal(rowAli.baki_sen, 23000 * 2 + 3500); ok('matrix 2026: status bulan + baki');
r = await a.get('/api/matrix?sesi=2027'); assert.ok(r.data.rows.length > 30); assert.ok(r.data.rows.every((x) => x.branch_nama === "PASTI MU'MIN")); ok('matrix 2027 cawangan sendiri');
r = await a.get('/api/dashboard?sesi=2026'); assert.equal(r.status, 200); assert.ok(r.data.tunggakan_sen > 0); ok('dashboard: tunggakan dikira');

console.log('Fasa 4: portal parent, upload, kelulusan, resit');
const versi = (await anon.get('/api/config')).data.versi_notis;
const par = new Client();
r = await par.post('/api/p/cari', { nilai: '210101141111', setuju: false, versi }); assert.equal(r.status, 400); ok('carian tanpa persetujuan notis privasi ditolak');
r = await par.post('/api/p/cari', { nilai: '210101-14-1111', setuju: true, versi });
assert.equal(r.status, 200); assert.equal(r.data.anak.length, 2); assert.equal(r.data.anak[0].ic_bertopeng.startsWith('******'), true); ok('cari guna IC anak: parent dengan 2 anak nampak kedua-duanya, IC bertopeng');
const par2 = new Client();
r = await par2.post('/api/p/cari', { nilai: '+6012-3456789', setuju: true, versi }); assert.equal(r.data.anak.length, 2); ok('cari guna telefon waris (format +60) jumpa 2 anak');
r = await new Client().post('/api/p/cari', { nilai: '999999999999', setuju: true, versi }); assert.equal(r.status, 404); assert.equal(r.data.mesej.startsWith('Tiada rekod'), true); ok('tiada rekod: mesej sama');
assert.equal(sql("SELECT COUNT(*) n FROM consents")[0].n >= 2, true); ok('persetujuan direkod');
r = await par.get(`/api/p/anak/${sAli}?sesi=2026`); assert.equal(r.status, 200); assert.equal(r.data.pelajar.alamat.startsWith('*****'), true); assert.equal(r.data.pelajar.waris[0].telefon.includes('***'), true);
const bilAli = r.data.bil; ok('yuran anak: alamat dan telefon bertopeng');
r = await par.get(`/api/p/anak/${sB}`); assert.equal(r.status, 404); ok('parent ubah ID dalam request ke anak orang lain -> 404');
const jan = bilAli.find((x) => x.jenis === 'bulanan' && x.bulan === 1); const feb = bilAli.find((x) => x.jenis === 'bulanan' && x.bulan === 2);
const bakiAwal = baki(sAli);
const bayarManual = (items, extra = {}) => par.post('/api/p/bayar', { student_id: sAli, kaedah: 'manual', items, payer_nama: 'Abu bin Ali', payer_telefon: '0123456789', tarikh_bayar: '2026-12-10', bukti: { nama_asal: 'resit.pdf', data_base64: PDF_B64 }, ...extra });
r = await bayarManual([{ charge_id: jan.id, jumlah_sen: 30000 }]); assert.equal(r.status, 409); ok('bayaran melebihi baki ditolak');
r = await par.post('/api/p/bayar', { student_id: sB, kaedah: 'manual', items: [{ charge_id: jan.id, jumlah_sen: 100 }] }); assert.equal(r.status, 404); ok('parent bayar untuk anak orang lain -> 404');
r = await bayarManual([{ charge_id: jan.id, jumlah_sen: 10000 }]); assert.equal(r.status, 201); const pSeparuh = r.data.id;
assert.equal(baki(sAli), bakiAwal); ok('bayaran PENDING (Menunggu Kelulusan) tidak kurangkan baki');
r = await bayarManual([{ charge_id: jan.id, jumlah_sen: 13001 }]); assert.equal(r.status, 409); ok('jumlah > baki tolak yang sedang diproses ditolak (elak bayar dua kali)');
r = await par.get(`/api/p/resit/${pSeparuh}`); assert.equal(r.status, 404); ok('resit tidak wujud sebelum disahkan');
r = await bAdm.post(`/api/payments/${pSeparuh}/lulus`, {}); assert.equal(r.status, 404); ok('admin cawangan B tidak boleh lulus bayaran cawangan A');
r = await a.post(`/api/payments/${pSeparuh}/tolak`, { sebab: '' }); assert.equal(r.status, 400); ok('tolak tanpa sebab ditolak');
r = await a.post(`/api/payments/${pSeparuh}/tolak`, { sebab: 'Bukti tidak jelas' }); assert.equal(r.status, 200);
assert.equal(baki(sAli), bakiAwal); ok('bayaran DITOLAK: baki tidak berubah');
r = await par.get(`/api/p/bayaran/${pSeparuh}`); assert.equal(r.data.bayaran.status, 'Ditolak'); assert.equal(r.data.bayaran.sebab_tolak, 'Bukti tidak jelas'); ok('parent nampak status Ditolak + sebab');
r = await bayarManual([{ charge_id: jan.id, jumlah_sen: 10000 }]); const pS1 = r.data.id;
r = await a.req('GET', `/api/files/${sql(`SELECT bukti_file_id f FROM payments WHERE id='${pS1}'`)[0].f}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); ok('admin buka bukti (PDF) melalui Worker');
r = await a.post(`/api/payments/${pS1}/lulus`, {}); assert.equal(r.status, 200);
assert.match(r.data.no_resit, /^PASTIMUMIN-\d{4}-000001$/); const resit1 = r.data.no_resit;
assert.equal(baki(sAli), bakiAwal - 10000); ok(`lulus: baki berkurang, resit ${resit1}`);
r = await a.post(`/api/payments/${pS1}/lulus`, {}); assert.equal(r.status, 409); ok('lulus dua kali ditolak');
r = await bayarManual([{ charge_id: jan.id, jumlah_sen: 13000 }, { charge_id: feb.id, jumlah_sen: 23000 }]); const pS2 = r.data.id;
r = await a.post(`/api/payments/${pS2}/lulus`, {}); assert.match(r.data.no_resit, /-000002$/); ok('bayaran separa + penuh beberapa bil, nombor resit bersiri');
r = await par.get(`/api/p/resit/${pS2}`); assert.equal(r.status, 200);
const rs = r.data.resit; assert.equal(rs.pelajar.umur, 5); assert.equal(rs.pegawai, "Admin PASTI MU'MIN"); assert.equal(rs.items.length, 2); assert.equal(rs.jumlah_sen, 36000);
ok('resit snapshot: umur (bukan sesi), "Admin PASTI MU\'MIN", pecahan');
await a.put(`/api/students/${sAli}`, { nama: 'Ali Nama Baru', sesi: 2026, umur: 5, alamat: 'Alamat baru' });
r = await par.get(`/api/p/resit/${pS2}`); assert.equal(r.data.resit.pelajar.nama, 'ALI BIN ABU'); ok('resit lama tidak berubah bila data pelajar diedit');
assert.equal(sql("SELECT COUNT(*) n FROM (SELECT no_resit FROM receipts GROUP BY no_resit HAVING COUNT(*) > 1)")[0].n, 0); ok('nombor resit tidak berulang');
r = await par.put(`/api/p/anak/${sAli}`, { telefon_baharu: '0129998888', ic_sah: '210101141112' }); assert.equal(r.status, 400); ok('tukar telefon dengan IC salah ditolak');
r = await par.put(`/api/p/anak/${sAli}`, { telefon_baharu: '0129998888', ic_sah: '210101141111', waris_indeks: 1 }); assert.equal(r.status, 200);
r = await par.put(`/api/p/anak/${sAli}`, { alamat: 'No 9, Jalan Baru, 59200 Kuala Lumpur' }); assert.equal(r.status, 200);
assert.ok(sql("SELECT COUNT(*) n FROM audit_log WHERE tindakan = 'PARENT_KEMASKINI'")[0].n >= 2); ok('parent kemaskini telefon (perlu IC) + alamat, direkod dalam audit');
r = await par.post(`/api/p/anak/${sAli}/gambar`, { nama_asal: 'g.png', data_base64: png1x1() }); assert.equal(r.status, 201);
r = await par.req('GET', `/api/p/anak/${sAli}/gambar`); assert.equal(r.status, 200); ok('parent muat naik dan lihat gambar anak');
r = await anon.req('GET', `/api/p/anak/${sAli}/gambar`); assert.equal(r.status, 401); ok('tanpa sesi parent -> 401');

console.log('Fasa 5: Bayarcash (mock)');
const mar = (await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 3 }), sql(`SELECT id FROM charges WHERE student_id='${sAli}' AND bulan=3 AND sesi=2026`)[0].id);
r = await par.post('/api/p/bayar', { student_id: sAli, kaedah: 'online', items: [{ charge_id: mar, jumlah_sen: 23000 }], payer_nama: 'Abu', payer_telefon: '0123456789' });
assert.equal(r.status, 400); ok('online tanpa emel ditolak');
r = await par.post('/api/p/bayar', { student_id: sAli, kaedah: 'online', items: [{ charge_id: mar, jumlah_sen: 23000 }], payer_nama: 'Abu bin Ali', payer_telefon: '0123456789', payer_email: 'abu@contoh.com' });
assert.equal(r.status, 201); assert.match(r.data.url, /127\.0\.0\.1:8791\/pay\//); const pOn = r.data.id; const order = r.data.rujukan; ok(`payment intent dicipta ${order}`);
const bakiSebelum = baki(sAli);
assert.equal(await callback(order, '230.00', '3', 'rahsia-palsu'), 400);
assert.equal(sql(`SELECT status s FROM payments WHERE id='${pOn}'`)[0].s, 'Menunggu Bayaran'); ok('callback checksum palsu: tiada perubahan');
assert.equal(await callback(order, '230.00', '3'), 200);
assert.equal(sql(`SELECT status s FROM payments WHERE id='${pOn}'`)[0].s, 'Menunggu Bayaran'); ok('callback sah TETAPI API Bayarcash tiada transaksi berjaya: tiada perubahan');
await fetch(MOCK_BC + '/__set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_number: order, status: 3 }) });
assert.equal(await callback(order, '230.00', '3'), 200);
assert.equal(sql(`SELECT status s FROM payments WHERE id='${pOn}'`)[0].s, 'Diluluskan');
assert.equal(await callback(order, '230.00', '3'), 200);
assert.equal(sql(`SELECT COUNT(*) n FROM receipts WHERE payment_id='${pOn}'`)[0].n, 1); assert.equal(baki(sAli), bakiSebelum - 23000); ok('callback sah + disahkan API: diluluskan sekali; callback berulang tidak gandakan');
r = await par.get(`/api/p/bayaran/${pOn}`); assert.equal(r.data.bayaran.status, 'Diluluskan'); assert.ok(r.data.bayaran.no_resit); ok('S-19: status Diluluskan + resit tersedia');
// Jumlah tidak sepadan
const apr = (await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 4 }), sql(`SELECT id FROM charges WHERE student_id='${sAli}' AND bulan=4 AND sesi=2026`)[0].id);
r = await par.post('/api/p/bayar', { student_id: sAli, kaedah: 'online', items: [{ charge_id: apr, jumlah_sen: 23000 }], payer_nama: 'Abu bin Ali', payer_telefon: '0123456789', payer_email: 'abu@contoh.com' });
const o2 = r.data.rujukan; const p2 = r.data.id;
await fetch(MOCK_BC + '/__set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_number: o2, status: 3, amount: 1.0 }) });
await callback(o2, '1.00', '3');
assert.equal(sql(`SELECT status s FROM payments WHERE id='${p2}'`)[0].s, 'Menunggu Bayaran'); assert.equal(sql(`SELECT status_sahih s FROM gateway_events WHERE order_no='${o2}'`)[0].s, 'Tidak Sepadan'); ok('jumlah tidak sepadan: tidak diluluskan, ditanda untuk semakan');
// Gagal
const may = (await a.post('/api/charges/jana', { jenis: 'bulanan', sesi: 2026, bulan: 5 }), sql(`SELECT id FROM charges WHERE student_id='${sAli}' AND bulan=5 AND sesi=2026`)[0].id);
r = await par.post('/api/p/bayar', { student_id: sAli, kaedah: 'online', items: [{ charge_id: may, jumlah_sen: 23000 }], payer_nama: 'Abu bin Ali', payer_telefon: '0123456789', payer_email: 'abu@contoh.com' });
const o3 = r.data.rujukan; const p3 = r.data.id;
await fetch(MOCK_BC + '/__set', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order_number: o3, status: 2 }) });
r = await par.post(`/api/p/bayaran/${p3}/semak`, {}); assert.equal(r.data.status, 'Gagal'); ok('semak status: transaksi gagal -> Gagal, bil dilepaskan');
r = await bayarManual([{ charge_id: may, jumlah_sen: 23000 }]); assert.equal(r.status, 201); ok('selepas gagal, bil boleh dibayar semula');

console.log('Fasa 6: laporan, WhatsApp, cron, backup');
r = await a.get('/api/reports/kutipan?sesi=2026'); assert.equal(r.status, 200); assert.ok(r.data.rows.length >= 2); assert.ok(r.data.rows.every((x) => x[5] === "PASTI MU'MIN")); ok('laporan kutipan (cawangan sendiri)');
r = await a.get('/api/reports/pelajar?sesi=2027&ic_penuh=1'); assert.ok(r.data.rows.every((x) => !x[1] || x[1].startsWith('******'))); ok('admin cawangan: IC bertopeng dalam export');
r = await a.get('/api/reports/tunggakan?sesi=2026'); assert.ok(r.data.rows.length > 0); ok('laporan tunggakan');
r = await a.get(`/api/students/${sAminah}/wa`); assert.equal(r.status, 200); assert.match(r.data.links[0].url, /^https:\/\/wa\.me\/60123456789\?text=/); ok('pautan wa.me dengan mesej tunggakan');
await sup.put('/api/permissions', { whatsapp: false });
r = await a.get(`/api/students/${sAminah}/wa`); assert.equal(r.status, 403); ok('toggle WhatsApp dimatikan -> disekat');
await sup.put('/api/permissions', { whatsapp: true });
r = await fetch(BASE + '/__scheduled?cron=17+17+*+*+*'); assert.equal(r.status, 200);
await new Promise((res) => setTimeout(res, 1500));
const tg = sql("SELECT ringkasan FROM audit_log WHERE tindakan = 'TUGAS_BERJADUAL' ORDER BY id DESC LIMIT 1")[0];
assert.ok(tg, 'tugas berjadual direkod'); const hasil = JSON.parse(tg.ringkasan); assert.equal(hasil.drive, 'ok'); assert.ok(hasil.backup); ok(`cron harian: ${tg.ringkasan.slice(0, 120)}`);
r = await sup.req('GET', '/api/backup/muat-turun'); assert.equal(r.status, 200); const bk = JSON.parse(r.text);
assert.equal(bk.format, 'sistem-pasti-backup'); assert.ok(bk.tables.students.length >= 118); assert.ok(!bk.tables.settings.some((x) => x.kunci === 'drive_token_enc')); ok('backup JSON: semua jadual, tanpa token Drive');
r = await a.req('GET', '/api/backup/muat-turun'); assert.equal(r.status, 403); ok('backup SuperAdmin sahaja');
r = await sup.get('/api/audit'); assert.ok(r.data.total > 20); ok('audit log merekod tindakan');
assert.throws(() => sql('DELETE FROM audit_log')); ok('audit log tidak boleh dipadam (trigger)');

console.log('Kemaskini docs v2 (17/12/2026): F-07, F-16, F-21, F-22');
// F-21: pilih bil untuk mesej WhatsApp
r = await a.get(`/api/students/${sAminah}/wa`); const waBil = r.data.bil; assert.ok(waBil.length >= 2);
r = await a.get(`/api/students/${sAminah}/wa?bil=${waBil[0].id}`); assert.equal(r.status, 200); assert.equal(r.data.jumlah_sen, waBil[0].baki_sen);
assert.ok(decodeURIComponent(r.data.links[0].url).includes(waBil[0].label)); assert.ok(!decodeURIComponent(r.data.links[0].url).includes(waBil[1].label)); ok('WhatsApp: hanya bil yang dipilih masuk mesej');
// F-07: matikan bil automatik
r = await sup.put('/api/settings', { auto_bil_aktif: 'x' }); assert.equal(r.status, 400);
r = await a.put('/api/settings', { auto_bil_aktif: '0' }); assert.equal(r.status, 403);
r = await sup.put('/api/settings', { auto_bil_aktif: '0' }); assert.equal(r.status, 200);
r = await fetch(BASE + '/__scheduled?cron=17+17+*+*+*'); await new Promise((res) => setTimeout(res, 1500));
assert.equal(JSON.parse(sql("SELECT ringkasan FROM audit_log WHERE tindakan = 'TUGAS_BERJADUAL' ORDER BY id DESC LIMIT 1")[0].ringkasan).bil_bulanan, 'dimatikan'); ok('bil automatik dimatikan: cron tidak jana bil (SuperAdmin sahaja boleh ubah)');
await sup.put('/api/settings', { auto_bil_aktif: '1' });
r = await sup.get('/api/settings'); assert.equal(r.data.tetapan.auto_bil_aktif, '1'); assert.ok(r.data.tetapan.bil_auto_terakhir); ok('bil automatik dihidupkan semula; jana terakhir direkod');
// F-16: muat naik, pratonton dan buang logo
r = await sup.post('/api/settings/aset', { jenis: 'logo', nama_asal: 'logo.png', data_base64: png1x1() }); assert.equal(r.status, 201);
r = await anon.req('GET', '/api/aset/logo'); assert.equal(r.status, 200);
r = await a.post('/api/settings/aset/logo/buang', {}); assert.equal(r.status, 403);
r = await sup.post('/api/settings/aset/logo/buang', {}); assert.equal(r.status, 200);
r = await anon.req('GET', '/api/aset/logo'); assert.equal(r.status, 404);
r = await anon.get('/api/config'); assert.equal(r.data.ada_logo, false); ok('logo: muat naik, papar, buang (SuperAdmin sahaja)');
// F-22: rekod transaksi dengan tapisan
r = await a.get('/api/payments'); assert.ok(r.data.items.length > 0); assert.ok(r.data.items.every((x) => typeof x.keterangan === 'string' && x.keterangan.length > 0)); ok('rekod transaksi: setiap bayaran ada keterangan bil');
assert.ok(r.data.items.every((x) => x.branch_nama === "PASTI MU'MIN")); ok('rekod transaksi: admin cawangan nampak cawangan sendiri sahaja');
r = await a.get('/api/payments?jenis_bil=bulanan'); assert.ok(r.data.items.length > 0 && r.data.items.every((x) => /Bulanan/i.test(x.keterangan)));
r = await a.get('/api/payments?dari=2099-01-01'); assert.equal(r.data.total, 0);
r = await a.get('/api/payments?jumlah=230'); assert.ok(r.data.items.length > 0 && r.data.items.every((x) => x.jumlah_sen === 23000));
r = await a.get('/api/payments?status=Diluluskan&kaedah=manual'); assert.ok(r.data.items.every((x) => x.status === 'Diluluskan' && x.kaedah === 'manual')); ok('rekod transaksi: tapis tarikh, jenis yuran, jumlah, status, jenis bayaran');

console.log('Pentest ringkas');
r = await anon.get('/api/students'); assert.equal(r.status, 401);
r = await anon.get(`/api/p/anak/${sAli}`); assert.equal(r.status, 401);
r = await a.post('/api/students', { nama: 'X' }, { 'Content-Type': 'text/plain' }).catch(() => ({ status: 415 }));
r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { Origin: BASE, 'Content-Type': 'text/plain' }, body: '{}' }); assert.equal(r.status, 415); ok('tanpa sesi -> 401; Content-Type bukan JSON -> 415 (CSRF)');
r = await a.get(`/api/students?q=${encodeURIComponent("' OR 1=1 --")}`); assert.equal(r.status, 200); assert.equal(r.data.total, 0); ok('suntikan SQL dalam carian tiada kesan');
const blk = new Client();
let blocked = false;
for (let i = 0; i < 30; i++) { const x = await blk.post('/api/p/cari', { nilai: `0110000${String(i).padStart(4, '0')}`, setuju: true, versi }); if (x.status === 429) { blocked = true; break; } }
assert.ok(blocked); ok('30 carian berturut-turut: disekat (429)');
let blocked2 = false;
for (let i = 0; i < 8; i++) { const x = await new Client().post('/api/p/cari', { nilai: '210101141111', setuju: true, versi }); if (x.status === 429) { blocked2 = true; break; } }
assert.ok(blocked2); ok('had berasingan setiap nilai carian (IP berbeza tetap disekat)');
let lb = false;
for (let i = 0; i < 10; i++) { const x = await blk.post('/api/auth/login', { login_id: 'ujian.a', kata_laluan: 'salah' + i }); if (x.status === 429) { lb = true; break; } }
assert.ok(lb); ok('log masuk admin disekat selepas 8 cubaan gagal');
done('api');
