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
  let blocked = new Set(), dedupe = true, floating = false;
  const platform = dribbble ? 'dribbble' : behance ? 'behance' : 'pinterest';
  let trusted = new Set(), keywords = [];
  let quickBlock = true, preload = true, visual = false;
  const fingerprints = globalThis.unslopVisual(schedule);
  const labels = {ad:'Sponsorisé',ai:'IA détectée',duplicate:'Doublon',visual:'Doublon visuel',blocked:'Créateur bloqué',keyword:'Mot-clé'};
  const observed = new Set(), reasons = new Map();
  let revision = 0;
  function record(id, reason) {
    if (!id || comparing || !enabled) return;
    observed.add(id);
    if (!reason) return;
    counted.add(id);
    if (!reasons.has(id)) reasons.set(id,reason);
  }
  function report() {
    const totals = {ad:0,ai:0,blocked:0,duplicate:0,keyword:0};
    for (const reason of reasons.values()) if (Object.hasOwn(totals,reason)) totals[reason]++;
    return {total:observed.size,filtered:reasons.size,totals};
  }
  function creator(name) {
    if (typeof name !== 'string' || (!blocked.size && !trusted.size)) return '';
    const key = platform+':'+name.replace(/^@/,'').toLowerCase();
    return blocked.has(key) ? 'blocked' : trusted.has(key) ? 'trusted' : '';
  }
  function cardCreator(item) {
    if (!blocked.size && !trusted.size) return '';
    const direct = creator(item.dataset.username);
    if (direct) return direct;
    for (const link of item.querySelectorAll('a[href]')) {
      const local = link.hostname?.replace(/^www\./,'') === location.hostname.replace(/^www\./,'');
      if (!local && !(platform === 'pinterest' && /(^|\.)pinterest\.(com|co\.uk|fr|ca|de|es|it)$/.test(link.hostname))) continue;
      const rule = creator(link.pathname?.match(/^\/([\w.-]+)\/?$/)?.[1]);
      if (rule) return rule;
    }
    return '';
  }
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
  function containsKeyword(text) {
    if (!keywords.length || !text) return false;
    const value = normalize(text);
    return keywords.some(word=>value.includes(word));
  }
  function keywordCard(item) {
    if (!keywords.length) return false;
    const fields = [item.dataset.tags,item.dataset.shotTags,item.dataset.shotTitle,item.dataset.shotDescription];
    for (const node of item.querySelectorAll('h2,h3,[data-test-id="pinTitle"],a[href*="/pin/"],a[href*="/shots/"],a[href*="/gallery/"],a[rel~="tag"],.shot-description,img[alt]:not(.avatar)')) {
      fields.push(node.textContent,node.title,node.alt,node.getAttribute('aria-label'));
    }
    return fields.some(containsKeyword);
  }
  function imageKey(src) {
    return typeof src === 'string' && src.match(/^https:\/\/i\.pinimg\.com\/(?:originals|\d+x(?:\d+)?(?:_RS)?)\/([a-f0-9/]{12,})\.\w+/i)?.[1];
  }
  const anchorText = new Map();
  const images = new Map(), owners = new Map(), anchors = new Set(), pages = new Map();
  const promoted = new Set();
  const anonymousAds = new WeakMap();
  function remember(id, type, isPromoted) {
    revision++;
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
          if (!behance && row.id && row.type === 'pin' && typeof row.pinner?.username === 'string') {
            owners.set(String(row.id),row.pinner.username);
          }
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
  const measured = new Set(), sizeDirty = new WeakSet();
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
        tile.removeAttribute('data-unslop-shrink');
      }
    }
    for (const tile of collapsed) {
      if (!tile.hasAttribute(masked)) tile.setAttribute(masked,'');
      // Let auto-sized masonry cells report a small, nonzero height to
      // Pinterest's own observer. Never shift fixed-coordinate siblings.
      if (measured.has(tile) && !compactGrid && !sizeDirty.has(tile)) continue;
      sizeDirty.delete(tile);
      const shrink = !compactGrid && tile.matches(gridSelector) && (!tile.style.height || tile.style.height === 'auto');
      tile.toggleAttribute('data-unslop-shrink',shrink);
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
  let comparing = false, canCompare = false;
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
    revision++;
    fingerprints.reset();
    observed.clear();
    reasons.clear();
    excluded.clear();
    images.clear();
    pages.clear();
    owners.clear();
    anchors.clear();
    anchorText.clear();
    panelDirty = true;
  }
  function sendPolicy() {
    if (gallery) return;
    document.dispatchEvent(new CustomEvent('unslop:policy', {detail:{
      active:enabled && !comparing, ads:hideAds, preload, keywords:keywords.length > 0, types:[...modes[mode]]
    }}));
  }
  if (!gallery) {
    document.addEventListener('unslop:ready',sendPolicy);
    document.addEventListener('unslop:classify', ({detail})=>{
      if (!enabled || comparing || !Array.isArray(detail)) return;
      resetRoute();
      revision++;
      const batch = new Set();
      for (const pin of detail) {
        if (!pin || typeof pin.id !== 'string') continue;
        anchors.delete(pin.id);
        anchorText.delete(pin.id);
        if (typeof pin.owner === 'string') owners.set(pin.id,pin.owner);
        const rule = creator(pin.owner);
        if (pin.reason !== 'ad') {
          if (rule === 'trusted') pin.reason = '';
          else if (rule === 'blocked') pin.reason = rule;
          else if (!pin.reason && containsKeyword(pin.text)) pin.reason = 'keyword';
        }
        if (!pin.reason && dedupe) {
          const key = imageKey(pin.image);
          // Re-reading the same response (e.g. a fetch clone) is not a
          // second page. Only compare page cursors when both are known.
          const repeated = pin.page && pages.has(pin.id) && pages.get(pin.id) !== pin.page;
          if (batch.has(pin.id) || repeated || (key && images.has(key) && images.get(key) !== pin.id)) pin.reason = 'duplicate';
          else {
            batch.add(pin.id);
            if (pin.page) pages.set(pin.id,pin.page);
            if (key) images.set(key,pin.id);
          }
        }
        record(pin.id,pin.reason);
      }
      document.dispatchEvent(new CustomEvent('unslop:classified',{detail:detail.map(pin=>pin?.reason)}));
      while (pages.size > 5000) pages.delete(pages.keys().next().value);
      while (images.size > 5000) images.delete(images.keys().next().value);
      while (owners.size > 5000) owners.delete(owners.keys().next().value);
    });
    document.addEventListener('unslop:anchor', ({detail})=>{
      if (detail?.reason === 'keyword' && typeof detail.id === 'string' && typeof detail.text === 'string') {
        anchorText.set(detail.id,detail.text);
        if (anchorText.size > 100) anchorText.delete(anchorText.keys().next().value);
      }
      if (detail?.reason === 'duplicate' && typeof detail.id === 'string') {
        anchors.add(detail.id);
        if (anchors.size > 5000) anchors.delete(anchors.values().next().value);
      }
      schedule();
    });
    document.addEventListener('unslop:removed', event=>{
      resetRoute();
      if (!Array.isArray(event.detail)) return;
      for (const entry of event.detail) {
        if (!Array.isArray(entry)) continue;
        const [id,url,ad,type,reason,owner,text] = entry;
        if (typeof id !== 'string' || !/^[\w-]{1,256}$/.test(id)) continue;
        excluded.set(id,{url,ad,type,reason,owner,text});
        record(id,reason);
        if (excluded.size > 100) excluded.delete(excluded.keys().next().value);
      }
      panelDirty = true;
      schedule();
    });
  }
  let panelRows = [];
  function updatePanel() {
    if (gallery) return 0;
    resetRoute();
    if (panelDirty) {
      panelRows = [...excluded].filter(([,p])=> (hideAds && p.ad) ||
        (p.reason === 'duplicate' && dedupe) || creator(p.owner) === 'blocked' ||
        (creator(p.owner) !== 'trusted' && (modes[mode].includes(p.type) ||
          (p.reason === 'keyword' && containsKeyword(p.text)))));
      panelDirty = false;
      panel.replaceChildren();
    }
    const rows = panelRows;
    if (!enabled || !comparing || !rows.length) panel.remove();
    else if (!panel.childElementCount || !panel.isConnected) {
      panel.replaceChildren();
      const heading = document.createElement('strong');
      heading.textContent = 'Épingles filtrées récemment';
      panel.append(heading);
      for (const [id,{url,ad,reason}] of rows.slice().reverse()) {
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
        card.append(reason === 'keyword' ? 'Mot-clé' : reason === 'blocked' ? 'Créateur bloqué' : reason === 'duplicate' ? 'Doublon' : ad && hideAds ? 'Sponsorisé' : 'Modifiée par IA');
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
    revision++;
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
    const image = item.querySelector('a[href*="/pin/"] img[src*="i.pinimg.com"]');
    const result = {rule:cardCreator(item),keyword:keywordCard(item),image:imageKey(image?.src),ids:[...ids], ad:hasAdLabel(item),
      collection:links > 1 || item.querySelectorAll('[data-test-id="pin"]').length > 1};
    signals.set(item,result);
    return result;
  }
  function anonymousId(item) {
    if (!anonymousAds.has(item)) anonymousAds.set(item, Symbol());
    return anonymousAds.get(item);
  }
  function pinReason(pin) {
    // Signals disappear on tile reuse. A revision covers the changes that
    // have no DOM mutation, such as new metadata and site preferences.
    if (pin.revision !== revision) {
      pin.reason = classifyPin(pin);
      pin.revision = revision;
    }
    return pin.reason;
  }
  function classifyPin(pin) {
    if (hideAds && (pin.ad || (promoted.size && pin.ids.some(id=>promoted.has(id))))) return 'ad';
    if (pin.collection) return '';
    const rule = creator(owners.get(pin.ids[0])) || pin.rule;
    if (rule === 'trusted') return '';
    if (rule === 'blocked') return rule;
    if (types.size && pin.ids.some(id=>modes[mode].includes(types.get(id)))) return 'ai';
    return pin.keyword || containsKeyword(anchorText.get(pin.ids[0])) ? 'keyword' : '';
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
  let lastBadge, badgeTimer;
  function refreshBadge() {
    const badge = enabled && !comparing ? counted.size : 0;
    if (lastBadge === badge) return;
    lastBadge = badge;
    if (!badgeTimer) badgeTimer = setTimeout(()=>{
      badgeTimer = null;
      if (chrome.runtime?.id) chrome.runtime.sendMessage({badge:lastBadge}).catch(()=>{});
    },150);
  }
  // The hover control lives outside the host grid so it never changes
  // tile measurements or navigates to the underlying publication.
  const block = document.createElement('button');
  block.id = 'unslop-block';
  block.type = 'button';
  let hovered, account;
  function dismiss() {
    hovered = null;
    block.remove();
  }
  function author(tile) {
    const pin = !gallery && inspect(tile);
    if (pin?.collection) return;
    const known = owners.get(pin?.ids[0]) || tile.dataset.username;
    if (known) return known;
    const names = new Set();
    for (const link of tile.querySelectorAll('a[href]')) {
      if (link.hostname?.replace(/^www\./,'') !== location.hostname.replace(/^www\./,'')) continue;
      const name = link.pathname?.match(/^\/([\w.-]+)\/?$/)?.[1];
      if (name && !/^(search|pin|explore|ideas|shots|gallery|tags|settings|today|business)$/i.test(name)) names.add(name);
    }
    if (names.size === 1) return [...names][0];
  }
  document.addEventListener('pointerover',event=>{
    if (!enabled || !quickBlock || event.pointerType === 'touch' || event.target === block) return;
    const tile = gallery ? event.target.closest('[class*="Layout-gridItem-"],[class*="ProjectCover-root-"],.shot-thumbnail,li[data-shot-id],li[id^="screenshot-"],article,[role="article"]') :
      event.target.closest(gridSelector) || event.target.closest(pinSelector);
    if (tile === hovered) return;
    dismiss();
    if (!tile || (!gallery && !candidates.has(tile))) return;
    if (gallery && !tile.querySelector(behance ? 'a[href*="/gallery/"]' : 'a[href*="/shots/"]')) return;
    const name = author(tile);
    if (!name || !/^[\w.-]{1,100}$/.test(name) || creator(name) === 'blocked') return;
    account = name.toLowerCase();
    hovered = tile;
    block.textContent = 'Bloquer @'+name;
    const rect = tile.getBoundingClientRect();
    block.style.left = Math.max(4,rect.left+8)+'px';
    block.style.top = Math.max(4,rect.top+8)+'px';
    document.body.append(block);
  },true);
  window.addEventListener('scroll',dismiss,true);
  window.addEventListener('resize',dismiss);
  block.onclick = async event=>{
    event.stopPropagation();
    if (!event.isTrusted || !hovered?.isConnected || author(hovered)?.toLowerCase() !== account) return dismiss();
    const key = platform+':'+account;
    dismiss();
    const {blocked=[],trusted=[]} = await chrome.storage.local.get(['blocked','trusted']);
    await chrome.storage.local.set({blocked:[...new Set([...blocked,key])],trusted:trusted.filter(x=>x!==key)});
  };
  document.addEventListener('load',event=>{
    if (visual && enabled && dedupe && event.target instanceof HTMLImageElement) schedule();
  },true);
  let placements = new WeakMap();
  let lastPreview = new Set(), lastHidden = new Set();
  function render() {
    pending = false;
    if (!dribbble && (gallery || scriptsDirty)) {
      scriptsDirty = false;
      initialData();
    }
    const hidden = new Set(), grids = new Set(), collapsed = new Set();
    resetRoute();
    const seen = new Set();
    function duplicate(key) {
      if (!dedupe || !key) return false;
      if (seen.has(key)) return true;
      seen.add(key);
      return false;
    }
    if (visual) fingerprints.prune();
    const diagnostics = new Map();
    function finish(item,reason) {
      if (!reason && visual && dedupe && duplicate(fingerprints.group(item))) reason = 'visual';
      if (reason && comparing) diagnostics.set(item,labels[reason]);
      return reason;
    }
    const matches = new Set();
    if (enabled && gallery) {
      const filtered = gallery.cards(mode,types,(item,id,ai)=>{
        const rule = cardCreator(item);
        let reason = '';
        if (rule === 'blocked') reason = rule;
        else if (rule !== 'trusted') reason = ai ? 'ai' : keywordCard(item) ? 'keyword' : '';
        if (!reason && duplicate(id)) reason = 'duplicate';
        reason = finish(item,reason);
        record(id,reason === 'visual' ? 'duplicate' : reason);
        return !!reason;
      });
      for (const item of filtered.keys()) {
        matches.add(item);
        if (!comparing) {
          hidden.add(item);
        }
      }
    } else if (enabled) {
      if (rebuild) indexPins();
      const anchorCopies = new Map();
      if (dedupe && anchors.size) for (const item of candidates) {
        const {ids} = inspect(item);
        if (ids.length === 1 && anchors.has(ids[0])) anchorCopies.set(ids[0],(anchorCopies.get(ids[0]) || 0)+1);
      }
      for (const item of candidates) {
        const pin = inspect(item);
        const id = pin.ids[0];
        let reason = pinReason(pin);
        if (!reason && dedupe && !pin.collection && pin.ids.length === 1 &&
            (anchorCopies.get(id) === 1 || duplicate(id) || duplicate(pin.image && 'image:'+pin.image))) reason = 'duplicate';
        if (!pin.collection) reason = finish(item,reason);
        else if (reason && comparing) diagnostics.set(item,labels[reason]);
        if (pin.recorded !== revision || reason !== pin.lastReason) {
          if (!pin.collection || reason) record(id || anonymousId(item),reason === 'visual' ? 'duplicate' : reason);
          pin.recorded = revision;
          pin.lastReason = reason;
        }
        if (!reason) continue;
        matches.add(item);
        if (comparing) continue;
        if (!placements.has(item)) placements.set(item,getComputedStyle(item).position === 'absolute');
        if (placements.get(item)) {
          if (compactGrid) grids.add(item.parentElement);
          collapsed.add(item);
        } else hidden.add(item);
      }
    }
    if (document.body && !control.isConnected) document.body.append(control);
    const label = comparing ? 'Réactiver le filtre' : dribbble ? 'Voir les créations filtrées' : behance ? 'Voir les projets filtrés' : 'Voir les épingles filtrées';
    const total = matches.size + updatePanel();
    if (floating || comparing) updateCounter(label,total);
    refreshBadge();
    canCompare = enabled && (comparing || total > 0);
    const hideControl = !enabled || (!comparing && (!floating || !total));
    if (control.hidden !== hideControl) control.hidden = hideControl;
    if (control.getAttribute('aria-pressed') !== String(comparing)) control.setAttribute('aria-pressed', String(comparing));
    for (const tile of lastPreview) {
      if (!comparing || !matches.has(tile)) {
        tile.removeAttribute('data-unslop-preview');
        tile.removeAttribute('data-unslop-relative');
      }
    }
    if (comparing) for (const tile of matches) {
      if (!lastPreview.has(tile) && getComputedStyle(tile).position === 'static') tile.setAttribute('data-unslop-relative','');
      const label = diagnostics.get(tile) || 'Filtré';
      if (tile.getAttribute('data-unslop-preview') !== label) tile.setAttribute('data-unslop-preview',label);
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

  window.addEventListener('resize', ()=>{ placements = new WeakMap(); schedule(); });
  window.addEventListener('pageshow', event=>{ if (event.persisted) { lastBadge = undefined; schedule(); } });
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
      if (r.attributeName === 'style' || r.attributeName === 'class') {
        placements.delete(target);
        if (measured.has(target)) sizeDirty.add(target);
        if (r.attributeName === 'class' && !candidates.has(target)) continue;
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
            placements.delete(node);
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
      if (enabled && !comparing && candidates.has(tile) && pinReason(inspect(tile))) {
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
    attributeFilter:['data-username','src',...(dribbble
      ? ['href','aria-label','title','alt','data-tags','data-shot-tags','data-title','data-shot-title','data-shot-description','data-shot-id']
      : [...(behance ? ['aria-label','title'] : ['style','class','alt','title','aria-label','data-is-promoted','data-pin-id','data-test-pin-id']),'href','data-test-id','data-grid-item'])]
  });
  function configure(settings) {
    revision++;
    const profile = settings['profile:'+platform] || {};
    enabled = settings.enabled !== false && profile.mode !== 'off';
    trusted = new Set(settings.trusted || []);
    keywords = (profile.words || '').split(',').map(normalize).filter(Boolean);
    quickBlock = settings.quickBlock !== false;
    preload = settings.preload !== false;
    dismiss();
    floating = settings.floating === true;
    blocked = new Set(settings.blocked || []);
    for (const tile of candidates) signals.delete(tile);
    dedupe = profile.duplicates === 'hide' || (profile.duplicates !== 'show' && settings.dedupe !== false);
    visual = settings.visual === true && enabled && dedupe;
    if (!visual) fingerprints.reset();
    if (!dedupe) { images.clear(); pages.clear(); anchors.clear(); }
    globalThis.unslopNativeFilter?.(enabled && settings.autoLessAI !== false);
    hideAds = settings.hideAds !== false;
    if (compactGrid !== (settings.legacyCompact === true)) {
      compactGrid = settings.legacyCompact === true;
      resizeObserver.disconnect();
      for (const tile of measured) sizeDirty.add(tile);
      if (compactGrid) for (const tile of measured) resizeObserver.observe(tile);
    }
    if (!enabled) comparing = false;
    mode = Object.hasOwn(modes,profile.mode) ? profile.mode : Object.hasOwn(modes,settings.mode) ? settings.mode : 'standard';
    panelDirty = true;
    sendPolicy();
    schedule();
  }
  const loadSettings = () => chrome.storage.local.get(null).then(configure);
  loadSettings();
  chrome.storage.local.onChanged.addListener(changes=>{
    if (Object.keys(changes).some(key=>!key.startsWith('profile:') || key === 'profile:'+platform)) loadSettings();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message === 'compare' && enabled) { control.click(); reply(true); }
    if (message === 'stats') reply({report:report(),comparing,canCompare,count:counted.size,behance:!!behance,dribbble:!!dribbble});
  });
})();
