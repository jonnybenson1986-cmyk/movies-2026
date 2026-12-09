import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../public/js/artwork.js', import.meta.url), 'utf8');

function harness({ response = { ok: true, status: 200, json: async () => ({ poster_path: '/p.jpg', backdrop_path: '/b.jpg' }) } } = {}) {
  const store = new Map(), fetched = [], elements = [];
  const card = (id, type = 'movie') => {
    const holder = { prepended: 0, classes: new Set(), prepend() { this.prepended++; }, classList: { add: c => holder.classes.add(c) }, querySelector: () => null };
    const el = { dataset: { artId: String(id), artType: type }, isConnected: true, classList: { contains: () => false }, querySelector: s => (s === '.art' ? holder : null), holder };
    elements.push(el); return el;
  };
  const ctx = {
    location: { origin: 'https://streambox.test' },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    document: { documentElement: {}, querySelectorAll: () => elements },
    IntersectionObserver: class { constructor(cb) { this.cb = cb; } observe(el) { this.cb([{ isIntersecting: true, target: el }]); } unobserve() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame: f => f(), setInterval() {}, addEventListener() {},
    Image: class { set src(v) { this.url = v; this.onload?.(); } },
    fetch: async (url, options) => { fetched.push({ url: String(url), options }); return response; },
    encodeURIComponent, WeakSet, Object, JSON, Promise, Date, URL, setTimeout, clearTimeout,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return { art: ctx.StreamBoxArt, fetched, card, store };
}
const settle = () => new Promise(r => setTimeout(r, 420));

test('artwork requests use the same-origin proxy without a browser API key', async () => {
  const h = harness();
  assert.equal(h.art.enabled(), true);
  const el = h.card(603); h.art.reload(); await settle();
  assert.equal(h.fetched.length, 1);
  const url = new URL(h.fetched[0].url, 'https://streambox.test');
  assert.equal(url.pathname, '/api/tmdb');
  assert.equal(url.searchParams.get('path'), 'movie/603');
  assert.equal(url.searchParams.has('api_key'), false);
  assert.equal(el.holder.prepended, 1);
  assert.ok(el.holder.classes.has('has-art'));
});

test('series artwork uses the TV endpoint through the proxy', async () => {
  const h = harness();
  h.card(7, 'tv'); h.art.reload(); await settle();
  const url = new URL(h.fetched[0].url, 'https://streambox.test');
  assert.equal(url.searchParams.get('path'), 'tv/7');
});

test('duplicate cards share a single artwork lookup and cached answer', async () => {
  const h = harness();
  h.card(5); h.card(5); h.art.reload(); await settle();
  assert.equal(h.fetched.length, 1);
  h.art.reload(); await settle();
  assert.equal(h.fetched.length, 1);
});

test('not-found artwork is remembered while temporary failures can be retried', async () => {
  const missing = harness({ response: { ok: false, status: 404, json: async () => ({}) } });
  missing.card(9); missing.art.reload(); await settle(); missing.art.reload(); await settle();
  assert.equal(missing.fetched.length, 1);
  const rateLimited = harness({ response: { ok: false, status: 429, json: async () => ({}) } });
  rateLimited.card(9); rateLimited.art.reload(); await settle(); rateLimited.art.reload(); await settle();
  assert.equal(rateLimited.fetched.length, 4, 'two attempts on each artwork refresh');
});

test('shared TMDB client forwards catalogue parameters to the same-origin proxy', async () => {
  const h = harness();
  const data = await h.art.request('/discover/movie', { page: 2, language: 'en-US', 'primary_release_date.gte': '2026-11-01' });
  assert.equal(data.poster_path, '/p.jpg');
  const url = new URL(h.fetched[0].url, 'https://streambox.test');
  assert.equal(url.pathname, '/api/tmdb');
  assert.equal(url.searchParams.get('path'), 'discover/movie');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('primary_release_date.gte'), '2026-11-01');
  assert.equal(url.searchParams.has('api_key'), false);
});
