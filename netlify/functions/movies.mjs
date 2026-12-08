// Server-side TMDB discovery endpoint. Configure TMDB_API_KEY in Netlify site environment variables.
// GET /api/movies?category=popular&page=1
const BASE = 'https://api.themoviedb.org/3/movie/';
const CATEGORIES = new Set(['popular', 'top_rated', 'now_playing', 'upcoming']);
const GENRES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History',
  27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science Fiction',
  10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western',
};
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
});

export function createHandler(fetcher = fetch, apiKey = () => process.env.TMDB_API_KEY) {
  return async request => {
    const url = new URL(request.url);
    const category = url.searchParams.get('category') || 'popular';
    const page = Number(url.searchParams.get('page') || 1);
    if (!CATEGORIES.has(category)) return json({ error: 'Unsupported movie category.' }, 400);
    if (!Number.isInteger(page) || page < 1 || page > 500) return json({ error: 'Page must be between 1 and 500.' }, 400);
    const key = apiKey();
    if (!key) return json({ error: 'TMDB_API_KEY is not configured on the server.' }, 503, { 'cache-control': 'no-store' });

    try {
      const endpoint = new URL(category, BASE);
      endpoint.searchParams.set('api_key', key);
      endpoint.searchParams.set('language', 'en-AU');
      endpoint.searchParams.set('page', String(page));
      endpoint.searchParams.set('include_adult', 'false');
      const response = await fetcher(endpoint, { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
      if (response.status === 429) {
        return json({ error: 'TMDB rate limit reached. Please try again shortly.' }, 429, {
          'cache-control': 'no-store', 'retry-after': response.headers.get('retry-after') || '60',
        });
      }
      if (!response.ok) return json({ error: response.status === 401 ? 'TMDB rejected the API key.' : 'Movie catalogue is temporarily unavailable.' },
        response.status === 401 ? 502 : response.status >= 500 ? 502 : response.status, { 'cache-control': 'no-store' });
      const data = await response.json();
      if (!Array.isArray(data.results)) throw new Error('Invalid TMDB response');
      const movies = data.results.filter(m => Number.isSafeInteger(m.id) && m.id > 0 && !m.adult && m.title).map(m => ({
        id: m.id,
        name: String(m.title).slice(0, 300),
        overview: typeof m.overview === 'string' ? m.overview.slice(0, 4000) : '',
        year: /^\\d{4}/.test(m.release_date || '') ? m.release_date.slice(0, 4) : '',
        releaseDate: m.release_date || '',
        genres: (Array.isArray(m.genre_ids) ? m.genre_ids : []).map(id => GENRES[id]).filter(Boolean),
        posterUrl: m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : '',
        vote: Math.round(Math.max(0, Math.min(10, Number(m.vote_average) || 0)) * 10) / 10,
        source: 'TMDB',
      }));
      return json({ page: data.page || page, totalPages: Math.min(500, Number(data.total_pages) || 1), movies }, 200, {
        'cache-control': 'public, max-age=900, stale-while-revalidate=3600',
        'netlify-cdn-cache-control': 'public, durable, s-maxage=3600, stale-while-revalidate=7200',
      });
    } catch {
      return json({ error: 'Could not reach the movie catalogue. Your saved catalogue is unchanged.' }, 502, { 'cache-control': 'no-store' });
    }
  };
}

export default function movies(request) { return createHandler()(request); }
export const config = { path: '/api/movies' };
