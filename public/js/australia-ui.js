/* Australia: the OzTiVo channel directory (guide IDs, free to air) and the pay TV directory (Foxtel numbers, Kayo).
   Guide identifiers are not stream URLs, and pay TV entries link only to the providers' own apps and websites. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let catalog = null;
  const ready = fetch('/data/australia.json').then(r => {
    if (!r.ok) throw new Error('Australia directory unavailable');
    return r.json();
  }).then(data => {
    if (data.country !== 'Australia' || !Array.isArray(data.channels) || !data.channels.every(c =>
      typeof c.name === 'string' && typeof c.siteId === 'string' && typeof c.guideId === 'string')) throw new Error('Invalid directory');
    catalog = data;
    return window.StreamBoxPayTV?.ready;   // paytv.js loads after this file, so look it up when the fetch returns
  }).catch(() => {});
  // Exact guide identifiers only: names can refer to different regional feeds.
  function matchingStreams(entry, streams) {
    return streams.filter(s => s.type === 'live' && !s.dead && !s.isPlaylist && /^https?:\/\//.test(s.url || '') &&
      s.tvgId && (s.tvgId === entry.guideId || s.tvgId === entry.siteId));
  }
  const payCount = () => (window.StreamBoxPayTV ? window.StreamBoxPayTV.count() : 0);
  const PAY_CATS = ['Sports', 'News', 'Movies', 'Entertainment', 'Documentary', 'Lifestyle', 'Kids', 'Music'];

  // The pay TV tab: every subscription channel, with its Foxtel number and the services that carry it.
  function renderPay(view, arg) {
    const wanted = arg.startsWith('paytv/') ? decodeURIComponent(arg.slice(6)) : '';
    const kayoOnly = wanted.toLowerCase() === 'kayo';
    const cat = kayoOnly ? '' : PAY_CATS.find(c => c.toLowerCase() === wanted.toLowerCase()) || '';
    const all = window.StreamBoxPayTV.list();
    const rows = kayoOnly ? all.filter(c => c.on.includes('kayo')) : cat ? all.filter(c => c.cat === cat) : all;
    view.innerHTML = `<div class="page">
      <div class="page-head"><h1>Australia</h1><span class="count">${rows.length} of ${all.length} pay TV channels</span></div>
      <p class="australia-note">Foxtel’s channel numbers and the Kayo live channels (Fox Sports, ESPN, Main Event), plus the beIN SPORTS channels that joined Kayo Premium in November 2026. These are subscription channels, so each one opens the provider’s own app or website — sign in there with your subscription. StreamBox does not carry unauthorised restreams of them.</p>
      <div class="chips">
        <a class="chip" href="#australia">Free to air · ${catalog.channels.length}</a>
        <a class="chip ${cat || kayoOnly ? '' : 'active'}" href="#australia/paytv">Pay TV · ${all.length}</a>
        <a class="chip chip-accent ${kayoOnly ? 'active' : ''}" href="#australia/paytv/kayo">🏉 Kayo · ${all.filter(c => c.on.includes('kayo')).length}</a>
        ${PAY_CATS.filter(c => all.some(x => x.cat === c)).map(c => `<a class="chip ${c === cat ? 'active' : ''}" href="#australia/paytv/${encodeURIComponent(c)}">${esc(c)} · ${all.filter(x => x.cat === c).length}</a>`).join('')}
        <a class="chip chip-accent" href="#paytv">Provider links</a>
      </div>
      <div class="paytv-list">${rows.map(window.StreamBoxPayTV.channelHTML).join('')}</div>
      ${rows.length ? '' : '<div class="empty">No channels in that category.</div>'}
    </div>`;
  }

  // The deploy-time iptv-org build already supplies the Australian live streams in channels.json.
  // This tab exposes those actual stream entries directly instead of showing only the separate OzTiVo guide IDs.
  function renderIptvOrg(view, query, streams, card) {
    const parts = query.split('/');
    const wanted = parts[1] ? decodeURIComponent(parts.slice(1).join('/')).toLowerCase() : '';
    const all = streams.filter(s => s.type === 'live' && s.cc === 'au' && !s.dead && !s.isPlaylist &&
      /^https?:\\/\\//.test(s.url || ''));
    const counts = all.reduce((out, channel) => {
      const cat = channel.cat || 'Entertainment';
      out[cat] = (out[cat] || 0) + 1;
      return out;
    }, {});
    const categories = ['Sports', 'News', 'Movies', 'Comedy & Series', 'Kids', 'Documentary', 'Music', 'Lifestyle', 'Religious', 'Entertainment']
      .filter(cat => counts[cat]);
    const active = categories.find(cat => cat.toLowerCase() === wanted) || '';
    const rows = active ? all.filter(channel => (channel.cat || 'Entertainment') === active) : all;
    view.innerHTML = `<div class="page">
      <div class="page-head"><h1>🇦🇺 Australia · IPTV-org</h1><span class="count">${rows.length} live streams</span></div>
      <p class="australia-note">Australian channels from the built-in iptv-org playlist. StreamBox refreshes this catalogue during deployment. Availability depends on the broadcaster, location and stream status; some channels may be geo-restricted or temporarily offline. This is a free/public channel directory, not a Foxtel or Kayo subscription feed.</p>
      <div class="chips"><a class="chip" href="#australia">OzTiVo guide directory</a><a class="chip active" href="#australia/iptv-org">IPTV-org live streams · ${all.length}</a><a class="chip" href="#australia/paytv">Foxtel &amp; Kayo listings · ${payCount()}</a><a class="chip" href="#guide">TV Guide</a></div>
      <div class="chips"><a class="chip ${!active ? 'active' : ''}" href="#australia/iptv-org">All · ${all.length}</a>${categories.map(cat => `<a class="chip ${cat === active ? 'active' : ''}" href="#australia/iptv-org/${encodeURIComponent(cat)}">${esc(cat)} · ${counts[cat]}</a>`).join('')}</div>
      <div class="grid australia-grid">${rows.map(card).join('')}</div>
      ${rows.length ? '' : '<div class="empty">No Australian streams are currently listed in this category.</div>'}
      <p class="movie-note">Source: <a href="https://github.com/iptv-org/iptv" target="_blank" rel="noopener noreferrer">iptv-org/iptv</a>. Channel listings and stream availability can change between deployments.</p>
    </div>`;
  }

  function render(view, query, { streams, card }) {
    if (!catalog) {
      view.innerHTML = '<div class="page"><div class="empty">Couldn’t load Australian channels. Please reload to try again.</div></div>';
      return;
    }
    if (query.trim().toLowerCase().startsWith('iptv-org')) {
      renderIptvOrg(view, query.trim(), streams, card);
      return;
    }
    if (query.trim().toLowerCase().startsWith('paytv') && window.StreamBoxPayTV) {
      renderPay(view, query.trim().toLowerCase());
      return;
    }
    const term = query.trim().toLowerCase();
    const rows = catalog.channels.filter(c => [c.name, c.siteId, c.guideId].some(s => s.toLowerCase().includes(term)));
    view.innerHTML = `<div class="page"><div class="page-head"><h1>Australia</h1><span class="count">${rows.length} of ${catalog.channels.length} channels</span></div>
      <p class="australia-note">All channel entries from OzTiVo’s guide configuration, including regional and older names. This file supplies guide IDs, not video streams or programme schedules. Add a playlist in Settings with matching guide IDs to connect streams.</p>
      <div class="chips"><a class="chip active" href="#australia">OzTiVo guide · ${catalog.channels.length}</a><a class="chip chip-accent" href="#australia/iptv-org">IPTV-org live streams</a><a class="chip" href="#australia/paytv">Pay TV · ${payCount()}</a><a class="chip" href="#live">All Live TV</a><a class="chip" href="/data/australia.json" download>Download channel directory</a><button class="chip" data-act="opensettings">Add a playlist</button></div>
      <form id="australiaFilters" class="movy-filters"><label>Find a channel <input name="query" maxlength="150" value="${esc(query)}" placeholder="Name, region or guide ID"></label><button class="btn btn-play" type="submit">Search</button></form>
      <div class="grid australia-grid">${rows.map(entry => {
        const matches = matchingStreams(entry, streams);
        return `<article class="australia-channel"><h2>${esc(entry.name)}</h2><p>Guide ID: ${esc(entry.guideId)}<br>Site ID: ${esc(entry.siteId)}</p>${matches.length ? matches.map(card).join('') : '<p class="movie-note">Stream not supplied</p>'}</article>`;
      }).join('')}</div>${rows.length ? '' : '<div class="empty">No matching channels.</div>'}</div>`;
    view.querySelector('#australiaFilters').addEventListener('submit', event => {
      event.preventDefault();
      location.hash = 'australia/' + encodeURIComponent(new FormData(event.currentTarget).get('query').trim().slice(0, 150));
    });
  }
  window.StreamBoxAustralia = { ready, render, matchingStreams, get count() { return catalog?.channels.length || 0; }, get payCount() { return payCount(); } };
})();
