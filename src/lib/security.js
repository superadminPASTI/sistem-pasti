// Header keselamatan untuk semua respons (TRD s.6).

const CSP = [
  "default-src 'self'",
  // Tiada CDN: jsPDF/SheetJS disimpan setempat dalam /vendor. Data pengguna dipapar dengan textContent.
  "script-src 'self'",
  // 'unsafe-inline' untuk STYLE sahaja (atribut style dan warna utama boleh ubah); skrip kekal ketat.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function withSecurityHeaders(response, { api = false } = {}) {
  const res = new Response(response.body, response);
  const h = res.headers;
  h.set('Content-Security-Policy', CSP);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  if (api) {
    h.set('Cache-Control', 'no-store');
  } else {
    const ct = h.get('Content-Type') || '';
    if (ct.includes('text/html')) h.set('Cache-Control', 'no-cache');
  }
  return res;
}
