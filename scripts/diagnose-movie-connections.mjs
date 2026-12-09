#!/usr/bin/env node
// StreamBox movie/Streaming connection diagnostics.
// Usage: node scripts/diagnose-movie-connections.mjs https://your-site.netlify.app
const base = (process.argv[2] || process.env.STREAMBOX_URL || 'https://movies2026564.netlify.app').replace(/\/$/, '');
const probes = [
  { name: 'Movies bundled catalogue', url: base + '/data/movies.json', expected: [200], check: data => Array.isArray(data?.collections) },
  { name: 'Movies server API', url: base + '/api/movies?category=popular&page=1', expected: [200], check: data => Array.isArray(data?.movies) },
  { name: 'Streaming TMDB proxy', url: base + '/api/tmdb?path=movie/popular&page=1', expected: [200], check: data => Array.isArray(data?.results) },
  { name: 'Streaming anime API', url: 'https://anime.vidy.st/api', expected: [200], check: data => !!data && typeof data === 'object' },
  { name: 'Streaming 4K library API', url: 'https://api.wecollege.net/4k-library?page=1', expected: [200], check: data => !!data && typeof data === 'object' },
  { name: 'Curated list GitHub API', url: 'https://api.github.com/repos/kiduyu-klaus/KiduyuTv_final/commits?per_page=1', expected: [200], check: data => Array.isArray(data) && !!data[0]?.sha },
];
async function probe(item) {
  const started = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(item.url, { signal: controller.signal, headers: { accept: 'application/json', 'user-agent': 'StreamBox-Connection-Diagnostic/1.0' } });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let data = null, parseError = '';
    try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch (error) { parseError = error.message; }
    const ms = Math.round(performance.now() - started);
    const valid = item.check ? item.check(data) : true;
    return {
      endpoint: item.name, status: response.status, expected: item.expected.includes(response.status),
      latency_ms: ms, payload_bytes: bytes.byteLength, content_type: response.headers.get('content-type') || '',
      cors_header: response.headers.get('access-control-allow-origin') || '(not exposed / not set)',
      json_valid: !parseError, response_shape_valid: valid,
      result: response.ok && valid ? 'PASS' : 'FAIL',
      error: !response.ok ? (data?.error || response.statusText) : parseError || (!valid ? 'Unexpected JSON response shape' : ''),
    };
  } catch (error) {
    return { endpoint: item.name, result: 'FAIL', latency_ms: Math.round(performance.now() - started),
      error: error.name === 'AbortError' ? 'Timed out after 12 seconds' : error.message };
  } finally { clearTimeout(timer); }
}
console.log('StreamBox connection diagnostics');
console.log('Site:', base);
console.log('Started:', new Date().toISOString());
const results = await Promise.all(probes.map(probe));
for (const result of results) {
  console.log('\n' + result.result + ' — ' + result.endpoint);
  console.log(JSON.stringify(result, null, 2));
}
const failures = results.filter(result => result.result !== 'PASS');
console.log('\nSummary:', results.length - failures.length, '/', results.length, 'passed');
if (failures.length) process.exitCode = 1;
console.log('Note: Node diagnostics measure reachability and payloads, not browser CORS enforcement. Use the browser DevTools Network/Console tabs to confirm any CORS errors on the deployed site.');
