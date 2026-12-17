# Manual Pengguna: Sistem Pengurusan PASTI

## Untuk waris (parent)

1. Buka alamat sistem dalam telefon. Boleh tekan **Pasang** untuk letak ikon di skrin utama.
2. Masukkan **No. IC anak** (12 digit) atau **No. telefon waris**, tanda kotak persetujuan, tekan **Semak Yuran**. Semua anak di bawah waris yang sama dipaparkan.
3. Pilih anak, tanda bil yang hendak dibayar. Untuk bayar sebahagian, tekan **Bayar sebahagian** dan ubah jumlah.
4. Tekan **Bayar**, pilih:
   - **Bayar Online**: isi nama, telefon, emel, teruskan ke Bayarcash (FPX/kad/e-wallet). Resit keluar automatik selepas berjaya.
   - **Upload Resit**: pindahan ke akaun bank atau imbas QR yang dipaparkan, kemudian muat naik gambar/PDF resit bank. Status "Menunggu pengesahan" sehingga admin semak.
5. Resit rasmi boleh dilihat, dicetak atau dimuat turun (PDF) dari **Sejarah bayaran**.
6. **Kemaskini**: tukar gambar anak, alamat, atau no. telefon waris (perlu taip semula IC anak).
7. Sesi tamat selepas 30 minit. Terlalu banyak carian dalam masa singkat akan disekat sementara (10 minit).

## Untuk admin cawangan

Log masuk di `/admin`. Log masuk pertama wajib tukar kata laluan sementara.

| Menu | Kegunaan |
|---|---|
| Dashboard | Pelajar aktif, kutipan, tunggakan, bayaran menunggu pengesahan |
| Pelajar | Cari, tambah, kemaskini, tanda berhenti, gambar, peringatan WhatsApp (pilih bil yang dimasukkan) |
| Import Pelajar | Muat naik Excel, semak pratonton, simpan. Naik sesi hujung tahun |
| Guru | Senarai guru dan kelas |
| Bil & Yuran | Jana bil bulanan/tahunan, yuran lain-lain (lawatan, baju), batal bil tanpa bayaran |
| Bayaran | Semak bukti, **Luluskan** (resit dikeluarkan) atau **Tolak** (dengan sebab) |
| Rekod Transaksi | Semua bayaran dalam satu jadual; tapis tarikh, nama, jenis, keterangan, jumlah, status; buka resit/bukti; tukar status |
| Matrix Yuran | Status 12 bulan setiap pelajar, export Excel |
| Laporan | Kutipan, tunggakan, bil, pelajar, bayaran; pilih lajur, pratonton, export Excel/PDF |

Admin cawangan hanya nampak data cawangan sendiri. Butang yang tidak dibenarkan oleh SuperAdmin tidak dipaparkan.

### Cara sahkan bayaran upload resit
1. Bayaran > status **Menunggu Kelulusan** > **Semak**.
2. Tekan **Buka bukti bayaran**, semak jumlah dan tarikh dalam penyata bank.
3. Jika betul: **Luluskan & keluarkan resit**. Jika tidak: **Tolak** dan tulis sebab (parent nampak sebab ini).

## Untuk SuperAdmin

| Menu | Kegunaan |
|---|---|
| Cawangan | Tambah cawangan, kod resit, yuran lalai |
| Admin & Kebenaran | Cipta/nyahaktif admin, reset kata laluan, 13 toggle kebenaran |
| Tetapan | Maklumat pusat, bank, QR, logo (pratonton/buang), templat WhatsApp, bil automatik hidup/mati + Jana Sekarang, Google Drive, backup, status Bayarcash |
| Log Bayarcash | Semua callback dan semakan bayaran online |
| Audit Log | Semua tindakan penting (tidak boleh dipadam) |

Amaran di Dashboard (Drive terputus, backup lebih 8 hari, bank kosong) perlu diambil tindakan segera.
