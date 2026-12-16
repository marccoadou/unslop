// Compare small RGB thumbnails at three crop levels, outside the paint path.
globalThis.unslopVisual = function (refresh) {
  const cache = new Map(), queue = new Map();
  let running = false, generation = 0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 12;
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  function fingerprint(img) {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (Math.min(w,h) < 80) return null;
    const samples = [0,.035,.07].map(margin=>{
      ctx.clearRect(0,0,12,12);
      ctx.drawImage(img,w*margin,h*margin,w*(1-2*margin),h*(1-2*margin),0,0,12,12);
      return ctx.getImageData(0,0,12,12).data;
    });
    let changes = 0;
    for (let i=4;i<576;i+=4) if (Math.abs(samples[0][i]-samples[0][i-4])>18) changes++;
    return changes >= 25 ? {ratio:w/h,samples} : null;
  }
  function similar(a,b) {
    if (Math.abs(a.ratio/b.ratio-1)>.09) return false;
    for (const x of a.samples) for (const y of b.samples) {
      let sum = 0;
      for (let i=0;i<576 && sum<=3456;i++) sum += Math.abs(x[i]-y[i]);
      if (sum<=3456) return true;
    }
    return false;
  }
  async function read(img,src) {
    try { return fingerprint(img); } catch { canvas.width = 12; }
    const url = new URL(src);
    if (url.protocol !== 'https:' || !/(^|\.)(pinimg\.com|behance\.net|dribbble\.com)$/.test(url.hostname)) return null;
    const copy = new Image();
    copy.crossOrigin = 'anonymous';
    copy.referrerPolicy = 'no-referrer';
    copy.src = src;
    await copy.decode();
    return fingerprint(copy);
  }
  function drain() {
    if (running || !queue.size) return;
    running = true;
    requestIdleCallback(async()=>{
      const entry = queue.entries().next().value;
      if (entry) {
        const [src,img] = entry, token = generation;
        queue.delete(src);
        if (img.isConnected && (img.currentSrc || img.src) === src) {
          let value;
          try { value = await read(img,src); } catch { value = null; }
          if (token === generation) {
            let group = src;
            if (value) for (const [key,other] of cache) {
              if (other.value && similar(value,other.value)) { group = other.group; break; }
            }
            cache.set(src,{group,value});
            if (cache.size > 400) cache.delete(cache.keys().next().value);
            if (group !== src || [...tracked.values()].filter(key=>key === src).length > 1) refresh();
          }
        }
      }
      running = false;
      drain();
    },{timeout:500});
  }
  const watch = new IntersectionObserver(entries=>{
    for (const {target:img,isIntersecting} of entries) {
      const src = img.currentSrc || img.src;
      if (isIntersecting && img.complete && src && !cache.has(src)) queue.set(src,img);
      else if (!isIntersecting) queue.delete(src);
    }
    drain();
  },{rootMargin:'500px'});
  const tracked = new Map();
  function group(item) {
    const img = item.querySelector('a:is([href*="/pin/"],[href*="/gallery/"],[href*="/shots/"]) img') ||
      item.querySelector('img:not(.avatar):not([class*="avatar" i])');
    if (!img) return;
    const src = img.currentSrc || img.src;
    if (!src || !img.complete) return;
    if (cache.has(src)) return 'visual:'+cache.get(src).group;
    if (tracked.get(img) !== src) {
      watch.unobserve(img);
      tracked.set(img,src);
      watch.observe(img);
    }
  }
  function prune() {
    for (const [img,src] of tracked) if (!img.isConnected || cache.has(src)) {
      watch.unobserve(img);
      tracked.delete(img);
    }
  }
  function reset() {
    generation++;
    watch.disconnect();
    tracked.clear();
    queue.clear();
    cache.clear();
  }
  return {group,prune,reset};
};
