import {onRequestPost as generate} from '../functions/api/generate.js';
import {onRequestPost as image} from '../functions/api/image.js';
const lesson={words:Array.from({length:5},(_,i)=>({word:'word'+i,pos:'n',meaning:'意味',note:'注'})),sentence:'sentence',translation:'訳',imagePrompt:'scene'};
export default {async fetch(request){
 const mode=request.headers.get('X-Test-Mode');let calls=0;const realFetch=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  calls++;
  const r=new Request(url,init);if(r.redirect!=='manual'||r.headers.get('Authorization')!=='Bearer fixture-only-key-123456789'||new URL(r.url).hostname!=='api.openai.com')throw Error('Unsafe request');
  if(mode==='redirect')return new Response('fixture private response',{status:302,headers:{Location:'https://example.invalid/'}});
  if(mode==='error')return Response.json({error:{message:'fixture private response'}},{status:400});
  return r.url.endsWith('/responses')?Response.json({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(lesson)}]}]}):Response.json({data:[{b64_json:'dGVzdA=='}]});
 };
 try{
  const handler=new URL(request.url).pathname.endsWith('/image')?image:generate;
  const response=await handler({request});
  return Response.json({status:response.status,calls,body:await response.json(),location:response.headers.get('Location')});
 }finally{globalThis.fetch=realFetch;}
}};
