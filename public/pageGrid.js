/**
 * Runs in the page world so we can patch Polymer's calcElementsPerRow.
 * Column count is read from <html data-quiettube-items-per-row="N">.
 */
(function () {
  const ATTR = 'data-quiettube-items-per-row';

  function readCount() {
    const raw = Number(document.documentElement.getAttribute(ATTR) || '0');
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(8, Math.max(1, Math.floor(raw)));
  }

  function patchProto(proto) {
    if (!proto || proto.__quiettubeCalcPatched) return;
    const original = proto.calcElementsPerRow;
    if (typeof original !== 'function') return;
    proto.__quiettubeCalcPatched = true;
    proto.__quiettubeCalcOriginal = original;
    proto.calcElementsPerRow = function (minWidth) {
      const count = readCount();
      if (!count) return original.apply(this, arguments);
      // YouTube uses ~194px min width for shelf/Shorts rows.
      if (minWidth === 194) return Math.min(12, Math.max(count, 4));
      return count;
    };
  }

  function tryPatch() {
    try {
      const ctor = customElements.get('ytd-rich-grid-renderer');
      if (ctor && ctor.prototype) patchProto(ctor.prototype);
    } catch (_) {
      /* ignore */
    }
  }

  function reflowGrids() {
    document.querySelectorAll('ytd-rich-grid-renderer').forEach((el) => {
      try {
        if (typeof el.reflowContent === 'function') el.reflowContent();
        else if (typeof el.calculateGridElementsSizes === 'function') el.calculateGridElementsSizes();
        else if (typeof el.requestUpdate === 'function') el.requestUpdate();
      } catch (_) {
        /* ignore */
      }
    });
  }

  tryPatch();
  if (window.customElements && customElements.whenDefined) {
    customElements.whenDefined('ytd-rich-grid-renderer').then(() => {
      tryPatch();
      reflowGrids();
    });
  }

  new MutationObserver(() => {
    tryPatch();
    reflowGrids();
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: [ATTR],
  });
})();
