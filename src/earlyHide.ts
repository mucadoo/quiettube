/**
 * Runs as its own document_start content script (before the CRXJS-bundled main
 * content script finishes dynamic import) so hide CSS + classes land ASAP.
 */
import './hideFeatures.css';
import { bootstrapHideFeaturesFromStorage, applyHideFeatureClasses } from './hideFeatures';
import { DEFAULT_SETTINGS, type Settings } from './shared';

bootstrapHideFeaturesFromStorage();

chrome.storage.onChanged.addListener((_changes, area) => {
  if (area !== 'sync') return;
  chrome.storage.sync.get(DEFAULT_SETTINGS, (stored) => {
    applyHideFeatureClasses({ ...DEFAULT_SETTINGS, ...stored } as Settings);
  });
});
