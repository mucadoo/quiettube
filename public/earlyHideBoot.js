/**
 * Synchronous document_start boot — applies cached hide classes before any
 * dynamic-import content script runs (avoids Shorts/search flash).
 */
(function () {
  try {
    var raw = localStorage.getItem('quiettube-hide-classes');
    if (!raw) return;
    var classes = JSON.parse(raw);
    if (!Array.isArray(classes)) return;
    var root = document.documentElement;
    for (var i = 0; i < classes.length; i++) {
      if (typeof classes[i] === 'string' && classes[i]) root.classList.add(classes[i]);
    }
  } catch (_) {}
})();
