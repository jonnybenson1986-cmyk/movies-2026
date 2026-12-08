// Server-side TMDB movie catalogues. The API key remains on Netlify.
// GET /api/movies?category=australian&page=1
const BASE = 'https://api.themoviedb.org/3/';
const CATEGORIES = {
  popular: { path: 'movie/popular', title: 'Popular Movies' },
  now_playing: { path: 'movie/now_playing', title: 'Now Playing in Cinemas', params: { region: 'AU' } },
  upcoming: { path: 'movie/upcoming', title: 'Coming Soon', params: { region: 'AU' } },
  top_rated: { path: 'movie/top_rated', title: 'Top Rated Movies' },
  australian: { path: 'discover/movie', title: 'Australian Movies', params: { with_origin_country: 'AU', sort_by: 'popularity.desc' } },
  british: { path: 'discover/movie', title: 'British Cinema', params: { with_origin_country: 'GB', sort_by: 'popularity.desc' } },
  action: { path: 'discover/movie', title: 'Action & Adventure', params: { with_genres: '28,12', sort_by: 'popularity.desc' } },
  comedy: { path: 'discover/movie', title: 'Comedy Movies', params: { with_genres: '35', sort_by: 'popularity.desc' } },
  horror: { path: 'discover/movie', title: 'Horror Movies', params: { with_genres: '27', sort_by: 'popularity.desc' } },
  science_fiction: { path: 'discover/movie', title: 'Science Fiction & Fantasy', params: { with_genres: '878,14', sort_by: 'popularity.desc' } },
  documentary: { path: 'discover/movie', title: 'Documentary Movies', params: { with_genres: '99', sort_by: 'popularity.desc' } },
  animation: { path: 'discover/movie', title: 'Animation Movies', params: { with_genres: '16', sort_by: 'popularity.desc' } },
  family: { path: 'discover/movie', title: 'Family Movies', params: { with_genres: '10751', sort_by: 'popularity.desc' } },
  classics: { path: 'discover/movie', title: 'Classic Cinema', params: { 'release_date.lte': '1990-01-01', 'vote_count.gte': '100', sort_by: 'vote_average.desc' } },
};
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
    const definition = CATEGORIES[category];
    if (!definition) return json({ error: 'Unsupported movie category.' }, 400);
    if (!Number.isInteger(page) || page < 1 || page > 500) return json({ error: 'Page must be between 1 and 500.' }, 400);
    const key = apiKey();
    if (!key) return json({ error: 'TMDB_API_KEY is not configured on the server.' }, 503, { 'cache-control': 'no-store' });

    try {
      const endpoint = new URL(definition.path, BASE);
      endpoint.searchParams.set('api_key', key);
      endpoint.searchParams.set('language', 'en-AU');
      endpoint.searchParams.set('page', String(page));
      endpoint.searchParams.set('include_adult', 'false');
      endpoint.searchParams.set('include_video', 'false');
      for (const [name, value] of Object.entries(definition.params || {})) endpoint.searchParams.set(name, value);
      const response = await fetcher(endpoint, { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json' } });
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
        releaseDate: typeof m.release_date === 'string' ? m.release_date : '',
        genres: (Array.isArray(m.genre_ids) ? m.genre_ids : []).map(id => GENRES[id]).filter(Boolean),
        posterUrl: m.poster_path ? 'https://image.tmdb.org/t/p/w500' + m.poster_path : '',
        vote: Math.round(Math.max(0, Math.min(10, Number(m.vote_average) || 0)) * 10) / 10,
        source: 'TMDB',
      }));
      return json({ category, title: definition.title, page: data.page || page, totalPages: Math.min(500, Number(data.total_pages) || 1), movies }, 200, {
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
