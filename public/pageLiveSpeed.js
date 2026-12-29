/**
 * Runs in the page world and reports whether the player is live and at the live head.
 * The content script dispatches quiettube-query-live-head and reads
 * data-quiettube-live-head / data-quiettube-is-live from the player in the same tick.
 */
(function () {
  const HEAD_ATTR = 'data-quiettube-live-head';
  const LIVE_ATTR = 'data-quiettube-is-live';

  document.addEventListener('quiettube-query-live-head', function (event) {
    const player = event.target;
    if (!player || player.nodeType !== 1) return;
    let head = 'unknown';
    let live = 'unknown';
    try {
      if (typeof player.getVideoData === 'function') {
        const data = player.getVideoData() || {};
        const ad = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
        const isLive = Boolean(data.isLive || data.isWindowedLive);
        live = isLive && !ad ? '1' : '0';
        if (typeof player.isAtLiveHead === 'function') {
          head = isLive && !ad && player.isAtLiveHead() ? '1' : '0';
        }
      }
    } catch (_) {
      head = 'unknown';
      live = 'unknown';
    }
    player.setAttribute(HEAD_ATTR, head);
    player.setAttribute(LIVE_ATTR, live);
  }, true);
})();
