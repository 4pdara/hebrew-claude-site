(function () {
'use strict';
var __defs = {
"css-url.js": function (module, exports, __dirname, __filename) {
'use strict';
// A stylesheet that was fetched on its own is pasted into the page, so its relative addresses (fonts, images, @import)
// must be made absolute against the address of the sheet itself.
function absolutizeCssUrls(css, base) {
  const fix = (value) => {
    const v = String(value).trim();
    if (!v || /^(data:|blob:|#|about:)/i.test(v)) return null;
    try {
      return new URL(v, base).href;
    } catch (_) {
      return null;
    }
  };
  return String(css)
    .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (m, q, v) => {
      const abs = fix(v);
      return abs ? 'url("' + abs.replace(/"/g, '%22') + '")' : m;
    })
    .replace(/@import\s+(['"])([^'"]*)\1/gi, (m, q, v) => {
      const abs = fix(v);
      return abs ? '@import "' + abs.replace(/"/g, '%22') + '"' : m;
    });
}

// Only addresses of Claude itself may be fetched for the page (https, no credentials, no local network).
const ALLOWED_HOSTS = [/^claude\.ai$/i, /\.claude\.ai$/i, /^anthropic\.com$/i, /\.anthropic\.com$/i];

function isAllowedCssUrl(href) {
  let u;
  try {
    u = new URL(href);
  } catch (_) {
    return false;
  }
  return u.protocol === 'https:' && !u.username && !u.password && ALLOWED_HOSTS.some((re) => re.test(u.hostname));
}

module.exports = { absolutizeCssUrls, isAllowedCssUrl, ALLOWED_HOSTS };

},
"adapter.js": function (module, exports, __dirname, __filename) {
'use strict';
// Content script, after the runtime: applies the saved settings, keeps them live, collects untranslated strings
// when "learn" is on, and makes the stylesheets of the page readable (a sheet from another address cannot be
// mirrored by the page's own scripts; see inlineBlockedSheets).
const { absolutizeCssUrls } = __r("css-url.js");

const KEY = 'hc';
const hc = () => window.__HC__;

function toUserDictionary(text) {
  const exact = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const i = line.indexOf('=>');
    if (i > 0) {
      const en = line.slice(0, i).trim();
      const he = line.slice(i + 2).trim();
      if (en && he) exact[en] = he;
    }
  }
  return Object.keys(exact).length ? { exact, patterns: [] } : null;
}

function settingsToConfig(s) {
  const v = s || {};
  return {
    layout: ['full', 'text', 'off'].includes(v.layout) ? v.layout : 'full',
    translate: v.translate !== false,
    learn: !!v.learn,
    customCss: typeof v.customCss === 'string' ? v.customCss : '',
    userDictionary: toUserDictionary(v.dictionary),
  };
}

function applySettings(s) {
  if (hc()) hc().setConfig(settingsToConfig(s));
}

// ---- stylesheets from another address ----
// document.styleSheets cannot be read for them, so they would stay unmirrored. The extension fetches the text
// (only from Claude's own hosts, see background.js) and puts it in a <style> at the same place in the document.
const inlined = new WeakSet();
let inlining = false;

function readable(sheet) {
  try {
    void sheet.cssRules;
    return true;
  } catch (_) {
    return false;
  }
}

async function inlineBlockedSheets() {
  if (inlining) return;
  inlining = true;
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      const link = sheet.ownerNode;
      if (!link || link.tagName !== 'LINK' || !link.href || inlined.has(link) || readable(sheet)) continue;
      inlined.add(link);
      let reply;
      try {
        reply = await chrome.runtime.sendMessage({ type: 'fetchCss', url: link.href });
      } catch (_) {
        continue;
      }
      if (!reply || !reply.ok) continue;
      const style = document.createElement('style');
      style.setAttribute('data-hc-inlined', link.href);
      if (link.media) style.media = link.media;
      style.textContent = absolutizeCssUrls(reply.text, link.href);
      link.after(style);
      if (!style.sheet) {
        // the page's content security policy refused an inline style: leave the page as it was
        style.remove();
        continue;
      }
      link.disabled = true;
    }
  } finally {
    inlining = false;
  }
}

let timer = null;
function scheduleInline() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    inlineBlockedSheets();
  }, 150);
}

// ---- what the runtime reports ----
window.__HC_HOST__ = function (msg) {
  if (!msg) return;
  if (msg.type === 'missing' && Array.isArray(msg.payload)) {
    chrome.storage.local.get(['hcMissing', 'hcMissingVersion'], (r) => {
      const version = chrome.runtime.getManifest().version;
      // strings collected by an older version may be translated by now: start over after an update
      const set = new Set(r && r.hcMissingVersion === version ? r.hcMissing || [] : []);
      for (const m of msg.payload) set.add(typeof m === 'string' ? m : JSON.stringify(m));
      chrome.storage.local.set({ hcMissing: Array.from(set).slice(-3000), hcMissingVersion: version });
    });
  }
};

// ---- start ----
chrome.storage.sync.get(KEY, (r) => applySettings(r && r[KEY]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes[KEY]) applySettings(changes[KEY].newValue);
});
document.addEventListener('DOMContentLoaded', scheduleInline);
new MutationObserver((muts) => {
  for (const m of muts) {
    for (const n of m.addedNodes) {
      if (n.nodeType === 1 && (n.tagName === 'LINK' || (n.querySelector && n.querySelector('link[rel~="stylesheet"]')))) return scheduleInline();
    }
  }
}).observe(document, { childList: true, subtree: true });
window.addEventListener('load', scheduleInline);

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
__r("adapter.js");
})();
