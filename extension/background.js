// Service worker. Its only job besides the defaults: fetch a stylesheet for the content script, because the page
// itself may not read a stylesheet from another address. Strictly limited: https, Claude's own hosts, no
// credentials, text/css only, at most 2 MB. (The same list is in css-url.js, and in host_permissions.)
const ALLOWED = [/^claude\.ai$/i, /\.claude\.ai$/i, /^anthropic\.com$/i, /\.anthropic\.com$/i];
const MAX = 2 * 1024 * 1024;
const TEST_ALLOW = []; // HC_TEST_ALLOW: empty in the shipped extension (the tests add their local server)

function allowed(href) {
  try {
    const u = new URL(href);
    if (TEST_ALLOW.some((re) => re.test(u.origin))) return true;
    return u.protocol === 'https:' && !u.username && !u.password && ALLOWED.some((re) => re.test(u.hostname));
  } catch (_) {
    return false;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.type !== 'fetchCss') return false;
  // only our own content script, on a Claude page
  if (sender.id !== chrome.runtime.id || !sender.tab || !sender.url || !allowed(sender.url)) {
    sendResponse({ ok: false, why: 'not allowed' });
    return false;
  }
  if (!allowed(msg.url)) {
    sendResponse({ ok: false, why: 'address not allowed' });
    return false;
  }
  fetch(msg.url, { credentials: 'omit', redirect: 'follow' })
    .then(async (res) => {
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !/text\/css/i.test(type) || !allowed(res.url)) return sendResponse({ ok: false, why: 'not a stylesheet' });
      const text = await res.text();
      sendResponse(text.length > MAX ? { ok: false, why: 'too large' } : { ok: true, text });
    })
    .catch((e) => sendResponse({ ok: false, why: String(e && e.message) }));
  return true;
});
