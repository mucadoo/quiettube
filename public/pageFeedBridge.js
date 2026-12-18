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


  async function sha1Hex(message) {
    var buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(message));
    return Array.from(new Uint8Array(buf))
      .map(function (b) {
        return b.toString(16).padStart(2, '0');
      })
      .join('');
  }

  async function authHeaders() {
    var headers = clientHeaders();
    try {
      var cookies = document.cookie || '';
      var m = cookies.match(/(?:^|;\s*)SAPISID=([^;]+)/);
      if (!m) m = cookies.match(/(?:^|;\s*)__Secure-3PAPISID=([^;]+)/);
      if (m && m[1]) {
        var ts = Math.floor(Date.now() / 1000);
        var origin = 'https://www.youtube.com';
        var hash = await sha1Hex(ts + ' ' + m[1] + ' ' + origin);
        headers.Authorization = 'SAPISIDHASH ' + ts + '_' + hash;
        headers['X-Origin'] = origin;
      }
    } catch (_) {}
    return headers;
  }

  async function innertubePost(apiUrl, bodyFields) {
    var apiKey = ytcfgGet('INNERTUBE_API_KEY');
    var path = apiUrl || '/youtubei/v1/browse';
    if (path.indexOf('http') === 0) {
      try {
        path = new URL(path).pathname;
      } catch (_) {}
    }
    if (path.charAt(0) !== '/') path = '/' + path;
    var url =
      path +
      (path.indexOf('?') >= 0 ? '&' : '?') +
      'prettyPrint=false' +
      (apiKey ? '&key=' + encodeURIComponent(apiKey) : '');
    var body = Object.assign({ context: clientContext() }, bodyFields || {});
    var res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: await authHeaders(),
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      post({
        type: 'replace-status',
        status: 'post-http-error',
        statusCode: res.status,
        apiUrl: path,
      });
      return null;
    }
    try {
      return await res.json();
    } catch (_) {
      return {};
    }
  }

  function findRendererByLabel(label) {
    var data = readChipBarData();
    var renderers = collectChipRenderers(data);
    var needle = String(label || '')
      .trim()
      .toLowerCase();
    for (var i = 0; i < renderers.length; i++) {
      if (rendererLabel(renderers[i]).toLowerCase() === needle) return renderers[i];
    }
    return null;
  }

  function findCreateRenderer(renderers) {
    for (var i = 0; i < renderers.length; i++) {
      var label = rendererLabel(renderers[i]);
      if (label === 'Custom feed' || /^custom\s*feed$/i.test(label)) return renderers[i];
    }
    return null;
  }

  function collectInnertubeCommands(root) {
    var out = [];
    function walk(v, depth, path) {
      if (v == null || depth > 14) return;
      if (Array.isArray(v)) {
        for (var i = 0; i < v.length; i++) walk(v[i], depth + 1, path + '[]');
        return;
      }
      if (typeof v !== 'object') return;
      if (v.innertubeCommand) {
        out.push({ command: v.innertubeCommand, path: path + '.innertubeCommand' });
      }
      if (
        v.command &&
        typeof v.command === 'object' &&
        (v.command.commandMetadata ||
          Object.keys(v.command).some(function (k) {
            return /Endpoint$/.test(k) || k === 'continuationCommand';
          }))
      ) {
        out.push({ command: v.command, path: path + '.command' });
      }
      if (v.commandMetadata && v.commandMetadata.webCommandMetadata && v.commandMetadata.webCommandMetadata.apiUrl) {
        out.push({ command: v, path: path });
      }
      var keys = Object.keys(v);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key === 'innertubeCommand' || key === 'command') continue;
        walk(v[key], depth + 1, path + '.' + key);
      }
    }
    walk(root, 0, 'root');
    return out;
  }

  function scoreSubmitCommand(entry) {
    var score = 0;
    var p = String(entry.path || '').toLowerCase();
    if (p.indexOf('submit') !== -1) score += 12;
    if (p.indexOf('update') !== -1) score += 10;
    if (p.indexOf('create') !== -1) score += 8;
    if (p.indexOf('ontap') !== -1) score += 4;
    if (p.indexOf('button') !== -1) score += 2;
    var blob = '';
    try {
      blob = JSON.stringify(entry.command).toLowerCase();
    } catch (_) {}
    if (blob.indexOf('feedcustom') !== -1) score += 6;
    if (blob.indexOf('prompt') !== -1) score += 5;
    if (blob.indexOf('formdata') !== -1) score += 4;
    if (blob.indexOf('/youtubei/v1/') !== -1) score += 2;
    return score;
  }

  function pickSubmitCommand(formModel, preferCreate) {
    var commands = collectInnertubeCommands(formModel || {});
    if (!commands.length) return null;
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < commands.length; i++) {
      var s = scoreSubmitCommand(commands[i]);
      if (preferCreate && String(commands[i].path || '').toLowerCase().indexOf('create') !== -1) s += 5;
      if (!preferCreate && String(commands[i].path || '').toLowerCase().indexOf('update') !== -1) s += 5;
      if (s > bestScore) {
        bestScore = s;
        best = commands[i].command;
      }
    }
    return bestScore > 0 ? best : commands[0].command;
  }

  function injectPromptIntoObject(node, newPrompt, oldPrompt, depth) {
    if (node == null || depth > 14) return false;
    var changed = false;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        if (injectPromptIntoObject(node[i], newPrompt, oldPrompt, depth + 1)) changed = true;
      }
      return changed;
    }
    if (typeof node !== 'object') return false;
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var val = node[key];
      if (typeof val === 'string') {
        var lk = key.toLowerCase();
        if (
          lk === 'prompt' ||
          lk === 'prompttext' ||
          lk === 'userprompt' ||
          lk === 'feedprompt' ||
          lk === 'query' ||
          lk === 'text' ||
          lk === 'value'
        ) {
          if (val !== newPrompt && (val === oldPrompt || val.trim() || lk === 'query' || lk.indexOf('prompt') !== -1)) {
            // Don't blow away unrelated short values like "Update"
            if (lk === 'value' && val.length < 8 && val !== oldPrompt) {
              // skip tiny unrelated values
            } else if (lk === 'text' && val.length < 24 && !oldPrompt) {
              // skip button labels
            } else {
              node[key] = newPrompt;
              changed = true;
            }
          }
        } else if (oldPrompt && val === oldPrompt) {
          node[key] = newPrompt;
          changed = true;
        }
      } else if (val && typeof val === 'object') {
        if (injectPromptIntoObject(val, newPrompt, oldPrompt, depth + 1)) changed = true;
      }
    }
    return changed;
  }

  function unwrapCommand(command) {
    var apiUrl = '/youtubei/v1/browse';
    if (
      command &&
      command.commandMetadata &&
      command.commandMetadata.webCommandMetadata &&
      command.commandMetadata.webCommandMetadata.apiUrl
    ) {
      apiUrl = command.commandMetadata.webCommandMetadata.apiUrl;
    }
    var body = {};
    if (!command || typeof command !== 'object') return { apiUrl: apiUrl, body: body };
    var keys = Object.keys(command);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (key === 'commandMetadata' || key === 'clickTrackingParams') continue;
      if (/Endpoint$/.test(key) || key === 'continuationCommand') {
        var ep = command[key];
        if (ep && typeof ep === 'object') {
          Object.keys(ep).forEach(function (k) {
            if (k === 'commandMetadata' || k === 'clickTrackingParams') return;
            body[k] = ep[k];
          });
        }
      }
    }
    return { apiUrl: apiUrl, body: body };
  }

  function promptLooksApplied(payload, draft, oldPrompt) {
    var extracted = extractPromptFromPayload(payload || {});
    var p = (extracted.prompt || '').trim();
    if (!p) return false;
    if (p === draft) return true;
    if (draft && p.indexOf(draft.slice(0, Math.min(32, draft.length))) === 0) return true;
    if (oldPrompt && p !== oldPrompt && draft && p.length >= Math.min(12, draft.length)) {
      // Prompt changed away from old toward something else — still may be AI-normalized.
      var dWords = draft.toLowerCase().split(/\s+/).slice(0, 4);
      var hits = 0;
      for (var i = 0; i < dWords.length; i++) {
        if (dWords[i].length > 3 && p.toLowerCase().indexOf(dWords[i]) !== -1) hits++;
      }
      if (hits >= 2) return true;
    }
    return false;
  }

  async function silentUpsertFeed(opts) {
    var name = String((opts && opts.name) || '').trim();
    var draft = String((opts && opts.prompt) || '').trim();
    var preferCreate = Boolean(opts && opts.create);
    if (!draft) return { ok: false, error: 'missing-prompt' };

    var data = readChipBarData();
    var renderers = collectChipRenderers(data);
    if (!renderers.length) return { ok: false, error: 'no-chip-data' };

    var allToken = findAllToken(renderers);
    var renderer = preferCreate ? findCreateRenderer(renderers) : findRendererByLabel(name);
    if (!renderer && !preferCreate) {
      // Fallback: first custom-looking renderer (oldest-ish by bar order).
      for (var i = 0; i < renderers.length; i++) {
        if (looksLikeCustomFeedRenderer(renderers[i])) {
          renderer = renderers[i];
          name = rendererLabel(renderer) || name;
          break;
        }
      }
    }
    if (!renderer) return { ok: false, error: preferCreate ? 'create-renderer-missing' : 'renderer-not-found' };

    var token = findContinuationToken(renderer);
    if (!token) return { ok: false, error: 'no-token' };

    post({
      type: 'replace-status',
      status: 'silent-browse',
      name: name || rendererLabel(renderer),
      create: preferCreate,
    });

    var formPayload = await browseContinuation(token);
    if (!formPayload) return { ok: false, error: 'browse-failed' };

    var formNode = deepFind(
      formPayload,
      function (v) {
        return v && typeof v === 'object' && v.feedCustomizationFormViewModel;
      },
      0,
    );
    if (!formNode) {
      if (allToken) {
        try {
          await browseContinuation(allToken);
        } catch (_) {}
      }
      return { ok: false, error: 'no-form' };
    }

    var model = formNode.feedCustomizationFormViewModel;
    var oldPrompt = extractPromptFromPayload(formPayload).prompt || '';
    var submit = pickSubmitCommand(model, preferCreate);
    if (!submit) submit = pickSubmitCommand(formPayload, preferCreate);
    if (!submit) {
      if (allToken) {
        try {
          await browseContinuation(allToken);
        } catch (_) {}
      }
      return { ok: false, error: 'no-submit-command' };
    }

    var injectedCmd = JSON.parse(JSON.stringify(submit));
    injectPromptIntoObject(injectedCmd, draft, oldPrompt, 0);
    var unwrapped = unwrapCommand(injectedCmd);
    injectPromptIntoObject(unwrapped.body, draft, oldPrompt, 0);

    var variants = [];
    variants.push(JSON.parse(JSON.stringify(unwrapped.body)));
    var withQuery = Object.assign({}, unwrapped.body, { query: draft });
    variants.push(withQuery);
    variants.push(Object.assign({}, unwrapped.body, { prompt: draft }));
    variants.push(
      Object.assign({}, unwrapped.body, {
        formData: Object.assign({}, unwrapped.body.formData || {}, { prompt: draft, query: draft }),
      }),
    );
    if (oldPrompt) {
      var replaced = JSON.parse(JSON.stringify(unwrapped.body));
      injectPromptIntoObject(replaced, draft, oldPrompt, 0);
      variants.push(replaced);
    }

    var posted = null;
    var usedVariant = -1;
    for (var v = 0; v < variants.length; v++) {
      post({ type: 'replace-status', status: 'silent-post', variant: v, apiUrl: unwrapped.apiUrl });
      posted = await innertubePost(unwrapped.apiUrl, variants[v]);
      if (!posted) continue;
      if (posted.error) continue;
      usedVariant = v;
      // Verify by re-reading the feed form in the background.
      var verify = await browseContinuation(token);
      if (verify && promptLooksApplied(verify, draft, oldPrompt)) {
        if (allToken) {
          try {
            await browseContinuation(allToken);
          } catch (_) {}
        }
        return {
          ok: true,
          name: name || rendererLabel(renderer),
          prompt: draft,
          oldPrompt: oldPrompt,
          variant: usedVariant,
          verified: true,
        };
      }
      // Some updates return the new form directly in the POST response.
      if (promptLooksApplied(posted, draft, oldPrompt)) {
        if (allToken) {
          try {
            await browseContinuation(allToken);
          } catch (_) {}
        }
        return {
          ok: true,
          name: name || rendererLabel(renderer),
          prompt: draft,
          oldPrompt: oldPrompt,
          variant: usedVariant,
          verified: true,
        };
      }
    }

    if (allToken) {
      try {
        await browseContinuation(allToken);
      } catch (_) {}
    }
    return {
      ok: false,
      error: 'silent-not-persisted',
      variant: usedVariant,
      oldPrompt: oldPrompt,
    };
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

  // While replace/create is running, rewrite Innertube bodies that still carry the old prompt.
  var pendingRewrite = null; // { oldPrompt, newPrompt }
  var lastRewriteHit = null; // { url, at }

  function jsonEscape(str) {
    return JSON.stringify(String(str || '')).slice(1, -1);
  }

  function rewriteRequestBody(body, oldPrompt, newPrompt) {
    if (body == null) return { body: body, changed: false };
    if (typeof body !== 'string') return { body: body, changed: false };
    var oldEsc = jsonEscape(oldPrompt);
    var newEsc = jsonEscape(newPrompt);
    if (oldEsc && body.indexOf(oldEsc) !== -1) {
      return { body: body.split(oldEsc).join(newEsc), changed: true };
    }
    // Some payloads send the prompt under common keys without matching the visible old text.
    try {
      var obj = JSON.parse(body);
      var changed = false;
      function walk(node, depth) {
        if (!node || typeof node !== 'object' || depth > 12) return;
        if (Array.isArray(node)) {
          for (var i = 0; i < node.length; i++) walk(node[i], depth + 1);
          return;
        }
        var keys = Object.keys(node);
        for (var k = 0; k < keys.length; k++) {
          var key = keys[k];
          var val = node[key];
          if (typeof val === 'string') {
            var lk = key.toLowerCase();
            if (
              (lk === 'prompt' ||
                lk === 'prompttext' ||
                lk === 'userprompt' ||
                lk === 'feedprompt' ||
                lk === 'query' ||
                lk === 'text') &&
              val.trim()
            ) {
              if (val !== newPrompt) {
                node[key] = newPrompt;
                changed = true;
              }
            } else if (oldPrompt && val === oldPrompt) {
              node[key] = newPrompt;
              changed = true;
            }
          } else if (val && typeof val === 'object') {
            walk(val, depth + 1);
          }
        }
      }
      walk(obj, 0);
      if (changed) return { body: JSON.stringify(obj), changed: true };
    } catch (_) {}
    return { body: body, changed: false };
  }

  // Capture prompts whenever YouTube itself loads a customization form (user click).
  var originalFetch = window.fetch;
  window.fetch = function () {
    var args = arguments;
    var url = '';
    try {
      url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
    } catch (_) {}

    if (pendingRewrite && url && url.indexOf('/youtubei/') !== -1) {
      try {
        var init = args[1];
        if (init && typeof init.body === 'string') {
          var rewritten = rewriteRequestBody(
            init.body,
            pendingRewrite.oldPrompt,
            pendingRewrite.newPrompt,
          );
          if (rewritten.changed) {
            var nextInit = {};
            for (var key in init) {
              if (Object.prototype.hasOwnProperty.call(init, key)) nextInit[key] = init[key];
            }
            nextInit.body = rewritten.body;
            args = [args[0], nextInit];
            lastRewriteHit = { url: url, at: Date.now() };
            post({
              type: 'replace-status',
              status: 'rewrote-request',
              url: String(url).slice(0, 120),
            });
          }
        }
      } catch (_) {}
    }

    return originalFetch.apply(this, args).then(function (response) {
      try {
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
    if (!el) return;
    value = String(value || '');
    try {
      el.focus();
    } catch (_) {}

    // Prefer insertText so framework listeners that ignore untrusted Event() still update.
    try {
      el.select();
      if (document.execCommand('insertText', false, value)) {
        if ((el.value || '') === value) return;
      }
    } catch (_) {}

    var proto = window.HTMLTextAreaElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value);
    else el.value = value;

    try {
      el.dispatchEvent(
        new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: 'insertFromPaste',
          data: value,
        }),
      );
    } catch (_) {}
    try {
      el.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          composed: true,
          inputType: 'insertFromPaste',
          data: value,
        }),
      );
    } catch (_) {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));

    // Best-effort: mutate Lit/Polymer view-model fields if present.
    try {
      var host = el.closest(
        'ytd-feed-customization-form-view-model, .ytdFeedCustomizationFormViewModelHost',
      );
      if (host) {
        var models = [host.viewModel, host.data, host.__data, host.model];
        for (var i = 0; i < models.length; i++) {
          var m = models[i];
          if (!m || typeof m !== 'object') continue;
          ['prompt', 'promptText', 'value', 'text', 'userPrompt', 'feedPrompt'].forEach(function (k) {
            try {
              if (k in m) m[k] = value;
            } catch (_) {}
          });
          if (m.formField && typeof m.formField === 'object') {
            try {
              m.formField.value = value;
            } catch (_) {}
          }
        }
      }
    } catch (_) {}
  }

  function readVisiblePrompt() {
    var ta = getPromptTextarea();
    if (ta && (ta.value || '').trim()) return (ta.value || '').trim();
    var collapsed = document.querySelector(
      '#selected-chip-content .ytdFeedCustomizationFormViewModelCollapsedText',
    );
    return collapsed && collapsed.textContent ? collapsed.textContent.trim() : '';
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
   * Replace an existing custom feed prompt silently via Innertube (same approach as
   * background sync): browse the chip continuation, submit the form command with the
   * new prompt, verify, restore All. UI click-through is only a last-resort fallback.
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
    lastRewriteHit = null;
    post({ type: 'replace-status', status: 'start-silent', oldestName: name });
    try {
      var silent = await silentUpsertFeed({ name: name, prompt: draft, create: false });
      if (silent && silent.ok) {
        post({
          type: 'replace-result',
          ok: true,
          oldestName: name,
          prompt: draft,
          oldPrompt: silent.oldPrompt || '',
          via: 'silent',
          variant: silent.variant,
        });
        // Keep reporting under the YouTube chip label; content script remaps library/slots.
        post({ type: 'feed', name: name, prompt: draft, via: 'replace-silent' });
        return;
      }
      post({
        type: 'replace-status',
        status: 'silent-failed',
        error: (silent && silent.error) || 'unknown',
      });

      // Last resort: UI path with request rewriting.
      var chip = findChipByName(name);
      if (!chip) {
        post({
          type: 'replace-result',
          ok: false,
          error: (silent && silent.error) || 'chip-not-found',
          oldestName: name,
        });
        return;
      }

      clickChipEl(chip);
      await sleep(250);
      var opened = await waitForEditForm(name, 10000);
      if (!opened) {
        clickChipEl(chip);
        opened = await waitForEditForm(name, 6000);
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
      var oldPrompt = (ta.value || '').trim() || readVisiblePrompt();
      pendingRewrite = { oldPrompt: oldPrompt || draft, newPrompt: draft };
      setTextareaValue(ta, draft);
      await sleep(150);
      var updateBtn = getUpdateButton();
      if (!updateBtn || updateBtn.disabled) {
        post({ type: 'replace-result', ok: false, error: 'update-disabled', oldestName: name });
        return;
      }
      lastRewriteHit = null;
      updateBtn.click();
      var ok = false;
      var waitStart = Date.now();
      while (Date.now() - waitStart < 8000) {
        if (lastRewriteHit) {
          ok = true;
          break;
        }
        await sleep(200);
      }
      if (!ok) {
        post({ type: 'replace-result', ok: false, error: 'update-not-persisted', oldestName: name });
        return;
      }
      post({
        type: 'replace-result',
        ok: true,
        oldestName: name,
        prompt: draft,
        oldPrompt: oldPrompt || '',
        via: 'ui-fallback',
      });
      post({ type: 'feed', name: name, prompt: draft, via: 'replace' });
    } finally {
      pendingRewrite = null;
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
   * Create a custom feed silently via Innertube when under the slot limit.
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
    post({ type: 'create-status', status: 'start-silent' });
    try {
      var silent = await silentUpsertFeed({
        name: String(preferredName || '').trim(),
        prompt: draft,
        create: true,
      });
      if (silent && silent.ok) {
        var name = String(preferredName || '').trim() || silent.name || draft.slice(0, 40);
        post({ type: 'create-result', ok: true, name: name, prompt: draft, via: 'silent' });
        post({ type: 'feed', name: name, prompt: draft, via: 'create-silent' });
        return;
      }
      post({
        type: 'create-result',
        ok: false,
        error: (silent && silent.error) || 'silent-create-failed',
      });
    } finally {
      pendingRewrite = null;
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
