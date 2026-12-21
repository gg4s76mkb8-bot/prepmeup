/**
 * Prepmeup – optionaler Import-Proxy für die Web-Version (Cloudflare Worker, kostenloser Tarif reicht).
 *
 * Warum? Browser dürfen fremde Rezeptseiten nur lesen, wenn die Seite das erlaubt (CORS).
 * Die meisten Rezeptseiten erlauben es nicht. Die iPhone-/Android-App braucht den Proxy nicht.
 *
 * Der Proxy holt ausschließlich öffentliche HTML-Seiten (GET), speichert nichts, gibt nur HTML
 * zurück und antwortet nur deiner Prepmeup-Adresse (ALLOWED_ORIGIN).
 *
 * Einrichtung: siehe README → „Rezeptimport im Browser (optional)“.
 */
const MAX_BYTES = 3 * 1024 * 1024;

function blockedHost(host) {
  const h = host.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  // IP-Literale (privat oder nicht) werden grundsätzlich nicht abgerufen
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':') || h.startsWith('[')) return true;
  return false;
}

export default {
  async fetch(request, env) {
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || 'null',
      'Access-Control-Allow-Methods': 'GET',
      'Access-Control-Allow-Headers': 'Accept',
      Vary: 'Origin',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('Nur GET', { status: 405, headers: cors });
    if (allowed.length && !allowed.includes(origin)) return new Response('Nicht erlaubt', { status: 403, headers: cors });

    const target = new URL(request.url).searchParams.get('url');
    let u;
    try {
      u = new URL(target || '');
    } catch {
      return new Response('Ungültiger Link', { status: 400, headers: cors });
    }
    if (!/^https?:$/.test(u.protocol) || blockedHost(u.hostname)) return new Response('Link nicht erlaubt', { status: 400, headers: cors });

    const res = await fetch(u.toString(), {
      redirect: 'follow',
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'Mozilla/5.0 (compatible; RecipeImport/1.0)', 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.6' },
    });
    const type = res.headers.get('Content-Type') || '';
    if (!type.includes('html')) return new Response('Keine HTML-Seite', { status: 415, headers: cors });
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return new Response('Seite zu groß', { status: 413, headers: cors });
    return new Response(buf, { status: res.status, headers: { ...cors, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  },
};
