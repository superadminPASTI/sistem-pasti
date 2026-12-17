# TRD: Sistem Pengurusan PASTI

## 1. Overview
PWA vanilla JS dihidang oleh satu Cloudflare Worker yang juga jadi API. Data dalam D1, fail dalam Google Drive client melalui Drive API, bayaran online melalui Bayarcash v3. Tiada Apps Script dan tiada Google Sheets. Asas code: repo `demojaim` (F-01, F-11, F-12, F-13, F-15, F-17, F-19).

## 2. Technical Goals
Telefon dahulu; sehingga kira-kira 500 pelajar setiap deployment; sasaran hosting RM0 pada pelan percuma (perlu disahkan); tiada build step.

### Ketahanan 3 tahun (2027-2029)
- Kapasiti: 115 pelajar x 13 bil x 3 tahun = kira-kira 4,500 bil. Had D1 percuma 500 MB setiap database, 5 juta baris dibaca dan 100,000 ditulis sehari (disemak 16/12/2026).
- Tiada framework atau CDN; versi library dikunci dan dihost sendiri.
- Google OAuth mesti "In production"; cron harian gunakan token supaya tidak luput kerana tidak aktif. Dashboard beri amaran jika Drive terputus.
- D1 percuma hanya boleh pulihkan 7 hari ke belakang, jadi export mingguan ke Drive wajib.
- Semakan setiap 6 bulan: API Bayarcash, had Cloudflare, ujian restore, storan Drive.
- Akaun guna emel rasmi PASTI (bukan emel peribadi staf), 2FA aktif, sekurang-kurangnya 2 orang simpan akses.

## 3. Technology Stack
| Layer | Teknologi | Sebab |
|-------|-----------|-------|
| Frontend | HTML/CSS/JS ES modules, PWA | Sama dengan demojaim, ganti Tailwind CDN dan Babel dalam browser yang berat |
| Backend | Cloudflare Worker | Semua semakan akses di server |
| Database | Cloudflare D1 (SQLite) | SQL, unique constraint elak bil berganda |
| Auth | Sesi dalam D1, cookie HttpOnly, PBKDF2 | Sudah siap dalam demojaim |
| Fail | Google Drive API, scope `drive.file` | Akaun client, fail kekal private |
| Payment | Bayarcash v3 | Permintaan client |
| PDF/Excel | jsPDF, SheetJS (dihost sendiri) | Tiada CDN |
| Cron | Workers Cron Trigger | Bil automatik |

## 4. Seni Bina
```mermaid
flowchart LR
  P[Parent / Admin PWA] -->|HTTPS| W[Worker: static + /api]
  W --> D[(D1)]
  W --> G[(Google Drive client)]
  W <--> B[Bayarcash]
```
Satu client = satu repo deploy, satu Worker, satu D1, satu folder Drive, satu merchant Bayarcash. Tiada nilai client dalam code; semua dalam jadual `settings` atau Worker secrets.

## 5. Authentication & Authorization
- **Admin:** ID atau emel + kata laluan (PBKDF2, salt per pengguna). Cookie `HttpOnly; Secure; SameSite=Strict`. TTL SuperAdmin 4 jam, admin 12 jam. Setiap request semak role, `aktif` dan cawangan.
- **Parent:** IC anak atau telefon waris (kekal macam sedia ada). Carian berjaya keluarkan sesi parent 30 minit yang terikat kepada senarai anak itu sahaja. Semua endpoint bayaran, resit dan kemaskini guna sesi ini, bukan IC yang dihantar browser.
- Reset kata laluan admin dibuat oleh SuperAdmin.

## 6. Keselamatan
**Risiko login parent yang diterima:** IC dan telefon bukan rahsia. Kawalan:
- Had 10 carian / 10 minit setiap IP, dan had berasingan setiap nilai carian; mesej "tiada rekod" yang sama.
- Alamat, telefon dan IC dipaparkan bertopeng.
- Tukar telefon perlu taip IC anak sekali lagi; setiap kemaskini parent direkod dalam audit log.

Lain-lain: SQL prepared statement sahaja; output guna `textContent`; CSP ketat; semak magic bytes fail (JPG/PNG/PDF, imej 300 KB selepas mampat, PDF 2 MB); fail Drive tidak dikongsi, hanya dihidang melalui Worker selepas semakan akses; export Excel neutralkan formula; callback Bayarcash disahkan checksum **dan** disemak semula dengan API.

**PDPA:** data kanak-kanak (nama, IC, gambar, alamat). Baca: SuperAdmin, admin cawangan berkenaan, waris. PASTI ialah pengawal data; AnnurPro pemproses. Tempoh simpanan dan kewajipan DPO perlu disahkan.

## 7. Had & Kuota Platform
Perlu disahkan di Fasa 0: had CPU Workers percuma (PBKDF2 100,000 iterasi mungkin melebihi; jika ya, pilih Workers Paid dan jangan lemahkan hash tanpa keputusan bertulis), had baca/tulis D1, had saluran dan caj Bayarcash.

## 8. Integrasi
Bayarcash (guna `src/lib/bayarcash.js` demojaim; belum diuji dengan sandbox sebenar), Google Drive, pautan wa.me.

## 9. Deployment & Environment
Repo template **private** `sistem-pasti`. Akaun atas nama client: Cloudflare, GitHub, Google, Bayarcash. Mula dengan `*.workers.dev`. Secrets: `SETUP_TOKEN`, `GOOGLE_CLIENT_ID`, `DRIVE_CLIENT_SECRET`, `BAYARCASH_API_TOKEN`, `BAYARCASH_API_SECRET_KEY`, `BAYARCASH_PORTAL_KEY`, `BAYARCASH_ENV`.

## 10. Andaian & Soalan Terbuka
Lihat PRD seksyen 8 dan 9.
