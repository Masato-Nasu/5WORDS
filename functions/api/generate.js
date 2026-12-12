import {reply,readInput,inputError,openAI} from '../_byok.mjs';

function outputText(data) {
  const parts = [];
  for (const item of data?.output || []) {
    if (item?.type !== 'message') continue;
    for (const c of item?.content || []) if (c?.type === 'output_text' && typeof c.text === 'string') parts.push(c.text);
  }
  return parts.join('\n').trim();
}

export async function onRequestPost({ request }) {
  let authorization,body;
  try{({authorization,body}=await readInput(request,512*1024));}catch(e){return inputError(e);}
  const {date,day,phase}=body;
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isInteger(day)||day<1||day>4000||!phase||typeof phase!=='object'||typeof phase.label!=='string'||phase.label.length>100||typeof phase.level!=='string'||phase.level.length>500||!Array.isArray(body.seenWords)||body.seenWords.length>4000||!body.seenWords.every(x=>typeof x==='string'&&x.length<=120))return reply({error:'教材の指定が正しくありません。'},400);
  const seen=body.seenWords;
  const avoid = seen.length ? seen.join(', ') : '(none yet)';

  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      words: {
        type: 'array', minItems: 5, maxItems: 5,
        items: {
          type: 'object', additionalProperties: false,
          properties: {
            word: { type: 'string' }, pos: { type: 'string' }, meaning: { type: 'string' }, note: { type: 'string' }
          },
          required: ['word','pos','meaning','note']
        }
      },
      sentence: { type: 'string' },
      translation: { type: 'string' },
      imagePrompt: { type: 'string' }
    },
    required: ['words','sentence','translation','imagePrompt']
  };

  const instructions = `You design high-quality English vocabulary lessons for a Japanese high-school student preparing for university entrance examinations. Choose exactly five useful entrance-exam words appropriate to the requested phase. Never reuse any word in the avoid list. Prefer words that are genuinely useful in reading passages; avoid obscure specialist jargon. Then write ONE natural, grammatical English sentence that uses all five target words in their normal senses. Do not force awkward collocations. Keep the sentence challenging but readable for the specified level. Meanings and notes must be concise Japanese. The image prompt must describe one coherent visual scene that helps remember the sentence; do not include visible text, letters, captions, logos, or vocabulary words in the image.`;

  const input = `Lesson date: ${date}\nStudy day: ${day}\nPhase: ${phase.label || ''}\nLevel guidance: ${phase.level || ''}\nAlready used words to avoid: ${avoid}`;

  let upstream;
  try {
    upstream = await openAI('responses',authorization,{
        model: 'gpt-6-luna',
        store: false,
        max_output_tokens: 4000,
        reasoning: { effort: 'low' },
        instructions,
        input,
        text: { format: { type: 'json_schema', name: 'five_words_lesson', strict: true, schema } }
    });
  } catch {
    return reply({ error: 'OpenAI APIへ接続できませんでした。' }, 502);
  }

  if (!upstream.ok) return reply({error:`OpenAI APIエラー (${upstream.status})`},upstream.status);
  const data=await upstream.json().catch(()=>({}));

  try {
    const parsed = JSON.parse(outputText(data));
    if (!Array.isArray(parsed.words)||parsed.words.length!==5||!parsed.words.every(w=>w&&['word','pos','meaning','note'].every(k=>typeof w[k]==='string'&&w[k].length<=1000))||!['sentence','translation','imagePrompt'].every(k=>typeof parsed[k]==='string'&&parsed[k].length<=10000))throw new Error();
    return reply(parsed);
  } catch {
    return reply({ error: '教材データを正しく生成できませんでした。もう一度お試しください。' }, 502);
  }
}

export function onRequest() { return reply({ error: 'Method not allowed' }, 405); }
