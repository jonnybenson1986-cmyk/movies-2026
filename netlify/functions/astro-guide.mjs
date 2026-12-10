// TV guide for the Astro (Malaysia) channels in "Pay TV Astro" (public/data/paytv-astro.json). The guide is the
// XMLTV file published with the faizalrozihan/astro-go playlist (AqFad2811/myiptv astro.xml, ~15 MB for 200+ Astro
// and myFreeview channels), far too much for a TV stick to download and read, so this keeps just the channels asked
// for and the next 36 hours, and the CDN shares the result for an hour. /api/astro-guide?ids=AstroAwani,CNN
export const SOURCE = 'https://raw.githubusercontent.com/AqFad2811/myiptv/main/astro.xml';
const ID = /^[A-Za-z][A-Za-z0-9+.-]{0,31}$/;
const HOURS = 36;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&').trim();
const tag = (body, name) => unesc(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(body)?.[1]);
function time(s) {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*([+-])?(\d\d)?(\d\d)?/.exec(s || '');
  if (!m) return 0;
  const offset = m[7] ? (m[7] === '-' ? -1 : 1) * ((+m[8] || 0) * 60 + (+m[9] || 0)) : 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - offset * 60000;
}

// Keep the wanted channels and their programmes from now (less the one already on) to HOURS ahead
export function trimGuide(xml, ids, now = Date.now()) {
  const want = new Set(ids), names = new Map(), out = [];
  for (const [, id, body] of xml.matchAll(/<channel id="([^"]+)"[^>]*>([\s\S]*?)<\/channel>/g)) {
    if (!want.has(id)) continue;
    names.set(id, tag(body, 'display-name'));
    out.push(`<channel id="${esc(id)}"><display-name>${esc(names.get(id))}</display-name></channel>`);
  }
  const horizon = now + HOURS * 3600e3;
  for (const [, attrs, body] of xml.matchAll(/<programme\b([^>]*)>([\s\S]*?)<\/programme>/g)) {
    const id = /channel="([^"]+)"/.exec(attrs)?.[1];
    if (!names.has(id)) continue;
    const start = /start="([^"]+)"/.exec(attrs)?.[1], stop = /stop="([^"]+)"/.exec(attrs)?.[1];
    if (time(stop) < now || time(start) > horizon) continue;
    let title = tag(body, 'title'); const sub = tag(body, 'sub-title');
    if (sub && (!title || title.toLowerCase() === names.get(id).toLowerCase())) title = sub;
    const desc = tag(body, 'desc');
    out.push(`<programme channel="${esc(id)}" start="${esc(start)}" stop="${esc(stop)}"><title>${esc(title)}</title>${desc ? `<desc>${esc(desc)}</desc>` : ''}</programme>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<tv generator-info-name="StreamBox Astro guide">\n${out.join('\n')}\n</tv>\n`;
}

export function createHandler(fetcher = fetch) {
  return async request => {
    const ids = [...new Set((new URL(request.url).searchParams.get('ids') || '').split(','))].filter(id => ID.test(id)).slice(0, 80);
    if (!ids.length) return new Response('ids: Astro XMLTV channel ids, comma separated', { status: 400 });
    try {
      const res = await fetcher(SOURCE, { signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error(`guide HTTP ${res.status}`);
      return new Response(trimGuide(await res.text(), ids), { headers: {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': 'public, max-age=1800',
        'netlify-cdn-cache-control': 'public, durable, s-maxage=3600, stale-while-revalidate=7200',
      } });
    } catch (e) {
      return new Response(`guide unavailable: ${e.message}`, { status: 502, headers: { 'cache-control': 'no-store' } });
    }
  };
}

export default createHandler();
export const config = { path: '/api/astro-guide' };
