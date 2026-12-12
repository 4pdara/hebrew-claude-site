(function () {
'use strict';
var __defs = {
"runtime/base-css.js": function (module, exports, __dirname, __filename) {
'use strict';
// Static CSS shipped with the runtime. Injected through a constructable
// stylesheet (allowed by CSP and not stored anywhere).
//
// Specificity is kept at zero (:where) wherever possible, so the app's own
// rules and the user's custom.css always win.

const CODE_SELECTORS = [
  'pre',
  'code',
  'kbd',
  'samp',
  'tt',
  '.hljs',
  '.monaco-editor',
  '.cm-editor',
  '.cm-content',
  '.xterm',
  '.shiki',
  '[data-hc-ltr]',
  '[class*="font-mono"]',
  '[class*="font-code"]',
  '[class*="monospace"]',
  '[class*="language-"]',
  '[class*="terminal"]',
  '[class*="diff-"]',
  '[class*="code-block"]',
  '[class*="codeblock"]',
  '[data-language]',
];

const TEXT_BLOCKS = [
  'p',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'td',
  'th',
  'dt',
  'dd',
  'figcaption',
  'summary',
  'caption',
  '[data-hc-auto]',
  '[class*="whitespace-pre"]',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  'textarea',
  'input:not([type])',
  'input[type="text"]',
  'input[type="search"]',
  'input[type="email"]',
  'input[type="url"]',
];

const MIRROR_ICONS = [
  'chevron-left',
  'chevron-right',
  'chevrons-left',
  'chevrons-right',
  'arrow-left',
  'arrow-right',
  'caret-left',
  'caret-right',
  'panel-left',
  'panel-right',
  'sidebar',
  'corner-down-left',
  'corner-down-right',
  'undo',
  'redo',
  'reply',
  'forward',
  'log-in',
  'log-out',
  'send',
]
  .map((n) => `svg[class*="${n}"]`)
  .concat(['[data-hc-mirror]']);

function buildBaseCss() {
  return `
/* ---- Hebrew-Claude: base ---- */

/* 1. Every text block resolves its own direction from its first strong
      character: Hebrew -> RTL, English/code -> LTR. */
:where(:root[data-hc-layout]) :is(${TEXT_BLOCKS.join(', ')}) {
  unicode-bidi: plaintext;
}

/* 2. Code, logs, terminals and URLs are always LTR islands. */
:where(:root[data-hc-layout]) :is(${CODE_SELECTORS.join(', ')}) {
  direction: ltr;
  unicode-bidi: isolate;
}
:where(:root[data-hc-layout]) :is(pre, .monaco-editor, .cm-editor, .xterm, [data-hc-ltr-block]) {
  text-align: left;
}
/* spans inside highlighted code must not re-order the tokens */
:where(:root[data-hc-layout]) :is(pre, .monaco-editor, .cm-editor, .xterm) :is(code, span, div) {
  unicode-bidi: normal;
}

/* 3. Lists and quotes whose direction was resolved from their content
      (see content-fixups.js) use logical spacing so that bullets, numbers
      and quote bars sit on the side the text starts from. */
:root[data-hc-layout] :is(ul, ol)[data-hc-list] {
  padding-left: 0 !important;
  padding-right: 0 !important;
  padding-inline-start: 1.6em !important;
  padding-inline-end: 0 !important;
}

/* 4. Directional icons are mirrored together with the layout. */
:root[data-hc-layout="full"] :is(${MIRROR_ICONS.join(', ')}) {
  scale: -1 1;
}

/* 5. Never let the mirrored page grow a horizontal scrollbar. */
:root[data-hc-layout="full"] body {
  overflow-x: clip;
}
`;
}

module.exports = { buildBaseCss, CODE_SELECTORS, TEXT_BLOCKS };

},
"runtime/flip-css.js": function (module, exports, __dirname, __filename) {
'use strict';
// Runtime "RTLCSS": mirrors the physical CSS of the live page so that, with
// <html dir="rtl">, the layout is the horizontal mirror image of the original.
//
// Rules are modified IN PLACE through the CSSOM (not duplicated), which keeps
// the cascade order and specificity exactly as the app authored them. Every
// changed rule remembers its original cssText, so the change is fully
// reversible. Nothing here touches storage or the network.

// ---------- pure helpers (no DOM; unit-tested in Node) ----------

const PAIRS = [
  ['margin-left', 'margin-right'],
  ['padding-left', 'padding-right'],
  ['left', 'right'],
  ['border-left-width', 'border-right-width'],
  ['border-left-style', 'border-right-style'],
  ['border-left-color', 'border-right-color'],
  ['border-top-left-radius', 'border-top-right-radius'],
  ['border-bottom-left-radius', 'border-bottom-right-radius'],
  ['scroll-margin-left', 'scroll-margin-right'],
  ['scroll-padding-left', 'scroll-padding-right'],
];
const SWAP = {};
for (const [a, b] of PAIRS) {
  SWAP[a] = b;
  SWAP[b] = a;
}

// Shorthands whose value can hide var() (then longhands are not available).
// Order of the four values: top right bottom left.
const TRBL_SHORTHANDS = {
  margin: 'margin-top',
  padding: 'padding-top',
  inset: 'top',
  'scroll-margin': 'scroll-margin-top',
  'scroll-padding': 'scroll-padding-top',
  'border-width': 'border-top-width',
  'border-style': 'border-top-style',
  'border-color': 'border-top-color',
};

const LR = { left: 'right', right: 'left' };
const CURSOR = {
  'e-resize': 'w-resize',
  'w-resize': 'e-resize',
  'ne-resize': 'nw-resize',
  'nw-resize': 'ne-resize',
  'se-resize': 'sw-resize',
  'sw-resize': 'se-resize',
};

// The custom properties used by Tailwind (v3 and v4) for horizontal translation.
const NEGATE_VARS = ['--tw-translate-x'];

function splitTop(str, sep) {
  const out = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (quote) {
      cur += ch;
      if (ch === quote && str[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      cur += ch;
    } else if (ch === '(') {
      depth++;
      cur += ch;
    } else if (ch === ')') {
      depth--;
      cur += ch;
    } else if (depth === 0 && (sep === ' ' ? /\s/.test(ch) : ch === sep)) {
      if (sep !== ' ' || cur !== '') out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur !== '' || sep !== ' ') out.push(cur);
  return out.map((s) => s.trim()).filter((s, i, a) => s !== '' || (sep !== ' ' && i < a.length));
}

function isZero(tok) {
  return /^[-+]?0*\.?0+([a-z%]*)$/i.test(tok) && !/[1-9]/.test(tok);
}

function negateLen(tok) {
  tok = String(tok).trim();
  if (tok === '' || isZero(tok)) return tok;
  if (tok[0] === '-' && /^-[\d.]/.test(tok)) return tok.slice(1);
  if (tok[0] === '+') return '-' + tok.slice(1);
  if (/^[\d.]/.test(tok)) return '-' + tok;
  return `calc(-1 * ${tok})`;
}

function isNegatedVarRef(tok) {
  return NEGATE_VARS.some((v) => new RegExp('^var\\(\\s*' + v + '\\s*[,)]').test(tok));
}

function expand4(tokens) {
  const [a, b, c, d] = tokens;
  if (tokens.length === 1) return [a, a, a, a];
  if (tokens.length === 2) return [a, b, a, b];
  if (tokens.length === 3) return [a, b, c, b];
  return [a, b, c, d];
}

function flipTrbl(value) {
  const t = splitTop(value, ' ');
  if (t.length < 1 || t.length > 4) return value;
  const [top, right, bottom, left] = expand4(t);
  if (right === left) return value;
  return [top, left, bottom, right].join(' ');
}

function flipRadiusShorthand(value) {
  const halves = value.split('/').map((h) => h.trim());
  const flipped = halves.map((h) => {
    const t = splitTop(h, ' ');
    if (t.length < 1 || t.length > 4) return h;
    const [tl, tr, br, bl] = expand4(t);
    if (tl === tr && bl === br) return h;
    return [tr, tl, bl, br].join(' ');
  });
  return flipped.join(' / ');
}

function mapKeyword(map) {
  return (v) => {
    const t = v.trim();
    return map[t] !== undefined ? map[t] : v;
  };
}

function invertPercent(tok) {
  const m = /^([-+]?[\d.]+)%$/.exec(tok);
  if (!m) return null;
  const n = 100 - parseFloat(m[1]);
  return `${Math.round(n * 1000) / 1000}%`;
}

function flipBackgroundPositionX(value) {
  return splitTop(value, ',')
    .map((layer) => {
      const t = splitTop(layer, ' ');
      if (t.length === 1) {
        const x = t[0];
        if (LR[x]) return LR[x];
        if (x === 'center') return x;
        const p = invertPercent(x);
        if (p) return p;
        if (isZero(x)) return 'right 0px';
        return `right ${x}`;
      }
      return t.map((x) => LR[x] || x).join(' ');
    })
    .join(', ');
}

function flipTransformOrigin(value) {
  const t = splitTop(value, ' ');
  const out = t.map((x) => LR[x] || x);
  if (t.length >= 2 && !LR[t[0]] && !LR[t[1]] && t[0] !== 'top' && t[0] !== 'bottom') {
    const p = invertPercent(t[0]);
    if (p) out[0] = p;
  }
  return out.join(' ');
}

function flipTranslateProp(value) {
  const t = splitTop(value, ' ');
  if (!t.length || isNegatedVarRef(t[0])) return value;
  t[0] = negateLen(t[0]);
  return t.join(' ');
}

function flipTransform(value) {
  let out = '';
  let i = 0;
  const re = /([a-zA-Z0-9]+)\(/y;
  while (i < value.length) {
    re.lastIndex = i;
    const m = re.exec(value);
    if (!m) {
      out += value[i++];
      continue;
    }
    const name = m[1];
    let depth = 1;
    let j = re.lastIndex;
    while (j < value.length && depth > 0) {
      if (value[j] === '(') depth++;
      else if (value[j] === ')') depth--;
      j++;
    }
    const inner = value.slice(re.lastIndex, j - 1);
    let args = null;
    const lname = name.toLowerCase();
    if (lname === 'translatex') {
      const a = inner.trim();
      args = isNegatedVarRef(a) ? inner : negateLen(a);
    } else if (lname === 'translate' || lname === 'translate3d') {
      const parts = splitTop(inner, ',');
      if (parts.length && !isNegatedVarRef(parts[0])) parts[0] = negateLen(parts[0]);
      args = parts.join(', ');
    } else if (lname === 'matrix' || lname === 'matrix3d') {
      const parts = splitTop(inner, ',');
      const idx = lname === 'matrix' ? 4 : 12;
      if (parts.length > idx) parts[idx] = negateLen(parts[idx]);
      args = parts.join(', ');
    }
    out += args === null ? value.slice(i, j) : `${name}(${args})`;
    i = j;
  }
  return out;
}

const VALUE_FLIPPERS = {
  'text-align': mapKeyword(LR),
  'text-align-last': mapKeyword(LR),
  float: mapKeyword(LR),
  clear: mapKeyword(LR),
  cursor: mapKeyword(CURSOR),
  'background-position-x': flipBackgroundPositionX,
  'transform-origin': flipTransformOrigin,
  translate: flipTranslateProp,
  transform: flipTransform,
};
for (const v of NEGATE_VARS) VALUE_FLIPPERS[v] = (x) => negateLen(x);

const FAMILY_PROBE = Object.keys(TRBL_SHORTHANDS).map((s) => [s, TRBL_SHORTHANDS[s]]);

// Flip one CSSStyleDeclaration in place. Returns the original cssText when
// something changed, otherwise null.
function flipStyle(style) {
  const n = style.length;
  if (!n) return null;
  const props = new Array(n);
  let relevant = false;
  for (let i = 0; i < n; i++) {
    const p = (props[i] = style[i]);
    if (SWAP[p] || VALUE_FLIPPERS[p] || p === 'border-top-left-radius') relevant = true;
  }
  const set = relevant ? null : new Set(props);
  if (!relevant) {
    // a var()-only shorthand may still need work
    for (const [, probe] of FAMILY_PROBE) if (set.has(probe)) relevant = true;
    if (set.has('border-top-left-radius')) relevant = true;
    if (!relevant) return null;
  }
  const orig = style.cssText;
  let changed = false;
  const put = (p, v, pr) => {
    if (v === '') style.removeProperty(p);
    else style.setProperty(p, v, pr || '');
    changed = true;
  };

  const done = new Set();
  for (const p of props) {
    const q = SWAP[p];
    if (!q || done.has(p)) continue;
    done.add(p);
    done.add(q);
    const vp = style.getPropertyValue(p);
    const pp = style.getPropertyPriority(p);
    const vq = style.getPropertyValue(q);
    const pq = style.getPropertyPriority(q);
    if (vp === '' && vq === '') continue;
    if (vp === vq && pp === pq) continue;
    put(q, vp, pp);
    put(p, vq, pq);
  }

  // shorthands that kept var() (their longhands are not readable)
  for (const [short, probe] of FAMILY_PROBE) {
    const v = style.getPropertyValue(short);
    if (!v || v.indexOf('var(') === -1) continue;
    if (style.getPropertyValue(probe) !== '') continue;
    const nv = flipTrbl(v);
    if (nv !== v) put(short, nv, style.getPropertyPriority(short));
  }
  const br = style.getPropertyValue('border-radius');
  if (br && br.indexOf('var(') !== -1 && style.getPropertyValue('border-top-left-radius') === '') {
    const nv = flipRadiusShorthand(br);
    if (nv !== br) put('border-radius', nv, style.getPropertyPriority('border-radius'));
  }

  for (const p of props) {
    const f = VALUE_FLIPPERS[p];
    if (!f) continue;
    const v = style.getPropertyValue(p);
    if (!v) continue;
    const nv = f(v);
    if (nv !== v) put(p, nv, style.getPropertyPriority(p));
  }

  if (!changed) return null;
  style.setProperty('--hc-f', '1');
  return orig;
}

const RTL_AUTHORED = /\[dir\s*[~|^$*]?=\s*["']?(rtl|ltr)|:dir\(\s*(rtl|ltr)\s*\)/i;

// ---------- CSSOM engine ----------

function createFlipper(win, opts) {
  const doc = win.document;
  const ignore = (opts && opts.ignore) || new WeakSet();
  const records = [];
  const blocked = new Set();
  const lengths = new WeakMap();
  const stats = { sheets: 0, rules: 0, flipped: 0, blocked: 0, ms: 0 };

  function onStyle(style) {
    if (style.getPropertyValue('--hc-f') === '1') return;
    stats.rules++;
    const orig = flipStyle(style);
    if (orig !== null) {
      records.push({ style, cssText: orig });
      stats.flipped++;
    }
  }

  function walk(rules) {
    for (let i = 0; i < rules.length; i++) {
      const r = rules[i];
      switch (r.constructor && r.constructor.name) {
        case 'CSSStyleRule':
          if (!RTL_AUTHORED.test(r.selectorText)) onStyle(r.style);
          if (r.cssRules && r.cssRules.length) walk(r.cssRules);
          break;
        case 'CSSKeyframeRule':
          onStyle(r.style);
          break;
        case 'CSSImportRule':
          if (r.styleSheet) processSheet(r.styleSheet);
          break;
        case 'CSSFontFaceRule':
        case 'CSSPageRule':
        case 'CSSPropertyRule':
        case 'CSSCounterStyleRule':
          break;
        default:
          if (r.cssRules && r.cssRules.length) walk(r.cssRules);
      }
    }
  }

  function processSheet(sheet) {
    if (ignore.has(sheet) || blocked.has(sheet)) return;
    let rules;
    try {
      rules = sheet.cssRules;
    } catch (_) {
      blocked.add(sheet);
      stats.blocked = blocked.size;
      return;
    }
    if (lengths.get(sheet) === rules.length) return;
    lengths.set(sheet, rules.length);
    stats.sheets++;
    walk(rules);
  }

  function scan() {
    const t0 = win.performance ? win.performance.now() : 0;
    for (const s of Array.from(doc.styleSheets)) processSheet(s);
    for (const s of Array.from(doc.adoptedStyleSheets || [])) processSheet(s);
    if (win.performance) stats.ms += win.performance.now() - t0;
  }

  function undo() {
    for (let i = records.length - 1; i >= 0; i--) {
      try {
        records[i].style.cssText = records[i].cssText;
      } catch (_) {
        /* rule was removed */
      }
    }
    records.length = 0;
    // forget which sheets were processed so a later scan() flips them again
    for (const s of Array.from(doc.styleSheets)) lengths.delete(s);
    for (const s of Array.from(doc.adoptedStyleSheets || [])) lengths.delete(s);
    stats.flipped = 0;
    stats.rules = 0;
    stats.sheets = 0;
  }

  // What the app's own stylesheets said about left/right for this element BEFORE they were mirrored (the last matching
  // rule wins; rules inside a media query that does not apply are skipped). Used by pin.js.
  function originalOffsets(el) {
    let left;
    let right;
    const probe = doc.createElement('div').style;
    for (const rec of records) {
      const rule = rec.style.parentRule;
      if (!rule || !rule.selectorText) continue;
      let applies = true;
      for (let p = rule.parentRule; p && applies; p = p.parentRule) {
        if (p.constructor && p.constructor.name === 'CSSMediaRule') {
          try {
            applies = win.matchMedia(p.conditionText || p.media.mediaText).matches;
          } catch (_) {
            applies = false;
          }
        }
      }
      if (!applies) continue;
      let hit = false;
      try {
        hit = el.matches(rule.selectorText);
      } catch (_) {
        /* a selector the engine cannot evaluate */
      }
      if (!hit) continue;
      probe.cssText = rec.cssText;
      if (probe.left) left = probe.left;
      if (probe.right) right = probe.right;
    }
    return { left, right };
  }

  return { scan, undo, stats, blocked, originalOffsets };
}

module.exports = {
  PAIRS,
  splitTop,
  negateLen,
  flipTrbl,
  flipRadiusShorthand,
  flipBackgroundPositionX,
  flipTransformOrigin,
  flipTransform,
  flipTranslateProp,
  flipStyle,
  createFlipper,
  RTL_AUTHORED,
};

},
"runtime/content-fixups.js": function (module, exports, __dirname, __filename) {
'use strict';
// Content fix-ups for a mirrored page.
//
// Mirroring flips physical CSS everywhere, which is right for the app chrome but
// wrong for text whose own direction is LTR (an English list inside the Hebrew
// UI). Per block we:
//   - set dir="auto" on lists, quotes and tables so their direction follows
//     their first strong character
//   - mark visible lists (data-hc-list) so base CSS gives them logical padding
//   - for quotes, move a flipped border bar back to the side the text starts on
//
// Everything is recorded and fully reversible.

const STRONG_RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const STRONG_LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

function firstStrong(text) {
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (STRONG_RTL.test(ch)) return 'rtl';
    if (STRONG_LTR.test(ch)) return 'ltr';
  }
  return null;
}

function createFixups(win) {
  const doc = win.document;
  const touched = []; // { el, attrs: {name: oldValue|null}, style: oldCssText|null }
  const seen = new WeakSet();
  let observer = null;
  let enabled = false;

  function remember(el) {
    const rec = { el, attrs: {}, styleTouched: false, style: null };
    touched.push(rec);
    return rec;
  }

  function setAttr(rec, name, value) {
    if (!(name in rec.attrs)) rec.attrs[name] = rec.el.hasAttribute(name) ? rec.el.getAttribute(name) : null;
    rec.el.setAttribute(name, value);
  }

  function fixList(el) {
    const cs = win.getComputedStyle(el);
    if (cs.listStyleType === 'none') return;
    const rec = remember(el);
    if (!el.hasAttribute('dir')) setAttr(rec, 'dir', 'auto');
    setAttr(rec, 'data-hc-list', '');
  }

  function fixQuote(el) {
    const text = el.textContent || '';
    const dir = firstStrong(text);
    if (!dir) return;
    const rec = remember(el);
    if (!el.hasAttribute('dir')) setAttr(rec, 'dir', 'auto');
    if (dir !== 'ltr') return;
    const cs = win.getComputedStyle(el);
    const bl = parseFloat(cs.borderLeftWidth) || 0;
    const br = parseFloat(cs.borderRightWidth) || 0;
    if (br > 0 && bl === 0) {
      // the mirror put the bar on the right of an LTR quote: bring it back
      rec.styleTouched = true;
      rec.style = el.getAttribute('style');
      const s = el.style;
      s.setProperty('border-left-width', cs.borderRightWidth);
      s.setProperty('border-left-style', cs.borderRightStyle);
      s.setProperty('border-left-color', cs.borderRightColor);
      s.setProperty('border-right-width', '0');
      s.setProperty('padding-left', cs.paddingRight);
      s.setProperty('padding-right', cs.paddingLeft);
    }
  }

  function fixTable(el) {
    const rec = remember(el);
    if (!el.hasAttribute('dir')) setAttr(rec, 'dir', 'auto');
  }

  function visit(el) {
    if (seen.has(el)) return;
    seen.add(el);
    switch (el.tagName) {
      case 'UL':
      case 'OL':
        fixList(el);
        break;
      case 'BLOCKQUOTE':
        fixQuote(el);
        break;
      case 'TABLE':
        fixTable(el);
        break;
      default:
    }
  }

  function scan(root) {
    if (!enabled || !root || root.nodeType !== 1) return;
    if (root.matches && root.matches('ul, ol, blockquote, table')) visit(root);
    const list = root.querySelectorAll ? root.querySelectorAll('ul, ol, blockquote, table') : [];
    for (let i = 0; i < list.length; i++) visit(list[i]);
  }

  function start() {
    if (enabled) return;
    enabled = true;
    scan(doc.documentElement);
    observer = new win.MutationObserver((muts) => {
      for (const m of muts) {
        for (let i = 0; i < m.addedNodes.length; i++) {
          const n = m.addedNodes[i];
          if (n.nodeType === 1) scan(n);
        }
      }
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
  }

  function stop() {
    enabled = false;
    if (observer) observer.disconnect();
    observer = null;
    for (let i = touched.length - 1; i >= 0; i--) {
      const rec = touched[i];
      for (const name of Object.keys(rec.attrs)) {
        if (rec.attrs[name] === null) rec.el.removeAttribute(name);
        else rec.el.setAttribute(name, rec.attrs[name]);
      }
      if (rec.styleTouched) {
        if (rec.style === null) rec.el.removeAttribute('style');
        else rec.el.setAttribute('style', rec.style);
      }
    }
    touched.length = 0;
  }

  return { start, stop, scan, firstStrong };
}

module.exports = { createFixups, firstStrong };

},
"runtime/pin.js": function (module, exports, __dirname, __filename) {
'use strict';
// Elements that the app positions with its own script: the highlighted "pill" of a segmented control, the underline
// of the active tab. The script measures the active item (offsetLeft, always from the LEFT edge) and moves an
// absolutely positioned element there with an inline transform, which is right only while the element stays
// anchored to the left edge, as authored. Mirroring the stylesheet anchors it to the right edge instead, and the pill
// ends up on the mirrored - the other - segment. Such an element gets the left/right its stylesheets gave it back.
// Everything added is removed again by stop().

const TRANSLATE_PX = /translate(?:3d|x)?\(\s*[-+]?[\d.]+px/i;
const OWN_OFFSET = /(?:^|;)\s*(?:left|right|inset)\s*:/i;

function createPinner(win, flipper) {
  const doc = win.document;
  const refs = new Set(); // WeakRef<Element>
  const was = new WeakMap(); // Element -> inline left/right before we touched them
  let observer = null;
  let queued = new Set();
  let scheduled = false;

  function consider(el) {
    if (!el || el.nodeType !== 1 || was.has(el)) return;
    const style = el.getAttribute('style');
    if (!style || !TRANSLATE_PX.test(style) || OWN_OFFSET.test(style)) return;
    const pos = win.getComputedStyle(el).position;
    if (pos !== 'absolute' && pos !== 'fixed') return;
    const o = flipper.originalOffsets(el);
    if (o.left === undefined && o.right === undefined) return; // the stylesheets never mirrored anything for it
    was.set(el, { left: el.style.getPropertyValue('left'), right: el.style.getPropertyValue('right') });
    refs.add(new win.WeakRef(el));
    el.style.setProperty('left', o.left || 'auto', 'important');
    el.style.setProperty('right', o.right || 'auto', 'important');
  }

  function within(root) {
    if (!root || root.nodeType !== 1) return;
    consider(root);
    if (root.querySelectorAll) for (const el of root.querySelectorAll('[style*="ranslate"]')) consider(el);
  }

  function flush() {
    scheduled = false;
    const q = queued;
    queued = new Set();
    for (const el of q) if (el.isConnected) within(el);
  }

  function start() {
    within(doc.documentElement);
    observer = new win.MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) queued.add(n);
      if (queued.size && !scheduled) {
        scheduled = true;
        win.requestAnimationFrame(flush);
      }
    });
    observer.observe(doc.documentElement, { childList: true, subtree: true });
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    queued.clear();
    for (const ref of refs) {
      const el = ref.deref();
      const prev = el && was.get(el);
      if (!prev) continue;
      for (const p of ['left', 'right']) {
        if (prev[p]) el.style.setProperty(p, prev[p]);
        else el.style.removeProperty(p);
      }
      was.delete(el);
    }
    refs.clear();
  }

  return { start, stop, scan: () => within(doc.documentElement) };
}

module.exports = { createPinner };

},
"runtime/rtl.js": function (module, exports, __dirname, __filename) {
'use strict';
// RTL orchestrator: layout modes, stylesheet mirroring, base CSS, content
// fix-ups and the "don't break the page" guard.
//
//   mode "full"  mirrored layout (dir=rtl on <html>) + per-block bidi
//   mode "text"  original layout, but every text block gets its own direction
//   mode "off"   nothing (original page)
//
// Nothing is persisted by this module: no storage, no cookies, no network.
const { buildBaseCss } = __r("runtime/base-css.js");
const { createFlipper } = __r("runtime/flip-css.js");
const { createFixups } = __r("runtime/content-fixups.js");
const { createPinner } = __r("runtime/pin.js");

function createRtl(win, options) {
  const opts = options || {};
  const doc = win.document;
  const html = doc.documentElement;
  const log = opts.log || function () {};
  const ignoreSheets = new WeakSet();

  let mode = 'off';
  let baseSheet = null;
  let userSheet = null;
  let userCss = opts.customCss || '';
  let flipper = null;
  let fixups = null;
  let pinner = null;
  let dirObserver = null;
  let headObserver = null;
  let rescanTimer = null;
  let guardTimer = null;
  let origDir = null;
  let dirSaved = false;
  let snapshot = null;

  function makeSheet(css) {
    if (typeof win.CSSStyleSheet === 'function' && 'adoptedStyleSheets' in doc) {
      try {
        const s = new win.CSSStyleSheet();
        s.replaceSync(css);
        ignoreSheets.add(s);
        return { sheet: s, el: null };
      } catch (_) {
        /* fall through */
      }
    }
    const el = doc.createElement('style');
    el.setAttribute('data-hc', '');
    el.textContent = css;
    (doc.head || html).appendChild(el);
    return { sheet: el.sheet, el };
  }

  function adopt(rec) {
    if (rec.el) return;
    doc.adoptedStyleSheets = Array.from(doc.adoptedStyleSheets).concat([rec.sheet]);
  }

  function release(rec) {
    if (!rec) return;
    if (rec.el) rec.el.remove();
    else doc.adoptedStyleSheets = Array.from(doc.adoptedStyleSheets).filter((s) => s !== rec.sheet);
  }

  function addBase() {
    if (baseSheet) return;
    baseSheet = makeSheet(buildBaseCss());
    adopt(baseSheet);
    if (userCss) {
      userSheet = makeSheet(userCss);
      adopt(userSheet);
    }
  }

  function removeBase() {
    release(userSheet);
    release(baseSheet);
    userSheet = baseSheet = null;
  }

  // Sample up to 250 visible boxes (breadth-first, depth <= 6) so that, after
  // mirroring, we can verify that they really moved to the mirrored position.
  function sampleLayout() {
    const W = doc.documentElement.clientWidth;
    const items = [];
    const queue = [doc.body];
    const depth = [0];
    for (let i = 0; i < queue.length && items.length < 250; i++) {
      const el = queue[i];
      if (!el) continue;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'svg') continue;
      const r = el.getBoundingClientRect();
      if (el !== doc.body && r.width >= 12 && r.height >= 4 && r.right > 0 && r.left < W) {
        items.push({ el, r: r.right, w: r.width });
      }
      if (depth[i] < 6) {
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          queue.push(c);
          depth.push(depth[i] + 1);
        }
      }
    }
    return { W, items };
  }

  function enableFull() {
    snapshot = sampleLayout();
    if (!dirSaved) {
      origDir = html.hasAttribute('dir') ? html.getAttribute('dir') : null;
      dirSaved = true;
    }
    html.setAttribute('dir', 'rtl');
    flipper = createFlipper(win, { ignore: ignoreSheets });
    flipper.scan();
    log('flip', JSON.stringify(flipper.stats));

    // the app may set dir itself; keep ours
    dirObserver = new win.MutationObserver(() => {
      if (mode === 'full' && html.getAttribute('dir') !== 'rtl') html.setAttribute('dir', 'rtl');
    });
    dirObserver.observe(html, { attributes: true, attributeFilter: ['dir'] });

    // stylesheets that arrive later
    const kick = () => {
      if (flipper) flipper.scan();
      if (pinner) pinner.scan();
    };
    headObserver = new win.MutationObserver((muts) => {
      for (const m of muts) {
        for (const n of m.addedNodes) {
          if (n.nodeName === 'LINK') n.addEventListener('load', kick, { once: true });
          else if (n.nodeName === 'STYLE') win.queueMicrotask(kick);
        }
      }
    });
    headObserver.observe(doc.head || html, { childList: true, subtree: true });
    // CSS-in-JS inserts rules without any DOM mutation
    rescanTimer = win.setInterval(kick, opts.rescanMs || 2500);

    fixups = createFixups(win);
    fixups.start();
    pinner = createPinner(win, flipper);
    pinner.start();

    guardTimer = win.setTimeout(guard, opts.guardMs === undefined ? 1200 : opts.guardMs);
  }

  function disableFull() {
    if (guardTimer) win.clearTimeout(guardTimer);
    if (rescanTimer) win.clearInterval(rescanTimer);
    guardTimer = rescanTimer = null;
    if (dirObserver) dirObserver.disconnect();
    if (headObserver) headObserver.disconnect();
    dirObserver = headObserver = null;
    if (fixups) fixups.stop();
    fixups = null;
    if (pinner) pinner.stop();
    pinner = null;
    if (flipper) flipper.undo();
    flipper = null;
    if (dirSaved) {
      if (origDir === null) html.removeAttribute('dir');
      else html.setAttribute('dir', origDir);
      dirSaved = false;
    }
  }

  // Mirroring is a pure CSS transformation, so a healthy page ends up as the
  // exact mirror image of what it was. If most sampled boxes did not move to
  // the mirrored position (layout driven by inline styles / JS), the result
  // would look broken: fall back to text-only mode.
  function guard() {
    if (mode !== 'full' || !snapshot) return;
    const W = doc.documentElement.clientWidth;
    if (Math.abs(W - snapshot.W) > 1) return; // window was resized: inconclusive
    let n = 0;
    let ok = 0;
    for (const s of snapshot.items) {
      if (!s.el.isConnected) continue;
      const r = s.el.getBoundingClientRect();
      if (r.width < 1) continue;
      n++;
      if (Math.abs(r.left - (W - s.r)) <= 3 && Math.abs(r.width - s.w) <= Math.max(3, s.w * 0.05)) ok++;
    }
    snapshot = null;
    if (n >= 12 && ok / n < 0.6) {
      log('guard', `only ${ok}/${n} sampled boxes mirrored -> text mode`);
      setMode('text');
      if (opts.onGuardTrip) opts.onGuardTrip('layout-not-mirrored');
    }
  }

  function setMode(next) {
    if (next !== 'full' && next !== 'text' && next !== 'off') next = 'off';
    if (next === mode) return mode;
    const prev = mode;
    if (prev === 'full') disableFull();
    if (next === 'off') {
      removeBase();
      html.removeAttribute('data-hc-layout');
    } else {
      addBase();
      html.setAttribute('data-hc-layout', next);
      if (next === 'full' && win.getComputedStyle(html).direction === 'rtl') {
        log('skip', 'page is already RTL: using text mode');
        next = 'text';
        html.setAttribute('data-hc-layout', 'text');
      }
      if (next === 'full') {
        try {
          enableFull();
        } catch (e) {
          log('error', 'enableFull failed: ' + (e && e.stack));
          disableFull();
          next = 'text';
          html.setAttribute('data-hc-layout', 'text');
        }
      }
    }
    mode = next;
    return mode;
  }

  function setCustomCss(css) {
    userCss = css || '';
    if (mode === 'off') return;
    release(userSheet);
    userSheet = null;
    if (userCss) {
      userSheet = makeSheet(userCss);
      adopt(userSheet);
    }
  }

  return {
    setMode,
    getMode: () => mode,
    setCustomCss,
    rescan: () => flipper && flipper.scan(),
    stats: () => (flipper ? flipper.stats : null),
    destroy: () => setMode('off'),
  };
}

module.exports = { createRtl };

},
"runtime/lookup.js": function (module, exports, __dirname, __filename) {
'use strict';
// Dictionary lookup shared by the page runtime and the Electron main process.
//
//   createLookup([userDict, builtinDict, ...])  earlier sources win
//   source = { exact: { "English": "עברית" }, patterns: [ { re, to | fn } ] }
//
// All lookups are done on a normalised key (see normalize()).

function normalize(s) {
  return String(s)
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/[    ]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\.\.\./g, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

function compilePattern(p) {
  const re = p.re instanceof RegExp ? p.re : new RegExp(p.re, p.flags || '');
  if (typeof p.fn === 'function') return { re, fn: p.fn };
  const to = String(p.to);
  return {
    re,
    fn: (m) => to.replace(/\$(\d)/g, (_, d) => (m[Number(d)] !== undefined ? m[Number(d)] : '')),
  };
}

// A paragraph made of sentences that are each known ("Sentence one. Sentence two.") is translated
// sentence by sentence - but only when EVERY sentence is known and each has at least three words,
// so a mixed Hebrew/English text and short user titles are never produced or changed this way.
const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z"'(])/;

function createLookup(sources) {
  const exact = new Map();
  const lower = new Map();
  const patterns = [];
  for (const src of sources) {
    if (!src) continue;
    const ex = src.exact || {};
    for (const key of Object.keys(ex)) {
      const k = normalize(key);
      if (!exact.has(k)) exact.set(k, ex[key]);
      const lk = k.toLowerCase();
      if (!lower.has(lk)) lower.set(lk, ex[key]);
    }
    for (const p of src.patterns || []) {
      try {
        patterns.push(compilePattern(p));
      } catch (_) {
        /* ignore a broken user pattern */
      }
    }
  }

  function translate(str) {
    const norm = normalize(str);
    if (!norm) return null;
    let hit = exact.get(norm);
    if (hit !== undefined) return hit;
    hit = lower.get(norm.toLowerCase());
    if (hit !== undefined) return hit;
    // the same sentence with or without its final period
    if (norm.length > 12) {
      if (norm.endsWith('.')) {
        const bare = lower.get(norm.slice(0, -1).toLowerCase());
        if (bare !== undefined) return /[.!?]$/.test(bare) ? bare : bare + '.';
      } else {
        const dotted = lower.get(norm.toLowerCase() + '.');
        if (dotted !== undefined) return dotted.replace(/\.$/, '');
      }
    }
    if (norm.length <= 140) {
      for (let i = 0; i < patterns.length; i++) {
        const p = patterns[i];
        const m = p.re.exec(norm);
        if (m) {
          const out = p.fn(m, translate);
          if (out !== null && out !== undefined) return out;
        }
      }
    }
    return sentences(norm);
  }

  function sentences(norm) {
    if (norm.length < 40) return null;
    const parts = norm.split(SENTENCE_BREAK);
    if (parts.length < 2 || parts.length > 8) return null;
    const out = [];
    for (const part of parts) {
      if (part.split(' ').length < 3) return null;
      const tr = translate(part);
      if (tr === null) return null;
      out.push(tr);
    }
    return out.join(' ');
  }

  return { translate, normalize, size: exact.size, patternCount: patterns.length };
}

module.exports = { createLookup, normalize };

},
"runtime/translate.js": function (module, exports, __dirname, __filename) {
'use strict';
// DOM translator.
//
// Every translation is a pure function of the ORIGINAL text, which is kept in a
// WeakMap, so:
//   - a React update that rewrites a node is simply a new original,
//   - text split into several adjacent nodes ("Edited ", "3", " files") is
//     joined before matching,
//   - stop() puts every original back.
// Message content, code, editors and terminals are never touched.
const { normalize } = __r("runtime/lookup.js");

const SKIP_TEXT = [
  'script',
  'style',
  'noscript',
  'textarea',
  'input',
  'pre',
  'code',
  'kbd',
  'samp',
  'svg',
  'math',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  '.ProseMirror',
  '.monaco-editor',
  '.cm-editor',
  '.xterm',
  '[data-hc-skip]',
  '[data-testid="user-message"]',
  '[class*="font-claude-message"]',
  '[class*="font-claude-response"]',
  '[class*="font-user-message"]',
  '[class*="standard-markdown"]',
  '[class*="progressive-markdown"]',
].join(',');

const SKIP_ATTRS = [
  '[data-hc-skip]',
  '[data-testid="user-message"]',
  '[class*="font-claude-message"]',
  '[class*="font-claude-response"]',
  '[class*="font-user-message"]',
].join(',');

const ATTRS = [
  'placeholder',
  'title',
  'aria-label',
  'alt',
  'data-placeholder',
  'aria-placeholder',
  'aria-description',
  'data-tooltip',
];

const HEBREW = /[֐-׿]/;

// Titles of the user's own chats and projects are content, not interface: never collected as "missing".
const OWN_CONTENT_LINKS = 'a[href^="/chat/"],a[href^="/project/"],a[href^="/artifacts/"],a[href*="claude.ai/chat/"],a[href*="claude.ai/project/"]';

function createTranslator(win, options) {
  const opts = options || {};
  const doc = win.document;
  const NF = win.NodeFilter;
  const log = opts.log || function () {};
  let lookup = opts.lookup;
  let learn = !!opts.learn;

  const texts = new WeakMap(); // Text -> { orig, written }
  const attrs = new WeakMap(); // Element -> { name: { orig, written } }
  const alive = new Set(); // WeakRef<Text|Element>
  const missing = new Set();
  const stats = { translated: 0, passes: 0 };
  let missingDirty = false;
  let enabled = false;
  let observer = null;
  let scheduled = false;
  let treeQ = new Set();
  let ownQ = new Set();
  let attrQ = new Set();

  function track(node) {
    alive.add(new win.WeakRef(node));
  }

  function noteMissing(norm, el) {
    if (!learn || missing.size >= 5000) return;
    if (norm.length < 2 || norm.length > 300) return;
    if (HEBREW.test(norm)) return;
    if (!/[A-Za-z]{2}/.test(norm)) return;
    if (/[{}<>\\|]/.test(norm)) return;
    if (el && el.closest && el.closest(OWN_CONTENT_LINKS)) return;
    if (/^[\d\W_]+$/.test(norm)) return;
    if (!missing.has(norm)) {
      missing.add(norm);
      missingDirty = true;
    }
  }

  function translateRun(run) {
    const origs = new Array(run.length);
    for (let i = 0; i < run.length; i++) {
      const n = run[i];
      const rec = texts.get(n);
      if (rec && n.nodeValue === rec.written) origs[i] = rec.orig;
      else {
        if (rec) rec.orig = n.nodeValue;
        origs[i] = n.nodeValue;
      }
    }
    const joined = origs.join('');
    const norm = normalize(joined);
    let out = null;
    if (norm && norm.length <= 400 && enabled) {
      const tr = lookup.translate(norm);
      if (tr !== null) {
        const lead = /^\s*/.exec(joined)[0];
        const trail = /\s*$/.exec(joined)[0];
        out = lead + tr + trail;
      } else noteMissing(norm, run[0] && run[0].parentElement);
    }
    for (let i = 0; i < run.length; i++) {
      const n = run[i];
      const want = out === null ? origs[i] : i === 0 ? out : '';
      let rec = texts.get(n);
      if (!rec) {
        if (out === null) continue; // untouched node: nothing to remember
        rec = { orig: origs[i], written: null };
        texts.set(n, rec);
        track(n);
      }
      rec.orig = origs[i];
      if (n.nodeValue !== want) {
        n.nodeValue = want;
        if (out !== null && i === 0) stats.translated++;
      }
      rec.written = want;
    }
  }

  function processTexts(el) {
    if (!el.firstChild) return;
    let run = null;
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3) {
        if (!run) run = [];
        run.push(n);
      } else if (n.nodeType === 8) {
        continue;
      } else if (run) {
        translateRun(run);
        run = null;
      }
    }
    if (run) translateRun(run);
  }

  function processAttrs(el) {
    for (let i = 0; i < ATTRS.length; i++) {
      const name = ATTRS[i];
      if (!el.hasAttribute(name)) continue;
      const value = el.getAttribute(name);
      let map = attrs.get(el);
      const rec = map && map[name];
      const orig = rec && value === rec.written ? rec.orig : value;
      const norm = normalize(orig);
      let out = null;
      if (norm && enabled) {
        const tr = lookup.translate(norm);
        if (tr !== null) out = tr;
        else noteMissing(norm, el);
      }
      if (out === null) {
        if (rec) {
          if (value === rec.written) el.setAttribute(name, rec.orig);
          delete map[name];
        }
        continue;
      }
      if (!map) {
        map = {};
        attrs.set(el, map);
        track(el);
      }
      map[name] = { orig, written: out };
      if (value !== out) el.setAttribute(name, out);
    }
  }

  const ATTR_SELECTOR = '[placeholder],[title],[aria-label],[alt],[data-placeholder],[aria-placeholder],[aria-description],[data-tooltip]';

  function walk(root) {
    if (!root) return;
    const base = root.nodeType === 9 ? root.documentElement : root;
    if (!base || base.nodeType !== 1) return;

    // attributes (placeholders, tooltips, aria-labels): everywhere except message content
    if (!base.closest(SKIP_ATTRS)) {
      processAttrs(base);
      const withAttrs = base.querySelectorAll(ATTR_SELECTOR);
      for (let i = 0; i < withAttrs.length; i++) {
        if (!withAttrs[i].closest(SKIP_ATTRS)) processAttrs(withAttrs[i]);
      }
    }

    // text nodes: not inside code/editors/terminals/message content
    if (base.closest(SKIP_TEXT)) return;
    const parents = new Set([base]);
    const walker = doc.createTreeWalker(base, NF.SHOW_ELEMENT | NF.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === 1) return node.matches(SKIP_TEXT) ? NF.FILTER_REJECT : NF.FILTER_SKIP;
        return NF.FILTER_ACCEPT;
      },
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) parents.add(n.parentNode);
    for (const p of parents) if (p && p.nodeType === 1) processTexts(p);
  }

  function flush() {
    scheduled = false;
    if (!enabled) return;
    const t = treeQ;
    const o = ownQ;
    const a = attrQ;
    treeQ = new Set();
    ownQ = new Set();
    attrQ = new Set();
    stats.passes++;
    for (const el of t) if (el.isConnected) walk(el);
    for (const el of o) {
      if (!el.isConnected || t.has(el)) continue;
      if (el.closest(SKIP_TEXT)) continue;
      processTexts(el);
    }
    for (const el of a) {
      if (!el.isConnected || el.closest(SKIP_ATTRS)) continue;
      processAttrs(el);
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    if (typeof win.requestAnimationFrame === 'function') win.requestAnimationFrame(flush);
    else win.setTimeout(flush, 16);
  }

  function onMutations(records) {
    for (const m of records) {
      if (m.type === 'childList') {
        for (let i = 0; i < m.addedNodes.length; i++) {
          const n = m.addedNodes[i];
          if (n.nodeType === 1) treeQ.add(n);
          else if (n.nodeType === 3 && n.parentElement) ownQ.add(n.parentElement);
        }
      } else if (m.type === 'characterData') {
        const p = m.target.parentElement;
        if (p) ownQ.add(p);
      } else if (m.type === 'attributes') {
        attrQ.add(m.target);
      }
    }
    schedule();
  }

  function start() {
    if (enabled) return;
    enabled = true;
    walk(doc.documentElement);
    observer = new win.MutationObserver(onMutations);
    observer.observe(doc.documentElement, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });
  }

  function restore() {
    for (const ref of alive) {
      const node = ref.deref();
      if (!node) {
        alive.delete(ref);
        continue;
      }
      if (node.nodeType === 3) {
        const rec = texts.get(node);
        if (rec && node.nodeValue === rec.written) node.nodeValue = rec.orig;
        texts.delete(node);
      } else {
        const map = attrs.get(node);
        if (map) {
          for (const name of Object.keys(map)) {
            if (node.getAttribute(name) === map[name].written) node.setAttribute(name, map[name].orig);
          }
        }
        attrs.delete(node);
      }
    }
    alive.clear();
  }

  function stop() {
    if (!enabled) return;
    enabled = false;
    if (observer) observer.disconnect();
    observer = null;
    treeQ.clear();
    ownQ.clear();
    attrQ.clear();
    restore();
    stats.translated = 0;
  }

  function setLookup(next) {
    lookup = next;
    if (enabled) {
      // re-derive every translation from the saved originals
      treeQ.clear();
      ownQ.clear();
      attrQ.clear();
      walk(doc.documentElement);
    }
  }

  return {
    start,
    stop,
    setLookup,
    setLearn: (b) => {
      const was = learn;
      learn = !!b;
      // what is already on the page was seen while nobody was collecting: look at all of it again
      if (learn && !was && enabled) walk(doc.documentElement);
    },
    // one pass over the whole page that collects what is untranslated, whatever the learn setting is
    scan: () => {
      if (!enabled) return -1;
      const was = learn;
      learn = true;
      try {
        walk(doc.documentElement);
      } finally {
        learn = was;
      }
      return missing.size;
    },
    rescan: () => enabled && walk(doc.documentElement),
    getMissing: () => Array.from(missing),
    takeMissingIfDirty: () => {
      if (!missingDirty) return null;
      missingDirty = false;
      return Array.from(missing);
    },
    stats,
    isEnabled: () => enabled,
    SKIP_TEXT,
  };
}

module.exports = { createTranslator, SKIP_TEXT, SKIP_ATTRS, ATTRS };

},
"runtime/bridge.js": function (module, exports, __dirname, __filename) {
'use strict';
// Page -> host channel. The host (Electron main process, or the CDP injector)
// listens on one of these and does the privileged work (writing the list of
// untranslated strings, logging). Nothing is sent anywhere else.
//
//   __hcBinding(json)         CDP Runtime.addBinding (launcher mode)
//   console.debug("__HC_RPC__" + json)   read through webContents "console-message" (patch mode)
function createBridge(win) {
  function send(type, payload) {
    const msg = JSON.stringify({ type, payload });
    try {
      if (typeof win.__hcBinding === 'function') win.__hcBinding(msg);
      else win.console.debug('__HC_RPC__' + msg);
    } catch (_) {
      /* the host is not listening: fine */
    }
  }
  return { send };
}

module.exports = { createBridge };

},
"dictionary/common.json": function (module, exports, __dirname, __filename) {
module.exports = {"OK":"אישור","Cancel":"ביטול","Save":"שמור","Save changes":"שמור שינויים","Saved":"נשמר","Saving…":"שומר…","Delete":"מחק","Remove":"הסר","Edit":"ערוך","Rename":"שנה שם","Copy":"העתק","Copied":"הועתק","Copied!":"הועתק!","Copy link":"העתק קישור","Paste":"הדבק","Cut":"גזור","Undo":"בטל","Redo":"בצע שוב","Retry":"נסה שוב","Try again":"נסה שוב","Close":"סגור","Open":"פתח","Back":"חזרה","Next":"הבא","Previous":"הקודם","Continue":"המשך","Done":"סיום","Finish":"סיים","Yes":"כן","No":"לא","Confirm":"אשר","Submit":"שלח","Send":"שלח","Search":"חיפוש","Search…":"חיפוש…","Filter":"סינון","Filters":"מסננים","Sort":"מיון","Sort by":"מיין לפי","Settings":"הגדרות","Help":"עזרה","Learn more":"למידע נוסף","Read more":"קרא עוד","More":"עוד","More options":"אפשרויות נוספות","Options":"אפשרויות","Menu":"תפריט","Show more":"הצג עוד","Show less":"הצג פחות","See all":"הצג הכול","View all":"הצג הכול","View":"הצג","Show":"הצג","Hide":"הסתר","Loading":"טוען","Loading…":"טוען…","Please wait…":"נא להמתין…","Download":"הורד","Upload":"העלה","Share":"שתף","Export":"ייצוא","Import":"ייבוא","Refresh":"רענן","Reload":"טען מחדש","Reset":"אפס","Reset to default":"אפס לברירת מחדל","Apply":"החל","Add":"הוסף","Create":"צור","Update":"עדכן","Updated":"עודכן","New":"חדש","Select":"בחר","Selected":"נבחר","Select all":"בחר הכול","Deselect all":"בטל בחירה","Clear":"נקה","Clear all":"נקה הכול","Enable":"הפעל","Disable":"השבת","Enabled":"מופעל","Disabled":"מושבת","On":"פעיל","Off":"כבוי","Default":"ברירת מחדל","Custom":"מותאם אישית","Name":"שם","Description":"תיאור","Title":"כותרת","Type":"סוג","Status":"סטטוס","Date":"תאריך","Size":"גודל","Email":"אימייל","Email address":"כתובת אימייל","Password":"סיסמה","Optional":"אופציונלי","Required":"חובה","Beta":"בטא","Preview":"תצוגה מקדימה","Upgrade":"שדרג","Dismiss":"סגור","Got it":"הבנתי","Skip":"דלג","Skip for now":"דלג בינתיים","Not now":"לא עכשיו","Maybe later":"אולי מאוחר יותר","Get started":"בוא נתחיל","Sign in":"התחברות","Sign out":"התנתקות","Log in":"התחברות","Log out":"התנתקות","Sign up":"הרשמה","Today":"היום","Yesterday":"אתמול","Tomorrow":"מחר","Now":"עכשיו","Just now":"הרגע","This week":"השבוע","This month":"החודש","Last week":"שבוע שעבר","Last month":"חודש שעבר","Last 7 days":"7 הימים האחרונים","Last 30 days":"30 הימים האחרונים","Previous 7 days":"7 הימים הקודמים","Previous 30 days":"30 הימים הקודמים","Older":"ישנים יותר","Earlier":"קודם","All":"הכול","None":"ללא","Other":"אחר","Unknown":"לא ידוע","Untitled":"ללא שם","Anonymous":"אנונימי","Free":"חינם","Paid":"בתשלום","Active":"פעיל","Inactive":"לא פעיל","Online":"מחובר","Offline":"לא מקוון","Connected":"מחובר","Not connected":"לא מחובר","Connect":"חבר","Disconnect":"נתק","Manage":"נהל","Configure":"הגדר","Install":"התקן","Installed":"מותקן","Uninstall":"הסר התקנה","Browse":"עיון","Browse…":"עיון…","Choose":"בחר","Choose file":"בחר קובץ","Choose folder":"בחר תיקייה","Learn more about":"למידע נוסף על","Documentation":"תיעוד","Terms of Service":"תנאי שימוש","Privacy Policy":"מדיניות פרטיות","Terms":"תנאים","Privacy":"פרטיות","Support":"תמיכה","Contact support":"פנה לתמיכה","Feedback":"משוב","Send feedback":"שלח משוב","Report a bug":"דווח על באג","Report an issue":"דווח על בעיה","Report":"דווח","Details":"פרטים","Show details":"הצג פרטים","Hide details":"הסתר פרטים","Summary":"סיכום","Overview":"סקירה","General":"כללי","Advanced":"מתקדם","Basic":"בסיסי","Version":"גרסה","Language":"שפה","Region":"אזור","Location":"מיקום","Time zone":"אזור זמן","Actions":"פעולות","Action":"פעולה","Properties":"מאפיינים","Tools":"כלים","Tool":"כלי","Files":"קבצים","File":"קובץ","Folder":"תיקייה","Folders":"תיקיות","Image":"תמונה","Images":"תמונות","Link":"קישור","Links":"קישורים","Text":"טקסט","Message":"הודעה","Messages":"הודעות","Comment":"תגובה","Comments":"תגובות","Notification":"התראה","Notifications":"התראות","Warning":"אזהרה","Error":"שגיאה","Success":"הצלחה","Info":"מידע","Failed":"נכשל","Completed":"הושלם","Complete":"הושלם","In progress":"בתהליך","Pending":"ממתין","Running":"רץ","Stopped":"הופסק","Paused":"מושהה","Resume":"המשך","Pause":"השהה","Stop":"עצור","Start":"התחל","Restart":"הפעל מחדש","Quit":"יציאה","Exit":"יציאה","Minimize":"מזער","Maximize":"הגדל","Restore":"שחזר","Full screen":"מסך מלא","Zoom in":"הגדל תצוגה","Zoom out":"הקטן תצוגה","Light":"בהיר","Dark":"כהה","System":"מערכת","Auto":"אוטומטי","Automatic":"אוטומטי","Manual":"ידני","Always":"תמיד","Never":"אף פעם","Ask":"שאל","Allow":"אפשר","Deny":"דחה","Block":"חסום","Approve":"אשר","Reject":"דחה","Accept":"קבל","Decline":"סרב","Agree":"מסכים","I agree":"אני מסכים","Public":"ציבורי","Private":"פרטי","Shared":"משותף","Owner":"בעלים","Member":"חבר","Members":"חברים","Admin":"מנהל","Team":"צוות","Organization":"ארגון","Account":"חשבון","Profile":"פרופיל","Home":"בית","Back to home":"חזרה לדף הבית","Go back":"חזור","Go to":"עבור אל","Open in new tab":"פתח בלשונית חדשה","Open in new window":"פתח בחלון חדש","Open in browser":"פתח בדפדפן","Open link":"פתח קישור","Reveal in Finder":"הצג ב-Finder","Show in Finder":"הצג ב-Finder","Reveal in File Explorer":"הצג ב-File Explorer","Show in folder":"הצג בתיקייה","Copy path":"העתק נתיב","Copy as Markdown":"העתק כ-Markdown","Copy code":"העתק קוד","Copy to clipboard":"העתק ללוח","Copy message":"העתק הודעה","Select a file":"בחר קובץ","Drop files here":"שחרר קבצים כאן","Drag and drop files here":"גרור ושחרר קבצים כאן","Add files":"הוסף קבצים","Add file":"הוסף קובץ","Attach":"צרף","Attach file":"צרף קובץ","Attach files":"צרף קבצים","Attachments":"קבצים מצורפים","Remove attachment":"הסר קובץ מצורף","No results":"אין תוצאות","No results found":"לא נמצאו תוצאות","No items":"אין פריטים","Nothing here yet":"אין כאן עדיין כלום","Empty":"ריק","Coming soon":"בקרוב","New feature":"תכונה חדשה","What's new":"מה חדש","Release notes":"הערות גרסה","Keyboard shortcuts":"קיצורי מקלדת","Shortcuts":"קיצורים","Shortcut":"קיצור","Command":"פקודה","Commands":"פקודות","Search commands":"חיפוש פקודות","Command palette":"לוח פקודות","Appearance":"מראה","Theme":"ערכת נושא","Font":"גופן","Font size":"גודל גופן","Layout":"פריסה","Sidebar":"סרגל צד","Collapse":"כווץ","Expand":"הרחב","Collapse all":"כווץ הכול","Expand all":"הרחב הכול","Pin":"הצמד","Unpin":"בטל הצמדה","Pinned":"מוצמד","Star":"סמן בכוכב","Unstar":"הסר כוכב","Starred":"מסומנים בכוכב","Favorite":"מועדף","Favorites":"מועדפים","Archive":"העבר לארכיון","Archived":"בארכיון","Unarchive":"הוצא מהארכיון","Move":"העבר","Move to":"העבר אל","Duplicate":"שכפל","Restore from archive":"שחזר מהארכיון","Trash":"פח","Recent":"אחרונים","Recents":"אחרונים","Recently used":"בשימוש לאחרונה","Popular":"פופולרי","Featured":"מומלצים","Suggested":"מוצע","Suggestions":"הצעות","Recommended":"מומלץ","Examples":"דוגמאות","Templates":"תבניות","Template":"תבנית","Details panel":"חלונית פרטים","Version history":"היסטוריית גרסאות","History":"היסטוריה","Activity":"פעילות","Logs":"יומנים","Log":"יומן","Debug":"ניפוי שגיאות","Developer":"מפתחים","Experimental":"ניסיוני","Labs":"Labs","Early access":"גישה מוקדמת","Learn":"למד","Tips":"טיפים","Tip":"טיפ","Note":"הערה","Notes":"הערות","Important":"חשוב"};
},
"dictionary/errors.json": function (module, exports, __dirname, __filename) {
module.exports = {"404":"404","Something went wrong":"משהו השתבש","Something went wrong.":"משהו השתבש.","Something went wrong. Please try again.":"משהו השתבש. נסה שוב.","An error occurred":"אירעה שגיאה","An error occurred.":"אירעה שגיאה.","An unexpected error occurred":"אירעה שגיאה לא צפויה","An unexpected error occurred.":"אירעה שגיאה לא צפויה.","Error":"שגיאה","Oops!":"אופס!","Oops, something went wrong":"אופס, משהו השתבש","Network error":"שגיאת רשת","A network error occurred":"אירעה שגיאת רשת","Failed to load":"הטעינה נכשלה","Failed to load.":"הטעינה נכשלה.","Failed to fetch":"האחזור נכשל","Failed to send message":"שליחת ההודעה נכשלה","Failed to save":"השמירה נכשלה","Failed to delete":"המחיקה נכשלה","Failed to upload":"ההעלאה נכשלה","Failed to copy":"ההעתקה נכשלה","Failed to connect":"ההתחברות נכשלה","Connection failed":"החיבור נכשל","Connection lost":"החיבור אבד","Connection error":"שגיאת חיבור","Reconnecting…":"מתחבר מחדש…","Reconnecting":"מתחבר מחדש","Reconnected":"התחבר מחדש","You're offline":"אין חיבור לאינטרנט","You are offline":"אין חיבור לאינטרנט","No internet connection":"אין חיבור לאינטרנט","Check your internet connection":"בדוק את חיבור האינטרנט","Please check your internet connection and try again.":"בדוק את חיבור האינטרנט ונסה שוב.","Please try again":"נסה שוב","Please try again.":"נסה שוב.","Please try again later":"נסה שוב מאוחר יותר","Please try again later.":"נסה שוב מאוחר יותר.","Try again later":"נסה שוב מאוחר יותר","Rate limit reached":"הגעת למגבלת הקצב","Rate limited":"מוגבל קצב","Too many requests":"יותר מדי בקשות","Too many requests. Please slow down.":"יותר מדי בקשות. האט קצת.","Claude is overloaded":"Claude עמוס כרגע","Claude is currently overloaded":"Claude עמוס כרגע","Service unavailable":"השירות אינו זמין","Claude is temporarily unavailable":"Claude אינו זמין זמנית","Claude will return soon":"Claude יחזור בקרוב","Session expired":"פג תוקף ההפעלה","Your session has expired":"פג תוקף ההפעלה שלך","Your session has expired. Please sign in again.":"פג תוקף ההפעלה שלך. התחבר שוב.","Please sign in again":"התחבר שוב","Please log in again":"התחבר שוב","Unauthorized":"אין הרשאה","Access denied":"הגישה נדחתה","Forbidden":"אסור","Not found":"לא נמצא","Page not found":"הדף לא נמצא","This page doesn't exist":"הדף הזה לא קיים","Go back home":"חזרה לדף הבית","Chat not found":"הצ'אט לא נמצא","Project not found":"הפרויקט לא נמצא","Session not found":"הסשן לא נמצא","File not found":"הקובץ לא נמצא","File too large":"הקובץ גדול מדי","Invalid file":"קובץ לא תקין","Invalid email":"אימייל לא תקין","Invalid email address":"כתובת אימייל לא תקינה","Invalid code":"קוד לא תקין","Invalid verification code":"קוד אימות לא תקין","This field is required":"שדה חובה","Required field":"שדה חובה","Are you sure?":"האם אתה בטוח?","Are you sure you want to continue?":"האם אתה בטוח שברצונך להמשיך?","This action cannot be undone.":"לא ניתן לבטל פעולה זו.","This action cannot be undone":"לא ניתן לבטל פעולה זו","This cannot be undone.":"לא ניתן לבטל זאת.","Unsaved changes":"שינויים שלא נשמרו","You have unsaved changes":"יש לך שינויים שלא נשמרו","Discard changes?":"לבטל את השינויים?","Discard":"בטל שינויים","Keep editing":"המשך לערוך","Delete permanently":"מחק לצמיתות","Delete forever":"מחק לצמיתות","Permanently delete":"מחק לצמיתות","Your message is too long":"ההודעה ארוכה מדי","Message too long":"ההודעה ארוכה מדי","The conversation is too long":"השיחה ארוכה מדי","Conversation is too long":"השיחה ארוכה מדי","Start a new chat to continue":"התחל צ'אט חדש כדי להמשיך","Start a new chat":"התחל צ'אט חדש","This chat has reached its maximum length":"הצ'אט הגיע לאורך המרבי","Request failed":"הבקשה נכשלה","Request timed out":"תם הזמן שהוקצב לבקשה","Timed out":"תם הזמן","Timeout":"תם הזמן","Cancelled":"בוטל","Canceled":"בוטל","Aborted":"הופסק","Stopped":"הופסק","Permission denied":"ההרשאה נדחתה","Command failed":"הפקודה נכשלה","Command not found":"הפקודה לא נמצאה","Operation failed":"הפעולה נכשלה","Operation cancelled":"הפעולה בוטלה","Update failed":"העדכון נכשל","Download failed":"ההורדה נכשלה","Upload failed":"ההעלאה נכשלה","Installation failed":"ההתקנה נכשלה","Authentication failed":"האימות נכשל","Authentication required":"נדרש אימות","Sign in required":"נדרשת התחברות","Login failed":"ההתחברות נכשלה","Could not connect to the server":"לא ניתן להתחבר לשרת","Server error":"שגיאת שרת","Internal server error":"שגיאת שרת פנימית","Bad request":"בקשה לא תקינה","Unexpected response":"תגובה לא צפויה","Report this issue":"דווח על הבעיה","Copy error":"העתק שגיאה","Copy error details":"העתק פרטי שגיאה","Error details":"פרטי שגיאה","Show error details":"הצג פרטי שגיאה","Contact support if the problem persists":"אם הבעיה נמשכת, פנה לתמיכה","If the problem persists, contact support":"אם הבעיה נמשכת, פנה לתמיכה","Refresh the page":"רענן את הדף","Refresh page":"רענן דף","Reload the page":"טען את הדף מחדש","Reload page":"טען דף מחדש","Reload app":"טען את האפליקציה מחדש","Restart app":"הפעל את האפליקציה מחדש","Dismiss error":"סגור שגיאה","Close error":"סגור שגיאה"};
},
"dictionary/claude-app.json": function (module, exports, __dirname, __filename) {
module.exports = {"New chat":"צ'אט חדש","New Chat":"צ'אט חדש","Start new chat":"התחל צ'אט חדש","Chat":"צ'אט","Chats":"צ'אטים","All chats":"כל הצ'אטים","Your chats":"הצ'אטים שלך","Your chat history":"היסטוריית הצ'אטים שלך","Recent chats":"צ'אטים אחרונים","Search chats":"חיפוש בצ'אטים","Search chats…":"חיפוש בצ'אטים…","Search conversations":"חיפוש בשיחות","Search your chats":"חיפוש בצ'אטים שלך","Search projects":"חיפוש בפרויקטים","Search artifacts":"חיפוש בארטיפקטים","Search all chats":"חיפוש בכל הצ'אטים","Select chats":"בחר צ'אטים","Delete chat":"מחק צ'אט","Delete chats":"מחק צ'אטים","Rename chat":"שנה שם לצ'אט","Star chat":"סמן צ'אט בכוכב","Unstar chat":"הסר כוכב מהצ'אט","Add to project":"הוסף לפרויקט","Remove from project":"הסר מהפרויקט","Delete this chat?":"למחוק את הצ'אט הזה?","Are you sure you want to delete this chat?":"בטוח שברצונך למחוק את הצ'אט הזה?","This chat will be permanently deleted.":"הצ'אט הזה יימחק לצמיתות.","Chat deleted":"הצ'אט נמחק","Chat renamed":"שם הצ'אט שונה","Untitled chat":"צ'אט ללא שם","Share chat":"שתף צ'אט","Chat settings":"הגדרות צ'אט","Projects":"פרויקטים","Project":"פרויקט","New project":"פרויקט חדש","Create project":"צור פרויקט","Create a project":"צור פרויקט","Create new project":"צור פרויקט חדש","Your projects":"הפרויקטים שלך","All projects":"כל הפרויקטים","Project name":"שם הפרויקט","Project description":"תיאור הפרויקט","Project knowledge":"ידע הפרויקט","Project instructions":"הוראות הפרויקט","Set project instructions":"הגדר הוראות לפרויקט","Add instructions to tailor Claude's responses":"הוסף הוראות כדי להתאים את התשובות של Claude","What are you trying to achieve?":"מה אתה מנסה להשיג?","Add content":"הוסף תוכן","Add text content":"הוסף תוכן טקסט","Upload from device":"העלה מהמכשיר","Add from GitHub":"הוסף מ-GitHub","Add from Google Drive":"הוסף מ-Google Drive","Delete project":"מחק פרויקט","Edit project details":"ערוך פרטי פרויקט","Edit instructions":"ערוך הוראות","Make private":"הפוך לפרטי","Make public":"הפוך לציבורי","Artifacts":"ארטיפקטים","Artifact":"ארטיפקט","Your artifacts":"הארטיפקטים שלך","Inspiration":"השראה","Publish":"פרסם","Published":"פורסם","Unpublish":"בטל פרסום","Publish artifact":"פרסם ארטיפקט","Share artifact":"שתף ארטיפקט","Remix":"ערוך עותק","Customize artifact":"התאם את הארטיפקט","Open artifact":"פתח ארטיפקט","Download artifact":"הורד ארטיפקט","Code":"Code","Preview artifact":"תצוגה מקדימה של הארטיפקט","Version":"גרסה","Latest version":"הגרסה האחרונה","Customize":"התאמה אישית","Library":"ספרייה","Starred chats":"צ'אטים מסומנים","Collapse sidebar":"כווץ סרגל צד","Expand sidebar":"הרחב סרגל צד","Open sidebar":"פתח סרגל צד","Close sidebar":"סגור סרגל צד","Toggle sidebar":"החלף מצב סרגל צד","Free plan":"תוכנית חינמית","Pro plan":"תוכנית Pro","Max plan":"תוכנית Max","Team plan":"תוכנית Team","Enterprise plan":"תוכנית Enterprise","Free":"חינם","Upgrade plan":"שדרג תוכנית","Upgrade to Pro":"שדרג ל-Pro","Upgrade to Max":"שדרג ל-Max","Get Pro":"קבל Pro","Get Max":"קבל Max","Good morning":"בוקר טוב","Good afternoon":"צהריים טובים","Good evening":"ערב טוב","How can I help you today?":"איך אפשר לעזור לך היום?","How can Claude help you today?":"איך Claude יכול לעזור לך היום?","What's on your mind?":"מה עובר לך בראש?","What can I help you with?":"במה אפשר לעזור?","Reply to Claude…":"השב ל-Claude…","Reply…":"השב…","Message Claude…":"כתוב ל-Claude…","Write your prompt to Claude":"כתוב את ההודעה שלך ל-Claude","Write a message…":"כתוב הודעה…","Type a message…":"הקלד הודעה…","Type / for commands":"הקלד / לפקודות","Type @ to mention":"הקלד @ כדי לציין","Add files, connectors, and more":"הוסף קבצים, מחברים ועוד","Add files or photos":"הוסף קבצים או תמונות","Add from":"הוסף מתוך","Upload a file":"העלה קובץ","Upload file":"העלה קובץ","Upload files":"העלה קבצים","Upload photo":"העלה תמונה","Take a screenshot":"צלם מסך","Use style":"השתמש בסגנון","Use a style":"השתמש בסגנון","Choose style":"בחר סגנון","Normal":"רגיל","Concise":"תמציתי","Explanatory":"מסביר","Formal":"רשמי","Learning":"לימודי","Create & edit styles":"יצירה ועריכה של סגנונות","Create custom style":"צור סגנון מותאם","Styles":"סגנונות","Research":"מחקר","Extended thinking":"חשיבה מורחבת","Use extended thinking":"השתמש בחשיבה מורחבת","Web search":"חיפוש ברשת","Search the web":"חפש ברשת","Tools and connectors":"כלים ומחברים","Add connectors":"הוסף מחברים","Send message":"שלח הודעה","Send Message":"שלח הודעה","Stop response":"עצור תגובה","Stop Response":"עצור תגובה","Voice mode":"מצב קולי","Use voice mode":"השתמש במצב קולי","Start voice mode":"התחל מצב קולי","Dictate":"הכתבה","Dictation":"הכתבה","Choose a model":"בחר מודל","Model":"מודל","Models":"מודלים","More models":"מודלים נוספים","Select model":"בחר מודל","Switch model":"החלף מודל","Fast":"מהיר","Efficient":"יעיל","Smart":"חכם","Most capable":"החזק ביותר","Fastest":"המהיר ביותר","Edit message":"ערוך הודעה","Edit Message":"ערוך הודעה","Retry message":"נסה שוב","Good response":"תגובה טובה","Bad response":"תגובה גרועה","Give positive feedback":"תן משוב חיובי","Give negative feedback":"תן משוב שלילי","Thumbs up":"אגודל למעלה","Thumbs down":"אגודל למטה","Regenerate":"צור מחדש","Regenerate response":"צור תגובה מחדש","Continue generating":"המשך ליצור","Claude can make mistakes. Please double-check responses.":"Claude עלול לטעות. מומלץ לבדוק שוב את התשובות.","Claude is AI and can make mistakes. Please double-check responses.":"Claude הוא בינה מלאכותית ועלול לטעות. מומלץ לבדוק שוב את התשובות.","Claude can make mistakes. Please double-check cited sources.":"Claude עלול לטעות. מומלץ לבדוק שוב את המקורות המצוטטים.","Claude can make mistakes.":"Claude עלול לטעות.","Thinking…":"חושב…","Thinking":"חושב","Thought process":"תהליך החשיבה","Show thinking":"הצג חשיבה","Hide thinking":"הסתר חשיבה","Searching the web":"מחפש ברשת","Searching the web…":"מחפש ברשת…","Searched the web":"חיפש ברשת","Researching":"חוקר","Researching…":"חוקר…","Analyzing":"מנתח","Analyzing…":"מנתח…","Analysis":"ניתוח","Sources":"מקורות","Citations":"ציטוטים","Reading":"קורא","Writing":"כותב","Working":"עובד","Working…":"עובד…","Generating…":"מייצר…","Generating":"מייצר","Claude is thinking…":"Claude חושב…","Claude is working…":"Claude עובד…","Message limit reached":"הגעת למגבלת ההודעות","Usage limit reached":"הגעת למגבלת השימוש","Your usage limit has been reached":"הגעת למגבלת השימוש שלך","Usage limits":"מגבלות שימוש","Plan usage limits":"מגבלות שימוש בתוכנית","Current session":"הסשן הנוכחי","Weekly limits":"מגבלות שבועיות","Resets":"מתאפס","Resets soon":"מתאפס בקרוב","Learn about usage limits":"למד על מגבלות שימוש","Settings":"הגדרות","General":"כללי","Account":"חשבון","Profile":"פרופיל","Privacy":"פרטיות","Billing":"חיוב","Usage":"שימוש","Capabilities":"יכולות","Connectors":"מחברים","Integrations":"אינטגרציות","Extensions":"הרחבות","Features":"תכונות","Preferences":"העדפות","Memory":"זיכרון","Manage memory":"נהל זיכרון","Reference chat history":"הסתמך על היסטוריית צ'אטים","Search and reference chats":"חיפוש והסתמכות על צ'אטים","Generate memory from chat history":"צור זיכרון מהיסטוריית הצ'אטים","Memory from your chats":"זיכרון מהצ'אטים שלך","Personal preferences":"העדפות אישיות","What personal preferences should Claude consider in responses?":"אילו העדפות אישיות Claude צריך לקחת בחשבון בתשובות?","What should Claude call you?":"איך Claude צריך לפנות אליך?","What should we call you?":"איך נקרא לך?","Full name":"שם מלא","Display name":"שם תצוגה","What best describes your work?":"מה מתאר הכי טוב את העבודה שלך?","What personal preferences should Claude consider in responses? Your preferences will apply to all conversations, within Anthropic's guidelines.":"אילו העדפות אישיות Claude צריך לקחת בחשבון בתשובות? ההעדפות יחולו על כל השיחות, במסגרת הנחיות Anthropic.","Notifications":"התראות","Desktop notifications":"התראות שולחן עבודה","Email notifications":"התראות אימייל","Completion notifications":"התראות סיום","Appearance":"מראה","Color mode":"מצב צבע","Chat font":"גופן הצ'אט","Default font":"גופן ברירת מחדל","Match system":"התאם למערכת","Sans":"Sans","Serif":"Serif","Dyslexic friendly":"ידידותי לדיסלקסיה","Language":"שפה","Interface language":"שפת הממשק","Data controls":"בקרת נתונים","Data & privacy":"נתונים ופרטיות","Export data":"ייצא נתונים","Delete account":"מחק חשבון","Delete all chats":"מחק את כל הצ'אטים","Log out of all devices":"התנתק מכל המכשירים","Help improve Claude":"עזור לשפר את Claude","Allow Anthropic to use your chats and coding sessions to train and improve our AI models.":"אפשר ל-Anthropic להשתמש בצ'אטים ובסשני הקוד שלך כדי לאמן ולשפר את מודלי הבינה המלאכותית שלנו.","Payment":"תשלום","Payment method":"אמצעי תשלום","Payment methods":"אמצעי תשלום","Invoices":"חשבוניות","Invoice history":"היסטוריית חשבוניות","Cancel plan":"בטל תוכנית","Cancel subscription":"בטל מנוי","Change plan":"שנה תוכנית","Manage subscription":"נהל מנוי","Subscription":"מנוי","Current plan":"התוכנית הנוכחית","Plans":"תוכניות","Plan":"תוכנית","Monthly":"חודשי","Yearly":"שנתי","Annual":"שנתי","per month":"לחודש","per year":"לשנה","/month":"/חודש","/year":"/שנה","Extra usage":"שימוש נוסף","Enable extra usage":"הפעל שימוש נוסף","Buy more usage":"קנה שימוש נוסף","Connect your tools to Claude":"חבר את הכלים שלך ל-Claude","Add connector":"הוסף מחבר","Add custom connector":"הוסף מחבר מותאם","Browse connectors":"עיין במחברים","Remote MCP servers":"שרתי MCP מרוחקים","Local MCP servers":"שרתי MCP מקומיים","MCP servers":"שרתי MCP","Developer settings":"הגדרות מפתחים","Edit Config":"ערוך הגדרות","Open config folder":"פתח את תיקיית ההגדרות","Open logs folder":"פתח את תיקיית היומנים","Desktop app":"אפליקציית שולחן עבודה","Desktop Extensions":"הרחבות לשולחן עבודה","Browse extensions":"עיין בהרחבות","Launch at startup":"הפעל בעת הפעלת המחשב","Run on startup":"הפעל בעת הפעלת המחשב","Open at login":"פתח בעת כניסה למערכת","Quick entry":"הזנה מהירה","Quick Entry":"הזנה מהירה","Quick entry shortcut":"קיצור להזנה מהירה","Keyboard shortcut":"קיצור מקלדת","Menu bar":"שורת התפריטים","Show in menu bar":"הצג בשורת התפריטים","Check for updates":"בדוק אם יש עדכונים","Check for Updates":"בדוק אם יש עדכונים","Check for Updates…":"בדוק אם יש עדכונים…","Update available":"עדכון זמין","An update is available":"קיים עדכון","Restart to update":"הפעל מחדש כדי לעדכן","Restart to Update":"הפעל מחדש כדי לעדכן","Install update":"התקן עדכון","Downloading update…":"מוריד עדכון…","You're up to date":"הכול מעודכן","Claude is up to date":"Claude מעודכן","Welcome to Claude":"ברוכים הבאים ל-Claude","Welcome back":"ברוך שובך","Continue with Google":"המשך עם Google","Continue with Apple":"המשך עם Apple","Continue with email":"המשך עם אימייל","Continue with SSO":"המשך עם SSO","Sign in to Claude":"התחבר ל-Claude","Sign in with Google":"התחבר עם Google","Sign in with email":"התחבר עם אימייל","Enter your email":"הזן את האימייל שלך","Enter your email address":"הזן את כתובת האימייל שלך","Enter your personal or work email":"הזן אימייל אישי או של העבודה","Verification code":"קוד אימות","Enter verification code":"הזן קוד אימות","Check your email":"בדוק את האימייל שלך","We sent a verification link to your email.":"שלחנו קישור אימות לאימייל שלך.","or":"או","OR":"או","By continuing, you agree to Anthropic's":"בהמשך אתה מסכים ל","Consumer Terms":"תנאי הצרכן","Usage Policy":"מדיניות שימוש","Commercial Terms":"התנאים המסחריים","Welcome":"ברוך הבא","Let's get started":"בוא נתחיל","Let's get started.":"בוא נתחיל.","Before we get started":"לפני שנתחיל","Meet Claude":"הכירו את Claude","Try Claude":"נסה את Claude","Share your thoughts":"שתף את דעתך","How was your experience?":"איך הייתה החוויה שלך?","Was this response helpful?":"האם התגובה הייתה מועילה?","Tell us more":"ספר לנו עוד","Submit feedback":"שלח משוב","Thank you for your feedback":"תודה על המשוב","Sources Claude used":"מקורות ש-Claude השתמש בהם","Drag files here":"גרור קבצים לכאן","Add to chat":"הוסף לצ'אט","Add to Project":"הוסף לפרויקט","Save to project":"שמור בפרויקט","Visit":"בקר","Open in Claude":"פתח ב-Claude","Pasted content":"תוכן מודבק","Pasted":"הודבק","Image":"תמונה","Document":"מסמך","Documents":"מסמכים","Spreadsheet":"גיליון נתונים","Download file":"הורד קובץ","Download all":"הורד הכול","Create file":"צור קובץ","File created":"הקובץ נוצר","File too large":"הקובץ גדול מדי","Unsupported file type":"סוג קובץ לא נתמך","Max file size":"גודל קובץ מרבי","Skills":"Skills","Create skill":"צור Skill","Upload skill":"העלה Skill","Plugins":"תוספים","Browse plugins":"עיין בתוספים","Tasks":"משימות","Task":"משימה","New task":"משימה חדשה","Scheduled":"מתוזמן","Scheduled tasks":"משימות מתוזמנות","Schedule":"תזמון","Run now":"הרץ עכשיו","Cowork":"Cowork","Working folder":"תיקיית עבודה","Choose a folder":"בחר תיקייה","Select a folder":"בחר תיקייה","Allow Claude to access this folder":"אפשר ל-Claude לגשת לתיקייה זו","Progress":"התקדמות","Context":"הקשר","Instructions":"הוראות","Global instructions":"הוראות כלליות","Folder instructions":"הוראות תיקייה","Browser":"דפדפן","Claude in Chrome":"Claude ב-Chrome","Computer use":"שליטה במחשב","Screen sharing":"שיתוף מסך","Screenshots":"צילומי מסך","Take screenshot":"צלם מסך"};
},
"dictionary/claude-code.json": function (module, exports, __dirname, __filename) {
module.exports = {"Claude Code":"Claude Code","New session":"סשן חדש","New Session":"סשן חדש","Start new session":"התחל סשן חדש","Sessions":"סשנים","Session":"סשן","All sessions":"כל הסשנים","Your sessions":"הסשנים שלך","Recent sessions":"סשנים אחרונים","Active sessions":"סשנים פעילים","No sessions yet":"אין עדיין סשנים","Archive session":"העבר סשן לארכיון","Delete session":"מחק סשן","Rename session":"שנה שם לסשן","Session name":"שם הסשן","Needs input":"דורש קלט","Needs attention":"דורש תשומת לב","Waiting for approval":"ממתין לאישור","Waiting for input":"ממתין לקלט","Waiting for your input":"ממתין לקלט שלך","Idle":"במצב המתנה","Ready":"מוכן","Select a repository":"בחר ריפו","Select repository":"בחר ריפו","Select a repo":"בחר ריפו","Choose a repository":"בחר ריפוזיטורי","Add repository":"הוסף ריפו","Repository":"ריפוזיטורי","Repositories":"ריפוזיטוריז","Repo":"ריפו","Branch":"Branch","Branches":"Branches","Base branch":"Branch בסיס","Current branch":"ה-Branch הנוכחי","Select a branch":"בחר Branch","Create branch":"צור Branch","New branch":"Branch חדש","Switch branch":"החלף Branch","Commit":"Commit","Commits":"Commits","Commit message":"הודעת Commit","Commit changes":"בצע Commit לשינויים","Commit and push":"Commit ו-Push","Push":"Push","Push changes":"בצע Push לשינויים","Pull":"Pull","Fetch":"Fetch","Merge":"Merge","Rebase":"Rebase","Stash":"Stash","Diff":"Diff","View diff":"הצג Diff","Pull request":"Pull Request","Pull Request":"Pull Request","Pull requests":"Pull Requests","Create pull request":"צור Pull Request","Create Pull Request":"צור Pull Request","Create PR":"צור PR","View pull request":"הצג Pull Request","View PR":"הצג PR","Open pull request":"פתח Pull Request","Merge pull request":"מזג Pull Request","Draft":"טיוטה","Ready for review":"מוכן לסקירה","Changes":"שינויים","Changed files":"קבצים ששונו","Files changed":"קבצים ששונו","No changes":"אין שינויים","No changes yet":"אין עדיין שינויים","Uncommitted changes":"שינויים שלא בוצע להם Commit","Review changes":"סקור שינויים","Discard changes":"בטל שינויים","Discard all changes":"בטל את כל השינויים","Revert":"החזר","Revert changes":"החזר שינויים","Staged":"ב-Staging","Unstaged":"לא ב-Staging","Stage":"הוסף ל-Staging","Unstage":"הסר מ-Staging","Worktree":"Worktree","Local":"מקומי","Remote":"מרוחק","Cloud":"ענן","Environment":"סביבה","Environments":"סביבות","Select an environment":"בחר סביבה","Create environment":"צור סביבה","Edit environment":"ערוך סביבה","Environment name":"שם הסביבה","Environment variables":"משתני סביבה","Network access":"גישת רשת","Setup script":"סקריפט הגדרה","Full":"מלא","Limited":"מוגבל","Trusted":"מהימן","Open in":"פתח ב-","Open in VS Code":"פתח ב-VS Code","Open in Cursor":"פתח ב-Cursor","Open in Terminal":"פתח בטרמינל","Open in CLI":"פתח ב-CLI","Open in IDE":"פתח ב-IDE","Open in editor":"פתח בעורך","Open file":"פתח קובץ","Open folder":"פתח תיקייה","Open project":"פתח פרויקט","Open working directory":"פתח את תיקיית העבודה","Working directory":"תיקיית עבודה","Add working directory":"הוסף תיקיית עבודה","Continue in Claude Code":"המשך ב-Claude Code","Continue in the cloud":"המשך בענן","Continue locally":"המשך מקומית","Run in the background":"הרץ ברקע","Background tasks":"משימות רקע","Run in cloud":"הרץ בענן","Ask permissions":"בקש הרשאה","Ask Permissions":"בקש הרשאה","Ask before edits":"שאל לפני עריכות","Ask before making edits":"שאל לפני ביצוע עריכות","Accept edits":"אשר עריכות","Accept Edits":"אשר עריכות","Auto accept edits":"אשר עריכות אוטומטית","Auto-accept edits":"אשר עריכות אוטומטית","Edit automatically":"ערוך אוטומטית","Plan mode":"מצב תכנון","Plan Mode":"מצב תכנון","Planning":"תכנון","Bypass permissions":"עקוף הרשאות","Bypass Permissions":"עקוף הרשאות","Auto mode":"מצב אוטומטי","Permission mode":"מצב הרשאות","Permissions":"הרשאות","Permission":"הרשאה","Permission required":"נדרשת הרשאה","Permission requested":"התבקשה הרשאה","Allow once":"אפשר פעם אחת","Allow Once":"אפשר פעם אחת","Always allow":"אפשר תמיד","Always Allow":"אפשר תמיד","Allow for this session":"אפשר לסשן זה","Allow all edits during this session":"אפשר את כל העריכות בסשן זה","Allow all edits this session":"אפשר את כל העריכות בסשן זה","Deny":"דחה","Allow":"אפשר","Yes":"כן","No":"לא","Yes, and don't ask again":"כן, ואל תשאל שוב","Yes, allow all edits during this session":"כן, אפשר את כל העריכות בסשן זה","Yes, and don't ask again for this command":"כן, ואל תשאל שוב עבור פקודה זו","No, and tell Claude what to do differently":"לא, ותגיד ל-Claude מה לעשות אחרת","No, keep planning":"לא, המשך לתכנן","Do you want to proceed?":"האם להמשיך?","Do you want to make this edit?":"האם לבצע את העריכה הזו?","Do you want to create this file?":"האם ליצור את הקובץ הזה?","Do you want to overwrite this file?":"האם לדרוס את הקובץ הזה?","Do you want to delete this file?":"האם למחוק את הקובץ הזה?","Do you want to run this command?":"האם להריץ את הפקודה הזו?","Do you want to allow this?":"האם לאפשר זאת?","Claude wants to run a command":"Claude רוצה להריץ פקודה","Claude wants to edit":"Claude רוצה לערוך","Claude wants to edit this file":"Claude רוצה לערוך את הקובץ הזה","Claude wants to create":"Claude רוצה ליצור","Claude wants to read":"Claude רוצה לקרוא","Claude wants to fetch":"Claude רוצה לאחזר","Claude wants to search":"Claude רוצה לחפש","Claude needs your permission":"Claude צריך את ההרשאה שלך","Claude needs your permission to use":"Claude צריך את ההרשאה שלך כדי להשתמש ב","Claude is waiting for your input":"Claude ממתין לקלט שלך","Approve plan":"אשר תוכנית","Approve Plan":"אשר תוכנית","Reject plan":"דחה תוכנית","Keep planning":"המשך לתכנן","Ready to code?":"מוכן לכתוב קוד?","Here is Claude's plan:":"זו התוכנית של Claude:","Claude's plan":"התוכנית של Claude","Would you like to proceed?":"האם תרצה להמשיך?","Edit plan":"ערוך תוכנית","Bash":"Bash","Bash command":"פקודת Bash","Read":"קריאה","Edit file":"ערוך קובץ","Write":"כתיבה","MultiEdit":"עריכה מרובה","Grep":"Grep","Glob":"Glob","List":"רשימה","Task":"משימה","TodoWrite":"עדכון רשימת משימות","WebFetch":"אחזור דף ברשת","WebSearch":"חיפוש ברשת","NotebookEdit":"עריכת מחברת","Ran command":"הריץ פקודה","Ran a command":"הריץ פקודה","Running command":"מריץ פקודה","Running command…":"מריץ פקודה…","Read file":"קרא קובץ","Reading file":"קורא קובץ","Reading file…":"קורא קובץ…","Edited file":"ערך קובץ","Editing file":"עורך קובץ","Editing file…":"עורך קובץ…","Wrote file":"כתב קובץ","Writing file":"כותב קובץ","Writing file…":"כותב קובץ…","Created file":"יצר קובץ","Deleted file":"מחק קובץ","Searched":"חיפש","Searching":"מחפש","Searching…":"מחפש…","Searched for":"חיפש את","Listed directory":"הציג תיקייה","Listed files":"הציג קבצים","Fetched":"אחזר","Fetching":"מאחזר","Fetching…":"מאחזר…","Used tool":"השתמש בכלי","Using tool":"משתמש בכלי","Tool result":"תוצאת כלי","Tool use":"שימוש בכלי","Tool call":"קריאה לכלי","Output":"פלט","Input":"קלט","Result":"תוצאה","Results":"תוצאות","Show output":"הצג פלט","Hide output":"הסתר פלט","Show full output":"הצג את כל הפלט","Show all":"הצג הכול","No output":"אין פלט","Command":"פקודה","Exit code":"קוד יציאה","Description":"תיאור","Subagent":"סוכן משנה","Subagents":"סוכני משנה","Agent":"סוכן","Agents":"סוכנים","Todos":"משימות","Todo":"משימה","To do":"לביצוע","Update Todos":"עדכון משימות","Updated todos":"המשימות עודכנו","In progress":"בתהליך","Interrupted":"הופסק","Interrupted by user":"הופסק על ידי המשתמש","Interrupted · What should Claude do instead?":"הופסק · מה Claude צריך לעשות במקום?","Request interrupted by user":"הבקשה הופסקה על ידי המשתמש","esc to interrupt":"Esc להפסקה","Esc to interrupt":"Esc להפסקה","Press Esc to interrupt":"לחץ Esc כדי להפסיק","Compacting conversation…":"מכווץ את השיחה…","Conversation compacted":"השיחה כווצה","Compact":"כווץ","Compact conversation":"כווץ שיחה","Context window":"חלון הקשר","Context usage":"ניצול הקשר","Context left":"הקשר שנותר","tokens":"טוקנים","Tokens":"טוקנים","Cost":"עלות","Session cost":"עלות הסשן","Total cost":"עלות כוללת","Duration":"משך","Model":"מודל","Reply to Claude…":"השב ל-Claude…","Message Claude Code…":"כתוב ל-Claude Code…","Ask Claude to…":"בקש מ-Claude…","Describe a task…":"תאר משימה…","Describe what you want to build":"תאר מה אתה רוצה לבנות","What do you want to build?":"מה אתה רוצה לבנות?","What should we work on?":"על מה נעבוד?","@ to mention files":"@ כדי לציין קבצים","/ for commands":"/ לפקודות","Add context":"הוסף הקשר","Add file context":"הוסף קבצים כהקשר","Mention a file":"ציין קובץ","Attach image":"צרף תמונה","Slash commands":"פקודות Slash","Thinking mode":"מצב חשיבה","Extended thinking":"חשיבה מורחבת","Connect GitHub":"חבר GitHub","Connect to GitHub":"התחבר ל-GitHub","Sign in with GitHub":"התחבר עם GitHub","Install the Claude GitHub app":"התקן את אפליקציית Claude ב-GitHub","Install GitHub App":"התקן אפליקציית GitHub","Authorize":"אשר גישה","Authorize GitHub":"אשר גישה ל-GitHub","GitHub access":"גישה ל-GitHub","Terminal":"טרמינל","New terminal":"טרמינל חדש","Clear terminal":"נקה טרמינל","Preview":"תצוגה מקדימה","Files":"קבצים","Search files":"חיפוש קבצים","Search files…":"חיפוש קבצים…","Go to file":"עבור לקובץ","File tree":"עץ קבצים","Explorer":"סייר","Open in new window":"פתח בחלון חדש","Reveal in Finder":"הצג ב-Finder","Teleport":"Teleport","Resume session":"המשך סשן","Resume":"המשך","Fork session":"הסתעף מהסשן","Share session":"שתף סשן","Rewind":"החזר אחורה","Rewind to here":"החזר לכאן","Restore code":"שחזר קוד","Restore conversation":"שחזר שיחה","Restore code and conversation":"שחזר קוד ושיחה","Checkpoint":"נקודת ביקורת","Checkpoints":"נקודות ביקורת","Hooks":"Hooks","Memory files":"קובצי זיכרון","Project memory":"זיכרון הפרויקט","User memory":"זיכרון המשתמש","Output style":"סגנון פלט","Output styles":"סגנונות פלט","Status line":"שורת סטטוס","Code review":"סקירת קוד","Review":"סקירה","Security review":"סקירת אבטחה","Run tests":"הרץ בדיקות","Tests passed":"הבדיקות עברו","Tests failed":"הבדיקות נכשלו","Build failed":"הבנייה נכשלה","Build succeeded":"הבנייה הצליחה","Checks":"בדיקות","Checks passed":"הבדיקות עברו","Checks failed":"הבדיקות נכשלו","All checks have passed":"כל הבדיקות עברו","Some checks failed":"חלק מהבדיקות נכשלו","Routines":"Routines","Auto-fix":"תיקון אוטומטי","Watch pull request":"עקוב אחר Pull Request","Notify me":"התראה אליי","Notify when done":"הודע כשמסתיים","Session complete":"הסשן הושלם","Claude has finished":"Claude סיים","Claude finished":"Claude סיים","Task complete":"המשימה הושלמה","Task completed":"המשימה הושלמה","Done!":"הושלם!","Plan approved":"התוכנית אושרה","Open settings":"פתח הגדרות","Claude Code settings":"הגדרות Claude Code","Default permission mode":"מצב הרשאות ברירת מחדל","Default model":"מודל ברירת מחדל","Custom instructions":"הוראות מותאמות","Allowed tools":"כלים מותרים","Denied tools":"כלים חסומים","Additional directories":"תיקיות נוספות","Environment settings":"הגדרות סביבה"};
},
"dictionary/web-chat.json": function (module, exports, __dirname, __filename) {
module.exports = {"Get apps and extensions":"הורד אפליקציות ותוספים","Download apps":"הורד אפליקציות","Get the app":"הורד את האפליקציה","Download Claude":"הורד את Claude","Download the Claude app":"הורד את אפליקציית Claude","Download Claude for desktop":"הורד את Claude לשולחן העבודה","Download for desktop":"הורד לשולחן העבודה","Get the mobile app":"הורד את אפליקציית המובייל","Get Claude for mobile":"הורד את Claude למובייל","Claude for iOS":"Claude ל-iOS","Claude for Android":"Claude ל-Android","Claude for Mac":"Claude ל-Mac","Claude for Windows":"Claude ל-Windows","Claude for Chrome":"Claude ל-Chrome","Install Claude in Chrome":"התקן את Claude ב-Chrome","Help & support":"עזרה ותמיכה","Get help":"קבל עזרה","Help center":"מרכז העזרה","Terms & policies":"תנאים ומדיניות","Privacy choices":"אפשרויות פרטיות","Your privacy choices":"אפשרויות הפרטיות שלך","Cookie settings":"הגדרות עוגיות","Manage cookies":"ניהול עוגיות","Gift Claude":"תן את Claude במתנה","Switch account":"החלף חשבון","Add account":"הוסף חשבון","Add another account":"הוסף חשבון נוסף","Account settings":"הגדרות חשבון","View all plans":"הצג את כל התוכניות","Explore plans":"גלה תוכניות","Compare plans":"השווה תוכניות","Create a team":"צור צוות","Invite team members":"הזמן חברי צוות","Invite members":"הזמן חברים","Feature previews":"תצוגות מקדימות של תכונות","Feature preview":"תצוגה מקדימה של תכונה","No chats yet":"אין צ'אטים עדיין","You have no chats yet":"אין לך צ'אטים עדיין","Your recent chats will appear here":"הצ'אטים האחרונים שלך יופיעו כאן","Your starred chats will appear here":"הצ'אטים שסימנת בכוכב יופיעו כאן","Open menu":"פתח תפריט","Close menu":"סגור תפריט","Main menu":"תפריט ראשי","Navigation":"ניווט","Skip to content":"דלג לתוכן","Account menu":"תפריט חשבון","User menu":"תפריט משתמש","Open user menu":"פתח תפריט משתמש","Toggle menu":"הצג או הסתר תפריט","Toggle theme":"החלף ערכת נושא","Life stuff":"ענייני חיים","Claude's choice":"הבחירה של Claude","Surprise me":"הפתע אותי","Try one of these":"נסה אחד מאלה","Try asking":"נסה לשאול","Need inspiration?":"צריך השראה?","Suggested prompts":"הצעות לפרומפטים","Start with a template":"התחל מתבנית","How can I help you this morning?":"איך אפשר לעזור לך הבוקר?","How can I help you this afternoon?":"איך אפשר לעזור לך אחר הצהריים?","How can I help you this evening?":"איך אפשר לעזור לך הערב?","How can I help you tonight?":"איך אפשר לעזור לך הלילה?","What's new?":"מה חדש?","What can I help with?":"במה אפשר לעזור?","What do you want to explore?":"מה תרצה לחקור?","What shall we think through?":"על מה נחשוב ביחד?","Add photos & files":"הוסף תמונות וקבצים","Add photos and files":"הוסף תמונות וקבצים","Add photos or files":"הוסף תמונות או קבצים","Take a photo":"צלם תמונה","Upload from computer":"העלה מהמחשב","Upload from your computer":"העלה מהמחשב שלך","Add from Gmail":"הוסף מ-Gmail","Add from Google Calendar":"הוסף מ-Google Calendar","Add from Calendar":"הוסף מהיומן","Add from Drive":"הוסף מ-Drive","Add to this project":"הוסף לפרויקט הזה","Use connectors":"השתמש במחברים","Manage connectors":"ניהול מחברים","Connect apps":"חבר אפליקציות","Connectors and tools":"מחברים וכלים","Search and tools":"חיפוש וכלים","Advanced Research":"מחקר מתקדם","Turn on web search":"הפעל חיפוש ברשת","Think longer":"חשוב זמן רב יותר","Think longer for complex tasks":"חשוב זמן רב יותר במשימות מורכבות","Let Claude think longer before responding":"תן ל-Claude לחשוב זמן רב יותר לפני שהוא עונה","Describe style instead":"תאר סגנון במקום זאת","Incognito chat":"צ'אט פרטי","Start an incognito chat":"התחל צ'אט פרטי","Remove file":"הסר קובץ","Preview file":"תצוגה מקדימה של הקובץ","Drop anything here":"גרור לכאן כל דבר","Drop files here to add them to the chat":"גרור קבצים לכאן כדי להוסיף אותם לצ'אט","Add anything to the chat":"הוסף כל דבר לצ'אט","Reply to Claude":"השב ל-Claude","Ask Claude anything":"שאל את Claude כל דבר","Ask anything":"שאל כל דבר","Ask a question":"שאל שאלה","Ask a follow-up":"שאל שאלת המשך","Ask a follow-up question":"שאל שאלת המשך","Ask follow-up questions":"שאל שאלות המשך","Type your message here":"הקלד כאן את ההודעה","Give Claude instructions":"תן הוראות ל-Claude","Most capable for ambitious work":"המתקדם ביותר לעבודה שאפתנית","Most capable for complex work":"המתקדם ביותר לעבודה מורכבת","Best for everyday tasks":"הטוב ביותר למשימות יומיומיות","Great for everyday tasks":"מצוין למשימות יומיומיות","Fastest for quick answers":"המהיר ביותר לתשובות מהירות","Our most capable model":"המודל המתקדם ביותר שלנו","Fast and efficient":"מהיר ויעיל","Powerful for complex challenges":"עוצמתי לאתגרים מורכבים","Smart, efficient model for everyday use":"מודל חכם ויעיל לשימוש יומיומי","Fastest model for daily tasks":"המודל המהיר ביותר למשימות יומיומיות","Legacy models":"מודלים ישנים","Legacy":"ישן","Previous models":"מודלים קודמים","Upgrade to use":"שדרג כדי להשתמש","Included in your plan":"כלול בתוכנית שלך","Uses your limit faster":"מנצל את המגבלה שלך מהר יותר","Uses limits faster":"מנצל את המגבלות מהר יותר","Uses more of your usage limit":"צורך יותר מהמגבלה שלך","Give feedback":"שלח משוב","Read aloud":"הקרא בקול","Stop reading":"הפסק הקראה","Branch in new chat":"פצל לצ'אט חדש","Delete message":"מחק הודעה","More actions":"פעולות נוספות","Message actions":"פעולות הודעה","Previous version":"הגרסה הקודמת","Next version":"הגרסה הבאה","Previous message":"ההודעה הקודמת","Next message":"ההודעה הבאה","Scroll to bottom":"גלול לתחתית","Jump to latest":"קפוץ להודעה האחרונה","Back to latest":"חזור להודעה האחרונה","Save as artifact":"שמור כארטיפקט","Chat actions":"פעולות צ'אט","Chat options":"אפשרויות צ'אט","Create share link":"צור קישור לשיתוף","Update share link":"עדכן קישור לשיתוף","Copy share link":"העתק קישור לשיתוף","Stop sharing":"הפסק שיתוף","Link copied":"הקישור הועתק","Link copied!":"הקישור הועתק!","Public link":"קישור ציבורי","Anyone with the link can view":"כל מי שיש לו את הקישור יכול לצפות","Anyone with the link can view this chat":"כל מי שיש לו את הקישור יכול לצפות בצ'אט הזה","Anyone with the link can use":"כל מי שיש לו את הקישור יכול להשתמש","Only you":"רק אתה","Only you have access":"רק לך יש גישה","Private (only you have access)":"פרטי (רק לך יש גישה)","Public access":"גישה ציבורית","Shared chats":"צ'אטים משותפים","Future messages aren't included":"הודעות עתידיות לא ייכללו","Your name and custom instructions are kept private. Messages you send after creating your link won't be shared. Anyone with the URL will be able to view the shared chat.":"השם וההוראות המותאמות שלך נשארים פרטיים. הודעות ששלחת אחרי יצירת הקישור לא ישותפו. כל מי שיש לו את הכתובת יוכל לצפות בצ'אט המשותף.","Search chats and projects":"חיפוש בצ'אטים ובפרויקטים","Search chats, projects, and artifacts":"חיפוש בצ'אטים, בפרויקטים ובארטיפקטים","Recent searches":"חיפושים אחרונים","Search results":"תוצאות חיפוש","No chats found":"לא נמצאו צ'אטים","No matches found":"לא נמצאו התאמות","Type to search":"הקלד כדי לחפש","Press Enter to search":"לחץ Enter כדי לחפש","Copy last response":"העתק את התשובה האחרונה","Open new chat":"פתח צ'אט חדש","Focus input":"מקד את שדה ההקלדה","Show shortcuts":"הצג קיצורי דרך","Ran code":"הריץ קוד","Viewed file":"הציג קובץ","Looked at":"התבונן ב","Allow tool":"אפשר כלי","Allow this tool?":"לאפשר את הכלי הזה?","Always allow for this chat":"אפשר תמיד בצ'אט הזה","Used the tool":"השתמש בכלי","Tool permissions":"הרשאות כלים","Tap to speak":"הקש כדי לדבר","Tap to interrupt":"הקש כדי להפסיק","Hold to talk":"החזק כדי לדבר","Listening…":"מאזין…","Speaking…":"מדבר…","Mute":"השתק","Unmute":"בטל השתקה","End conversation":"סיים שיחה","End":"סיום","Transcript":"תמלול","Show transcript":"הצג תמלול","Memory updated":"הזיכרון עודכן","Memory saved":"הזיכרון נשמר","Saved to memory":"נשמר בזיכרון","Updated memory":"זיכרון מעודכן","Forget":"שכח","Forget this":"שכח את זה","Files in this chat":"קבצים בצ'אט הזה","Download all files":"הורד את כל הקבצים","Files created":"קבצים שנוצרו","Create a file":"צור קובץ","Projects help organize your chats and documents":"פרויקטים עוזרים לארגן את הצ'אטים והמסמכים שלך","Use projects to organize your work":"השתמש בפרויקטים כדי לארגן את העבודה שלך","Learn about projects":"למד על פרויקטים","No projects yet":"אין פרויקטים עדיין","Create a personal project":"צור פרויקט אישי","Create a team project":"צור פרויקט צוות","What are you working on?":"על מה אתה עובד?","Name your project":"תן שם לפרויקט","Describe your project, goals, subject, etc...":"תאר את הפרויקט, את המטרות, את הנושא וכו'…","Add instructions":"הוסף הוראות","Instructions to tailor Claude's responses":"הוראות להתאמת התשובות של Claude","Start a chat":"התחל צ'אט","Start a chat in this project":"התחל צ'אט בפרויקט הזה","Chats in this project":"צ'אטים בפרויקט הזה","Add links":"הוסף קישורים","Add a link":"הוסף קישור","Enable retrieval":"הפעל אחזור","Retrieval mode":"מצב אחזור","Your work":"העבודה שלך","Shared with you":"שותף איתך","Created by you":"נוצר על ידך","Private to you":"פרטי שלך","Share project":"שתף פרויקט","Starred projects":"פרויקטים מסומנים בכוכב","Date created":"תאריך יצירה","Last edited":"נערך לאחרונה","Project settings":"הגדרות פרויקט","Knowledge":"ידע","Content":"תוכן","Add content to this project":"הוסף תוכן לפרויקט הזה","Create artifact":"צור ארטיפקט","Start with a prompt":"התחל עם פרומפט","Rewrite":"כתוב מחדש","Fix with Claude":"תקן באמצעות Claude","Try fixing with Claude":"נסה לתקן באמצעות Claude","View code":"הצג קוד","View source":"הצג מקור","Made with Claude":"נוצר באמצעות Claude","Created with Claude":"נוצר באמצעות Claude","Try it in Claude":"נסה ב-Claude","Start building":"התחל לבנות","Build something with Claude":"בנה משהו עם Claude","What do you want to create?":"מה תרצה ליצור?","Describe your artifact":"תאר את הארטיפקט שלך","Explore artifacts":"גלה ארטיפקטים","Artifacts gallery":"גלריית ארטיפקטים","Explore":"גלה","Discover":"גלה","Embed":"הטמע","Published artifact":"ארטיפקט שפורסם","Artifact is not available":"הארטיפקט אינו זמין","Research plan":"תוכנית מחקר","Start research":"התחל מחקר","Research complete":"המחקר הושלם","Reading sources":"קורא מקורות","Export as PDF":"ייצא כ-PDF","Export as Markdown":"ייצא כ-Markdown","Download PDF":"הורד PDF","Show research process":"הצג את תהליך המחקר","What can we improve?":"מה אפשר לשפר?","Feedback submitted":"המשוב נשלח","Thanks for the feedback!":"תודה על המשוב!","Thanks for your feedback!":"תודה על המשוב!","Not helpful":"לא מועיל","Harmful":"מזיק","Not true":"לא נכון","Offensive":"פוגעני","Offensive/unsafe":"פוגעני או לא בטוח","Report content":"דווח על תוכן","Report conversation":"דווח על שיחה","What did you like about the response?":"מה אהבת בתשובה?","What was the issue with the response?":"מה הייתה הבעיה בתשובה?","How could the response be improved?":"איך אפשר לשפר את התשובה?","Please provide details":"נא לספק פרטים","Please provide details:":"נא לספק פרטים:","Welcome to Claude.ai":"ברוך הבא ל-Claude.ai","Your ideas, amplified":"הרעיונות שלך, בעוצמה מוגברת","Privacy-first AI that helps you create in confidence.":"בינה מלאכותית שמעמידה פרטיות במרכז ועוזרת לך ליצור בביטחון.","Sign in with SSO":"התחבר באמצעות SSO","We'll email you a code to log in":"נשלח לך קוד כניסה באימייל","Check your email for a login code":"בדוק את האימייל שלך לקוד כניסה","Enter the code we sent to":"הזן את הקוד ששלחנו אל","Resend code":"שלח קוד שוב","Didn't receive a code?":"לא קיבלת קוד?","Use a different email":"השתמש באימייל אחר","Verify":"אמת","Verifying…":"מאמת…","By continuing, you agree to Anthropic's Consumer Terms and Usage Policy, and acknowledge their Privacy Policy.":"בהמשך אתה מסכים לתנאי הצרכן ולמדיניות השימוש של Anthropic, ומאשר שקראת את מדיניות הפרטיות שלה.","I confirm that I am at least 18 years old":"אני מאשר שגילי 18 לפחות","and":"וכן"};
},
"dictionary/web-settings.json": function (module, exports, __dirname, __filename) {
module.exports = {"Work function":"תחום עיסוק","Select your work function":"בחר את תחום העיסוק שלך","Software Engineering":"הנדסת תוכנה","Design":"עיצוב","Product Management":"ניהול מוצר","Marketing":"שיווק","Sales":"מכירות","Finance":"פיננסים","Legal":"משפטים","Human Resources":"משאבי אנוש","Education":"חינוך","Healthcare":"בריאות","Operations":"תפעול","Consulting":"ייעוץ","Customer Support":"תמיכת לקוחות","Student":"סטודנט","Writer":"כותב","Data Science":"מדעי הנתונים","Engineering":"הנדסה","Learn about preferences":"למד על העדפות","e.g. when learning new concepts, I find analogies particularly helpful":"למשל: כשאני לומד מושגים חדשים, אנלוגיות עוזרות לי במיוחד","e.g. I primarily code in Python (not a coding beginner)":"למשל: אני כותב קוד בעיקר ב-Python (לא מתחיל בתכנות)","Your preferences will apply to all conversations, within Anthropic's guidelines.":"ההעדפות שלך יחולו על כל השיחות, במסגרת ההנחיות של Anthropic.","Response completions":"השלמת תשובות","Get notified when Claude has finished a response. Most useful for long-running tasks like tool calls and Research.":"קבל התראה כש-Claude מסיים תשובה. שימושי במיוחד למשימות ארוכות, כמו קריאות לכלים ומחקר.","Emails from Claude Code on the web":"אימיילים מ-Claude Code באינטרנט","Voice settings":"הגדרות קול","Voice":"קול","Account details":"פרטי חשבון","Phone number":"מספר טלפון","Organization ID":"מזהה ארגון","Delete your account":"מחק את החשבון שלך","Anthropic believes in transparent data practices":"Anthropic מאמינה בשקיפות בנוגע לנתונים","Location metadata":"מטא-נתוני מיקום","Allow the use of your chats and coding sessions to train and improve Anthropic AI models.":"אפשר שימוש בצ'אטים ובסשני הקוד שלך כדי לאמן ולשפר את מודלי הבינה המלאכותית של Anthropic.","Review and update your privacy settings":"סקור ועדכן את הגדרות הפרטיות שלך","Privacy settings":"הגדרות פרטיות","Adjust plan":"התאם תוכנית","Change your plan":"שנה את התוכנית שלך","Update payment method":"עדכן אמצעי תשלום","Add payment method":"הוסף אמצעי תשלום","Next billing date":"מועד החיוב הבא","Your plan renews on":"התוכנית שלך מתחדשת ב","Your plan will be canceled on":"התוכנית שלך תבוטל ב","Resubscribe":"הירשם מחדש","Redeem code":"ממש קוד","Promo code":"קוד קופון","Apply code":"החל קוד","Billing address":"כתובת לחיוב","Tax ID":"מספר עוסק","Receipts":"קבלות","View invoices":"הצג חשבוניות","Monthly spend limit":"מגבלת הוצאה חודשית","Set a limit":"הגדר מגבלה","Adjust limit":"התאם מגבלה","Spent this month":"הוצאה החודש","Balance":"יתרה","Add funds":"הוסף כספים","Auto-reload":"טעינה אוטומטית","Starts when a message is sent":"מתחיל כשנשלחת הודעה","Learn more about usage limits":"למד עוד על מגבלות שימוש","All models":"כל המודלים","Sonnet only":"Sonnet בלבד","Opus only":"Opus בלבד","Last updated: just now":"עודכן לאחרונה: הרגע","Turn on extra usage to keep using Claude if you hit a limit.":"הפעל שימוש נוסף כדי להמשיך להשתמש ב-Claude אם הגעת למגבלה.","View and edit memory":"הצג וערוך זיכרון","Reset memory":"אפס זיכרון","Pause memory":"השהה זיכרון","Resume memory":"חדש זיכרון","Delete memory":"מחק זיכרון","Memory is paused":"הזיכרון מושהה","Import memory":"ייבא זיכרון","Start import":"התחל ייבוא","Tool access":"גישה לכלים","Enable artifacts":"הפעל ארטיפקטים","AI-powered artifacts":"ארטיפקטים מבוססי בינה מלאכותית","Create AI-powered apps and tools":"צור אפליקציות וכלים מבוססי בינה מלאכותית","Code execution and file creation":"הרצת קוד ויצירת קבצים","Allow Claude to execute code and create and edit docs, spreadsheets, presentations, PDFs, and other files.":"אפשר ל-Claude להריץ קוד וליצור ולערוך מסמכים, גיליונות אלקטרוניים, מצגות, קובצי PDF וקבצים אחרים.","Network egress":"גישה לרשת","Allow network access":"אפשר גישה לרשת","Domain allowlist":"רשימת דומיינים מותרים","Analysis tool":"כלי ניתוח","Upgraded file creation":"יצירת קבצים משודרגת","Visual response":"תשובות חזותיות","Connect Claude to your apps and services":"חבר את Claude לאפליקציות ולשירותים שלך","Connect Claude to your tools":"חבר את Claude לכלים שלך","Remote MCP server URL":"כתובת שרת MCP מרוחק","OAuth Client ID":"מזהה לקוח OAuth","OAuth Client Secret":"סוד לקוח OAuth","Advanced settings":"הגדרות מתקדמות","Only add custom connectors from developers you trust.":"הוסף מחברים מותאמים אישית רק ממפתחים שאתה סומך עליהם.","Needs approval":"דורש אישור","Blocked":"חסום","Allow unsupervised":"אפשר ללא פיקוח","Read-only tools":"כלים לקריאה בלבד","Write/delete tools":"כלים לכתיבה ולמחיקה","Interactive":"אינטראקטיבי","Load tools when needed":"טען כלים לפי הצורך","Web":"אינטרנט","Desktop":"שולחן עבודה","Organization settings":"הגדרות ארגון","Roles":"תפקידים","Role":"תפקיד","Primary Owner":"בעלים ראשי","Identity and provisioning":"זהות והקצאה","Single sign-on":"כניסה יחידה (SSO)","Domain capture":"לכידת דומיין","Data and privacy":"נתונים ופרטיות","Workspace":"סביבת עבודה","Workspaces":"סביבות עבודה","Pending invites":"הזמנות ממתינות","Remove member":"הסר חבר","Resend invite":"שלח הזמנה שוב","Revoke invite":"בטל הזמנה","Invite":"הזמן","Send invite":"שלח הזמנה","Seat":"מושב","Seats":"מושבים","API keys":"מפתחות API","API key":"מפתח API","Create key":"צור מפתח","Create API key":"צור מפתח API","Monday":"יום שני","Tuesday":"יום שלישי","Wednesday":"יום רביעי","Thursday":"יום חמישי","Friday":"יום שישי","Saturday":"יום שבת","Sunday":"יום ראשון","Mon":"יום ב׳","Tue":"יום ג׳","Wed":"יום ד׳","Thu":"יום ה׳","Fri":"יום ו׳","Sat":"שבת","Sun":"יום א׳","January":"ינואר","February":"פברואר","March":"מרץ","April":"אפריל","May":"מאי","June":"יוני","July":"יולי","August":"אוגוסט","September":"ספטמבר","October":"אוקטובר","November":"נובמבר","December":"דצמבר","Jan":"ינו׳","Feb":"פבר׳","Mar":"מרץ","Apr":"אפר׳","Jun":"יוני","Jul":"יולי","Aug":"אוג׳","Sep":"ספט׳","Sept":"ספט׳","Oct":"אוק׳","Nov":"נוב׳","Dec":"דצמ׳"};
},
"dictionary/web-limits.json": function (module, exports, __dirname, __filename) {
module.exports = {"You've hit your limit":"הגעת למגבלה שלך","You've reached your usage limit":"הגעת למגבלת השימוש שלך","You've reached your message limit":"הגעת למגבלת ההודעות שלך","You've reached your limit":"הגעת למגבלה שלך","Claude usage limit reached":"הגעת למגבלת השימוש ב-Claude","You're out of messages":"נגמרו לך ההודעות","You are out of free messages":"נגמרו לך ההודעות החינמיות","Your limit will reset":"המגבלה שלך תתאפס","Your limit resets":"המגבלה שלך מתאפסת","Upgrade to continue":"שדרג כדי להמשיך","Upgrade for more usage":"שדרג לשימוש רב יותר","Upgrade to Pro for more usage":"שדרג ל-Pro לשימוש רב יותר","Upgrade to Max for more usage":"שדרג ל-Max לשימוש רב יותר","Continue with a different model":"המשך עם מודל אחר","Wait until reset":"המתן עד האיפוס","Approaching limit":"מתקרב למגבלה","Approaching usage limit":"מתקרב למגבלת השימוש","Approaching message limit":"מתקרב למגבלת ההודעות","We're experiencing high demand":"יש כרגע ביקוש גבוה","We're experiencing unusually high demand right now.":"יש כרגע ביקוש גבוה מהרגיל.","Claude is experiencing high demand":"Claude חווה ביקוש גבוה","Claude's response was interrupted":"התשובה של Claude הופסקה","Claude's response was interrupted.":"התשובה של Claude הופסקה.","Response interrupted":"התשובה הופסקה","Your message will exceed the length limit for this chat.":"ההודעה שלך תחרוג ממגבלת האורך של הצ'אט הזה.","Your message will exceed the length limit for this chat. Try shortening your message or starting a new chat.":"ההודעה שלך תחרוג ממגבלת האורך של הצ'אט הזה. נסה לקצר את ההודעה או להתחיל צ'אט חדש.","Claude hit the maximum length for this conversation. Please start a new conversation to continue chatting with Claude.":"Claude הגיע לאורך המרבי של השיחה הזו. התחל שיחה חדשה כדי להמשיך לשוחח עם Claude.","This conversation has reached its maximum length.":"השיחה הזו הגיעה לאורך המרבי שלה.","This conversation has reached its maximum length. Start a new chat to continue.":"השיחה הזו הגיעה לאורך המרבי שלה. התחל צ'אט חדש כדי להמשיך.","Conversation too long":"השיחה ארוכה מדי","File is too large":"הקובץ גדול מדי","This file is too large":"הקובץ הזה גדול מדי","File type not supported":"סוג הקובץ אינו נתמך","This file type isn't supported":"סוג הקובץ הזה אינו נתמך","Unsupported file":"קובץ לא נתמך","Upload failed. Please try again.":"ההעלאה נכשלה. נסה שוב.","Failed to upload file":"העלאת הקובץ נכשלה","Failed to process file":"עיבוד הקובץ נכשל","Processing…":"מעבד…","Processing":"מעבד","Uploading…":"מעלה…","Uploading":"מעלה","Upload complete":"ההעלאה הושלמה","Couldn't load":"לא ניתן לטעון","Couldn't load chats":"לא ניתן לטעון צ'אטים","Couldn't load conversation":"לא ניתן לטעון את השיחה","Couldn't load projects":"לא ניתן לטעון פרויקטים","Failed to load chats":"טעינת הצ'אטים נכשלה","Failed to load conversation":"טעינת השיחה נכשלה","Failed to load projects":"טעינת הפרויקטים נכשלה","Failed to generate response":"יצירת התשובה נכשלה","Failed to rename":"שינוי השם נכשל","Failed to star":"הסימון בכוכב נכשל","Failed to share":"השיתוף נכשל","Unable to connect":"לא ניתן להתחבר","Unable to load":"לא ניתן לטעון","Unable to send message":"לא ניתן לשלוח את ההודעה","Unable to process your request":"לא ניתן לעבד את הבקשה","Message not sent":"ההודעה לא נשלחה","Couldn't send message":"לא ניתן לשלוח את ההודעה","Your request couldn't be completed":"לא ניתן היה להשלים את הבקשה","Something went wrong. Please refresh the page.":"משהו השתבש. רענן את הדף.","Something went wrong on our end":"משהו השתבש מצידנו","Something went wrong on our end. Please try again.":"משהו השתבש מצידנו. נסה שוב.","Sorry, something went wrong":"מצטערים, משהו השתבש","We hit a snag":"נתקלנו בבעיה","Claude.ai is temporarily unavailable":"Claude.ai אינו זמין זמנית","Claude.ai will return soon":"Claude.ai יחזור בקרוב","We're working on it":"אנחנו עובדים על זה","Check status":"בדוק סטטוס","Status page":"דף הסטטוס","Check our status page":"בדוק את דף הסטטוס שלנו","Your account has been suspended":"החשבון שלך הושעה","Your account is disabled":"החשבון שלך מושבת","Account suspended":"החשבון הושעה","Contact us":"צור קשר","Contact sales":"צור קשר עם המכירות","Learn about our policies":"למד על המדיניות שלנו","Claude is not available in your region":"Claude אינו זמין באזור שלך","Claude isn't available in your country yet":"Claude עדיין אינו זמין במדינה שלך","Your session has timed out":"תוקף הסשן שלך פג","Session timed out":"תוקף הסשן פג","Please refresh the page":"רענן את הדף","Please refresh the page and try again.":"רענן את הדף ונסה שוב.","Please refresh and try again":"רענן ונסה שוב","An error occurred. Please try again.":"אירעה שגיאה. נסה שוב.","Error loading page":"שגיאה בטעינת הדף","There was an error":"אירעה שגיאה","There was an error loading this page":"אירעה שגיאה בטעינת הדף הזה","Retry connection":"נסה להתחבר שוב","Connection restored":"החיבור שוחזר","Back online":"חזרת לאינטרנט","Copied to clipboard":"הועתק ללוח","Copied to clipboard!":"הועתק ללוח!","Failed to copy to clipboard":"ההעתקה ללוח נכשלה","Chat deleted successfully":"הצ'אט נמחק בהצלחה","Chat starred":"הצ'אט סומן בכוכב","Chat unstarred":"הסימון בכוכב הוסר מהצ'אט","Project created":"הפרויקט נוצר","Project deleted":"הפרויקט נמחק","Project updated":"הפרויקט עודכן","Settings saved":"ההגדרות נשמרו","Changes saved":"השינויים נשמרו","Saved successfully":"נשמר בהצלחה","Successfully saved":"נשמר בהצלחה","Successfully updated":"עודכן בהצלחה","Successfully deleted":"נמחק בהצלחה","Deleted successfully":"נמחק בהצלחה","Added successfully":"נוסף בהצלחה","File uploaded":"הקובץ הועלה","File removed":"הקובץ הוסר","Image uploaded":"התמונה הועלתה","Delete this project?":"למחוק את הפרויקט הזה?","Are you sure you want to delete this project?":"בטוח שברצונך למחוק את הפרויקט הזה?","This project will be permanently deleted.":"הפרויקט הזה יימחק לצמיתות.","Delete this artifact?":"למחוק את הארטיפקט הזה?","Delete this file?":"למחוק את הקובץ הזה?","Are you sure you want to delete this file?":"בטוח שברצונך למחוק את הקובץ הזה?","Delete all chats?":"למחוק את כל הצ'אטים?","Are you sure you want to delete all your chats?":"בטוח שברצונך למחוק את כל הצ'אטים שלך?","Delete account?":"למחוק את החשבון?","Are you sure you want to delete your account?":"בטוח שברצונך למחוק את החשבון שלך?","Leave this page?":"לעזוב את הדף?","Changes you made may not be saved.":"ייתכן שהשינויים שביצעת לא יישמרו.","Cancel subscription?":"לבטל את המנוי?","Are you sure you want to cancel?":"בטוח שברצונך לבטל?","Keep my plan":"השאר את התוכנית שלי","Keep subscription":"השאר את המנוי","Yes, delete":"כן, מחק","Yes, cancel":"כן, בטל","No, keep it":"לא, השאר","No, go back":"לא, חזור","Not now, thanks":"לא עכשיו, תודה","No thanks":"לא, תודה","Remind me later":"הזכר לי מאוחר יותר","Don't show again":"אל תציג שוב","Don't ask again":"אל תשאל שוב","Don't show this again":"אל תציג את זה שוב","What's new in Claude":"מה חדש ב-Claude","New!":"חדש!","Try it now":"נסה עכשיו","Try it out":"נסה את זה","Try now":"נסה עכשיו","Learn how":"למד איך","See how it works":"ראה איך זה עובד","Take a tour":"קח סיור","Take a quick tour":"קח סיור קצר","Skip tour":"דלג על הסיור","Start tour":"התחל סיור","Step 1":"שלב 1","Step 2":"שלב 2","Step 3":"שלב 3","Almost there":"כמעט סיימנו","All set":"הכול מוכן","All set!":"הכול מוכן!","You're all set":"הכול מוכן","You're all set!":"הכול מוכן!","Thanks!":"תודה!","Thank you":"תודה","Thank you!":"תודה!","Welcome!":"ברוך הבא!","Hello!":"שלום!","Hi there":"היי","Hello there":"שלום","Hey there":"היי","Select an option":"בחר אפשרות","Select an item":"בחר פריט","Select one":"בחר אחד","Choose an option":"בחר אפשרות","Choose one":"בחר אחד","Select a model":"בחר מודל","Select a project":"בחר פרויקט","Select a language":"בחר שפה","Select language":"בחר שפה","Search languages":"חיפוש שפות","Find":"חפש","Find in page":"חפש בדף","No options":"אין אפשרויות","No options available":"אין אפשרויות זמינות","No data":"אין נתונים","No data available":"אין נתונים זמינים","No description":"אין תיאור","No description provided":"לא סופק תיאור","No name":"אין שם","No files":"אין קבצים","No files yet":"אין קבצים עדיין","No artifacts yet":"אין ארטיפקטים עדיין","No connectors":"אין מחברים","No connectors yet":"אין מחברים עדיין","No activity yet":"אין פעילות עדיין","No members":"אין חברים","No invoices":"אין חשבוניות","No invoices yet":"אין חשבוניות עדיין","No history":"אין היסטוריה","No notifications":"אין התראות","No recent chats":"אין צ'אטים אחרונים","No starred chats":"אין צ'אטים מסומנים בכוכב","Nothing to show":"אין מה להציג","Nothing found":"לא נמצא דבר","Nothing yet":"עדיין כלום","Coming soon!":"בקרוב!","Available soon":"יהיה זמין בקרוב","Not available":"לא זמין","Unavailable":"לא זמין","Available":"זמין","Upgrade required":"נדרש שדרוג","Requires Pro":"דורש Pro","Requires a paid plan":"דורש תוכנית בתשלום","Available on Pro":"זמין ב-Pro","Available on Max":"זמין ב-Max","Available on paid plans":"זמין בתוכניות בתשלום","Upgrade to Team":"שדרג ל-Team","Try Claude Pro":"נסה את Claude Pro"};
},
"dictionary/app-settings.json": function (module, exports, __dirname, __filename) {
module.exports = {"Platform":"פלטפורמה","Design systems":"מערכות עיצוב","Time and focus":"זמן וריכוז","Interface font":"גופן הממשק","Response font":"גופן התשובות","Transcript text size":"גודל טקסט התמלול","Transcript width":"רוחב התמלול","Motion":"תנועה","Medium":"בינוני","Narrow":"צר","Wide":"רחב","Small":"קטן","Large":"גדול","Preferred browser":"דפדפן מועדף","Claude uses this browser by default unless you ask otherwise.":"Claude משתמש בדפדפן הזה כברירת מחדל, אלא אם תבקש אחרת.","Built-in browser":"הדפדפן המובנה","Style":"סגנון","Speed":"מהירות","Slow":"איטי","Get notified when Claude has finished a response. Useful for long-running tasks.":"קבל התראה כש-Claude מסיים תשובה. שימושי במיוחד למשימות ארוכות.","Get notified when scheduled tasks finish, can't run, or need your input.":"קבל התראה כשמשימות מתוזמנות מסתיימות, לא יכולות לרוץ או זקוקות לקלט שלך.","Code notifications":"התראות Code","Claude can choose to notify you about important updates from a Code session.":"Claude יכול לבחור להתריע לך על עדכונים חשובים מסשן Code.","Code permission requests":"בקשות הרשאה ב-Code","Get a push notification when Claude needs your approval to run a command in a Code session.":"קבל התראת Push כש-Claude צריך את אישורך כדי להריץ פקודה בסשן Code.","Emails from Claude Code cloud sessions":"אימיילים מסשנים בענן של Claude Code","Get an email when a cloud session has finished building or needs your response.":"קבל אימייל כשסשן בענן סיים לבנות או זקוק לתשובה שלך.","Dispatch messages":"הודעות Dispatch","Get a push notification on your phone when Claude messages you in Dispatch.":"קבל התראת Push בטלפון כש-Claude שולח לך הודעה ב-Dispatch.","Mentions and replies":"אזכורים ותגובות","Get an email when someone @mentions you on an artifact, or replies in a comment thread you're part of.":"קבל אימייל כשמישהו מאזכר אותך (@) בארטיפקט, או מגיב בשרשור תגובות שאתה חלק ממנו.","Comments on your artifacts":"תגובות על הארטיפקטים שלך","Get an email when someone comments on an artifact you own, even when you're not mentioned. Follows \"Mentions and replies\" until you change it.":"קבל אימייל כשמישהו מגיב על ארטיפקט שבבעלותך, גם כשלא אוזכרת. עוקב אחרי \"אזכורים ותגובות\" עד שתשנה זאת.","Artifacts shared with you":"ארטיפקטים ששותפו איתך","Get an email when someone shares an artifact with you.":"קבל אימייל כשמישהו משתף איתך ארטיפקט.","Anthropic believes in transparent data practices. Learn how your information is protected when using Anthropic products, and visit our":"Anthropic מאמינה בשקיפות בנוגע לנתונים. למד איך המידע שלך מוגן בשימוש במוצרי Anthropic, וראה גם את","Privacy Center":"מרכז הפרטיות","for more details.":"לפרטים נוספים.","How we protect your data":"איך אנחנו מגנים על הנתונים שלך","How we use your data":"איך אנחנו משתמשים בנתונים שלך","Allow Claude to use coarse location metadata (city/region) to improve product experiences.":"אפשר ל-Claude להשתמש במטא-נתוני מיקום גסים (עיר/אזור) כדי לשפר את חוויית המוצר.","Help improve our AI models":"עזור לשפר את מודלי הבינה המלאכותית שלנו","Your data":"הנתונים שלך","Shared artifacts":"ארטיפקטים משותפים","Uploaded files":"קבצים שהועלו","Your feedback":"המשוב שלך","Memory preferences":"העדפות זיכרון","You can add a backup card in case your default payment method is declined.":"אפשר להוסיף כרטיס גיבוי למקרה שאמצעי התשלום המוגדר כברירת מחדל יידחה.","Total":"סה״כ","Cancellation":"ביטול","Your usage":"השימוש שלך","Buy usage credits":"קנה קרדיטי שימוש","Paused until your week resets":"מושהה עד שהשבוע שלך מתאפס","Limit resets":"איפוסי מגבלה","No resets right now":"אין איפוסים כרגע","When you get one, it shows up here with its expiry date.":"כשתקבל אחד, הוא יופיע כאן עם תאריך התפוגה שלו.","Cloud session credits":"קרדיטים לסשנים בענן","Applies automatically to cloud sessions. After it's used or expires, your plan's regular usage applies.":"חל אוטומטית על סשנים בענן. אחרי שהוא נוצל או שתוקפו פג, חל השימוש הרגיל של התוכנית שלך.","Included credit":"קרדיט כלול","Usage credits":"קרדיטי שימוש","Available for any task. Promotional credits are used before purchased credits.":"זמין לכל משימה. קרדיטים של מבצע נוצלים לפני קרדיטים שנרכשו.","Turn on usage credits to keep using Claude if you hit a plan limit.":"הפעל קרדיטי שימוש כדי להמשיך להשתמש ב-Claude אם הגעת למגבלת התוכנית.","Auto-reload off":"טעינה אוטומטית כבויה","Auto-reload on":"טעינה אוטומטית פעילה","Credits are spent automatically past your plan limits, up to this cap.":"הקרדיטים נוצלים אוטומטית מעבר למגבלות התוכנית שלך, עד לתקרה הזו.","This week's usage by product":"השימוש השבועי לפי מוצר","See transaction history on the Billing page":"ראה את היסטוריית העסקאות בעמוד החיוב","Tool access mode":"מצב גישה לכלים","Controls how connector tools are loaded in new conversations.":"קובע איך כלי המחברים נטענים בשיחות חדשות.","Connector search":"חיפוש מחברים","Let Claude search the connector directory and surface ones relevant to your conversation.":"תן ל-Claude לחפש בספריית המחברים ולהציג את אלה שרלוונטיים לשיחה שלך.","Switch models when a message is flagged":"החלפת מודל כשהודעה מסומנת","When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your chat will pause instead.":"כשמנגנוני ההגנה מסמנים הודעה, עוברים אוטומטית למודל אחר כדי להמשיך לשוחח. כשהאפשרות כבויה, הצ'אט שלך יושהה במקום זאת.","When safeguards flag a message, automatically switch to a different model to keep chatting. When off, your session will pause instead. Applies to cloud sessions.":"כשמנגנוני ההגנה מסמנים הודעה, עוברים אוטומטית למודל אחר כדי להמשיך לשוחח. כשהאפשרות כבויה, הסשן שלך יושהה במקום זאת. חל על סשנים בענן.","Visuals":"אלמנטים חזותיים","Generate code, documents, and designs in a dedicated window alongside your conversation.":"צור קוד, מסמכים ועיצובים בחלון ייעודי לצד השיחה שלך.","Required for code execution and file creation":"נדרש להרצת קוד וליצירת קבצים","Build apps and interactive documents that use Claude inside the artifact.":"בנה אפליקציות ומסמכים אינטראקטיביים שמשתמשים ב-Claude בתוך הארטיפקט.","Inline visualizations":"הדמיות בתוך השיחה","Allow Claude to generate interactive visualizations, charts, and diagrams directly in the conversation.":"אפשר ל-Claude ליצור הדמיות אינטראקטיביות, תרשימים ודיאגרמות ישירות בשיחה.","Run code in the cloud":"הרצת קוד בענן","Claude can execute code on a server and create and edit docs, spreadsheets, presentations, PDFs, and data reports. Required for skills.":"Claude יכול להריץ קוד בשרת וליצור ולערוך מסמכים, גיליונות אלקטרוניים, מצגות, קובצי PDF ודוחות נתונים. נדרש ל-Skills.","Allow network egress":"אפשר יציאה לרשת","Give Claude network access to install packages and libraries in order to perform advanced data analysis, custom visualizations, and specialized file processing. Monitor chats closely as this comes with":"תן ל-Claude גישה לרשת כדי להתקין חבילות וספריות לצורך ניתוח נתונים מתקדם, הדמיות מותאמות אישית ועיבוד קבצים מיוחד. עקוב מקרוב אחר הצ'אטים, כי הדבר מגיע עם","security risks":"סיכוני אבטחה","Choose which domains the sandbox can access":"בחר לאילו דומיינים ארגז החול יכול לגשת","Package managers only":"מנהלי חבילות בלבד","Claude can access common package managers plus any additional domains you specify below.":"Claude יכול לגשת למנהלי חבילות נפוצים ולכל דומיין נוסף שתציין למטה.","View package manager domains":"הצג את הדומיינים של מנהלי החבילות","Additional allowed domains":"דומיינים מותרים נוספים","example.com or *.example.com":"example.com או *.example.com","Skills have moved to":"Skills עברו אל","Allow Claude to search for relevant details in past chats.":"אפשר ל-Claude לחפש פרטים רלוונטיים בצ'אטים קודמים.","Generate memory from chats":"יצירת זיכרון מצ'אטים","Allow Claude to generate memory from your chats.":"אפשר ל-Claude ליצור זיכרון מהצ'אטים שלך.","Include sensitive topics in memory":"כלול נושאים רגישים בזיכרון","Allow Claude to save details about sensitive topics like health conditions or religious beliefs to memory.":"אפשר ל-Claude לשמור בזיכרון פרטים על נושאים רגישים, כמו מצבים רפואיים או אמונות דתיות.","Import memory from other AI providers":"ייבוא זיכרון מספקי בינה מלאכותית אחרים","Bring relevant context and data from another AI provider to Claude. We'll provide a prompt you can use to fetch the memory from your other account.":"הבא הקשר ונתונים רלוונטיים מספק בינה מלאכותית אחר אל Claude. נספק לך פרומפט שאפשר להשתמש בו כדי למשוך את הזיכרון מהחשבון האחר שלך.","Export memory":"ייצוא זיכרון","Download your memory as a .zip of Markdown files.":"הורד את הזיכרון שלך כקובץ zip של קובצי Markdown.","New design system":"מערכת עיצוב חדשה","Design systems give Claude your colors, type and components to use when making designs, decks and prototypes.":"מערכות עיצוב נותנות ל-Claude את הצבעים, הטיפוגרפיה והרכיבים שלך לשימוש ביצירת עיצובים, מצגות ואבות-טיפוס.","Search by name":"חיפוש לפי שם","Usable by":"ניתן לשימוש על ידי","No design systems yet. Make one, or ask a teammate to share one with you, and it shows up here.":"אין עדיין מערכות עיצוב. צור אחת, או בקש מחבר צוות לשתף איתך אחת, והיא תופיע כאן.","Break reminders":"תזכורות להפסקה","Get a nudge to take a break from Claude. You can snooze or adjust anytime.":"קבל תזכורת עדינה לקחת הפסקה מ-Claude. אפשר לדחות או לשנות בכל עת.","Quiet hours":"שעות שקט","Set time limits for Claude. You can dismiss or adjust anytime.":"הגדר מגבלות זמן ל-Claude. אפשר לבטל או לשנות בכל עת.","Classify session states":"סיווג מצבי סשן","Allow Claude to automatically classify sessions as blocked, ready for review, or done. Classifying sessions counts towards your plan usage. Applies to new sessions.":"אפשר ל-Claude לסווג סשנים אוטומטית כחסומים, מוכנים לבדיקה או גמורים. סיווג סשנים נספר בשימוש בתוכנית שלך. חל על סשנים חדשים.","Code appearance":"מראה הקוד","Claude Dark":"Claude כהה","Claude Light":"Claude בהיר","Code font":"גופן הקוד","e.g. JetBrains Mono":"למשל: JetBrains Mono","Set a custom monospace font for code and terminal.":"הגדר גופן monospace מותאם אישית לקוד ולטרמינל.","Code font size":"גודל גופן הקוד","Applies to open files, diffs, code blocks, command output, and the terminal.":"חל על קבצים פתוחים, diffs, בלוקי קוד, פלט פקודות והטרמינל.","Default transcript view":"תצוגת תמלול ברירת מחדל","The view sessions open in. Picking a view from a session's Transcript view menu changes only that session.":"התצוגה שבה נפתחים סשנים. בחירת תצוגה מתפריט תצוגת התמלול של סשן משנה רק את אותו סשן.","Verbose":"מפורט","Branch prefix":"קידומת ל-Branch","Prefix added to branch names for both local and cloud sessions.":"קידומת שמתווספת לשמות ה-Branch בסשנים מקומיים ובענן.","Create pull requests automatically":"יצירת Pull Requests אוטומטית","When Claude pushes changes to a branch, it automatically opens a pull request without asking first. Applies to cloud sessions only.":"כש-Claude דוחף שינויים ל-Branch, הוא פותח Pull Request אוטומטית בלי לשאול קודם. חל על סשנים בענן בלבד.","Auto-fix pull requests":"תיקון אוטומטי של Pull Requests","When you create a pull request, Claude automatically monitors it for CI failures and review comments, then responds proactively. Claude may post comments on your behalf.":"כשאתה יוצר Pull Request, Claude עוקב אחריו אוטומטית אחר כשלי CI והערות סקירה, ואז מגיב באופן יזום. Claude עשוי לפרסם הערות בשמך.","Authorization tokens":"טוקני הרשאה","Created when you sign in to Claude Code. Revoke a token to sign out from that device":"נוצרים כשאתה מתחבר ל-Claude Code. בטל טוקן כדי להתנתק מהמכשיר הזה","Application":"אפליקציה","Scopes":"היקפי הרשאה","Claude Code (CLI, Desktop, IDE)":"Claude Code (CLI, שולחן עבודה, IDE)","Delete sessions stored by Anthropic":"מחיקת סשנים ששמורים אצל Anthropic","Permanently delete Anthropic's server-side copies of your Claude Code sessions. Sessions stored locally on your computer aren't affected. Cloud sessions are managed separately. Go to":"מחק לצמיתות את העתקי השרת של Anthropic לסשנים שלך ב-Claude Code. סשנים ששמורים מקומית במחשב שלך לא מושפעים. סשנים בענן מנוהלים בנפרד. עבור אל","Delete…":"מחק…","Sharing settings":"הגדרות שיתוף","Control how your claude.ai/code sessions are shared.":"שלוט באופן שבו הסשנים שלך ב-claude.ai/code משותפים.","Enable Claude in Chrome":"הפעל את Claude ב-Chrome","Use Claude in your browser with the Claude in Chrome extension. This setting only affects the extension":"השתמש ב-Claude בדפדפן שלך עם התוסף Claude ב-Chrome. ההגדרה הזו משפיעה רק על התוסף","Site permissions":"הרשאות אתרים","These permissions apply to Claude in Chrome and the built-in browser in the Claude desktop app":"ההרשאות האלה חלות על Claude ב-Chrome ועל הדפדפן המובנה באפליקציית Claude לשולחן העבודה","Default for all sites":"ברירת מחדל לכל האתרים","Choose whether Claude works on all sites by default":"בחר אם Claude פועל בכל האתרים כברירת מחדל","Allow all sites":"אפשר את כל האתרים","Block all sites":"חסום את כל האתרים","Claude works everywhere except sites you block below":"Claude פועל בכל מקום מלבד אתרים שתחסום למטה","Add websites":"הוסף אתרים","Blocked sites":"אתרים חסומים","Claude cannot be used on these sites":"אי אפשר להשתמש ב-Claude באתרים האלה","Domain":"דומיין","No sites added yet.":"עדיין לא נוספו אתרים.","5-hour limit":"מגבלת 5 שעות","Starts with your first message":"מתחיל עם ההודעה הראשונה שלך","Weekly":"שבועי","Yours":"שלך","Edit sidebar…":"ערוך סרגל צד…"};
},
"dictionary/menu.json": function (module, exports, __dirname, __filename) {
module.exports = {"File":"קובץ","Edit":"עריכה","View":"תצוגה","Window":"חלון","Help":"עזרה","Go":"מעבר","History":"היסטוריה","Developer":"מפתחים","Format":"עיצוב","Tools":"כלים","Speech":"דיבור","Services":"שירותים","About":"אודות","About Claude":"אודות Claude","Check for Updates…":"בדוק אם יש עדכונים…","Check for Updates...":"בדוק אם יש עדכונים…","Check for updates":"בדוק אם יש עדכונים","Install Update":"התקן עדכון","Install Update…":"התקן עדכון…","Restart to Update":"הפעל מחדש כדי לעדכן","Preferences":"העדפות","Preferences…":"העדפות…","Settings":"הגדרות","Settings…":"הגדרות…","Hide Claude":"הסתר את Claude","Hide Others":"הסתר אחרים","Show All":"הצג הכול","Quit":"יציאה","Quit Claude":"צא מ-Claude","Exit":"יציאה","New":"חדש","New Chat":"צ'אט חדש","New chat":"צ'אט חדש","New Window":"חלון חדש","New Session":"סשן חדש","New Project":"פרויקט חדש","New Tab":"לשונית חדשה","Open":"פתח","Open…":"פתח…","Open Recent":"פתח אחרונים","Close":"סגור","Close Window":"סגור חלון","Close Tab":"סגור לשונית","Save":"שמור","Save As…":"שמור בשם…","Print":"הדפס","Print…":"הדפס…","Undo":"בטל","Redo":"בצע שוב","Cut":"גזור","Copy":"העתק","Paste":"הדבק","Paste and Match Style":"הדבק והתאם סגנון","Delete":"מחק","Select All":"בחר הכול","Find":"חיפוש","Find…":"חיפוש…","Find Next":"חפש הבא","Find Previous":"חפש הקודם","Use Selection for Find":"השתמש בבחירה לחיפוש","Start Speaking":"התחל הקראה","Stop Speaking":"עצור הקראה","Emoji & Symbols":"אמוג'י וסמלים","Start Dictation…":"התחל הכתבה…","Reload":"טען מחדש","Force Reload":"טען מחדש בכוח","Toggle Developer Tools":"הצג/הסתר כלי מפתחים","Toggle DevTools":"הצג/הסתר כלי מפתחים","Developer Tools":"כלי מפתחים","Open Developer Tools":"פתח כלי מפתחים","Actual Size":"גודל מקורי","Reset Zoom":"אפס זום","Zoom In":"הגדל","Zoom Out":"הקטן","Toggle Full Screen":"הצג/הסתר מסך מלא","Enter Full Screen":"היכנס למסך מלא","Exit Full Screen":"צא ממסך מלא","Toggle Sidebar":"הצג/הסתר סרגל צד","Show Sidebar":"הצג סרגל צד","Hide Sidebar":"הסתר סרגל צד","Toggle Menu Bar":"הצג/הסתר שורת תפריטים","Always on Top":"תמיד מעל","Back":"אחורה","Forward":"קדימה","Home":"בית","Minimize":"מזער","Zoom":"זום","Maximize":"הגדל חלון","Restore":"שחזר","Bring All to Front":"הבא הכול לחזית","Move to Trash":"העבר לפח","Select Next Tab":"בחר לשונית הבאה","Select Previous Tab":"בחר לשונית קודמת","Show Main Window":"הצג את החלון הראשי","Show Claude":"הצג את Claude","Open Claude":"פתח את Claude","Show/Hide Claude":"הצג/הסתר את Claude","Hide":"הסתר","Show":"הצג","Quick Entry":"הזנה מהירה","Documentation":"תיעוד","Learn More":"למידע נוסף","Learn more":"למידע נוסף","Help Center":"מרכז עזרה","Support":"תמיכה","Contact Support":"פנה לתמיכה","Report an Issue":"דווח על בעיה","Report an Issue…":"דווח על בעיה…","Send Feedback":"שלח משוב","Send Feedback…":"שלח משוב…","Keyboard Shortcuts":"קיצורי מקלדת","Release Notes":"הערות גרסה","Privacy Policy":"מדיניות פרטיות","Terms of Service":"תנאי שימוש","Show Logs in Finder":"הצג יומנים ב-Finder","Show Logs in File Explorer":"הצג יומנים ב-File Explorer","Show Logs":"הצג יומנים","Open Logs Folder":"פתח את תיקיית היומנים","Open Config Folder":"פתח את תיקיית ההגדרות","Open App Config File…":"פתח את קובץ ההגדרות של האפליקציה…","Open MCP Log File…":"פתח את קובץ היומן של MCP…","Open MCP Log File":"פתח את קובץ היומן של MCP","Reload MCP Configuration":"טען מחדש את הגדרות MCP","Enable Developer Mode":"הפעל מצב מפתחים","Disable Developer Mode":"השבת מצב מפתחים","Developer Mode":"מצב מפתחים","Open Developer Settings":"פתח הגדרות מפתחים","Troubleshooting":"פתרון בעיות","Clear Cache and Restart":"נקה מטמון והפעל מחדש","Reset Window Position":"אפס מיקום חלון","Toggle Inspector":"הצג/הסתר Inspector","Sign Out":"התנתקות","Sign Out…":"התנתקות…","Sign In":"התחברות","Log Out":"התנתקות","Log In":"התחברות","Account":"חשבון","Manage Account":"נהל חשבון","Upgrade":"שדרג","Upgrade Plan":"שדרג תוכנית","Toggle Light/Dark Mode":"החלף מצב בהיר/כהה","Theme":"ערכת נושא","Light":"בהיר","Dark":"כהה","System":"מערכת","Check Spelling":"בדוק איות","Spelling and Grammar":"איות ודקדוק","Look Up":"חפש במילון","Search with Google":"חפש ב-Google","Copy Link":"העתק קישור","Copy Link Address":"העתק כתובת קישור","Open Link in Browser":"פתח קישור בדפדפן","Open Link":"פתח קישור","Copy Image":"העתק תמונה","Save Image As…":"שמור תמונה בשם…","Copy Image Address":"העתק כתובת תמונה","Inspect":"בדוק","Inspect Element":"בדוק אלמנט","Rename":"שנה שם","Rename…":"שנה שם…","Star":"סמן בכוכב","Unstar":"הסר כוכב","Archive":"העבר לארכיון","Share":"שתף","Duplicate":"שכפל","Pin":"הצמד","Unpin":"בטל הצמדה","Mark as Read":"סמן כנקרא","Reveal in Finder":"הצג ב-Finder","Reveal in File Explorer":"הצג ב-File Explorer","Show in Folder":"הצג בתיקייה","Services Preferences…":"העדפות שירותים…","Dock Menu":"תפריט Dock","Open at Login":"פתח בעת כניסה למערכת","Launch at Login":"הפעל בעת כניסה למערכת","Launch at Startup":"הפעל בעת הפעלת המחשב","Start Claude at Login":"הפעל את Claude בעת כניסה למערכת","Cancel":"ביטול","OK":"אישור","Yes":"כן","No":"לא","Retry":"נסה שוב","Don't Save":"אל תשמור","Don't Quit":"אל תצא","Restart":"הפעל מחדש","Restart Now":"הפעל מחדש עכשיו","Later":"מאוחר יותר","Remind Me Later":"הזכר לי מאוחר יותר","Not Now":"לא עכשיו","Update Now":"עדכן עכשיו","Install":"התקן","Install Now":"התקן עכשיו","Download":"הורד","Continue":"המשך","Allow":"אפשר","Deny":"דחה","Open Settings":"פתח הגדרות","Open System Settings":"פתח את הגדרות המערכת","Open System Preferences":"פתח את העדפות המערכת","Select":"בחר","Choose":"בחר","Choose a File":"בחר קובץ","Choose a Folder":"בחר תיקייה","Open File":"פתח קובץ","Open Folder":"פתח תיקייה","Select Folder":"בחר תיקייה","Select File":"בחר קובץ","Save File":"שמור קובץ","Export":"ייצוא","Export…":"ייצוא…","Import":"ייבוא","Import…":"ייבוא…","Error":"שגיאה","Warning":"אזהרה","Information":"מידע","Confirm":"אישור","Are you sure?":"האם אתה בטוח?","Are you sure you want to quit?":"האם אתה בטוח שברצונך לצאת?","Quit Claude?":"לצאת מ-Claude?","Do you want to quit Claude?":"האם לצאת מ-Claude?","Claude is currently working. Quitting now will stop the current task.":"Claude עובד כרגע. יציאה תעצור את המשימה הנוכחית.","An update is available":"קיים עדכון","An update is available.":"קיים עדכון.","A new version of Claude is available.":"גרסה חדשה של Claude זמינה.","A new version of Claude is ready to install.":"גרסה חדשה של Claude מוכנה להתקנה.","Restart Claude to apply the update.":"הפעל מחדש את Claude כדי להחיל את העדכון.","Restart Claude to finish installing the update.":"הפעל מחדש את Claude כדי לסיים את התקנת העדכון.","You're up to date":"הכול מעודכן","Claude is up to date.":"Claude מעודכן.","You're using the latest version.":"אתה משתמש בגרסה האחרונה.","Failed to check for updates":"בדיקת העדכונים נכשלה","Update failed":"העדכון נכשל","Something went wrong":"משהו השתבש","Something went wrong.":"משהו השתבש.","An unexpected error occurred":"אירעה שגיאה לא צפויה","An unexpected error occurred.":"אירעה שגיאה לא צפויה.","Claude encountered an error":"Claude נתקל בשגיאה","Claude has crashed":"Claude קרס","Claude quit unexpectedly":"Claude נסגר באופן בלתי צפוי","Claude is not responding":"Claude אינו מגיב","Wait":"המתן","Reload Window":"טען חלון מחדש","Failed to load":"הטעינה נכשלה","Failed to load page":"טעינת הדף נכשלה","Could not connect":"לא ניתן להתחבר","No internet connection":"אין חיבור לאינטרנט","You are offline":"אתה במצב לא מקוון","Check your internet connection and try again.":"בדוק את חיבור האינטרנט ונסה שוב.","Permission Required":"נדרשת הרשאה","Claude needs permission to access this folder.":"Claude צריך הרשאה לגשת לתיקייה זו.","Claude needs permission to control your computer.":"Claude צריך הרשאה לשלוט במחשב שלך.","Claude needs accessibility permissions":"Claude צריך הרשאות נגישות","Claude needs screen recording permission":"Claude צריך הרשאת הקלטת מסך","Grant Access":"הענק גישה","Notifications":"התראות","Claude":"Claude","Claude Desktop":"Claude Desktop","Claude is running":"Claude פועל","Claude is ready":"Claude מוכן","Open Claude Desktop":"פתח את Claude Desktop","Quit Claude Desktop":"צא מ-Claude Desktop","Task completed":"המשימה הושלמה","Claude finished":"Claude סיים","Claude needs your input":"Claude צריך את הקלט שלך","Claude needs your permission":"Claude צריך את ההרשאה שלך","New message":"הודעה חדשה","Show in Menu Bar":"הצג בשורת התפריטים"};
},
"dictionary/he.js": function (module, exports, __dirname, __filename) {
'use strict';
// Hebrew grammar helpers used by dictionary patterns.

const num = (s) => Number(String(s).replace(/,/g, ''));

// plural(3, 'קובץ אחד', 'קבצים', 'שני קבצים') -> '3 קבצים'
function plural(n, one, many, two) {
  const shown = String(n);
  const value = typeof n === 'number' ? n : num(n);
  if (value === 1) return one;
  if (value === 2 && two) return two;
  return `${shown} ${many}`;
}

// Relative time: "לפני שעה", "לפני שעתיים", "לפני 5 שעות"
const UNITS = {
  second: ['שנייה', 'שתי שניות', 'שניות'],
  minute: ['דקה', 'שתי דקות', 'דקות'],
  hour: ['שעה', 'שעתיים', 'שעות'],
  day: ['יום', 'יומיים', 'ימים'],
  week: ['שבוע', 'שבועיים', 'שבועות'],
  month: ['חודש', 'חודשיים', 'חודשים'],
  year: ['שנה', 'שנתיים', 'שנים'],
};

function unitPhrase(unit, n) {
  const [one, two, many] = UNITS[unit];
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${many}`;
}

const UNIT_ALIASES = {
  s: 'second',
  sec: 'second',
  secs: 'second',
  second: 'second',
  seconds: 'second',
  m: 'minute',
  min: 'minute',
  mins: 'minute',
  minute: 'minute',
  minutes: 'minute',
  h: 'hour',
  hr: 'hour',
  hrs: 'hour',
  hour: 'hour',
  hours: 'hour',
  d: 'day',
  day: 'day',
  days: 'day',
  w: 'week',
  wk: 'week',
  wks: 'week',
  week: 'week',
  weeks: 'week',
  mo: 'month',
  mos: 'month',
  month: 'month',
  months: 'month',
  y: 'year',
  yr: 'year',
  yrs: 'year',
  year: 'year',
  years: 'year',
};

function unitOf(word) {
  return UNIT_ALIASES[String(word).toLowerCase()];
}

function ago(n, word) {
  const u = unitOf(word);
  if (!u) return null;
  return `לפני ${unitPhrase(u, num(n))}`;
}

function inFuture(n, word) {
  const u = unitOf(word);
  if (!u) return null;
  const nn = num(n);
  // "בעוד שעה", "בעוד שעתיים", "בעוד 5 שעות"
  return `בעוד ${unitPhrase(u, nn)}`;
}

// "12s", "1m 5s", "2h 3m" -> "12 שנ׳", "1 דק׳ 5 שנ׳", ...
const SHORT = { s: 'שנ׳', m: 'דק׳', h: 'שע׳', d: 'ימים' };
function duration(text) {
  const parts = String(text).trim().split(/\s+/);
  const out = [];
  for (const p of parts) {
    const m = /^(\d+(?:\.\d+)?)(s|m|h|d)$/.exec(p);
    if (!m) return null;
    out.push(`${m[1]} ${SHORT[m[2]]}`);
  }
  return out.join(' ');
}

const MONTHS = {
  jan: 'ינו׳',
  feb: 'פבר׳',
  mar: 'מרץ',
  apr: 'אפר׳',
  may: 'מאי',
  jun: 'יוני',
  jul: 'יולי',
  aug: 'אוג׳',
  sep: 'ספט׳',
  oct: 'אוק׳',
  nov: 'נוב׳',
  dec: 'דצמ׳',
};

function month(name) {
  return MONTHS[String(name).slice(0, 3).toLowerCase()] || null;
}

module.exports = { plural, ago, inFuture, duration, month, unitPhrase, unitOf, num, MONTHS, UNITS };

},
"dictionary/patterns-web.js": function (module, exports, __dirname, __filename) {
'use strict';
// More pattern rules for the claude.ai web interface: greetings, usage limits and renewal dates,
// prices, counts of more kinds of things. They are tried after patterns.js (the first rule that
// returns a string wins); a rule that returns null lets the next one try.
const he = __r("dictionary/he.js");

const N = '(\\d[\\d,]*)';
const MONTH = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
const DAY = '(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*';
const CLOCK = '(\\d{1,2})(?::(\\d{2}))? ?(AM|PM|am|pm)';
const P = [];

function rule(re, fn) {
  P.push({ re, fn });
}

// ---- time and dates ----
const WEEKDAY = { mon: 'שני', tue: 'שלישי', wed: 'רביעי', thu: 'חמישי', fri: 'שישי', sun: 'ראשון' };
const dayName = (w) => (w.slice(0, 3).toLowerCase() === 'sat' ? 'שבת' : `יום ${WEEKDAY[w.slice(0, 3).toLowerCase()]}`);
const clock = (h, m, ap) => `${Number(h)}:${m || '00'} ${/a/i.test(ap) ? 'לפנה״צ' : 'אחה״צ'}`;
const byDay = (name) => (name === 'שבת' ? 'בשבת' : `ב${name}`);

// "in 3 hr 20 min" -> "בעוד 3 שעות ו-20 דקות"
function relative(text) {
  const re = /(\d+) ?(days?|d|hours?|hrs?|h|minutes?|mins?|m)\b/gi;
  const parts = [];
  for (const m of text.matchAll(re)) parts.push(he.unitPhrase(he.unitOf(m[2]), Number(m[1])));
  // nothing else (but "and", commas and spaces) may be in the text
  if (!parts.length || text.replace(re, '').replace(/\band\b/gi, '').replace(/[\s,]/g, '')) return null;
  return `בעוד ${parts.join(' ו-')}`;
}

// "Monday, 6:30 AM GMT+3": a time zone at the end is kept as it is
const TZ = '(?:GMT|UTC)(?:[+-]\\d{1,2}(?::\\d{2})?)?';
function when(raw) {
  const s = String(raw).trim();
  const m = new RegExp(`^(.+?),? (${TZ})$`).exec(s);
  if (!m) return whenCore(s);
  const w = whenCore(m[1]);
  return w ? { plain: `${w.plain} ${m[2]}`, prep: `${w.prep} ${m[2]}`, rel: w.rel } : null;
}

// A point in time, as { plain, prep } ("3:00 אחה״צ" / "ב-3:00 אחה״צ"), or null.
function whenCore(raw) {
  const s = String(raw).trim();
  let m;
  if ((m = /^in (.+)$/i.exec(s))) {
    const rel = relative(m[1]);
    return rel ? { plain: rel, prep: rel, rel: true } : null;
  }
  const t = s.replace(/^(on|at) /i, '');
  if ((m = new RegExp(`^${CLOCK}$`).exec(t))) {
    const c = clock(m[1], m[2], m[3]);
    return { plain: c, prep: `ב-${c}` };
  }
  if ((m = new RegExp(`^(today|tomorrow|yesterday)(?: at ${CLOCK})?$`, 'i').exec(t))) {
    const d = { today: 'היום', tomorrow: 'מחר', yesterday: 'אתמול' }[m[1].toLowerCase()];
    const text = m[2] ? `${d} ב-${clock(m[2], m[3], m[4])}` : d;
    return { plain: text, prep: text };
  }
  if ((m = new RegExp(`^${DAY},? (?:at )?${CLOCK}$`, 'i').exec(t))) {
    const name = dayName(m[1]);
    const c = clock(m[2], m[3], m[4]);
    return { plain: `${name} ב-${c}`, prep: `${byDay(name)} ב-${c}` };
  }
  if ((m = new RegExp(`^${DAY}$`, 'i').exec(t))) {
    const name = dayName(m[1]);
    return { plain: name, prep: byDay(name) };
  }
  // "Thu, Jan 8, 2026 at 3:45 PM", "January 5, 2026", "Jan 5"
  if ((m = new RegExp(`^(?:${DAY},? )?${MONTH} (\\d{1,2})(?:,? (\\d{4}))?(?:,? (?:at )?${CLOCK})?$`, 'i').exec(t))) {
    const mon = he.month(m[2]);
    if (!mon) return null;
    let text = `${m[3]} ${mon}${m[4] ? ' ' + m[4] : ''}`;
    if (m[1]) text = `${dayName(m[1])}, ${text}`;
    if (m[5]) text += ` ב-${clock(m[5], m[6], m[7])}`;
    return { plain: text, prep: `ב-${text}` };
  }
  if ((m = new RegExp(`^(\\d{1,2}) ${MONTH}(?: (\\d{4}))?$`, 'i').exec(t))) {
    const mon = he.month(m[2]);
    if (!mon) return null;
    const text = `${m[1]} ${mon}${m[3] ? ' ' + m[3] : ''}`;
    return { plain: text, prep: `ב-${text}` };
  }
  if ((m = new RegExp(`^${MONTH} (\\d{4})$`, 'i').exec(t))) {
    const mon = he.month(m[1]);
    if (!mon) return null;
    return { plain: `${mon} ${m[2]}`, prep: `ב${mon} ${m[2]}` };
  }
  return null;
}

// "Resets Thu 9:00 AM", "Resets in 3 hr 20 min", "Renews on Jan 5, 2026", "Next billing date: Jan 5, 2026"
const VERBS = {
  resets: 'מתאפס',
  reset: 'מתאפס',
  renews: 'מתחדש',
  'plan renews': 'התוכנית מתחדשת',
  'subscription renews': 'המנוי מתחדש',
  expires: 'פג תוקף',
  starts: 'מתחיל',
  ends: 'מסתיים',
  'trial ends': 'תקופת הניסיון מסתיימת',
  available: 'זמין',
};
const LABELS = {
  'next billing date': 'מועד החיוב הבא',
  'billing date': 'מועד החיוב',
  'renewal date': 'מועד החידוש',
  'next payment': 'התשלום הבא',
  'valid until': 'בתוקף עד',
  'expiration date': 'תאריך תפוגה',
  'member since': 'חבר מאז',
  'last updated': 'עודכן לאחרונה',
  'last synced': 'סונכרן לאחרונה',
  'last used': 'שימוש אחרון',
  'last active': 'פעיל לאחרונה',
  'last seen': 'נצפה לאחרונה',
  'last opened': 'נפתח לאחרונה',
  'last run': 'הרצה אחרונה',
};
rule(new RegExp(`^(${Object.keys(VERBS).join('|')}) (.+)$`, 'i'), (m) => {
  const w = when(m[2]);
  return w ? `${VERBS[m[1].toLowerCase()]} ${w.prep}` : null;
});
rule(new RegExp(`^(${Object.keys(LABELS).join('|')})(:)? (.+)$`, 'i'), (m, tr) => {
  const label = LABELS[m[1].toLowerCase()];
  const w = when(m[3]);
  if (w) return `${label}${m[2] ? ':' : ''} ${w.plain}`;
  // "Last used 3 days ago", "Last updated just now"
  const rest = tr(m[3]);
  return rest === null ? null : `${label}${m[2] ? ':' : ''} ${rest}`;
});
rule(/^(Until|Through) (.+)$/i, (m) => {
  const w = when(m[2]);
  return w && !w.rel ? `עד ${w.plain}` : null;
});
rule(new RegExp(`^${CLOCK}$`), (m) => clock(m[1], m[2], m[3]));
rule(new RegExp(`^(?:(?:on )?${DAY},? )?${MONTH} (\\d{1,2})(?:,? (\\d{4}))?,? (?:at )?${CLOCK}$`, 'i'), (m) => {
  const w = when(m[0]);
  return w ? w.plain : null;
});
rule(new RegExp(`^(today|tomorrow|yesterday) at ${CLOCK}$`, 'i'), (m) => {
  const w = when(m[0]);
  return w ? w.plain : null;
});
rule(new RegExp(`^${DAY},? (?:at )?${CLOCK}$`, 'i'), (m) => {
  const w = when(m[0]);
  return w ? w.plain : null;
});
rule(new RegExp(`^${MONTH} (\\d{4})$`, 'i'), (m) => {
  const w = when(m[0]);
  return w ? w.plain : null;
});
// "Limit hit. You can send new messages when your week resets Monday, 6:30 AM GMT+3."
rule(/^Limit hit\. You can send new messages when your (week|session) resets (.+?)(\.?)$/i, (m) => {
  const w = when(m[2]);
  return w ? `הגעת למגבלה. תוכל לשלוח הודעות חדשות כשה${m[1].toLowerCase() === 'week' ? 'שבוע' : 'סשן'} שלך יתאפס ${w.prep}${m[3]}` : null;
});
// "Expires 8:15 PM GMT+1, December 2", "Expires 03/2031" (a card)
rule(new RegExp(`^Expires ${CLOCK}(?: (${TZ}))?, ${MONTH} (\\d{1,2})(?:, (\\d{4}))?$`, 'i'), (m) => {
  const mon = he.month(m[5]);
  if (!mon) return null;
  return `פג תוקף ב-${m[6]} ${mon}${m[7] ? ' ' + m[7] : ''} ב-${clock(m[1], m[2], m[3])}${m[4] ? ' ' + m[4] : ''}`;
});
rule(/^Expires (\d{1,2})\/(\d{2,4})$/i, (m) => `בתוקף עד ${m[1]}/${m[2]}`);
// "Your subscription will auto renew on Jan 5, 2027."
rule(/^Your (subscription|plan) will (auto[- ]?)?renew on (.+?)(\.?)$/i, (m) => {
  const w = when(m[3]);
  if (!w) return null;
  const sub = m[1].toLowerCase() === 'plan';
  return `${sub ? 'התוכנית שלך תתחדש' : 'המנוי שלך יתחדש'}${m[2] ? ' אוטומטית' : ''} ${w.prep}${m[4]}`;
});
rule(/^Version (\d+) of (\d+)$/i, (m) => `גרסה ${m[1]} מתוך ${m[2]}`);
rule(/^Version (\d+)$/i, (m) => `גרסה ${m[1]}`);
rule(/^v(\d+)$/, (m) => `גרסה ${m[1]}`);

// ---- greetings: "Evening, Dana", "Happy Tuesday, Dana", "How's it going, Dana?" ----
const NAME = '(\\S+(?: \\S+)?)';
const GREETING = {
  morning: 'בוקר טוב',
  afternoon: 'צהריים טובים',
  evening: 'ערב טוב',
  'hey there': 'היי',
  'hi there': 'היי',
  'hello there': 'שלום',
  howdy: 'היי',
  greetings: 'ברכות',
  'good to see you': 'טוב לראות אותך',
  'nice to see you': 'נעים לראות אותך',
  "how's it going": 'מה שלומך',
  'how are you': 'מה שלומך',
  "what's new": 'מה חדש',
  "what's up": 'מה קורה',
  'hello again': 'שלום שוב',
  'welcome back': 'ברוך שובך',
  'back at it': 'חזרת לעבודה',
};
const GREETING_RE = Object.keys(GREETING).join('|').replace(/'/g, "['’]");
rule(new RegExp(`^(${GREETING_RE}), ${NAME}([!?.]?)$`, 'i'), (m) => {
  const g = GREETING[m[1].toLowerCase().replace('’', "'")];
  return g ? `${g}, ${m[2]}${m[3] === '?' ? '?' : ''}` : null;
});
rule(new RegExp(`^Happy ${DAY}, ${NAME}[!.]?$`, 'i'), (m) => {
  const name = dayName(m[1]);
  return name === 'שבת' ? `שבת שלום, ${m[2]}` : `${name} שמח, ${m[2]}`;
});
rule(new RegExp(`^Happy ${DAY}[!.]?$`, 'i'), (m) => {
  const name = dayName(m[1]);
  return name === 'שבת' ? 'שבת שלום' : `${name} שמח`;
});

// ---- more things to count ----
// [singular, plural, "one", "many", "two"]
const NOUNS = [
  ['model', 'models', 'מודל אחד', 'מודלים', 'שני מודלים'],
  ['document', 'documents', 'מסמך אחד', 'מסמכים', 'שני מסמכים'],
  ['doc', 'docs', 'מסמך אחד', 'מסמכים', 'שני מסמכים'],
  ['version', 'versions', 'גרסה אחת', 'גרסאות', 'שתי גרסאות'],
  ['person', 'people', 'אדם אחד', 'אנשים', 'שני אנשים'],
  ['attachment', 'attachments', 'קובץ מצורף אחד', 'קבצים מצורפים', 'שני קבצים מצורפים'],
  ['link', 'links', 'קישור אחד', 'קישורים', 'שני קישורים'],
  ['tab', 'tabs', 'לשונית אחת', 'לשוניות', 'שתי לשוניות'],
  ['step', 'steps', 'שלב אחד', 'שלבים', 'שני שלבים'],
  ['device', 'devices', 'מכשיר אחד', 'מכשירים', 'שני מכשירים'],
  ['seat', 'seats', 'מושב אחד', 'מושבים', 'שני מושבים'],
  ['workspace', 'workspaces', 'סביבת עבודה אחת', 'סביבות עבודה', 'שתי סביבות עבודה'],
  ['organization', 'organizations', 'ארגון אחד', 'ארגונים', 'שני ארגונים'],
  ['invite', 'invites', 'הזמנה אחת', 'הזמנות', 'שתי הזמנות'],
  ['invitation', 'invitations', 'הזמנה אחת', 'הזמנות', 'שתי הזמנות'],
  ['request', 'requests', 'בקשה אחת', 'בקשות', 'שתי בקשות'],
  ['template', 'templates', 'תבנית אחת', 'תבניות', 'שתי תבניות'],
  ['prompt', 'prompts', 'פרומפט אחד', 'פרומפטים', 'שני פרומפטים'],
  ['style', 'styles', 'סגנון אחד', 'סגנונות', 'שני סגנונות'],
  ['memory', 'memories', 'זיכרון אחד', 'זיכרונות', 'שני זיכרונות'],
  ['note', 'notes', 'הערה אחת', 'הערות', 'שתי הערות'],
  ['word', 'words', 'מילה אחת', 'מילים', 'שתי מילים'],
  ['character', 'characters', 'תו אחד', 'תווים', 'שני תווים'],
  ['reply', 'replies', 'תגובה אחת', 'תגובות', 'שתי תגובות'],
  ['view', 'views', 'צפייה אחת', 'צפיות', 'שתי צפיות'],
  ['key', 'keys', 'מפתח אחד', 'מפתחות', 'שני מפתחות'],
  ['credit', 'credits', 'קרדיט אחד', 'קרדיטים', 'שני קרדיטים'],
  ['citation', 'citations', 'ציטוט אחד', 'ציטוטים', 'שני ציטוטים'],
  ['app', 'apps', 'אפליקציה אחת', 'אפליקציות', 'שתי אפליקציות'],
  ['extension', 'extensions', 'תוסף אחד', 'תוספים', 'שני תוספים'],
  ['integration', 'integrations', 'אינטגרציה אחת', 'אינטגרציות', 'שתי אינטגרציות'],
  ['entry', 'entries', 'רשומה אחת', 'רשומות', 'שתי רשומות'],
  ['category', 'categories', 'קטגוריה אחת', 'קטגוריות', 'שתי קטגוריות'],
  ['collaborator', 'collaborators', 'משתף פעולה אחד', 'משתפי פעולה', 'שני משתפי פעולה'],
  ['day', 'days', 'יום אחד', 'ימים', 'יומיים'],
  ['hour', 'hours', 'שעה אחת', 'שעות', 'שעתיים'],
  ['minute', 'minutes', 'דקה אחת', 'דקות', 'שתי דקות'],
  ['week', 'weeks', 'שבוע אחד', 'שבועות', 'שבועיים'],
  ['month', 'months', 'חודש אחד', 'חודשים', 'חודשיים'],
  ['year', 'years', 'שנה אחת', 'שנים', 'שנתיים'],
  // repeated here for the verb forms below
  ['chat', 'chats', "צ'אט אחד", "צ'אטים", "שני צ'אטים"],
  ['conversation', 'conversations', 'שיחה אחת', 'שיחות', 'שתי שיחות'],
  ['project', 'projects', 'פרויקט אחד', 'פרויקטים', 'שני פרויקטים'],
  ['file', 'files', 'קובץ אחד', 'קבצים', 'שני קבצים'],
  ['artifact', 'artifacts', 'ארטיפקט אחד', 'ארטיפקטים', 'שני ארטיפקטים'],
  ['message', 'messages', 'הודעה אחת', 'הודעות', 'שתי הודעות'],
  ['item', 'items', 'פריט אחד', 'פריטים', 'שני פריטים'],
  ['connector', 'connectors', 'מחבר אחד', 'מחברים', 'שני מחברים'],
];
const feminine = (one) => /אחת$/.test(one);
for (const [s, p, one, many, two] of NOUNS) {
  const names = `(?:${s}|${p})`;
  rule(new RegExp(`^${N} ${names}$`, 'i'), (m) => he.plural(m[1], one, many, two));
  rule(new RegExp(`^${N} ${names} selected$`, 'i'), (m) => (he.num(m[1]) === 1 ? `${one} ${feminine(one) ? 'נבחרה' : 'נבחר'}` : `${he.plural(m[1], one, many, two)} נבחרו`));
  for (const [en, he_] of [
    ['Delete', 'מחק'],
    ['Remove', 'הסר'],
    ['Add', 'הוסף'],
    ['Export', 'ייצא'],
    ['Archive', 'העבר לארכיון'],
    ['Download', 'הורד'],
    ['Upload', 'העלה'],
  ]) {
    rule(new RegExp(`^${en} ${N} ${names}$`, 'i'), (m) => `${he_} ${he.plural(m[1], one, many, two)}`);
  }
}

// ---- usage and limits ----
const timeOrNothing = (t) => {
  const w = t ? when(t) : null;
  return w;
};
rule(new RegExp(`^(You have )?${N} (?:messages?|prompts?|chats?) (?:remaining|left)(?: (?:until|before) (.+))?$`, 'i'), (m) => {
  const n = he.num(m[2]);
  const count = n === 1 ? 'הודעה אחת' : `${m[2]} הודעות`;
  const w = timeOrNothing(m[3]);
  if (m[3] && !w) return null;
  const verb = m[1] ? (n === 1 ? 'נותרה לך' : 'נותרו לך') : n === 1 ? 'נותרה' : 'נותרו';
  return `${verb} ${count}${w ? ` עד ${w.plain}` : ''}`;
});
rule(new RegExp(`^(?:You(?:'|’)ve used |Used )${N}%(?: of your (?:limit|usage|plan))?$`, 'i'), (m) => `השתמשת ב-${m[1]}%`);
rule(new RegExp(`^${N}% of (?:the )?(?:project )?(?:knowledge )?capacity(?: used)?$`, 'i'), (m) => `${m[1]}% מהקיבולת בשימוש`);
rule(new RegExp(`^Using ${N}% of (?:the )?(?:project )?(?:knowledge )?capacity$`, 'i'), (m) => `${m[1]}% מהקיבולת בשימוש`);
rule(new RegExp(`^${N}% used$`, 'i'), (m) => `${m[1]}% בשימוש`);

// ---- credits and amounts ("$7 left of $50", "$1.50 of $20 this month", "Up to 30% off") ----
const MONEY = '(US\\$|\\$|€|£|₪)\\s?(\\d[\\d,.]*)';
// the same split over two elements: "$7 left" and "of $50"
rule(new RegExp(`^${MONEY} left$`), (m) => `נותרו ${m[1]}${m[2]}`);
rule(new RegExp(`^of ${MONEY}$`), (m) => `מתוך ${m[1]}${m[2]}`);
// "Plan usage limits · Pro", "Weekly · all models"
rule(/^(Plan usage limits|Weekly|Daily|Monthly) · (.+)$/, (m, tr) => {
  const head = tr(m[1]);
  if (head === null) return null;
  let tail = tr(m[2]);
  if (tail === null) {
    if (!/^(Pro|Max|Free|Team|Enterprise|Plus)$/.test(m[2])) return null; // a plan name stays as it is
    tail = m[2];
  }
  return `${head} · ${tail}`;
});
rule(new RegExp(`^${MONEY} left of ${MONEY}$`), (m) => `נותרו ${m[1]}${m[2]} מתוך ${m[3]}${m[4]}`);
rule(new RegExp(`^${MONEY} of ${MONEY} this month( ·)?$`), (m) => `${m[1]}${m[2]} מתוך ${m[3]}${m[4]} החודש${m[5] || ''}`);
rule(new RegExp(`^${MONEY} of ${MONEY} this month · (.+)$`), (m, tr) => {
  const rest = tr(m[5]);
  return rest === null ? null : `${m[1]}${m[2]} מתוך ${m[3]}${m[4]} החודש · ${rest}`;
});
rule(/^(.+) · Up to (\d+)% off$/i, (m, tr) => {
  const base = tr(m[1]);
  return base === null ? null : `${base} · הנחה של עד ${m[2]}%`;
});
rule(/^Up to (\d+)% off$/i, (m) => `הנחה של עד ${m[1]}%`);
rule(new RegExp(`^Showing ${N}[–-]${N} of ${N}$`), (m) => `מציג ${m[1]}–${m[2]} מתוך ${m[3]}`);
rule(/^Default · (.+)$/, (m) => `ברירת מחדל · ${m[1]}`);

// ---- prices: "$20/month", "$200 per year", "$25 per seat / month" ----
const PER = { month: 'לחודש', mo: 'לחודש', year: 'לשנה', yr: 'לשנה', seat: 'למושב', user: 'למשתמש', member: 'לחבר', week: 'לשבוע', day: 'ליום' };
rule(/^(US\$|\$|€|£|₪)\s?(\d[\d,.]*)\s?(?:\/|per )\s?(month|mo|year|yr|seat|user|member|week|day)$/i, (m) => `${m[1]}${m[2]} ${PER[m[3].toLowerCase()]}`);
rule(/^(US\$|\$|€|£|₪)\s?(\d[\d,.]*)\s?(?:\/|per )\s?(seat|user|member)\s?(?:\/|per )?\s?(month|mo|year|yr)$/i, (m) => `${m[1]}${m[2]} ${PER[m[3].toLowerCase()]} ${PER[m[4].toLowerCase()]}`);
rule(/^Save (\d+)%$/i, (m) => `חסוך ${m[1]}%`);
rule(/^Billed (monthly|annually|yearly)$/i, (m) => (/^m/i.test(m[1]) ? 'חיוב חודשי' : 'חיוב שנתי'));

module.exports = P;

},
"dictionary/spinner.json": function (module, exports, __dirname, __filename) {
module.exports = {"Accomplishing":"משלים","Actioning":"מבצע","Actualizing":"מגשים","Baking":"אופה","Booping":"לוחץ על כפתורים","Brewing":"מבשל","Calculating":"מחשב","Cerebrating":"מהרהר","Channelling":"מתעל","Churning":"מערבל","Clauding":"מקלודה","Coalescing":"מתגבש","Cogitating":"מהרהר","Combobulating":"מסדר","Computing":"מחשב","Concocting":"רוקח","Conjuring":"מעלה באוב","Considering":"שוקל","Contemplating":"מתבונן","Cooking":"מבשל","Crafting":"יוצר","Creating":"יוצר","Crunching":"מכתש נתונים","Deciphering":"מפענח","Deliberating":"מתלבט","Determining":"קובע","Discombobulating":"מבלבל","Doing":"עושה","Effecting":"מחולל","Elucidating":"מבהיר","Enchanting":"מקסים","Envisioning":"מדמיין","Finagling":"מתחכם","Flibbertigibbeting":"מפטפט","Forging":"מחשל","Forming":"מעצב","Frolicking":"מדלג","Generating":"מייצר","Germinating":"מנביט","Hatching":"מדגר","Herding":"רועה","Honking":"צופר","Hustling":"ממהר","Ideating":"מגבש רעיונות","Imagining":"מדמיין","Incubating":"מדגיר","Inferring":"מסיק","Manifesting":"מגשים","Marinating":"משרה","Meandering":"משוטט","Moseying":"מטייל","Mulling":"מהרהר","Mustering":"אוסף כוחות","Musing":"מהרהר","Noodling":"מפרמט","Percolating":"מסנן","Perusing":"עובר על החומר","Philosophising":"מתפלסף","Philosophizing":"מתפלסף","Pondering":"מהרהר","Pontificating":"מנאם","Processing":"מעבד","Puttering":"מסתובב","Puzzling":"מפענח חידות","Reticulating":"משזר","Ruminating":"מעלה גרה","Scheming":"זומם","Schlepping":"גורר","Shimmying":"מתנועע","Shucking":"מקלף","Simmering":"מבעבע","Smooshing":"מועך","Spelunking":"חוקר מערות","Spinning":"מסתובב","Stewing":"מתבשל","Sussing":"מבין","Synthesizing":"מסנתז","Thinking":"חושב","Tinkering":"מתקתק","Transmuting":"ממיר","Unfurling":"פורש","Unravelling":"מתיר קשרים","Vibing":"בוחש","Wandering":"מתהלך","Whirring":"מזמזם","Wibbling":"מתנדנד","Wizarding":"מכשף","Working":"עובד","Wrangling":"מרסן","Loading":"טוען","Running":"רץ","Waiting":"ממתין","Searching":"מחפש","Reading":"קורא","Writing":"כותב","Editing":"עורך","Analyzing":"מנתח","Analysing":"מנתח","Compacting":"מכווץ","Connecting":"מתחבר","Reconnecting":"מתחבר מחדש","Saving":"שומר","Updating":"מעדכן","Downloading":"מוריד","Uploading":"מעלה","Installing":"מתקין","Starting":"מתחיל","Stopping":"עוצר","Syncing":"מסנכרן","Sending":"שולח"};
},
"dictionary/patterns.js": function (module, exports, __dirname, __filename) {
'use strict';
// Pattern rules: strings with numbers, names, units and relative dates.
// Each rule: { re, fn(match, translate) } - returning null means "no match".
// They only apply to whole UI strings (anchored), never to free text.
const he = __r("dictionary/he.js");

const N = '(\\d[\\d,]*)';
const P = [];

function rule(re, fn) {
  P.push({ re, fn });
}

// ---- relative / absolute time ----
rule(new RegExp(`^${N} ?(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|s|m|h|d|w|mo|y) ago$`, 'i'), (m) => he.ago(m[1], m[2]));
rule(new RegExp(`^in ${N} ?(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)$`, 'i'), (m) => he.inFuture(m[1], m[2]));
rule(/^(?:an?|one) (second|minute|hour|day|week|month|year) ago$/i, (m) => he.ago(1, m[1]));
rule(/^in (?:an?|one) (second|minute|hour|day|week|month|year)$/i, (m) => he.inFuture(1, m[1]));
rule(/^(Updated|Created|Edited|Last edited|Last updated|Last message|Started|Modified|Opened|Active|Finished|Completed|Ran|Added|Joined|Expires|Renews|Resets|Reset|Posted|Sent|Deleted|Archived) (.+)$/, (m, tr) => {
  const prefix = {
    Updated: 'עודכן',
    Created: 'נוצר',
    Edited: 'נערך',
    'Last edited': 'נערך לאחרונה',
    'Last updated': 'עודכן לאחרונה',
    'Last message': 'הודעה אחרונה',
    Started: 'התחיל',
    Modified: 'שונה',
    Opened: 'נפתח',
    Active: 'פעיל',
    Finished: 'הסתיים',
    Completed: 'הושלם',
    Ran: 'רץ',
    Added: 'נוסף',
    Joined: 'הצטרף',
    Expires: 'פג תוקף',
    Renews: 'מתחדש',
    Resets: 'מתאפס',
    Reset: 'אופס',
    Posted: 'פורסם',
    Sent: 'נשלח',
    Deleted: 'נמחק',
    Archived: 'הועבר לארכיון',
  }[m[1]];
  if (!/(\bago$|^(today|yesterday|just now|now)\b|^(on|at|in) |^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|^\d{1,2}:\d{2})/i.test(m[2])) return null;
  const rest = tr(m[2].replace(/^(on|at) /i, ''));
  if (rest === null) return null;
  return `${prefix} ${rest}`;
});
rule(/^(?:on )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})(?:, (\d{4}))?$/, (m) => `${m[2]} ${he.month(m[1])}${m[3] ? ' ' + m[3] : ''}`);
rule(/^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?(?: (\d{4}))?$/, (m) => `${m[1]} ${he.month(m[2])}${m[3] ? ' ' + m[3] : ''}`);
rule(/^(Thought|Thinking|Worked|Ran|Running|Working) for (.+)$/, (m) => {
  const d = he.duration(m[2]);
  if (!d) return null;
  const verb = { Thought: 'חשב', Thinking: 'חושב', Worked: 'עבד', Ran: 'רץ', Running: 'רץ', Working: 'עובד' }[m[1]];
  return `${verb} במשך ${d}`;
});
rule(new RegExp(`^(Resets|Reset) in ${N} ?(minutes?|mins?|hours?|hrs?|days?|h|m|d)$`, 'i'), (m) => {
  const u = he.unitOf(m[3]);
  return u ? `מתאפס בעוד ${he.unitPhrase(u, he.num(m[2]))}` : null;
});
rule(/^(\d{1,2}):(\d{2}) ?(AM|PM|am|pm)$/, (m) => `${m[1]}:${m[2]} ${/a/i.test(m[3]) ? 'לפנה״צ' : 'אחה״צ'}`);

// ---- counts ----
const NOUNS = [
  ['file', 'files', 'קובץ אחד', 'קבצים', 'שני קבצים'],
  ['chat', 'chats', "צ'אט אחד", "צ'אטים", "שני צ'אטים"],
  ['conversation', 'conversations', 'שיחה אחת', 'שיחות', 'שתי שיחות'],
  ['message', 'messages', 'הודעה אחת', 'הודעות', 'שתי הודעות'],
  ['project', 'projects', 'פרויקט אחד', 'פרויקטים', 'שני פרויקטים'],
  ['session', 'sessions', 'סשן אחד', 'סשנים', 'שני סשנים'],
  ['task', 'tasks', 'משימה אחת', 'משימות', 'שתי משימות'],
  ['item', 'items', 'פריט אחד', 'פריטים', 'שני פריטים'],
  ['result', 'results', 'תוצאה אחת', 'תוצאות', 'שתי תוצאות'],
  ['source', 'sources', 'מקור אחד', 'מקורות', 'שני מקורות'],
  ['token', 'tokens', 'טוקן אחד', 'טוקנים', 'שני טוקנים'],
  ['tool', 'tools', 'כלי אחד', 'כלים', 'שני כלים'],
  ['command', 'commands', 'פקודה אחת', 'פקודות', 'שתי פקודות'],
  ['line', 'lines', 'שורה אחת', 'שורות', 'שתי שורות'],
  ['change', 'changes', 'שינוי אחד', 'שינויים', 'שני שינויים'],
  ['commit', 'commits', 'Commit אחד', 'Commits', 'שני Commits'],
  ['repository', 'repositories', 'ריפו אחד', 'ריפואים', 'שני ריפואים'],
  ['repo', 'repos', 'ריפו אחד', 'ריפואים', 'שני ריפואים'],
  ['branch', 'branches', 'Branch אחד', 'Branches', 'שני Branches'],
  ['connector', 'connectors', 'מחבר אחד', 'מחברים', 'שני מחברים'],
  ['artifact', 'artifacts', 'ארטיפקט אחד', 'ארטיפקטים', 'שני ארטיפקטים'],
  ['image', 'images', 'תמונה אחת', 'תמונות', 'שתי תמונות'],
  ['page', 'pages', 'עמוד אחד', 'עמודים', 'שני עמודים'],
  ['member', 'members', 'חבר אחד', 'חברים', 'שני חברים'],
  ['user', 'users', 'משתמש אחד', 'משתמשים', 'שני משתמשים'],
  ['error', 'errors', 'שגיאה אחת', 'שגיאות', 'שתי שגיאות'],
  ['warning', 'warnings', 'אזהרה אחת', 'אזהרות', 'שתי אזהרות'],
  ['comment', 'comments', 'תגובה אחת', 'תגובות', 'שתי תגובות'],
  ['folder', 'folders', 'תיקייה אחת', 'תיקיות', 'שתי תיקיות'],
  ['agent', 'agents', 'סוכן אחד', 'סוכנים', 'שני סוכנים'],
  ['skill', 'skills', 'Skill אחד', 'Skills', 'שני Skills'],
  ['plugin', 'plugins', 'תוסף אחד', 'תוספים', 'שני תוספים'],
  ['server', 'servers', 'שרת אחד', 'שרתים', 'שני שרתים'],
  ['update', 'updates', 'עדכון אחד', 'עדכונים', 'שני עדכונים'],
  ['match', 'matches', 'התאמה אחת', 'התאמות', 'שתי התאמות'],
];

for (const [s, p, one, many, two] of NOUNS) {
  const re = new RegExp(`^${N} (?:${s}|${p})$`, 'i');
  rule(re, (m) => he.plural(m[1], one, many, two));
}

// "Edited 3 files" -> "נערכו 3 קבצים"; "Edited 1 file" -> "נערך קובץ אחד"
const VERB_COUNTS = [
  ['Edited', 'נערך', 'נערכו'],
  ['Read', 'נקרא', 'נקראו'],
  ['Created', 'נוצר', 'נוצרו'],
  ['Deleted', 'נמחק', 'נמחקו'],
  ['Wrote', 'נכתב', 'נכתבו'],
  ['Changed', 'שונה', 'שונו'],
  ['Updated', 'עודכן', 'עודכנו'],
  ['Added', 'נוסף', 'נוספו'],
  ['Removed', 'הוסר', 'הוסרו'],
  ['Found', 'נמצא', 'נמצאו'],
  ['Selected', 'נבחר', 'נבחרו'],
];
for (const [en, one, many] of VERB_COUNTS) {
  rule(new RegExp(`^${en} ${N} (?:file|files)$`), (m) => (he.num(m[1]) === 1 ? `${one} קובץ אחד` : `${many} ${m[1]} קבצים`));
  rule(new RegExp(`^${N} (?:file|files) ${en.toLowerCase()}$`), (m) => (he.num(m[1]) === 1 ? `קובץ אחד ${one}` : `${m[1]} קבצים ${many}`));
}
rule(new RegExp(`^${N} (?:file|files) changed$`), (m) => (he.num(m[1]) === 1 ? 'קובץ אחד שונה' : `${m[1]} קבצים שונו`));
rule(new RegExp(`^${N} (?:file|files) selected$`), (m) => (he.num(m[1]) === 1 ? 'קובץ אחד נבחר' : `${m[1]} קבצים נבחרו`));
rule(new RegExp(`^${N} selected$`), (m) => (he.num(m[1]) === 1 ? 'אחד נבחר' : `${m[1]} נבחרו`));
rule(new RegExp(`^Used ${N} (?:tool|tools)$`), (m) => (he.num(m[1]) === 1 ? 'השתמש בכלי אחד' : `השתמש ב-${m[1]} כלים`));
rule(new RegExp(`^Ran ${N} (?:command|commands)$`), (m) => (he.num(m[1]) === 1 ? 'הריץ פקודה אחת' : `הריץ ${m[1]} פקודות`));
rule(new RegExp(`^Searched ${N} (?:source|sources|site|sites|result|results)$`), (m) => (he.num(m[1]) === 1 ? 'חיפש במקור אחד' : `חיפש ב-${m[1]} מקורות`));
rule(new RegExp(`^\\+${N}$`), (m) => `+${m[1]}`);
rule(new RegExp(`^\\+${N} more$`), (m) => `+${m[1]} נוספים`);
rule(new RegExp(`^${N} more$`), (m) => `עוד ${m[1]}`);
rule(new RegExp(`^Show ${N} more$`), (m) => `הצג עוד ${m[1]}`);
rule(new RegExp(`^${N} more (?:file|files)$`), (m) => (he.num(m[1]) === 1 ? 'קובץ אחד נוסף' : `${m[1]} קבצים נוספים`));
rule(new RegExp(`^${N} of ${N}$`), (m) => `${m[1]} מתוך ${m[2]}`);
rule(new RegExp(`^Page ${N} of ${N}$`), (m) => `עמוד ${m[1]} מתוך ${m[2]}`);
rule(new RegExp(`^(\\d+)% (?:used|remaining|complete)$`), (m) => `${m[1]}%`);
rule(/^v?(\d+\.\d+(?:\.\d+)?) available$/, (m) => `גרסה ${m[1]} זמינה`);
rule(/^Version (\d+\.\d+(?:\.\d+)?(?:[-+][\w.]+)?)$/, (m) => `גרסה ${m[1]}`);
rule(/^Update to v?(\d+\.\d+(?:\.\d+)?)$/, (m) => `עדכן לגרסה ${m[1]}`);

// ---- names ----
rule(/^(Good morning|Good afternoon|Good evening|Good night|Hello|Hi|Hey|Welcome back|Welcome|Back at it), (\S+(?: \S+)?)$/, (m) => {
  const g = {
    'Good morning': 'בוקר טוב',
    'Good afternoon': 'צהריים טובים',
    'Good evening': 'ערב טוב',
    'Good night': 'לילה טוב',
    Hello: 'שלום',
    Hi: 'היי',
    Hey: 'היי',
    'Welcome back': 'ברוך שובך',
    Welcome: 'ברוך הבא',
    'Back at it': 'חזרת לעבודה',
  }[m[1]];
  if (!g) return null;
  return `${g}, ${m[2]}`;
});
rule(/^(About|Hide|Quit|Services for|Close|Show) (Claude)$/, (m) => {
  const v = { About: 'אודות', Hide: 'הסתר את', Quit: 'צא מ-', 'Services for': 'שירותים עבור', Close: 'סגור את', Show: 'הצג את' }[m[1]];
  return m[1] === 'Quit' ? `${v}${m[2]}` : `${v} ${m[2]}`;
});

// ---- Claude Code spinner: "Cogitating… (12s · ↑ 3.4k tokens · esc to interrupt)" ----
const spinner = __r("dictionary/spinner.json");
rule(/^([A-Z][a-z]+(?:ing|ating)?)(…)(?: ?\((.*)\))?$/, (m, tr) => {
  const verb = spinner[m[1]];
  if (!verb) return null;
  let tail = '';
  if (m[3] !== undefined) {
    const inner = m[3]
      .replace(/esc to interrupt/gi, 'Esc להפסקה')
      .replace(/ctrl\+c to interrupt/gi, 'Ctrl+C להפסקה')
      .replace(/\btokens?\b/g, 'טוקנים')
      .replace(/\bthinking\b/gi, 'חשיבה')
      .replace(/\bthought for\b/gi, 'חשב')
      .replace(/(\d+)s\b/g, '$1 שנ׳')
      .replace(/(\d+)m\b/g, '$1 דק׳');
    tail = ` (${inner})`;
  }
  return `${verb}…${tail}`;
});

module.exports = P;

},
"dictionary/index.js": function (module, exports, __dirname, __filename) {
'use strict';
// Built-in dictionary.
//   exact     English UI string -> Hebrew (all surfaces of the app; later files win)
//   menu      native menu / dialog labels (nouns, e.g. "Edit" -> "עריכה"); wins over exact
//   patterns  strings with numbers, names, dates and relative time (patterns-web.js first, then patterns.js)
const common = __r("dictionary/common.json");
const errors = __r("dictionary/errors.json");
const app = __r("dictionary/claude-app.json");
const code = __r("dictionary/claude-code.json");
const webChat = __r("dictionary/web-chat.json");
const webSettings = __r("dictionary/web-settings.json");
const webLimits = __r("dictionary/web-limits.json");
const appSettings = __r("dictionary/app-settings.json");
const menu = __r("dictionary/menu.json");

const exact = Object.assign({}, common, errors, app, webChat, webSettings, webLimits, appSettings, code);

module.exports = {
  exact,
  menu,
  patterns: __r("dictionary/patterns-web.js").concat(__r("dictionary/patterns.js")),
  // lookup sources, in priority order, for the page and for native menus
  domSource: () => ({ exact, patterns: module.exports.patterns }),
  menuSource: () => ({ exact: menu }),
};

},
"runtime/index.js": function (module, exports, __dirname, __filename) {
'use strict';
// Runtime entry. Injected into every page of the app by the host.
//   window.__HC_CONFIG__ = { layout, translate, learn, customCss, userDictionary, debug }
//   window.__HC__        control surface (setConfig / state / destroy ...)
const win = window;
const VERSION = '0.1.14';

if (win.__HC__ && win.__HC__.version) {
  win.__HC__.setConfig(win.__HC_CONFIG__ || {});
  return;
}

const { createRtl } = __r("runtime/rtl.js");
const { createTranslator } = __r("runtime/translate.js");
const { createLookup } = __r("runtime/lookup.js");
const { createBridge } = __r("runtime/bridge.js");
const dictionary = __r("dictionary/index.js");

const DEFAULTS = { layout: 'full', translate: true, learn: false, customCss: '', userDictionary: null, debug: false };
let cfg = Object.assign({}, DEFAULTS);
const bridge = createBridge(win);
const log = function () {
  if (!cfg.debug) return;
  try {
    win.console.debug.apply(win.console, ['[hebrew-claude]'].concat([].slice.call(arguments)));
  } catch (_) {
    /* ignore */
  }
};

const buildLookup = (user) => createLookup([user, dictionary.domSource()]);
// Created lazily: when we are injected at document start there is no <html> yet.
let rtl = null;
let translator = null;
let flushTimer = null;
let applied = false;

function flushMissing() {
  try {
    const m = translator && translator.takeMissingIfDirty();
    if (m) bridge.send('missing', m);
  } catch (_) {
    /* never throw into the page */
  }
}

function ensure() {
  if (rtl) return;
  rtl = createRtl(win, { log, onGuardTrip: (reason) => bridge.send('guard', { reason }) });
  translator = createTranslator(win, { lookup: buildLookup(null), log });
}

function apply(next) {
  try {
    ensure();
    const prev = cfg;
    cfg = Object.assign({}, cfg, next || {});
    if (!applied || JSON.stringify(cfg.userDictionary) !== JSON.stringify(prev.userDictionary)) {
      translator.setLookup(buildLookup(cfg.userDictionary));
    }
    translator.setLearn(cfg.learn);
    rtl.setCustomCss(cfg.customCss);
    rtl.setMode(cfg.layout);
    if (cfg.translate) translator.start();
    else translator.stop();

    if (cfg.learn && !flushTimer) {
      flushTimer = win.setInterval(flushMissing, 2500);
      win.addEventListener('pagehide', flushMissing); // do not lose the last seconds when the page is left
    } else if (!cfg.learn && flushTimer) {
      win.clearInterval(flushTimer);
      win.removeEventListener('pagehide', flushMissing);
      flushTimer = null;
    }
    if (cfg.learn) flushMissing(); // what turning learn on just found
    applied = true;
  } catch (e) {
    // never throw into the host page (or into executeJavaScript)
    bridge.send('log', 'apply failed: ' + (e && e.stack));
  }
}

function whenReady(fn) {
  const doc = win.document;
  if (doc.documentElement && doc.body) fn();
  else doc.addEventListener('DOMContentLoaded', fn, { once: true });
}

win.__HC__ = {
  version: VERSION,
  setConfig: (c) => whenReady(() => apply(c)),
  getConfig: () => cfg,
  state: () => ({
    version: VERSION,
    ready: applied,
    layout: rtl ? rtl.getMode() : 'off',
    translate: translator ? translator.isEnabled() : false,
    translated: translator ? translator.stats.translated : 0,
    missing: translator ? translator.getMissing().length : 0,
    flip: rtl ? rtl.stats() : null,
    dictionary: { exact: Object.keys(dictionary.exact).length, patterns: dictionary.patterns.length },
  }),
  exportMissing: () => (translator ? translator.getMissing() : []),
  // collect everything untranslated that is on the page right now; returns how many are known so far (-1: translation is off)
  scan: () => {
    if (!translator) return -1;
    const n = translator.scan();
    flushMissing();
    return n;
  },
  onHost: (msg) => {
    if (msg && msg.type === 'config') win.__HC__.setConfig(msg.config);
  },
  destroy: () => {
    if (translator) translator.stop();
    if (rtl) rtl.destroy();
    if (flushTimer) win.clearInterval(flushTimer);
    win.removeEventListener('pagehide', flushMissing);
    delete win.__HC__;
  },
};

whenReady(() => {
  apply(win.__HC_CONFIG__ || {});
  bridge.send('ready', { url: String(win.location && win.location.href), version: VERSION });
});

}
};
var __cache = {};
function __r(id) {
  var c = __cache[id];
  if (c) return c.exports;
  c = __cache[id] = { exports: {} };
  __defs[id].call(c.exports, c, c.exports, "/src", id);
  return c.exports;
}
__r("runtime/index.js");
})();
