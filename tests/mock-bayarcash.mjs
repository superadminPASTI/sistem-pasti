// Mock Bayarcash API v3 untuk ujian tempatan (BAYARCASH_ENV=mock). BUKAN untuk production.
// Endpoint sebenar yang ditiru: POST /v3/payment-intents, GET /v3/transactions?order_number=
// Kawalan ujian: POST /__set {order_number, status, amount?} menambah transaksi; GET /__intents; POST /__fail {on:true}
import http from 'node:http';

const PORT = Number(process.env.MOCK_BC_PORT || 8791);
const intents = new Map(); // order -> { body, idem }
const txs = new Map(); // order -> [tx]
let failIntents = false;
let seq = 0;

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise((r) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => r(d)); });

http.createServer(async (req, res) => {
  res.setHeader('Connection', 'close'); // sambungan tidak dikekalkan: elak ralat 'other side closed' pada klien ujian
  const url = new URL(req.url, 'http://x');
  const raw = await readBody(req);
  if (req.method === 'POST' && url.pathname === '/v3/payment-intents') {
    if (req.headers.authorization !== 'Bearer mock-token') return send(res, 401, { message: 'Unauthenticated.' });
    if (failIntents) return send(res, 500, { message: 'mock failure' });
    const b = JSON.parse(raw || '{}');
    for (const k of ['portal_key', 'order_number', 'amount', 'payer_name', 'payer_email', 'checksum']) if (!b[k]) return send(res, 422, { message: `${k} required` });
    if (!/^\d+\.\d{2}$/.test(b.amount)) return send(res, 422, { message: 'amount format' });
    intents.set(b.order_number, { body: b, idem: req.headers['idempotency-key'] });
    return send(res, 200, { id: 'pi_' + ++seq, url: `http://127.0.0.1:${PORT}/pay/${b.order_number}`, order_number: b.order_number, amount: Number(b.amount) });
  }
  if (req.method === 'GET' && url.pathname === '/v3/transactions') {
    const o = url.searchParams.get('order_number');
    return send(res, 200, { data: txs.get(o) || [], meta: {} });
  }
  if (req.method === 'POST' && url.pathname === '/__set') {
    const b = JSON.parse(raw || '{}');
    const it = intents.get(b.order_number);
    const list = txs.get(b.order_number) || [];
    const t = new Date(Date.now() + list.length * 1000).toISOString();
    list.push({ id: 'trx_' + ++seq, order_number: b.order_number, amount: b.amount ?? (it ? Number(it.body.amount) : 0), currency: 'MYR', status: b.status,
      status_description: { 2: 'Failed', 3: 'Successful', 4: 'Cancelled', 1: 'Pending' }[b.status] || '', payer_bank_name: 'Mock Bank', datetime: t.replace('T', ' ').slice(0, 19), updated_at: t });
    txs.set(b.order_number, list);
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url.pathname === '/__fail') { failIntents = !!JSON.parse(raw || '{}').on; return send(res, 200, { ok: true }); }
  if (req.method === 'GET' && url.pathname === '/__intents') return send(res, 200, Object.fromEntries(intents));
  if (req.method === 'GET' && url.pathname.startsWith('/pay/')) { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<h1>Mock Bayarcash</h1>'); return; }
  send(res, 404, { message: 'not found' });
}).listen(PORT, '127.0.0.1', () => console.log('mock bayarcash pada port', PORT));
