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
  function remember(id, type) {
    if (behance) {
      if (/^\d+$/.test(id) && type && typeof type === 'object') {
        const rank = behance.level(type);
        if (rank) types.set(id, Math.min(rank, types.get(id) || Infinity));
      }
      return;
    }
    if (!/^[\w-]{1,256}$/.test(id) || !modes.strict.includes(type)) return;
    types.set(id, type);
  }
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(render);
  }
  document.addEventListener('unslop:pins', event => {
    if (!Array.isArray(event.detail)) return;
    for (const pair of event.detail) {
      if (Array.isArray(pair) && typeof pair[0] === 'string') remember(pair[0],pair[1]);
    }
    schedule();
  });

  // Initial data can precede the first request and can arrive in streamed chunks.
  const parsed = new WeakSet();
  function initialData() {
    for (const script of document.querySelectorAll('script[type="application/json"],script#__PWS_INITIAL_PROPS__,script#__PWS_DATA__')) {
      if (parsed.has(script) || !script.textContent) continue;
      parsed.add(script);
      if (behance && script.id !== 'beconfig-store_state') continue;
      if (!behance && !script.textContent.includes('digital_media_source_type')) continue;
      try {
        JSON.parse(script.textContent, (_, row) => {
          if (behance && row?.id && (row.covers || row.__typename === 'Project')) remember(String(row.id),row);
          if (!behance && row?.id && row.digital_media_source_type) remember(String(row.id),row.digital_media_source_type);
          return row;
        });
      } catch { /* Ignore incomplete hydration chunks. */ }
    }
  }

  // Masonry grids may keep absolute coordinates after a tile collapses.
  // Shift only subsequent siblings in that same column, using original
  // coordinates so repeated passes do not accumulate offsets.
  const shifted = new Set();
  function compact(grids, collapsed) {
    const offsets = new Map();
    for (const grid of grids) {
      const columns = new Map();
      for (const tile of grid.children) {
        if (!tile.matches('[data-test-id="grid-item"],[data-grid-item]')) continue;
        const css = getComputedStyle(tile);
        if (css.position !== 'absolute' || (css.translate !== 'none' && !shifted.has(tile))) continue;
        const matrix = new DOMMatrixReadOnly(css.transform === 'none' ? undefined : css.transform);
        const x = Math.round(tile.offsetLeft + matrix.m41);
        const y = tile.offsetTop + matrix.m42;
        if (!columns.has(x)) columns.set(x, []);
        columns.get(x).push({tile,y});
      }
      for (const column of columns.values()) {
        column.sort((a,b) => a.y - b.y);
        let shift = 0;
        for (const [i,{tile,y}] of column.entries()) {
          if (collapsed.has(tile)) {
            if (column[i+1]) shift += column[i+1].y - y;
          } else if (shift) offsets.set(tile, -shift + 'px');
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
  const control = document.createElement('button');
  control.type = 'button';
  control.id = 'unslop-compare';
  control.addEventListener('click', event => {
    event.stopPropagation();
    comparing = !comparing;
    schedule();
  });
  function render() {
    pending = false;
    if (!dribbble) initialData();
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
    } else if (enabled && types.size) {
      const selector = '[data-test-id="grid-item"],[data-grid-item]';
      for (const item of document.querySelectorAll(selector + ',[data-test-id="pin"]')) {
        if (item.parentElement.closest(selector)) continue;
        if (!item.matches(selector) && location.pathname.startsWith('/pin/')) continue;
        const link = item.querySelector('a[href^="/pin/"],a[href*=".pinterest.com/pin/"],a[href*=".pinterest.fr/pin/"]');
        const id = link?.pathname.match(/^\/pin\/([^/]+)/)?.[1];
        if (!id || !modes[mode].includes(types.get(id))) continue;
        // Never collapse a collection containing several distinct pins.
        if ([...item.querySelectorAll('a[href*="/pin/"]')].some(a => a.pathname.split('/')[2] !== id)) continue;
        matches.add(item);
        if (comparing) continue;
        counted.add(id);
        if (getComputedStyle(item).position === 'absolute') {
          grids.add(item.parentElement);
          collapsed.add(item);
          for (const child of item.children) hidden.add(child);
        } else hidden.add(item);
      }
    }
    if (document.body && !control.isConnected) document.body.append(control);
    const label = comparing ? 'Réactiver le filtre' : dribbble ? 'Voir les créations filtrées' : behance ? 'Voir les projets filtrés' : 'Voir les épingles filtrées';
    const text = label + ' · ' + matches.size;
    if (control.textContent !== text) control.textContent = text;
    control.hidden = !enabled || (!comparing && !matches.size);
    control.setAttribute('aria-pressed', String(comparing));
    for (const tile of document.querySelectorAll('[data-unslop-preview]')) {
      if (!comparing || !matches.has(tile)) tile.removeAttribute('data-unslop-preview');
    }
    if (comparing) for (const tile of matches) {
      if (!tile.hasAttribute('data-unslop-preview')) tile.setAttribute('data-unslop-preview','');
    }
    compact(grids, collapsed);
    for (const el of document.querySelectorAll('[' + marker + ']')) {
      if (!hidden.has(el)) el.removeAttribute(marker);
    }
    for (const el of hidden) if (!el.hasAttribute(marker)) el.setAttribute(marker,'');
  }

  window.addEventListener('resize', schedule);
  new MutationObserver(records => {
    if (records.some(r => r.attributeName !== 'style' || r.target.matches('[data-grid-item],[data-test-id="grid-item"]'))) schedule();
  }).observe(document, {
    subtree:true, childList:true, characterData:!!gallery, attributes:true,
    attributeFilter:dribbble
      ? ['href','aria-label','title','alt','data-tags','data-shot-tags','data-title','data-shot-title','data-shot-description','data-shot-id']
      : [...(behance ? ['aria-label','title'] : ['style']),'href','data-test-id','data-grid-item']
  });
  function configure(settings) {
    enabled = settings.enabled !== false;
    if (!enabled) comparing = false;
    mode = Object.hasOwn(modes,settings.mode) ? settings.mode : 'standard';
    schedule();
  }
  chrome.storage.local.get(['enabled','mode']).then(configure);
  chrome.storage.local.onChanged.addListener(() => chrome.storage.local.get(['enabled','mode']).then(configure));
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message === 'stats') reply({count:counted.size,behance:!!behance,dribbble:!!dribbble});
  });
})();
