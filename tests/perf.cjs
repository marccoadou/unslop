const {chromium} = require('playwright');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const dir = path.resolve(process.argv[2] || 'unslop');
  const browser = await chromium.launchPersistentContext('', {
    channel:'chromium', headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]
  });
  try {
    const page = await browser.newPage();
    await page.route('https://www.pinterest.fr/**',route=>route.fulfill({
      contentType:'text/html',body:'<main style="position:relative;height:13000px"></main>'
    }));
    await page.goto('https://www.pinterest.fr/');
    const cdp = await browser.newCDPSession(page);
    await cdp.send('Performance.enable');
    async function metrics() {
      const {metrics} = await cdp.send('Performance.getMetrics');
      return Object.fromEntries(metrics.map(m=>[m.name,m.value]));
    }
    await page.evaluate(()=>{
      const grid=document.querySelector('main');
      grid.innerHTML=Array.from({length:300},(_,i)=>
        `<div data-grid-item style="position:absolute;width:200px;height:220px;transform:translate(${i%6*215}px,${Math.floor(i/6)*236}px)"><div data-test-id="pin"><a href="/pin/${i}/">${'<span>Title</span>'.repeat(20)}</a><span>Normal</span></div></div>`
      ).join('');
    });
    await page.waitForSelector('#unslop-compare',{state:'attached'});
    await page.waitForTimeout(200);
    const before = await metrics();
    const result = await page.evaluate(async()=>{
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      const grid=document.querySelector('main');
      let hits=0,frames=[];
      for(let i=0;i<90;i++) {
        const start=await frame();
        scrollTo(0,i*110);
        const tile=grid.children[i*3];
        tile.firstChild.lastChild.textContent='Sponsorisé';
        const recycled=grid.lastElementChild.cloneNode(true);
        recycled.firstChild.lastChild.textContent='Normal';
        recycled.firstChild.firstChild.href='/pin/'+(500+i)+'/';
        grid.lastElementChild.replaceWith(recycled);
        frames.push((await frame())-start);
        if(getComputedStyle(tile).visibility==='hidden') hits++;
      }
      frames.sort((a,b)=>a-b);
      return {hits,p95FrameMs:+frames[85].toFixed(1)};
    });
    const after = await metrics();
    console.log({...result, scriptMs:Math.round((after.ScriptDuration-before.ScriptDuration)*1000),
      layouts:after.LayoutCount-before.LayoutCount,stylePasses:after.RecalcStyleCount-before.RecalcStyleCount});
    assert.equal(result.hits,90);
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
