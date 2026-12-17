# PRD: Sistem Pengurusan PASTI (template)
Tarikh: 16/12/2026 | Versi: 1.0 | Pemilik produk: AnnurPro Solutions | Client pertama: PASTI Lembah Pantai

## 1. Overview
Web app (PWA) untuk urus pelajar, guru, yuran, bayaran dan resit PASTI yang ada beberapa cawangan. Dibina sebagai template: setiap client dapat deployment sendiri, database sendiri, dan semua akaun atas nama client. Menggantikan reka bentuk Apps Script + Google Sheets yang belum pernah dipakai.

## 2. Masalah Semasa
- Sistem sedia ada belum dipakai; data dan sesi log masuk disimpan dalam Google Sheets.
- Bil, baki dan matrix tidak ambil kira tahun, jadi 2027 akan bercampur dengan 2026.
- Portal parent dedahkan terlalu banyak maklumat dan fail boleh dibuka sesiapa yang ada link.
- Bayaran hanya melalui upload resit.
- Export semasa: 115 pelajar, 3 cawangan (PASTI MU'MIN, PASTI AL FATH, PASTI AL FURQAN), 1 SuperAdmin dan 3 admin, 0 guru. Lajur IC sengaja dibuang daripada salinan yang dikongsi; fail penuh digunakan masa import.

## 3. Product Goal
1. Semua 115 pelajar masuk melalui satu import dengan laporan ralat.
2. Parent semak yuran dan bayar dari telefon dalam kurang 3 minit.
3. Bil bulanan dijana sendiri dan betul mengikut tahun.
4. Pasang untuk client baharu tanpa ubah code.
5. Bertahan sekurang-kurangnya 3 tahun (sesi 2027 hingga 2029).

## 4. Pengguna & Role
| ID | Role | Siapa | Buat apa |
|----|------|-------|----------|
| R-01 | SuperAdmin | Pengurus PASTI | Semua cawangan, admin, tetapan |
| R-02 | Admin cawangan | Guru besar / kerani | Pelajar, guru, bil, sahkan bayaran untuk cawangan sendiri |
| R-03 | Parent | Waris (tiada akaun) | Semak yuran, bayar, muat turun resit, kemaskini maklumat |

## 5. Features
| ID | Feature | Penerangan | Role | Keutamaan |
|----|---------|------------|------|-----------|
| F-01 | Log masuk admin | ID atau emel + kata laluan, tukar kata laluan, sesi tamat | R-01, R-02 | Wajib |
| F-02 | Urus admin & kebenaran | Tambah, nyahaktif, reset; toggle kebenaran admin | R-01 | Wajib |
| F-03 | Cawangan | Nama, kod resit, yuran lalai | R-01 | Wajib |
| F-04 | Pelajar | Daftar, edit, gambar, status aktif/berhenti (tidak dipadam) | R-01, R-02 | Wajib |
| F-05 | Import pukal | xlsx/CSV dengan pratonton dan ralat per baris | R-01, R-02 | Wajib |
| F-06 | Guru | Senarai guru ikut cawangan dan kelas | R-01, R-02 | Wajib |
| F-07 | Bil automatik | Yuran bulanan dan tahunan mengikut sesi (tahun); SuperAdmin boleh hidup/matikan dan "Jana Sekarang" | R-01, R-02 | Wajib |
| F-08 | Yuran lain-lain | Baju, aktiviti dll, untuk seorang, kelas atau cawangan | R-01, R-02 | Wajib |
| F-09 | Semakan yuran parent | Cari guna IC anak ATAU no telefon waris; semua anak dipaparkan | R-03 | Wajib |
| F-10 | Kemaskini oleh parent | Telefon, alamat, gambar | R-03 | Penting |
| F-11 | Bayaran upload resit | Upload bukti, admin lulus atau tolak dengan sebab; butang salin no akaun; mesej "belum disediakan" jika bank kosong | R-03, R-01, R-02 | Wajib |
| F-12 | Bayarcash | FPX dll, status dikemaskini automatik, akaun merchant client | R-03 | Wajib |
| F-13 | Resit rasmi | Format sama macam resit sedia ada, nombor unik; resit dan bukti dibuka dalam app (modal) | R-01, R-02, R-03 | Wajib |
| F-14 | Dashboard & matrix | Kutipan, tunggakan, status 12 bulan mengikut tahun; graf trend bulanan, pautan pantas, tapis tahun/cawangan/nama | R-01, R-02 | Wajib |
| F-15 | Laporan & export | Excel dan PDF; pilih lajur dan pratonton sebelum export | R-01, R-02 | Penting |
| F-16 | Tetapan template | Nama, logo, warna, footer, label yuran, bank, QR; muat naik, pratonton dan buang logo/QR | R-01 | Wajib |
| F-17 | Audit log | Log masuk dan tindakan penting; log masuk: berjaya, gagal, disekat | R-01 | Penting |
| F-18 | Notis privasi | /privasi dan /terma, persetujuan parent | R-03 | Wajib |
| F-19 | PWA | Boleh dipasang di telefon | semua | Wajib |
| F-20 | Setup client baharu | /setup sekali guna untuk cipta SuperAdmin pertama | R-01 | Wajib |
| F-21 | Peringatan WhatsApp | Butang wa.me dengan mesej tunggakan; pilih bulan dan yuran tahunan yang mahu dimasukkan | R-01, R-02 | Penting |
| F-22 | Rekod transaksi | Semua bayaran dalam satu jadual, tapis tarikh, nama, jenis, keterangan, jumlah, status; tukar status dan buka resit | R-01, R-02 | Wajib |

## 6. Di Luar Skop
Multi-tenant (satu sistem untuk ramai client), sistem lesen/langganan, perakaunan penuh, kehadiran, markah, WhatsApp automatik, app Play Store.

## 7. Kriteria Penerimaan
- F-01/F-02: admin cawangan A tidak boleh baca data cawangan B walaupun panggil API terus; admin dinyahaktif hilang akses serta-merta.
- F-05: 115 baris diimport; IC pendua atau kosong dilaporkan.
- F-07: jana dua kali tidak gandakan bil; Januari 2027 berasingan daripada Januari 2026.
- F-09: parent dengan 2 anak nampak kedua-duanya; percubaan carian berulang disekat.
- F-11: bayaran PENDING atau DITOLAK tidak kurangkan baki.
- F-12: callback palsu atau berulang tidak ubah atau gandakan bayaran.
- F-13: nombor resit tidak berulang; hanya wujud selepas bayaran disahkan.
- F-16/F-20: deployment kosong boleh dijadikan PASTI lain tanpa edit code.

## 8. Andaian
1. Yuran disimpan per pelajar (kini RM230, RM430, RM450 sebulan); cawangan boleh set nilai lalai.
2. "Yuran Pendaftaran" dipaparkan sebagai "Yuran Tahunan" dan dibilkan sekali setiap sesi. Nilai semasa RM0.
3. Bayaran separa dibenarkan (sistem sedia ada pun benarkan).
4. Lajur `Kelas` (4, 5, 6) ialah umur; `Tahun` (2027) ialah sesi.
5. Rekod bayaran dalam export ialah data ujian dan tidak dimigrate.
6. Caj Bayarcash ditanggung PASTI (parent bayar jumlah yuran sahaja).

## 9. Soalan Terbuka
1. Sahkan fail penuh ada IC untuk semua 115 pelajar. Telefon waris hanya 28, jadi carian parent banyak bergantung pada IC.
2. Rekod bayaran dalam export: data sebenar atau ujian?
3. Format nombor resit baharu `PASTIMUMIN-2027-000123` diterima?
4. Siapa tanggung caj Bayarcash?
5. Tarikh go-live.

## 10. Changelog
| Tarikh | Perubahan |
|--------|-----------|
| 17/12/2026 | Selaraskan dengan repo pastilembahpantaibaru (F-22, S-23 dan butiran UI) |
| 16/12/2026 | Versi 1.0 |
| 16/12/2026 | Tambah keperluan 3 tahun; sistem lama tidak dipakai, patch digugurkan |
| 16/12/2026 | IC sengaja dibuang daripada salinan kongsi; Bayarcash sedang dimohon |
