/**
 * Hide in-player end cards and the post-video recommendation wall.
 *
 * YouTube toggles these with inline style="display:… !important", which beats
 * page stylesheets. So we:
 *  1) inject CSS (page + open shadow roots) as a first pass
 *  2) set inline !important on matching nodes
 *  3) re-apply on style/class mutations and a light periodic scan
 */

const PAGE_STYLE_ID = 'quiettube-player-overlay-page';
const SHADOW_STYLE_ID = 'quiettube-player-overlay-shadow';

const DISPLAY_SELECTORS = [
  '.html5-endscreen',
  '.ytp-endscreen-content',
  '.ytp-pause-overlay',
  '.ytp-pause-overlay-container',
  '.ytp-autonav-endscreen-countdown-overlay',
  '.ytp-autonav-endscreen-countdown-container',
  '.ytp-autonav-endscreen-overlay',
  '.ytp-autonav-endscreen-upnext-container',
  '.ytp-autonav-endscreen-upnext-alternative-header',
  '.ytp-autonav-endscreen-video-info',
  '.ytp-autonav-endscreen-button-container',
  '.ytp-autonav-endscreen-stay-button-container',
  '.ytp-autonav-endscreen',
  '.ytp-autonav-overlay',
  '.ytp-upnext',
  '.ytp-fullscreen-grid',
  '.ytp-fullscreen-grid-hover-overlay',
  '.ytp-fullscreen-grid-buttons-container',
  '.ytp-fullscreen-grid-main-content',
  '.ytp-fullscreen-grid-stills-container',
  '.ytp-modern-videowall-still',
  '.ytp-videowall-still',
  '.ytp-endscreen-previous',
  '.ytp-endscreen-next',
  '[class*="fullscreen-grid"]',
  '[class*="videowall-still"]',
] as const;

const VISIBILITY_SELECTORS = [
  '.ytp-ce-element',
  '.ytp-ce-shadow',
  '.ytp-cards-teaser',
  '.ytp-cards-button',
  '.ytp-ce-element-show',
] as const;

const DISPLAY_CLASSES = new Set([
  'html5-endscreen',
  'ytp-endscreen-content',
  'ytp-pause-overlay',
  'ytp-pause-overlay-container',
  'ytp-autonav-endscreen-countdown-overlay',
  'ytp-autonav-endscreen-countdown-container',
  'ytp-autonav-endscreen-overlay',
  'ytp-autonav-endscreen-upnext-container',
  'ytp-autonav-endscreen-upnext-alternative-header',
  'ytp-autonav-endscreen-video-info',
  'ytp-autonav-endscreen-button-container',
  'ytp-autonav-endscreen-stay-button-container',
  'ytp-autonav-endscreen',
  'ytp-autonav-overlay',
  'ytp-upnext',
  'ytp-fullscreen-grid',
  'ytp-fullscreen-grid-hover-overlay',
  'ytp-fullscreen-grid-buttons-container',
  'ytp-fullscreen-grid-main-content',
  'ytp-fullscreen-grid-stills-container',
  'ytp-modern-videowall-still',
  'ytp-videowall-still',
  'ytp-endscreen-previous',
  'ytp-endscreen-next',
]);

const VISIBILITY_CLASSES = new Set([
  'ytp-ce-element',
  'ytp-ce-shadow',
  'ytp-cards-teaser',
  'ytp-cards-button',
  'ytp-ce-element-show',
]);

const GRID_PLAYER_CLASSES = [
  'ytp-fullscreen-grid-active',
  'ytp-grid-scrollable',
  'ytp-grid-scrolling',
  'ytp-fullscreen-grid-peeking',
] as const;

let hideEndscreen = false;
let hideEndRecommendations = false;
let active = false;
let docObserver: MutationObserver | null = null;
let playerObserver: MutationObserver | null = null;
let observedPlayer: Element | null = null;
let videoHooked: HTMLVideoElement | null = null;
let scanTimer: number | null = null;
let lastScanAt = 0;
let burstTimer: number | null = null;

function pageCss(): string {
  const parts: string[] = [];
  if (hideEndRecommendations) {
    parts.push(`${DISPLAY_SELECTORS.join(',\n')} {
  display: none !important;
  opacity: 0 !important;
  pointer-events: none !important;
}
.html5-video-player {
  --ytp-grid-scroll-percentage: 0 !important;
  --ytp-grid-peek-height: 0px !important;
}`);
  }
  if (hideEndscreen) {
    parts.push(`${VISIBILITY_SELECTORS.join(',\n')} {
  visibility: hidden !important;
  pointer-events: none !important;
}`);
  }
  return parts.join('\n');
}

function shadowCss(): string {
  // Same rules without the html5-video-player prefix — shadow roots are already inside.
  return pageCss();
}

function setStyleInRoot(root: Document | ShadowRoot, id: string, css: string): void {
  let style = root.getElementById(id) as HTMLStyleElement | null;
  if (!css) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    root.appendChild(style);
  }
  if (style.textContent !== css) style.textContent = css;
}

function deepQueryAll(selector: string): Element[] {
  const out: Element[] = [];
  const seen = new Set<Element>();

  const search = (root: Document | ShadowRoot): void => {
    try {
      root.querySelectorAll(selector).forEach((el) => {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      });
    } catch {
      /* ignore */
    }
    // Known player hosts first, then a shallow walk of open shadows under ytd-*.
    const hosts = root.querySelectorAll('ytd-player, ytd-watch-flexy, #player, #movie_player, .html5-video-player');
    hosts.forEach((host) => {
      if (host.shadowRoot) search(host.shadowRoot);
    });
  };

  search(document);
  return out;
}

function playerHosts(): Element[] {
  return deepQueryAll('#movie_player, #player, .html5-video-player, ytd-player');
}

function findPlayer(): HTMLElement | null {
  return (deepQueryAll('#movie_player, .html5-video-player')[0] as HTMLElement | undefined) ?? null;
}

function findVideo(): HTMLVideoElement | null {
  const player = findPlayer();
  if (player) {
    const v =
      player.querySelector('video') ??
      player.shadowRoot?.querySelector('video') ??
      null;
    if (v instanceof HTMLVideoElement) return v;
  }
  return (deepQueryAll('video')[0] as HTMLVideoElement | undefined) ?? null;
}

function collectRoots(): Array<Document | ShadowRoot> {
  const roots: Array<Document | ShadowRoot> = [document];
  const seen = new Set<ShadowRoot>();

  const visit = (node: Element): void => {
    const sr = node.shadowRoot;
    if (!sr || seen.has(sr)) return;
    seen.add(sr);
    roots.push(sr);
    sr.querySelectorAll('*').forEach((child) => visit(child));
  };

  for (const host of playerHosts()) visit(host);
  return roots;
}

function hideInRoot(root: Document | ShadowRoot): void {
  if (hideEndRecommendations) {
    for (const sel of DISPLAY_SELECTORS) {
      try {
        root.querySelectorAll<HTMLElement>(sel).forEach((el) => {
          if (el.classList.contains('html5-video-player')) return;
          el.style.setProperty('display', 'none', 'important');
          el.style.setProperty('opacity', '0', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
        });
      } catch {
        /* invalid in this root */
      }
    }
  }
  if (hideEndscreen) {
    for (const sel of VISIBILITY_SELECTORS) {
      try {
        root.querySelectorAll<HTMLElement>(sel).forEach((el) => {
          el.style.setProperty('visibility', 'hidden', 'important');
          el.style.setProperty('pointer-events', 'none', 'important');
        });
      } catch {
        /* invalid in this root */
      }
    }
  }
}

function suppressGridClasses(): void {
  if (!hideEndRecommendations) return;
  for (const player of deepQueryAll('#movie_player, .html5-video-player')) {
    if (!(player instanceof HTMLElement)) continue;
    for (const cls of GRID_PLAYER_CLASSES) player.classList.remove(cls);
    player.style.setProperty('--ytp-grid-scroll-percentage', '0');
    player.style.setProperty('--ytp-grid-peek-height', '0px');
  }
}

function applyHideToElement(el: Element): void {
  if (!(el instanceof HTMLElement) || !el.classList) return;
  if (el.classList.contains('html5-video-player')) {
    if (hideEndRecommendations) {
      for (const cls of GRID_PLAYER_CLASSES) el.classList.remove(cls);
    }
    return;
  }

  if (hideEndRecommendations) {
    for (const cls of DISPLAY_CLASSES) {
      if (el.classList.contains(cls)) {
        el.style.setProperty('display', 'none', 'important');
        el.style.setProperty('opacity', '0', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
        return;
      }
    }
    const cn = el.className;
    if (typeof cn === 'string' && (cn.includes('fullscreen-grid') || cn.includes('videowall-still'))) {
      el.style.setProperty('display', 'none', 'important');
      el.style.setProperty('opacity', '0', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
      return;
    }
  }

  if (hideEndscreen) {
    for (const cls of VISIBILITY_CLASSES) {
      if (el.classList.contains(cls)) {
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('pointer-events', 'none', 'important');
        return;
      }
    }
  }
}

function scanNow(force = false): void {
  const now = Date.now();
  if (!force && now - lastScanAt < 250) return;
  lastScanAt = now;

  const css = pageCss();
  const shadow = shadowCss();
  setStyleInRoot(document, PAGE_STYLE_ID, css);

  for (const root of collectRoots()) {
    if (root !== document) setStyleInRoot(root, SHADOW_STYLE_ID, shadow);
    hideInRoot(root);
  }
  suppressGridClasses();
  hookVideo();
  ensurePlayerObserver();
}

function burstScan(ms = 4000): void {
  scanNow(true);
  if (burstTimer !== null) window.clearInterval(burstTimer);
  const started = Date.now();
  burstTimer = window.setInterval(() => {
    scanNow(true);
    if (Date.now() - started > ms) {
      if (burstTimer !== null) window.clearInterval(burstTimer);
      burstTimer = null;
    }
  }, 200);
}

function onVideoEnded(): void {
  burstScan(6000);
}

function onTimeUpdate(e: Event): void {
  const video = e.target as HTMLVideoElement;
  if (!Number.isFinite(video.duration) || video.duration <= 0) return;
  // Start suppressing shortly before the end so cards/wall never flash.
  if (video.duration - video.currentTime < 2.5) {
    scanNow(true);
  }
}

function hookVideo(): void {
  const video = findVideo();
  if (!video || video === videoHooked) return;
  if (videoHooked) {
    videoHooked.removeEventListener('ended', onVideoEnded);
    videoHooked.removeEventListener('timeupdate', onTimeUpdate);
  }
  videoHooked = video;
  video.addEventListener('ended', onVideoEnded);
  video.addEventListener('timeupdate', onTimeUpdate);
}

function ensurePlayerObserver(): void {
  const player = findPlayer();
  if (!player) return;
  if (playerObserver && observedPlayer === player) return;

  playerObserver?.disconnect();
  observedPlayer = player;
  playerObserver = new MutationObserver((mutations) => {
    if (!active) return;
    for (const m of mutations) {
      if (m.type === 'childList') {
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) continue;
          applyHideToElement(node);
          node.querySelectorAll?.('*').forEach((child) => applyHideToElement(child));
        }
      } else if (m.type === 'attributes' && m.target instanceof Element) {
        applyHideToElement(m.target);
        if (m.target === player) suppressGridClasses();
      }
    }
  });
  playerObserver.observe(player, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class'],
  });
}

function ensureDocObserver(): void {
  if (docObserver) return;
  docObserver = new MutationObserver(() => {
    if (!active) return;
    // Player may be swapped on SPA navigation.
    if (!observedPlayer || !document.contains(observedPlayer)) {
      observedPlayer = null;
      playerObserver?.disconnect();
      playerObserver = null;
      scanNow(true);
    }
  });
  docObserver.observe(document.documentElement, { childList: true, subtree: true });
}

function startPolling(): void {
  if (scanTimer !== null) return;
  scanTimer = window.setInterval(() => {
    if (!active) return;
    scanNow();
  }, 800);
}

function stopAll(): void {
  docObserver?.disconnect();
  docObserver = null;
  playerObserver?.disconnect();
  playerObserver = null;
  observedPlayer = null;
  if (scanTimer !== null) {
    window.clearInterval(scanTimer);
    scanTimer = null;
  }
  if (burstTimer !== null) {
    window.clearInterval(burstTimer);
    burstTimer = null;
  }
  if (videoHooked) {
    videoHooked.removeEventListener('ended', onVideoEnded);
    videoHooked.removeEventListener('timeupdate', onTimeUpdate);
    videoHooked = null;
  }
  document.getElementById(PAGE_STYLE_ID)?.remove();
  for (const root of collectRoots()) {
    if (root !== document) root.getElementById(SHADOW_STYLE_ID)?.remove();
  }
}

export function configurePlayerOverlays(config: {
  endscreen: boolean;
  endRecommendations: boolean;
}): void {
  hideEndscreen = config.endscreen;
  hideEndRecommendations = config.endRecommendations;

  const shouldRun = hideEndscreen || hideEndRecommendations;
  if (shouldRun) {
    active = true;
    ensureDocObserver();
    startPolling();
    scanNow(true);
  } else if (active) {
    active = false;
    stopAll();
  }
}
