/* Poster and backdrop artwork from TMDB. Cards are observed before artwork is requested;
   metadata requests use the same-origin Netlify proxy so credentials stay server-side. */
(() => {
  'use strict';
  const STORE = 'sb:art-v1', LIMIT = 6000, IMG = 'https://image.tmdb.org/t/p/', CONCURRENCY = 6;
  // TMDB credentials are kept server-side by /api/tmdb; no browser key is required.
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  let cache = read(), dirty = false, active = 0;
  const apiCache = new Map(), apiFlights = new Map();
  const queue = [], pending = new Map();   // pending: "type:id" -> elements waiting for the answer

  const key = () => true;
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
        img.decoding = 'async'; img.loading = 'lazy';
        img.onload = () => { bg.style.backgroundImage = `url(${img.src})`; bg.classList.add('has-art'); };
        img.src = IMG + 'w1280' + art.b;
      }
      return;
    }
    const holder = el.querySelector('.art');
    if (!holder || !art.p || holder.querySelector('.art-img')) return;
    const img = new Image();
    img.className = 'art-img'; img.alt = ''; img.decoding = 'async'; img.loading = 'lazy';
    img.onload = () => { holder.prepend(img); holder.classList.add('has-art'); };
    img.src = IMG + 'w342' + art.p;
  }

  async function fetchArt(type, id) {
    const k = `${type}:${id}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`/api/tmdb?path=${encodeURIComponent(type + '/' + id)}`, {
          signal: controller.signal, credentials: 'same-origin', headers: { accept: 'application/json' },
        });
        if (res.status === 404) { cache[k] = 0; dirty = true; return cache[k]; }
        if (res.ok) {
          const data = await res.json();
          cache[k] = { p: data.poster_path || '', b: data.backdrop_path || '' };
          dirty = true;
          return cache[k];
        }
        if (attempt === 1 || (res.status !== 429 && res.status < 500)) return null;
      } catch (error) {
        if (attempt === 1) return null;
      } finally { clearTimeout(timer); }
      await new Promise(resolve => setTimeout(resolve, 350));
    }
    return null;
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
    const url = new URL('/api/tmdb', location.origin);
    url.searchParams.set('path', String(path || '').replace(/^\/+/, ''));
    if (params instanceof URLSearchParams) params.forEach((value, name) => url.searchParams.set(name, value));
    else for (const [name, value] of Object.entries(params || {})) if (value != null) url.searchParams.set(name, String(value));
    const cacheKey = url.pathname + '?' + [...url.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => name + '=' + value).join('&');
    const cached = apiCache.get(cacheKey);
    if (!options.signal && cached && cached.until > Date.now()) return cached.data;
    if (!options.signal && apiFlights.has(cacheKey)) return apiFlights.get(cacheKey);
    const task = (async () => {
      const controller = options.signal ? null : new AbortController();
      const signal = options.signal || controller.signal;
      const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
      try {
        const response = await fetch(url.toString(), { credentials: 'same-origin', signal, headers: { accept: 'application/json' } });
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
