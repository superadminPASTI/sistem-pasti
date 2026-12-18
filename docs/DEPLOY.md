# DEPLOY: Sistem Pengurusan PASTI

Panduan untuk memasang sistem bagi seorang client baharu. Satu client = satu repo, satu Worker, satu D1, satu folder Google Drive, satu merchant Bayarcash. Semua akaun didaftar atas nama client.

Anggaran masa: 2 hingga 3 jam (tidak termasuk menunggu kelulusan Bayarcash).

> Peraturan rahsia: secret hanya dimasukkan terus ke dashboard Cloudflare. Jangan hantar secret melalui chat, WhatsApp atau emel. Jangan simpan dalam repo.

Label menu dashboard Cloudflare dan Google kadang-kadang bertukar. Jika nama butang tidak sama, cari menu yang paling hampir maksudnya.

## Senarai semak ikut turutan

| # | Siapa | Tindakan | Seksyen |
|---|---|---|---|
| 1 | Client | Jawab soalan terbuka PRD s.9 dan sahkan perubahan skema dalam STATUS.md | - |
| 2 | Client | Sediakan emel Google, akaun GitHub, Cloudflare; mohon merchant Bayarcash | A |
| 3 | Anda | Repo GitHub private, upload kod | B |
| 4 | Anda | D1: create, jalankan schema.sql + seed.sql, letak Database ID dalam wrangler.toml | C |
| 5 | Anda | Worker: import repo, deploy, semak /api/health | D |
| 6 | Anda | Secret SETUP_TOKEN | E |
| 7 | Anda | /setup cipta SuperAdmin, padam SETUP_TOKEN | G |
| 8 | Anda | Ukur CPU log masuk; naik ke Workers Paid jika perlu | F |
| 9 | Anda + client | Google Cloud OAuth, publish app, secret, Sambung Drive, backup pertama | H |
| 10 | Anda | Tetapan: matikan bil automatik dahulu, isi maklumat pusat/bank, logo, QR | J |
| 11 | Anda | Cawangan, admin cawangan, kebenaran | J |
| 12 | Anda + client | Import pelajar, semak pratonton bersama client | J |
| 13 | Anda | Jana bil tahunan; hidupkan bil automatik / Jana Sekarang | J |
| 14 | Anda + 1 cawangan | UAT: parent cari, upload resit, admin lulus, Rekod Transaksi, resit | J |
| 15 | Anda | Bayarcash sandbox, kemudian production + ujian RM1 | I |
| 16 | Anda | Latihan admin, serah MANUAL.md, go-live | - |
| 17 | Client | Rutin mingguan/bulanan/6 bulan | K |

---

## A. Akaun yang perlu ada (atas nama client)

| Akaun | Untuk apa | Nota |
|---|---|---|
| Emel Google client (cth `pastixxx@gmail.com`) | Google Drive (gambar, bukti, backup) dan Google Cloud | Guna emel organisasi, bukan emel peribadi developer |
| GitHub | Simpan kod (repo **private**) | Boleh guna akaun developer jika client setuju, tapi lebih baik atas nama client |
| Cloudflare | Worker + D1 | Pelan percuma dahulu; lihat langkah F tentang CPU |
| Bayarcash | Bayaran online | Mohon merchant dahulu; sistem boleh live tanpa Bayarcash (upload resit sahaja) |

---

## B. GitHub: repo private

1. Log masuk GitHub, cipta repo baharu `sistem-pasti` (atau `sistem-pasti-<namaclient>`), pilih **Private**.
2. Muat naik semua fail projek ini ke repo (kecuali `.dev.vars`, `node_modules`, `.wrangler`; fail `.gitignore` sudah mengecualikannya).

## C. Cloudflare D1 (pangkalan data)

1. Log masuk dashboard Cloudflare.
2. Pergi ke **Storage & Databases > D1 SQL Database > Create**.
3. Nama: `sistem-pasti`. Lokasi: biarkan automatik (atau pilih Asia-Pacific jika ditanya). Tekan **Create**.
4. Salin **Database ID** (format `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).
5. Buka tab **Console** database itu:
   - Buka fail `db/schema.sql`, salin SEMUA isinya, tampal dalam Console, tekan **Execute**.
   - Ulang dengan `db/seed.sql`.
   - Kedua-dua fail selamat dijalankan semula jika tersilap (tiada data dipadam).
6. Dalam repo GitHub, edit `wrangler.toml`: tukar `database_id = "00000000-..."` kepada Database ID tadi. Commit. (Database ID bukan rahsia.)

## D. Cloudflare Worker (aplikasi)

1. Pergi ke **Workers & Pages > Create > Import a repository** (Workers Builds).
2. Sambungkan akaun GitHub, pilih repo private tadi.
3. Tetapan build:
   - Build command: kosongkan
   - Deploy command: `npx wrangler deploy`
4. Tekan **Deploy**. Tunggu siap. Alamat sistem: `https://sistem-pasti.<subdomain>.workers.dev`.
5. Semak: buka `https://<alamat>/api/health`, mesti keluar `{"ok":true,...}`.

Selepas ini setiap commit ke branch utama akan deploy automatik.

## E. Secrets (Settings > Variables and Secrets)

Buka Worker `sistem-pasti` > **Settings > Variables and Secrets > Add**. Pilih jenis **Secret** untuk semua di bawah.

| Nama | Nilai | Bila |
|---|---|---|
| `SETUP_TOKEN` | Rentetan rawak sekurang-kurangnya 16 aksara (cth jana dengan pengurus kata laluan) | Sekarang. **Padam** selepas langkah G |
| `GOOGLE_CLIENT_ID` | Client ID OAuth dari langkah H | Selepas H |
| `DRIVE_CLIENT_SECRET` | Client secret OAuth dari langkah H | Selepas H |
| `BAYARCASH_ENV` | `sandbox` semasa ujian, kemudian `production` | Selepas I |
| `BAYARCASH_API_TOKEN` | Personal Access Token dari portal Bayarcash | Selepas I |
| `BAYARCASH_API_SECRET_KEY` | API Secret Key dari portal Bayarcash | Selepas I |
| `BAYARCASH_PORTAL_KEY` | Portal key dari portal Bayarcash | Selepas I |

Jangan tetapkan `DRIVE_MOCK_URL`, `BAYARCASH_MOCK_URL` atau `DRIVE_REFRESH_TOKEN` di production. Itu untuk ujian tempatan sahaja.

## F. Ukur CPU PBKDF2 (wajib sekali, IPD Fasa 0.3)

Kata laluan admin di-hash dengan PBKDF2-SHA256 100,000 iterasi. Pelan percuma Workers ada had CPU 10 ms setiap permintaan. Hash ini mungkin melebihi had itu. Ini belum diukur kerana perlu deploy sebenar.

1. Selepas langkah G (SuperAdmin wujud), log masuk di `/admin` 5 kali (log keluar dan masuk semula).
2. Buka Worker > **Observability / Logs** (atau **Metrics**), lihat **CPU time** bagi permintaan `POST /api/auth/login`.
3. Keputusan:
   - Log masuk berjaya dan CPU di bawah had: rekod nilai dalam `docs/STATUS.md`, teruskan.
   - Log masuk gagal dengan ralat 1102 / "exceeded CPU": naik taraf ke **Workers Paid** (USD 5 sebulan, had CPU jauh lebih tinggi). Ini pilihan yang disyorkan. Jangan kurangkan iterasi tanpa berbincang kerana ia melemahkan perlindungan kata laluan.

## G. Cipta SuperAdmin (/setup)

1. Buka `https://<alamat>/setup`.
2. Masukkan `SETUP_TOKEN`, nama penuh, ID log masuk (cth `pengurus.pasti`), emel (pilihan) dan kata laluan (minimum 10 aksara, ada huruf dan nombor).
3. Selepas berjaya, halaman `/setup` dikunci (404) secara kekal.
4. **Padam secret `SETUP_TOKEN`** di Cloudflare.
5. Log masuk di `https://<alamat>/admin`.

## H. Google Cloud + Google Drive

Gunakan emel Google client.

1. Buka https://console.cloud.google.com, cipta projek baharu (cth `Sistem PASTI`).
2. **APIs & Services > Library**: cari **Google Drive API**, tekan **Enable**.
3. **APIs & Services > OAuth consent screen** (atau **Google Auth Platform > Branding/Audience**):
   - User type: **External**.
   - App name: `Sistem PASTI`, emel sokongan: emel client.
   - Scopes: tambah `.../auth/drive.file` (hanya fail yang dicipta oleh sistem; sistem tidak boleh baca fail lain dalam Drive).
   - Publishing status: tekan **Publish app** supaya status **In production**. Jika kekal "Testing", sambungan Drive tamat selepas 7 hari.
4. **APIs & Services > Credentials > Create credentials > OAuth client ID**:
   - Application type: **Web application**.
   - Authorized redirect URIs: `https://<alamat>/api/drive/callback` (tepat, tanpa `/` di hujung).
   - Simpan **Client ID** dan **Client secret**.
5. Masukkan `GOOGLE_CLIENT_ID` dan `DRIVE_CLIENT_SECRET` sebagai secret Cloudflare (langkah E).
6. Dalam sistem: log masuk SuperAdmin > **Tetapan > Sambung Google Drive**. Log masuk dengan emel Google client, benarkan akses. Google mungkin papar amaran "app not verified" kerana app belum disemak Google: tekan **Advanced > Go to Sistem PASTI**. Ini dijangka bagi app kecil yang hanya digunakan oleh pemiliknya.
7. Tekan **Uji sambungan**, mesti keluar "Drive OK". Folder `Sistem PASTI` (Gambar, Bukti, Aset, Backup) dicipta dalam Drive client.
8. Tekan **Backup ke Drive sekarang** sekali untuk pastikan backup berfungsi.

## I. Bayarcash

1. Mohon akaun merchant Bayarcash atas nama client. Sementara menunggu, sistem tetap boleh live dengan Upload Resit.
2. Dapatkan dari portal Bayarcash (sandbox dahulu): Personal Access Token, API Secret Key, Portal Key.
3. Masukkan secret (langkah E) dengan `BAYARCASH_ENV=sandbox`.
4. URL callback dan return dihantar oleh sistem dalam setiap transaksi:
   - Callback: `https://<alamat>/api/gateway/callback`
   - Return: `https://<alamat>/api/gateway/return`
   Jika portal Bayarcash minta URL ini didaftarkan pada portal, masukkan nilai yang sama.
5. Uji di sandbox: parent > pilih bil > Bayar Online > bayar dengan bank ujian. Semak status jadi "Diluluskan" dan resit keluar. Semak juga **Log Bayarcash** di menu admin.
6. Bila merchant production lulus: tukar tiga secret kepada nilai production dan `BAYARCASH_ENV=production`. Buat satu transaksi sebenar RM1 untuk pengesahan.

## J. Tetapan awal dalam sistem (SuperAdmin)

1. **Tetapan > Bil automatik**: tekan **Matikan bil automatik** sebelum import, supaya tiada bil dijana atas data yang belum disemak.
2. **Tetapan**: nama sistem, nama pusat, alamat (dicetak pada resit), maklumat bank, emel/telefon hubungan, templat WhatsApp. Muat naik **logo** dan **kod QR DuitNow**.
3. **Cawangan**: tambah setiap PASTI, dengan **kod resit** (cth `PASTIMUMIN`) dan yuran bulanan/tahunan lalai. Kod resit tidak boleh ditukar selepas resit pertama.
4. **Admin & Kebenaran**: cipta admin cawangan. Kata laluan sementara dipaparkan sekali; serahkan secara peribadi. Semak 13 toggle kebenaran.
5. **Import Pelajar**: muat naik Excel penuh. Semak pratonton (IC kosong, IC pendua, cawangan tidak wujud), kemudian simpan.
6. **Bil & Yuran**: jana bil tahunan untuk sesi semasa. Kemudian **Tetapan > Bil automatik > Hidupkan** dan tekan **Jana Sekarang** untuk bil bulan semasa.
7. Buat satu ujian penuh dengan seorang parent sebenar: cari, upload resit, admin luluskan (dari Bayaran atau **Rekod Transaksi > Tukar status**), parent nampak resit.

## K. Selepas go-live

| Bila | Tindakan |
|---|---|
| Setiap minggu | Dashboard: tiada amaran Drive/backup |
| Setiap bulan | Tetapan > **Muat turun ke komputer** (salinan backup luar Drive) |
| Setiap 6 bulan | Uji restore (langkah L) dengan backup terkini; semak Google Cloud app masih "In production" |
| Akhir tahun | Import Pelajar > **Naik sesi**; jana bil tahunan sesi baharu |
| Jika staf berhenti | Nyahaktif akaun admin serta-merta |

## L. Restore dari backup

Backup ialah fail JSON dalam Drive folder `Sistem PASTI/Backup` (setiap Ahad) atau yang dimuat turun.

1. Pada komputer dengan Node.js 22+: `node tools/restore.mjs backup_YYYY-MM-DD.json > restore.sql`
2. Cloudflare: cipta D1 baharu (cth `sistem-pasti-restore`), jalankan `db/schema.sql`, kemudian `restore.sql` (fail besar: guna `npx wrangler d1 execute sistem-pasti-restore --remote --file restore.sql`).
3. Semak data dalam Console. Tukar `database_id` dalam `wrangler.toml` ke database baharu dan deploy.
4. Selepas restore: **Tetapan > Sambung Google Drive** semula (token Drive tidak disimpan dalam backup atas sebab keselamatan).

## M. Ujian tempatan (developer)

```bash
npm install
```

```bash
npm test
```

`npm test` mencipta D1 tempatan kosong, menjalankan mock Google dan mock Bayarcash, 99 ujian API, ujian restore dan ujian UI Playwright (jika dipasang). Fail `.dev.vars` mengandungi nilai ujian sahaja.

## N. Terlupa ID atau kata laluan

- **Admin cawangan terlupa kata laluan**: SuperAdmin tetapkan semula di **Admin & Kebenaran** (kata laluan sementara dipaparkan sekali).
- **SuperAdmin terlupa**: tiada reset melalui emel (sengaja, supaya tiada laluan serangan). Pulihkan melalui D1 Console:
  1. Lupa ID? Jalankan `SELECT login_id, email, nama, role FROM users;`
  2. Pada komputer dengan Node.js 22+: `node tools/reset-superadmin.mjs` (taip kata laluan baharu apabila diminta). Ia mencetak SQL yang mengandungi hash sahaja, bukan kata laluan.
  3. Tampal SQL itu ke D1 Console dan Execute. Sesi lama dipadam dan sekatan log masuk dibersihkan.
  4. Log masuk dengan kata laluan baharu, dan tukar ia di Akaun Saya.
- Hanya orang yang ada akses akaun Cloudflare client boleh buat ini. Sebab itu akaun Cloudflare client mesti dilindungi (2FA, emel pemulihan yang betul).
