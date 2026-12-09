import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/tmdb.mjs';

test('TMDB proxy rejects paths outside its allowlist', async () => {
  const handler = createHandler(async () => { throw new Error('fetch should not run'); }, () => 'server-key');
  const response = await handler(new Request('https://example.test/api/tmdb?path=configuration'));
  assert.equal(response.status, 400);
});

test('TMDB proxy reports missing server credentials without leaking them', async () => {
  const handler = createHandler(async () => { throw new Error('fetch should not run'); }, () => '');
  const response = await handler(new Request('https://example.test/api/tmdb?path=movie/popular'));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /not configured/);
});

test('TMDB proxy forwards allowlisted requests and caches successful JSON', async () => {
  let requested;
  const handler = createHandler(async (url, options) => {
    requested = { url: String(url), options };
    return new Response(JSON.stringify({ page: 1, results: [{ id: 123, title: 'Test movie' }] }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }, () => 'server-key');
  const response = await handler(new Request('https://example.test/api/tmdb?path=movie/popular&page=1'));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).results[0], { id: 123, title: 'Test movie' });
  assert.match(requested.url, /api_key=server-key/);
  assert.match(requested.url, /page=1/);
  assert.equal(requested.options.signal instanceof AbortSignal, true);
  assert.match(response.headers.get('cache-control'), /max-age=300/);
});

test('TMDB proxy rejects non-GET methods', async () => {
  const handler = createHandler(async () => { throw new Error('fetch should not run'); }, () => 'server-key');
  const response = await handler(new Request('https://example.test/api/tmdb?path=movie/popular', { method: 'POST' }));
  assert.equal(response.status, 405);
});
