/**
 * Page-world bridge: capture / replay YouTube Innertube chip browse calls so
 * QuietTube can sync custom-feed prompts without clicking the chip UI.
 */
(function () {
  if (window.__quiettubeFeedBridgeInstalled) return;
  window.__quiettubeFeedBridgeInstalled = true;

  var SOURCE = 'quiettube-feed-bridge';
  var syncing = false;
  var replacing = false;

  function post(payload) {
    try {
      window.postMessage(Object.assign({ source: SOURCE }, payload), '*');
    } catch (_) {}
  }

  function ytcfgGet(key) {
    try {
      if (window.ytcfg && typeof window.ytcfg.get === 'function') {
        var v = window.ytcfg.get(key);
        if (v != null) return v;
      }
      if (window.ytcfg && window.ytcfg.data_ && window.ytcfg.data_[key] != null) {
        return window.ytcfg.data_[key];
      }
    } catch (_) {}
    return null;
  }

  function deepFind(value, pred, depth) {
    if (value == null || depth > 14) return null;
    if (pred(value)) return value;
    if (typeof value !== 'object') return null;
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) {
        var found = deepFind(value[i], pred, depth + 1);
        if (found) return found;
      }
      return null;
    }
    var keys = Object.keys(value);
    for (var k = 0; k < keys.length; k++) {
      var found2 = deepFind(value[keys[k]], pred, depth + 1);
      if (found2) return found2;
    }
    return null;
  }

  function collectChipRenderers(root) {
    var out = [];
    function walk(v, depth) {
      if (v == null || depth > 12) return;
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) walk(v[i], depth + 1);
        return;
      }
      if (typeof v !== 'object') return;
      if (v.chipCloudChipRenderer) out.push(v.chipCloudChipRenderer);
      var keys = Object.keys(v);
      for (var k = 0; k < keys.length; k++) walk(v[keys[k]], depth + 1);
    }
    walk(root, 0);
    return out;
  }

  function rendererLabel(renderer) {
    var text = renderer && renderer.text;
    if (!text) return '';
    if (typeof text === 'string') return text.trim();
    if (typeof text.simpleText === 'string') return text.simpleText.trim();
    if (Array.isArray(text.runs)) {
      return text.runs
        .map(function (r) {
          return r && r.text ? r.text : '';
        })
        .join('')
        .trim();
    }
    return '';
  }

  function isReservedLabel(label) {
    if (!label) return true;
    var l = label.toLowerCase();
    return l === 'all' || l === 'custom feed' || /^custom\s*feed$/.test(l);
  }

  function extractToken(node) {
    if (!node || typeof node !== 'object') return null;
    if (typeof node.token === 'string' && node.token.length > 20) return node.token;
    if (node.continuationCommand && typeof node.continuationCommand.token === 'string') {
      return node.continuationCommand.token;
    }
    if (node.continuationEndpoint && node.continuationEndpoint.continuationCommand) {
      return extractToken(node.continuationEndpoint.continuationCommand);
    }
    if (Array.isArray(node.commands)) {
      for (var i = 0; i < node.commands.length; i++) {
        var t = extractToken(node.commands[i]);
        if (t) return t;
      }
    }
    if (node.commandExecutorCommand) return extractToken(node.commandExecutorCommand);
    var eps = [
      node.navigationEndpoint,
      node.onTapEndpoint,
      node.clickEndpoint,
      node.command,
    ];
    for (var e = 0; e < eps.length; e++) {
      var t2 = extractToken(eps[e]);
      if (t2) return t2;
    }
    return null;
  }

  function findContinuationToken(renderer) {
    var direct = extractToken(renderer);
    if (direct) return direct;
    // Fallback: first long token-looking string under continuationCommand.
    try {
      var blob = JSON.stringify(renderer);
      var m = blob.match(/"continuationCommand"\s*:\s*\{[^}]*"token"\s*:\s*"([^"]+)"/);
      if (m) return m[1];
      m = blob.match(/"token"\s*:\s*"([A-Za-z0-9_%\-=]{40,})"/);
      if (m) return m[1];
    } catch (_) {}
    return null;
  }

  function looksLikeCustomFeedRenderer(renderer) {
    var label = rendererLabel(renderer);
    if (isReservedLabel(label)) return false;
    if (renderer.onLongPressCommand || renderer.menu || renderer.menuRequestEndpoint) return true;
    try {
      var blob = JSON.stringify(renderer).toLowerCase();
      if (blob.indexOf('feedcustomization') >= 0 || blob.indexOf('customfeed') >= 0) return true;
      if (blob.indexOf('managedbyuser') >= 0 || blob.indexOf('iscustom') >= 0) return true;
    } catch (_) {}
    return false;
  }

  function extractPromptFromPayload(payload) {
    var form = deepFind(
      payload,
      function (v) {
        return (
          v &&
          typeof v === 'object' &&
          (v.feedCustomizationFormViewModel ||
            v.feedCustomizationFormRenderer ||
            (v.prompt && typeof v.prompt === 'string') ||
            (v.promptText && typeof v.promptText === 'string'))
        );
      },
      0,
    );
    if (!form) return { name: '', prompt: '' };

    var model =
      form.feedCustomizationFormViewModel ||
      form.feedCustomizationFormRenderer ||
      form;

    var prompt = '';
    if (typeof model.prompt === 'string') prompt = model.prompt;
    else if (typeof model.promptText === 'string') prompt = model.promptText;
    else if (typeof model.text === 'string') prompt = model.text;
    else if (typeof model.value === 'string') prompt = model.value;
    else if (model.formField && typeof model.formField.value === 'string') {
      prompt = model.formField.value;
    }

    if (!prompt) {
      var field = deepFind(
        model,
        function (v) {
          return (
            v &&
            typeof v === 'object' &&
            typeof v.value === 'string' &&
            v.value.length > 0 &&
            (v.maxLength === 600 ||
              (typeof v.placeholder === 'string' && /describe/i.test(v.placeholder)) ||
              (typeof v.ariaLabel === 'string' && /describe/i.test(v.ariaLabel)))
          );
        },
        0,
      );
      if (field) prompt = field.value;
    }

    if (!prompt) {
      // Last resort: textarea-like default content near customization.
      try {
        var blob = JSON.stringify(model);
        var m = blob.match(/"value"\s*:\s*"((?:\\.|[^"\\]){3,})"/);
        if (m) {
          try {
            prompt = JSON.parse('"' + m[1] + '"');
          } catch (_) {
            prompt = m[1];
          }
        }
      } catch (_) {}
    }

    var name = '';
    var title = deepFind(
      model,
      function (v) {
        return (
          v &&
          typeof v === 'object' &&
          typeof v.simpleText === 'string' &&
          v.simpleText.length > 0 &&
          v.simpleText.length < 80
        );
      },
      0,
    );
    if (title && title.simpleText && !/describe|add a custom|limit/i.test(title.simpleText)) {
      name = title.simpleText.trim();
    }

    return { name: name, prompt: (prompt || '').trim() };
  }

  function readChipBarData() {
    var bar = document.querySelector('ytd-feed-filter-chip-bar-renderer');
    if (!bar) return null;
    return bar.data || (bar.__data && bar.__data.data) || bar.chips || null;
  }

  function clientContext() {
    var context = ytcfgGet('INNERTUBE_CONTEXT');
    if (context) return context;
    return {
      client: {
        clientName: 'WEB',
        clientVersion: ytcfgGet('INNERTUBE_CLIENT_VERSION') || '2.0',
        hl: document.documentElement.lang || 'en',
      },
    };
  }

  function clientHeaders() {
    var headers = {
      'Content-Type': 'application/json',
      'X-YouTube-Client-Name': String(ytcfgGet('INNERTUBE_CONTEXT_CLIENT_NAME') || '1'),
      'X-YouTube-Client-Version': String(
        ytcfgGet('INNERTUBE_CLIENT_VERSION') || ytcfgGet('INNERTUBE_CONTEXT_CLIENT_VERSION') || '',
      ),
    };
    var pageId = ytcfgGet('DELEGATED_SESSION_ID') || ytcfgGet('SESSION_INDEX');
    if (pageId != null) headers['X-Goog-AuthUser'] = String(pageId);
    var visitor = ytcfgGet('VISITOR_DATA');
    if (visitor) headers['X-Goog-Visitor-Id'] = visitor;
    return headers;
  }

  async function browseContinuation(token) {
    var apiKey = ytcfgGet('INNERTUBE_API_KEY');
    if (!apiKey || !token) return null;
    var url = '/youtubei/v1/browse?prettyPrint=false&key=' + encodeURIComponent(apiKey);
    var res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: clientHeaders(),
      body: JSON.stringify({
        context: clientContext(),
        continuation: token,
      }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  function findAllToken(renderers) {
    for (var i = 0; i < renderers.length; i++) {
      var label = rendererLabel(renderers[i]);
      if (label === 'All' || label.toLowerCase() === 'all') {
        return findContinuationToken(renderers[i]);
      }
    }
    return null;
  }

  function isCreateUiOpen() {
    try {
      var selected = document.querySelector(
        'ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer[selected], ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer.iron-selected',
      );
      var label =
        (selected &&
          selected.querySelector('.ytChipShapeText') &&
          selected.querySelector('.ytChipShapeText').textContent.trim()) ||
        '';
      if (/^custom\s*feed$/i.test(label)) return true;
      var panel = document.querySelector('#selected-chip-content');
      var text = (panel && panel.innerText) || '';
      if (/reached your feed limit/i.test(text) || /delete a feed to make room/i.test(text)) {
        return true;
      }
      if (/add a custom feed/i.test(text)) return true;
    } catch (_) {}
    return false;
  }

  async function syncCustomFeeds() {
    if (syncing || replacing) {
      post({ type: 'sync-status', status: 'busy' });
      return;
    }
    if (isCreateUiOpen()) {
      post({ type: 'sync-status', status: 'skipped-create-ui' });
      return;
    }
    syncing = true;
    post({ type: 'sync-status', status: 'start' });
    try {
      var data = readChipBarData();
      var renderers = collectChipRenderers(data);
      if (!renderers.length) {
        // Retry shortly — chip bar polymer data often arrives after first paint.
        post({ type: 'sync-status', status: 'empty' });
        return;
      }

      var allToken = findAllToken(renderers);
      var feeds = [];
      var seen = {};

      for (var i = 0; i < renderers.length; i++) {
        var renderer = renderers[i];
        var label = rendererLabel(renderer);
        if (isReservedLabel(label)) continue;
        if (seen[label.toLowerCase()]) continue;

        var token = findContinuationToken(renderer);
        if (!token) continue;

        // Prefer renderers that look custom; still try others that return a form.
        var forceTry = looksLikeCustomFeedRenderer(renderer);
        if (isCreateUiOpen()) {
          post({ type: 'sync-status', status: 'aborted-create-ui' });
          break;
        }
        var payload = null;
        try {
          payload = await browseContinuation(token);
        } catch (err) {
          post({ type: 'sync-status', status: 'error', message: String(err && err.message) });
          continue;
        }
        if (!payload) continue;

        var extracted = extractPromptFromPayload(payload);
        var hasForm = Boolean(
          deepFind(
            payload,
            function (v) {
              return v && typeof v === 'object' && v.feedCustomizationFormViewModel;
            },
            0,
          ),
        );

        if (!hasForm && !extracted.prompt && !forceTry) {
          // Topic chip — stop once we leave the custom-feed block if we already found some.
          if (feeds.length) break;
          continue;
        }

        if (!hasForm && !extracted.prompt) continue;

        seen[label.toLowerCase()] = true;
        feeds.push({
          name: label,
          prompt: extracted.prompt || '',
        });
        post({ type: 'feed', name: label, prompt: extracted.prompt || '' });
      }

      // Restore Home "All" so the visible feed isn't left on the last probed chip.
      if (allToken) {
        try {
          await browseContinuation(allToken);
        } catch (_) {}
      }

      post({ type: 'feeds', feeds: feeds });
      post({ type: 'sync-status', status: 'done', count: feeds.length });
    } finally {
      syncing = false;
    }
  }

  // Capture prompts whenever YouTube itself loads a customization form (user click).
  var originalFetch = window.fetch;
  window.fetch = function () {
    var args = arguments;
    return originalFetch.apply(this, args).then(function (response) {
      try {
        var url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        if (url.indexOf('/youtubei/') === -1) return response;
        var clone = response.clone();
        clone
          .json()
          .then(function (json) {
            var hasForm = deepFind(
              json,
              function (v) {
                return v && typeof v === 'object' && v.feedCustomizationFormViewModel;
              },
              0,
            );
            if (!hasForm) return;
            var extracted = extractPromptFromPayload(json);
            if (!extracted.prompt && !extracted.name) return;
            post({
              type: 'feed',
              name: extracted.name || '',
              prompt: extracted.prompt || '',
              via: 'intercept',
            });
          })
          .catch(function () {});
      } catch (_) {}
      return response;
    });
  };

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function chipLabelEl(chip) {
    var el = chip && chip.querySelector('.ytChipShapeText');
    return el && el.textContent ? el.textContent.trim() : '';
  }

  function findChipByName(name) {
    var chips = document.querySelectorAll(
      'ytd-feed-filter-chip-bar-renderer #chips > yt-chip-cloud-chip-renderer',
    );
    var needle = String(name || '').trim().toLowerCase();
    for (var i = 0; i < chips.length; i++) {
      if (chipLabelEl(chips[i]).toLowerCase() === needle) return chips[i];
    }
    return null;
  }

  function clickChipEl(chip) {
    if (!chip) return;
    var btn = chip.querySelector('button.ytChipShapeButtonReset, button[role="tab"], button');
    (btn || chip).click();
  }

  function getPromptTextarea() {
    return document.querySelector(
      '#selected-chip-content textarea.ytdFeedCustomizationFormViewModelInputField, #selected-chip-content textarea.ytdFeedCustomizationFormViewModelTextArea, #selected-chip-content textarea[aria-label*="Describe"], #selected-chip-content textarea',
    );
  }

  function getUpdateButton() {
    return document.querySelector(
      '#selected-chip-content .ytdFeedCustomizationFormViewModelSubmitButtonContainer button, #selected-chip-content button[aria-label="Update feed"], #selected-chip-content button[aria-label="Create feed"]',
    );
  }

  function setTextareaValue(el, value) {
    var proto = window.HTMLTextAreaElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    try {
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertFromPaste',
          data: value,
        }),
      );
    } catch (_) {}
  }

  function selectedChipLabel() {
    var selected = document.querySelector(
      'ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer[selected], ytd-feed-filter-chip-bar-renderer yt-chip-cloud-chip-renderer.iron-selected',
    );
    return chipLabelEl(selected);
  }

  async function waitForEditForm(expectedName, timeoutMs) {
    var start = Date.now();
    while (Date.now() - start < timeoutMs) {
      var label = selectedChipLabel();
      var ta = getPromptTextarea();
      var panel = document.querySelector('#selected-chip-content');
      var text = (panel && panel.innerText) || '';
      var limited = /reached your feed limit/i.test(text);
      if (
        ta &&
        !limited &&
        label &&
        label.toLowerCase() === String(expectedName || '').trim().toLowerCase()
      ) {
        return true;
      }
      await sleep(120);
    }
    return false;
  }

  /**
   * Replace an existing custom feed’s prompt in the page world (Polymer-safe).
   * Does not use the Create (+) panel — opens the target chip, writes, Updates.
   */
    async function replaceOldestFeed(oldestName, prompt) {
    var name = String(oldestName || '').trim();
    var draft = String(prompt || '').trim();
    if (!name || !draft) {
      post({ type: 'replace-result', ok: false, error: 'missing-name-or-prompt' });
      return;
    }
    if (replacing) {
      post({ type: 'replace-result', ok: false, error: 'busy' });
      return;
    }
    replacing = true;
    post({ type: 'replace-status', status: 'start', oldestName: name });
    try {
      var chip = findChipByName(name);
      if (!chip) {
        post({ type: 'replace-result', ok: false, error: 'chip-not-found', oldestName: name });
        return;
      }

      clickChipEl(chip);
      await sleep(250);
      var opened = await waitForEditForm(name, 12000);
      if (!opened) {
        clickChipEl(chip);
        opened = await waitForEditForm(name, 8000);
      }
      if (!opened) {
        post({ type: 'replace-result', ok: false, error: 'editor-timeout', oldestName: name });
        return;
      }

      var ta = getPromptTextarea();
      if (!ta) {
        post({ type: 'replace-result', ok: false, error: 'no-textarea' });
        return;
      }

      ta.focus();
      setTextareaValue(ta, '');
      await sleep(80);
      setTextareaValue(ta, draft);
      await sleep(120);
      if ((ta.value || '').trim() !== draft) {
        setTextareaValue(ta, draft);
        await sleep(120);
      }

      var enabled = false;
      var start = Date.now();
      while (Date.now() - start < 4000) {
        var btn = getUpdateButton();
        if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
          enabled = true;
          break;
        }
        setTextareaValue(ta, draft);
        await sleep(150);
      }

      var updateBtn = getUpdateButton();
      if (!enabled || !updateBtn) {
        post({ type: 'replace-result', ok: false, error: 'update-disabled', oldestName: name });
        return;
      }

      updateBtn.click();
      await sleep(1000);
      post({ type: 'replace-result', ok: true, oldestName: name, prompt: draft });
      post({ type: 'feed', name: name, prompt: draft, via: 'replace' });
    } finally {
      replacing = false;
    }
  }

  function findCreateChipEl() {
    var chips = document.querySelectorAll(
      'ytd-feed-filter-chip-bar-renderer #chips > yt-chip-cloud-chip-renderer',
    );
    for (var i = 0; i < chips.length; i++) {
      var label = chipLabelEl(chips[i]);
      if (label === 'Custom feed' || label === 'Create custom feed') return chips[i];
      var aria = (chips[i].getAttribute('aria-label') || '').toLowerCase();
      if (aria.indexOf('custom feed') !== -1 && aria.indexOf('create') !== -1) return chips[i];
    }
    return null;
  }

  async function waitForCreateForm(timeoutMs) {
    var start = Date.now();
    while (Date.now() - start < timeoutMs) {
      var ta = getPromptTextarea();
      var panel = document.querySelector('#selected-chip-content');
      var text = (panel && panel.innerText) || '';
      var limited = /reached your feed limit/i.test(text);
      if (ta && !limited) return true;
      if (limited) return false;
      await sleep(120);
    }
    return false;
  }

  /**
   * Create a new custom feed under the YouTube slot limit (Polymer-safe).
   * At the limit, callers should use replaceOldestFeed instead.
   */
  async function createFeed(prompt, preferredName) {
    var draft = String(prompt || '').trim();
    if (!draft) {
      post({ type: 'create-result', ok: false, error: 'missing-prompt' });
      return;
    }
    if (replacing) {
      post({ type: 'create-result', ok: false, error: 'busy' });
      return;
    }
    replacing = true;
    post({ type: 'create-status', status: 'start' });
    try {
      var createChip = findCreateChipEl();
      if (!createChip) {
        post({ type: 'create-result', ok: false, error: 'create-chip-missing' });
        return;
      }
      clickChipEl(createChip);
      await sleep(250);
      var opened = await waitForCreateForm(12000);
      if (!opened) {
        var panel = document.querySelector('#selected-chip-content');
        var text = (panel && panel.innerText) || '';
        if (/reached your feed limit/i.test(text)) {
          post({ type: 'create-result', ok: false, error: 'at-limit' });
          return;
        }
        clickChipEl(createChip);
        opened = await waitForCreateForm(8000);
      }
      if (!opened) {
        post({ type: 'create-result', ok: false, error: 'editor-timeout' });
        return;
      }

      var ta = getPromptTextarea();
      if (!ta) {
        post({ type: 'create-result', ok: false, error: 'no-textarea' });
        return;
      }

      ta.focus();
      setTextareaValue(ta, '');
      await sleep(80);
      setTextareaValue(ta, draft);
      await sleep(120);
      if ((ta.value || '').trim() !== draft) {
        setTextareaValue(ta, draft);
        await sleep(120);
      }

      var enabled = false;
      var start = Date.now();
      while (Date.now() - start < 4000) {
        var btn = getUpdateButton();
        if (btn && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true') {
          enabled = true;
          break;
        }
        setTextareaValue(ta, draft);
        await sleep(150);
      }

      var createBtn = getUpdateButton();
      if (!enabled || !createBtn) {
        post({ type: 'create-result', ok: false, error: 'create-disabled' });
        return;
      }

      createBtn.click();
      await sleep(1200);
      var name = String(preferredName || '').trim() || draft.slice(0, 40);
      post({ type: 'create-result', ok: true, name: name, prompt: draft });
      post({ type: 'feed', name: name, prompt: draft, via: 'create' });
    } finally {
      replacing = false;
    }
  }

  window.addEventListener('message', function (event) {
    if (event.source !== window) return;
    var data = event.data;
    if (!data || data.source !== 'quiettube-feed-bridge-request') return;
    if (data.type === 'sync') syncCustomFeeds();
    if (data.type === 'replace-oldest') {
      replaceOldestFeed(data.oldestName, data.prompt);
    }
    if (data.type === 'create-feed') {
      createFeed(data.prompt, data.name);
    }
  });

  post({ type: 'ready' });
})();
