/**
 * Runs in the page world so live chat can start in YouTube's own collapsed state.
 * Enabled by <html data-quiettube-collapse-live-chat>.
 */
(function () {
  const ATTR = 'data-quiettube-collapse-live-chat';
  const TAG = 'ytd-live-chat-frame';

  function enabled() {
    return document.documentElement.hasAttribute(ATTR);
  }

  function controllerOf(host) {
    return host.polymerController || host.inst || host;
  }

  function patchController(controller) {
    if (!controller || typeof controller.isCollapsed !== 'function') return false;
    let proto = Object.getPrototypeOf(controller);
    while (proto && !Object.prototype.hasOwnProperty.call(proto, 'isCollapsed')) {
      proto = Object.getPrototypeOf(proto);
    }
    if (!proto) return false;
    if (proto.__quiettubeChatPatched) return true;
    const original = proto.isCollapsed;
    proto.__quiettubeChatPatched = true;
    // `userChoice` is null until the viewer toggles chat, and resets for each new stream.
    proto.isCollapsed = function (data, userChoice) {
      if (userChoice === null && data && data.liveChatRenderer && enabled()) return true;
      return original.apply(this, arguments);
    };
    return true;
  }

  function recompute(host) {
    const controller = controllerOf(host);
    if (!patchController(controller)) return;
    if (controller.isHiddenByUser !== null || !controller.data) return;
    const next = controller.isCollapsed(controller.data, null);
    if (Boolean(controller.collapsed) === Boolean(next)) return;
    // Nudge the computed property so YouTube re-evaluates it.
    controller.isHiddenByUser = !next;
    controller.isHiddenByUser = null;
  }

  function hookHost() {
    const ctor = customElements.get(TAG);
    if (!ctor || !ctor.prototype || ctor.prototype.__quiettubeChatHooked) return;
    const proto = ctor.prototype;
    proto.__quiettubeChatHooked = true;
    const create = proto.createElement;
    if (typeof create === 'function') {
      proto.createElement = function () {
        const result = create.apply(this, arguments);
        try {
          patchController(controllerOf(this));
        } catch (_) {
          /* ignore */
        }
        return result;
      };
    }
    document.querySelectorAll(TAG).forEach(recompute);
  }

  function sync() {
    hookHost();
    document.querySelectorAll(TAG).forEach((host) => {
      try {
        recompute(host);
      } catch (_) {
        /* ignore */
      }
    });
  }

  if (window.customElements) {
    if (customElements.get(TAG)) sync();
    else customElements.whenDefined(TAG).then(sync);
  }

  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true,
    attributeFilter: [ATTR],
  });

  document.addEventListener('yt-navigate-finish', sync);
})();
