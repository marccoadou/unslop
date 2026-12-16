import { chromium } from 'playwright';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

for (const folder of ['.', 'unslop']) test('Unslop from ' + folder, {timeout:30000}, async t => {
  const dir=path.resolve(folder);
  const ctx=await chromium.launchPersistentContext('', {
    channel:'chromium',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir]
  });
  t.after(()=>ctx.close());
  const page=await ctx.newPage();
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const card=id=>`<div data-grid-item data-test-id="grid-item"><a href="/pin/${id}/">${id}</a></div>`;
  const pin=(id,type)=>({id:String(id),digital_media_source_type:type});
  await ctx.route('https://www.pinterest.fr/**',route=>{
    const url=route.request().url();
    if(url.includes('/resource/'))return route.fulfill({json:{resource_response:{data:{results:
      url.includes('Homefeed')?[pin(2,16),pin(3,15),pin(4,8)]:[pin(5,18),pin(6,12),pin(7,17)]}}}});
    return route.fulfill({contentType:'text/html',body:`<script type="application/json" id="__PWS_INITIAL_PROPS__">${JSON.stringify([pin(1,11)])}</script>
    <main>${[1,2,3,4].map(card).join('')}</main><a href="/pin/1/">detail</a>`});
  });
  await page.goto('https://www.pinterest.fr/');
  const hidden=page.locator('[data-unslop-hidden]');
  await hidden.first().waitFor({state:'attached'});
  assert.equal(await page.getByText('detail').isVisible(),true);
  await page.evaluate(async html=>{
    const json=await (await fetch('/resource/UserHomefeedResource/get/')).json();
    if(json.resource_response.data.results.length!==3)throw Error('modified response');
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
  await popup.locator('[value=strict]').check();
  await hidden.nth(5).waitFor({state:'attached'});
  await popup.locator('[value=declared]').check();
  await hidden.nth(4).waitFor({state:'detached'});
  assert.deepEqual(await hidden.allTextContents(),['1','5','6','7']);
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  await popup.locator('#enabled').check();
  await hidden.nth(3).waitFor({state:'attached'});
  await page.locator('main a').first().evaluate(el=>el.href='/pin/99/');
  await hidden.nth(3).waitFor({state:'detached'});
  await page.evaluate(html=>{
    const grid=document.querySelector('main');
    grid.innerHTML=html;
    grid.style.position='relative';
    [...grid.children].forEach((el,i)=>{
      el.style.cssText='position:absolute;transform:translateY('+i*200+'px)';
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
  await popup.locator('[value=standard]').check();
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
  await popup.locator('[value=strict]').check();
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
  await popup.locator('[value=declared]').check();
  await popup.locator('#enabled').check();
  await page.getByRole('button',{name:'Voir les créations filtrées · 1'}).waitFor();
  assert.equal(await hidden.first().getAttribute('id'),'screenshot-1');
  await popup.locator('[value=standard]').check();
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
  await popup.locator('[value=strict]').check();
  await hidden.nth(3).waitFor({state:'attached'});
  assert.deepEqual(await hidden.evaluateAll(items=>items.map(el=>el.id)),['screenshot-1','screenshot-2','screenshot-3','screenshot-8']);
  await popup.getByText('créations masquées depuis le chargement').waitFor();
  await popup.locator('#enabled').uncheck();
  await hidden.first().waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
});
