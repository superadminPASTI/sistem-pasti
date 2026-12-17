# AFD: Sistem Pengurusan PASTI

## 1. Overview
Admin log masuk di `/admin`. Parent terus di halaman utama tanpa akaun.

## 2. Senarai Skrin
| ID | Skrin | Role | Feature | Jadual BSD |
|----|-------|------|---------|------------|
| S-01 | Log masuk | R-01, R-02 | F-01 | users |
| S-02 | Dashboard | R-01, R-02 | F-14 | charges, payments |
| S-03 | Senarai pelajar | R-01, R-02 | F-04, F-21 | students |
| S-04 | Profil pelajar | R-01, R-02 | F-04, F-13 | students, charges |
| S-05 | Import | R-01, R-02 | F-05 | students, import_batches |
| S-06 | Guru | R-01, R-02 | F-06 | teachers |
| S-07 | Bil & yuran lain | R-01, R-02 | F-07, F-08 | charges |
| S-08 | Sahkan bayaran | R-01, R-02 | F-11, F-12 | payments, files |
| S-09 | Matrix bayaran | R-01, R-02 | F-14 | charges |
| S-10 | Laporan | R-01, R-02 | F-15 | semua berkaitan |
| S-11 | Admin & kebenaran | R-01 | F-02 | users, permissions |
| S-12 | Cawangan | R-01 | F-03 | branches |
| S-13 | Tetapan | R-01 | F-16 | settings |
| S-14 | Audit log | R-01 | F-17 | audit_log |
| S-15 | Setup | R-01 | F-20 | users, settings |
| S-16 | Carian parent | R-03 | F-09, F-19 | students |
| S-17 | Yuran anak | R-03 | F-09 | charges, payments |
| S-18 | Bayar | R-03 | F-11, F-12 | payments, settings |
| S-19 | Status bayaran | R-03 | F-12 | payments |
| S-20 | Resit | R-01, R-02, R-03 | F-13 | receipts |
| S-21 | Kemaskini maklumat | R-03 | F-10 | students |
| S-22 | Privasi & terma | semua | F-18 | settings |
| S-23 | Rekod transaksi | R-01, R-02 | F-22, F-13 | payments, receipts |

## 3. Key User Journeys
**Parent bayar (R-03)**
1. S-16: masukkan IC anak atau telefon, terima notis privasi.
2. S-17: pilih anak (jika lebih seorang), lihat tunggakan, tandakan bil.
3. S-18: pilih **Bayar Online** atau **Upload Resit** (papar bank dan QR).
4. Online: ke Bayarcash, kembali ke S-19, resit tersedia bila disahkan. Upload: status "Menunggu pengesahan".

**Admin sahkan (R-02)**
1. S-08: buka bukti, Lulus atau Tolak (sebab wajib).
2. Lulus: baki dikemaskini dan resit dicipta dalam satu transaksi. Admin boleh hantar pautan WhatsApp kepada parent.

**Mula sesi baharu (R-01)**
1. S-12/S-13: semak yuran. 2. S-05: import atau naik sesi pelajar. 3. S-07: jana yuran tahunan. Bil bulanan jalan sendiri.

**Client baharu**
1. S-15: masukkan SETUP_TOKEN, cipta SuperAdmin. 2. S-13: nama, logo, bank, sambung Drive. 3. S-12, kemudian S-05.

## 4. App Flow Diagram
```mermaid
flowchart TD
  A[S-16 Carian] -->|jumpa| B[S-17 Yuran]
  A -->|tiada| A
  B --> C[S-18 Bayar]
  C -->|online| D[S-19 Status] --> R[S-20 Resit]
  C -->|upload| Q[S-08 Admin sahkan]
  Q -->|lulus| R
  Q -->|tolak| B
  B --> E[S-21 Kemaskini]
  L[S-01 Login] --> M[S-02 Dashboard]
  M --> S[S-03 hingga S-10]
  M -->|SuperAdmin| T[S-11 hingga S-14]
```

## 5. Navigasi
Telefon: menu drawer (hamburger) yang sama dengan sidebar desktop, supaya tiada menu tertinggal. Menu Bayaran termasuk Rekod Transaksi (S-23).
Admin: Dashboard, Pelajar, Guru, Bil, Bayaran, Matrix, Laporan. SuperAdmin tambah: Cawangan, Admin, Tetapan, Log. Menu yang dimatikan kebenaran disorok dan disekat di server.

## 6. Keadaan Khas
Setiap senarai ada empty state dengan butang tindakan, loading, dan mesej ralat dengan "Cuba semula". Jadual jadi kad di telefon. Matrix skrol dalam bekas sendiri. Sesi tamat kembali ke S-01 atau S-16.

## 7. Notifikasi & Automasi
Cron harian jam 01:17 (waktu Malaysia): jana bil bulan semasa jika belum ada, buang sesi lama, semak bayaran online tergantung. Peringatan WhatsApp dihantar manual melalui wa.me.
