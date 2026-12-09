/* Poster and backdrop artwork from TMDB, loaded lazily for the cards on screen.
   It uses the app's built-in TMDB key, so artwork shows on every device with no setup.
   A key saved in Settings (stored on that device) takes priority over the built-in one. */
(() => {
  'use strict';
  const STORE = 'sb:art-v1', LIMIT = 6000, IMG = 'https://image.tmdb.org/t/p/', CONCURRENCY = 6;
  // TMDB "API Key (v3)": a read-only key for public movie data. Anyone who can load the app can see it.
  const BUILT_IN_KEY = '3aff4c9f91e0d6aa6841f7af6c6a42c5';
  const validKey = k => /^[a-f0-9]{32}$/i.test(k || '');
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  let cache = read(), dirty = false, active = 0;
  const apiCache = new Map(), apiFlights = new Map();
  const queue = [], pending = new Map();   // pending: "type:id" -> elements waiting for the answer

  const key = () => {
    try { const k = JSON.parse(localStorage.getItem('sb:settings') || '{}').tmdbKey; if (validKey(k)) return k; } catch { /* storage blocked */ }
    return BUILT_IN_KEY;
  };
  function save() {
    if (!dirty) return;
    dirty = false;
    try {
      const keys = Object.keys(cache);
      if (keys.length > LIMIT) for (const k of keys.slice(0, keys.length - LIMIT)) delete cache[k];
      localStorage.setItem(STORE, JSON.stringify(cache));
    } catch { /* storage full or blocked: artwork still shows this session */ }
  }
  setInterval(save, 3000);
  addEventListener('pagehide', save);

  function paint(el, art) {
    if (!art || !el.isConnected) return;
    if (el.classList.contains('hero')) {
      const bg = el.querySelector('.hero-bg');
      if (bg && art.b) {
        const img = new Image();
        img.onload = () => { bg.style.backgroundImage = `url(${img.src})`; bg.classList.add('has-art'); };
        img.src = IMG + 'w1280' + art.b;
      }
      return;
    }
    const holder = el.querySelector('.art');
    if (!holder || !art.p || holder.querySelector('.art-img')) return;
    const img = new Image();
    img.className = 'art-img'; img.alt = ''; img.decoding = 'async';
    img.onload = () => { holder.prepend(img); holder.classList.add('has-art'); };
    img.src = IMG + 'w342' + art.p;
  }

  async function fetchArt(type, id) {
    const k = `${type}:${id}`;
    const apiKey = key();
    if (!apiKey) return null;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let res;
      try { res = await fetch(`https://api.themoviedb.org/3/${type}/${encodeURIComponent(id)}?api_key=${apiKey}`, { signal: controller.signal, credentials: 'omit' }); }
      finally { clearTimeout(timer); }
      if (res.status === 404) cache[k] = 0;
      else if (res.ok) { const j = await res.json(); cache[k] = { p: j.poster_path || '', b: j.backdrop_path || '' }; }
      else return null;   // rate limit, bad key, server error: try again later, don't remember it
      dirty = true;
      return cache[k];
    } catch { return null; }
  }

  function pump() {
    while (active < CONCURRENCY && queue.length) {
      const k = queue.shift(); const [type, id] = k.split(':');
      active++;
      fetchArt(type, id).then(art => { for (const el of pending.get(k) || []) paint(el, art); pending.delete(k); })
        .finally(() => { active--; pump(); });
    }
  }
  function want(el) {
    const k = `${el.dataset.artType === 'tv' ? 'tv' : 'movie'}:${el.dataset.artId}`;
    if (k in cache) { paint(el, cache[k]); return; }
    if (!key()) return;
    if (!pending.has(k)) { pending.set(k, []); queue.push(k); }
    pending.get(k).push(el);
    pump();
  }

  const seen = new WeakSet();
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); want(e.target); }
  }, { rootMargin: '500px' });
  function scan(root = document) {
    root.querySelectorAll?.('[data-art-id]').forEach(el => { if (!seen.has(el)) { seen.add(el); io.observe(el); } });
  }
  let scheduled = false;
  new MutationObserver(() => { if (!scheduled) { scheduled = true; requestAnimationFrame(() => { scheduled = false; scan(); }); } })
    .observe(document.documentElement, { childList: true, subtree: true });
  scan();

  async function request(path, params = {}, options = {}) {
    const apiKey = key();
    if (!apiKey) throw new Error('TMDB API key unavailable');
    const url = new URL('https://api.themoviedb.org/3/' + String(path || '').replace(/^\/+/, ''));
    url.searchParams.set('api_key', apiKey);
    if (params instanceof URLSearchParams) params.forEach((value, name) => url.searchParams.set(name, value));
    else for (const [name, value] of Object.entries(params || {})) if (value != null) url.searchParams.set(name, String(value));
    const cacheKey = url.pathname + [...url.searchParams.entries()].filter(([name]) => name !== 'api_key').sort().map(([name, value]) => name + '=' + value).join('&');
    const cached = apiCache.get(cacheKey);
    if (!options.signal && cached && cached.until > Date.now()) return cached.data;
    if (!options.signal && apiFlights.has(cacheKey)) return apiFlights.get(cacheKey);
    const task = (async () => {
      const controller = options.signal ? null : new AbortController();
      const signal = options.signal || controller.signal;
      const timer = controller ? setTimeout(() => controller.abort(), 9000) : null;
      try {
        const response = await fetch(url.toString(), { credentials: 'omit', signal, headers: { accept: 'application/json' } });
        if (!response.ok) { const error = new Error('TMDB HTTP ' + response.status); error.status = response.status; throw error; }
        const data = await response.json();
        if (!options.signal) {
          apiCache.set(cacheKey, { data, until: Date.now() + 300000 });
          if (apiCache.size > 100) apiCache.delete(apiCache.keys().next().value);
        }
        return data;
      } finally { if (timer) clearTimeout(timer); }
    })();
    if (!options.signal) apiFlights.set(cacheKey, task);
    try { return await task; } finally { if (!options.signal) apiFlights.delete(cacheKey); }
  }

  window.StreamBoxArt = {
    enabled: () => !!key(),
    request,
    // Call after the key changes: cards on screen are looked at again
    reload() { save(); document.querySelectorAll('[data-art-id]').forEach(el => { seen.delete(el); }); scan(); },   // keeps what is already fetched
  };
})();
