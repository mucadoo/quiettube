/**
 * Runs in the page world so live chat can use YouTube's own collapsed state.
 * Collapse-by-default: <html data-quiettube-collapse-live-chat>
 * Hide chat and expand the player: <html data-quiettube-hide-live-chat>
 */
(function () {
  const COLLAPSE_ATTR = 'data-quiettube-collapse-live-chat';
  const HIDE_ATTR = 'data-quiettube-hide-live-chat';
  const TAG = 'ytd-live-chat-frame';

  let forcedByHide = false;

  function collapsing() {
    return document.documentElement.hasAttribute(COLLAPSE_ATTR);
  }

  function hiding() {
    return (
      document.documentElement.hasAttribute(HIDE_ATTR) ||
      document.documentElement.classList.contains('quiettube-hide-live-chat')
    );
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
      if (hiding()) return true;
      if (userChoice === null && data && data.liveChatRenderer && collapsing()) return true;
      return original.apply(this, arguments);
    };
    return true;
  }

  function setCollapsed(host, collapsed) {
    const controller = controllerOf(host);
    if (!controller) return;
    patchController(controller);
    if (Boolean(controller.collapsed) === Boolean(collapsed)) return;
    if (typeof controller.onShowHideChat === 'function') {
      controller.onShowHideChat();
      return;
    }
    controller.isHiddenByUser = collapsed;
  }

  function recomputeCollapseDefault(host) {
    const controller = controllerOf(host);
    if (!patchController(controller)) return;
    if (controller.isHiddenByUser !== null || !controller.data) return;
    const next = controller.isCollapsed(controller.data, null);
    if (Boolean(controller.collapsed) === Boolean(next)) return;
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
    document.querySelectorAll(TAG).forEach((host) => {
      try {
        patchController(controllerOf(host));
      } catch (_) {
        /* ignore */
      }
    });
  }

  function sync() {
    hookHost();
    const hosts = document.querySelectorAll(TAG);
    if (hiding()) {
      hosts.forEach((host) => {
        try {
          if (!host.hasAttribute('collapsed')) {
            setCollapsed(host, true);
            forcedByHide = true;
          } else {
            forcedByHide = true;
          }
        } catch (_) {
          /* ignore */
        }
      });
      return;
    }
    if (forcedByHide) {
      forcedByHide = false;
      hosts.forEach((host) => {
        try {
          if (collapsing()) recomputeCollapseDefault(host);
          else setCollapsed(host, false);
        } catch (_) {
          /* ignore */
        }
      });
      return;
    }
    if (!collapsing()) return;
    hosts.forEach((host) => {
      try {
        recomputeCollapseDefault(host);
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
    attributeFilter: [COLLAPSE_ATTR, HIDE_ATTR, 'class'],
  });

  new MutationObserver(sync).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['collapsed'],
  });

  document.addEventListener('yt-navigate-finish', sync);
})();
