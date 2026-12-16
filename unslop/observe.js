// Page world. Filter supported Pinterest feeds before the grid receives them.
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

  // Only process Pinterest's read-only lists. Keep pagination, non-pin modules
  // and detail responses intact. No additional feed requests.
  let policy = {active:true, ads:true, types:[11,12,16,17,18]};
  document.addEventListener('unslop:policy', ({detail}) => {
    if (Array.isArray(detail?.types)) policy = detail;
  });
  document.dispatchEvent(new Event('unslop:ready'));
  function feed(url) {
    if (behance || !url) return false;
    const u = new URL(url, location.href);
    return u.origin === location.origin &&
      /^\/resource\/(UserHomefeedResource|BaseSearchResource|RelatedModulesResource)\/get\/?$/.test(u.pathname);
  }
  function filterFeed(root) {
    const response = root?.resource_response;
    const data = response?.data;
    const rows = Array.isArray(data) ? data : data?.results;
    if (!Array.isArray(rows)) {
      collect(root);
      return false;
    }
    // A pin's classification lives on the pin itself. Avoid walking every
    // image, tracking object, creator and board in an ordinary feed.
    const hits = [], modules = [], keep = [], removed = [];
    // Ask the isolated script for per-row decisions. Never publish the
    // user's list of blocked handles to page scripts.
    const pins = rows.map(row => {
      if (!row?.id || !(row.type === 'pin' || (!row.type && row.images && row.pinner))) return null;
      const image = row.images?.orig?.url || row.images?.['474x']?.url || row.images?.['236x']?.url;
      const ad = row.is_promoted === true || row.isPromoted === true;
      const type = row.digital_media_source_type;
      const id = String(row.id);
      if (ad || Number.isInteger(type)) hits.push([id,type,ad]);
      return {id,image,ad,type,page:typeof response.bookmark === 'string' ? response.bookmark : null,owner:row.pinner?.username,
        text:policy.keywords ? [row.title,row.grid_title,row.description,row.auto_alt_text].filter(Boolean).join(' ') : '',
        preview:row.images?.['236x']?.url || row.images?.['474x']?.url || image,
        reason:policy.ads && ad ? 'ad' : policy.types.includes(type) ? 'ai' : ''};
    });
    if (policy.active) {
      // Chrome copies CustomEvent detail between execution worlds.
      function receive({detail}) {
        if (!Array.isArray(detail)) return;
        for (const [i,pin] of pins.entries()) {
          if (pin && ['','ad','ai','duplicate','blocked','keyword'].includes(detail[i])) pin.reason = detail[i];
        }
      }
      document.addEventListener('unslop:classified',receive);
      try { document.dispatchEvent(new CustomEvent('unslop:classify',{detail:pins})); }
      finally { document.removeEventListener('unslop:classified',receive); }
    }
    for (const [i,row] of rows.entries()) {
      if (!pins[i] && row) modules.push(row);
      if (policy.active && pins[i]?.reason) removed.push(pins[i]);
      else keep.push(row);
    }
    if (modules.length) collect(modules);
    if (hits.length) document.dispatchEvent(new CustomEvent('unslop:pins',{detail:hits}));
    // A completely empty page can terminate infinite scroll. Keep one
    // masked anchor for the native loader when the entire batch matches.
    if (!keep.length && removed.length) {
      // Keep the original data shape for the pagination anchor.
      const anchor = removed.pop();
      keep.push(rows.at(-1));
      document.dispatchEvent(new CustomEvent('unslop:anchor',{detail:anchor}));
    }
    if (!removed.length) return false;
    if (Array.isArray(data)) response.data = keep;
    else data.results = keep;
    const detail = removed.map(pin => [pin.id,pin.preview,pin.ad,pin.type,pin.reason,pin.owner,pin.reason === 'keyword' ? pin.text : '']);
    document.dispatchEvent(new CustomEvent('unslop:removed',{detail}));
    return true;
  }
  function readFeed(value) {
    try {
      const json = typeof value === 'string' ? JSON.parse(value) : value;
      if (filterFeed(json) && typeof value === 'string') return JSON.stringify(json);
    } catch { /* Leave unrecognised response bodies untouched. */ }
    return value;
  }
  function wrapResponse(response) {
    for (const key of ['text','json','clone']) {
      const original = response[key].bind(response);
      response[key] = key === 'clone' ? () => wrapResponse(original()) :
        () => original().then(readFeed);
    }
    return response;
  }
  const originalFetch = window.fetch;
  window.fetch = function (...args) {
    const promise = originalFetch.apply(this, args);
    return promise.then(response => {
      if (response.ok && feed(response.url)) return wrapResponse(response);
      if (response.ok && relevant(response.url)) response.clone().json().then(collect).catch(() => {});
      return response;
    });
  };

  // Scope overrides to individual feed requests, including reused XHRs.
  const open = XMLHttpRequest.prototype.open;
  const wrapped = new WeakSet();
  XMLHttpRequest.prototype.open = function (...args) {
    if (wrapped.delete(this)) {
      delete this.response;
      delete this.responseText;
    }
    const result = open.apply(this,args);
    if (!feed(args[1])) return result;
    const getters = Object.getOwnPropertyDescriptors(XMLHttpRequest.prototype);
    let cached = false, body;
    for (const key of ['response','responseText']) {
      Object.defineProperty(this,key,{configurable:true,get() {
        const raw = getters[key].get.call(this);
        if (this.readyState !== 4 || this.status !== 200 || !['','text','json'].includes(this.responseType)) return raw;
        if (!cached) {
          body = readFeed(raw);
          cached = true;
        }
        return body;
      }});
    }
    wrapped.add(this);
    return result;
  };

  const send = XMLHttpRequest.prototype.send;
  function onLoad() {
    try {
      if (wrapped.has(this)) { void this.response; return; }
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
