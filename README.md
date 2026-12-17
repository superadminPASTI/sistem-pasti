# Sistem Pengurusan PASTI

Sistem pelajar, yuran, bayaran dan resit untuk PASTI (berbilang cawangan). Cloudflare Worker + D1, Google Drive untuk fail, Bayarcash untuk bayaran online, PWA untuk waris.

- Portal waris: `/` (cari guna IC anak atau telefon waris, bayar, resit)
- Admin: `/admin` (SuperAdmin dan Admin Cawangan)
- Setup pertama: `/setup` (dikunci selepas SuperAdmin dicipta)

## Struktur

| Folder | Isi |
|---|---|
| `src/` | Worker: `index.js` (router), `routes/` (API), `lib/` (sesi, bil, Drive, Bayarcash, backup) |
| `public/` | PWA tanpa build: `js/app.js` (router), `js/views/` (skrin), `vendor/` (jsPDF, SheetJS) |
| `db/` | `schema.sql`, `seed.sql` |
| `tests/` | Ujian API, restore, UI; mock Google dan Bayarcash |
| `tools/restore.mjs` | Tukar backup JSON kepada SQL |
| `docs/` | PRD, TRD, AFD, DBD, BSD, IPD, DEPLOY, MANUAL, STATUS |

## Mula

```bash
npm install
```

```bash
npm test
```

Pasang untuk client: ikut [docs/DEPLOY.md](docs/DEPLOY.md). Status semasa dan andaian: [docs/STATUS.md](docs/STATUS.md).
