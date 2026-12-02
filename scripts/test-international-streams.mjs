// Checks the curated international free streams through the deployed Netlify gateway.
// Run: node scripts/test-international-streams.mjs
const BASE = process.env.STREAMBOX_URL || 'https://movies2026564.netlify.app';
const channels = [
  ['France 24 English', 'https://live.france24.com/hls/live/2037218/F24_EN_HI_HLS/master_5000.m3u8'],
  ['DW English', 'https://dwamdstream102.akamaized.net/hls/live/2015525/dwstream102/index.m3u8'],
  ['Al Jazeera English', 'https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8'],
  ['Euronews English', 'https://cdn-euronews.akamaized.net/live/eds/euronews-en/25002/index.m3u8'],
  ['NHK World-Japan', 'https://media-tyo.hls.nhkworld.jp/hls/w/live/master.m3u8'],
  ['Bloomberg Television', 'https://www.bloomberg.com/media-manifest/streams/us.m3u8'],
  ['Africanews English', 'https://cdn-euronews.akamaized.net/live/eds/africanews-en/25049/index.m3u8'],
];
const timeout = ms => AbortSignal.timeout(ms);
const viaGateway = url => BASE.replace(/\/$/, '') + '/api/hls?u=' + encodeURIComponent(url);
async function manifest(url) {
  const res = await fetch(viaGateway(url), { signal: timeout(15000), headers: { Accept: '*/*' } });
  if (!res.ok) throw new Error('gateway manifest HTTP ' + res.status);
  const body = await res.text();
  if (!body.trimStart().startsWith('#EXTM3U')) throw new Error('response is not an HLS manifest');
  return { body, url: res.url };
}
async function check(name, url) {
  try {
    let current = url;
    let parsed = await manifest(current);
    let lines = parsed.body.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'));
    if (!lines.length) throw new Error('manifest has no media or child playlist URI');
    let child = new URL(lines[0], parsed.url).href;
    const proxiedChild = new URL(child);
    const originalChild = proxiedChild.searchParams.get('u') || child;
    if (new URL(originalChild).pathname.toLowerCase().includes('.m3u8')) {
      parsed = await manifest(child);
      lines = parsed.body.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'));
      if (!lines.length) throw new Error('child manifest has no media URI');
      child = new URL(lines[0], parsed.url).href;
    }
    const seg = await fetch(child, { signal: timeout(15000), headers: { Range: 'bytes=0-1023', Accept: '*/*' } });
    if (!seg.ok && seg.status !== 206) throw new Error('first media segment HTTP ' + seg.status);
    const bytes = new Uint8Array(await seg.arrayBuffer());
    if (!bytes.length) throw new Error('first media segment was empty');
    return { name, ok: true, segmentStatus: seg.status, bytes: bytes.length };
  } catch (e) {
    return { name, ok: false, error: String(e.message || e) };
  }
}
const health = await fetch(BASE.replace(/\/$/, '') + '/api/hls?health=1', { signal: timeout(10000) });
if (!health.ok || (await health.text()).trim() !== 'ok') throw new Error('Netlify HLS gateway health check failed: HTTP ' + health.status);
console.log('Gateway health: OK');
const results = [];
for (const [name, url] of channels) results.push(await check(name, url));
for (const r of results) console.log(r.ok ? 'PASS ' + r.name + ' — segment HTTP ' + r.segmentStatus + ', ' + r.bytes + ' bytes' : 'FAIL ' + r.name + ' — ' + r.error);
console.log(results.filter(r => r.ok).length + '/' + results.length + ' streams passed playlist + segment checks');
if (results.some(r => !r.ok)) process.exitCode = 1;
