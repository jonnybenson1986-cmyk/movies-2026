import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { buildDirectory } from '../scripts/build-paytv.mjs';

const data = JSON.parse(readFileSync(new URL('../public/data/paytv-au.json', import.meta.url)));
const source = JSON.parse(readFileSync(new URL('../channel-sources/paytv-au.json', import.meta.url)));
const code = readFileSync(new URL('../public/js/paytv.js', import.meta.url), 'utf8');

function harness(response = data, ok = true) {
  const window = {};
  const row = { hidden: false, dataset: { name: 'x' }, textContent: '' };
  const view = {
    innerHTML: '',
    querySelector: () => ({ addEventListener() {}, value: '', hidden: false }),
    querySelectorAll: () => [row],
  };
  vm.runInNewContext(code, { window, fetch: async () => ({ ok, json: async () => response }) });
  return { ui: window.StreamBoxPayTV, view };
}

test('every Foxtel channel number is unique and the directory covers the sports line-up', () => {
  const numbers = data.channels.map(c => c.num).filter(n => n !== null);
  assert.equal(new Set(numbers).size, numbers.length);
  assert.equal(data.counts.numbered, numbers.length);
  for (const n of [500, 501, 502, 503, 504, 505, 506, 507, 509, 510, 521, 522, 527, 528, 529, 591]) {
    assert(numbers.includes(n), `missing Foxtel channel ${n}`);
  }
  assert.equal(data.channels.find(c => c.num === 501).name, 'Fox Cricket');
  assert.equal(data.channels.find(c => c.num === 504).name, 'Fox Footy');
});

test('the Kayo live channels listed by Kayo are all present and marked as Kayo channels', () => {
  const kayo = data.channels.filter(c => c.on.includes('kayo')).map(c => c.name);
  for (const name of ['Fox Sports News', 'Fox Cricket', 'Fox League', 'Fox Sports 503', 'Fox Footy',
    'Fox Sports 506', 'Fox Sports 507', 'ESPN', 'ESPN2', 'Main Event', 'Racing.com',
    'beIN SPORTS 1', 'beIN SPORTS 2', 'beIN SPORTS 3']) {
    assert(kayo.includes(name), `${name} should be on Kayo`);
  }
  // Kayo has no 505: that channel is Foxtel only, so it must not claim a Kayo badge.
  assert.deepEqual(data.channels.find(c => c.num === 505).on, ['foxtel']);
});

test('every entry names a known provider and an official https link, and stores no stream', () => {
  const ids = new Set(data.providers.map(p => p.id));
  assert.equal(ids.size, data.providers.length);
  for (const provider of data.providers) assert.match(provider.url, /^https:\/\//);
  for (const channel of data.channels) {
    assert(channel.on.length, `${channel.name} has no provider`);
    for (const id of channel.on) assert(ids.has(id), `${channel.name}: unknown provider ${id}`);
    assert(!('url' in channel) && !('u' in channel), `${channel.name} must not carry a stream address`);
  }
  assert(!/m3u8|\.ts\b/i.test(JSON.stringify(data)), 'the directory must not contain stream addresses');
});

test('building the directory rejects duplicate numbers, unknown categories and bad provider links', () => {
  const base = { country: 'Australia', updated: '2026-11-29', providers: [{ id: 'foxtel', name: 'Foxtel', url: 'https://www.foxtel.com.au/' }], channels: [{ num: 101, name: 'A', cat: 'Entertainment', on: ['foxtel'] }] };
  assert.equal(buildDirectory(base).channels.length, 1);
  const dup = { ...base, channels: [{ num: 101, name: 'A', cat: 'Entertainment', on: ['foxtel'] }, { num: 101, name: 'B', cat: 'Movies', on: ['foxtel'] }] };
  assert.throws(() => buildDirectory(dup), /Duplicate channel number/);
  assert.throws(() => buildDirectory({ ...base, channels: [{ num: 1, name: 'A', cat: 'Sport', on: ['foxtel'] }] }), /unknown category/);
  assert.throws(() => buildDirectory({ ...base, channels: [{ num: 101, name: 'A', cat: 'Movies', on: ['nope'] }] }), /unknown provider/);
  assert.throws(() => buildDirectory({ ...base, providers: [{ id: 'foxtel', name: 'F', url: 'http://x.test' }] }), /https/);
  // Channels without a Foxtel number sort after the numbered ones.
  const mixed = buildDirectory({ ...base, channels: [{ num: null, name: 'beIN', cat: 'Sports', on: ['foxtel'] }, { num: 501, name: 'Fox', cat: 'Sports', on: ['foxtel'] }] });
  assert.deepEqual(mixed.channels.map(c => c.name), ['Fox', 'beIN']);
});

test('the page renders every channel with provider buttons and never a player link', async () => {
  const { ui, view } = harness();
  await ui.ready;
  assert.equal(ui.count(), data.channels.length);
  ui.render(view, '');
  assert.match(view.innerHTML, /Pay TV &amp; Kayo/);
  assert.equal((view.innerHTML.match(/class="paytv-channel"/g) || []).length, data.channels.length);
  assert.match(view.innerHTML, /kayosports\.com\.au/);
  const watchLinks = [...view.innerHTML.matchAll(/class="btn btn-more paytv-watch" href="([^"]+)"/g)];
  assert(watchLinks.length > 0);
  assert(watchLinks.every(([, url]) => data.providers.some(provider => provider.url === url)));
  // A category filter narrows the list
  ui.render(view, 'Sports');
  const sports = data.channels.filter(c => c.cat === 'Sports').length;
  assert.equal((view.innerHTML.match(/class="paytv-channel"/g) || []).length, sports);
});

test('the featured Foxtel filter lists the requested channels and supports their search aliases', async () => {
  const { ui, view } = harness();
  await ui.ready;
  ui.render(view, 'featured');
  assert.match(view.innerHTML, /class="chip chip-accent active" href="#paytv\/featured"/);
  const numbers = [...view.innerHTML.matchAll(/class="paytv-num">(\d+)/g)].map(([, number]) => Number(number));
  assert.deepEqual(numbers, [106, 108, 112, 114, 501, 502, 503, 504, 505, 506, 507, 509, 510]);
  for (const number of [501, 502, 503, 504, 505, 506, 507, 510]) {
    const channel = data.channels.find(c => c.num === number);
    const [, search] = ui.channelHTML(channel).match(/data-search="([^"]+)"/);
    assert(search.includes(number === 510 ? 'espn 2' : `fox sports ${number}`));
  }
});

test('channel markup escapes names and links only to the provider site', async () => {
  const { ui } = harness();
  await ui.ready;
  const html = ui.channelHTML({ num: 501, name: '<img onerror=bad()>', cat: 'Sports', pkg: 'Sports', on: ['kayo'], note: '' });
  assert(!html.includes('<img'));
  assert.match(html, /&lt;img/);
  assert.match(html, /href="https:\/\/kayosports\.com\.au\/"/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
});

test('a failed directory load shows a recoverable message', async () => {
  const { ui, view } = harness({}, false);
  await ui.ready;
  ui.render(view, '');
  assert.match(view.innerHTML, /Please reload/);
});
