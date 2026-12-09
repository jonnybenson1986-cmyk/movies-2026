/* Streaming catalog, rendered with StreamBox controls and no upstream page scripts. */
(() => {
  'use strict';
  const DB = 'https://db.wecollege.net/3';
  const ANIME = 'https://anime.vidy.st/api';
  const LIBRARY = 'https://api.wecollege.net/4k-library';
  const cache = new Map();
  const inFlight = new Map();
  const entries = new Map();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kinds = { movie: 'Movies', tv: 'TV Shows', anime: 'Anime', '4k': '4K Library' };
  let version = 0, browseState = null, detailState = null, hooks = null;
  let protectedPlayback = false, probe = null;
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.type !== 'streambox-protection-ready' || !probe || e.data.nonce !== probe.nonce || !Array.isArray(e.data.capabilities) || !e.data.capabilities.includes('movie-fallback')) return;
    clearTimeout(probe.timer);
    probe.resolve(true);
    probe = null;
    protectedPlayback = true;
    const status = document.getElementById('movyProtection');
    if (status) status.textContent = 'Playback protection active';
    document.querySelectorAll('[data-movy-play]').forEach(b => { b.disabled = false; });
  });
  function checkProtection() {
    if (probe) { clearTimeout(probe.timer); probe.resolve(false); }
    protectedPlayback = false;
    const touchPlayback = window.matchMedia && window.matchMedia('(pointer: coarse)').matches || /iPad|iPhone|iPod/.test(navigator.userAgent);
    document.querySelectorAll('[data-movy-play]').forEach(b => { b.disabled = !touchPlayback; });
    if (touchPlayback) {
      const status = document.getElementById('movyProtection');
      if (status) status.textContent = 'Tap an episode to play in the Browser box.';
      return Promise.resolve(false);
    }
    return new Promise(resolve => {
      const nonce = crypto.randomUUID();
      probe = { nonce, resolve, timer: setTimeout(() => {
        probe = null;
        const status = document.getElementById('movyProtection');
        if (status) status.textContent = 'Install or update the StreamBox playback helper (v1.1+) to enable Play.';
        resolve(false);
      }, 1500) };
      document.dispatchEvent(new CustomEvent('streambox-protection-check', { detail: nonce }));
    });
  }
  function playerUrl(record, season = 1, episode = 1) {
    if (!validId(record.mediaType, record.id)) throw new Error('Unsupported embed');
    if (!Number.isInteger(season) || season < 0 || !Number.isInteger(episode) || episode < 1) throw new Error('Invalid episode');
    const id = record.mediaType === 'anime' ? record.embedId : record.id;
    if (!/^[1-9]\d{0,9}$/.test(String(id))) throw new Error('Playback unavailable');
    const base = 'https://www.vidy.st/' + record.mediaType + '/' + id;
    return base + (record.mediaType === 'tv' ? '/' + season + '/' + episode : record.mediaType === 'anime' ? '/' + episode : '') + '?color=E50914&autoplay=true';
  }

  async function request(url) {
    const cached = cache.get(url);
    if (cached && cached.until > Date.now()) return cached.data;
    if (inFlight.has(url)) return inFlight.get(url);
    const task = (async () => {
      let lastError;
      for (let attempt = 0; attempt < 2; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
          let data;
          if (url.startsWith(DB + '/')) {
            const parsed = new URL(url);
            const path = parsed.pathname.replace(/^\/3\/?/, '');
            if (!window.StreamBoxArt?.request) throw new Error('TMDB catalogue client unavailable');
            data = await window.StreamBoxArt.request(path, parsed.searchParams, { signal: controller.signal });
          } else {
            const res = await fetch(url, { signal: controller.signal, credentials: 'omit' });
            if (!res.ok) { const error = new Error('Catalog HTTP ' + res.status); error.status = res.status; throw error; }
            data = await res.json();
          }
          if (!data || data.success === false || data.error) throw new Error(data?.error || 'Catalog unavailable');
          cache.set(url, { data, until: Date.now() + 300000 });
          if (cache.size > 60) cache.delete(cache.keys().next().value);
          return data;
        } catch (error) {
          lastError = error;
          const transient = error.name === 'AbortError' || error instanceof TypeError || !error.status || error.status === 429 || error.status >= 500;
          if (attempt === 0 && transient) await new Promise(resolve => setTimeout(resolve, 400));
          else throw error;
        } finally { clearTimeout(timer); }
      }
      throw lastError || new Error('Catalog request failed');
    })();
    inFlight.set(url, task);
    try { return await task; } finally { inFlight.delete(url); }
  }

  function validId(kind, id) {
    return kind === 'anime' ? /^[a-z0-9][a-z0-9-]{0,180}$/.test(String(id)) :
      (kind === 'movie' || kind === 'tv') && /^[1-9]\d{0,9}$/.test(String(id));
  }
  function item(kind, raw) {
    const id = kind === 'anime' ? String(raw.slug || raw.id || '').split('/')[0] : raw.id;
    if (!validId(kind, id)) return null;
    const name = String(raw.title || raw.name || 'Untitled').slice(0, 300);
    const key = `mv:${kind}:${id}`;
    const record = {
      key, id, type: 'movie', catalog: 'movy', mediaType: kind, name,
      overview: String(raw.overview || raw.synopsis || '').slice(0, 4000),
      year: String(raw.release_date || raw.first_air_date || raw.year || '').slice(0, 4),
      vote: Math.round((Number(raw.vote_average || raw.rating || raw.malScore || raw.vote) || 0) * 10) / 10,
      cat: kinds[kind], source: 'Streaming', collection: kinds[kind],
      ...(/^[1-9]\d{0,9}$/.test(String(raw.embedId || '')) ? { embedId: Number(raw.embedId) } : {}),
      url: 'https://www.movy.sx/' + (kind === 'anime' ? 'anime' : kind) + '/' + id,
    };
    entries.set(key, record);
    hooks?.register(record);
    return record;
  }
  function restore(saved) {
    if (saved?.catalog !== 'movy' || !validId(saved.mediaType, saved.id) ||
      saved.key !== `mv:${saved.mediaType}:${saved.id}`) return null;
    return entries.get(saved.key) || item(saved.mediaType, { ...saved, title: saved.name, overview: saved.overview });
  }
  function card(m) {
    return window.StreamBoxMovies.card(m).replace('>MOVIE</span>', '>' + esc(kinds[m.mediaType] || 'Streaming') + '</span>');
  }
  function link(kind, page = 1, params = new URLSearchParams()) {
    return `#movy/${kind}/${page}${params.size ? '?' + params.toString() : ''}`;
  }
  const watch = () => window.StreamBoxWatch;
  const serviceFilter = (kind, params) => (kind === 'movie' || kind === 'tv') && !params.get('query') ? watch()?.discoverOptions(params) : null;
  function shell(kind, params) {
    const keep = k => {   // a service filter carries over between Movies and TV Shows
      const p = new URLSearchParams(params.has('query') ? { query: params.get('query') } : {});
      if ((k === 'movie' || k === 'tv') && params.get('provider')) { p.set('provider', params.get('provider')); if (params.get('access')) p.set('access', params.get('access')); }
      return p;
    };
    const filtered = serviceFilter(kind, params);
    return `<div class="page"><div class="page-head"><h1>Streaming · ${esc(kinds[kind])}</h1></div>
      <div class="chips">${Object.entries(kinds).map(([k, label]) => `<a class="chip ${kind === k ? 'active' : ''}" href="${esc(link(k, 1, keep(k)))}">${label}</a>`).join('')}</div>
      ${(kind === 'movie' || kind === 'tv') && watch() ? `<section class="row watch-hub compact" data-watch-hub id="movyServices"></section>${filtered ? watch().filterBanner(params, kind, link) : ''}` : ''}
      <p class="movie-note movy-downloads">Watch inside the app: the Browser box plays Movy and provider sites directly. For protected playback with automatic source fallback, set up the Chrome/Edge helper — automatically.
        <button class="btn btn-more" type="button" data-movy-setup="1">Set up helper &amp; auto-play</button>
        <button class="btn btn-more" type="button" data-movy-browser-home="1">Open Browser box</button>
        <a class="btn btn-more" href="/downloads/streambox-playback-protection.zip" download>Download helper</a>
        <a href="/playback-protection.html" target="_blank" rel="noopener">Manual instructions</a></p>
      <form id="movyFilters" class="movy-filters">${filtered ? `<input type="hidden" name="provider" value="${esc(params.get('provider'))}">${params.get('access') ? `<input type="hidden" name="access" value="${esc(params.get('access'))}">` : ''}` : ''}<label${filtered ? ' hidden' : ''}>Search <input name="query" type="search" maxlength="120" value="${esc(params.get('query') || '')}" placeholder="Search ${esc(kinds[kind])}"></label>
      <label>Genre <select name="genre" id="movyGenre"><option value="">All genres</option></select></label>
      ${kind === 'movie' || kind === 'tv' ? `<label>Sort <select name="sort"><option value="popular">Popular</option><option value="newest">Newest</option><option value="rating">Top rated</option></select></label>` : ''}
      <button class="btn btn-play" type="submit">Apply</button></form>
      <div id="movyStatus" class="empty" role="status">Loading catalog…</div><div id="movyResults" class="grid poster-grid movie-grid"></div><div id="movyPages" class="movy-pages"></div></div>`;
  }

  async function fetchCatalogPage(kind, page, params) {
    const query = (params.get('query') || '').slice(0, 120);
    const genre = params.get('genre') || '';
    let rows = [], pages = 1, genres = [];
    if (kind === 'anime') {
      const home = (await request(ANIME)).results;
      genres = (home.genres || []).filter(g => !['Award Winning', 'Mahou Shoujo'].includes(g))
        .map(g => ({ id: g.toLowerCase().replace(/&/g, '').trim().replace(/\s+/g, '-'), name: g }));
      if (query || genre) {
        const endpoint = query ? `/search?keyword=${encodeURIComponent(query)}&page=${page}` : `/genre/${encodeURIComponent(genre)}?page=${page}`;
        const result = (await request(ANIME + endpoint)).results;
        rows = (result.data || []).map(m => item('anime', m)).filter(Boolean);
        pages = Number(result.totalPages) || 1;
      } else {
        const unique = new Map([...(home.trending || []), ...(home.topAiring || [])].map(m => [String(m.slug).split('/')[0], m]));
        rows = page === 1 ? [...unique.values()].map(m => item('anime', m)).filter(Boolean) : [];
      }
    } else if (kind === '4k') {
      const result = await request(LIBRARY + '?page=' + page);
      rows = (result.items || []).map(m => item(m.type, m)).filter(Boolean);
      if (query) rows = rows.filter(m => m.name.toLowerCase().includes(query.toLowerCase()));
      pages = Number(result.pagination?.pages) || 1;
    } else {
      const options = new URLSearchParams({ page, include_adult: 'false', include_video: 'false', language: 'en' });
      let endpoint;
      if (query) { endpoint = `/search/${kind}`; options.set('query', query); }
      else {
        endpoint = `/discover/${kind}`;
        const sort = params.get('sort');
        options.set('sort_by', sort === 'rating' ? 'vote_average.desc' : sort === 'newest' ? (kind === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc') : 'popularity.desc');
        if (sort === 'rating') options.set('vote_count.gte', '300');
        options.set(kind === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte', new Date().toISOString().slice(0, 10));
        if (/^\d+$/.test(genre)) options.set('with_genres', genre);
        const filtered = serviceFilter(kind, params);
        if (filtered) for (const [k, v] of Object.entries(filtered.options)) options.set(k, v);
      }
      const [result, genreList] = await Promise.all([request(DB + endpoint + '?' + options), request(DB + `/genre/${kind}/list?language=en`)]);
      rows = (result.results || []).map(m => item(kind, m)).filter(Boolean);
      pages = Math.min(Number(result.total_pages) || 1, 500);
      genres = genreList.genres || [];
    }
    return { rows, pages: Math.min(500, Math.max(1, pages)), genres };
  }

  let allPagesJob = null;
  async function loadRemainingPages(kind, page, pages, params, token, initialRows) {
    if (allPagesJob) allPagesJob.cancelled = true;
    const job = { cancelled: false };
    allPagesJob = job;
    const status = document.getElementById('movyStatus');
    const results = document.getElementById('movyResults');
    const pager = document.getElementById('movyPages');
    const seen = new Map(initialRows.map(row => [row.key, row]));
    const button = pager?.querySelector('[data-load-all]');
    if (button) button.disabled = true;
    const cancel = pager?.querySelector('[data-cancel-load]');
    if (cancel) cancel.hidden = false;
    try {
      for (let next = page + 1; next <= pages && next <= 500; next++) {
        if (job.cancelled || token !== version || !results?.isConnected) break;
        const batch = await fetchCatalogPage(kind, next, params);
        for (const row of batch.rows) seen.set(row.key, row);
        if (status) status.textContent = `Loading all pages… page ${next} of ${pages} · ${seen.size} unique titles`;
        if (next < pages) await new Promise(resolve => setTimeout(resolve, 350));
      }
      if (!job.cancelled && token === version && results?.isConnected) {
        const allRows = [...seen.values()];
        results.innerHTML = allRows.map(card).join('');
        if (status) status.textContent = `${allRows.length} unique titles loaded · all ${Math.min(pages, 500)} pages`;
        if (pager) pager.innerHTML = '<span class="movie-note">All available pages loaded.</span>';
      } else if (status && token === version) {
        const partialRows = [...seen.values()];
        if (browseState) browseState.rows = partialRows;
        if (results?.isConnected) results.innerHTML = partialRows.map(card).join('');
        status.textContent = `${partialRows.length} unique titles loaded so far · loading stopped`;
        if (pager) pager.innerHTML = '<button class="btn btn-play" type="button" data-load-all>Load remaining pages again</button>';
      }
    } catch (error) {
      const partialRows = [...seen.values()];
      if (browseState && token === version) browseState.rows = partialRows;
      if (results?.isConnected && token === version) results.innerHTML = partialRows.map(card).join('');
      if (status && token === version) status.textContent = `${partialRows.length} unique titles loaded · stopped after a catalogue error: ${esc(error.message)}`;
      if (pager && token === version) pager.innerHTML = '<button class="btn btn-play" type="button" data-load-all>Retry remaining pages</button>';
    } finally {
      if (allPagesJob === job) allPagesJob = null;
    }
  }

  async function browse(view, kind, page, params, token) {
    browseState = { kind, page, params, rows: [], pages: 1 };
    detailState = null;
    view.innerHTML = shell(kind, params);
    const filtered = serviceFilter(kind, params);
    if (kind === 'movie' || kind === 'tv') watch()?.mountHub(document.getElementById('movyServices'), { active: filtered?.service.slug || '', kind, title: 'Filter by streaming service' });
    const { rows, pages, genres } = await fetchCatalogPage(kind, page, params);
    if (token !== version) return;
    browseState = { kind, page, params, rows, pages };
    const genreSelect = document.getElementById('movyGenre');
    genreSelect.insertAdjacentHTML('beforeend', genres.map(g => `<option value="${esc(g.id)}">${esc(g.name)}</option>`).join(''));
    genreSelect.value = params.get('genre') || '';
    genreSelect.closest('label').hidden = kind === '4k';
    const sortSelect = view.querySelector('[name="sort"]');
    if (sortSelect) sortSelect.value = params.get('sort') || 'popular';
    document.getElementById('movyStatus').textContent = rows.length ? `${rows.length} titles · Page ${page} of ${pages}` : 'No titles found.';
    document.getElementById('movyStatus').classList.add('movy-count');
    document.getElementById('movyResults').innerHTML = rows.map(card).join('');
    document.getElementById('movyPages').innerHTML = `${page > 1 ? `<a class="btn btn-more" href="${esc(link(kind, page - 1, params))}">Previous</a>` : ''}${page < pages ? `<a class="btn btn-play" href="${esc(link(kind, page + 1, params))}">Next</a><button class="btn btn-more" type="button" data-load-all>Load all pages (${pages - page} remaining)</button><button class="btn btn-more" type="button" data-cancel-load hidden>Stop</button>` : ''}`;
  }

  async function detail(view, kind, id, token) {
    browseState = null;
    view.innerHTML = '<div class="page"><div class="empty" role="status">Loading title…</div></div>';
    let record, seasons = [], episodes = [];
    if (kind === 'anime') {
      const [info, list] = await Promise.all([request(ANIME + '/info?id=' + encodeURIComponent(id)), request(ANIME + '/episodes/' + encodeURIComponent(id))]);
      let embedId = info.results.anilistId || info.results.anilist_id;
      const malId = Number(list.results.episodes?.find(e => e.mal_id)?.mal_id);
      if (!embedId && Number.isSafeInteger(malId) && malId > 0) {
        try {
          const res = await fetch('https://graphql.anilist.co', { method: 'POST', credentials: 'omit',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: 'query ($id: Int) { Media(idMal: $id, type: ANIME) { id } }', variables: { id: malId } }),
            signal: AbortSignal.timeout(10000) });
          if (res.ok) embedId = (await res.json()).data?.Media?.id;
        } catch { /* Catalog still works when player mapping is unavailable. */ }
      }
      record = item(kind, { ...info.results, id, slug: id, embedId });
      episodes = (list.results.episodes || []).map(e => ({ number: Number(e.episode_no), title: e.title || `Episode ${e.episode_no}`, episodeId: e.id }));
    } else {
      const result = await request(DB + `/${kind}/${id}?language=en`);
      record = item(kind, result);
      seasons = (result.seasons || []).filter(s => s.season_number >= 0 && s.episode_count > 0);
    }
    if (token !== version) return;
    if (!record) throw new Error('Invalid title');
    detailState = { record, seasons, episodes, token };
    view.innerHTML = `<div class="page"><div class="page-head"><h1>${esc(record.name)}</h1><a class="btn btn-more page-btn" href="${link(kind)}">Browse ${esc(kinds[kind])}</a></div>
      <div class="movy-detail"><p class="facts">${esc([record.year, record.vote ? '★ ' + record.vote : '', kinds[kind]].filter(Boolean).join(' · '))}</p>
      <p>${esc(record.overview) || 'No description available.'}</p>
      <div class="btns">
        <button class="btn btn-more" data-act="fav" data-key="${esc(record.key)}">${hooks.isSaved(record.key) ? '✓ In My List' : '+ My List'}</button>
        <button class="btn btn-more" data-movy-browser="1">Open in Browser box</button>
        <button class="btn btn-more" data-movy-setup="1">Set up helper &amp; auto-play</button>
      </div>
      <p id="movyProtection" class="movie-note">Install or update the StreamBox playback helper (v1.1+) to enable Play.</p>
      <p class="movie-note"><a class="btn btn-more" href="/downloads/streambox-playback-protection.zip" download>Download playback helper</a>
        <a href="/playback-protection.html" target="_blank" rel="noopener">Download &amp; install playback protection</a> · Chrome or Edge desktop</p>
      ${kind === 'movie' ? `<button class="btn btn-play" data-movy-play="1" ${protectedPlayback ? '' : 'disabled'}>▶ Play</button>` : ''}
      ${kind === 'anime' && !record.embedId ? '<p class="movie-note">Playback is unavailable for this title. You can still browse its episodes.</p>' : ''}
      ${seasons.length ? `<label>Season <select id="movySeason">${seasons.map(s => `<option value="${s.season_number}">${esc(s.name)}</option>`).join('')}</select></label>` : ''}
      <div id="movyEpisodes" class="movy-episodes"></div></div>
      ${kind === 'movie' || kind === 'tv' ? '<section class="watch-panel" id="movyWhere" data-watch-detail aria-label="Where to stream"></section>' : ''}</div>`;
    watch()?.mountDetail(document.getElementById('movyWhere'), record);
    checkProtection();
    if (protectedPlayback) document.getElementById('movyProtection').textContent = 'Playback protection active';
    autoActivate(view, token);
    if (seasons.length) await season(seasons[0].season_number, detailState);
    else showEpisodes(episodes);
  }
  // Keep watching while a title page is open: a freshly installed helper activates without a reload.
  async function autoActivate(view, token) {
    while (token === version && view?.isConnected && !protectedPlayback) {
      await new Promise(r => setTimeout(r, 3000));
      if (token !== version || protectedPlayback) return;
      await checkProtection();
    }
  }
  function showEpisodes(episodes) {
    const el = document.getElementById('movyEpisodes');
    const touchPlayback = window.matchMedia && window.matchMedia('(pointer: coarse)').matches || /iPad|iPhone|iPod/.test(navigator.userAgent);
    if (el) el.innerHTML = episodes.map(e => (detailState?.record.mediaType === 'tv' || detailState?.record.embedId) ? `<button class="movy-episode" type="button" data-movy-play="${esc(e.number)}" ${protectedPlayback || touchPlayback ? '' : 'disabled'}><span class="movy-episode-play" aria-hidden="true">▶</span><span class="movy-episode-copy">${esc(e.number)} · ${esc(e.title)}</span></button>` : `<div class="movy-episode">${esc(e.number)} · ${esc(e.title)}</div>`).join('');
  }
  async function season(number, state) {
    const el = document.getElementById('movyEpisodes');
    if (el) el.textContent = 'Loading episodes…';
    const seasonVersion = state.seasonVersion = (state.seasonVersion || 0) + 1;
    try {
      const result = await request(DB + `/tv/${state.record.id}/season/${number}?language=en`);
      if (state !== detailState || state.token !== version || seasonVersion !== state.seasonVersion || String(number) !== document.getElementById('movySeason')?.value) return;
      state.episodes = (result.episodes || []).map(e => ({ number: Number(e.episode_number), title: e.name || `Episode ${e.episode_number}` }));
      showEpisodes(state.episodes);
    } catch {
      if (state === detailState && state.token === version && seasonVersion === state.seasonVersion && el) el.textContent = 'Couldn’t load episodes. Select a season to retry.';
    }
  }

  async function render(view, arg, callbacks) {
    hooks = callbacks;
    const token = ++version;
    const [path, query = ''] = arg.split('?');
    const parts = path.split('/');
    try {
      if (parts[0] === 'detail') {
        if (!validId(parts[1], parts[2])) throw new Error('Unknown title');
        await detail(view, parts[1], parts[2], token);
      } else {
        const kind = kinds[parts[0]] ? parts[0] : 'movie';
        const page = /^\d+$/.test(parts[1] || '') ? Math.max(1, Math.min(Number(parts[1]), 500)) : 1;
        await browse(view, kind, page, new URLSearchParams(query), token);
      }
    } catch (e) {
      if (token === version) view.innerHTML = '<div class="page"><div class="page-head"><h1>Movy</h1></div><div class="empty">Couldn’t load this catalog. <button class="btn btn-more" id="movyRetry">Try again</button></div></div>';
      console.warn('Streaming catalog', e.message);
    }
  }
  document.addEventListener('submit', e => {
    if (e.target.id !== 'movyFilters' || !browseState) return;
    e.preventDefault();
    const data = new FormData(e.target), params = new URLSearchParams();
    for (const field of ['query', 'genre', 'sort', 'provider', 'access']) if (data.get(field)) params.set(field, data.get(field));
    location.hash = link(browseState.kind, 1, params);
  });
  // A new streaming region changes which titles a service filter finds
  window.addEventListener('streambox-watch-region', () => { if (browseState?.params.get('provider')) hooks?.retry(); });
  document.addEventListener('change', e => {
    if (e.target.id === 'movySeason' && detailState) season(Number(e.target.value), detailState);
  });
  document.addEventListener('click', async e => {
    const loadAll = e.target.closest('[data-load-all]');
    if (loadAll && browseState) {
      const { kind, page, params, rows, pages } = browseState;
      loadRemainingPages(kind, page, pages, params, version, rows);
      return;
    }
    if (e.target.closest('[data-cancel-load]') && allPagesJob) {
      allPagesJob.cancelled = true;
      return;
    }
    if (e.target.closest('#movyRetry')) hooks?.retry();
    if (e.target.closest('[data-movy-browser-home]')) { window.StreamBoxMovyBrowser?.open(); return; }
    const browser = e.target.closest('[data-movy-browser]');
    if (browser && detailState) {
      const record = detailState.record;
      const seasonNumber = Number(document.getElementById('movySeason')?.value || 1);
      let url;
      try { url = playerUrl(record, seasonNumber, 1); }
      catch { url = 'https://www.movy.sx/' + (record.mediaType === 'anime' ? 'anime' : record.mediaType) + '/' + record.id; }
      window.StreamBoxMovyBrowser?.open(url, record.name);
      return;
    }
    const setup = e.target.closest('[data-movy-setup]');
    if (setup) {
      const pending = detailState ? {
        record: detailState.record,
        season: Number(document.getElementById('movySeason')?.value || 1),
        episode: Number(setup.dataset.movyEpisode || 1),
      } : null;
      window.StreamBoxMovySetup?.open(pending);
      return;
    }
    const play = e.target.closest('[data-movy-play]');
    if (play && detailState) {
      const seasonNumber = Number(document.getElementById('movySeason')?.value || 1);
      const episodeNumber = Number(play.dataset.movyPlay);
      const record = detailState.record;
      if (record.mediaType !== 'movie' && !detailState.episodes.some(e => e.number === episodeNumber)) return;
      if (!protectedPlayback) {
        if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches || /iPad|iPhone|iPod/.test(navigator.userAgent)) {
          const url = playerUrl(record, seasonNumber, episodeNumber);
          window.StreamBoxMovyBrowser?.open(url, `${record.name} · S${seasonNumber} E${episodeNumber}`);
        } else {
          window.StreamBoxMovySetup?.open({ record, season: seasonNumber, episode: episodeNumber });
        }
        return;
      }
      const state = detailState;
      if (await checkProtection() && state === detailState && state.token === version) hooks.play({ ...record, season: seasonNumber, episode: episodeNumber });
    }
  });
  window.StreamBoxMovy = { render, playerUrl, checkProtection, get protectedPlayback() { return protectedPlayback; }, card, restore, validId, cancel() { version++; detailState = null; browseState = null; }, get(key) { return entries.get(key); } };
})();
