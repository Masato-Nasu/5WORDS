const JSON_HEADERS={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});
class InputError extends Error{constructor(status,message){super(message);this.status=status;}}
export async function readInput(request,limit){
 const origin=request.headers.get('Origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new InputError(403,'Forbidden');
 const authorization=request.headers.get('Authorization')||'';
 if(!/^Bearer [\x21-\x7e]{18,500}$/.test(authorization))throw new InputError(401,'OpenAI APIキーが設定されていません。');
 if((request.headers.get('Content-Type')||'').split(';',1)[0].trim().toLowerCase()!=='application/json')throw new InputError(415,'JSON required');
 const declared=request.headers.get('Content-Length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw new InputError(413,'Request too large');
 if(!request.body)throw new InputError(400,'Invalid JSON');
 const reader=request.body.getReader(),bytes=new Uint8Array(limit);let offset=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(value.byteLength>limit-offset){try{await reader.cancel();}catch{}throw new InputError(413,'Request too large');}bytes.set(value,offset);offset+=value.byteLength;}
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset)));
  if(!body||typeof body!=='object'||Array.isArray(body))throw new InputError(400,'Invalid JSON object');
  return {authorization,body};
 }catch(e){if(e instanceof InputError)throw e;throw new InputError(400,'Invalid JSON');}finally{reader.releaseLock();}
}
export function inputError(error){return error instanceof InputError?reply({error:error.message},error.status):reply({error:'リクエスト形式が正しくありません。'},400);}
export async function openAI(path,authorization,body){
 if(!['responses','images/generations'].includes(path))throw Error('Invalid API path');
 const response=await fetch('https://api.openai.com/v1/'+path,{method:'POST',headers:{Authorization:authorization,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)});
 if(response.status>=300&&response.status<400)throw Error('Unexpected upstream redirect');
 return response;
}
