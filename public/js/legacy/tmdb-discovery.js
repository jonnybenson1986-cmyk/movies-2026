/* Generated from js/tmdb-discovery.js (sha 01a35185de11220f) by scripts/build-legacy-js.mjs for older TV browsers. Do not edit. */
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
/* Multi-shelf TMDB movie discovery. Keeps the curated catalogue, existing cards and playback actions intact. */
(() => {
    'use strict';
    const TTL = 15 * 60 * 1000;
    const CATALOGUES = [
        ['popular', 'Popular Movies'],
        ['now_playing', 'Now Playing in Cinemas'],
        ['upcoming', 'Coming Soon'],
        ['top_rated', 'Top Rated Movies'],
        ['australian', 'Australian Movies'],
        ['british', 'British Cinema'],
        ['action', 'Action & Adventure'],
        ['comedy', 'Comedy Movies'],
        ['horror', 'Horror Movies'],
        ['science_fiction', 'Science Fiction & Fantasy'],
        ['documentary', 'Documentary Movies'],
        ['animation', 'Animation Movies'],
        ['family', 'Family Movies'],
        ['classics', 'Classic Cinema'],
    ];
    const state = new Map(CATALOGUES.map(([id, title]) => [id, {
            id, title, movies: [], page: 0, totalPages: 1, loading: false, error: '', loaded: false,
        }]));
    const esc = s => String(s !== null && s !== void 0 ? s : '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const cacheKey = id => 'sb:tmdb-catalogue-v2:' + id;
    function readCache() {
        for (const [id] of CATALOGUES) {
            try {
                const saved = JSON.parse(localStorage.getItem(cacheKey(id)) || 'null');
                const c = state.get(id);
                if ((saved === null || saved === void 0 ? void 0 : saved.version) === 1 && Date.now() - saved.savedAt < TTL && Array.isArray(saved.movies)) {
                    c.movies = saved.movies.filter(m => Number.isSafeInteger(m.id) && typeof m.name === 'string');
                    c.page = Math.max(0, Number(saved.page) || 0);
                    c.totalPages = Math.max(1, Number(saved.totalPages) || 1);
                    c.loaded = c.movies.length > 0;
                }
            }
            catch ( /* Local storage is optional. */_a) { /* Local storage is optional. */ }
        }
    }
    function saveCache(c) {
        try {
            localStorage.setItem(cacheKey(c.id), JSON.stringify({
                version: 1, savedAt: Date.now(), page: c.page, totalPages: c.totalPages, movies: c.movies,
            }));
        }
        catch ( /* The catalogue remains available for this session. */_a) { /* The catalogue remains available for this session. */ }
    }
    function normalized(raw, collection) {
        const m = window.StreamBoxMovieCatalog.normalizeMovie(Object.assign(Object.assign({}, raw), { voteAverage: raw.vote }));
        if (!m)
            return null;
        return Object.assign(Object.assign({}, m), { source: 'TMDB', posterUrl: raw.posterUrl || '', genres: Array.isArray(raw.genres) ? raw.genres : [], key: 'm:' + m.id, type: 'movie', cat: 'Movies', collection, url: window.StreamBoxMovies.url(m) });
    }
    function loadMore(id) {
        return __awaiter(this, void 0, void 0, function* () {
            const c = state.get(id);
            if (!c || c.loading || c.page >= c.totalPages)
                return;
            c.loading = true;
            c.error = '';
            try {
                const next = c.page + 1;
                const response = yield fetch('/api/movies?category=' + encodeURIComponent(id) + '&page=' + next, {
                    credentials: 'same-origin', headers: { accept: 'application/json' },
                });
                if (!response.ok) {
                    const body = yield response.json().catch(() => ({}));
                    const retry = response.headers.get('retry-after');
                    throw new Error(response.status === 429
                        ? 'TMDB is busy. Try again in ' + (retry || 'a minute') + ' seconds.'
                        : body.error || 'Movies could not be loaded right now.');
                }
                const data = yield response.json();
                if (!Array.isArray(data.movies) || !Number.isInteger(data.page))
                    throw new Error('The movie service returned an invalid response.');
                const known = new Set(c.movies.map(m => m.id));
                for (const raw of data.movies) {
                    const m = normalized(raw, c.title);
                    if (!m || known.has(m.id))
                        continue;
                    known.add(m.id);
                    c.movies.push(m);
                }
                c.page = data.page;
                c.totalPages = Math.max(c.page, Math.min(500, Number(data.totalPages) || c.page));
                c.loaded = true;
                saveCache(c);
            }
            catch (e) {
                c.error = (e === null || e === void 0 ? void 0 : e.message) || 'Movies could not be loaded.';
            }
            finally {
                c.loading = false;
                window.dispatchEvent(new CustomEvent('streambox-movies-updated', { detail: { reason: 'tmdb-' + id } }));
                renderCurrent();
            }
        });
    }
    const allDescriptor = Object.getOwnPropertyDescriptor(window.StreamBoxMovies, 'all');
    const originalDetail = window.StreamBoxMovies.detail;
    window.StreamBoxMovies.detail = function (movie, saved) {
        const html = originalDetail(movie, saved);
        return Array.isArray(movie.genres) && movie.genres.length
            ? html.replace('<p class="movie-note">', '<p class="movie-genres">Genres: ' + esc(movie.genres.join(', ')) + '</p><p class="movie-note">')
            : html;
    };
    Object.defineProperty(window.StreamBoxMovies, 'all', {
        configurable: true,
        get() {
            const base = (allDescriptor === null || allDescriptor === void 0 ? void 0 : allDescriptor.get) ? allDescriptor.get.call(window.StreamBoxMovies) : [];
            const combined = [...base, ...[...state.values()].flatMap(c => c.movies)];
            const unique = new Map();
            for (const movie of combined)
                if (!unique.has(movie.id))
                    unique.set(movie.id, movie);
            return [...unique.values()];
        },
    });
    const originalRender = window.StreamBoxMovies.render;
    const moreButton = c => c.page < c.totalPages
        ? '<button class="btn btn-more" type="button" data-tmdb-more="' + esc(c.id) + '"' + (c.loading ? ' disabled' : '') + '>' + (c.loading ? 'Loading…' : 'Load more movies') + '</button>'
        : '<p class="meta-line">You’ve reached the end of this list.</p>';
    function collectionPage(view, c) {
        view.innerHTML = '<div class="page"><div class="page-head"><h1>' + esc(c.title) + '</h1><span class="count">' + c.movies.length + ' movies</span><a class="btn btn-more page-btn" href="#movies">All collections</a></div>' +
            '<div class="grid poster-grid movie-grid">' + c.movies.map(m => window.StreamBoxMovies.card(m)).join('') + '</div>' +
            (c.error ? '<p class="empty" role="status">' + esc(c.error) + '</p>' : '') +
            '<div class="page-actions">' + moreButton(c) + '</div></div>';
    }
    function render(view, id) {
        if (id === 'tmdb')
            id = 'discover/popular'; // keep the previous route working
        if (id === null || id === void 0 ? void 0 : id.startsWith('discover/')) {
            const c = state.get(id.slice('discover/'.length));
            if (c) {
                collectionPage(view, c);
                return;
            }
        }
        originalRender(view, id);
        if (!id && view.querySelector('.rows')) {
            const rows = view.querySelector('.rows');
            const shelves = CATALOGUES.map(([key, title]) => {
                const c = state.get(key);
                return '<section class="row tmdb-catalogue-row"><div class="row-head"><h2>' + esc(title) + '</h2><a class="see-all" href="#movies/discover/' + key + '">See all ›</a></div>' +
                    '<div class="row-track-wrap"><div class="row-track">' + c.movies.slice(0, 24).map(m => window.StreamBoxMovies.card(m)).join('') +
                    (c.movies.length ? '' : '<p class="meta-line">' + (c.error ? esc(c.error) : 'Loading movies…') + '</p>') + '</div></div></section>';
            }).join('');
            rows.insertAdjacentHTML('beforeend', shelves);
        }
    }
    function renderCurrent() {
        const hash = location.hash.replace(/^#movies\/?/, '');
        const view = document.getElementById('view');
        if (view && location.hash.startsWith('#movies'))
            render(view, hash || undefined);
    }
    window.StreamBoxMovies.render = render;
    document.addEventListener('click', event => {
        var _a, _b;
        const button = (_b = (_a = event.target) === null || _a === void 0 ? void 0 : _a.closest) === null || _b === void 0 ? void 0 : _b.call(_a, '[data-tmdb-more]');
        if (!button)
            return;
        event.preventDefault();
        loadMore(button.getAttribute('data-tmdb-more'));
    });
    readCache();
    window.StreamBoxMovies.ready.then(() => {
        // Cached catalogues appear immediately; fresh first pages are loaded for every shelf.
        const empty = CATALOGUES.filter(([id]) => !state.get(id).loaded);
        empty.forEach(([id]) => loadMore(id));
        renderCurrent();
    });
    window.StreamBoxTMDBDiscovery = {
        loadMore,
        get catalogues() { return CATALOGUES.map(([id]) => (Object.assign(Object.assign({}, state.get(id)), { movies: state.get(id).movies.slice() }))); },
        get movies() { return [...state.values()].flatMap(c => c.movies); },
        get status() { return Object.fromEntries([...state].map(([id, c]) => [id, { page: c.page, totalPages: c.totalPages, loading: c.loading, error: c.error }])); },
    };
})();
