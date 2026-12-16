/**
 * Hide in-player end cards / recommendation wall.
 *
 * Matches what working open-source extensions do (Unhook NG, YouTube Declutter,
 * dschulmeist/QuietTube): a plain document stylesheet with display:none on the
 * known player classes. No shadow/inline gymnastics.
 *
 * Unhook NG:
 *   .ytp-fullscreen-grid, .ytp-ce-element { display: none !important; }
 * Declutter / QuietTube-other also gate via html.* classes + content CSS.
 */

const STYLE_ID = 'quiettube-player-overlays';
const CLASS_ENDSCREEN = 'quiettube-hide-endscreen';
const CLASS_END_RECS = 'quiettube-hide-end-recs';

let styleEl: HTMLStyleElement | null = null;

function ensureStyle(): HTMLStyleElement {
  if (styleEl?.isConnected) return styleEl;
  styleEl = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    (document.head ?? document.documentElement).appendChild(styleEl);
  }
  return styleEl;
}

function buildCss(endscreen: boolean, endRecommendations: boolean): string {
  const rules: string[] = [];

  // Creator end cards (Unhook: .ytp-ce-element; others also hide -show / covering)
  if (endscreen) {
    rules.push(`/* QuietTube: end cards */
.ytp-ce-element,
.ytp-ce-element-show,
.ytp-ce-covering-overlay,
.ytp-ce-shadow,
.ytp-cards-teaser,
.ytp-cards-button {
  display: none !important;
}`);
  }

  // Post-video / fullscreen suggestion wall (Unhook: .ytp-fullscreen-grid)
  if (endRecommendations) {
    rules.push(`/* QuietTube: end recommendations */
.ytp-fullscreen-grid,
.ytp-fullscreen-grid-stills-container,
.ytp-endscreen-content,
.html5-endscreen,
.ytp-pause-overlay,
.ytp-pause-overlay-container,
.ytp-videowall-still,
.ytp-modern-videowall-still {
  display: none !important;
}`);
  }

  return rules.join('\n\n');
}

export function configurePlayerOverlays(config: {
  endscreen: boolean;
  endRecommendations: boolean;
}): void {
  const root = document.documentElement;
  root.classList.toggle(CLASS_ENDSCREEN, config.endscreen);
  root.classList.toggle(CLASS_END_RECS, config.endRecommendations);

  const css = buildCss(config.endscreen, config.endRecommendations);
  if (!css) {
    document.getElementById(STYLE_ID)?.remove();
    styleEl = null;
    return;
  }
  ensureStyle().textContent = css;
}
