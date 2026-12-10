const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),oldRoot=process.env.FIVEWORDS_LEGACY_DIR;
const key='fixture-only-key-123456789',keyName='fiveWordsOpenAIKey',stateName='fiveWordsState',imageCache='five-words-generated-images-v1',newCache='five-words-v0.1.4-byok';
const date='2026-08-09';
const lesson={date,completed:true,reviewOnly:false,words:['abandon','benefit','clarify','decline','emerge'].map((word,i)=>({word,pos:'v',meaning:'意味'+i,note:'注'+i})),sentence:'A fixture sentence.',translation:'例文',imagePrompt:'fixture'};
const fixture={lessons:{[date]:lesson},stickers:{[date]:{emoji:'⭐',bg:'#ffe08a',at:'2026-08-09T01:00:00Z'}},reviewLog:{[date]:{completed:true,at:'2026-08-09T01:00:00Z'}}};
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ZkAAAAASUVORK5CYII=','base64');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
(async()=>{
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(oldRoot,'index.html'))).digest('hex'),'1367091c39b3ec8682551edd3df3f677f42e08db43b9e2f03a7f9177305da75f');
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(oldRoot,'sw.js'))).digest('hex'),'879e363b5ee0a5fdf6ed5780ec8c73243bca4fbdaa4bea7656b80f5228b12523');
 let version='old',calls=0;const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname.slice(1)||'index.html';
  if(p.startsWith('api/')){calls++;res.writeHead(500);return res.end('No API calls in migration fixture');}
  if(p.includes('..')){res.writeHead(404);return res.end();}
  const base=version==='old'?oldRoot:root;
  try{
   res.setHeader('Content-Type',mime[path.extname(p)]||'application/octet-stream');
   if(version==='old'&&p.startsWith('icons/')&&!fs.existsSync(path.join(base,p)))return res.end(pixel);
   res.end(fs.readFileSync(path.join(base,p)));
  }catch{res.writeHead(404);res.end();}
 });
 await new Promise(res=>server.listen(0,'127.0.0.1',res));const url='http://127.0.0.1:'+server.address().port+'/';
 let browser;
 try{
  browser=await chromium.launch({args:['--no-sandbox']});
  const context=await browser.newContext({serviceWorkers:'allow'});await context.route(/^https:\/\//,r=>r.abort());
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url);
  // Activate the exact legacy worker before saving the fixture to avoid its broad cleanup.
  await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});});
  await page.waitForFunction(async()=>{const r=await navigator.serviceWorker.getRegistration();return r?.active?.state==='activated'&&!!navigator.serviceWorker.controller;},{},{timeout:30000});
  await page.evaluate(async({keyName,key,stateName,fixture,imageCache,date,pixel})=>{
   localStorage.setItem(keyName,key);localStorage.setItem(stateName,JSON.stringify(fixture));localStorage.setItem('unrelated','keep');
   const c=await caches.open(imageCache);await c.put(new Request(location.origin+'/__five_words_image__/'+date),new Response(Uint8Array.from(atob(pixel),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png'}}));
   await (await caches.open('unrelated-cache')).put('/unrelated-fixture',new Response('keep'));
  },{keyName,key,stateName,fixture,imageCache,date,pixel:pixel.toString('base64')});
  // Switch the local server only, not production. Update the worker before navigation.
  version='new';
  await page.evaluate(async()=>{await navigator.serviceWorker.register('./sw.js?v=0.1.4',{updateViaCache:'none'});});
  await page.waitForFunction(async cacheName=>{const r=await navigator.serviceWorker.getRegistration();return r?.active?.state==='activated'&&navigator.serviceWorker.controller?.scriptURL.endsWith('sw.js?v=0.1.4')&&!!(await (await caches.open(cacheName)).match(location.origin+'/'));},newCache,{timeout:30000});
  await page.goto(url);await page.locator('#rememberKey').waitFor({state:'attached'});
  assert.deepEqual(await page.evaluate(n=>JSON.parse(localStorage.getItem(n)),stateName),fixture);
  assert.equal(await page.evaluate(n=>localStorage.getItem(n),keyName),null);
  assert.equal(await page.evaluate(n=>sessionStorage.getItem(n),keyName),key);
  assert.equal(await page.evaluate(()=>localStorage.getItem('unrelated')),'keep');
  const result=await page.evaluate(async({cache,date})=>{
   const c=await caches.open(cache),r=await c.match(location.origin+'/__five_words_image__/'+date);
   return {bytes:Array.from(new Uint8Array(await r.arrayBuffer())),unrelated:(await caches.keys()).includes('unrelated-cache')};
  },{cache:imageCache,date});
  assert.deepEqual(result.bytes,Array.from(pixel));assert(result.unrelated);
  await page.locator('[data-view="learned"]').click();assert((await page.locator('#learnedWordList').textContent()).includes('abandon'));
  await page.evaluate(date=>{selectedDate=date;showView('today');renderLessonIntro();renderLesson(state.lessons[date],date);},date);
  await page.locator('#sceneBox img').waitFor({state:'attached'});
  await page.waitForFunction(()=>document.querySelector('#sceneBox img')?.naturalWidth>0);
  assert.equal(calls,0);assert.deepEqual(errors,[]);
  await context.setOffline(true);await page.goto(url);await page.locator('#rememberKey').waitFor({state:'attached'});assert.equal(await page.locator('#learnedCount').textContent(),'5');
  assert.deepEqual(await page.evaluate(n=>JSON.parse(localStorage.getItem(n)),stateName),fixture);
  await context.close();console.log('PASS: actual legacy public shell to reviewed update, five words/sticker/review state, key migration, image bytes, unrelated storage, offline reload; no upstream calls');
 }finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1)});
