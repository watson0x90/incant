(() => {
  'use strict';

  // --- Iframe Safety Gate ---
  // Skip unsafe iframe contexts to reduce attack surface while preserving
  // functionality in legitimate iframed editors (Zendesk, CMS, etc.)
  if (window !== window.top) {
    // Block data: and blob: frames — weak origin model
    const proto = location.protocol;
    if (proto === 'data:' || proto === 'blob:') return;

    // Block known sensitive third-party iframe origins (payment, auth, ads)
    const BLOCKED_ORIGINS = [
      'js.stripe.com', 'checkout.stripe.com',
      'www.paypal.com', 'www.paypalobjects.com',
      'pay.google.com',
      'accounts.google.com',
      'appleid.apple.com',
      'login.microsoftonline.com', 'login.live.com',
      'www.facebook.com',  // FB login widgets
      'recaptcha.net', 'www.google.com',  // reCAPTCHA frames
      'challenges.cloudflare.com',  // Turnstile
      'hcaptcha.com', 'newassets.hcaptcha.com',
      'bid.g.doubleclick.net', 'tpc.googlesyndication.com',  // ad frames
    ];
    try {
      const host = location.hostname;
      if (BLOCKED_ORIGINS.some((b) => host === b || host.endsWith('.' + b))) return;
    } catch {
      // Cross-origin location access blocked — skip this frame to be safe
      return;
    }
  }

  // --- Inline constants (content scripts can't use ES module imports) ---
  const SHORTCUT_PREFIX = '/';
  const TRIGGER_MODES = { PREFIX: 'prefix', SUFFIX: 'suffix' };
  const STORAGE_KEYS = {
    INCANTATIONS: 'incantations',
    SETTINGS: 'settings',
  };

  // --- State ---
  let incantations = [];
  const DEFAULT_SETTINGS = { triggerMode: TRIGGER_MODES.PREFIX, triggerKeys: ['Space', 'Enter'], enabled: true };
  let settings = { ...DEFAULT_SETTINGS };
  let shortcutMap = new Map(); // shortcut -> { html, plain }
  let isExpanding = false;

  /** Validate and extract only known fields from a raw settings object. */
  function sanitizeSettings(raw) {
    if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
    const mode = raw.triggerMode === TRIGGER_MODES.SUFFIX ? TRIGGER_MODES.SUFFIX : TRIGGER_MODES.PREFIX;
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
      triggerMode: mode,
      triggerKeys: mode === TRIGGER_MODES.SUFFIX
        ? ['/']
        : (Array.isArray(raw.triggerKeys)
          ? raw.triggerKeys.filter((k) => typeof k === 'string')
          : ['Space', 'Enter']),
    };
  }

  // --- Helpers ---

  function stripHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const BLOCK_TAGS = new Set(['p', 'div', 'ul', 'ol', 'blockquote']);

    function walk(node) {
      let text = '';
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          text += child.textContent;
          continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = child.tagName.toLowerCase();
        if (tag === 'br') {
          text += '\n';
        } else if (tag === 'li') {
          // Ensure bullet starts on a new line
          if (text && !text.endsWith('\n')) text += '\n';
          text += '\u2022 ' + walk(child).trim();
        } else if (BLOCK_TAGS.has(tag)) {
          // Block elements get newlines before and after
          if (text && !text.endsWith('\n')) text += '\n';
          text += walk(child);
          if (text && !text.endsWith('\n')) text += '\n';
        } else {
          // Inline elements — just recurse
          text += walk(child);
        }
      }
      return text;
    }

    return walk(doc.body).replace(/\n{3,}/g, '\n\n').trim();
  }

  function sanitizeHtmlForInjection(html) {
    const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 'a', 'ul', 'ol', 'li', 'br', 'p', 'div', 'span']);
    const doc = new DOMParser().parseFromString(html, 'text/html');
    function walk(node) {
      const children = [...node.childNodes];
      for (const child of children) {
        if (child.nodeType === Node.TEXT_NODE) continue;
        if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = child.tagName.toLowerCase();
          if (!ALLOWED.has(tag)) {
            child.replaceWith(document.createTextNode(child.textContent));
          } else {
            // For <a> tags, validate href protocol; remove entire element if invalid
            if (tag === 'a') {
              const href = child.getAttribute('href') || '';
              if (!/^https?:\/\/|^mailto:/i.test(href)) {
                child.replaceWith(document.createTextNode(child.textContent));
                continue;
              }
              // Strip all attributes except href
              const attrs = [...child.attributes];
              for (const attr of attrs) {
                if (attr.name !== 'href') child.removeAttribute(attr.name);
              }
            } else {
              const attrs = [...child.attributes];
              for (const attr of attrs) {
                child.removeAttribute(attr.name);
              }
            }
            walk(child);
          }
        } else {
          child.remove();
        }
      }
    }
    walk(doc.body);
    return doc.body.innerHTML;
  }

  // --- Storage Loading ---

  function buildShortcutMap(list) {
    shortcutMap.clear();
    if (!Array.isArray(list)) return;
    const isPrefix = settings.triggerMode !== TRIGGER_MODES.SUFFIX;
    for (const inc of list) {
      if (!inc || typeof inc.shortcut !== 'string' || typeof inc.content !== 'string') continue;
      if (inc.status && inc.status !== 'active') continue;
      // In prefix mode, the map key includes the / prefix for matching
      // In suffix mode, the map key is the bare shortcut
      const key = isPrefix ? SHORTCUT_PREFIX + inc.shortcut : inc.shortcut;
      shortcutMap.set(key, {
        html: inc.content,
        plain: stripHtml(inc.content),
      });
    }
  }

  function loadFromStorage() {
    chrome.storage.local.get(
      [STORAGE_KEYS.INCANTATIONS, STORAGE_KEYS.SETTINGS],
      (data) => {
        // Load settings first — trigger mode affects how the shortcut map is keyed
        if (data[STORAGE_KEYS.SETTINGS]) {
          settings = sanitizeSettings(data[STORAGE_KEYS.SETTINGS]);
        }
        if (data[STORAGE_KEYS.INCANTATIONS]) {
          incantations = data[STORAGE_KEYS.INCANTATIONS];
        }
        buildShortcutMap(incantations);
      }
    );
  }

  // Sync cache when storage changes (e.g., user adds a snippet in options page)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[STORAGE_KEYS.SETTINGS]) {
      settings = sanitizeSettings(changes[STORAGE_KEYS.SETTINGS].newValue);
      // Trigger mode change affects map keys — rebuild
      buildShortcutMap(incantations);
    }
    if (changes[STORAGE_KEYS.INCANTATIONS]) {
      incantations = changes[STORAGE_KEYS.INCANTATIONS].newValue || [];
      buildShortcutMap(incantations);
    }
  });

  // --- Word Extraction ---

  // Map setting names to actual characters
  // Include \u00A0 (non-breaking space) — browsers insert &nbsp; in contenteditable when pressing Space
  const TRIGGER_KEY_MAP = { 'Space': ' ', 'Enter': '\n', '/': '/' };
  const NBSP = '\u00A0';

  function getActiveTriggerChars() {
    const chars = (settings.triggerKeys || ['Space', 'Enter'])
      .map((k) => TRIGGER_KEY_MAP[k])
      .filter(Boolean);
    // If space is a trigger, also accept non-breaking space (contenteditable behavior)
    if (chars.includes(' ') && !chars.includes(NBSP)) {
      chars.push(NBSP);
    }
    return chars;
  }

  /**
   * Extract the shortcut word (before the trigger character) from an input/textarea.
   * The trigger char (space/enter/slash) is already in the value at cursorPos-1.
   * Returns { word, start, end } or null if no shortcut found.
   * `end` includes the trigger character so it gets replaced too.
   */
  function getWordBeforeCursor(el) {
    const value = el.value;
    const cursorPos = el.selectionEnd;

    if (cursorPos < 2) return null;

    // The character just inserted (trigger) is at cursorPos-1
    const triggerChar = value[cursorPos - 1];
    if (!getActiveTriggerChars().includes(triggerChar)) return null;

    const isSuffix = settings.triggerMode === TRIGGER_MODES.SUFFIX;

    // Walk backwards from before the trigger char to find word start
    let start = cursorPos - 1;
    while (start > 0 && value[start - 1] !== ' ' && value[start - 1] !== '\n' && value[start - 1] !== '\t') {
      start--;
    }

    const word = value.slice(start, cursorPos - 1); // exclude trigger char from word

    if (isSuffix) {
      // Suffix mode: word is bare shortcut, trigger is /
      if (!word || word.includes('/')) return null;
    } else {
      // Prefix mode: word must start with /
      if (!word.startsWith(SHORTCUT_PREFIX)) return null;
    }

    return { word, start, end: cursorPos }; // end includes trigger char
  }

  /**
   * Extract the shortcut word from a contenteditable element using Selection API.
   * The trigger char (space/enter/slash) is already in the text node.
   * Returns { word, range } or null. Range includes the trigger char.
   */
  function getWordBeforeCursorContentEditable() {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;

    const range = selection.getRangeAt(0);
    const node = range.startContainer;

    // Only work with text nodes
    if (node.nodeType !== Node.TEXT_NODE) return null;

    const text = node.textContent;
    const cursorPos = range.startOffset;

    if (cursorPos < 2) return null;

    // The trigger char is at cursorPos-1
    const triggerChar = text[cursorPos - 1];
    if (!getActiveTriggerChars().includes(triggerChar)) return null;

    const isSuffix = settings.triggerMode === TRIGGER_MODES.SUFFIX;

    // Walk backwards from before the trigger char to find word start
    // Treat both regular space and non-breaking space as word boundaries
    let start = cursorPos - 1;
    while (start > 0 && text[start - 1] !== ' ' && text[start - 1] !== NBSP && text[start - 1] !== '\n' && text[start - 1] !== '\t') {
      start--;
    }

    const word = text.slice(start, cursorPos - 1); // exclude trigger char

    if (isSuffix) {
      if (!word || word.includes('/')) return null;
    } else {
      if (!word.startsWith(SHORTCUT_PREFIX)) return null;
    }

    // Build a range that covers the word + trigger char
    const wordRange = document.createRange();
    wordRange.setStart(node, start);
    wordRange.setEnd(node, cursorPos); // includes trigger char

    return { word, range: wordRange };
  }

  // --- Replacement ---

  /**
   * Replace the shortcut in an input/textarea with expanded content.
   */
  function replaceInInputField(el, wordInfo, expandedContent) {
    // Collapse newlines to spaces for single-line input fields
    let content = expandedContent;
    if (el.tagName === 'INPUT') {
      content = content.replace(/\n/g, ' ');
    }

    const before = el.value.slice(0, wordInfo.start);
    const after = el.value.slice(wordInfo.end);
    const newValue = before + content + after;

    // Use native setter to bypass React/framework value property overrides
    const proto = el.tagName === 'TEXTAREA'
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;

    if (nativeSetter) {
      nativeSetter.call(el, newValue);
    } else {
      el.value = newValue;
    }

    // Place cursor at end of expanded content
    const newCursorPos = wordInfo.start + content.length;
    el.setSelectionRange(newCursorPos, newCursorPos);

    // Dispatch input event so frameworks detect the change
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  /**
   * Replace the shortcut in a contenteditable with expanded content.
   * Adds a brief highlight that fades out.
   */
  function replaceInContentEditable(wordInfo, expandedContent) {
    const { range } = wordInfo;

    // Delete the shortcut text
    range.deleteContents();

    // Create a span with highlight for the expanded content
    const span = document.createElement('span');
    span.innerHTML = sanitizeHtmlForInjection(expandedContent);
    span.style.cssText = 'background-color: rgba(123, 58, 237, 0.25); border-radius: 2px; transition: background-color 0.8s ease;';
    range.insertNode(span);

    // Move cursor to after the inserted span
    const sel = window.getSelection();
    const newRange = document.createRange();
    newRange.setStartAfter(span);
    newRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(newRange);

    // Fade out the highlight
    requestAnimationFrame(() => {
      span.style.backgroundColor = 'transparent';
    });

    // After transition, unwrap the span (keep inner content in place)
    setTimeout(() => {
      try {
        if (span.parentNode) {
          const parent = span.parentNode;
          while (span.firstChild) {
            parent.insertBefore(span.firstChild, span);
          }
          parent.removeChild(span);
          // Merge adjacent text nodes to prevent fragmentation
          parent.normalize();
        }
      } catch {
        // Rich text editors (Slate, ProseMirror, Draft.js) may have
        // already removed or reparented the span — safe to ignore.
      }
    }, 900);
  }

  // --- Event Handling ---

  /**
   * Check if an element is an expandable text field.
   */
  /** Sensitive field names/autocomplete values where expansion should never occur. */
  const SENSITIVE_FIELDS = new Set([
    'password', 'new-password', 'current-password',
    'cc-number', 'cc-exp', 'cc-csc', 'cc-name', 'cc-type',
    'credit-card', 'card-number', 'cardnumber',
    'ssn', 'social-security', 'one-time-code',
  ]);

  function isSensitiveField(el) {
    const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (SENSITIVE_FIELDS.has(autocomplete)) return true;
    const name = (el.name || '').toLowerCase();
    const id = (el.id || '').toLowerCase();
    return SENSITIVE_FIELDS.has(name) || SENSITIVE_FIELDS.has(id);
  }

  function isTextField(el) {
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT') {
      const type = (el.type || 'text').toLowerCase();
      if (!['text', 'search', 'url', 'email'].includes(type)) return false;
      if (isSensitiveField(el)) return false;
      return true;
    }
    if (tag === 'TEXTAREA') return !isSensitiveField(el);
    if (el.isContentEditable) return !isSensitiveField(el);
    // Catch ARIA textbox roles used by custom editor components (e.g., Slack, Notion)
    if (el.getAttribute && el.getAttribute('role') === 'textbox') return !isSensitiveField(el);
    return false;
  }

  // Delegated input listener — fires after value is updated, so timing is reliable
  document.addEventListener('input', (event) => {
    if (!settings.enabled) return;
    if (isExpanding) return;

    const el = event.target;
    if (!isTextField(el)) return;

    // For contenteditable — use HTML content
    if (el.isContentEditable) {
      const wordInfo = getWordBeforeCursorContentEditable();
      if (!wordInfo) return;

      const entry = shortcutMap.get(wordInfo.word);
      if (!entry) return;

      isExpanding = true;
      try {
        replaceInContentEditable(wordInfo, entry.html);
      } finally {
        isExpanding = false;
      }
      return;
    }

    // For input/textarea — use plain text content
    const wordInfo = getWordBeforeCursor(el);
    if (!wordInfo) return;

    const entry = shortcutMap.get(wordInfo.word);
    if (!entry) return;

    isExpanding = true;
    try {
      replaceInInputField(el, wordInfo, entry.plain);
    } finally {
      isExpanding = false;
    }
  }, true);

  // --- Initialize ---
  loadFromStorage();
})();
