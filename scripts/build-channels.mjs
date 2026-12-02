// Builds public/data/channels.json for the app from playlists/*.m3u and playlists/*.xspf (VLC).
//   node scripts/build-channels.mjs           use the playlists in the repo
//   node scripts/build-channels.mjs --fetch   first refresh the playlists from their sources (used on every Netlify deploy)
// Sources: iptv-org (publicly available channels worldwide), Free-TV/IPTV (free-to-air and free ad-supported
// channels), the free ad-supported services Samsung TV Plus, Pluto TV, Roku and Tubi (generated playlists), and
// Matt Huisman's lists (i.mjh.nz: the networks' own free live streams) for Australia and New Zealand, plus Aria's
// stable playlist (official-source and stable public streams worldwide; deliberately not the extended portal list).
// Australia's Matt Huisman list remains the preferred source; Free-TV/IPTV's additional Australian free channels
// are now included as a fallback/supplement, with duplicate stream URLs discarded. Other countries continue to
// use the existing source merge. (The app adds SKY Racing 1 and 2 itself.)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const decode = s => s
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n))
  .replace(/&amp;/g, '&').trim();

const CATEGORIES = [
  ['Sports', /sport|espn|racing|golf|nba|nfl|nhl|mlb|ufc|wwe|fight|football|soccer|cricket|tennis|f1|motor|olympic|futbol|fútbol|deportes|bein|eurosport|arena|stadium|tvg|fox sports|dazn/i],
  ['News', /news|cnn|bbc world|al jazeera|euronews|bloomberg|cnbc|sky news|france 24|dw |nbc news|abc news|cbs news|noticias|nachrichten|haber|24\/7|weather/i],
  ['Movies', /movie|film|cinema|cine|kino|hollywood|bollywood|thriller|horror|western|action|classic tv|flix|scream|crime/i],
  ['Kids', /kid|cartoon|anime|junior|toon|baby|nick|disney|cbeebies|pbs kids|family|pokemon|spongebob|teletubbies|garfield/i],
  ['Music', /music|mtv|vevo|radio|hits|\bfm\b|rock|jazz|hip hop|country|karaoke|concert|vh1|clubbing/i],
  ['Documentary', /docu|history|nature|science|discovery|nat geo|wild|animal|planet|space|explore|curiosity/i],
  ['Comedy & Series', /comedy|sitcom|series|drama|replay|novela|reality|tv land|game show|retro|80s|90s|00s|star trek|baywatch/i],
  ['Lifestyle', /food|cook|kitchen|travel|home|garden|fashion|lifestyle|outdoor|fishing|hunting|auto|car|tastemade/i],
  ['Religious', /church|god|gospel|christ|islam|quran|bible|faith|catholic|daystar|tbn|hope|ewtn/i],
];

const MERGE = {
  Series: 'Comedy & Series', Comedy: 'Comedy & Series', Classic: 'Movies',
  Business: 'News', Legislative: 'News', Family: 'Kids', Animation: 'Kids',
  Cooking: 'Lifestyle', Travel: 'Lifestyle', Outdoor: 'Lifestyle', Auto: 'Lifestyle', Relax: 'Lifestyle',
  Education: 'Documentary', Science: 'Documentary', Culture: 'Documentary',
  Shop: 'Lifestyle', Weather: 'News', Public: 'News', Interactive: 'Entertainment',
};

const sourceOf = url => {
  if (/jmp2\.uk\/plu-|pluto/i.test(url)) return 'Pluto TV';
  if (/jmp2\.uk\/stvp-|samsung/i.test(url)) return 'Samsung TV Plus';
  if (/jmp2\.uk\/rok-/i.test(url)) return 'Roku';
  if (/tubi/i.test(url)) return 'Tubi';
  if (/roku/i.test(url)) return 'Roku';
  if (/plex/i.test(url)) return 'Plex';
  return '';
};

const FAST = 'https://raw.githubusercontent.com/BuddyChewChew/app-m3u-generator/refs/heads/main/playlists';
// file in playlists/  ->  where it is refreshed from
const SOURCES = {
  'iptv-org.m3u': 'https://iptv-org.github.io/iptv/index.m3u',
  'free-tv.m3u': 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8',
  'fast-samsung.m3u': `${FAST}/samsungtvplus_all.m3u`,
  'fast-pluto.m3u': `${FAST}/plutotv_all.m3u`,
  'fast-roku.m3u': `${FAST}/roku_all.m3u`,
  'fast-tubi.m3u': `${FAST}/tubi_all.m3u`,
  'mjh-au.m3u': 'https://i.mjh.nz/au/all/raw-tv.m3u8',
  'mjh-nz.m3u': 'https://i.mjh.nz/nz/raw-tv.m3u8',
  'mjh-combined.m3u': 'https://i.mjh.nz/all/raw-tv.m3u8',
  'aria.m3u': 'https://theariatv.github.io/aria.m3u',
};
// How each extra playlist is read. countryGroups: its groups are countries, not kinds of channel. cc: every channel's country.
const EXTRA = {
  'free-tv.m3u': { countryGroups: true },
  // Aria's stable playlist only; exclude aria+.m3u because it includes unstable Xtream Codes/Stalker portal entries.
  'aria.m3u': { countryGroups: true },
  'fast-samsung.m3u': { countryGroups: true }, 'fast-pluto.m3u': { countryGroups: true },
  'fast-roku.m3u': { cc: 'us' }, 'fast-tubi.m3u': { cc: 'us' },
  // Matt Huisman's lists. Groups are Australian cities, "Au" (national and pop-up channels), "Nz" and "World". The
  // user-agent lines are for an Apple TV app: the same addresses play in a browser without them.
  // Groups decide the country: a city or "Au" is Australia, "Nz" is New Zealand, "World" is international (DW, CNA,
  // Redbull TV, Al Jazeera are not Australian channels even though his AU list carries them).
  'mjh-au.m3u': { mjh: true, noHeaders: true, home: true },
  'mjh-nz.m3u': { mjh: true, noHeaders: true },
  // Matt Huisman's combined list: Australia, NZ Freeview and a few world news channels in one file (284 channels).
  // Its groups decide the country (Au/Nz/World, or a city, which is Australian); the AU list above still leads, so
  // its names win for the channels both files carry.
  'mjh-combined.m3u': { mjh: true, noHeaders: true, home: true },
};
const HOME = 'au';   // this country's channels come only from the playlists marked home

// ---- Pay TV Australia: the channels in Foxtel's lineup (its guide, i.mjh.nz/Foxtel/epg.xml) that their owners also
// stream free, found in the lists above. Each one only from the addresses listed for it, best first: the networks'
// own free streams (i.mjh.nz), the channel's own servers, and the licensed free services (Samsung TV Plus and co).
// Foxtel's own channels (FOX8, Fox Sports, Showcase, Lifestyle...) have no free stream: the copies of them in public
// lists are unlicensed, so they are never matched. SKY Racing 1 and 2 (526, 527) are the app's own built-in streams.
const MJH = /^https:\/\/[ic]\.mjh\.nz\//, STVP_GB = /^https:\/\/jmp2\.uk\/stvp-GB/, STVP_US = /^https:\/\/jmp2\.uk\/stvp-US/;
const FREE_SERVICE = /^https:\/\/(jmp2\.uk\/(stvp|plu|rok)-|[\w.-]+\.pluto\.tv\/|[\w.-]+\.tubi\.io\/|[\w.-]+\.samsung\.wurl\.(com|tv)\/)/;
export const PAY_TV = [
  // [Foxtel number, name pattern, allowed addresses (best first)]
  [115, /^seinfeld$/i, [MJH]],
  [134, /^nature time$/i, [FREE_SERVICE]],
  [135, /^real crime$/i, [/^https:\/\/jmp2\.uk\/rok-/, FREE_SERVICE]],   // (Samsung's UK one refuses other countries)
  [143, /^discovery turbo( tv)?$/i, [STVP_US, FREE_SERVICE]],
  [150, /^csi( crime scene investigation)?$/i, [MJH]],
  [176, /^tvsn$/i, [/^https:\/\/tvsnhlslive[\w-]*\.akamaized\.net\//]],
  [182, /^good\.?$/i, [MJH]],
  [528, /thoroughbred central/i, [MJH, /^https:\/\/skylivetab[\w-]*\.akamaized\.net\//]],
  [529, /^racing\.?com$/i, [MJH, /^https:\/\/racingvic-i\.akamaized\.net\//]],
  [600, /^news ?24$/i, [/^https:\/\/skynewsau-live[\w-]*\.akamaized\.net\//]],
  [601, /^news ?24 weather$/i, [/^https:\/\/skynewsau-live[\w-]*\.akamaized\.net\//]],
  [603, /^news ?24 world$/i, [/^https:\/\/skynewsau-live[\w-]*\.akamaized\.net\//]],
  [604, /^sky news$/i, [STVP_GB, STVP_US]],
  [606, /^bbc news$/i, [MJH, /^https:\/\/vs-hls-push-[\w.-]+\.(akamaized\.net|bbci\.co\.uk)\//]],
  [609, /^cnn( international)?$/i, [STVP_GB]],
  [613, /^nbc news now$/i, [STVP_US, /^https:\/\/[\w.-]+\.tubi\.io\//]],
  [620, /^cnbc$/i, [STVP_GB]],
  [621, /^bloomberg( tv| television)?$/i, [MJH, /^https:\/\/[\w.-]*bloomberg\.com\//]],
  [651, /^al jazeera( english)?$/i, [MJH, /^https:\/\/live-hls-apps-aje-[\w.-]+\.getaj\.net\//]],
  [653, /^cgtn$/i, [/^https:\/\/[\w.-]+\.cgtn\.com\//]],
  [656, /^nhk world[- ]japan$/i, [/^https:\/\/[\w.-]+\.nhkworld\.jp\//]],
  [658, /^gb news$/i, [/^https:\/\/[\w-]*samsungau[\w-]*\.amagi\.tv\//, STVP_GB]],
];
const payTv = new Map();   // Foxtel number -> best stream found so far { rank, meta, url, home }
function considerPayTv(meta, url, home) {
  const name = meta.name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  for (const [no, re, hosts] of PAY_TV) {
    if (!re.test(name)) continue;
    const rank = hosts.findIndex(h => h.test(url));
    if (rank >= 0 && !(payTv.get(no)?.rank <= rank)) payTv.set(no, { rank, meta, url, home });
  }
}
// Country groups written as names (Plex), for playlists whose channel ids don't end in a country code
const GROUP_CC = { australia: 'au', nz: 'nz', 'new zealand': 'nz', canada: 'ca', 'united kingdom': 'gb', uk: 'gb', mexico: 'mx', spain: 'es', france: 'fr', 'united states': 'us', usa: 'us' };
const MJH_CC = { au: 'au', nz: 'nz', world: '' };
if (process.argv.includes('--fetch')) {
  for (const [file, url] of Object.entries(SOURCES)) {
    try {
      const res = await fetch(url);
      const text = await res.text();
      if (!res.ok || !text.startsWith('#EXTM3U')) throw new Error(`HTTP ${res.status}`);
      writeFileSync(join(root, 'playlists', file), text);
      console.log(`refreshed playlists/${file} (${(text.length / 1e6).toFixed(1)} MB)`);
    } catch (e) { console.warn(`could not refresh ${file} (${e.message}); using the copy in the repo`); }
  }
}

const channels = [];
const seen = new Set();
// URLs that scripts/probe-streams.mjs found loadable in a browser (manifest 200 + CORS); flagged `v: 1`
const probePath = join(root, 'playlists/probe.json');
const probe = existsSync(probePath) ? JSON.parse(readFileSync(probePath, 'utf8')) : {};
const verified = new Set(Array.isArray(probe) ? probe : probe.verified || []);   // (older probe files were a plain list)
const noCors = new Set(probe.noCors || []), dead = new Set(probe.dead || []);
// http:// streams whose server also answers on https:// (found by the probe): the app can only play https
const upgrade = new Set(probe.upgrade || []);

// Shared by both parsers. `raw` has name, url, group, quality?, tvgId?, logo?, ua?, rf?
function auNameKey(name) {
  const key = name.toLowerCase().replace(/\s*\([^)]*\)/g, ' ').replace(/[^a-z0-9]/g, '');
  return ({ abctv: 'abc', channel9: 'nine', channel31: 'c31melbourne', '10hd': '10', '10sydney': '10' })[key] || key;
}
function add({ name, url, group = '', quality = '', tvgId = '', logo = '', ua, rf, isPlaylist = false, cc = '', looseGroups = false, freeIntl = false }) {
  if (!url) return;
  const upgraded = upgrade.has(url);
  if (upgraded) url = url.replace(/^http:/, 'https:');
  const key = /^https:\/\/jmp2\.uk\//.test(url) ? url.replace(/\.m3u8$/, '') : url;   // the same redirect, listed with and without .m3u8
  if (seen.has(key)) return;
  // Keep one Australian listing per channel, not one per URL. The home playlist wins unless its stream
  // was marked dead by the probe; in that case a working Free-TV/IPTV alternative replaces it.
  if (cc === 'au') {
    const nameKey = auNameKey(name);
    const existing = channels.find(c => c.cc === 'au' && auNameKey(c.n) === nameKey);
    if (existing) {
      if (dead.has(existing.u) && !dead.has(url)) {
        const fx = existing.fx;
        Object.assign(existing, { n: name, u: url, ...(quality && { q: quality }), ...(tvgId && { t: tvgId }), ...(logo && { l: logo }), ...(fx && { fx }) });
        seen.add(key);
      }
      return;
    }
  }
  seen.add(key);
  const known = g => (MERGE[g] || CATEGORIES.some(([c]) => c === g) || g === 'Entertainment' ? g : CATEGORIES.find(([, re]) => re.test(g))?.[0] || '');
  const category = (group && !/general|undefined/i.test(group) ? (looseGroups ? known(group) : group) : '')
    || CATEGORIES.find(([, re]) => re.test(name))?.[0] || 'Entertainment';
  // Fields that hold their default (Entertainment, '', 0) are left out: with ~18,000 channels that saves several
  // hundred KB that every device downloads and reads at launch (the app reads a missing field as the default).
  const cat = MERGE[category] || category, source = sourceOf(url);
  channels.push({
    n: name,
    u: url,
    ...(cat !== 'Entertainment' && { c: cat }),
    ...(quality && { q: quality }),
    ...(source && { s: source }),
    ...(freeIntl && { fi: 1, s: 'Nexonic IPTV' }),
    // Streams that need custom headers or plain http won't play inside an https web app
    // (unless the probe found the stream loads fine in a browser without them).
    ...((ua || rf) && !verified.has(url) && { h: 1 }),
    ...(isPlaylist && { p: 1 }),
    ...(verified.has(url) && { v: 1 }),
    ...(noCors.has(url) && { nc: 1 }),
    ...(dead.has(url) && { dd: 1 }),
    ...(upgraded && { up: 1 }),
    ...(cc && { cc }),
    ...(tvgId && { t: tvgId }),
    ...(logo && { l: logo }),
    // Header values are kept so "Open in VLC" playlists can send them (browsers can't)
    ...(ua && { ua }),
    ...(rf && { rf }),
  });
}
const cleanName = title => title.replace(/\s*\(\d{3,4}p\)/, '').replace(/\s*\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();

const files = readdirSync(join(root, 'playlists'));

// 1) M3U first: richest data (tvg-id for the TV guide, logos, headers). iptv-org leads, so its details win for a shared stream.
// The home country's playlists lead (so their names and guide ids win for a stream another list also has), then iptv-org.
const rank = f => (EXTRA[f]?.home ? 0 : f === 'iptv-org.m3u' ? 1 : 2);
const m3us = files.filter(f => /\.m3u8?$/i.test(f)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
// A channel's country as the app works it out: its own field, else the ".au" ending of its guide id (iptv-org)
const countryOf = m => m.cc || /\.([a-z]{2})(?:@|$)/i.exec(m.tvgId || '')?.[1]?.toLowerCase() || '';
for (const file of m3us) {
  const extra = EXTRA[file] || {};
  let meta = null;
  for (const line of readFileSync(join(root, 'playlists', file), 'utf8').split(/\r?\n/)) {
    const l = line.trim();
    if (l.startsWith('#EXTINF')) {
      const attr = k => l.match(new RegExp(`${k}="([^"]*)"`))?.[1] || '';
      const title = l.slice(l.lastIndexOf(',') + 1).trim(), group = attr('group-title');
      let country = (attr('tvg-country') || attr('channel-id').match(/-([a-z]{2})$/)?.[1] || GROUP_CC[group.toLowerCase()] || extra.cc || '').toLowerCase();
      let name = cleanName(title.replace(/\s*[\u24B6-\u24E9]/g, ''));
      if (extra.mjh) {   // a city group is that city's version of a network: "Seven (Melbourne)"
        const g = group.toLowerCase();
        country = extra.cc || (g in MJH_CC ? MJH_CC[g] : 'au');
        if (!(g in MJH_CC) && group && !/\(/.test(name)) name += ` (${group})`;   // (unless it already names its area)
      }
      meta = { name, quality: title.match(/\((\d{3,4}p)\)/)?.[1] || '', group: extra.countryGroups || extra.mjh ? '' : group.split(';')[0], looseGroups: file !== 'iptv-org.m3u', freeIntl: file === 'nexonic-free-international.m3u', tvgId: attr('tvg-id'), logo: attr('tvg-logo'),
        cc: /^[a-z]{2}$/.test(country) ? (country === 'uk' ? 'gb' : country) : '' };
    } else if (l.startsWith('#EXTVLCOPT') && meta && !extra.noHeaders) {
      const m = /^#EXTVLCOPT:http-(user-agent|referrer)=(.*)$/.exec(l);
      if (m) meta[m[1] === 'referrer' ? 'rf' : 'ua'] = m[2];
    } else if (l && !l.startsWith('#') && meta) {
      considerPayTv(meta, l, !!extra.home);
      const homeElsewhere = !extra.home && countryOf(meta) === HOME && !['free-tv.m3u', 'aria.m3u'].includes(file);   // approved public-source lists may supplement Australia's preferred Matt Huisman list
      if (!homeElsewhere && !/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(l)) add({ ...meta, url: l });   // YouTube pages aren't streams a player can open
      meta = null;
    }
  }
}

// Pay TV Australia: mark each chosen stream with its Foxtel number (adding the stream if the lists above left it out,
// for example an Australian channel from outside the Australian list, which then doesn't count as Australian)
for (const [no, { meta, url, home }] of [...payTv].sort((a, b) => a[0] - b[0])) {
  let entry = channels.find(c => c.u === url || c.u === url.replace(/\.m3u8$/, ''));
  if (!entry) {
    add({ ...meta, url, cc: !home && countryOf(meta) === HOME ? '' : meta.cc, tvgId: !home && countryOf(meta) === HOME ? '' : meta.tvgId });
    entry = channels.find(c => c.u === url);
  }
  if (entry) entry.fx = no;
}

// 2) VLC .xspf playlists fill in anything the M3U didn't have
for (const file of files.filter(f => f.endsWith('.xspf'))) {
  const xml = readFileSync(join(root, 'playlists', file), 'utf8');
  for (const [, body] of xml.matchAll(/<track>([\s\S]*?)<\/track>/g)) {
    const url = decode(body.match(/<location>([^<]*)<\/location>/)?.[1] || '');
    const rawTitle = decode(body.match(/<title>([^<]*)<\/title>/)?.[1] || '');
    const creator = decode(body.match(/<creator>([^<]*)<\/creator>/)?.[1] || '');
    const options = [...body.matchAll(/<vlc:option>([^<]*)<\/vlc:option>/g)].map(m => decode(m[1]));
    const isPlaylist = /\.m3u$/i.test(url);
    const title = rawTitle || (isPlaylist ? 'iptv-org: All Channels' : url.split('/').pop());
    const opt = prefix => options.find(o => o.startsWith(prefix))?.slice(prefix.length);
    add({
      name: cleanName(title), url, isPlaylist,
      quality: title.match(/\((\d{3,4}p)\)/)?.[1] || '',
      group: creator.match(/group-title="([^"]*)"/)?.[1]?.split(';')[0] || '',
      ua: opt('http-user-agent='), rf: opt('http-referrer='),
    });
  }
}

writeFileSync(join(root, 'public/data/channels.json'), JSON.stringify(channels));
const counts = channels.reduce((a, c) => (a[c.c] = (a[c.c] || 0) + 1, a), {});
console.log(`Pay TV Australia: ${channels.filter(c => c.fx).length} of Foxtel's channels with a free stream (+ SKY Racing 1 and 2 in the app):`, channels.filter(c => c.fx).sort((a, b) => a.fx - b.fx).map(c => `${c.fx} ${c.n}`).join(', '));
console.log(`${channels.length} channels (${channels.filter(c => c.v).length} verified, ${channels.filter(c => c.nc).length} need a proxy, ${channels.filter(c => c.dd).length} dead)`, counts);
