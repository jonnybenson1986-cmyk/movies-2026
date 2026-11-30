/* StreamBox Pay TV: user-supplied M3U playlist channels. */
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let channels = [];
  const ready = fetch('/data/paytv-user-channels.json').then(r => {
    if (!r.ok) throw new Error('Playlist unavailable');
    return r.json();
  }).then(data => {
    if (!Array.isArray(data.channels)) throw new Error('Invalid playlist');
    channels = data.channels.filter(c => c && c.name && /^https?:\/\//i.test(c.url || ''));
  }).catch(() => { channels = []; });

  function render(view) {
    const rows = channels.map((c, i) => `
      <article class="paytv-channel paytv-user-channel" data-search="${esc((c.name + ' ' + (c.category || '')).toLowerCase())}">
        <span class="paytv-num">${i + 1}</span>
        <div class="paytv-body">
          <h3>${esc(c.name)}</h3>
          <p>${esc(c.category || 'Entertainment')}</p>
        </div>
        <div class="paytv-actions">
          <button class="btn btn-more paytv-play" type="button" data-play-index="${i}" aria-label="Play ${esc(c.name)}" title="Play ${esc(c.name)}">
            <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>
            Play
          </button>
        </div>
      </article>`).join('');
    view.innerHTML = `<div class="page">
      <div class="page-head"><h1>Pay TV &amp; Kayo</h1><span class="count">${channels.length} channels</span></div>
      <div class="paytv-list" id="paytvList">${rows}</div>
      <div class="empty" id="paytvEmpty" ${channels.length ? 'hidden' : ''}>Playlist could not be loaded.</div>
    </div>`;
    view.querySelectorAll('[data-play-index]').forEach(button => {
      button.addEventListener('click', () => {
        const channel = channels[Number(button.dataset.playIndex)];
        if (!channel) return;
        window.dispatchEvent(new CustomEvent('streambox-play-user-channel', { detail: channel }));
      });
    });
  }
  window.StreamBoxPayTV = { ready, render, list: () => channels, count: () => channels.length };
})();