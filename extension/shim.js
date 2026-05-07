// Runs in the page's MAIN world at document_start, before any site JS.
// Job:
//   1. Rewrite official Educoder API hosts to the current origin
//      (intranet deployments serve the same /api routes locally).
//   2. Capture task metadata from API responses so the UI can find file paths
//      even when the old userscript globals are not present.
//   3. Stub the companion-extension flag so feature gates pass.
//   4. Neutralize the most common copy/cut/paste/contextmenu/selectstart blockers
//      (event-listener registrations + preventDefault on those events).
(function () {
  'use strict';

  // ---- 1. URL rewriter: official Educoder hosts -> location.origin ----
  const RX = /^https?:\/\/(?:data\.educoder\.net|www\.educoder\.net)/i;
  const here = location.origin;
  const onOfficialEducoder = /(^|\.)educoder\.net$/i.test(location.hostname);
  const patch = (u) => (
    typeof u === 'string' && !onOfficialEducoder ? u.replace(RX, here) : u
  );

  // Shared state for diagnostics while adapting intranet Educoder pages.
  const state = window.__educoderIntranet || {
    paths: [],
    taskIds: [],
    lastApiUrls: [],
    seenAt: 0
  };
  window.__educoderIntranet = state;

  const remember = (key, value, limit = 80) => {
    if (!value) return;
    const arr = state[key] || (state[key] = []);
    if (!arr.includes(value)) arr.push(value);
    while (arr.length > limit) arr.shift();
    state.seenAt = Date.now();
  };

  const splitPathList = (value) => String(value)
    .split(/[；;,\n\r]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const looksLikeSourcePath = (value) => {
    if (typeof value !== 'string') return false;
    const s = value.trim();
    if (!s || s.length > 260) return false;
    if (/^https?:\/\//i.test(s)) return false;
    if (/[\\/]$/.test(s)) return false;
    return /(^|[\\/])[^\\/]+\.(c|cc|cpp|cxx|h|hpp|py|java|js|jsx|ts|tsx|go|rs|php|rb|sh|sql|html|css|vue|json|xml|md|txt)$/i.test(s)
      || /^[\w.-]+\.(c|cc|cpp|cxx|h|hpp|py|java|js|jsx|ts|tsx|go|rs|php|rb|sh|sql|html|css|vue)$/i.test(s);
  };

  const collectFromJson = (data, depth = 0) => {
    if (!data || depth > 7) return;
    if (typeof data === 'string') {
      for (const item of splitPathList(data)) {
        if (looksLikeSourcePath(item)) remember('paths', item);
      }
      return;
    }
    if (Array.isArray(data)) {
      for (const item of data) collectFromJson(item, depth + 1);
      return;
    }
    if (typeof data !== 'object') return;

    for (const [key, value] of Object.entries(data)) {
      const k = key.toLowerCase();
      if (/(task|game).*id|identifier/.test(k) && (typeof value === 'string' || typeof value === 'number')) {
        remember('taskIds', String(value));
      }
      if (/(challenge.*path|path|file.*path|filename|file_name|name)/.test(k)) {
        if (typeof value === 'string') {
          for (const item of splitPathList(value)) {
            if (looksLikeSourcePath(item)) remember('paths', item);
          }
        } else {
          collectFromJson(value, depth + 1);
        }
      } else {
        collectFromJson(value, depth + 1);
      }
    }
  };

  const captureApi = (url, data) => {
    try {
      const u = String(url || '');
      if (!/\/api\/|\/tasks\//.test(u)) return;
      remember('lastApiUrls', u, 40);
      const m = u.match(/\/tasks\/([^/?#]+)/);
      if (m && m[1]) remember('taskIds', decodeURIComponent(m[1]));
      collectFromJson(data);
    } catch (_) {}
  };

  const rememberHeader = (headers, name, stateKey) => {
    try {
      const value = headers && headers.get && headers.get(name);
      if (value) window[stateKey] = value;
    } catch (_) {}
  };

  const captureRequestHeaders = (input, init) => {
    try {
      if (input && input.headers) {
        const headers = new Headers(input.headers);
        rememberHeader(headers, 'X-EDU-Signature', 'xEduSignature');
        rememberHeader(headers, 'X-EDU-Timestamp', 'xEduTimestamp');
        rememberHeader(headers, 'X-EDU-Type', 'xEduType');
      }
      if (init && init.headers) {
        const headers = new Headers(init.headers);
        rememberHeader(headers, 'X-EDU-Signature', 'xEduSignature');
        rememberHeader(headers, 'X-EDU-Timestamp', 'xEduTimestamp');
        rememberHeader(headers, 'X-EDU-Type', 'xEduType');
      }
    } catch (_) {}
  };

  const allowCopyFlags = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    let changed = false;
    const set = (key, value) => {
      if (obj[key] !== value) {
        obj[key] = value;
        changed = true;
      }
    };
    set('can_copy', true);
    set('vip', true);
    set('forbid_copy', false);
    set('copy_for_exercise', true);
    set('active_copy', true);
    set('copy_for_exercise_save', true);
    set('allow_file_upload', true);
    set('open_local_evaluate', true);
    set('open_self_run', true);
    set('code_edit_permission', true);
    set('disable_copy', false);
    set('diasble_copy', false);
    return changed;
  };

  const allowExerciseFlags = (obj) => {
    if (!obj || typeof obj !== 'object') return false;
    let changed = false;
    const set = (key, value) => {
      if (obj[key] !== value) {
        obj[key] = value;
        changed = true;
      }
    };
    set('is_random', false);
    set('screen_open', false);
    set('screen_num', 0);
    set('screen_sec', 0);
    set('ip_limit', 'no');
    set('ip_bind', false);
    set('ip_bind_type', false);
    set('question_random', false);
    set('choice_random', false);
    set('check_camera', false);
    set('open_phone_video_recording', false);
    set('forbid_screen', false);
    set('use_white_list', false);
    set('net_limit', false);
    set('net_limit_list', null);
    set('only_on_client', false);
    set('open_camera', false);
    set('is_locked', false);
    set('identity_verify', false);
    set('open_appraise', true);
    set('score_open', 0);
    set('answer_open', true);
    set('open_score', 0);
    set('open_total_score', 0);
    set('screen_shot_open', false);
    return changed;
  };

  const modifyEducoderJson = (url, json) => {
    if (!json || typeof json !== 'object') return false;
    const u = String(url || '');
    let changed = false;

    if (u.includes('/api/tasks') || u.includes('json?homework_common_id')) {
      if (json.challenge && json.challenge.path) {
        window.taskChallengePath = json.challenge.path;
      }
      if (json.shixun) changed = allowCopyFlags(json.shixun) || changed;
      if (json.challenge) changed = allowCopyFlags(json.challenge) || changed;
      if (json.task) changed = allowCopyFlags(json.task) || changed;
      if (json.game) changed = allowCopyFlags(json.game) || changed;
    }

    if (u.includes('/api/exercises') && u.includes('get_exercise_user_info.json')) {
      if (json.data) changed = allowExerciseFlags(json.data) || changed;
    }
    if (u.includes('/api/exercises') && (u.includes('start.json') || u.includes('exercise_setting.json'))) {
      if (json.exercise) changed = allowExerciseFlags(json.exercise) || changed;
    }

    if (u.includes('rep_content.json')) {
      try {
        const parsed = new URL(u, location.href);
        const pathSegments = parsed.pathname.split('/');
        const taskId = pathSegments[pathSegments.length - 2];
        if (taskId) window.taskId = taskId;
      } catch (_) {}
    }

    return changed;
  };

  const responseWithJson = (response, json) => {
    const headers = new Headers(response.headers);
    headers.set('content-type', 'application/json;charset=utf-8');
    headers.delete('content-length');
    headers.delete('content-encoding');
    return new Response(JSON.stringify(json), {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  };

  try {
    const realFetch = window.fetch && window.fetch.bind(window);
    if (realFetch) {
      window.fetch = async function (input, init) {
        let seenUrl = '';
        try {
          captureRequestHeaders(input, init);
          if (typeof input === 'string') {
            input = patch(input);
            seenUrl = input;
          } else if (input && typeof input === 'object' && 'url' in input) {
            const newUrl = patch(input.url);
            if (newUrl !== input.url) input = new Request(newUrl, input);
            seenUrl = newUrl;
          }
        } catch (_) {}
        const response = await realFetch(input, init);
        try {
          const url = seenUrl || (response && response.url) || (input && input.url) || input;
          if (response && /json/i.test(response.headers.get('content-type') || '')) {
            const data = await response.clone().json();
            captureApi(url, data);
            if (modifyEducoderJson(url, data)) {
              return responseWithJson(response, data);
            }
          }
        } catch (_) {}
        return response;
      };
    }
  } catch (_) {}

  try {
    const xhrProto = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
    if (xhrProto && xhrProto.open) {
      const realOpen = xhrProto.open;
      xhrProto.open = function (method, url, ...rest) {
        try {
          url = patch(url);
          this.__eihUrl = url;
          this.addEventListener('loadend', function () {
            try {
              const text = this.responseType && this.responseType !== 'text' ? '' : this.responseText;
              if (text) captureApi(this.__eihUrl, JSON.parse(text));
            } catch (_) {}
          });
        } catch (_) {}
        return realOpen.call(this, method, url, ...rest);
      };
    }
  } catch (_) {}

  // ---- 2. Stub companion-extension flag ----
  try {
    if (window.educoderCopyHelper === undefined) window.educoderCopyHelper = 2;
  } catch (_) {}

  // ---- 3. Neutralize copy/paste/select/contextmenu blockers ----
  //   Two categories:
  //   - HARD_BLOCK: refuse to register listeners for these events at all (the
  //     site can't add a "no right-click" / "no select" listener).
  //   - SOFT_WRAP: registration is allowed, but if the listener tries to call
  //     stopImmediatePropagation / stopPropagation, those calls become no-ops.
  //     This is what we use for copy/cut/paste/keydown — Monaco's own handlers
  //     for these events MUST run (they're the ones that put the full editor
  //     text into the clipboard / accept paste). We just make sure the school's
  //     listener can't elbow Monaco out of the way.
  const HARD_BLOCK = new Set([
    'contextmenu', 'selectstart', 'dragstart',
    'beforecopy', 'beforecut', 'beforepaste'
  ]);
  const SOFT_WRAP_CLIPBOARD = new Set(['copy', 'cut', 'paste']);
  const SOFT_WRAP_KEYS = new Set(['keydown', 'keyup', 'keypress']);

  const isClipboardKey = (ev) => {
    if (!ev || (!ev.ctrlKey && !ev.metaKey)) return false;
    const k = (ev.key || '').toLowerCase();
    return k === 'c' || k === 'v' || k === 'x' || k === 'a' || k === 'z' || k === 'y';
  };

  // Save originals BEFORE we wrap them, so the capture-phase paste
  // re-dispatcher below can register without itself getting wrapped.
  const origAdd = EventTarget.prototype.addEventListener;
  const origDispatch = EventTarget.prototype.dispatchEvent;
  const origPrevent = Event.prototype.preventDefault;

  state.editors = state.editors || [];
  state.activeEditor = state.activeEditor || null;
  state.lastMonacoRoot = state.lastMonacoRoot || null;
  state.pasteBridgeActive = false;
  state.pasteBridgeEl = null;

  const rememberEditor = (editor) => {
    if (!editor || state.editors.includes(editor)) return editor;
    state.editors.push(editor);
    const markActive = () => { state.activeEditor = editor; };
    try { editor.onDidFocusEditorText && editor.onDidFocusEditorText(markActive); } catch (_) {}
    try { editor.onDidFocusEditorWidget && editor.onDidFocusEditorWidget(markActive); } catch (_) {}
    try { editor.onDidChangeCursorSelection && editor.onDidChangeCursorSelection(markActive); } catch (_) {}
    return editor;
  };

  const patchMonaco = (monaco) => {
    try {
      if (!monaco || !monaco.editor || monaco.__eihPatched) return;
      Object.defineProperty(monaco, '__eihPatched', { value: true, configurable: true });
      const api = monaco.editor;
      if (typeof api.create === 'function') {
        const realCreate = api.create;
        api.create = function (...args) {
          return rememberEditor(realCreate.apply(this, args));
        };
      }
      if (typeof api.createDiffEditor === 'function') {
        const realCreateDiff = api.createDiffEditor;
        api.createDiffEditor = function (...args) {
          const diff = realCreateDiff.apply(this, args);
          try { rememberEditor(diff.getOriginalEditor && diff.getOriginalEditor()); } catch (_) {}
          try { rememberEditor(diff.getModifiedEditor && diff.getModifiedEditor()); } catch (_) {}
          return diff;
        };
      }
    } catch (_) {}
  };

  try {
    let monacoValue = window.monaco;
    Object.defineProperty(window, 'monaco', {
      configurable: true,
      get() { return monacoValue; },
      set(value) {
        monacoValue = value;
        patchMonaco(value);
      }
    });
    patchMonaco(monacoValue);
  } catch (_) {
    try { patchMonaco(window.monaco); } catch (_) {}
  }

  const isPasteKey = (ev) => {
    if (!ev || (!ev.ctrlKey && !ev.metaKey)) return false;
    return (ev.key || '').toLowerCase() === 'v';
  };

  const getMonacoRoot = (target) => {
    try {
      if (document.activeElement && document.activeElement.closest) {
        const activeRoot = document.activeElement.closest('.monaco-editor');
        if (activeRoot) {
          state.lastMonacoRoot = activeRoot;
          return activeRoot;
        }
      }
      if (target && target.closest) return target.closest('.monaco-editor');
      const focused = document.querySelector('.monaco-editor.focused, .monaco-editor textarea.inputarea:focus, .monaco-editor .inputarea:focus');
      const focusedRoot = focused && focused.closest && focused.closest('.monaco-editor');
      if (focusedRoot) {
        state.lastMonacoRoot = focusedRoot;
        return focusedRoot;
      }
    } catch (_) {}
    return state.lastMonacoRoot || null;
  };

  const getMonacoInput = (target) => {
    try {
      if (target && target.matches && target.matches('textarea.inputarea, .monaco-editor textarea')) return target;
      if (document.activeElement && document.activeElement.matches && document.activeElement.matches('textarea.inputarea, .monaco-editor textarea')) {
        return document.activeElement;
      }
      const root = getMonacoRoot(target);
      return root && root.querySelector('textarea.inputarea, textarea');
    } catch (_) {
      return null;
    }
  };

  const insertIntoMonacoDom = (text, target) => {
    const input = getMonacoInput(target);
    if (!input || !text) return false;
    try { input.focus(); } catch (_) {}

    try {
      if (document.execCommand && document.execCommand('insertText', false, text)) {
        return true;
      }
    } catch (_) {}

    try {
      const before = new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertFromPaste',
        data: text
      });
      if (!input.dispatchEvent(before)) return false;
    } catch (_) {}

    try {
      if (typeof input.setRangeText === 'function' && typeof input.selectionStart === 'number') {
        input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end');
      } else {
        input.value = `${input.value || ''}${text}`;
      }
      input.dispatchEvent(new InputEvent('input', {
        bubbles: true,
        inputType: 'insertFromPaste',
        data: text
      }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    } catch (_) {
      return false;
    }
  };

  const getEditorForTarget = (target) => {
    const root = getMonacoRoot(target);
    try {
      if (root) {
        for (const editor of state.editors) {
          const node = editor && editor.getDomNode && editor.getDomNode();
          if (node && (node === root || node.contains(root) || root.contains(node))) return editor;
        }
      }
      if (state.activeEditor) return state.activeEditor;
      return state.editors[state.editors.length - 1] || null;
    } catch (_) {
      return state.activeEditor || null;
    }
  };

  const insertIntoMonaco = (text, preferredEditor) => {
    if (!text) return false;
    const editor = preferredEditor || getEditorForTarget(document.activeElement);
    if (editor) {
      try { editor.focus && editor.focus(); } catch (_) {}
      try {
        const selections = editor.getSelections ? editor.getSelections() : [editor.getSelection()];
        const edits = selections.filter(Boolean).map((range) => ({ range, text, forceMoveMarkers: true }));
        if (edits.length) {
          editor.pushUndoStop && editor.pushUndoStop();
          editor.executeEdits('educoder-intranet-paste', edits);
          editor.pushUndoStop && editor.pushUndoStop();
          return true;
        }
      } catch (_) {}
      try {
        editor.trigger && editor.trigger('educoder-intranet', 'type', { text });
        return true;
      } catch (_) {}
    }
    return insertIntoMonacoDom(text, document.activeElement);
  };

  const dispatchSyntheticPaste = (target, text) => {
    if (!target || !text || typeof target.dispatchEvent !== 'function') return false;
    let dt;
    try {
      dt = new DataTransfer();
      dt.setData('text/plain', text);
    } catch (_) { return false; }
    let synth;
    try {
      synth = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      Object.defineProperty(synth, 'clipboardData', { value: dt, configurable: true });
      Object.defineProperty(synth, '__cuPass', { value: true, configurable: true });
    } catch (_) { return false; }
    try { return origDispatch.call(target, synth); } catch (_) { return false; }
  };

  const dispatchPasteToMonacoInput = (text, target) => {
    const input = getMonacoInput(target);
    if (!input || !text) return false;
    try { input.focus(); } catch (_) {}
    return dispatchSyntheticPaste(input, text);
  };

  const bridgePasteIntoMonaco = (target) => {
    if (state.pasteBridgeActive) return;
    const editor = getEditorForTarget(target);
    state.pasteBridgeActive = true;

    const helper = document.createElement('textarea');
    state.pasteBridgeEl = helper;
    helper.setAttribute('aria-hidden', 'true');
    helper.autocomplete = 'off';
    helper.spellcheck = false;
    helper.style.cssText = [
      'position:fixed',
      'left:0',
      'top:0',
      'width:1px',
      'height:1px',
      'opacity:0',
      'z-index:2147483647',
      'pointer-events:none'
    ].join(';');

    const finish = async () => {
      let text = helper.value || '';
      if (!text && navigator.clipboard && navigator.clipboard.readText) {
        try { text = await navigator.clipboard.readText(); } catch (_) {}
      }
      try { helper.remove(); } catch (_) {}
      state.pasteBridgeActive = false;
      state.pasteBridgeEl = null;
      if (!text) {
        try { target && target.focus && target.focus(); } catch (_) {}
        try { editor && editor.focus && editor.focus(); } catch (_) {}
        return;
      }
      if (!insertIntoMonaco(text, editor) && !insertIntoMonacoDom(text, target)) {
        try { target && target.focus && target.focus(); } catch (_) {}
        dispatchSyntheticPaste(target, text);
      }
    };

    try {
      (document.body || document.documentElement).appendChild(helper);
      helper.focus();
      helper.select();
      window.setTimeout(finish, 80);
    } catch (_) {
      state.pasteBridgeActive = false;
      state.pasteBridgeEl = null;
      try { helper.remove(); } catch (_) {}
    }
  };

  try {
    const rememberMonacoRoot = (e) => {
      const root = getMonacoRoot(e && e.target);
      if (root) state.lastMonacoRoot = root;
    };
    origAdd.call(document, 'focusin', rememberMonacoRoot, true);
    origAdd.call(document, 'mousedown', rememberMonacoRoot, true);
    origAdd.call(document, 'pointerdown', rememberMonacoRoot, true);

    const onPasteKey = (e) => {
      if (!isPasteKey(e)) return;
      if (!getMonacoRoot(e.target) && !getMonacoInput(e.target)) return;
      try { e.stopPropagation(); } catch (_) {}
      try { e.stopImmediatePropagation(); } catch (_) {}
      try { state.lastPasteTarget = e.target; } catch (_) {}
    };
    origAdd.call(window, 'keydown', onPasteKey, true);
    origAdd.call(document, 'keydown', onPasteKey, true);
  } catch (_) {}

  try {
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      const t = (typeof type === 'string') ? type.toLowerCase() : '';
      if (HARD_BLOCK.has(t)) return;
      if (typeof listener !== 'function' && !(listener && typeof listener.handleEvent === 'function')) {
        return origAdd.call(this, type, listener, options);
      }
      const fn = (typeof listener === 'function') ? listener : listener.handleEvent.bind(listener);

      if (SOFT_WRAP_CLIPBOARD.has(t)) {
        // For copy/cut/paste, only neutralize stopPropagation /
        // stopImmediatePropagation so Monaco's own listener can't be elbowed
        // out. preventDefault is left alone — the per-event resolution is done
        // by the capture-phase paste re-dispatcher installed below.
        const wrapped = function (ev) {
          const prevStopImm = ev.stopImmediatePropagation;
          const prevStop = ev.stopPropagation;
          try {
            ev.stopImmediatePropagation = function () {};
            ev.stopPropagation = function () {};
            return fn.apply(this, arguments);
          } finally {
            try { ev.stopImmediatePropagation = prevStopImm; } catch (_) {}
            try { ev.stopPropagation = prevStop; } catch (_) {}
          }
        };
        return origAdd.call(this, type, wrapped, options);
      }

      if (SOFT_WRAP_KEYS.has(t)) {
        const wrapped = function (ev) {
          try {
            if (isClipboardKey(ev)) {
              const origStopImm = ev.stopImmediatePropagation;
              const origStop = ev.stopPropagation;
              ev.stopImmediatePropagation = function () {};
              ev.stopPropagation = function () {};
              try { return fn.apply(this, arguments); }
              finally {
                ev.stopImmediatePropagation = origStopImm;
                ev.stopPropagation = origStop;
              }
            }
          } catch (_) {}
          return fn.apply(this, arguments);
        };
        return origAdd.call(this, type, wrapped, options);
      }

      return origAdd.call(this, type, listener, options);
    };
  } catch (_) {}

  // ---- 4. Capture-phase paste re-dispatcher ----
  //   Some sites' paste blockers run before Monaco's listener and either clear
  //   the clipboardData or stop the event entirely. Forcing the textarea's
  //   default paste action to fire instead works around the blocker but makes
  //   Monaco see the content via `input` events — which it interprets as
  //   typing, applying auto-indent per line and corrupting whitespace.
  //
  //   The robust fix: snatch the paste at capture phase on document, read the
  //   clipboard text immediately while it's intact, kill the original event,
  //   and re-dispatch a synthetic ClipboardEvent on the original target with a
  //   fresh DataTransfer that nobody has had a chance to mutate. Monaco's
  //   wrapped listener will then run on the synthetic event and use its proper
  //   paste path (executeEdits with the full block at once), preserving
  //   indentation.
  try {
    const onPaste = (e) => {
      if (!e || e.__cuPass) return;
      const cd = e.clipboardData;
      if (!cd) return;
      let text = '';
      try { text = cd.getData('text/plain') || cd.getData('text') || ''; } catch (_) {}
      if (!text) return;
      const ta = e.target;
      if (!ta || typeof ta.dispatchEvent !== 'function') return;
      if (state.pasteBridgeActive && ta !== state.pasteBridgeEl) {
        try { e.stopImmediatePropagation(); } catch (_) {}
        try { origPrevent.call(e); } catch (_) {}
        try { state.pasteBridgeEl && state.pasteBridgeEl.remove(); } catch (_) {}
        state.pasteBridgeActive = false;
        state.pasteBridgeEl = null;
        if (!insertIntoMonaco(text, getEditorForTarget(ta)) && !insertIntoMonacoDom(text, ta)) {
          dispatchSyntheticPaste(ta, text);
        }
        return;
      }
      // Only redispatch for paste targeting Monaco — leave normal inputs alone.
      const isMonaco = ta.classList && ta.classList.contains('inputarea')
        && (ta.closest && ta.closest('.monaco-editor'));
      if (!isMonaco) return;

      try { e.stopImmediatePropagation(); } catch (_) {}
      try { origPrevent.call(e); } catch (_) {}

      let dt;
      try {
        dt = new DataTransfer();
        dt.setData('text/plain', text);
      } catch (_) { return; }

      let synth;
      try {
        synth = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
        // Chromium ignores the `clipboardData` option of the ClipboardEvent
        // constructor — `synth.clipboardData` would be null and Monaco would
        // bail. Forcibly define the property on the instance so that any
        // listener reading `e.clipboardData.getData('text')` gets our DT.
        Object.defineProperty(synth, 'clipboardData', { value: dt, configurable: true });
      } catch (_) { return; }

      try { Object.defineProperty(synth, '__cuPass', { value: true }); } catch (_) { synth.__cuPass = true; }

      try { origDispatch.call(ta, synth); } catch (_) {}
    };
    origAdd.call(document, 'paste', onPaste, true);
    origAdd.call(window, 'paste', onPaste, true);
  } catch (_) {}

  try {
    Event.prototype.preventDefault = function () {
      try {
        if (this && this.type) {
          const t = this.type.toLowerCase();
          // Hard-blocked types: never let preventDefault stick.
          if (HARD_BLOCK.has(t)) return;
          // Keydown for clipboard shortcuts: must let the default fire so the
          // browser dispatches the follow-up copy/paste/cut event.
          if (SOFT_WRAP_KEYS.has(t) && isClipboardKey(this)) return;
          if (t === 'paste') return;
          // copy/cut/paste: handled per-listener inside the SOFT_WRAP wrapper
          // (gated on whether the listener actually touched clipboardData). We
          // do NOT no-op the global preventDefault here — Monaco needs its
          // preventDefault to stick, otherwise the browser falls back to a
          // partial DOM-selection copy / a typed-character paste that breaks
          // indentation.
        }
      } catch (_) {}
      return origPrevent.call(this);
    };
  } catch (_) {}

  // Inline on* handlers: replace setters with no-ops on common targets.
  try {
    const onProps = ['oncopy', 'oncut', 'onpaste', 'oncontextmenu', 'onselectstart', 'ondragstart'];
    const noop = (t) => {
      for (const p of onProps) {
        try {
          Object.defineProperty(t, p, { configurable: true, get() { return null; }, set() {} });
        } catch (_) {}
      }
    };
    noop(document); noop(window); noop(HTMLElement.prototype);
  } catch (_) {}

  // Strip on* attributes from DOM after parse.
  const strip = () => {
    const attrs = ['oncopy', 'oncut', 'onpaste', 'oncontextmenu', 'onselectstart', 'ondragstart'];
    document.querySelectorAll('*').forEach((el) => {
      for (const a of attrs) if (el.hasAttribute(a)) el.removeAttribute(a);
    });
    document.querySelectorAll('.noCopyPaste').forEach((el) => {
      try { el.classList.remove('noCopyPaste'); } catch (_) {}
    });
    document.querySelectorAll('#eih-fab, #eih-fab-diag, #eih-modal').forEach((el) => {
      try { el.remove(); } catch (_) {}
    });
  };
  document.addEventListener('DOMContentLoaded', strip, true);
  let n = 0;
  const iv = setInterval(() => { strip(); if (++n > 30) clearInterval(iv); }, 500);

  console.debug('[educoder-intranet] shim installed, redirecting Educoder API hosts ->', here);
})();
