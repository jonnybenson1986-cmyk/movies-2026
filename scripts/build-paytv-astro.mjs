// Builds public/data/paytv-astro.json from channel-sources/paytv-astro.json.
//   node scripts/build-paytv-astro.mjs
// The directory carries Astro's (Malaysia) subscription channels from the faizalrozihan/astro-go playlist: the ones
// with an Astro Go stream point at Astro's own linear CDN (with the clearkey licence the VLC/Kodi export needs);
// the ones without a stream are listed as subscription-only. 'guide' is the channel's id in the XMLTV guide
// (AqFad2811/myiptv astro.xml) when it differs from the playlist's tvg-id; /api/astro-guide trims that guide to them.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATEGORIES = ['Movies', 'Entertainment', 'Sports', 'Documentary', 'Lifestyle', 'News', 'Kids'];

export function buildDirectory(source) {
  if (source.country !== 'Malaysia') throw new Error('Expected the Malaysian (Astro) pay TV directory');
  if (!/^https:\/\//.test(source.epgSource || '')) throw new Error('The XMLTV guide needs an https address');
  if (!Array.isArray(source.channels) || !source.channels.length) throw new Error('No channels listed');

  const numbers = new Set(), names = new Set(), tvgIds = new Set(), channels = [];
  for (const channel of source.channels) {
    const { num, name, cat, tvg, guide = '', logo = '', url = '', ck = '', note = '' } = channel;
    if (!Number.isInteger(num) || num < 100 || num > 999) throw new Error(`${name}: bad channel number ${num}`);
    if (numbers.has(num)) throw new Error(`Duplicate channel number ${num} (${name})`);
    if (!name || names.has(name)) throw new Error(`Missing or duplicate channel name: ${name}`);
    if (!CATEGORIES.includes(cat)) throw new Error(`${name}: unknown category ${cat}`);
    if (!/^[A-Za-z][A-Za-z0-9+!.-]{0,31}$/.test(tvg)) throw new Error(`${name}: bad tvg-id ${tvg}`);
    if (tvgIds.has(tvg)) throw new Error(`Duplicate tvg-id ${tvg} (${name})`);
    if (guide && !/^[A-Za-z][A-Za-z0-9+.-]{0,31}$/.test(guide)) throw new Error(`${name}: bad guide id ${guide}`);
    if (url && !/^https:\/\/[\w.-]+astro\.com\.my\/|^https:\/\/awanitv\.akamaized\.net\//.test(url))
      throw new Error(`${name}: stream must be Astro's own CDN or Awani's server, not ${url}`);
    if (url && /astro\.com\.my\//.test(url) && !ck)
      throw new Error(`${name}: an Astro Go stream needs its clearkey licence for the export`);
    if (!url && ck) throw new Error(`${name}: a clearkey licence without a stream`);
    if (logo && !/^https:\/\//.test(logo)) throw new Error(`${name}: logo must be https`);
    if (note && /[\r\n<]/.test(note)) throw new Error(`${name}: bad note`);
    numbers.add(num); names.add(name); tvgIds.add(tvg);
    channels.push({ num, name, cat, tvg, guide, logo, url, ck, note });
  }
  channels.sort((a, b) => a.num - b.num);

  const withStream = channels.filter(c => c.url).length;
  const guideIds = [...new Set(channels.map(c => c.guide || c.tvg))];
  const byCategory = Object.fromEntries(CATEGORIES.map(c => [c, channels.filter(x => x.cat === c).length]).filter(([, n]) => n));
  return {
    country: source.country,
    provider: 'Astro',
    updated: source.updated,
    note: source.note,
    epg: '/api/astro-guide',
    counts: { channels: channels.length, withStream, byCategory },
    channels,
    guideIds,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const source = JSON.parse(readFileSync(join(root, 'channel-sources/paytv-astro.json'), 'utf8'));
  const directory = buildDirectory(source);
  writeFileSync(join(root, 'public/data/paytv-astro.json'), JSON.stringify(directory, null, 1) + '\n');
  const { channels, withStream, byCategory } = directory.counts;
  console.log(`Wrote ${channels} Astro (Malaysia) pay TV channels (${withStream} with an Astro Go stream); ` +
    Object.entries(byCategory).map(([cat, n]) => `${cat} ${n}`).join(', '));
}
