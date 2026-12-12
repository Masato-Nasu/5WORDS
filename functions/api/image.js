import {reply,readInput,inputError,openAI} from '../_byok.mjs';

export async function onRequestPost({ request }) {
  let authorization,body;
  try{({authorization,body}=await readInput(request,64*1024));}catch(e){return inputError(e);}
  if(typeof body.prompt!=='string'||body.prompt.length>12000||typeof body.sentence!=='string'||body.sentence.length>12000||!body.prompt.trim())return reply({error:'画像用プロンプトが正しくありません。'},400);
  const scene=body.prompt.trim(),sentence=body.sentence.trim();

  const prompt = `${scene}\n\nCreate a memorable educational illustration for this English sentence: ${sentence}\nNo text, no letters, no captions, no logos, no watermarks. One coherent scene, clear subjects, visually distinctive but not childish.`;

  let upstream;
  try {
    upstream=await openAI('images/generations',authorization,{model:'gpt-image-2.6-flare',prompt,size:'1024x1024',quality:'low',output_format:'webp',output_compression:65,n:1});
  } catch {
    return reply({ error: 'OpenAI Image APIへ接続できませんでした。' }, 502);
  }

  if (!upstream.ok) return reply({error:`OpenAI Image APIエラー (${upstream.status})`},upstream.status);
  const data=await upstream.json().catch(()=>({}));
  const b64 = data?.data?.[0]?.b64_json;
  if(typeof b64!=='string'||!b64||b64.length>12*1024*1024) return reply({ error: '画像データを取得できませんでした。' }, 502);
  return reply({ b64, mime: 'image/webp' });
}
export function onRequest() { return reply({ error: 'Method not allowed' }, 405); }
