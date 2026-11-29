import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { trimGuide, createHandler } = await import('../netlify/functions/paytv-guide.mjs');
const channels = JSON.parse(readFileSync(new URL('../public/data/channels.json', import.meta.url), 'utf8'));
const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');

test('Pay TV Australia: only official or licensed free streams, one per Foxtel channel number', () => {
  const pay = channels.filter(c => c.fx);
  assert.ok(pay.length >= 15, `${pay.length} pay TV channels`);
  assert.equal(new Set(pay.map(c => c.fx)).size, pay.length, 'one stream per Foxtel number');
  for (const c of pay) {
    const host = new URL(c.u).host;
    assert.match(c.u, /^https:\/\//, c.n);
    assert.doesNotMatch(host, /^\d+\.\d+\.\d+\.\d+|:\d+$|aynaott|iptvnetwork|mcquack|workers\.dev|short\.gy|s\.gy$|freem3u|\.xyz$|\.top$/, `${c.n}: ${host}`);
    assert.ok(!/^fox ?(8|sports|cricket|league|footy)|^showcase|^lifestyle|^espn|^fox news|^discovery channel/i.test(c.n), `${c.n} has no free stream`);
  }
  // Australia stays exactly Matt Huisman's list: pay TV channels from elsewhere don't count as Australian
  for (const c of pay.filter(c => c.cc === 'au')) assert.match(c.u, /^https:\/\/[ic]\.mjh\.nz\//, c.n);
  assert.match(app, /fx: 526 \+ i/, 'SKY Racing 1 and 2 are Foxtel 526 and 527');
});

test('pay TV guide keeps only the asked-for channels, the next 36 hours, and the show name', () => {
  const xml = `<tv><channel id="GBAA1"><display-name>CNN</display-name></channel><channel id="GBBB2"><display-name>Other</display-name></channel>
    <programme channel="GBAA1" start="20261129090000 +0000" stop="20261129100000 +0000"><title>CNN</title><sub-title>Newsroom &amp; More</sub-title><desc>Live.</desc></programme>
    <programme channel="GBAA1" start="20261129060000 +0000" stop="20261129070000 +0000"><title>Old</title></programme>
    <programme channel="GBAA1" start="20261205090000 +0000" stop="20261205100000 +0000"><title>Too far</title></programme>
    <programme channel="GBBB2" start="20261129090000 +0000" stop="20261129100000 +0000"><title>Not asked</title></programme></tv>`;
  const out = trimGuide(xml, ['GBAA1'], Date.UTC(2026, 10, 29, 9, 30));
  assert.match(out, /<channel id="GBAA1"><display-name>CNN<\/display-name><\/channel>/);
  assert.match(out, /<title>Newsroom &amp; More<\/title><desc>Live\.<\/desc>/);
  assert.doesNotMatch(out, /Old|Too far|Not asked|GBBB2/);
});

test('pay TV guide refuses bad ids and reports a failed source without caching it', async () => {
  const handler = createHandler(async () => new Response('down', { status: 503 }));
  assert.equal((await handler(new Request('https://x.test/api/paytv-guide?ids=<script>'))).status, 400);
  const res = await handler(new Request('https://x.test/api/paytv-guide?ids=GBBD8000016N'));
  assert.equal(res.status, 502); assert.equal(res.headers.get('cache-control'), 'no-store');
});
