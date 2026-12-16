// Loaded in the isolated world on Behance only.
(() => {
  const explicit = /\b(?:midjourney|stable diffusion|dall[ ·-]?e|comfyui|adobe firefly|leonardo[. ]ai|runway ml|nano banana|sora ai|kling ai|generative ai|ia générative|ai (?:generated|created|assisted|art|artwork|visuals?|illustration|photography|fashion|campaign|animation|video|designs?|images?|characters?|renders?)|(?:generated|created|made) (?:with|by|using) ai|(?:génér[ée]e?s?|cré[ée]e?s?) (?:par|avec) (?:l['’])?ia)\b/iu;
  const ambiguous = /\b(?:ai|ia|genai|aigc|firefly|aiart)\b/i;
  const normalize = text => String(text || '').replace(/[-_–—]+/g,' ').replace(/\s+/g,' ');
  const names = values => Array.isArray(values) ? values.map(v => typeof v === 'string' ? v : v?.name).filter(Boolean).join(' ') : '';
  const levels = {declared:1,standard:2,strict:3};
  function level(row) {
    const labels = normalize([names(row.tools),names(row.tags)].join(' '));
    if (explicit.test(labels) || /\b(?:ai|ia|genai|aigc|aiart)\b/i.test(labels)) return 1;
    const title = normalize(row.name);
    if (explicit.test(title)) return 2;
    if (ambiguous.test(title)) return 3;
    return 0;
  }
  function cards(mode, known, extra) {
    const matches = new Map();
    const seen = new Set();
    for (const link of document.querySelectorAll('a[href*="/gallery/"]')) {
      const id = link.pathname.match(/^\/gallery\/(\d+)(?:\/|$)/)?.[1];
      if (!id) continue;
      const item = link.closest('[class*="Layout-gridItem-"]') ||
        link.closest('[class*="ProjectCover-root-"],[class*="ProjectCoverNeue-root-"],.qa-search-project-item,article,[role="article"]');
      if (!item || seen.has(item)) continue;
      seen.add(item);
      const links = [...item.querySelectorAll('a[href*="/gallery/"]')];
      if (links.some(a => a.pathname.split('/')[2] !== id)) continue;
      const title = item.querySelector('[class*="Title-title-"]')?.textContent ||
        item.querySelector('[class*="ProjectCoverNeue-root-"]')?.getAttribute('aria-label') ||
        item.getAttribute('aria-label') || link.title || link.textContent;
      const tags = [...item.querySelectorAll('a[rel="tag"],a[href*="/tools/"]')].map(a=>a.textContent);
      const rank = Math.min(known.get(id) || Infinity, level({name:title,tags}) || Infinity);
      if (rank <= levels[mode] || extra(item,id)) matches.set(item,id);
    }
    return matches;
  }
  globalThis.unslopBehance = {cards,level};
})();
