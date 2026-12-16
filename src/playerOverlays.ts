/**
 * End cards / end recommendation walls live inside the HTML5 player (often in
 * open shadow roots). Page-level QuietTube CSS cannot reach them — inject into
 * the player document + shadow roots, and keep them suppressed while enabled.
 */

const PAGE_STYLE_ID = 'quiettube-player-overlay-page';
const SHADOW_STYLE_ID = 'quiettube-player-overlay-shadow';

let hideEndscreen = false;
let hideEndRecommendations = false;
let active = false;
let observer: MutationObserver | null = null;
let applying = false;
let videoHooked: HTMLVideoElement | null = null;
let applyTimer: number | null = null;

const ENDSCREEN_CSS = `
.html5-video-player .ytp-ce-element,
.html5-video-player .ytp-ce-shadow,
.html5-video-player .ytp-cards-teaser,
.html5-video-player .ytp-cards-button,
#movie_player .ytp-ce-element,
#movie_player .ytp-ce-shadow,
#movie_player .ytp-cards-teaser,
#movie_player .ytp-cards-button,
.ytp-ce-element,
.ytp-ce-shadow,
.ytp-cards-teaser,
.ytp-cards-button {
  /* visibility keeps layout so YouTube's player JS does not freeze the scrubber */
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const END_RECOMMENDATIONS_CSS = `
.html5-video-player .html5-endscreen,
.html5-video-player .ytp-endscreen-content,
.html5-video-player .ytp-videowall-still,
.html5-video-player .ytp-modern-videowall-still,
.html5-video-player .ytp-suggestion-set,
.html5-video-player .ytp-endscreen-previous,
.html5-video-player .ytp-endscreen-next,
.html5-video-player .ytp-fullscreen-grid,
.html5-video-player .ytp-fullscreen-grid-hover-overlay,
.html5-video-player .ytp-fullscreen-grid-buttons-container,
.html5-video-player .ytp-fullscreen-grid-main-content,
.html5-video-player .ytp-fullscreen-grid-stills-container,
.html5-video-player .ytp-pause-overlay,
.html5-video-player .ytp-pause-overlay-container,
.html5-video-player .ytp-autonav-endscreen-countdown-overlay,
.html5-video-player .ytp-autonav-endscreen-countdown-container,
.html5-video-player .ytp-autonav-endscreen-overlay,
.html5-video-player .ytp-autonav-endscreen-upnext-container,
.html5-video-player .ytp-autonav-endscreen-upnext-alternative-header,
.html5-video-player .ytp-autonav-endscreen-video-info,
.html5-video-player .ytp-autonav-endscreen-button-container,
.html5-video-player .ytp-autonav-endscreen-stay-button-container,
.html5-video-player .ytp-autonav-endscreen,
.html5-video-player .ytp-autonav-overlay,
.html5-video-player .ytp-upnext,
#movie_player .html5-endscreen,
#movie_player .ytp-endscreen-content,
#movie_player .ytp-fullscreen-grid,
#movie_player .ytp-fullscreen-grid-stills-container,
.html5-endscreen,
.ytp-endscreen-content,
.ytp-videowall-still,
.ytp-modern-videowall-still,
.ytp-suggestion-set,
.ytp-fullscreen-grid,
.ytp-fullscreen-grid-stills-container,
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-autonav-endscreen,
.ytp-autonav-overlay,
.ytp-upnext {
  display: none !important;
}
`;

const SHADOW_ENDSCREEN_CSS = `
.ytp-ce-element,
.ytp-ce-shadow,
.ytp-cards-teaser,
.ytp-cards-button {
  visibility: hidden !important;
  pointer-events: none !important;
}
`;

const SHADOW_END_RECOMMENDATIONS_CSS = `
.html5-endscreen,
.ytp-endscreen-content,
.ytp-videowall-still,
.ytp-modern-videowall-still,
.ytp-suggestion-set,
.ytp-endscreen-previous,
.ytp-endscreen-next,
.ytp-fullscreen-grid,
.ytp-fullscreen-grid-hover-overlay,
.ytp-fullscreen-grid-buttons-container,
.ytp-fullscreen-grid-main-content,
.ytp-fullscreen-grid-stills-container,
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-autonav-endscreen-countdown-overlay,
.ytp-autonav-endscreen-countdown-container,
.ytp-autonav-endscreen-overlay,
.ytp-autonav-endscreen-upnext-container,
.ytp-autonav-endscreen-upnext-alternative-header,
.ytp-autonav-endscreen-video-info,
.ytp-autonav-endscreen-button-container,
.ytp-autonav-endscreen-stay-button-container,
.ytp-autonav-endscreen,
.ytp-autonav-overlay,
.ytp-upnext,
.ytp-upnext-header,
.ytp-upnext-autoplay-icon,
.ytp-upnext-cancel-button {
  display: none !important;
}
`;

function buildPageCss(): string {
  const parts: string[] = [];
  if (hideEndscreen) parts.push(ENDSCREEN_CSS);
  if (hideEndRecommendations) parts.push(END_RECOMMENDATIONS_CSS);
  return parts.join('\n');
}

function buildShadowCss(): string {
  const parts: string[] = [];
  if (hideEndscreen) parts.push(SHADOW_ENDSCREEN_CSS);
  if (hideEndRecommendations) parts.push(SHADOW_END_RECOMMENDATIONS_CSS);
  return parts.join('\n');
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

function collectPlayerShadowRoots(): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  const seen = new Set<ShadowRoot>();

  const visit = (node: Element): void => {
    const sr = node.shadowRoot;
    if (sr && !seen.has(sr)) {
      seen.add(sr);
      roots.push(sr);
      sr.querySelectorAll('*').forEach((child) => visit(child));
    }
  };

  document
    .querySelectorAll('#movie_player, .html5-video-player, ytd-player, ytd-watch-flexy')
    .forEach((el) => visit(el));

  return roots;
}

function suppressEndGridClasses(): void {
  if (!hideEndRecommendations) return;
  for (const player of document.querySelectorAll<HTMLElement>(
    '#movie_player, .html5-video-player',
  )) {
    player.classList.remove('ytp-fullscreen-grid-active', 'ytp-grid-scrollable');
  }
}

function onVideoEnded(): void {
  suppressEndGridClasses();
  applyOverlays();
}

function hookVideo(): void {
  const video =
    document.querySelector<HTMLVideoElement>('#movie_player video') ??
    document.querySelector<HTMLVideoElement>('.html5-video-player video');
  if (!video || video === videoHooked) return;
  if (videoHooked) {
    videoHooked.removeEventListener('ended', onVideoEnded);
  }
  videoHooked = video;
  video.addEventListener('ended', onVideoEnded);
}

function applyOverlays(): void {
  if (applying) return;
  applying = true;
  try {
    const pageCss = buildPageCss();
    const shadowCss = buildShadowCss();

    if (!hideEndscreen && !hideEndRecommendations) {
      document.getElementById(PAGE_STYLE_ID)?.remove();
      for (const root of collectPlayerShadowRoots()) {
        root.getElementById(SHADOW_STYLE_ID)?.remove();
      }
      return;
    }

    setStyleInRoot(document, PAGE_STYLE_ID, pageCss);
    for (const root of collectPlayerShadowRoots()) {
      setStyleInRoot(root, SHADOW_STYLE_ID, shadowCss);
    }
    suppressEndGridClasses();
    hookVideo();
  } finally {
    applying = false;
  }
}

function scheduleApply(): void {
  if (!active || applyTimer !== null) return;
  applyTimer = window.setTimeout(() => {
    applyTimer = null;
    if (active) applyOverlays();
  }, 200);
}

function ensureObserver(): void {
  if (observer) return;
  observer = new MutationObserver((mutations) => {
    if (!active || applying) return;
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      // Only react when the player tree changes — ignore QuietTube style nodes.
      const nodes = [...m.addedNodes, ...m.removedNodes];
      const relevant = nodes.some((n) => {
        if (!(n instanceof Element)) return false;
        if (n.id === PAGE_STYLE_ID || n.id === SHADOW_STYLE_ID) return false;
        return Boolean(
          n.closest?.('#movie_player, .html5-video-player, ytd-player') ||
            n.matches?.('#movie_player, .html5-video-player, ytd-player, video') ||
            n.querySelector?.('#movie_player, .html5-video-player, video, .html5-endscreen, .ytp-fullscreen-grid, .ytp-ce-element'),
        );
      });
      if (relevant) {
        scheduleApply();
        return;
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
}

function stopObserver(): void {
  observer?.disconnect();
  observer = null;
  if (applyTimer !== null) {
    window.clearTimeout(applyTimer);
    applyTimer = null;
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
    ensureObserver();
    applyOverlays();
  } else if (active) {
    active = false;
    stopObserver();
    if (videoHooked) {
      videoHooked.removeEventListener('ended', onVideoEnded);
      videoHooked = null;
    }
    document.getElementById(PAGE_STYLE_ID)?.remove();
    for (const root of collectPlayerShadowRoots()) {
      root.getElementById(SHADOW_STYLE_ID)?.remove();
    }
  }
}
