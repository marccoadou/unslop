(() => {
  const behance = globalThis.unslopBehance;
  const dribbble = globalThis.unslopDribbble;
  const gallery = dribbble || behance;
  const modes = {
    declared: [11,12,17,18],
    standard: [11,12,16,17,18],
    strict: [11,12,15,16,17,18]
  };
  const types = new Map(), counted = new Set();
  const marker = 'data-unslop-hidden';
  let enabled = true, mode = 'standard', pending = false;
  let hideAds = true, compactGrid = false;
  const promoted = new Set();
  const anonymousAds = new WeakMap();
  function remember(id, type, isPromoted) {
    if (behance) {
      if (/^\d+$/.test(id) && type && typeof type === 'object') {
        const rank = behance.level(type);
        if (rank) types.set(id, Math.min(rank, types.get(id) || Infinity));
      }
      return;
    }
    if (!/^[\w-]{1,256}$/.test(id)) return;
    if (isPromoted === true) promoted.add(id);
    if (modes.strict.includes(type)) types.set(id, type);
  }
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(render);
  }
  document.addEventListener('unslop:pins', event => {
    if (!Array.isArray(event.detail)) return;
    for (const pair of event.detail) {
      if (Array.isArray(pair) && typeof pair[0] === 'string') remember(pair[0],pair[1],pair[2]);
    }
    schedule();
  });

  // Initial data can precede the first request and can arrive in streamed chunks.
  const parsed = new WeakSet();
  let scriptsDirty = true;
  function initialData() {
    for (const script of document.querySelectorAll('script[type="application/json"],script#__PWS_INITIAL_PROPS__,script#__PWS_DATA__')) {
      if (parsed.has(script) || !script.textContent) continue;
      parsed.add(script);
      if (behance && script.id !== 'beconfig-store_state') continue;
      if (!behance && !/digital_media_source_type|is_promoted/.test(script.textContent)) continue;
      try {
        // Walk objects only. A JSON reviver runs for every scalar in the feed.
        const stack = [JSON.parse(script.textContent)];
        while (stack.length) {
          const row = stack.pop();
          if (!row || typeof row !== 'object') continue;
          if (behance && row.id && (row.covers || row.__typename === 'Project')) remember(String(row.id),row);
          if (!behance && row.id && (row.digital_media_source_type || row.is_promoted === true)) remember(String(row.id),row.digital_media_source_type,row.is_promoted);
          for (const key of Object.keys(row)) {
            if (row[key] && typeof row[key] === 'object') stack.push(row[key]);
          }
        }
      } catch { /* Ignore incomplete hydration chunks. */ }
    }
  }

  // Keep the native dimensions: Pinterest measures and recycles these tiles.
  const gridSelector = '[data-test-id="grid-item"],[data-grid-item]';
  const measured = new Set();
  const resizeObserver = new ResizeObserver(schedule);
  const gutters = new WeakMap();
  const masked = 'data-unslop-masked';
  // Shift only subsequent siblings in that same column, using original
  // coordinates so repeated passes do not accumulate offsets.
  const shifted = new Set();
  function compact(grids, collapsed) {
    for (const tile of measured) {
      if (!collapsed.has(tile)) {
        resizeObserver.unobserve(tile);
        measured.delete(tile);
        tile.removeAttribute(masked);
      }
    }
    for (const tile of collapsed) {
      if (!tile.hasAttribute(masked)) tile.setAttribute(masked,'');
      if (measured.has(tile)) continue;
      measured.add(tile);
      if (compactGrid) resizeObserver.observe(tile);
    }
    const offsets = new Map();
    for (const grid of grids) {
      const columns = new Map(), fixed = [];
      for (const tile of grid.children) {
        const css = getComputedStyle(tile);
        if (css.position !== 'absolute' || css.display === 'none') continue;
        const rect = tile.getBoundingClientRect();
        const ours = shifted.has(tile) && tile.style.getPropertyValue('--unslop-y');
        // A separate ad layer or a card with its own translate can occupy
        // space even if it is not one of Pinterest's usual grid items.
        if (!collapsed.has(tile) && (!tile.matches(gridSelector) ||
            (css.translate !== 'none' && !ours) || tile.style.translate)) {
          if (rect.height && css.visibility !== 'hidden') fixed.push(rect);
          continue;
        }
        const x = Math.round(rect.left);
        const y = rect.top - (parseFloat(ours) || 0);
        if (!columns.has(x)) columns.set(x, []);
        columns.get(x).push({tile,y,rect});
      }
      for (const column of columns.values()) {
        column.sort((a,b) => a.y - b.y);
        let shift = 0, bottom = -Infinity;
        for (const [i,{tile,y,rect}] of column.entries()) {
          if (collapsed.has(tile)) {
            const next = column[i+1];
            if (!next) continue;
            const distance = next.y - y;
            if (!rect.height || distance <= 0) continue;
            const gap = distance - rect.height;
            if (gap >= 0 && gap <= 32) gutters.set(tile, gap);
            shift += Math.min(distance, rect.height + (gutters.get(tile) ?? 16));
            continue;
          }
          // Stop at fixed cards, even when they span several columns.
          // Preserve native spacing rather than moving through an unknown slot.
          if (shift && fixed.some(r => r.right > rect.left && r.left < rect.right &&
              r.top < y && r.bottom > y - shift - 16)) shift = 0;
          shift = Math.min(shift, Math.max(0, y - bottom));
          if (shift) offsets.set(tile, -shift + 'px');
          bottom = y - shift + rect.height;
        }
      }
    }
    for (const tile of shifted) {
      if (!offsets.has(tile)) tile.style.removeProperty('--unslop-y');
    }
    shifted.clear();
    for (const [tile,value] of offsets) {
      if (tile.style.getPropertyValue('--unslop-y') !== value) tile.style.setProperty('--unslop-y',value);
      shifted.add(tile);
    }
  }

  // Compare only in this tab, without touching the global pause setting.
  let comparing = false;
  // Recently excluded pins have no DOM tile. Preview them outside the grid.
  const excluded = new Map();
  const panel = document.createElement('aside');
  panel.id = 'unslop-recent';
  panel.setAttribute('aria-label','Épingles retirées avant affichage');
  let panelDirty = true;
  let route = location.pathname + location.search;
  function resetRoute() {
    const current = location.pathname + location.search;
    if (current === route) return;
    route = current;
    excluded.clear();
    panelDirty = true;
  }
  function sendPolicy() {
    if (gallery) return;
    document.dispatchEvent(new CustomEvent('unslop:policy', {detail:{
      active:enabled && !comparing, ads:hideAds, types:[...modes[mode]]
    }}));
  }
  if (!gallery) {
    document.addEventListener('unslop:ready',sendPolicy);
    document.addEventListener('unslop:removed', event=>{
      resetRoute();
      if (!Array.isArray(event.detail)) return;
      for (const entry of event.detail) {
        if (!Array.isArray(entry)) continue;
        const [id,url,ad,type] = entry;
        if (typeof id !== 'string' || !/^[\w-]{1,256}$/.test(id)) continue;
        excluded.set(id,{url,ad,type});
        counted.add(id);
        if (excluded.size > 100) excluded.delete(excluded.keys().next().value);
      }
      panelDirty = true;
      schedule();
    });
  }
  function updatePanel() {
    if (gallery) return 0;
    resetRoute();
    const rows = [...excluded].filter(([,p])=> (hideAds && p.ad) || modes[mode].includes(p.type));
    if (!enabled || !comparing || !rows.length) panel.remove();
    else if (panelDirty || !panel.isConnected) {
      panel.replaceChildren();
      const heading = document.createElement('strong');
      heading.textContent = 'Épingles filtrées récemment';
      panel.append(heading);
      for (const [id,{url,ad}] of rows.reverse()) {
        const card = document.createElement(/^\d+$/.test(id) ? 'a' : 'span');
        if (card.tagName === 'A') card.href = '/pin/'+id+'/';
        if (typeof url === 'string' && /^https:\/\/i\.pinimg\.com\//.test(url)) {
          const image = new Image();
          image.loading = 'lazy';
          image.referrerPolicy = 'no-referrer';
          image.alt = '';
          image.src = url;
          card.append(image);
        }
        card.append(ad ? 'Sponsorisé' : 'Modifiée par IA');
        panel.append(card);
      }
      document.body?.append(panel);
      panelDirty = false;
    }
    return rows.length;
  }
  const control = document.createElement('button');
  control.type = 'button';
  control.id = 'unslop-compare';
  control.addEventListener('click', event => {
    event.stopPropagation();
    comparing = !comparing;
    sendPolicy();
    schedule();
  });
  // Cache only DOM signals. Network metadata and settings can change without
  // a DOM mutation, so evaluate those against the current maps on each pass.
  const signals = new WeakMap();
  const adMarker = '[data-test-id="promoted-pin"],[data-test-id="promoted-indicator"],[data-test-id="pin-promoted-indicator"],[data-test-id="ad-label"],[data-is-promoted="true"]';
  const clean = s => s.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'').trim();
  const disclosure = /^(?:sponsorisée?|sponsored|promoted)(?:\s+(?:par|by)\s+.+)?$/i;
  function hasAdLabel(item) {
    if (item.matches(adMarker) || item.querySelector(adMarker)) return true;
    const label = node => !node.closest('h1,h2,h3,[data-test-id="pinTitle"]') &&
      (disclosure.test(clean(node.getAttribute('aria-label') || '')) ||
       disclosure.test(clean(node.getAttribute('title') || '')));
    if (label(item) || [...item.querySelectorAll('[aria-label],[title]')].some(label)) return true;
    if (!/sponsoris|sponsored|promoted/i.test(clean(item.textContent))) return false;
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (text.parentElement.closest('h1,h2,h3,[data-test-id="pinTitle"],script,style')) continue;
      if (disclosure.test(clean(text.data)) || disclosure.test(clean(text.parentElement.textContent))) return true;
    }
    return false;
  }
  function inspect(item) {
    if (signals.has(item)) return signals.get(item);
    const ids = new Set();
    for (const link of item.querySelectorAll('a[href*="/pin/"]')) {
      const id = link.pathname.match(/^\/pin\/([^/]+)/)?.[1];
      if (id) ids.add(id);
    }
    const links = ids.size;
    for (const node of [item,...item.querySelectorAll('[data-pin-id],[data-test-pin-id]')]) {
      const id = node.dataset.pinId || node.dataset.testPinId;
      if (id) ids.add(id);
    }
    const result = {ids:[...ids], ad:hasAdLabel(item),
      collection:links > 1 || item.querySelectorAll('[data-test-id="pin"]').length > 1};
    signals.set(item,result);
    return result;
  }
  function matchPin(item) {
    const {ids,ad,collection} = inspect(item);
    if (hideAds && (ad || ids.some(id=>promoted.has(id)))) {
      if (ids.length) return ids[0];
      if (!anonymousAds.has(item)) anonymousAds.set(item, Symbol());
      return anonymousAds.get(item);
    }
    if (!collection) return ids.find(id=>modes[mode].includes(types.get(id)));
  }

  const pinSelector = '[data-test-id="pin"]';
  const tileSelector = gridSelector + ',' + pinSelector;
  let candidates = new Set(), parents = new Set(), rebuild = true;
  function indexPins() {
    candidates = new Set();
    parents = new Set();
    for (const tile of document.querySelectorAll(gridSelector)) {
      if (tile.parentElement.closest(gridSelector)) continue;
      candidates.add(tile);
      parents.add(tile.parentElement);
    }
    // Include unmarked siblings, even before a disclosure is inserted.
    for (const parent of parents) {
      for (const child of parent.children) {
        if (!candidates.has(child) && getComputedStyle(child).position === 'absolute') candidates.add(child);
      }
    }
    if (!location.pathname.startsWith('/pin/')) {
      for (const pin of document.querySelectorAll(pinSelector)) {
        let ancestor = pin.parentElement;
        while (ancestor && !candidates.has(ancestor)) ancestor = ancestor.parentElement;
        if (!ancestor) candidates.add(pin);
      }
    }
    rebuild = false;
  }
  let counterTimer, counterLabel = '', counterText = '';
  function updateCounter(label,total) {
    const text = label + ' · ' + total;
    counterText = text;
    if (control.textContent === text) return;
    // Keep card masking immediate. Coalesce only the changing digits while
    // scrolling, with a bounded delay so continuous scroll still updates.
    if (compactGrid || gallery || counterLabel !== label || control.hidden || !total || !enabled) {
      counterLabel = label;
      control.textContent = text;
    } else if (!counterTimer) {
      counterTimer = setTimeout(()=>{
        counterTimer = null;
        if (control.textContent !== counterText) control.textContent = counterText;
      },120);
    }
  }
  let lastPreview = new Set(), lastHidden = new Set();
  function render() {
    pending = false;
    if (!dribbble && (gallery || scriptsDirty)) {
      scriptsDirty = false;
      initialData();
    }
    const hidden = new Set(), grids = new Set(), collapsed = new Set();
    const matches = new Set();
    if (enabled && gallery) {
      for (const [item,id] of gallery.cards(mode,types)) {
        matches.add(item);
        if (!comparing) {
          counted.add(id);
          hidden.add(item);
        }
      }
    } else if (enabled && (types.size || hideAds)) {
      if (rebuild) indexPins();
      for (const item of candidates) {
        const id = matchPin(item);
        if (!id) continue;
        matches.add(item);
        if (comparing) continue;
        counted.add(id);
        if (getComputedStyle(item).position === 'absolute') {
          if (compactGrid) grids.add(item.parentElement);
          collapsed.add(item);
        } else hidden.add(item);
      }
    }
    if (document.body && !control.isConnected) document.body.append(control);
    const label = comparing ? 'Réactiver le filtre' : dribbble ? 'Voir les créations filtrées' : behance ? 'Voir les projets filtrés' : 'Voir les épingles filtrées';
    const total = matches.size + updatePanel();
    updateCounter(label,total);
    const hideControl = !enabled || (!comparing && !total);
    if (control.hidden !== hideControl) control.hidden = hideControl;
    if (control.getAttribute('aria-pressed') !== String(comparing)) control.setAttribute('aria-pressed', String(comparing));
    for (const tile of lastPreview) {
      if (!comparing || !matches.has(tile)) tile.removeAttribute('data-unslop-preview');
    }
    if (comparing) for (const tile of matches) {
      if (!tile.hasAttribute('data-unslop-preview')) tile.setAttribute('data-unslop-preview','');
    }
    lastPreview = comparing ? matches : new Set();
    for (const tile of early) if (!collapsed.has(tile)) tile.removeAttribute(masked);
    early.clear();
    compact(grids, collapsed);
    for (const el of lastHidden) {
      if (!hidden.has(el)) el.removeAttribute(marker);
    }
    lastHidden = hidden;
    for (const el of hidden) if (!el.hasAttribute(marker)) el.setAttribute(marker,'');
  }

  window.addEventListener('resize', schedule);
  // Mask new matches in the mutation microtask, before the next paint.
  // Leave geometry reads and column movement to a single animation frame.
  const early = new Set();
  function onChanges(records) {
    if (gallery) return schedule();
    const dirty = new Set();
    let layout = false;
    for (const r of records) {
      const target = r.target.nodeType === 1 ? r.target : r.target.parentElement;
      if (!target || target === control || panel.contains(target)) continue;
      if (r.attributeName === 'style') {
        if (parents.has(target.parentElement) && !target.matches(gridSelector)) rebuild = true;
        if (candidates.has(target) && (compactGrid || measured.has(target) || lastHidden.has(target))) layout = true;
        continue;
      }
      if (r.attributeName === 'data-grid-item' || r.attributeName === 'data-test-id') rebuild = true;
      if (r.type === 'childList') {
        // Pinterest's virtualized list swaps individual tiles during scroll.
        // Update membership directly for ordinary inserts/removals. A whole
        // grid replacement or an unknown wrapper still needs discovery.
        const direct = parents.has(target);
        for (const node of r.removedNodes) {
          if (node.nodeType !== 1) continue;
          if (direct && candidates.delete(node)) {
            layout = true;
            signals.delete(node);
          } else if (node.matches(tileSelector) || node.querySelector(tileSelector)) rebuild = true;
        }
        for (const node of r.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches('script') || node.querySelector('script')) scriptsDirty = layout = true;
          if (direct && node.matches(gridSelector)) {
            candidates.add(node);
            dirty.add(node);
            continue;
          }
          if (direct || node.matches(tileSelector) || node.querySelector(tileSelector)) rebuild = true;
        }
      }
      let tile = target;
      while (tile && !candidates.has(tile)) tile = tile.parentElement;
      if (tile) dirty.add(tile);
      if (target.tagName === 'SCRIPT') scriptsDirty = layout = true;
    }
    if (!dirty.size && !rebuild && !layout) return;
    if (rebuild) {
      const previous = candidates;
      indexPins();
      for (const item of candidates) if (!previous.has(item)) dirty.add(item);
    }
    for (const tile of dirty) {
      signals.delete(tile);
      if (enabled && !comparing && candidates.has(tile) && matchPin(tile)) {
        if (!tile.hasAttribute(masked)) {
          tile.setAttribute(masked,'');
          early.add(tile);
        }
      }
    }
    schedule();
  }
  new MutationObserver(onChanges).observe(document, {
    subtree:true, childList:true, characterData:true, attributes:true,
    attributeFilter:dribbble
      ? ['href','aria-label','title','alt','data-tags','data-shot-tags','data-title','data-shot-title','data-shot-description','data-shot-id']
      : [...(behance ? ['aria-label','title'] : ['style','title','aria-label','data-is-promoted','data-pin-id','data-test-pin-id']),'href','data-test-id','data-grid-item']
  });
  function configure(settings) {
    enabled = settings.enabled !== false;
    globalThis.unslopNativeFilter?.(enabled && settings.autoLessAI !== false);
    hideAds = settings.hideAds !== false;
    if (compactGrid !== (settings.legacyCompact === true)) {
      compactGrid = settings.legacyCompact === true;
      resizeObserver.disconnect();
      if (compactGrid) for (const tile of measured) resizeObserver.observe(tile);
    }
    if (!enabled) comparing = false;
    mode = Object.hasOwn(modes,settings.mode) ? settings.mode : 'standard';
    panelDirty = true;
    sendPolicy();
    schedule();
  }
  chrome.storage.local.get(['enabled','mode','hideAds','autoLessAI','legacyCompact']).then(configure);
  chrome.storage.local.onChanged.addListener(() => chrome.storage.local.get(['enabled','mode','hideAds','autoLessAI','legacyCompact']).then(configure));
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message === 'stats') reply({count:counted.size,behance:!!behance,dribbble:!!dribbble});
  });
})();
