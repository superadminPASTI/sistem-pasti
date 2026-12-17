// Had percubaan (TRD s.5-6). Dua mod:
//  - recordFailure: kira kegagalan sahaja (log masuk admin).
//  - hit: kira SETIAP percubaan (carian parent, kerana IC/telefon bukan rahsia).
import { nowIso, addMinutes } from './util.js';
import { HttpError } from './http.js';

export async function assertNotBlocked(env, keys) {
  const now = nowIso();
  for (const key of keys) {
    const row = await env.DB.prepare('SELECT disekat_hingga FROM login_attempts WHERE kunci = ?').bind(key).first();
    if (row && row.disekat_hingga && row.disekat_hingga > now) {
      throw new HttpError(429, 'DISEKAT', 'Terlalu banyak percubaan. Sila cuba lagi selepas beberapa minit.');
    }
  }
}

/** Tambah satu kiraan pada kunci. Jika kiraan dalam tetingkap >= max, sekat selama blockMin. */
export async function recordFailure(env, key, max = 8, windowMin = 5, blockMin = 15) {
  const now = nowIso();
  await env.DB.prepare(
    `INSERT INTO login_attempts (kunci, bil, mula, disekat_hingga) VALUES (?1, 1, ?2, CASE WHEN 1 >= ?5 THEN ?4 ELSE NULL END)
     ON CONFLICT(kunci) DO UPDATE SET
       disekat_hingga = CASE WHEN (CASE WHEN login_attempts.mula < ?3 THEN 1 ELSE login_attempts.bil + 1 END) >= ?5
                             THEN ?4 ELSE login_attempts.disekat_hingga END,
       bil  = CASE WHEN login_attempts.mula < ?3 THEN 1 ELSE login_attempts.bil + 1 END,
       mula = CASE WHEN login_attempts.mula < ?3 THEN ?2 ELSE login_attempts.mula END`
  ).bind(key, now, addMinutes(-windowMin), addMinutes(blockMin), max).run();
}

/** Kira percubaan dan tolak jika sudah melebihi had (untuk carian parent). */
export async function hit(env, keys, { max, windowMin, blockMin }) {
  await assertNotBlocked(env, keys.map((k) => k.key));
  for (const k of keys) await recordFailure(env, k.key, k.max ?? max, windowMin, blockMin);
}

export async function clearFailures(env, key) {
  await env.DB.prepare('DELETE FROM login_attempts WHERE kunci = ?').bind(key).run();
}

export async function cleanupExpired(env) {
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
    env.DB.prepare('DELETE FROM login_attempts WHERE mula < ? AND (disekat_hingga IS NULL OR disekat_hingga < ?)').bind(addMinutes(-24 * 60), now),
  ]);
}
