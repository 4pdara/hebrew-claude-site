'use strict';
const KEY = 'hc';
const $ = (id) => document.getElementById(id);
const DEFAULT = { layout: 'full', translate: true, learn: false, customCss: '', dictionary: '' };

function read() {
  return { layout: $('layout').value, translate: $('translate').checked, learn: $('learn').checked, customCss: $('customCss').value, dictionary: $('dictionary').value };
}

function write(s) {
  $('layout').value = s.layout;
  $('translate').checked = s.translate !== false;
  $('learn').checked = !!s.learn;
  $('customCss').value = s.customCss || '';
  $('dictionary').value = s.dictionary || '';
}

let timer = null;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => chrome.storage.sync.set({ [KEY]: read() }, refresh), 300);
}

async function pageState() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/claude\.ai\//.test(tab.url || '')) return { page: false };
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({ state: window.__HC__ ? window.__HC__.state() : null, inlined: document.querySelectorAll('style[data-hc-inlined]').length }),
    });
    return { page: true, ...(res && res.result) };
  } catch (e) {
    return { page: true, error: String(e && e.message) };
  }
}

async function refresh() {
  const p = await pageState();
  const st = $('status');
  if (!p.page) st.textContent = 'פתח את claude.ai כדי לראות את התוצאה.';
  else if (p.error) st.textContent = 'לא ניתן לקרוא את הלשונית: ' + p.error;
  else if (!p.state) st.textContent = 'התוסף לא רץ בלשונית הזו. רענן את הדף.';
  else st.textContent = `פעיל: ${p.state.translated} מחרוזות תורגמו, פריסה ${p.state.layout}.`;
  const missing = await storedMissing();
  $('diag').textContent = JSON.stringify({ extension: chrome.runtime.getManifest().version, page: p, missingStored: missing.length }, null, 2);
  await showMissing();
}

// ---- the list of strings that are still in English ----
async function storedMissing() {
  const r = await chrome.storage.local.get(['hcMissing', 'hcMissingVersion']);
  if (!r || r.hcMissingVersion !== chrome.runtime.getManifest().version) return [];
  return Array.from(new Set(r.hcMissing || [])).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

async function showMissing(note) {
  $('learnBox').hidden = !$('learn').checked;
  const n = (await storedMissing()).length;
  const base = n ? `נאספו ${n} טקסטים שעדיין באנגלית.` : 'עדיין לא נאספו טקסטים. גלוש ב-claude.ai ואז לחץ "סרוק את הדף עכשיו".';
  $('missingInfo').textContent = note ? `${note} ${base}` : base;
}

async function scanPage() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/claude\.ai\//.test(tab.url || '')) return showMissing('פתח לשונית של claude.ai ולחץ שוב.');
  let n;
  try {
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => (window.__HC__ && window.__HC__.scan ? window.__HC__.scan() : null) });
    n = res && res.result;
  } catch (e) {
    return showMissing('לא ניתן לסרוק את הלשונית (' + String(e && e.message) + ').');
  }
  if (n === null || n === undefined) return showMissing('התוסף לא רץ בלשונית הזו. רענן את הדף.');
  if (n === -1) return showMissing('התרגום כבוי, ולכן אין מה לסרוק. הפעל "תרגום הממשק לעברית".');
  await new Promise((r) => setTimeout(r, 500)); // the page hands the list over a moment later
  return showMissing('הדף נסרק.');
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (_) {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.value = text;
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const got = await chrome.storage.sync.get(KEY);
  write(Object.assign({}, DEFAULT, got && got[KEY]));
  for (const id of ['layout', 'translate', 'learn', 'customCss', 'dictionary']) $(id).addEventListener('input', save);
  $('copy').addEventListener('click', () => copy($('diag').textContent));
  $('copyMissing').addEventListener('click', async () => {
    const list = await storedMissing();
    if (!list.length) return showMissing('אין מה להעתיק.');
    await copy(list.join('\n'));
    return showMissing(`הועתקו ${list.length} שורות. הדבק אותן בשיחה.`);
  });
  $('scan').addEventListener('click', scanPage);
  $('clearMissing').addEventListener('click', async () => {
    await chrome.storage.local.remove(['hcMissing', 'hcMissingVersion']);
    return showMissing('הרשימה נוקתה.');
  });
  $('learn').addEventListener('input', () => showMissing());
  refresh();
  setInterval(() => showMissing(), 2000); // the count grows while you browse
});
