import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { buildDirectory } = await import('../scripts/build-paytv-astro.mjs');
const { trimGuide, createHandler } = await import('../netlify/functions/astro-guide.mjs');

const data = JSON.parse(readFileSync(new URL('../public/data/paytv-astro.json', import.meta.url), 'utf8'));
const source = JSON.parse(readFileSync(new URL('../channel-sources/paytv-astro.json', import.meta.url), 'utf8'));
const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');

// Every channel the directory was asked for (the user's list, grouped the same way)
const WANTED = [
  'HBO', 'Cinemax', 'HBO Family', 'HBO Hits', 'Showcase Movies', 'HITS Movies', 'BOO HD', 'tvN Movies HD',
  'Celestial Movies HD', 'Astro Citra', 'Astro Vellithirai', 'Warner TV HD', 'AXN HD', 'Lifetime HD', 'KIX HD',
  'Paramount Network',
  'Astro Arena', 'Astro Arena 2', 'Astro SuperSport', 'Astro SuperSport 2', 'Astro SuperSport 3',
  'Astro SuperSport 4', 'Astro SuperSport 5', 'Astro SuperSport Plus', 'Astro Cricket', 'beIN Sports HD',
  'beIN Sports 2 HD', 'beIN Sports 3 HD', 'SPOTV', 'SPOTV2 HD', 'Eurosport HD', 'WWE Network HD',
  'Golf Channel HD', 'Premier Sports HD',
  'Discovery Channel', 'Discovery Asia', 'National Geographic', 'National Geographic Wild', 'Animal Planet HD',
  'BBC Earth HD', 'History HD', 'TLC HD', 'Food Network HD', 'Asian Food Network HD', 'HGTV HD',
  'BBC Lifestyle HD', 'Crime & Investigation HD', 'DMAX HD',
  'Astro Awani', 'CNN HD', 'BBC World News HD', 'Sky News', 'Al Jazeera English HD', 'CNBC Asia HD', 'Bloomberg',
  'ABC Australia', 'CNA', 'DW English', 'France 24 English', 'CGTN HD',
  'Cartoon Network', 'Nickelodeon', 'Nick Jr.', 'Boomerang HD', 'Astro Ceria', 'Moonbug Kids', 'TA-DAA!',
];

test('Pay TV Astro: every asked-for channel, one stream per number, Astro addresses only', () => {
  assert.equal(data.country, 'Malaysia');
  assert.equal(data.counts.channels, WANTED.length, 'the directory carries exactly the channels asked for');
  const names = new Set(data.channels.map(c => c.name));
  for (const wanted of WANTED) assert.ok(names.has(wanted), `${wanted} is in the directory`);
  const numbers = data.channels.map(c => c.num);
  assert.equal(new Set(numbers).size, numbers.length, 'one entry per Astro channel number');
  for (const c of data.channels) {
    assert.match(c.tvg, /^[A-Za-z][A-Za-z0-9+!.-]{0,31}$/, `${c.name}: guide id`);
    if (c.url) {
      assert.match(c.url, /^https:\/\/(linearjitp-playback\.astro\.com\.my\/|awanitv\.akamaized\.net\/)/, `${c.name}: Astro's own server only`);
      assert.ok(!c.url.startsWith('http://'), `${c.name}: https stream`);
    } else {
      assert.ok(c.note, `${c.name}: a subscription-only channel says why it has no stream`);
    }
  }
  // The same channel never appears twice in the app's channel list under two names
  const urls = data.channels.filter(c => c.url).map(c => c.url);
  assert.equal(new Set(urls).size, urls.length, 'no duplicate stream URLs');
});

test('Pay TV Astro: the app loads the directory, renders the page and trims the guide', () => {
  assert.match(app, /fetch\('\/data\/paytv-astro\.json'\)/, 'the app loads the directory');
  assert.match(app, /case 'paytv-astro': renderPayTvAstro\(\); break;/, 'the page has a route');
  assert.match(app, /\/api\/astro-guide\?ids='/, 'the page loads its guide from /api/astro-guide');
  assert.match(app, /KODIPROP:inputstream\.adaptive\.license_type=clearkey/, 'the VLC export carries the clearkey lines');
});

test('Pay TV Astro: the build refuses restream hosts, bad numbers and stray keys', () => {
  const base = source.channels[0];
  assert.throws(() => buildDirectory({ ...source, channels: [{ ...base, num: 411, url: 'http://axcestv.vip:8080/freeview/axcestv/594', ck: 'https://x/' }] }),
    /Astro's own CDN or Awani's server/);
  assert.throws(() => buildDirectory({ ...source, channels: [{ ...base, num: 411, name: 'Twice' }, { ...base, num: 411, name: 'Twice again' }] }), /Duplicate channel number/);
  assert.throws(() => buildDirectory({ ...source, channels: [{ ...base, num: 411, url: '', ck: 'https://x/' }] }), /clearkey licence without a stream/);
  assert.throws(() => buildDirectory({ ...source, country: 'Australia' }), /Malaysian/);
});

test('Astro guide keeps only the asked-for channels, the next 36 hours, and the show name', () => {
  const xml = `<tv><channel id="AstroAwani"><display-name>Astro Awani HD</display-name></channel><channel id="Other"><display-name>Other</display-name></channel>
    <programme channel="AstroAwani" start="20261210090000 +0000" stop="20261210100000 +0000"><title>Astro Awani HD</title><sub-title>Buletin Awani</sub-title><desc>Berita.</desc></programme>
    <programme channel="AstroAwani" start="20261210060000 +0000" stop="20261210070000 +0000"><title>Old</title></programme>
    <programme channel="AstroAwani" start="20261216090000 +0000" stop="20261216100000 +0000"><title>Too far</title></programme>
    <programme channel="Other" start="20261210090000 +0000" stop="20261210100000 +0000"><title>Not asked</title></programme></tv>`;
  const out = trimGuide(xml, ['AstroAwani'], Date.UTC(2026, 11, 10, 9, 30));
  assert.match(out, /<channel id="AstroAwani"><display-name>Astro Awani HD<\/display-name><\/channel>/);
  assert.match(out, /<title>Buletin Awani<\/title><desc>Berita\.<\/desc>/);
  assert.doesNotMatch(out, /Old|Too far|Not asked|Other/);
});

test('Astro guide refuses bad ids and reports a failed source without caching it', async () => {
  const handler = createHandler(async () => new Response('down', { status: 503 }));
  assert.equal((await handler(new Request('https://x.test/api/astro-guide?ids=<script>'))).status, 400);
  const res = await handler(new Request('https://x.test/api/astro-guide?ids=AstroAwani'));
  assert.equal(res.status, 502); assert.equal(res.headers.get('cache-control'), 'no-store');
});
