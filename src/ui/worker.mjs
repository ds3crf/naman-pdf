import * as m from './vendor/mupdf.js';
import { createEngine } from './engine.mjs';
m.setLog({ error() {}, warning() {} });
const api = createEngine(m, async k => { const r = await fetch('/font/' + k); if (!r.ok) throw new Error('글꼴을 찾을 수 없습니다.'); return { data: await r.arrayBuffer(), index: +r.headers.get('x-index') }; });
let chain = Promise.resolve();
onmessage = e => { chain = chain.then(async () => { const { n, fn, a } = e.data; try { const r = await api[fn](a); const tr = r?.data?.buffer ? [r.data.buffer] : r instanceof Uint8Array ? [r.buffer] : []; postMessage({ n, r }, tr); } catch (x) { postMessage({ n, e: /[가-힣]/.test(x.message) ? x.message : 'PDF 처리 중 오류가 났습니다: ' + x.message }); } }); };
postMessage({ ready: 1 });
