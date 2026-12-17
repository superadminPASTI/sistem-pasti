# STATUS: Sistem Pengurusan PASTI

Dikemas kini: 17/12/2026 (diselaraskan dengan docs v2: F-22, S-23 dan butiran UI)

## Ringkasan fasa (IPD s.5)

| Fasa | Skop | Status | Bukti |
|---|---|---|---|
| 0 | Fork demojaim, schema/seed, backup + restore, ukur CPU | Siap kecuali 0.3 | Schema & seed boleh dijalankan dua kali; `tests/restore.test.mjs` (18 jadual, semua baris sepadan). **0.3 ukur CPU PBKDF2 perlu deploy sebenar** (DEPLOY.md langkah F) |
| 1 | S-01, S-11, S-12, S-13, S-14 | Siap | Ujian API Fasa 1: isolasi cawangan 403/404, nyahaktif berkesan serta-merta, kunci SuperAdmin terakhir |
| 2 | S-03..S-06, Drive, gambar | Siap | Import 115 baris dengan ralat per baris, maks 3 waris, gambar ke Drive (mock) |
| 3 | Bil idempotent + cron, S-07, S-09, S-02 | Siap | Jana dua kali tiada pendua; Januari 2027 bil baharu |
| 4 | Portal parent, S-21, S-18, S-08, S-20, S-22, S-23 | Siap | Adik-beradik dalam satu carian; pending/ditolak tidak kurangkan baki; resit hanya selepas lulus |
| 5 | Bayarcash | Siap (mock) | Checksum palsu / callback berganda tiada kesan; disahkan semula dengan API. **Perlu ujian sandbox sebenar** |
| 6 | S-10, PWA, wa.me | Siap | Export Excel/PDF, service worker, pautan WhatsApp |
| 7 | Pentest, UAT, import sebenar, go-live | Separa | Pentest ringkas automatik lulus; UAT, import data sebenar dan go-live perlu client |

Keputusan `npm test` terakhir: sintaks semua JS OK, **106 ujian API lulus**, 2 ujian restore lulus, ujian UI Playwright lulus (aliran parent + admin, 360px tanpa skrol mendatar).

Belum diuji pada perkhidmatan sebenar: Cloudflare production (CPU, cron sebenar), Google Drive sebenar, Bayarcash sandbox/production. Semua itu diuji dengan mock yang meniru API.

## Perubahan docs v2 (17/12/2026) dan pelaksanaan

| Keperluan | Dibuat |
|---|---|
| F-07 hidup/matikan bil automatik + Jana Sekarang | Tetapan > Bil automatik (`settings.auto_bil_aktif`); cron langkau bila mati; tarikh jana terakhir dipapar |
| F-11 salin no akaun; mesej bila bank kosong | Butang salin sedia ada; mesej "belum disediakan" + cadang Bayar Online |
| F-13 resit dan bukti dalam modal | Resit (parent dan admin) dan bukti (gambar/PDF) dibuka dalam modal; Cetak hanya mencetak resit |
| F-14 trend, pautan pantas, tapis tahun/cawangan/nama | Graf bulanan, pautan pantas tambahan, carian nama di Dashboard dan Matrix |
| F-15 pilih lajur + pratonton | Kotak semak lajur; pratonton dan Excel/PDF ikut lajur dipilih |
| F-16 pratonton dan buang logo/QR | Pratonton sebelum muat naik; butang Buang |
| F-17 log masuk berjaya/gagal/disekat | Sedia ada (LOGIN_BERJAYA, LOGIN_GAGAL, LOGIN_DISEKAT) |
| F-21 pilih bulan/tahunan untuk WhatsApp | Kotak semak setiap bil tertunggak; mesej dan jumlah dikira semula |
| F-22 / S-23 Rekod Transaksi | Menu baharu: tapis tarikh, nama, jenis bayaran, jenis yuran, keterangan, jumlah, status, cawangan; buka resit/bukti; tukar status |
| AFD drawer telefon, DBD toast kanan atas | Sedia ada |

"Tukar status" dalam S-23 hanya membenarkan peralihan yang sah: Menunggu Kelulusan ke Diluluskan/Ditolak, dan bayaran online yang tergantung disemak dengan Bayarcash. Status muktamad (Diluluskan, Ditolak, Gagal) tidak boleh diubah supaya resit dan baki tidak bercanggah. Jika client mahu boleh "batalkan resit", itu perlu dibincang (perubahan skop).

Changelog PRD menyebut "repo pastilembahpantaibaru". Repo itu tidak dapat diakses dalam sesi ini; pelaksanaan dibuat berdasarkan teks docs sahaja. Jika ada butiran UI khusus dalam repo itu, hantar screenshot untuk diselaraskan.

Tambahan teknikal: CSP `frame-src blob:` (sebelum ini `'none'`) untuk pratonton PDF bukti dalam modal. Hanya blob yang dimuat oleh app sendiri; tiada laman luar boleh di-embed.

## Perbezaan daripada BSD (perlu pengesahan)

IPD minta tidak ubah schema tanpa tanya. Tambahan berikut dibuat kerana perlu untuk fungsi dalam PRD; tiada lajur BSD dibuang:

| Jadual | Tambahan | Sebab |
|---|---|---|
| `payments` | `student_id`, `branch_id` | Isolasi cawangan dan satu bayaran = satu pelajar tanpa join panjang |
| `payments` | `payer_nama`, `payer_telefon`, `payer_email` | Bayarcash wajibkan maklumat pembayar; admin perlu nampak siapa bayar |
| `_guard` | jadual baharu `CHECK (x = 0)` | Membatalkan batch D1 secara atomik jika bayaran melebihi baki (elak bayar dua kali serentak) |
| `permissions` | `label`, `susunan` | Paparan 13 toggle dalam S-11 |
| `students` | `tarikh_berhenti`, `updated_at` | Rekod bila pelajar berhenti |
| `files` | `kaitan_jenis`, `nama_asal`, `uploaded_by` | Kawalan akses fail dan audit |
| `settings` | kunci `bil_auto_terakhir`, `backup_terakhir`, `drive_ping_terakhir` (baris, bukan lajur) | Status untuk paparan Tetapan/Dashboard |

## Andaian yang dibuat

1. Satu bayaran untuk seorang pelajar sahaja. Parent dengan dua anak bayar dua kali (resit berasingan, ikut cawangan masing-masing).
2. Bil tahunan dijana manual oleh admin (awal sesi); bil bulanan automatik pada 1 haribulan.
3. Lajur "Kelas" dalam Excel lama dibaca sebagai umur (4/5/6). Nama kelas sebenar boleh diisi dalam lajur "Nama Kelas".
4. Pelajar tanpa IC tetap boleh diimport (amaran); parent hanya boleh cari guna telefon waris.
5. Tukar telefon oleh parent perlu taip semula IC anak.
6. Ikon dan logo dalam `public/icons` ialah placeholder hijau "P". Ganti dengan logo client (atau muat naik logo di Tetapan; resit dan header akan guna logo itu).
7. Pegawai pada resit: "Admin <nama cawangan>" (DBD s.6).
8. Format resit `KODRESIT-TAHUN-000001`, bersiri setiap cawangan setiap tahun.

## Soalan terbuka (PRD s.9), masih belum dijawab client

1. Fail penuh ada IC untuk semua 115 pelajar?
2. Rekod bayaran dalam export lama: data sebenar atau ujian? (Sistem belum ada import bayaran lama.)
3. Format nombor resit `PASTIMUMIN-2027-000123` diterima?
4. Siapa tanggung caj Bayarcash? (Sistem kini caj = amaun bil, tiada caj tambahan kepada parent.)
5. Tarikh go-live.

## Kerja tinggal sebelum go-live

- [ ] Deploy ke akaun Cloudflare client dan ukur CPU log masuk (DEPLOY.md F)
- [ ] Sambung Google Drive sebenar, uji backup
- [ ] Ujian Bayarcash sandbox, kemudian production
- [ ] Ganti logo/ikon placeholder
- [ ] Import data sebenar, semak pratonton dengan client
- [ ] UAT dengan satu cawangan
- [ ] Sesi latihan admin
