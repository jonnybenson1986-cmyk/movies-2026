import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/movies.mjs';

const request = (query = '') => new Request('https://streambox.test/api/movies' + query);

test('TMDB discovery validates category and page before making a request', async () => {
  let calls = 0;
  const handler = createHandler(async () => { calls++; return new Response('{}'); }, () => 'test-key');
  assert.equal((await handler(request('?category=tv&page=1'))).status, 400);
  assert.equal((await handler(request('?category=popular&page=0'))).status, 400);
  assert.equal((await handler(request('?category=popular&page=501'))).status, 400);
  assert.equal(calls, 0);
});

test('TMDB discovery requires a server-side key', async () => {
  const handler = createHandler(async () => { throw new Error('must not fetch'); }, () => '');
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /TMDB_API_KEY/);
});

test('TMDB results map into StreamBox movie fields and omit missing posters safely', async () => {
  let requested;
  const handler = createHandler(async url => {
    requested = new URL(url);
    return Response.json({ page: 2, total_pages: 12, results: [
      { id: 42, title: 'Example Film', overview: 'A synopsis', release_date: '2024-06-01', genre_ids: [28, 878], poster_path: '/poster.jpg', vote_average: 7.86, adult: false },
      { id: 43, title: 'No Poster', overview: '', release_date: '', genre_ids: [], poster_path: null, vote_average: 0, adult: false },
      { id: 44, title: 'Adult', adult: true },
    ] });
  }, () => 'secret-key');
  const response = await handler(request('?category=popular&page=2'));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(requested.searchParams.get('api_key'), 'secret-key');
  assert.equal(requested.searchParams.get('page'), '2');
  assert.equal(requested.searchParams.get('language'), 'en-AU');
  assert.equal(body.category, 'popular');
  assert.equal(body.page, 2);
  assert.equal(body.totalPages, 12);
  assert.deepEqual(body.movies[0], {
    id: 42, name: 'Example Film', overview: 'A synopsis', year: '2024', releaseDate: '2024-06-01',
    genres: ['Action', 'Science Fiction'], posterUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg', vote: 7.9, source: 'TMDB',
  });
  assert.equal(body.movies[1].posterUrl, '');
  assert.equal(body.movies.length, 2);
  assert.match(response.headers.get('cache-control'), /max-age=900/);
});

test('Australian and genre shelves use their intended TMDB discover filters', async () => {
  const requested = [];
  const handler = createHandler(async url => {
    requested.push(new URL(url));
    return Response.json({ page: 1, total_pages: 1, results: [] });
  }, () => 'test-key');
  const au = await handler(request('?category=australian&page=1'));
  const horror = await handler(request('?category=horror&page=1'));
  assert.equal(au.status, 200);
  assert.equal(horror.status, 200);
  assert.equal(requested[0].pathname, '/3/discover/movie');
  assert.equal(requested[0].searchParams.get('with_origin_country'), 'AU');
  assert.equal(requested[1].searchParams.get('with_genres'), '27');
});

test('TMDB rate limits return 429 and Retry-After without caching the error', async () => {
  const handler = createHandler(async () => new Response('{}', { status: 429, headers: { 'retry-after': '30' } }), () => 'test-key');
  const response = await handler(request());
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '30');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
