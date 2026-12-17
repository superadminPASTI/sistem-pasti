// Pembantu HTTP: respons JSON, ralat seragam, baca badan JSON dengan had saiz.

export class HttpError extends Error {
  constructor(status, kod, mesej, extra) {
    super(mesej);
    this.status = status;
    this.kod = kod;
    this.extra = extra;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export function errorResponse(err) {
  if (err instanceof HttpError) {
    return json({ ok: false, kod: err.kod, mesej: err.message, ...(err.extra || {}) }, err.status);
  }
  console.error('Ralat tidak dijangka:', err && err.stack ? err.stack : err);
  return json({ ok: false, kod: 'RALAT_PELAYAN', mesej: 'Ralat pelayan. Sila cuba lagi.' }, 500);
}

export const bad = (mesej, kod = 'INPUT_TIDAK_SAH') => new HttpError(400, kod, mesej);
export const unauthorized = (mesej = 'Sesi tamat. Sila log masuk semula.') => new HttpError(401, 'TIADA_SESI', mesej);
export const forbidden = (mesej = 'Anda tidak mempunyai kebenaran.', kod = 'DILARANG') => new HttpError(403, kod, mesej);
export const notFound = (mesej = 'Tidak dijumpai.') => new HttpError(404, 'TIDAK_DIJUMPAI', mesej);

/** Baca badan JSON. Content-Type application/json wajib (perlindungan CSRF, TRD s.5). */
export async function readJson(request, maxBytes = 64 * 1024) {
  const ct = (request.headers.get('Content-Type') || '').toLowerCase();
  if (!ct.startsWith('application/json')) {
    throw new HttpError(415, 'JENIS_KANDUNGAN', 'Content-Type mesti application/json.');
  }
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > maxBytes) throw new HttpError(413, 'TERLALU_BESAR', 'Permintaan terlalu besar.');
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'TERLALU_BESAR', 'Permintaan terlalu besar.');
  try {
    const data = JSON.parse(text || '{}');
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('bukan objek');
    return data;
  } catch {
    throw bad('Format JSON tidak sah.');
  }
}
