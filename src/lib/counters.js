// Nombor siri atomik (jadual counters): PY-YYYY-NNNNNN, AD-YYYY-NNNN, TN-YYYY-NNNN.
import { myYear } from './util.js';

export async function nextNumber(env, nama, tahun = myYear()) {
  const r = await env.DB.prepare(
    'INSERT INTO counters (nama, tahun, nilai) VALUES (?, ?, 1) ON CONFLICT(nama, tahun) DO UPDATE SET nilai = nilai + 1 RETURNING nilai'
  ).bind(nama, tahun).first();
  return { tahun, nilai: r.nilai };
}

export async function nextRef(env, nama, prefix, pad) {
  const { tahun, nilai } = await nextNumber(env, nama);
  return `${prefix}-${tahun}-${String(nilai).padStart(pad, '0')}`;
}

/** Tempah n nombor berturutan sekaligus. Pulangkan fungsi (i) => rujukan ke-i (0-based). */
export async function reserveRefs(env, nama, prefix, pad, n) {
  const tahun = myYear();
  const r = await env.DB.prepare(
    'INSERT INTO counters (nama, tahun, nilai) VALUES (?, ?, ?) ON CONFLICT(nama, tahun) DO UPDATE SET nilai = nilai + ? RETURNING nilai'
  ).bind(nama, tahun, n, n).first();
  const start = r.nilai - n + 1;
  return (i) => `${prefix}-${tahun}-${String(start + i).padStart(pad, '0')}`;
}
