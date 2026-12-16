// Run a real Pinterest search with the native filter. Changing history alone
// would leave the results from the unfiltered query on screen.
(() => {
  let enabled = false;
  let handled = null;
  const guard = 'unslop.nativeFilterRedirect';
  function activate() {
    if (!enabled) return;
    const url = new URL(location.href);
    const query = url.searchParams.get('q');
    if (!/^\/search\/pins\/?$/.test(url.pathname) || !query?.trim()) {
      handled = null;
      return;
    }
    // Pinterest updates the URL when the user toggles the chip. Leave a
    // manual change alone until the next search.
    if (handled === query) return;
    handled = query;
    if (url.searchParams.get('filter_genai') === 'true') return;

    // Avoid a redirect loop if Pinterest strips the parameter server-side.
    // Store only a timestamp, never the search text.
    try {
      const now = Date.now();
      if (performance.getEntriesByType('navigation')[0]?.redirectCount &&
          now - Number(sessionStorage.getItem(guard)) < 5000) return;
      sessionStorage.setItem(guard,String(now));
    } catch { /* Storage can be blocked in private browsing. */ }
    url.searchParams.set('filter_genai','true');
    location.replace(url.href);
  }
  // For ordinary links, send the filtered URL on the very first navigation.
  // Leave the active search chip and manual overrides alone.
  function prepareLink(event) {
    if (!enabled || event.defaultPrevented) return;
    const link = event.target.closest?.('a[href*="/search/pins"]');
    if (!link) return;
    const url = new URL(link.href);
    const query = url.searchParams.get('q');
    if (url.origin !== location.origin || !/^\/search\/pins\/?$/.test(url.pathname) ||
        !query?.trim() || query === handled || url.searchParams.get('filter_genai') === 'true') return;
    const original = link.getAttribute('href');
    url.searchParams.set('filter_genai','true');
    link.href = url.href;
    setTimeout(() => {
      if (link.href === url.href) link.setAttribute('href',original);
    },0);
  }
  document.addEventListener('click',prepareLink,true);
  document.addEventListener('auxclick',prepareLink,true);
  window.navigation?.addEventListener('currententrychange',activate);
  window.addEventListener('popstate',activate);
  window.addEventListener('pageshow',activate);
  globalThis.unslopNativeFilter = active => {
    enabled = active;
    if (!active) handled = null;
    else activate();
  };
})();
