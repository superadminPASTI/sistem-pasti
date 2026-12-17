# DBD: Sistem Pengurusan PASTI

## 1. Overview
Bersih, mesra telefon, rasa rasmi tapi tak kaku. Ramai parent guna telefon, jadi tulisan dan butang besar.

## 2. Brand Identity
Logo: `LOGO PASTI.png` dari folder Drive client (versi web sedia ada dalam repo `pastilembah/icons`). Nama, logo dan warna utama boleh ditukar di S-13.

## 3. Color Palette (cadangan, ikut hijau resit sedia ada)
| Peranan | Hex | Guna |
|---------|-----|------|
| Primary | #1B5E20 | butang utama, header, resit |
| Primary hover | #144717 | hover |
| Secondary | #E8F5E9 | latar pilihan |
| Accent | #C62828 | aksen kecil |
| Background | #F6F8F5 | latar |
| Surface | #FFFFFF | kad, jadual |
| Text | #1F2A24 | teks |
| Muted | #5B6B62 | teks sekunder |
| Success / Warning / Danger | #2E7D32 / #B45309 / #B3261E | status |

## 4. Typography
System font stack (macam demojaim). H1 24px, H2 20px, body 16px, caption 13px. Nombor wang guna tabular-nums. Resit guna serif (Times) macam asal.

## 5. Spacing & Layout
Skala 4/8/12/16/24/32px, lebar maksimum 1120px, breakpoint 640px dan 1024px, sasaran sentuh minimum 44px.

## 6. UI Components
Guna `public/css/app.css` demojaim: butang primary/secondary/danger/disabled, input dengan label dan ralat bawah medan, jadual yang jadi kad di telefon, modal pengesahan untuk tindakan memadam atau menolak, toast (kanan atas, hilang sendiri), modal pratonton resit, drawer menu telefon, badge status (Belum Bayar = muted, Menunggu = warning, Selesai = success, Ditolak = danger).

**Resit (S-20):** ikut contoh sedia ada: bingkai hijau, logo tengah, "RESIT RASMI", nama pusat, No. L dan tarikh di kanan, Diterima daripada, Alamat, Tahun (Umur), jadual "Kerana Bayaran | RM", jumlah, nama pegawai, nota janaan komputer. Dua pembetulan: "Admin PASTI PASTI MU'MIN" jadi "Admin PASTI MU'MIN", dan medan umur mesti papar umur, bukan tahun sesi.

## 7. Ikon & Imej
Ikon SVG sendiri (`js/icons.js` demojaim), ikon PWA dari logo.

## 8. Rujukan
Contoh resit PASTIMUMIN_Januari_0617; reka bentuk demojaim.
