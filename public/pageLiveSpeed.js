/**
 * Runs in the page world and reports whether the player is at the live head.
 * The content script dispatches quiettube-query-live-head and reads
 * data-quiettube-live-head from the player in the same tick.
 */
(function () {
  const ATTR = 'data-quiettube-live-head';

  document.addEventListener('quiettube-query-live-head', function (event) {
    const player = event.target;
    if (!player || player.nodeType !== 1) return;
    let state = 'unknown';
    try {
      if (typeof player.isAtLiveHead === 'function' && typeof player.getVideoData === 'function') {
        const data = player.getVideoData() || {};
        const ad = player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
        const live = Boolean(data.isLive || data.isWindowedLive);
        state = live && !ad && player.isAtLiveHead() ? '1' : '0';
      }
    } catch (_) {
      state = 'unknown';
    }
    player.setAttribute(ATTR, state);
  }, true);
})();
