// Same-origin TMDB proxy for artwork and the Streaming catalogue.
// The TMDB key stays in Netlify environment variables, never in browser JavaScript.
const BASE = 'https://api.themoviedb.org/3/';
const ALLOWED = [
  /^movie\/(?:popular|now_playing|upcoming|top_rated|\d+)$/,
  /^tv\/(?:popular|top_rated|on_the_air|airing_today|\d+)$/,
  /^search\/(?:movie|tv)$/,
  /^discover\/(?:movie|tv)$/,
  /^genre\/(?:movie|tv)\/list$/,
];
const ALLOWED_PARAMS = new Set([
  'language', 'page', 'query', 'include_adult', 'include_video', 'sort_by',
  'with_genres', 'with_origin_country', 'region', 'vote_count.gte',
  'primary_release_date.gte', 'primary_release_date.lte', 'first_air_date.gte',
  'first_air_date.lte', 'release_date.lte', 'with_watch_providers',
  'watch_region', 'with_watch_monetization_types',
]);
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
});

export function createHandler(fetcher = fetch, apiKey = () => process.env.TMDB_API_KEY) {
  return async request => {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json({ error: 'GET requests only.' }, 405);
    const path = String(url.searchParams.get('path') || '').replace(/^\/+|\/+$/g, '');
    if (!ALLOWED.some(pattern => pattern.test(path))) return json({ error: 'TMDB endpoint is not allowed.' }, 400);
    const key = apiKey();
    if (!key) return json({ error: 'TMDB_API_KEY is not configured on the server.' }, 503, { 'cache-control': 'no-store' });

    try {
      const endpoint = new URL(path, BASE);
      endpoint.searchParams.set('api_key', key);
      endpoint.searchParams.set('language', 'en-AU');
      for (const [name, value] of url.searchParams) {
        if (name !== 'path' && ALLOWED_PARAMS.has(name)) endpoint.searchParams.set(name, value.slice(0, 200));
      }
      const response = await fetcher(endpoint, { signal: AbortSignal.timeout(9000), headers: { accept: 'application/json' } });
      if (response.status === 429) return json({ error: 'TMDB rate limit reached. Try again shortly.' }, 429, {
        'cache-control': 'no-store', 'retry-after': response.headers.get('retry-after') || '60',
      });
      if (!response.ok) return json({ error: response.status === 401 ? 'TMDB rejected the server API key.' : 'TMDB is temporarily unavailable.' },
        response.status === 401 ? 502 : response.status >= 500 ? 502 : response.status, { 'cache-control': 'no-store' });
      const data = await response.json();
      return json(data, 200, {
        'cache-control': 'public, max-age=300, stale-while-revalidate=1800',
        'netlify-cdn-cache-control': 'public, durable, s-maxage=900, stale-while-revalidate=3600',
      });
    } catch {
      return json({ error: 'Could not reach TMDB. Please try again.' }, 502, { 'cache-control': 'no-store' });
    }
  };
}

export default function tmdb(request) { return createHandler()(request); }
export const config = { path: '/api/tmdb' };
