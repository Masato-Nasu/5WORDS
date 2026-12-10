import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {onRequestPost as generate} from '../functions/api/generate.js';
import {onRequestPost as image} from '../functions/api/image.js';
const base='https://example.test';
const auth='Bearer fixture-only-key-123456789';
const body={date:'2026-12-10',day:123,phase:{label:'高1',level:'基礎'},seenWords:['example']};
const req=(path,body,headers={})=>new Request(base+path,{method:'POST',headers:{Authorization:auth,'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)});
test('bounded JSON rejects malformed and oversized requests before upstream',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('network prohibited');};
 try{for(const [handler,path,limit] of [[generate,'/api/generate',512*1024],[image,'/api/image',64*1024]]){
  for(const [payload,headers,status] of [['null',{},400],['[]',{},400],['{}',{'Content-Type':'text/plain'},415],['{}',{Origin:'https://other.test'},403],['{}',{'Content-Length':String(limit+1)},413],['{}',{Authorization:'invalid'},401]]){
   assert.equal((await handler({request:req(path,payload,headers)})).status,status);
  }
  const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(limit));c.enqueue(new Uint8Array(1));c.close();}});
  assert.equal((await handler({request:new Request(base+path,{method:'POST',headers:{Authorization:auth,'Content-Type':'application/json'},body:stream,duplex:'half'})})).status,413);
 }assert.equal(calls,0);}finally{globalThis.fetch=old;}
});
test('both routes fail closed for redirects and never echo provider error contents',async()=>{
 const old=globalThis.fetch;let calls=0;
 try{for(const [handler,path,payload] of [[generate,'/api/generate',body],[image,'/api/image',{prompt:'scene',sentence:'sentence'}]]){
  globalThis.fetch=async(url,init)=>{calls++;assert.equal(init.redirect,'manual');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');assert.equal(init.referrerPolicy,'no-referrer');assert.equal(new URL(url).hostname,'api.openai.com');return new Response('SECRET_FIXTURE',{status:302,headers:{Location:'https://evil.invalid'}});};
  const redirect=await handler({request:req(path,payload)});assert.equal(redirect.status,502);assert.equal(redirect.headers.get('Location'),null);assert(!(await redirect.text()).includes('SECRET_FIXTURE'));
  globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'SECRET_FIXTURE'}}),{status:400});
  const failed=await handler({request:req(path,payload)});assert.equal(failed.status,400);assert(!(await failed.text()).includes('SECRET_FIXTURE'));
 }assert.equal(calls,2);}finally{globalThis.fetch=old;}
});
test('normal generation keeps existing schema and does not store Responses output',async()=>{
 const old=globalThis.fetch;const fixture={words:Array.from({length:5},(_,i)=>({word:'w'+i,pos:'n',meaning:'意味',note:'注'})),sentence:'sentence',translation:'訳',imagePrompt:'scene'};
 try{globalThis.fetch=async(url,init)=>{const b=JSON.parse(init.body);assert.equal(b.store,false);assert.equal(b.model,'gpt-5-mini');return Response.json({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(fixture)}]}]});};
 const r=await generate({request:req('/api/generate',body)});assert.deepEqual(await r.json(),fixture);
 globalThis.fetch=async()=>Response.json({data:[{b64_json:'dGVzdA=='}]});assert.deepEqual(await(await image({request:req('/api/image',{prompt:'scene',sentence:'sentence'})})).json(),{b64:'dGVzdA==',mime:'image/webp'});
 }finally{globalThis.fetch=old;}
});
test('session migration preserves other local data and avoids writing persistent keys',()=>{
 const storage=o=>{const m=new Map(Object.entries(o));return {getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
 const name='fiveWordsOpenAIKey',localStorage=storage({[name]:'old-key',fiveWordsState:'keep'}),sessionStorage=storage({});
 const source=readFileSync(new URL('../app-core.js',import.meta.url),'utf8').match(/\/\* BYOK_SESSION_START \*\/([\s\S]+?)\/\* BYOK_SESSION_END \*\//)[1];
 const ctx=vm.createContext({localStorage,sessionStorage,API_KEY_STORAGE:name});vm.runInContext(source,ctx);
 assert.equal(ctx.getApiKey(),'old-key');assert.equal(sessionStorage.getItem(name),'old-key');assert.equal(localStorage.getItem(name),null);assert.equal(localStorage.getItem('fiveWordsState'),'keep');
 ctx.saveApiKey('new-key',false);assert.equal(ctx.getApiKey(),'new-key');assert.equal(sessionStorage.getItem(name),null);assert.equal(localStorage.getItem(name),null);
 ctx.saveApiKey('',false);assert.equal(ctx.getApiKey(),'');
});
test('service worker preserves generated images and unrelated caches and excludes private requests',async()=>{
 const handlers={},deleted=[],cache={match:async()=>undefined,put:async()=>{}},scope='https://example.test/';
 const ctx=vm.createContext({URL,Response,Request,self:{registration:{scope},addEventListener:(n,h)=>handlers[n]=h,clients:{claim:async()=>{}}},caches:{keys:async()=>['five-words-v0.1.3-byok','five-words-generated-images-v1','other-app'],delete:async k=>deleted.push(k),open:async()=>cache},fetch:async()=>new Response('ok')});
 vm.runInContext(readFileSync(new URL('../sw.js',import.meta.url),'utf8'),ctx);
 let promise;handlers.activate({waitUntil:p=>promise=p});await promise;assert.deepEqual(deleted,['five-words-v0.1.3-byok']);
 for(const r of [new Request(scope+'app-core.js?v=0.1.4',{headers:{Authorization:auth}}),new Request(scope+'api/generate'),new Request('https://else.test/'),new Request(scope+'private.json')]){
 let result;handlers.fetch({request:r,respondWith:p=>result=p});assert.equal(result,undefined);
 }
});
