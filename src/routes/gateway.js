// F-12 Bayarcash v3: cipta intent (parent), callback, return, semak status, sweep cron.
// Callback/return TIDAK dipercayai: hanya hasil API Bayarcash (status 3 + order + jumlah sepadan) menandakan berjaya.
import { json, readJson, bad, notFound, HttpError } from '../lib/http.js';
import { str, nowIso, normPhone, normEmail, pageNum, isGuardError } from '../lib/util.js';
import { auditStmt } from '../lib/audit.js';
import { requireAdmin, assertBranch } from '../lib/session.js';
import { nextRef } from '../lib/counters.js';
import { validateItems, createPaymentStmts, finalizePayment, releaseStmts } from '../lib/billing.js';
import { createPaymentIntent, getTransactionsByOrderNumber, verifyTransactionCallback, verifyReturnUrl, senToAmount, txStatus, bayarcashReady } from '../lib/bayarcash.js';

const MIN_SEN = 100;          // RM1.00
const MAX_SEN = 3_000_000;    // RM30,000.00
const ORDER_RE = /^PY-\d{4}-\d{6}$/;

function eventUpsert(env, order, { sumber, payload, status, paymentId = null, ralat = null }) {
  // Status akhir tidak ditimpa oleh peristiwa kemudian (callback berulang, checksum palsu).
  return env.DB.prepare(
    `INSERT INTO gateway_events (order_no, sumber_terakhir, payload_json, status_sahih, payment_id, diproses_pada, ralat, created_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(order_no) DO UPDATE SET
       sumber_terakhir = excluded.sumber_terakhir,
       payload_json = CASE WHEN excluded.status_sahih = 'Checksum Tidak Sah' THEN gateway_events.payload_json ELSE COALESCE(excluded.payload_json, gateway_events.payload_json) END,
       status_sahih = CASE WHEN gateway_events.status_sahih IN ('Berjaya','Gagal','Dibatalkan') AND excluded.status_sahih NOT IN ('Berjaya','Tidak Sepadan') THEN gateway_events.status_sahih ELSE excluded.status_sahih END,
       payment_id = COALESCE(gateway_events.payment_id, excluded.payment_id),
       diproses_pada = excluded.diproses_pada, ralat = excluded.ralat`
  ).bind(order, sumber, payload ? JSON.stringify(payload).slice(0, 4000) : null, status, paymentId, nowIso(), ralat, nowIso());
}

/** Cipta bayaran online untuk seorang pelajar (dipanggil dari portal parent). */
export async function createOnlinePayment(env, request, { studentId, b, ip }) {
  if (!bayarcashReady(env)) throw new HttpError(503, 'GATEWAY_TIADA', 'Bayaran online belum diaktifkan. Sila guna Upload Resit.');
  const ralat = {};
  const nama = str(b.payer_nama, { min: 3, max: 100, name: 'Nama pembayar' }); if (nama.error) ralat.payer_nama = nama.error;
  const em = normEmail(b.payer_email); if (em.error || !em.value) ralat.payer_email = em.error || 'Emel wajib untuk bayaran online (resit Bayarcash dihantar ke emel).';
  const tel = normPhone(b.payer_telefon); if (tel.error || !tel.value) ralat.payer_telefon = tel.error || 'No. telefon wajib diisi.';
  if (Object.keys(ralat).length) throw new HttpError(400, 'VALIDASI', 'Sila lengkapkan maklumat pembayar.', { ralat });
  const v = await validateItems(env, studentId, b.items);
  if (v.error) throw new HttpError(v.kod === 'MELEBIHI_BAKI' ? 409 : 400, v.kod || 'INPUT_TIDAK_SAH', v.error);
  if (v.total < MIN_SEN) throw bad('Jumlah minimum bayaran online ialah RM1.00.');
  if (v.total > MAX_SEN) throw bad('Jumlah melebihi had satu transaksi.');
  const id = crypto.randomUUID();
  const rujukan = await nextRef(env, 'bayaran', 'PY', 6);
  const p = { id, rujukan, kaedah: 'bayarcash', status: 'Menunggu Bayaran', jumlah_sen: v.total, student_id: studentId, branch_id: v.branch_id,
    payer_nama: nama.value, payer_email: em.value, payer_telefon: tel.value, created_at: nowIso() };
  try {
    await env.DB.batch([
      ...createPaymentStmts(env, p, v.items),
      eventUpsert(env, rujukan, { sumber: null, payload: null, status: 'Belum Disahkan', paymentId: id }),
      auditStmt(env, { tindakan: 'MULA_BAYARAN_ONLINE', entiti: 'payments', entiti_id: id, ringkasan: `${rujukan} RM${senToAmount(v.total)}`, ip }),
    ]);
  } catch (e) {
    if (isGuardError(e)) throw new HttpError(409, 'MELEBIHI_BAKI', 'Sebahagian bil sudah dibayar atau sedang diproses. Muat semula halaman.');
    throw e;
  }
  const origin = new URL(request.url).origin;
  let r;
  try {
    r = await createPaymentIntent(env, {
      order_number: rujukan, amount: senToAmount(v.total), payer_name: nama.value.slice(0, 100), payer_email: em.value, payer_telephone_number: tel.value,
      return_url: `${origin}/api/gateway/return`, callback_url: `${origin}/api/gateway/callback`,
    }, crypto.randomUUID());
  } catch (e) { r = { status: 0, body: { ralat: String(e && e.message) } }; }
  if (r.status >= 300 || !r.body || !r.body.url) {
    await env.DB.batch([...releaseStmts(env, { paymentId: id, fromStatus: 'Menunggu Bayaran', toStatus: 'Gagal', sebab: 'Payment intent gagal dicipta' }),
      eventUpsert(env, rujukan, { sumber: null, payload: { intent_status: r.status, body: r.body }, status: 'Gagal', paymentId: id, ralat: 'Payment intent gagal' })]);
    console.error('Bayarcash payment intent gagal', r.status, JSON.stringify(r.body).slice(0, 300));
    throw new HttpError(502, 'GATEWAY_GAGAL', 'Bayarcash tidak dapat dihubungi. Cuba lagi sebentar atau guna Upload Resit.');
  }
  return { id, rujukan, url: r.body.url };
}

/** Sahkan dengan API Bayarcash dan kemas kini. Idempotent. */
export async function processOrder(env, orderNo, sumber, { userId = null, ip = null } = {}) {
  const p = await env.DB.prepare('SELECT id, status, jumlah_sen FROM payments WHERE rujukan = ? AND kaedah = ?').bind(orderNo, 'bayarcash').first();
  if (!p) {
    await eventUpsert(env, orderNo, { sumber, payload: null, status: 'Tidak Sepadan', ralat: 'Order tidak dikenali' }).run();
    return { status: null, ralat: 'order tidak dikenali' };
  }
  if (p.status === 'Diluluskan') return { status: p.status, id: p.id };
  let r;
  try { r = await getTransactionsByOrderNumber(env, orderNo); } catch (e) { r = { status: 0, body: { ralat: String(e && e.message) } }; }
  if (r.status >= 300 || !r.body) {
    await eventUpsert(env, orderNo, { sumber, payload: { api_status: r.status }, status: 'Belum Disahkan', paymentId: p.id, ralat: 'API Bayarcash gagal' }).run();
    return { status: p.status, id: p.id, ralat: 'Semakan dengan Bayarcash gagal. Cuba lagi.' };
  }
  const txs = (Array.isArray(r.body.data) ? r.body.data : []).filter((t) => String(t.order_number) === orderNo);
  const ringkas = txs.map((t) => ({ id: t.id, status: t.status, amount: t.amount, bank: t.payer_bank_name, masa: t.updated_at || t.datetime, ref: t.exchange_reference_number }));
  const successes = txs.filter((t) => txStatus(t) === 3);
  if (successes.length) {
    const success = successes.find((t) => Math.round(Number(t.amount) * 100) === p.jumlah_sen);
    if (!success) {
      await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Tidak Sepadan', paymentId: p.id, ralat: `Jumlah ${successes[0].amount} != ${senToAmount(p.jumlah_sen)}` }).run();
      return { status: p.status, id: p.id, ralat: 'Jumlah tidak sepadan; perlu semakan admin.' };
    }
    const pre = [];
    if (p.status === 'Gagal' || p.status === 'Dibatalkan') {
      // Pembayar berjaya selepas ditanda gagal/batal: buka semula; guard di finalize menghalang terlebih bayar.
      pre.push(env.DB.prepare("UPDATE payments SET status = 'Menunggu Bayaran' WHERE id = ? AND status IN ('Gagal','Dibatalkan')").bind(p.id));
    } else if (p.status !== 'Menunggu Bayaran') {
      return { status: p.status, id: p.id };
    }
    const tarikh = String(success.datetime || success.updated_at || '').slice(0, 10);
    const fin = await finalizePayment(env, p.id, 'Menunggu Bayaran', { byUserId: 'SISTEM', ip, tindakan: 'BAYARAN_ONLINE_BERJAYA', tarikhBayar: /^\d{4}-\d{2}-\d{2}$/.test(tarikh) ? tarikh : null });
    try {
      await env.DB.batch([...pre, ...fin, eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Berjaya', paymentId: p.id })]);
    } catch (e) {
      if (!isGuardError(e)) throw e;
      await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Tidak Sepadan', paymentId: p.id, ralat: 'Bayaran berjaya tetapi bil sudah dibayar melalui bayaran lain. Perlu pulangan/semakan manual.' }).run();
      return { status: p.status, id: p.id, ralat: 'Perlu semakan admin.' };
    }
    const now = await env.DB.prepare('SELECT status FROM payments WHERE id = ?').bind(p.id).first();
    return { status: now.status, id: p.id };
  }
  if (p.status !== 'Menunggu Bayaran') return { status: p.status, id: p.id };
  const latest = txs.slice().sort((a, b) => String(b.updated_at || b.datetime || '').localeCompare(String(a.updated_at || a.datetime || '')))[0];
  const code = latest ? txStatus(latest) : null;
  if (code === 2 || code === 4 || code === 5) {
    const to = code === 2 ? 'Gagal' : 'Dibatalkan';
    await env.DB.batch([
      ...releaseStmts(env, { paymentId: p.id, fromStatus: 'Menunggu Bayaran', toStatus: to, sebab: latest.status_description ? String(latest.status_description).slice(0, 200) : null }),
      eventUpsert(env, orderNo, { sumber, payload: ringkas, status: to, paymentId: p.id }),
      auditStmt(env, { user_id: userId, tindakan: 'BAYARAN_ONLINE_' + (code === 2 ? 'GAGAL' : 'BATAL'), entiti: 'payments', entiti_id: p.id, ringkasan: orderNo, ip }),
    ]);
    return { status: to, id: p.id };
  }
  await eventUpsert(env, orderNo, { sumber, payload: ringkas, status: 'Belum Disahkan', paymentId: p.id }).run();
  return { status: p.status, id: p.id };
}

/** POST /api/gateway/callback (Bayarcash, form-encoded). Tiada sesi; checksum + API. */
export async function gatewayCallback(request, env) {
  const ct = request.headers.get('Content-Type') || '';
  let form;
  if (ct.includes('application/json')) form = await request.json().catch(() => ({}));
  else form = Object.fromEntries((await request.formData().catch(() => new FormData())).entries());
  const order = String(form.order_number || '').slice(0, 30);
  if (!ORDER_RE.test(order)) return json({ ok: false }, 400);
  const sah = await verifyTransactionCallback(form, env.BAYARCASH_API_SECRET_KEY);
  if (!sah) {
    await env.DB.prepare(
      `INSERT INTO gateway_events (order_no, sumber_terakhir, status_sahih, diproses_pada, ralat, created_at) VALUES (?, 'Callback', 'Checksum Tidak Sah', ?, 'checksum tidak sah', ?)
       ON CONFLICT(order_no) DO UPDATE SET ralat = 'callback checksum tidak sah pada ' || excluded.diproses_pada`
    ).bind(order, nowIso(), nowIso()).run();
    return json({ ok: false }, 400);
  }
  await processOrder(env, order, 'Callback');
  return json({ ok: true });
}

/** GET /api/gateway/return: pelayar kembali dari Bayarcash -> S-19. */
export async function gatewayReturn(request, env) {
  const q = Object.fromEntries(new URL(request.url).searchParams.entries());
  const order = String(q.order_number || '').slice(0, 30);
  const p = ORDER_RE.test(order) ? await env.DB.prepare("SELECT id FROM payments WHERE rujukan = ? AND kaedah = 'bayarcash'").bind(order).first() : null;
  if (p && (await verifyReturnUrl(q, env.BAYARCASH_API_SECRET_KEY))) {
    try { await processOrder(env, order, 'Return'); } catch (e) { console.error('proses return gagal', e); }
  }
  return new Response(null, { status: 302, headers: { Location: p ? `/#/status/${p.id}` : '/', 'Cache-Control': 'no-store' } });
}

/** Semak status dengan had 5 saat bagi satu order (elak spam API). */
export async function checkOrderThrottled(env, p, actor = {}) {
  if (p.kaedah !== 'bayarcash' || p.status !== 'Menunggu Bayaran') return { status: p.status };
  const ev = await env.DB.prepare('SELECT diproses_pada, sumber_terakhir FROM gateway_events WHERE order_no = ?').bind(p.rujukan).first();
  if (ev && ev.sumber_terakhir && ev.diproses_pada && Date.now() - Date.parse(ev.diproses_pada) < 5000) return { status: p.status };
  const r = await processOrder(env, p.rujukan, 'Semak Status', actor);
  return { status: r.status, ralat: r.ralat || null };
}

/** POST /api/payments/:id/semak (admin). */
export async function adminCheckStatus(request, env, id) {
  const s = await requireAdmin(request, env);
  await readJson(request);
  const p = await env.DB.prepare('SELECT id, rujukan, status, kaedah, branch_id FROM payments WHERE id = ?').bind(id).first();
  if (!p) throw notFound('Bayaran tidak dijumpai.');
  assertBranch(s, p.branch_id, 'Bayaran');
  if (p.kaedah !== 'bayarcash') throw bad('Bukan bayaran online.');
  return json({ ok: true, ...(await checkOrderThrottled(env, p, { userId: s.user_id, ip: s.ip })) });
}

/** GET /api/gateway/events (SuperAdmin): log callback untuk siasatan. */
export async function listEvents(request, env) {
  await requireAdmin(request, env, { superOnly: true });
  const p = new URL(request.url).searchParams;
  const page = pageNum(p.get('page'));
  const where = []; const binds = [];
  if (['Belum Disahkan', 'Berjaya', 'Gagal', 'Dibatalkan', 'Tidak Sepadan', 'Checksum Tidak Sah'].includes(p.get('status'))) { where.push('e.status_sahih = ?'); binds.push(p.get('status')); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const [t, r] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM gateway_events e ${w}`).bind(...binds),
    env.DB.prepare(`SELECT e.order_no, e.sumber_terakhir, e.status_sahih, e.payment_id, e.diproses_pada, e.ralat, e.created_at, p.status AS status_bayaran, p.jumlah_sen, s.nama
      FROM gateway_events e LEFT JOIN payments p ON p.id = e.payment_id LEFT JOIN students s ON s.id = p.student_id ${w} ORDER BY e.id DESC LIMIT 25 OFFSET ${(page - 1) * 25}`).bind(...binds),
  ]);
  return json({ ok: true, page, per_page: 25, total: t.results[0].n, items: r.results });
}

export async function reprocessEvent(request, env, order) {
  const s = await requireAdmin(request, env, { superOnly: true });
  await readJson(request);
  if (!ORDER_RE.test(order)) throw bad('Order tidak sah.');
  const r = await processOrder(env, order, 'Semak Status', { userId: s.user_id, ip: s.ip });
  await auditStmt(env, { user_id: s.user_id, tindakan: 'PROSES_SEMULA_GATEWAY', entiti: 'gateway_events', entiti_id: order, ringkasan: `hasil: ${r.status || '-'} ${r.ralat || ''}`, ip: s.ip }).run();
  return json({ ok: true, ...r });
}

/** Cron: semak bayaran online tergantung (>30 minit); >24 jam tanpa kejayaan dibatalkan. */
export async function sweepStaleOnline(env) {
  const r = await env.DB.prepare(
    "SELECT rujukan, created_at FROM payments WHERE kaedah = 'bayarcash' AND status = 'Menunggu Bayaran' AND created_at < ? ORDER BY created_at LIMIT 20"
  ).bind(nowIso(new Date(Date.now() - 30 * 60000))).all();
  let n = 0;
  for (const x of r.results) {
    const res = await processOrder(env, x.rujukan, 'Semak Status');
    if (res.status === 'Menunggu Bayaran' && Date.now() - Date.parse(x.created_at) > 24 * 3600000) {
      await env.DB.batch(releaseStmts(env, { paymentId: res.id, fromStatus: 'Menunggu Bayaran', toStatus: 'Dibatalkan', sebab: 'Tamat tempoh (24 jam tanpa bayaran)' }));
    }
    n++;
  }
  return n;
}
