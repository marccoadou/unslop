// Page world. Observe copies only, without modifying Pinterest's data or promises.
(() => {
  const behance = /(^|\.)behance\.net$/.test(location.hostname);
  function collect(root) {
    const stack = [root], hits = [];
    while (stack.length) {
      const row = stack.pop();
      if (!row || typeof row !== 'object') continue;
      if (behance && row.id && (row.covers || row.__typename === 'Project')) {
        const {name,tools,tags} = row;
        hits.push([String(row.id), {name,tools,tags}]);
      } else if (!behance && row.id && (row.is_promoted === true || Number.isInteger(row.digital_media_source_type))) {
        hits.push([String(row.id), row.digital_media_source_type, row.is_promoted]);
      }
      for (const key of Object.keys(row)) {
        if (typeof row[key] === 'object' && row[key]) stack.push(row[key]);
      }
    }
    if (hits.length) document.dispatchEvent(new CustomEvent('unslop:pins', {detail:hits}));
  }

  function relevant(url) {
    const u = new URL(url, location.href);
    if (behance) return u.origin === location.origin && /^\/graphql(?:\/|$)/.test(u.pathname);
    return u.origin === location.origin && /^\/(resource\/\w+\/get\/|graphql\/)/.test(u.pathname);
  }

  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const promise = originalFetch.apply(this, args);
    promise.then(response => {
      if (response.ok && relevant(response.url)) return response.clone().json().then(collect);
    }).catch(() => {});
    return promise;
  };

  const send = XMLHttpRequest.prototype.send;
  function onLoad() {
    try {
      if (!relevant(this.responseURL)) return;
      if (this.responseType === 'json') collect(this.response);
      else if (!this.responseType || this.responseType === 'text') collect(JSON.parse(this.responseText));
    } catch { /* Non-JSON response */ }
  }
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', onLoad);
    return send.apply(this, args);
  };
})();
