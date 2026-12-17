-- Sistem Pengurusan PASTI: schema D1 (BSD s.3). Selamat dijalankan berulang kali (IF NOT EXISTS).
-- Wang dalam sen (INTEGER). Masa dalam UTC ISO (YYYY-MM-DDTHH:MM:SSZ).

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE,
  kod_resit TEXT NOT NULL UNIQUE CHECK (kod_resit GLOB '[A-Z0-9]*' AND length(kod_resit) BETWEEN 2 AND 20),
  alamat TEXT,
  telefon TEXT,
  yuran_bulanan_sen INTEGER NOT NULL DEFAULT 0 CHECK (yuran_bulanan_sen >= 0),
  yuran_tahunan_sen INTEGER NOT NULL DEFAULT 0 CHECK (yuran_tahunan_sen >= 0),
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  login_id TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  nama TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('superadmin','admin')),
  branch_id TEXT REFERENCES branches(id),
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  aktif INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (role = 'superadmin' OR branch_id IS NOT NULL)
);

-- 13 toggle kebenaran admin cawangan (SuperAdmin sentiasa dibenarkan).
CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tindakan TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  admin_dibenarkan INTEGER NOT NULL DEFAULT 1,
  susunan INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  jenis TEXT NOT NULL CHECK (jenis IN ('admin','parent')),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  student_ids TEXT,
  expires_at TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS login_attempts (
  kunci TEXT PRIMARY KEY,
  bil INTEGER NOT NULL DEFAULT 0,
  mula TEXT NOT NULL,
  disekat_hingga TEXT
);

CREATE TABLE IF NOT EXISTS teachers (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  nama TEXT NOT NULL,
  telefon TEXT,
  kelas TEXT,
  aktif INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_teachers_branch ON teachers(branch_id);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  nama TEXT NOT NULL,
  ic_no TEXT UNIQUE CHECK (ic_no IS NULL OR (length(ic_no) = 12 AND ic_no NOT GLOB '*[^0-9]*')),
  jantina TEXT CHECK (jantina IN ('L','P')),
  sesi INTEGER NOT NULL CHECK (sesi BETWEEN 2020 AND 2100),
  umur INTEGER CHECK (umur BETWEEN 2 AND 12),
  kelas TEXT,
  teacher_id TEXT REFERENCES teachers(id),
  alamat TEXT,
  yuran_bulanan_sen INTEGER NOT NULL DEFAULT 0 CHECK (yuran_bulanan_sen >= 0),
  yuran_tahunan_sen INTEGER NOT NULL DEFAULT 0 CHECK (yuran_tahunan_sen >= 0),
  gambar_file_id TEXT,
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif','berhenti')),
  tarikh_berhenti TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_students_branch ON students(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_students_sesi ON students(sesi);

CREATE TABLE IF NOT EXISTS guardians (
  id TEXT PRIMARY KEY,
  nama TEXT,
  telefon TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS student_guardians (
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  guardian_id TEXT NOT NULL REFERENCES guardians(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (student_id, guardian_id)
);
CREATE INDEX IF NOT EXISTS idx_sg_guardian ON student_guardians(guardian_id);
-- Maksimum 3 waris setiap pelajar.
CREATE TRIGGER IF NOT EXISTS trg_sg_max3 BEFORE INSERT ON student_guardians
WHEN (SELECT COUNT(*) FROM student_guardians WHERE student_id = NEW.student_id) >= 3
BEGIN SELECT RAISE(ABORT, 'MAKS_3_WARIS'); END;

-- Bil. bulan 1-12 untuk bulanan; 0 untuk tahunan dan lain-lain.
CREATE TABLE IF NOT EXISTS charges (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES students(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  jenis TEXT NOT NULL CHECK (jenis IN ('bulanan','tahunan','lain')),
  sesi INTEGER NOT NULL,
  bulan INTEGER NOT NULL DEFAULT 0 CHECK (bulan BETWEEN 0 AND 12),
  tajuk TEXT NOT NULL,
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen > 0),
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif','dibatalkan')),
  dicipta_oleh TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (student_id, jenis, sesi, bulan, tajuk),
  CHECK ((jenis = 'bulanan' AND bulan BETWEEN 1 AND 12) OR (jenis != 'bulanan' AND bulan = 0))
);
CREATE INDEX IF NOT EXISTS idx_charges_branch ON charges(branch_id, sesi);
CREATE INDEX IF NOT EXISTS idx_charges_student ON charges(student_id, sesi);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  rujukan TEXT NOT NULL UNIQUE,
  kaedah TEXT NOT NULL CHECK (kaedah IN ('manual','bayarcash')),
  status TEXT NOT NULL CHECK (status IN ('Menunggu Bayaran','Menunggu Kelulusan','Diluluskan','Ditolak','Gagal','Dibatalkan')),
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen > 0),
  student_id TEXT NOT NULL REFERENCES students(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  bukti_file_id TEXT,
  payer_nama TEXT,
  payer_telefon TEXT,
  payer_email TEXT,
  tarikh_bayar TEXT,
  catatan TEXT,
  sebab_tolak TEXT,
  disemak_oleh TEXT,
  disemak_pada TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payments_branch ON payments(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_student ON payments(student_id);

CREATE TABLE IF NOT EXISTS payment_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  payment_id TEXT NOT NULL REFERENCES payments(id),
  charge_id TEXT NOT NULL REFERENCES charges(id),
  jumlah_sen INTEGER NOT NULL CHECK (jumlah_sen > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (payment_id, charge_id)
);
CREATE INDEX IF NOT EXISTS idx_pi_charge ON payment_items(charge_id);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  no_resit TEXT NOT NULL UNIQUE,
  payment_id TEXT NOT NULL UNIQUE REFERENCES payments(id),
  snapshot_json TEXT NOT NULL,
  tarikh TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS counters (
  nama TEXT NOT NULL,
  tahun INTEGER NOT NULL,
  nilai INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (nama, tahun)
);

CREATE TABLE IF NOT EXISTS gateway_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT NOT NULL UNIQUE,
  sumber_terakhir TEXT,
  payload_json TEXT,
  status_sahih TEXT NOT NULL,
  payment_id TEXT,
  diproses_pada TEXT,
  ralat TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  drive_file_id TEXT NOT NULL,
  jenis TEXT NOT NULL CHECK (jenis IN ('gambar','bukti','aset','backup')),
  kaitan_jenis TEXT,
  kaitan_id TEXT,
  nama_asal TEXT,
  mime TEXT NOT NULL,
  saiz INTEGER NOT NULL,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_files_kaitan ON files(kaitan_jenis, kaitan_id);

CREATE TABLE IF NOT EXISTS settings (
  kunci TEXT PRIMARY KEY,
  nilai TEXT
);

CREATE TABLE IF NOT EXISTS consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guardian_id TEXT,
  student_id TEXT,
  versi_notis TEXT NOT NULL,
  ip TEXT,
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (guardian_id IS NOT NULL OR student_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS import_batches (
  id TEXT PRIMARY KEY,
  nama_fail TEXT,
  bil_berjaya INTEGER NOT NULL DEFAULT 0,
  bil_ralat INTEGER NOT NULL DEFAULT 0,
  ralat_json TEXT,
  user_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  tindakan TEXT NOT NULL,
  entiti TEXT,
  entiti_id TEXT,
  ringkasan TEXT,
  ip TEXT,
  masa TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_masa ON audit_log(masa);
-- Audit log tidak boleh diubah atau dipadam.
CREATE TRIGGER IF NOT EXISTS trg_audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'AUDIT_KEKAL'); END;
CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'AUDIT_KEKAL'); END;

-- Jadual pembantu: INSERT nilai 1 menggagalkan batch D1 (guard transaksi).
CREATE TABLE IF NOT EXISTS _guard (x INTEGER CHECK (x = 0));
