import test from 'node:test';
import assert from 'node:assert/strict';
import { openQwenTutorStream } from '../services/qwenTutorClient.js';
import { relayTutorStream } from '../services/tutorRelay.js';
import { messageDto } from '../services/tutorChatService.js';
import AIChat from '../models/AIChat.js';

const config = { url: 'http://local', key: 'test', model: 'qwen3.5-9b' };
async function run(value, passages = [], question = 'hi') {
  let payload;
  const events = await openQwenTutorStream({ question, config, passages, fetchImpl: async (_url, init) => {
    payload = JSON.parse(init.body);
    const frames = [...value].map(content => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`).join('');
    return new Response(frames + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  } });
  const result = []; for await (const event of events) result.push(event);
  return { result, payload };
}
test('explicit board requests recover Arabic steps if the model omits the board', async () => {
  const text = 'نعوض بالقيمة 1.5. ثم نجمع';
  const value = JSON.stringify({text});
  const {result} = await run(value, [], 'اشرح على السبورة');
  assert.deepEqual(result.at(-1).board.lines, ['نعوض بالقيمة 1.5', 'ثم نجمع']);
  assert.equal((await run(value, [], 'لا تكتب على السبورة')).result.at(-1).board, undefined);
});
test('retrieved evidence reaches the tutor, with only lesson references in the stream', async () => {
  const source = { lesson:'1-6', lessonTitle:'قاعدة السلسلة', document:'math', pages:[41,42] };
  const text = 'نشتق الاقتران الخارجي ثم نضرب في مشتقة الداخلي';
  const { result, payload } = await run(JSON.stringify({ text, board:{kind:'steps',lines:['Differentiate the outside function']} }),
    [{...source,text:'private excerpt'},{...source,pages:[42],text:'second excerpt'}]);
  assert.match(payload.messages.at(-1).content,/private excerpt/);
  assert.doesNotMatch(JSON.stringify(result),/private excerpt/);
  assert.equal(result.at(-1).found,true);
  assert.deepEqual(result.at(-1).warnings,[]);
  assert.deepEqual(result.at(-1).board.lines,[text]);
  const saved=await relayTutorStream({events:result,send(){}});
  assert.equal(saved.sources[0].lesson,'1-6');
  assert.deepEqual(saved.sources[0].pages,[41,42]);
  assert.equal(saved.sources[0].via,'faiss');
});
test('an ungrounded answer has no fabricated sources and preserves Arabic text and LaTeX', async () => {
  const board={kind:'steps',lines:['نحسب المشتقة $f\'(x)=2x$']};
  const {result}=await run(JSON.stringify({text:'نحسب المشتقة',board}));
  assert.deepEqual(result.at(-1).board,board);
  assert.equal(result.some(e=>e.type==='sources'),false);
  assert.deepEqual(result.at(-1).warnings,['NO_BOOK_RETRIEVAL']);
});
test('Qwen schema streams escaped Arabic text while hiding structured gesture metadata', async () => {
  const text = 'مرحبا "أحسنت"\n\\ نهاية';
  const { result, payload } = await run(JSON.stringify({ text, gesture: 'ENCOURAGING', emotion: 'happy' }));
  assert.ok(payload.response_format.json_schema.schema);
  assert.equal(result.filter(e => e.type === 'delta').map(e => e.text).join(''), text);
  assert.equal(result.at(-1).answer, text); assert.equal(result.at(-1).gesture, 'ENCOURAGING');
  assert.ok(result.filter(e => e.type === 'delta').length > 1);
});
test('invalid metadata falls back without blocking the answer', async () => {
  const { result } = await run(JSON.stringify({ text: 'hello', gesture: 'eval(code)', emotion: 'evil' }));
  assert.equal(result.at(-1).answer, 'hello'); assert.equal(result.at(-1).gesture, 'EXPLAINING');
  assert.equal(result.at(-1).emotion, 'neutral');
});
test('Qwen streams prose only and passes a bounded visual in the final event', async () => {
  const board = { kind: 'comparison', lines: ['$f(x)=x^2$'], a: 1, b: 0, c: 0, at: 1, from: 0, to: 2 };
  const { result, payload } = await run(JSON.stringify({ text: 'نقارن الميل بالمساحة', board }));
  assert.match(payload.messages[0].content, /board.kind/);
  assert.ok(payload.response_format.json_schema.schema.required.includes('board'));
  assert.equal(result.filter(e => e.type === 'delta').map(e => e.text).join(''), 'نقارن الميل بالمساحة');
  assert.deepEqual(result.at(-1).board, board);
  const saved = await relayTutorStream({ events: result, send() {} });
  const chat = new AIChat({ messages: [{ role: 'assistant', ...saved }] });
  assert.deepEqual(JSON.parse(JSON.stringify(messageDto(chat.messages[0]))).board, board);
  for (const bad of [{ kind: 'script' }, { a: 'eval()' }, { from: 4 }, { lines: ['<img src=x>'] }, { lines: Array(6).fill('x') }]) {
    const response = await run(JSON.stringify({ text: 'ok', board: { ...board, ...bad } }));
    assert.equal(response.result.at(-1).answer, 'ok');
    assert.equal(response.result.at(-1).board, undefined);
  }
});
test('metadata before text and unicode escapes are decoded without exposing JSON', async () => {
  const { result } = await run('{"gesture":"POINTING","emotion":"neutral","text":"hi \\u0645"}');
  assert.equal(result.filter(e => e.type === 'delta').map(e => e.text).join(''), 'hi م');
});
