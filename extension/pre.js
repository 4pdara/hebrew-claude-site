// Runs first, in the extension's own world: the defaults the runtime starts with, and the channel it reports to.
// The saved settings arrive a moment later (adapter.js).
window.__HC_CONFIG__ = { layout: 'full', translate: true, learn: false, customCss: '', userDictionary: null, debug: false };
window.__hcBinding = function (json) {
  try {
    if (typeof window.__HC_HOST__ === 'function') window.__HC_HOST__(JSON.parse(json));
  } catch (_) {
    /* nobody is listening */
  }
};
