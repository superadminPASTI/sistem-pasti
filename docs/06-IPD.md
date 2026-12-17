# IPD: Sistem Pengurusan PASTI

## 1. Overview
Fork demojaim ke repo private `sistem-pasti`, buang modul persatuan (tuntutan, aduan, aktivasi guru), tambah modul PASTI. Sistem lama belum pernah dipakai, jadi tiada patch atau jalan serentak.

## 2. Goals
Semua kriteria PRD seksyen 7 lulus, di-deploy atas akaun client, data diimport.

## 3. Prasyarat
| Perkara | Siapa |
|---------|-------|
| Akaun Cloudflare, GitHub, Google atas nama client | Client dengan bantuan Dr |
| Mohon merchant Bayarcash (mula awal, ada KYC) | Client |
| Data pelajar lengkap dengan IC, bank, QR, logo | Client |

## 4. Fasa Pelaksanaan
| Fasa | Kerja | Feature | Boleh diuji | Sasaran siap |
|------|-------|---------|-------------|--------------|
| 0 | Fork, schema, deploy kosong, /setup, ukur CPU login | F-20 | SuperAdmin wujud | 23/12/2026 |
| 1 | Auth, kebenaran, cawangan, tetapan, audit | F-01, F-02, F-03, F-16, F-17 | Isolasi cawangan | 30/12/2026 |
| 2 | Pelajar, guru, import, Drive | F-04, F-05, F-06 | 115 rekod masuk | 05/01/2027 |
| 3 | Bil, yuran lain, matrix, dashboard | F-07, F-08, F-14 | Bil betul ikut tahun | 10/01/2027 |
| 4 | Portal parent, upload, kelulusan, resit | F-09, F-10, F-11, F-13, F-18, F-22 | Aliran penuh manual | 17/01/2027 |
| 5 | Bayarcash sandbox | F-12 | Bayaran ujian lulus | 21/01/2027 |
| 6 | Laporan, WhatsApp, PWA | F-15, F-19, F-21 | Export betul | 24/01/2027 |
| 7 | Pentest, UAT, import sebenar, go-live | semua | Live | 31/01/2027 |

Tarikh ialah cadangan termasuk masa test dan menunggu client. Fasa 5 bergantung pada kelulusan Bayarcash; jika lambat, go-live dengan upload resit dahulu.

## 5. Task
**Fasa 0**
- [ ] 0.1 Fork demojaim, buang modul tak berkaitan, pastikan ujian asas lulus (F-20)
- [ ] 0.2 Tulis schema.sql dan seed.sql ikut BSD 3 dan 6 (F-20)
- [ ] 0.4 Buktikan export automatik D1 ke Drive dan cara restore (F-17)
- [ ] 0.3 Deploy, ukur CPU PBKDF2, rekod keputusan (F-01)

**Fasa 1**
- [ ] 1.1 S-01 dan sesi (F-01) · 1.2 S-11 (F-02) · 1.3 S-12 (F-03) · 1.4 S-13 (F-16) · 1.5 S-14 (F-17)

**Fasa 2**
- [ ] 2.1 S-03, S-04 (F-04) · 2.2 S-05 (F-05) · 2.3 S-06 (F-06) · 2.4 Sambung Drive dan upload gambar (F-04)

**Fasa 3**
- [ ] 3.1 Penjana bil idempotent + cron (F-07) · 3.2 S-07 (F-08) · 3.3 S-09, S-02 (F-14)

**Fasa 4**
- [ ] 4.1 S-16, S-17 dan sesi parent + rate limit (F-09) · 4.2 S-21 (F-10) · 4.3 S-18, S-08 (F-11) · 4.4 S-20 ikut DBD 6 (F-13) · 4.5 S-22 (F-18) · 4.6 S-23 (F-22)

**Fasa 5**
- [ ] 5.1 Payment intent, callback, semak status, S-19 (F-12)

**Fasa 6**
- [ ] 6.1 S-10 (F-15) · 6.2 manifest, service worker (F-19) · 6.3 butang wa.me (F-21)

**Fasa 7**
- [ ] 7.1 Pentest · 7.2 UAT dengan 1 cawangan · 7.3 Import dan go-live · 7.4 Manual dan DEPLOY.md untuk client baharu

## 6. Pelan Testing
| Ujian | Lulus bila |
|-------|-----------|
| Admin cawangan A minta data cawangan B melalui API | 403 |
| Jana bil dua kali; jana Januari 2027 selepas 2026 | Tiada pendua; bil baharu wujud |
| Bayaran ditolak | Baki tak berubah |
| Parent ubah ID dalam request ke anak orang lain | Ditolak |
| 30 carian berturut-turut | Disekat |
| Callback checksum salah / dihantar dua kali | Tiada perubahan berganda |
| Telefon 360px | Tiada skrol mendatar |

## 7. Deployment (ringkas; langkah penuh dalam DEPLOY.md Fasa 7)
1. Cloudflare: D1 > Create database, tab Console, tampal `schema.sql` kemudian `seed.sql`.
2. Workers & Pages > Create > Import repository.
3. Settings > Variables and Secrets: masukkan secrets (TRD 9). Jangan hantar secret melalui chat atau WhatsApp.
4. Google Cloud Console: enable Drive API, cipta OAuth client, publish app.
5. Buka `/setup`, kemudian Tetapan > Sambung Google Drive.

## 8. Milestone
| Milestone | Tarikh | Pemilik | Status |
|-----------|--------|---------|--------|
| Demo kepada client (Fasa 4) | 17/01/2027 | AnnurPro | Belum |
| Go-live | 31/01/2027 | AnnurPro + client | Belum |

## 9. Serahan & Revisi
Sistem live, akaun atas nama client, manual, satu sesi training, 2 pusingan revisi (cadangan). Di luar PRD seksyen 6 dikira add-on.

## 10. Risiko
| Risiko | Kurangkan |
|--------|-----------|
| IC tak lengkap dalam fail penuh | Semak dalam pratonton import (S-05) |
| Merchant Bayarcash lambat | Go-live manual dulu |
| Had CPU pelan percuma | Ukur di Fasa 0 |
| Login parent lemah | Kawalan TRD 6; boleh tambah PIN kemudian |

## Arahan untuk AI coding tool
> Baca 01-PRD.md hingga 06-IPD.md. Bina ikut IPD mulai Fasa 0. Selepas setiap fasa, ringkaskan apa yang siap dan cara test, tunggu saya sahkan sebelum sambung. Jangan ubah skop atau schema tanpa tanya.
