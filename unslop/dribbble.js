// Only use metadata belonging to a single shot. The search term, page tags
// and designer's name are deliberately excluded.
(() => {
  const explicit = /\b(?:midjourney|stable diffusion|dall[ ·]?e|comfyui|adobe firefly|leonardo[. ]ai|nano banana|aiart|ai (?:generated|assisted|created|art|illustration|photography|render)|(?:made|generated|created) (?:with|by|using) ai|(?:génér[ée]e?s?|cré[ée]e?s?) (?:par|avec) (?:l['’])?ia)\b/iu;
  const ambiguous = /\b(?:ai|ia|genai|aigc|firefly|prompt engineering)\b/i;
  const clean = text => (text || '').replace(/[-_–—]+/g,' ').replace(/\s+/g,' ').trim();
  const linkSelector = 'a[href*="/shots/"]';
  function shotId(link) {
    return link.pathname.match(/^\/shots\/(\d+)(?:[-/]|$)/)?.[1];
  }
  function matches(item, link, mode) {
    const tags = [item.dataset.tags, item.dataset.shotTags];
    for (const tag of item.querySelectorAll('a[href*="/tags/"],[rel~="tag"],[data-tags],[data-shot-tags]')) {
      tags.push(tag.dataset.tags, tag.dataset.shotTags, tag.pathname?.split('/tags/')[1], tag.textContent);
    }
    if (tags.some(t => explicit.test(clean(t)))) return true;
    if (mode === 'declared') return false;

    const fields = [item.dataset.shotTitle, item.dataset.title, link.title,
      link.getAttribute('aria-label'),link.textContent,
      item.querySelector('.shot-title,[data-shot-title],h2,h3')?.textContent,
      item.querySelector('.shot-description,[data-shot-description]')?.textContent,
      item.dataset.shotDescription, item.querySelector('img:not(.avatar)')?.alt];
    if (fields.some(t => explicit.test(clean(t)))) return true;
    return mode === 'strict' && [...fields,...tags].some(t => ambiguous.test(clean(t)));
  }
  function cards(mode, known, extra) {
    const results = new Map(), seen = new Set();
    const current = shotId(location);
    for (const link of document.querySelectorAll(linkSelector)) {
      const id = shotId(link);
      if (!id || id === current) continue;
      const item = link.closest('li.shot-thumbnail,li[id^="screenshot-"],.shot-thumbnail,li[data-shot-id]') ||
        link.closest('li,article,[role="listitem"],[data-shot-id]');
      if (!item || seen.has(item)) continue;
      seen.add(item);
      if ([...item.querySelectorAll(linkSelector)].some(a => shotId(a) && shotId(a) !== id)) continue;
      if (matches(item,link,mode) || extra(item,id)) results.set(item,id);
    }
    return results;
  }
  globalThis.unslopDribbble = {cards};
})();
