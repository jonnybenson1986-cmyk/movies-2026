// Netlify Edge Function: same-site HLS gateway for StreamBox.
// Rewrites HLS playlists so every child playlist, segment and key is fetched
// through this endpoint. Segment bodies are streamed through without buffering.
const MAX_MANIFEST_BYTES = 5 * 1024 * 1024;
const DEFAULT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const PRIVATE_HOSTS = new Set(["localhost", "localhost.localdomain", "metadata.google.internal", "metadata"]);

function isPrivateIPv4(host) {
  const p = host.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a,b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19)) || a >= 224;
}
function safeTarget(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error("Invalid stream URL"); }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) throw new Error("Only public HTTP(S) stream URLs are supported");
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (PRIVATE_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local") ||
      host === "169.254.169.254" || isPrivateIPv4(host) ||
      host === "::1" || host === "::" || /^f[cd][0-9a-f:]*$/i.test(host) ||
      /^fe[89ab][0-9a-f:]*$/i.test(host)) throw new Error("Private or local network addresses are blocked");
  return u;
}
function proxyUrl(target, base, ctx) {
  const u = new URL(base);
  u.search = "";
  u.searchParams.set("u", target);
  if (ctx.ua) u.searchParams.set("ua", ctx.ua);
  if (ctx.rf) u.searchParams.set("rf", ctx.rf);
  return u.href;
}
function rewriteManifest(body, finalUrl, endpoint, ctx) {
  return body.split(/\r?\n/).map(line => {
    const value = line.trim();
    if (!value) return line;
    if (value.startsWith("#")) {
      return line.replace(/URI="([^"]+)"/g, (_, child) => {
        try { return 'URI="' + proxyUrl(new URL(child, finalUrl).href, endpoint, ctx) + '"'; }
        catch { return 'URI="' + child.replace(/"/g, "%22") + '"'; }
      });
    }
    try { return proxyUrl(new URL(value, finalUrl).href, endpoint, ctx); }
    catch { return line; }
  }).join("\n");
}
async function readLimited(stream, limit) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0, output = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error("HLS manifest too large"); }
      output += decoder.decode(value, { stream: true });
    }
    return output + decoder.decode();
  } finally { reader.releaseLock(); }
}
function response(status, message) {
  return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

export default async (request) => {
  const incoming = new URL(request.url);
  const origin = request.headers.get("origin");
  if (origin && origin !== incoming.origin) return response(403, "Cross-origin proxy requests are not allowed");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "Access-Control-Allow-Origin": incoming.origin, "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
    "Access-Control-Allow-Headers": "Range", "Vary": "Origin"
  }});
  if (!["GET", "HEAD"].includes(request.method)) return response(405, "Method not allowed");
  if (incoming.searchParams.get("health") === "1") return new Response("ok", { headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  const raw = incoming.searchParams.get("u");
  if (!raw || raw.length > 8192) return response(400, "Missing or invalid stream URL");

  let target;
  try { target = safeTarget(raw); } catch (e) { return response(400, e.message); }
  const ctx = { ua: (incoming.searchParams.get("ua") || "").slice(0, 512), rf: (incoming.searchParams.get("rf") || "").slice(0, 2048) };
  const headers = new Headers({ "User-Agent": ctx.ua || DEFAULT_UA, "Accept": "*/*", "Accept-Encoding": "identity" });
  if (ctx.rf) {
    try { const ref = new URL(ctx.rf); if (["http:", "https:"].includes(ref.protocol)) headers.set("Referer", ref.href); } catch {}
  }
  const range = request.headers.get("range");
  if (range && /^bytes=\d*-\d*(,\d*-\d*)*$/.test(range)) headers.set("Range", range);

  let upstream, finalUrl = target;
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      upstream = await fetch(finalUrl.href, { method: request.method, headers, redirect: "manual", signal: AbortSignal.timeout(30000) });
      if (![301,302,303,307,308].includes(upstream.status)) break;
      const location = upstream.headers.get("location");
      if (!location || redirects === 5) return response(502, "Too many or invalid upstream redirects");
      finalUrl = safeTarget(new URL(location, finalUrl).href);
    }
  } catch (e) { return response(502, "Upstream request failed: " + String(e.message || e).slice(0, 180)); }

  const type = upstream.headers.get("content-type") || "";
  const looksHls = /mpegurl|m3u8/i.test(type) || /\.m3u8(?:$|\?)/i.test(finalUrl.href);
  if (looksHls && upstream.ok && request.method !== "HEAD") {
    let text;
    try { text = await readLimited(upstream.body, MAX_MANIFEST_BYTES); }
    catch { return response(502, "HLS manifest too large or unreadable"); }
    if (text.trimStart().startsWith("#EXTM3U")) {
      const body = rewriteManifest(text, finalUrl.href, incoming.href, ctx);
      return new Response(body, { status: upstream.status, headers: {
        "content-type": "application/vnd.apple.mpegurl; charset=utf-8", "cache-control": "no-store",
        "access-control-allow-origin": incoming.origin, "vary": "Origin"
      }});
    }
  }

  const out = new Headers();
  for (const key of ["content-type", "content-length", "content-range", "accept-ranges", "last-modified", "etag"]) {
    const value = upstream.headers.get(key); if (value) out.set(key, value);
  }
  out.set("cache-control", "no-store");
  out.set("access-control-allow-origin", incoming.origin);
  out.set("access-control-expose-headers", "Content-Length, Content-Range, Accept-Ranges");
  out.set("vary", "Origin");
  return new Response(request.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers: out });
};

export const config = { path: "/api/hls" };
