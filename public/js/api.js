// Pembungkus fetch untuk /api. Cookie sesi HttpOnly dihantar automatik (same-origin).

export class ApiError extends Error {
  constructor(status, kod, mesej, data) { super(mesej); this.status = status; this.kod = kod; this.data = data; }
}

const listeners = { auth: [] };
export function onAuthProblem(fn) { listeners.auth.push(fn); }

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'RANGKAIAN', 'Tiada sambungan internet. Sila cuba lagi.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* bukan JSON */ }
  if (!res.ok) {
    const err = new ApiError(res.status, data && data.kod, (data && data.mesej) || 'Ralat tidak dijangka.', data);
    if (res.status === 401 || (res.status === 403 && ['TUKAR_KATA_LALUAN', 'PERLU_PERSETUJUAN'].includes(err.kod))) {
      listeners.auth.forEach((fn) => fn(err));
    }
    throw err;
  }
  return data;
}
