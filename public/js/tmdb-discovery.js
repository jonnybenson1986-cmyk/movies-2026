/* TMDB-powered discovery catalogue. Keeps the existing curated collections and playback cards intact. */
(() => {
  'use strict';
  const KEY = 'sb:tmdb-discovery-v1', TTL = 15 * 60 * 1000, CATEGORY = 'popular';
  let movies = [], page = 0, totalPages = 1, loading = false, error = '';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function readCache() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved?.category === CATEGORY && Date.now() - saved.savedAt < TTL && Array.isArray(saved.movies)) {
        movies = saved.movies;
        page = Number(saved.page) || 0;
        totalPages = Number(saved.totalPages) || 1;
      }
    } catch { /* Local storage is optional. */ }
  }
  function saveCache() {
    try { localStorage.setItem(KEY, JSON.stringify({ category: CATEGORY, savedAt: Date.now(), page, totalPages, movies })); }
    catch { /* The catalogue remains available for this session. */ }
  }
  async function loadMore() {
    if (loading || page >= totalPages) return;
    loading = true; error = '';
    try {
      const next = page + 1;
      const response = await fetch('/api/movies?category=' + CATEGORY + '&page=' + next, {
        credentials: 'same-origin', headers: { accept: 'application/json' },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const retry = response.headers.get('retry-after');
        throw new Error(response.status === 429
          ? 'TMDB is busy. Try again in ' + (retry || 'a minute') + ' seconds.'
          : body.error || 'More movies could not be loaded right now.');
      }
      const data = await response.json();
      if (!Array.isArray(data.movies) || !Number.isInteger(data.page)) throw new Error('The movie service returned an invalid response.');
      const known = new Set(movies.map(m => m.id));
      for (const raw of data.movies) {
        const normalized = window.StreamBoxMovieCatalog.normalizeMovie({ ...raw, voteAverage: raw.vote });
        if (!normalized || known.has(normalized.id)) continue;
        known.add(normalized.id);
        movies.push({ ...normalized, source: 'TMDB', posterUrl: raw.posterUrl || '', genres: Array.isArray(raw.genres) ? raw.genres : [], key: 'm:' + normalized.id, type: 'movie', cat: 'Movies', collection: 'Discover Movies', url: window.StreamBoxMovies.url(normalized) });
      }
      page = data.page;
      totalPages = Math.max(page, Math.min(500, Number(data.totalPages) || page));
      saveCache();
    } catch (e) {
      error = e?.message || 'More movies could not be loaded.';
    } finally {
      loading = false;
      window.dispatchEvent(new CustomEvent('streambox-movies-updated', { detail: { reason: 'tmdb-discovery' } }));
    }
  }
  const allDescriptor = Object.getOwnPropertyDescriptor(window.StreamBoxMovies, 'all');
  const originalCard = window.StreamBoxMovies.card;
  window.StreamBoxMovies.card = function(movie) {
    const html = originalCard(movie);
    return movie.posterUrl
      ? html.replace('<span class="art"', '<span class="art has-art"').replace('<span class="badge">', '<img class="art-img" alt="" loading="lazy" decoding="async" src="' + esc(movie.posterUrl) + '"><span class="badge">')
      : html;
  };
  const originalDetail = window.StreamBoxMovies.detail;
  window.StreamBoxMovies.detail = function(movie, saved) {
    const html = originalDetail(movie, saved);
    return Array.isArray(movie.genres) && movie.genres.length
      ? html.replace('<p class="movie-note">', '<p class="movie-genres">Genres: ' + esc(movie.genres.join(', ')) + '</p><p class="movie-note">') : html;
  };
  Object.defineProperty(window.StreamBoxMovies, 'all', {
    configurable: true,
    get() { return [...(allDescriptor?.get ? allDescriptor.get.call(window.StreamBoxMovies) : []), ...movies]; },
  });
  const originalRender = window.StreamBoxMovies.render;
  function renderCurrent() {
    const hash = location.hash.replace(/^#movies\/?/, '');
    const view = document.getElementById('view');
    if (view && location.hash.startsWith('#movies')) render(view, hash || undefined);
  }
  function render(view, id) {
    if (id === 'tmdb') {
      const more = page < totalPages
        ? '<button class="btn btn-more" type="button" data-tmdb-more ' + (loading ? 'disabled' : '') + '>' + (loading ? 'Loading…' : 'Load more movies') + '</button>'
        : '<p class="meta-line">You’ve reached the end of this list.</p>';
      view.innerHTML = '<div class="page"><div class="page-head"><h1>Discover Movies</h1><span class="count">' + movies.length + ' movies</span><a class="btn btn-more page-btn" href="#movies">All collections</a></div>' +
        '<div class="grid poster-grid movie-grid">' + movies.map(m => window.StreamBoxMovies.card({ ...m, key: 'm:' + m.id, type: 'movie', cat: 'Movies', collection: 'Discover Movies', url: window.StreamBoxMovies.url(m) })).join('') + '</div>' +
        (error ? '<p class="empty" role="status">' + esc(error) + '</p>' : '') + '<div class="page-actions">' + more + '</div></div>';
      return;
    }
    originalRender(view, id);
    if (!id && view.querySelector('.rows')) {
      const rows = view.querySelector('.rows');
      rows.insertAdjacentHTML('beforeend', '<section class="row"><div class="row-head"><h2>Discover Movies</h2><a class="see-all" href="#movies/tmdb">Browse all ›</a></div>' +
        '<div class="row-track-wrap"><div class="row-track">' + movies.slice(0, 40).map(m => window.StreamBoxMovies.card({ ...m, key: 'm:' + m.id, type: 'movie', cat: 'Movies', collection: 'Discover Movies' })).join('') + '</div></div></section>');
    }
  }
  window.StreamBoxMovies.render = render;
  document.addEventListener('click', event => {
    const button = event.target?.closest?.('[data-tmdb-more]');
    if (button) { event.preventDefault(); loadMore(); }
  });
  readCache();
  window.StreamBoxMovies.ready.then(() => {
    if (!movies.length) loadMore();
    else renderCurrent();
  });
  window.StreamBoxTMDBDiscovery = { loadMore, get movies() { return movies.slice(); }, get status() { return { page, totalPages, loading, error }; } };
})();
