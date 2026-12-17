-- Sistem Pengurusan PASTI: data awal (BSD s.6). Selamat diulang: tidak menimpa nilai yang sudah diubah.
-- Bank dan QR sengaja dibiarkan kosong: client baharu wajib isi sendiri di Tetapan.

INSERT OR IGNORE INTO permissions (tindakan, label, admin_dibenarkan, susunan) VALUES
  ('pelajar_tambah',   'Tambah pelajar baharu', 1, 1),
  ('pelajar_edit',     'Edit maklumat pelajar dan waris', 1, 2),
  ('pelajar_status',   'Tukar status pelajar (aktif/berhenti)', 1, 3),
  ('pelajar_import',   'Import pelajar (Excel/CSV) dan naik sesi', 1, 4),
  ('pelajar_gambar',   'Muat naik gambar pelajar', 1, 5),
  ('guru_urus',        'Tambah dan edit guru', 1, 6),
  ('bil_jana',         'Jana bil bulanan dan tahunan', 1, 7),
  ('yuran_lain',       'Cipta yuran lain-lain', 1, 8),
  ('bil_batal',        'Batalkan bil', 0, 9),
  ('bayaran_sahkan',   'Luluskan atau tolak bayaran', 1, 10),
  ('matrix_lihat',     'Lihat matrix bayaran', 1, 11),
  ('laporan_export',   'Laporan dan export Excel/PDF', 1, 12),
  ('whatsapp',         'Peringatan WhatsApp', 1, 13);

INSERT OR IGNORE INTO settings (kunci, nilai) VALUES
  ('nama_sistem', 'Sistem Pengurusan PASTI'),
  ('nama_pusat', 'PASTI'),
  ('singkatan', 'PASTI'),
  ('alamat_pusat', ''),
  ('footer', 'Resit ini dijana oleh komputer. Tandatangan tidak diperlukan.'),
  ('label_tahunan', 'Yuran Tahunan'),
  ('label_bulanan', 'Yuran Bulanan'),
  ('bank_nama', ''),
  ('bank_akaun', ''),
  ('bank_pemegang', ''),
  ('qr_file_id', ''),
  ('auto_bil_aktif', '1'),
  ('logo_file_id', ''),
  ('warna_utama', '#1B5E20'),
  ('versi_notis_privasi', '1'),
  ('emel_hubungan', ''),
  ('telefon_hubungan', ''),
  ('wa_templat', 'Assalamualaikum {waris}. Ini peringatan yuran {pusat} bagi {pelajar}. Jumlah tertunggak: {jumlah} ({butiran}). Semak dan bayar di {pautan}. Terima kasih.'),
  ('backup_terakhir', ''),
  ('drive_ping_terakhir', '');
