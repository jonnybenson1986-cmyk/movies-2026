// Builds public/data/paytv-au.json from channel-sources/paytv-au.json.
//   node scripts/build-paytv.mjs
// The directory lists Australian subscription channels (Foxtel numbers, plus the Kayo live channels that have no
// number of their own) so the app can show where each one legally lives. It stores no stream addresses: every entry
// points at the provider's own app or website, which is what the Watch buttons open.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const CATEGORIES = ['Sports', 'News', 'Movies', 'Entertainment', 'Kids', 'Documentary', 'Lifestyle', 'Music'];
const PROVIDER_IDS = ['foxtel', 'kayo', 'binge', 'stan', 'fetch', 'bein'];

export function buildDirectory(source) {
  if (source.country !== 'Australia') throw new Error('Expected the Australian pay TV directory');
  if (!Array.isArray(source.providers) || !source.providers.length) throw new Error('No providers listed');
  if (!Array.isArray(source.channels) || !source.channels.length) throw new Error('No channels listed');

  const ids = new Set();
  for (const provider of source.providers) {
    if (!provider.id || ids.has(provider.id)) throw new Error(`Bad or duplicate provider id: ${provider.id}`);
    if (!PROVIDER_IDS.includes(provider.id)) throw new Error(`Unknown provider: ${provider.id}`);
    if (!/^https:\/\//.test(provider.url || '')) throw new Error(`Provider ${provider.id} needs an https address`);
    ids.add(provider.id);
  }

  const numbers = new Set(), names = new Set(), channels = [];
  for (const channel of source.channels) {
    const { num = null, name, cat, pkg = '', on = [], note = '' } = channel;
    if (!name || names.has(name)) throw new Error(`Missing or duplicate channel name: ${name}`);
    if (!CATEGORIES.includes(cat)) throw new Error(`${name}: unknown category ${cat}`);
    if (!on.length) throw new Error(`${name}: no provider`);
    for (const id of on) if (!ids.has(id)) throw new Error(`${name}: unknown provider ${id}`);
    if (num !== null) {
      if (!Number.isInteger(num) || num < 100 || num > 999) throw new Error(`${name}: bad channel number ${num}`);
      if (numbers.has(num)) throw new Error(`Duplicate channel number ${num} (${name})`);
      numbers.add(num);
    }
    names.add(name);
    channels.push({ num, name, cat, pkg, on, note });
  }
  channels.sort((a, b) => (a.num === null) - (b.num === null) || (a.num ?? 0) - (b.num ?? 0) || a.name.localeCompare(b.name));

  const byProvider = Object.fromEntries(source.providers.map(p => [p.id, channels.filter(c => c.on.includes(p.id)).length]));
  const byCategory = Object.fromEntries(CATEGORIES.map(c => [c, channels.filter(x => x.cat === c).length]).filter(([, n]) => n));
  return {
    country: source.country,
    updated: source.updated,
    note: source.note,
    providers: source.providers.map(p => ({ ...p, count: byProvider[p.id] })),
    counts: { channels: channels.length, numbered: numbers.size, byCategory, byProvider },
    channels,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const source = JSON.parse(readFileSync(join(root, 'channel-sources/paytv-au.json'), 'utf8'));
  const directory = buildDirectory(source);
  writeFileSync(join(root, 'public/data/paytv-au.json'), JSON.stringify(directory, null, 1) + '\n');
  const { channels, numbered, byProvider } = directory.counts;
  console.log(`Wrote ${channels} Australian pay TV channels (${numbered} with a Foxtel number); ` +
    Object.entries(byProvider).map(([id, n]) => `${id} ${n}`).join(', '));
}
