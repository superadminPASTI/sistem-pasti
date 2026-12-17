# BSD: Sistem Pengurusan PASTI

## 1. Overview
Cloudflare D1. Wang disimpan dalam **sen** (INTEGER). Masa disimpan UTC ISO, dipapar DD/MM/YYYY waktu Malaysia.

## 2. Data Model
```mermaid
erDiagram
  branches ||--o{ students : ada
  branches ||--o{ teachers : ada
  branches ||--o{ users : urus
  students }o--o{ guardians : student_guardians
  students ||--o{ charges : dibil
  payments ||--o{ payment_items : pecahan
  charges ||--o{ payment_items : dibayar
  payments ||--o| receipts : resit
```

## 3. Jadual
Semua ada `id` dan `created_at`.

| Jadual (Feature) | Medan utama | Peraturan |
|------------------|-------------|-----------|
| branches (F-03) | nama, kod_resit, yuran_bulanan_sen, yuran_tahunan_sen, aktif | nama dan kod_resit unik |
| users (F-01, F-02) | login_id, nama, role (superadmin/admin), branch_id, password_hash, password_salt, aktif, must_change_password | login_id unik |
| permissions (F-02) | tindakan, admin_dibenarkan | default ikut 13 toggle sedia ada |
| sessions | token_hash, jenis (admin/parent), user_id, student_ids, expires_at | hash sahaja disimpan |
| login_attempts | kunci, bil, mula, disekat_hingga | untuk login dan carian parent |
| students (F-04, F-05) | branch_id, nama, ic_no, jantina, sesi, umur, kelas, teacher_id, alamat, yuran_bulanan_sen, yuran_tahunan_sen, gambar_file_id, status | ic_no unik, 12 digit; status aktif/berhenti |
| guardians (F-09, F-10) | nama, telefon | telefon dinormalkan, unik |
| student_guardians | student_id, guardian_id | maksimum 3 waris setiap pelajar |
| teachers (F-06) | branch_id, nama, telefon, kelas, aktif | |
| charges (F-07, F-08) | student_id, branch_id, jenis (bulanan/tahunan/lain), sesi, bulan, tajuk, jumlah_sen, status (aktif/dibatalkan) | unik (student_id, jenis, sesi, bulan, tajuk); bulan 0 untuk tahunan dan lain |
| payments (F-11, F-12) | rujukan, kaedah (manual/bayarcash), status (Menunggu Bayaran/Menunggu Kelulusan/Diluluskan/Ditolak/Gagal/Dibatalkan), jumlah_sen, bukti_file_id, sebab_tolak, disemak_oleh, disemak_pada | rujukan unik |
| payment_items | payment_id, charge_id, jumlah_sen | |
| receipts (F-13) | no_resit, payment_id, snapshot_json, tarikh | no_resit dan payment_id unik |
| counters | nama, tahun, nilai | nombor siri atomik |
| gateway_events (F-12) | order_no, payload_json, status_sahih, diproses_pada | order_no unik (idempotent) |
| files | drive_file_id, jenis, kaitan_id, mime, saiz | |
| settings (F-16, F-18) | kunci, nilai | nama_sistem, nama_pusat, singkatan, footer, label_tahunan, bank_nama, bank_akaun, bank_pemegang, qr_file_id, logo_file_id, warna_utama, auto_bil_aktif |
| consents (F-18) | guardian_id atau student_id, versi_notis, masa | |
| import_batches (F-05) | nama_fail, bil_berjaya, bil_ralat, ralat_json, user_id | |
| audit_log (F-17) | user_id, tindakan, entiti, entiti_id, ringkasan, ip | tiada edit atau padam dari UI |

**Baki** = `charges.jumlah_sen` tolak jumlah `payment_items` yang bayarannya **Diluluskan**. Baki tidak disimpan. Bayaran manual tidak boleh melebihi baki.

**Resit** simpan snapshot (nama, alamat, umur, cawangan, pecahan) supaya resit lama tak berubah bila data pelajar diedit. PDF dijana di browser daripada snapshot. F-14, F-15, F-21 dan F-22 hanya membaca jadual di atas; F-19 dan F-20 tiada jadual khas.

## 4. Access Control
| Data | R-01 | R-02 | R-03 |
|------|------|------|------|
| branches, permissions, settings | CRUD | baca yang perlu | baca tetapan awam sahaja |
| users | CRUD | tukar kata laluan sendiri | - |
| students, guardians | CRUD | CRUD cawangan sendiri | anak sendiri; ubah telefon, alamat, gambar |
| teachers | CRUD | CRUD cawangan sendiri | - |
| charges | CRUD | cawangan sendiri | baca anak sendiri |
| payments, receipts | semua | cawangan sendiri | cipta dan baca anak sendiri |
| files | semua | cawangan sendiri | anak sendiri |
| audit_log | baca | - | - |

Semua semakan dibuat dalam Worker. `branch_id` dan senarai anak diambil dari sesi, tidak dari request.

## 5. Storan Fail
Folder Drive client: `Gambar`, `Bukti`, `Aset`, `_arkib`. Nama fail guna ID rawak. Tidak dikongsi "anyone with link".

## 6. Setup
Tiada Apps Script. Turutan sekali sahaja: jalankan `db/schema.sql` dan `db/seed.sql` (selamat diulang), kemudian buka `/setup`. Seed: permissions, settings lalai, label "Yuran Tahunan". Bank dan QR dibiarkan kosong supaya client baharu wajib isi sendiri.

## 7. Migrasi
Sumber: export xlsx, dimuat naik di S-05.
| Lajur lama | Medan baharu |
|------------|--------------|
| Nama, IC, Jantina | nama, ic_no, jantina |
| Tahun | sesi |
| Kelas | umur (andaian, PRD 8.4) |
| Cawangan | branch_id |
| Nama Waris, No Tel Waris | guardians (JSON 2 nombor dipecahkan) |
| Alamat | alamat |
| Yuran Pendaftaran / Bulanan | yuran_tahunan_sen / yuran_bulanan_sen |
| Gambar Pelajar | muat naik semula (3 rekod) |

Salinan yang dikongsi tiada IC (sengaja dibuang; import guna fail penuh). Keadaan lain:  telefon 28/115, 3 nombor dikongsi adik-beradik. Import benarkan IC kosong dengan amaran "parent hanya boleh cari guna telefon".

**Tidak dimigrate:** PasswordHash, Salt (admin set kata laluan baharu), Sessions, LoginLog, rekod ujian.

## 8. Backup & Retention
Export D1 mingguan ke folder Drive client secara automatik (diwajibkan oleh TRD ketahanan 3 tahun; cara dibuktikan di Fasa 0). Rekod kewangan 7 tahun (perlu disahkan).
