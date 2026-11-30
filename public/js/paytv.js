/* Australian pay TV directory: every Foxtel channel number and the Kayo live channels, each pointing at the
   provider's own app or website. StreamBox stores no stream addresses for these channels: a subscription is the only
   way to watch them, so the buttons open Foxtel, Kayo, BINGE, Stan Sport, Fetch or beIN rather than a player. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CATS = ['Sports', 'News', 'Movies', 'Entertainment', 'Documentary', 'Lifestyle', 'Kids', 'Music'];
  const FEATURED_FOXTEL = new Set([106, 108, 112, 114, 501, 502, 503, 504, 505, 506, 507, 509, 510]);
  const COLORS = { foxtel: '#e4002b', kayo: '#00d4a0', binge: '#4b1fff', stan: '#0072ce', fetch: '#00a3e0', bein: '#8b2fc9' };
  let directory = null;
  let userDirectory = { channels: [] };
  const ready = Promise.all([fetch('/data/paytv-au.json'), fetch('/data/paytv-user-channels.json')]).then(async ([r, u]) => {
    if (!r.ok) throw new Error('Pay TV directory unavailable');
    const data = await r.json();
    if (u.ok) {
      const extra = await u.json();
      if (Array.isArray(extra.channels)) userDirectory = extra;
    }
    return data;
  }).then(data => {
    if (data.country !== 'Australia' || !Array.isArray(data.channels) || !data.channels.every(c =>
      typeof c.name === 'string' && Array.isArray(c.on) && c.on.length)) throw new Error('Invalid pay TV directory');
    directory = data;
  }).catch(() => {});

  const list = () => directory?.channels || [];
  const providers = () => directory?.providers || [];
  const userChannels = () => userDirectory?.channels || [];
  const providerOf = id => providers().find(p => p.id === id) || { id, name: id, url: '#', note: '' };
  const count = () => list().length + userChannels().length;

  const dot = id => `<i class="paytv-dot" style="background:${COLORS[id] || '#888'}"></i>`;
  // One small button per provider the channel lives on. These open the service itself, never a stream.
  const watchButtons = channel => channel.on.map(id => {
    const p = providerOf(id);
    return `<a class="btn btn-more paytv-watch" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${dot(id)}${esc(p.name)}</a>`;
  }).join('');

  function channelHTML(channel) {
    const badges = channel.on.map(id => `<span class="paytv-badge">${esc(providerOf(id).name)}</span>`).join('');
    // The search text is built here, not read back from the markup: the provider buttons say "Foxtel", which would
    // otherwise make "fox" match every channel.
    const alias = channel.num >= 501 && channel.num <= 507 ? `Fox Sports ${channel.num}` : channel.num === 510 ? 'ESPN 2' : '';
    const search = [channel.name, channel.num ?? '', channel.cat, channel.pkg, channel.note, alias].join(' ').toLowerCase();
    return `<article class="paytv-channel" data-search="${esc(search)}" data-cat="${esc(channel.cat)}" data-on="${esc(channel.on.join(' '))}">
      <span class="paytv-num">${channel.num ?? '—'}</span>
      <div class="paytv-body">
        <h3>${esc(channel.name)}${channel.note ? ` <small>${esc(channel.note)}</small>` : ''}</h3>
        <p>${esc(channel.cat)}${channel.pkg ? ` · ${esc(channel.pkg)}` : ''}${channel.num ? '' : ' · no Foxtel number'}</p>
        <div class="paytv-badges">${badges}</div>
      </div>
      <div class="paytv-actions">${watchButtons(channel)}</div>
    </article>`;
  }

  function userChannelHTML(channel, index) {
    const name = String(channel.name || '');
    const cat = String(channel.category || 'Entertainment');
    const search = [name, cat, 'playlist personal stream'].join(' ').toLowerCase();
    return '<article class="paytv-channel paytv-user-channel" data-search="' + esc(search) + '" data-cat="' + esc(cat) + '" data-on="personal">' +
      '<span class="paytv-num">' + (index + 1) + '</span>' +
      '<div class="paytv-body"><h3>' + esc(name) + '</h3><p>' + esc(cat) + ' · Your playlist</p>' +
      '<div class="paytv-badges"><span class="paytv-badge">PDF playlist</span></div></div>' +
      '<div class="paytv-actions"><span class="paytv-badge">Personal channel</span></div></article>';
  }

  function providerHTML(p) {
    const n = p.count ?? 0;
    return `<a class="paytv-provider" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">
      <span class="paytv-provider-name">${dot(p.id)}${esc(p.name)}</span>
      <small>${n ? `${n} channel${n === 1 ? '' : 's'}` : 'Live events, no linear channels'}</small>
      <p>${esc(p.note || '')}</p>
    </a>`;
  }

  function render(view, arg) {
    if (!directory) {
      view.innerHTML = '<div class="page"><div class="empty">Couldn’t load the Pay TV directory. Please reload to try again.</div></div>';
      return;
    }
    const wanted = String(arg || '').toLowerCase();
    const featuredOnly = wanted === 'featured';
    const kayoOnly = wanted === 'kayo';
    const active = CATS.find(c => c.toLowerCase() === wanted) || '';
    const featured = list().filter(c => FEATURED_FOXTEL.has(c.num) && c.on.includes('foxtel'));
    const rows = featuredOnly ? featured : kayoOnly ? list().filter(c => c.on.includes('kayo')) : active ? list().filter(c => c.cat === active) : list();
    const kayo = list().filter(c => c.on.includes('kayo')).length;
    const personal = userChannels();
    view.innerHTML = `<div class="page">
      <div class="page-head"><h1>Pay TV &amp; Kayo</h1><span class="count">${count()} channels · ${providers().length} services</span></div>
      <p class="australia-note">Every Australian subscription channel StreamBox knows about: Foxtel’s channel numbers, the Kayo live channels (Fox Sports, ESPN, Main Event) and the beIN SPORTS channels that joined Kayo Premium in November 2026. These channels are encrypted and subscription-only, so each one links to the provider’s own app or website — sign in there with your subscription. StreamBox does not carry, and does not link to, unauthorised restreams of them.</p>
      <div class="paytv-providers">${providers().map(providerHTML).join('')}</div>
      <section class="paytv-kodi" aria-labelledby="kayoKodiTitle">
        <h2 id="kayoKodiTitle">Kayo Sports · Kodi Live TV setup</h2>
        <p>Legacy Matt Huisman Kodi playlist and programme guide. These links are for Kodi with the Kayo Sports add-on and an authorised Kayo account; the playlist uses Kodi-specific pvr:// entries and cannot be played directly by StreamBox or a normal M3U player.</p>
        <p><b>Playlist (M3U)</b><br><a href="http://i.mjh.nz/au/Kayo/kodi.m3u8" target="_blank" rel="noopener noreferrer">http://i.mjh.nz/au/Kayo/kodi.m3u8</a></p>
        <p><b>Programme guide (EPG)</b><br><a href="http://i.mjh.nz/au/Kayo/epg.xml" target="_blank" rel="noopener noreferrer">http://i.mjh.nz/au/Kayo/epg.xml</a></p>
        <p>In Kodi, install Matt Huisman’s Kayo Sports add-on and PVR IPTV Simple Client, then enter the playlist and EPG URLs in the client’s remote-path settings. A Kayo subscription is required.</p>
      </section>
      <div class="chips">
        <a class="chip ${active || kayoOnly || featuredOnly ? '' : 'active'}" href="#paytv">All · ${count()}</a>
        <a class="chip chip-accent ${featuredOnly ? 'active' : ''}" href="#paytv/featured">Featured Foxtel · ${featured.length}</a>
        <a class="chip chip-accent ${kayoOnly ? 'active' : ''}" href="#paytv/kayo">🏉 Kayo · ${kayo}</a>
        ${CATS.filter(c => list().some(x => x.cat === c)).map(c => `<a class="chip ${c === active ? 'active' : ''}" href="#paytv/${encodeURIComponent(c)}">${esc(c)} · ${list().filter(x => x.cat === c).length}</a>`).join('')}
        <a class="chip chip-accent" href="#australia">Australia · free-to-air</a>
      </div>
      <form class="movy-filters" id="paytvSearch"><label>Find a channel <input name="query" type="search" maxlength="80" placeholder="Name, number or package" autocomplete="off"></label></form>
      <div class="paytv-list" id="paytvList">${rows.map(channelHTML).join('')}${personal.length ? '<h2 class="paytv-user-heading">Your playlist · ' + personal.length + ' channels</h2>' + personal.map(userChannelHTML).join('') : ''}</div>
      <div class="empty" id="paytvEmpty" hidden>No matching channels.</div>
      <p class="movie-note">Kayo: ${kayo} live channels. Channel numbers are Foxtel’s and change when Foxtel reshuffles its line-up; the directory was last checked ${esc(directory.updated || '')}.</p>
    </div>`;

    // Filter in place: 91 rows is small enough that re-rendering on every keystroke would only flicker.
    const input = view.querySelector('#paytvSearch input');
    const cards = [...view.querySelectorAll('.paytv-channel')];
    const empty = view.querySelector('#paytvEmpty');
    const apply = () => {
      const term = input.value.trim().toLowerCase();
      let shown = 0;
      for (const card of cards) {
        const hit = !term || card.dataset.search.includes(term);
        card.hidden = !hit;
        if (hit) shown++;
      }
      empty.hidden = shown > 0;
    };
    input.addEventListener('input', apply);
    view.querySelector('#paytvSearch').addEventListener('submit', event => { event.preventDefault(); apply(); });
  }

  window.StreamBoxPayTV = { ready, render, list, providers, count, channelHTML, userChannels };
})();
