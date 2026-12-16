import { chromium } from 'playwright';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

async function enableFloating(ctx) {
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await worker.evaluate(()=>chrome.storage.local.set({floating:true}));
}

for (const folder of ['.', 'unslop']) test('Unslop from ' + folder, {timeout:30000}, async t => {
  const dir=path.resolve(folder);
  const ctx=await chromium.launchPersistentContext('', {
    channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]
  });
  t.after(()=>ctx.close());
  await enableFloating(ctx);
  const page=await ctx.newPage();
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const card=id=>`<div data-grid-item data-test-id="grid-item"><a href="/pin/${id}/">${id}</a></div>`;
  const pin=(id,type)=>({id:String(id),digital_media_source_type:type});
  await ctx.route('https://www.pinterest.fr/**',route=>{
    const url=route.request().url();
    if(url.includes('/resource/'))return route.fulfill({json:{resource_response:{data:{results:
      url.includes('Homefeed')?[pin(2,16),pin(3,15),pin(4,8),{id:"ad_123",is_promoted:true}]:[pin(5,18),pin(6,12),pin(7,17)]}}}});
    return route.fulfill({contentType:'text/html',body:`<script type="application/json" id="__PWS_INITIAL_PROPS__">${JSON.stringify([pin(1,11)])}</script>
    <script type="application/json">[{"id":"ad-42","is_promoted":true},{"id":"42","is_promoted":false}]</script>
    <main>${[1,2,3,4].map(card).join('')}</main><a href="/pin/1/">detail</a>`});
  });
  await page.goto('https://www.pinterest.fr/');
  const hidden=page.locator('[data-unslop-hidden]');
  await hidden.first().waitFor({state:'attached'});
  assert.equal(await page.getByText('detail').isVisible(),true);
  await page.evaluate(async html=>{
    const json=await (await fetch('/resource/UserHomefeedResource/get/')).json();
    if(json.resource_response.data.results.length!==4)throw Error('modified response');
    const req=new XMLHttpRequest();
    req.open('GET','/resource/RelatedModulesResource/get/');
    req.responseType='json';
    req.send();
    document.querySelector('main').insertAdjacentHTML('beforeend',html);
  },[5,6,7].map(card).join(''));
  await hidden.nth(4).waitFor({state:'attached'});
  assert.deepEqual(await hidden.allTextContents(),['1','2','5','6','7']);
  const compare=page.getByRole('button',{name:/Voir les épingles filtrées · 5/});
  await compare.click();
  const marked=page.locator('[data-unslop-preview]');
  await marked.nth(4).waitFor();
  assert.equal(await hidden.count(),0);
  assert.deepEqual(await marked.allTextContents(),['1','2','5','6','7']);
  await page.getByRole('button',{name:/Réactiver le filtre/}).click();
  await hidden.nth(4).waitFor({state:'attached'});
  assert.equal(await marked.count(),0);
  const popup=await ctx.newPage();
  await popup.goto('chrome://extensions/');
  const id=await popup.locator('extensions-item').filter({hasText:'Unslop'}).getAttribute('id');
  await popup.goto('chrome-extension://'+id+(folder === '.' ? '/unslop/popup.html' : '/popup.html'));
  await page.bringToFront();
  await popup.locator('#count').getByText('5').waitFor();
  await popup.locator('input[value=strict]').check();
  await hidden.nth(5).waitFor({state:'attached'});
  await popup.locator('input[value=declared]').check();
  await hidden.nth(4).waitFor({state:'detached'});
  assert.deepEqual(await hidden.allTextContents(),['1','5','6','7']);
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  await popup.locator('#enabled').check();
  await hidden.nth(3).waitFor({state:'attached'});
  await page.locator('main a').first().evaluate(el=>el.href='/pin/99/');
  await hidden.nth(3).waitFor({state:'detached'});
  await popup.locator('summary').click();
  assert.equal(await popup.locator('#compactGrid').isChecked(),false);
  await popup.locator('#compactGrid').check();
  // Pinterest keeps explicit coordinates even when rows outside the viewport
  // are unmounted. A gap must not be mistaken for one giant hidden pin.
  await page.evaluate(html=>{
    const grid=document.querySelector('main');
    grid.innerHTML=html;
    grid.style.cssText='position:relative;height:3600px';
    const positions=[[0,0],[0,200],[240,0],[240,200],[0,1400]];
    [...grid.children].forEach((el,i)=>{
      const [x,y]=positions[i];
      el.style.cssText='position:absolute;width:220px;transform:translate('+x+'px,'+y+'px)';
      el.firstChild.style.cssText='height:184px;display:block';
    });
  },[1,4,8,9,10].map(card).join(''));
  const tiles=page.locator('main > div');
  const positions=()=>tiles.evaluateAll(items=>items.map(el=>Math.round(el.getBoundingClientRect().top-el.parentElement.getBoundingClientRect().top)));
  await page.waitForFunction(()=>document.querySelector('main > div').getBoundingClientRect().height===184);
  await page.waitForFunction(()=>document.querySelector('main > div:nth-child(2)').getBoundingClientRect().top===document.querySelector('main').getBoundingClientRect().top);
  assert.deepEqual(await positions(),[0,0,0,200,1200]);
  assert.equal(await tiles.first().isVisible(),false);
  assert.equal(await tiles.nth(1).evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.left+10,rect.top+10));
  }),true);
  await tiles.nth(1).evaluate(el=>el.remove());
  await page.evaluate(()=>window.scrollTo(0,1050));
  const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await settle();
  assert.deepEqual(await positions(),[0,0,200,1200]);
  await tiles.first().locator('a').evaluate(a=>a.style.height='244px');
  await page.waitForFunction(()=>document.querySelector('main').lastElementChild.style.getPropertyValue('--unslop-y')==='-260px');
  assert.deepEqual(await positions(),[0,0,200,1140]);
  await tiles.first().locator('a').evaluate(a=>a.style.height='184px');
  await page.setViewportSize({width:980,height:600});
  await settle();
  assert.deepEqual(await positions(),[0,0,200,1200]);
  await page.locator('#unslop-compare').click();
  await marked.first().waitFor({state:'attached'});
  assert.deepEqual(await positions(),[0,0,200,1400]);
  await page.locator('#unslop-compare').click();
  await marked.first().waitFor({state:'detached'});
  assert.deepEqual(await positions(),[0,0,200,1200]);
  await tiles.first().locator('a').evaluate(a=>a.href='/pin/101/');
  await settle();
  assert.deepEqual(await positions(),[0,0,200,1400]);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.evaluate(html=>{
    const grid=document.querySelector('main');
    grid.innerHTML=html;
    grid.style.position='relative';
    [...grid.children].forEach((el,i)=>{
      el.style.cssText='position:absolute;height:184px;transform:translateY('+i*200+'px)';
    });
  },[1,4,5,8].map(card).join(''));
  await page.waitForFunction(()=>document.querySelector('main').lastElementChild.style.getPropertyValue('--unslop-y')==='-400px');
  await page.locator('#unslop-compare').click();
  await marked.nth(1).waitFor();
  await popup.locator('#enabled').uncheck();
  await page.locator('#unslop-compare').waitFor({state:'hidden'});
  assert.equal(await marked.count(),0);
  await page.waitForFunction(()=>!document.querySelector('[style*="--unslop-y"]'));
  assert.equal(await hidden.count(),0);
  await page.evaluate(html=>document.querySelector('main').innerHTML=html,
    ['ad-42','ad_123',42,1].map(card).join('') +
    '<div data-grid-item><a href="https://example.org">Store</a><span>Sponsorisé&#8203;</span></div>' +
    '<div data-grid-item><a href="/pin/100/">Sponsored design</a></div>');
  await popup.locator('#enabled').check();
  await hidden.nth(3).waitFor({state:'attached'});
  assert.deepEqual(await hidden.allTextContents(),['ad-42','ad_123','1','StoreSponsorisé\u200b']);
  await page.getByRole('button',{name:'Voir les épingles filtrées · 4'}).click();
  await marked.nth(3).waitFor();
  await page.locator('#unslop-compare').click();
  await hidden.nth(3).waitFor({state:'attached'});
  // Unmarked sibling ads and native translated cards must not be skipped
  // when moving pins up the column.
  await page.evaluate(html=>{
    const main=document.querySelector('main');
    main.innerHTML=html;
    [...main.children].forEach((el,i)=>{
      el.style.cssText='position:absolute;width:220px;height:124px;transform:translateY('+i*140+'px)';
    });
  },card(1)+'<div style=""><a href="/pin/55/">Brand</a><span>Spon&#8203;sorisé</span></div>'+card(42)+card(43));
  await settle();
  assert.equal(await tiles.nth(1).isVisible(),false);
  assert.deepEqual(await positions(),[0,140,0,140]);
  await popup.locator('#compactGrid').uncheck();
  await page.waitForFunction(()=>!document.querySelector('[style*="--unslop-y"]'));
  assert.deepEqual(await positions(),[0,140,280,420]);
  assert.equal(await tiles.nth(1).isVisible(),false);
  assert.equal(await tiles.first().isVisible(),false);
  await popup.locator('#compactGrid').check();
  await page.waitForFunction(()=>document.querySelector('[style*="--unslop-y"]'));
  assert.deepEqual(await positions(),[0,140,0,140]);
  await page.locator('#unslop-compare').click();
  await marked.nth(1).waitFor({state:'attached'});
  assert.deepEqual(await positions(),[0,140,280,420]);
  await page.locator('#unslop-compare').click();
  await marked.first().waitFor({state:'detached'});
  await tiles.nth(1).evaluate(el=>el.innerHTML='<a href="/pin/54/">Ordinary card</a>');
  await settle();
  assert.equal(await tiles.nth(1).isVisible(),true);
  assert.deepEqual(await positions(),[0,140,280,420]);
  await tiles.nth(1).evaluate(el=>{
    el.setAttribute('data-grid-item','true');
    el.style.transform='none';
    el.style.translate='0px 140px';
  });
  await settle();
  assert.deepEqual(await positions(),[0,140,280,420]);
  // A promoted carousel can explicitly restore visibility on its descendants.
  // Compare actual pixels with the ad removed from paint, including the area
  // below the shorter replacement tile.
  await page.evaluate(html=>{
    const grid=document.querySelector('main');
    grid.innerHTML=html;
    grid.style.cssText='position:relative;width:220px;height:560px;background:white';
    [...grid.children].forEach((el,i)=>{
      el.style.cssText='position:absolute;width:220px;height:'+(i?120:380)+'px;transform:translateY('+(i*396)+'px)';
    });
  },'<div data-grid-item><div style="background:red;height:100%;visibility:visible!important;pointer-events:auto!important"><a href="/pin/ad-42/">Brand</a><span>Sponsorisé</span></div></div>'+card(42));
  await page.locator('[data-unslop-masked]').waitFor({state:'attached'});
  const grid=page.locator('main');
  assert.equal(await tiles.first().evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.left+10,rect.top+250));
  }),false);
  const actual=await grid.screenshot();
  await tiles.first().evaluate(el=>el.style.setProperty('opacity','0','important'));
  assert.ok(actual.equals(await grid.screenshot()),'Sponsored pixels leaked behind the next tile');
  await tiles.first().evaluate(el=>el.style.removeProperty('opacity'));
  await page.locator('#unslop-compare').click();
  await marked.first().waitFor({state:'attached'});
  assert.equal(await tiles.first().evaluate(el=>getComputedStyle(el).opacity),'1');
  assert.equal(await tiles.first().evaluate(el=>getComputedStyle(el).clipPath),'none');
  assert.deepEqual(await positions(),[0,396]);
  await page.locator('#unslop-compare').click();
  await marked.first().waitFor({state:'detached'});
  await tiles.first().evaluate(el=>{
    el.innerHTML='<a href="/pin/44/"><span>Brand</span><span class="badge">Ordinaire</span></a><a href="/pin/45/">Slide 2</a>';
  });
  await page.locator('[data-unslop-masked]').waitFor({state:'detached'});
  await tiles.first().locator('.badge').evaluate(el=>el.firstChild.data='Sponsorisé\u200b');
  await page.locator('[data-unslop-masked]').waitFor({state:'attached'});
  await popup.locator('summary').click();
  await popup.locator('#hideAds').uncheck();
  await page.locator('[data-unslop-masked]').waitFor({state:'detached'});
  await popup.locator('#hideAds').check();
  await page.evaluate(html=>document.querySelector('main').innerHTML=html,
    card(301)+card(302)+card(303)+card(304)+card(305)+card(306));
  await settle();
  const firstFrame=await page.evaluate(async()=>{
    const items=[...document.querySelector('main').children];
    items[0].firstChild.setAttribute('aria-label','Sponsorisé par Studio');
    items[1].dataset.testPinId='ad_123';
    items[2].innerHTML='<div>Studio <b>Spon</b><i>sorisé</i></div><div data-test-id="pin-promoted-indicator"></div>';
    items[3].innerHTML='<span>Studio<br>Sponsorisé</span>';
    items[4].innerHTML='<h3>Sponsored design</h3>';
    items[5].innerHTML='<a href="/pin/306/">Ordinary</a><a href="/pin/ad-42/">Slide</a>';
    await new Promise(resolve=>requestAnimationFrame(resolve));
    return items.map(el=>getComputedStyle(el).visibility==='hidden'||getComputedStyle(el).display==='none');
  });
  assert.deepEqual(firstFrame,[true,true,true,true,false,true]);
  await tiles.first().locator('a').evaluate(el=>el.removeAttribute('aria-label'));
  await settle();
  assert.equal(await tiles.first().isVisible(),true);
  await page.evaluate(html=>document.querySelector('main').innerHTML=html,card(1)+card('ad-42'));
  await hidden.nth(1).waitFor({state:'attached'});
  await popup.locator('#hideAds').uncheck();
  await hidden.nth(1).waitFor({state:'detached'});
  assert.deepEqual(await hidden.allTextContents(),['1']);
  await popup.reload();
  await popup.waitForFunction(()=>!document.querySelector('#hideAds').checked);
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  const project=(id,title)=>`<div class="Layout-gridItem-x" role="article"><div class="ProjectCover-root-x"><a class="Title-title-x" href="/gallery/${id}/art?tracking_source=midjourney">${title}</a></div></div>`;
  await ctx.route('https://www.behance.net/**',route=>{
    if (route.request().url().endsWith('/graphql')) return route.fulfill({json:{
      data:{project:{id:5,__typename:'Project',tools:[{name:'Midjourney'}]}}
    }});
    return route.fulfill({contentType:'text/html',body:`
      <script id="beconfig-store_state" type="application/json">{"items":[{"id":1,"covers":{},"tags":["AI art"]}]}</script>
      <main class="CSSGrid-grid-x">${project(1,'Studio')}${project(2,'AI-generated visuals')}${project(3,'Brand (AI)')}${project(4,'Portrait')}</main>
      <a href="/gallery/1/studio">Main project</a>`});
  });
  await page.goto('https://www.behance.net/search/projects/midjourney');
  await popup.locator('#enabled').check();
  await hidden.first().waitFor({state:'attached'});
  assert.deepEqual(await hidden.allTextContents(),['Studio']);
  await popup.locator('input[value=standard]').check();
  await hidden.nth(1).waitFor({state:'attached'});
  assert.equal(await page.getByText('Main project').isVisible(),true);
  await page.getByRole('button',{name:'Voir les projets filtrés · 2'}).click();
  await marked.nth(1).waitFor();
  await page.evaluate(async html=>{
    await fetch('/graphql',{method:'POST'});
    document.querySelector('main').insertAdjacentHTML('beforeend',html);
  },project(5,'Landscape'));
  await marked.nth(2).waitFor();
  await page.getByRole('button',{name:'Réactiver le filtre · 3'}).click();
  await hidden.nth(2).waitFor({state:'attached'});
  await popup.locator('input[value=strict]').check();
  await hidden.nth(3).waitFor({state:'attached'});
  assert.deepEqual(await hidden.allTextContents(),['Studio','AI-generated visuals','Brand (AI)','Landscape']);
  await popup.getByText('projets masqués depuis le chargement').waitFor();
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  const shot=(id,title,extra='')=>`<li id="screenshot-${id}" class="shot-thumbnail">
    <a href="/shots/${id}-work?search=midjourney" aria-label="View ${title}">${title}</a>
    <a href="/designer">Midjourney Studio</a>${extra}</li>`;
  await ctx.route('https://dribbble.com/**',route=>route.fulfill({contentType:'text/html',body:`
    <h1>Midjourney</h1><ul>
    ${shot(1,'Studio','<a href="/tags/ai-generated">AI generated</a>')}
    ${shot(2,'AI SaaS Dashboard')}${shot(3,'Portrait made with AI')}
    ${shot(4,'Landscape')}${shot(5,'Branding')}
    </ul><article><a href="/shots/6-art">AI Art</a><a href="/shots/7-design">Design</a></article>`}));
  await page.goto('https://dribbble.com/tags/midjourney');
  await popup.locator('input[value=declared]').check();
  await popup.locator('#enabled').check();
  await page.getByRole('button',{name:'Voir les créations filtrées · 1'}).waitFor();
  assert.equal(await hidden.first().getAttribute('id'),'screenshot-1');
  await popup.locator('input[value=standard]').check();
  await page.getByRole('button',{name:'Voir les créations filtrées · 2'}).click();
  await marked.nth(1).waitFor();
  await page.evaluate(html=>document.querySelector('ul').insertAdjacentHTML('beforeend',html),shot(8,'Stable Diffusion'));
  await marked.nth(2).waitFor();
  await page.getByRole('button',{name:'Réactiver le filtre · 3'}).click();
  await hidden.nth(2).waitFor({state:'attached'});
  assert.equal(await page.locator('#screenshot-2').isVisible(),true);
  await page.locator('#screenshot-4').evaluate(el=>el.dataset.shotTags='["midjourney"]');
  await hidden.nth(3).waitFor({state:'attached'});
  await page.locator('#screenshot-4').evaluate(el=>delete el.dataset.shotTags);
  await hidden.nth(3).waitFor({state:'detached'});
  await popup.locator('input[value=strict]').check();
  await hidden.nth(3).waitFor({state:'attached'});
  assert.deepEqual(await hidden.evaluateAll(items=>items.map(el=>el.id)),['screenshot-1','screenshot-2','screenshot-3','screenshot-8']);
  await popup.getByText('créations masquées depuis le chargement').waitFor();
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
});

test('Pinterest builds native columns from filtered pages and keeps the cursor', async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  await enableFloating(ctx);
  const page=await ctx.newPage();
  page.setDefaultTimeout(4000);
  await ctx.route('https://fr.pinterest.com/**',r=>{
    const url=new URL(r.request().url());
    if(!url.pathname.includes('/resource/'))return r.fulfill({contentType:'text/html',body:'<main></main>'});
    const rows=Array.from({length:50},(_,i)=>({id:String(i+100),type:'pin',
      is_promoted:url.search==='?all'||i%5!==0,digital_media_source_type:i===0?16:null}));
    const data=url.pathname.includes('BaseSearch')?{results:rows,rankedGuides:['test']}:rows;
    return r.fulfill({json:{resource_response:{data,bookmark:'next'}}});
  });
  await page.goto('https://fr.pinterest.com/search/pins/');
  const load=()=>page.evaluate(async()=>{
    const r=await fetch('/resource/BaseSearchResource/get/');
    const {data,bookmark}=(await r.json()).resource_response;
    return [data.results.map(p=>p.id),bookmark,data.rankedGuides];
  });
  const expected=['105','110','115','120','125','130','135','140','145'];
  assert.deepEqual(await load(),[expected,'next',['test']]);
  const results=await page.evaluate(async()=>{
    const url='/resource/UserHomefeedResource/get/';
    const xhr=new XMLHttpRequest();
    const read=type=>new Promise(resolve=>{
      xhr.open('GET',url);
      xhr.responseType=type;
      xhr.onload=()=>resolve((type==='json'?xhr.response:JSON.parse(xhr.responseText)).resource_response.data.map(p=>p.id));
      xhr.send();
    });
    const data=JSON.parse(await (await fetch(url)).text()).resource_response.data;
    const main=document.querySelector('main');
    main.style.height='3000px';
    main.innerHTML=data.map((p,i)=>`<div data-grid-item style="position:absolute;top:${i*200}px;height:180px"><a href="/pin/${p.id}/">Pin</a></div>`).join('');
    scrollTo(0,500);
    return [await read('json'),await read('text')];
  });
  assert.deepEqual(results,[expected,expected]);
  await page.getByRole('button',{name:'Voir les épingles filtrées · 41'}).click();
  await page.locator('#unslop-recent').waitFor();
  assert.equal((await load())[0].length,50);
  await page.locator('#unslop-compare').click();
  await page.locator('#unslop-recent').waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>scrollY),500);
  assert.equal(await page.locator('[style*="--unslop-y"],[data-unslop-masked]').count(),0);
  const lengths=await page.evaluate(async()=>Promise.all(['/resource/RelatedModulesResource/get/?all','/resource/PinResource/get/'].map(async url=>
    (await (await fetch(url)).json()).resource_response.data.length)));
  assert.deepEqual(lengths,[1,50]);
});

test('Pinterest native Less AI filter follows pin searches and respects pause', async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  const page=await ctx.newPage();
  page.setDefaultTimeout(5000);
  const requests=[];
  await ctx.route('https://fr.pinterest.com/**',r=>{
    requests.push(r.request().url());
    return r.fulfill({contentType:'text/html',body:'<main>Search</main>'});
  });
  const base='https://fr.pinterest.com/search/pins/';
  await page.goto(base+'?q=march%C3%A9%20de%20no%C3%ABl&color=red&filter_genai=false#pins');
  await page.waitForURL(u=>u.searchParams.get('filter_genai')==='true');
  const url=new URL(page.url());
  assert.equal(url.searchParams.get('q'),'marché de noël');
  assert.equal(url.searchParams.get('color'),'red');
  assert.equal(url.hash,'#pins');
  assert.deepEqual(url.searchParams.getAll('filter_genai'),['true']);
  const before=requests.length;
  await page.evaluate(()=>history.replaceState(null,'','?q=march%C3%A9+de+no%C3%ABl'));
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  assert.equal(requests.length,before);
  await page.evaluate(()=>history.pushState(null,'','?q=photo&source=typed'));
  await page.waitForURL(u=>u.searchParams.get('q')==='photo'&&u.searchParams.get('filter_genai')==='true');
  assert.equal(new URL(page.url()).searchParams.get('source'),'typed');
  const popup=await ctx.newPage();
  await popup.goto('chrome://extensions/');
  const id=await popup.locator('extensions-item').filter({hasText:'Unslop'}).getAttribute('id');
  await popup.goto('chrome-extension://'+id+'/popup.html');
  await popup.locator('#enabled').uncheck();
  await page.goto(base+'?q=architecture');
  await page.waitForFunction(()=>document.querySelector('#unslop-compare'));
  assert.equal(page.url(),base+'?q=architecture');
  await popup.locator('#enabled').check();
  await page.waitForURL(u=>u.searchParams.get('filter_genai')==='true');
  await page.goto('https://fr.pinterest.com/search/boards/?q=design');
  await page.waitForFunction(()=>document.querySelector('#unslop-compare'));
  assert.equal(page.url(),'https://fr.pinterest.com/search/boards/?q=design');
  const countBefore = requests.length;
  await page.evaluate(()=>document.querySelector('main').innerHTML='<a href="/search/pins/?q=art&color=red">art</a>');
  await page.getByText('art',{exact:true}).click();
  await page.waitForURL(u=>u.searchParams.get('filter_genai')==='true');
  assert.equal(requests.length,countBefore+1);
  assert.equal(new URL(requests.at(-1)).searchParams.get('color'),'red');
  assert.ok(await popup.evaluate(()=>document.body.offsetHeight <= 600));
  const autoLessAI = popup.locator('#autoLessAI');
  assert.equal(await autoLessAI.isChecked(),true);
  await autoLessAI.uncheck();
  await popup.waitForFunction(async()=> (await chrome.storage.local.get('autoLessAI')).autoLessAI === false);
  await popup.reload();
  await popup.waitForFunction(()=>!document.querySelector('#autoLessAI').checked);
  assert.equal(await popup.locator('#enabled').isChecked(),true);
  assert.equal(new URL(page.url()).searchParams.get('filter_genai'),'true');
  await page.goto(base+'?q=illustration');
  await page.waitForFunction(()=>document.querySelector('#unslop-compare'));
  assert.equal(page.url(),base+'?q=illustration');
  await page.evaluate(()=>document.querySelector('main').innerHTML='<div data-grid-item><span>Sponsorisé</span></div>');
  await page.locator('[data-unslop-hidden]').waitFor({state:'attached'});
  await autoLessAI.check();
  await page.waitForURL(u=>u.searchParams.get('q')==='illustration' && u.searchParams.get('filter_genai')==='true');

});

test('1.5 badge, comparison, dynamic grid, duplicates and per-site creator controls', async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const page=await ctx.newPage();
  page.setDefaultTimeout(4500);
  const popup=await ctx.newPage();
  popup.setDefaultTimeout(4500);
  const image='https://i.pinimg.com/originals/aa/bb/cc/aabbcc1234567890.jpg';
  const pin=(id,username,url)=>({id,type:'pin',pinner:{username},images:{orig:{url}}});
  await ctx.route('https://**',r=>{
    if (r.request().url().includes('BaseSearchResource')) return r.fulfill({json:{resource_response:{
      data:{results:[pin('10','alice',image),pin('12','bob',image.replace('originals','236x')),
        pin('13','studio'),pin('14','bob'),pin('14','bob')]},bookmark:'continue'}}});
    if (r.request().url().includes('pinimg.com')) return r.abort();
    return r.fulfill({contentType:'text/html; charset=utf-8',body:`<main style="position:relative">
      <div data-grid-item style="position:absolute"><div style="height:300px">Sponsorisé</div></div>
      <div data-grid-item style="position:absolute;top:320px"><a href="/pin/1/">First</a></div>
      <div data-grid-item><a href="/pin/1/">Copy</a></div>
      <div data-grid-item><a href="/pin/2/">Work</a><a href="/studio/">Studio</a></div></main>
      <script>const grid=document.querySelector('main');
      new ResizeObserver(()=>grid.children[1].style.top=grid.children[0].offsetHeight+20+'px').observe(grid.children[0]);</script>`});
  });
  await page.goto('https://fr.pinterest.com/');
  await page.waitForFunction(()=>document.querySelector('main').children[1].offsetTop===21);
  const hidden=page.locator('[data-unslop-hidden]');
  await hidden.waitFor({state:'attached'});
  assert.equal(await hidden.textContent(),'Copy');
  assert.equal(await page.locator('#unslop-compare').isVisible(),false);
  const popupURL=new URL('popup.html',worker.url()).href;
  await popup.goto(popupURL);
  await page.bringToFront();
  await popup.locator('#compare').waitFor();
  await popup.waitForFunction(async()=>{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return await chrome.action.getBadgeText({tabId:tab.id})==='2';
  });
  await popup.evaluate(()=>document.querySelector('#compare').click());
  await page.waitForFunction(()=>document.querySelector('main').children[1].offsetTop===320);
  await page.getByRole('button',{name:/Réactiver/}).click();
  const settings=await ctx.newPage();
  settings.setDefaultTimeout(4500);
  await settings.goto(popupURL);
  await settings.locator('#dedupe').uncheck();
  await hidden.waitFor({state:'detached'});
  await settings.locator('#dedupe').check();
  await settings.locator('summary').click();
  await settings.locator('#handle').fill('@Studio');
  await settings.getByRole('button',{name:'Bloquer',exact:true}).click();
  await hidden.nth(1).waitFor({state:'attached'});
  const feed=()=>page.evaluate(async()=>{
    const {data,bookmark}=(await (await fetch('/resource/BaseSearchResource/get/')).json()).resource_response;
    return [data.results.map(p=>p.id),bookmark];
  });
  assert.deepEqual(await feed(),[['10','14'],'continue']);
  await settings.reload();
  await settings.locator('summary').click();
  await settings.getByText('pinterest · @studio').waitFor();
  await settings.getByText('Débloquer').click();
  await hidden.nth(1).waitFor({state:'detached'});
  assert.deepEqual(await feed(),[['10','13','14'],'continue']);
  for (const [site,tag,url] of [['behance','article','gallery/123/test'],['dribbble','li','shots/123-test']]) {
    await page.goto('https://'+(site==='behance'?'www.behance.net':'dribbble.com')+'/');
    await page.evaluate(({tag,url})=>{
      document.body.innerHTML=[1,2].map(n=>'<'+tag+'><a href="/'+url+'">Work '+n+'</a><a href="/studio">Studio</a></'+tag+'>').join('');
    },{tag,url});
    await hidden.waitFor({state:'attached'});
    assert.equal(await hidden.textContent(),'Work 2Studio');
    await settings.locator('#site').selectOption(site);
    await settings.locator('#handle').fill('studio');
    await settings.getByRole('button',{name:'Bloquer',exact:true}).click();
    await hidden.nth(1).waitFor({state:'attached'});
  }
});

test('1.6 site overrides, trusted creators, keyword filtering and search statistics', async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const popup=await ctx.newPage();
  popup.setDefaultTimeout(5000);
  await popup.goto(new URL('popup.html',worker.url()).href);
  await popup.locator('summary').click();
  await popup.locator('#siteMode').selectOption('strict');
  await popup.locator('#words').fill('Flux, watercolor');
  await popup.locator('#handle').fill('Artist');
  await popup.getByText('Autoriser',{exact:true}).click();
  await popup.getByText('Retirer des autorisés').waitFor();
  await popup.reload();
  await popup.locator('summary').click();
  await popup.waitForFunction(()=>document.querySelector('#siteMode').value==='strict');
  assert.equal(await popup.locator('#words').inputValue(),'Flux, watercolor');
  await popup.locator('#site').selectOption('behance');
  await popup.waitForFunction(()=>document.querySelector('#siteMode').value==='');
  assert.equal(await popup.locator('#words').inputValue(),'');
  const page=await ctx.newPage();
  page.setDefaultTimeout(5000);
  await ctx.route('https://fr.pinterest.com/**',r=>{
    if (!r.request().url().includes('BaseSearchResource')) return r.fulfill({contentType:'text/html',body:'<main></main>'});
    const rows=[
      {id:'1',pinner:{username:'artist'},digital_media_source_type:11,title:'FLUX'},
      {id:'2',pinner:{username:'artist'},digital_media_source_type:11,is_promoted:true},
      {id:'3',title:'WaterColor poster'},
      {id:'4',digital_media_source_type:15},
      {id:'5',title:'Photo'},
      {id:'6',title:'Poster'},
      {id:'6',title:'Poster'}
    ].map(pin=>({...pin,type:'pin'}));
    return r.fulfill({json:{resource_response:{data:rows}}});
  });
  await page.goto('https://fr.pinterest.com/search/pins/?q=test&filter_genai=true');
  await page.waitForSelector('#unslop-compare',{state:'attached'});
  const feed=()=>page.evaluate(async()=>(await (await fetch('/resource/BaseSearchResource/get/')).json()).resource_response.data.map(p=>p.id));
  assert.deepEqual(await feed(),['1','5','6']);
  assert.deepEqual(await feed(),['1','5','6']);
  await page.bringToFront();
  await popup.getByText('4 sur 6 masquées (67 %)').waitFor({state:'attached'});
  await popup.locator('#stats').click();
  assert.deepEqual(await popup.locator('meter').evaluateAll(nodes=>nodes.map(el=>el.value)),[1,1,0,1,1,2]);
  await popup.getByText('Fermer').click();
  await page.evaluate(()=>{
    history.pushState(null,'','?q=other&filter_genai=true');
    document.querySelector('main').innerHTML='<div data-grid-item><a href="/pin/80/">FLUX</a></div><div data-grid-item><a href="/pin/81/">FLUX</a><a href="/artist/">Artist</a></div>';
  });
  await page.locator('[data-unslop-hidden]').waitFor({state:'attached'});
  assert.equal(await page.locator('[data-unslop-hidden]').textContent(),'FLUX');
  await page.bringToFront();
  await popup.getByText('1 sur 2 masquées (50 %)').waitFor({state:'attached'});
  await popup.locator('#site').selectOption('pinterest');
  await popup.waitForFunction(()=>document.querySelector('#siteMode').value==='strict');
  await popup.locator('#siteMode').selectOption('off');
  await page.locator('[data-unslop-hidden]').waitFor({state:'detached'});
  assert.equal((await feed()).length,7);
});

test('1.7 preloads a single filtered page and reuses it on demand',async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  const page=await ctx.newPage();
  page.setDefaultTimeout(4000);
  const hits=[];
  await ctx.route('https://fr.pinterest.com/**',r=>{
    const url=new URL(r.request().url());
    if (!url.searchParams.has('data')) return r.fulfill({contentType:'text/html',body:'<main></main>'});
    const {options}=JSON.parse(url.searchParams.get('data'));
    hits.push(options.bookmarks[0]);
    const n=options.bookmarks.length ? 10 : 0;
    return r.fulfill({json:{resource_response:{bookmark:n?'-end-':'next',data:[1,2,3,4].map(i=>({type:'pin',id:String(i+n),is_promoted:i<=3}))}}});
  });
  await page.goto('https://fr.pinterest.com/');
  await page.waitForSelector('#unslop-compare',{state:'attached'});
  const load=bookmarks=>page.evaluate(async bookmarks=>{
    const data=JSON.stringify({options:{bookmarks}});
    const url='/resource/BaseSearchResource/get/?'+new URLSearchParams({data});
    return (await (await fetch(url)).json()).resource_response.data.map(p=>p.id);
  },bookmarks);
  const ready=page.waitForResponse(r=>r.url().includes('next'));
  assert.deepEqual(await load([]),['4']);
  await ready;
  assert.deepEqual(await load(['next']),['14']);
  assert.deepEqual(hits,[undefined,'next']);
});

test('1.7 visual comparison, hover block and portable preferences',async t=>{
  const dir=path.resolve('unslop');
  const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]});
  t.after(()=>ctx.close());
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  await worker.evaluate(()=>chrome.storage.local.set({floating:true,visual:true}));
  const page=await ctx.newPage();
  page.setDefaultTimeout(5000);
  await page.route('https://fr.pinterest.com/**',r=>r.fulfill({contentType:'text/html',body:'<main></main>'}));
  await page.goto('https://fr.pinterest.com/');
  await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=200;
    const c=canvas.getContext('2d');
    for(let i=0;i<100;i++){
      c.fillStyle='rgb('+i*67%255+',80,120)';
      c.fillRect(i%10*20,Math.floor(i/10)*20,20,20);
    }
    const crop=document.createElement('canvas');
    crop.width=crop.height=140;
    crop.getContext('2d').drawImage(canvas,7,7,186,186,0,0,140,140);
    document.querySelector('main').innerHTML=[canvas,crop].map((image,i)=>
      '<div data-grid-item><a href="/pin/'+(i+1)+'/"><img src="'+image.toDataURL()+'"></a><a href="/artist/">Artist</a></div>').join('');
  });
  await page.locator('[data-unslop-hidden]').waitFor({state:'attached'});
  await page.locator('#unslop-compare').click();
  await page.locator('[data-unslop-preview="Doublon visuel"]').waitFor();
  await page.locator('#unslop-compare').click();
  await page.locator('img').first().hover();
  await page.getByText('Bloquer @artist').click();
  await page.locator('[data-unslop-hidden]').nth(1).waitFor({state:'attached'});
  const popup=await ctx.newPage();
  popup.setDefaultTimeout(5000);
  await popup.goto(new URL('popup.html',worker.url()).href);
  await popup.locator('summary').click();
  const download=popup.waitForEvent('download');
  await popup.locator('#export').click();
  const file=await (await download).path();
  await popup.getByText('Débloquer').click();
  await page.locator('[data-unslop-hidden]').nth(1).waitFor({state:'detached'});
  await popup.locator('#backup').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"unslop":1,"settings":{"mode":"invalid"}}')});
  await popup.getByText(/Import impossible/).waitFor();
  popup.once('dialog',dialog=>dialog.accept());
  await popup.locator('#backup').setInputFiles(file);
  await page.locator('[data-unslop-hidden]').nth(1).waitFor({state:'attached'});
});
