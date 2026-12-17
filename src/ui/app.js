'use strict';
const $ = s => document.querySelector(s), H = (...a) => host.call(...a), PX = 96 / 72;
addEventListener('error', e => { try { host.call('log', (e.error?.stack || e.message) + ''); } catch {} });
addEventListener('unhandledrejection', e => { try { host.call('log', 'promise ' + (e.reason?.stack || e.reason)); } catch {} });
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), hexc = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
// ── 엔진 연결 ──
const W = new Worker('worker.mjs', { type: 'module' }); let wn = 0; const wait = new Map(); let engineUp; const engineReady = new Promise(r => engineUp = r);
W.onmessage = ({ data: d }) => { if (d.ready) return engineUp(); const p = wait.get(d.n); wait.delete(d.n); d.e ? p[1](new Error(d.e)) : p[0](d.r); };
W.onerror = () => { for (const p of wait.values()) p[1](new Error('PDF 엔진이 멈췄습니다. 프로그램을 다시 실행해 주세요.')); wait.clear(); };
const E = async (fn, a) => { await engineReady; return new Promise((ok, no) => { const n = ++wn; wait.set(n, [ok, no]); W.postMessage({ n, fn, a }); }); };
// ── 상태 ──
let clip = null, TS = 150, sideActive = false, cfg = {}, fonts = [], tabs = [], T = null, tool = 'select', menu = '홈', two = false, color = '#d92b1c', hicolor = '#ffe100', lw = 2, sel = null, pick = null, tsel = null, finds = null, placing = null;
const PDFF = [{ name: 'PDF 문서', extensions: ['pdf'] }], IMGX = ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp'], OFFX = ['docx', 'doc', 'rtf', 'xlsx', 'xls', 'xlsm', 'csv', 'pptx', 'ppt', 'hwp', 'hwpx'];
const base = p => p.split(/[\\/]/).pop(), stem = p => base(p).replace(/\.[^.]+$/, ''), ext = p => (p.split('.').pop() || '').toLowerCase();
let toastT; function toast(t, path) { const b = $('#toast'); b.replaceChildren(t); if (path) b.append(el('button', { textContent: '폴더 열기', onclick: () => H('show', path) })); b.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => b.classList.remove('on'), path ? 8000 : 4200); }
let stopFlag = false; function busy(t, v, max, stop) { $('#busy').hidden = !t; if (!t) return; $('#busyt').textContent = t; const p = $('#busyp'); if (max) { p.max = max; p.value = v; } else p.removeAttribute('value'); $('#busyx').hidden = !stop; }
$('#busyx').onclick = () => stopFlag = true;
const tick = () => new Promise(r => setTimeout(r));
async function run(t, f) { busy(t); try { return await f(); } catch (e) { busy(); H('log', `${t} ${e.stack || e.message}`); await alertBox('처리하지 못했습니다', e.message); } finally { busy(); } }
// ── 대화상자 ──
function form(title, fields, okText = '확인', note = '', check) {
  return new Promise(res => {
    const d = $('#dlg'), f = el('form', { method: 'dialog' }, el('h3', { textContent: title })), out = {}, err = el('p', { className: 'err' }); if (note) f.append(el('p', { textContent: note }));
    for (const x of fields) {
      let i; if (x.type === 'select') { i = el('select'); for (const [v, t] of x.options) i.append(new Option(t, v)); i.value = x.value ?? x.options[0]?.[0]; } else if (x.type === 'textarea') i = el('textarea', { rows: 3, value: x.value ?? '' }); else if (x.type === 'node') { f.append(x.node); continue; } else { i = el('input', { type: x.type || 'text' }); if (x.type === 'check') { i.type = 'checkbox'; i.checked = !!x.value; } else { if (x.min != null) i.min = x.min; if (x.max != null) i.max = x.max; i.value = x.value ?? ''; } if (x.ph) i.placeholder = x.ph; }
      i.name = x.name; out[x.name] = i; f.append(x.type === 'check' ? el('label', { className: 'chk' }, i, x.label) : el('label', { className: x.wide ? 'wide' : '' }, x.label, i));
    }
    const ok = el('button', { className: 'pri', textContent: okText, type: 'submit' }), no = el('button', { className: 'sec', textContent: '취소', type: 'button' });
    let done = false; const end = v => { if (done) return; done = true; d.oncancel = null; d.close(); res(v); };
    no.onclick = () => end(null); d.oncancel = e => { e.preventDefault(); end(null); };
    f.onsubmit = e => { e.preventDefault(); const v = {}; for (const k in out) v[k] = out[k].type === 'checkbox' ? out[k].checked : ['number', 'range'].includes(out[k].type) ? +out[k].value : out[k].value; const m = check?.(v); if (m) err.textContent = m; else end(v); };
    f.append(err, el('div', { className: 'btns' }, ...(okText ? [no, ok] : [no]))); d.replaceChildren(f); if (!d.open) d.showModal(); (Object.values(out)[0] || ok).focus();
  });
}
const alertBox = (t, m) => new Promise(r => { const d = $('#dlg'); let done; const end = () => { if (!done) { done = 1; d.oncancel = null; d.close(); r(); } }; d.replaceChildren(el('form', { method: 'dialog', onsubmit: e => { e.preventDefault(); end(); } }, el('h3', { textContent: t }), el('p', { textContent: m }), el('div', { className: 'btns' }, el('button', { className: 'pri', textContent: '확인' })))); d.oncancel = e => { e.preventDefault(); end(); }; if (!d.open) d.showModal(); });
const choice = (t, m, btns) => new Promise(r => { const d = $('#dlg'); let done; const end = v => { if (!done) { done = 1; d.oncancel = null; d.close(); r(v); } }; d.replaceChildren(el('form', { method: 'dialog', onsubmit: e => e.preventDefault() }, el('h3', { textContent: t }), el('p', { textContent: m }), el('div', { className: 'btns' }, ...btns.map(([v, x], i) => el('button', { type: 'button', className: i === btns.length - 1 ? 'pri' : 'sec', textContent: x, onclick: () => end(v) }))))); d.oncancel = e => { e.preventDefault(); end(null); }; if (!d.open) d.showModal(); });
// 쪽 범위 "1-3,5"
const N = () => T.info.pages.length, all = () => T.info.pages.map((_, i) => i);
function range(s, n = N()) { if (!s.trim()) return [...Array(n).keys()]; const r = []; for (const p of s.split(',')) { const m = /^\s*(\d+)\s*(?:[-~]\s*(\d+)?\s*)?$/.exec(p); if (!m) return null; const a = +m[1], b = /[-~]/.test(p) ? +(m[2] || n) : a; if (a < 1 || b > n || a > b) return null; for (let i = a; i <= b; i++) r.push(i - 1); } return r; }
const RF = { name: 'range', label: '쪽 범위', ph: '비우면 전체 (예: 1-3,5)' }, rchk = v => range(v.range) ? '' : '쪽 범위를 확인해 주세요. 예: 1-3,5';
const rs = P => { const r = []; for (const i of [...P].sort((a, b) => a - b)) { const l = r.at(-1); if (l && i === l[1] + 1) l[1] = i; else r.push([i, i]); } return r.map(([a, b]) => a === b ? a + 1 : `${a + 1}-${b + 1}`).join(','); };
const selStr = () => T.pages.size > 1 ? [...T.pages].sort((a, b) => a - b).map(i => i + 1).join(',') : '';
const targets = () => T.pages.size ? [...T.pages].sort((a, b) => a - b) : [T.cur];
// ── 문서 열기/저장 ──
async function askPw(name, f) { let note = `'${name}'은(는) 암호가 걸려 있습니다.`; for (;;) { const v = await form('암호 입력', [{ name: 'pw', label: '암호', type: 'password' }], '열기', note); if (!v) return null; const r = await f(v.pw); if (!r.needsPassword) return [r, v.pw]; note = '암호가 맞지 않습니다. 다시 입력해 주세요.'; } }
let ridN = 0; const newRid = () => `${Date.now().toString(36)}${(ridN++).toString(36)}`;
async function openBytes(bytes, name, path) {
  let info = await E('open', { bytes }); if (info.needsPassword) { busy(); const r = await askPw(name, pw => E('open', { bytes, password: pw })); if (!r) return; info = r[0]; }
  const t = { rid: newRid(), id: info.id, name, path, info, ver: 0, zoom: 0, cur: 0, pages: new Set(), dirtyNew: !path }; tabs.push(t); activate(t); fit('w'); return t;
}
async function openPath(p) {
  const had = tabs.find(t => t.path && t.path.toLowerCase() === p.toLowerCase()); if (had) return activate(had);
  if (ext(p) === 'npupdate') return update(p);
  if (ext(p) !== 'pdf') return convertIn([p]);
  await run('여는 중…', async () => { try { if (await openBytes(await H('read', p), base(p), p)) recent(p); } catch (e) { if (/파일이 없습니다/.test(e.message)) { cfg.recent = (cfg.recent || []).filter(x => x !== p); H('set', 'recent', cfg.recent); home(); } throw e; } });
}
function recent(p) { cfg.recent = [p, ...(cfg.recent || []).filter(x => x !== p)].slice(0, 12); H('set', 'recent', cfg.recent); home(); }
async function openDlg() { for (const p of await H('pick', { multi: true, filters: [{ name: 'PDF·이미지·오피스·한글', extensions: ['pdf', ...IMGX, ...OFFX, 'txt'] }, ...PDFF] })) await openPath(p); }
const isDirty = t => t.info.dirty || t.dirtyNew;
async function save(as) {
  let p = T.path; if (as || !p) { p = await H('pickSave', { name: as && T.path ? T.path : stem(T.name) + '.pdf', filters: PDFF }); if (!p) return false; }
  return !!await run('저장 중…', async () => { await H('write', p, await E('save', { id: T.id })); T.path = p; T.name = base(p); T.dirtyNew = false; T.info = await E('saved', { id: T.id }); H('recoverDel', T.rid); T.snap = T.ver; recent(p); drawTabs(); toast('저장했습니다: ' + T.name, p); return true; });
}
async function out(name, filter, f, label = '만드는 중…') { const p = await H('pickSave', { name: (T?.path ? T.path.replace(/[^\\/]*$/, '') : '') + name, filters: filter }); if (!p) return; if (tabs.some(t => t.path === p)) return alertBox('다른 이름을 써 주세요', '지금 열려 있는 파일 위에는 저장할 수 없습니다.'); return run(label, async () => { const b = await f(); if (!b) return; await H('write', p, b); toast('저장했습니다: ' + base(p), p); return p; }); }
async function closeTab(t) {
  if (isDirty(t)) { activate(t); const v = await choice('저장할까요?', `'${t.name}'에 저장하지 않은 내용이 있습니다.`, [['c', '취소'], ['n', '저장 안 함'], ['y', '저장']]); if (!v || v === 'c') return false; if (v === 'y' && !await save()) return false; }
  H('recoverDel', t.rid); const i = tabs.indexOf(t); tabs.splice(i, 1); if (T === t) activate(tabs[Math.min(i, tabs.length - 1)] || null); else drawTabs(); await E('close', { id: t.id }); return true;
}
// 저장하지 않은 문서는 1분마다 몰래 복구용으로 보관한다 (정상으로 저장·닫으면 지움)
setInterval(async () => { for (const t of tabs) if (isDirty(t) && t.snap !== t.ver) { const v = t.ver; try { await H('recoverPut', t.rid, { name: t.name, path: t.path || '' }, await E('save', { id: t.id })); t.snap = v; } catch {} } }, 60000);
async function recoverAsk() {
  const L = await H('recoverList'); if (!L.length) return;
  const v = await choice('저장하지 않은 문서 복구', `지난번에 저장하지 않고 꺼진 문서가 ${L.length}개 있습니다.\n\n${L.map(x => `· ${x.name} (${new Date(x.time).toLocaleString('ko-KR')})`).join('\n')}`, [['no', '버리기'], ['later', '나중에'], ['yes', '복구']]);
  if (v === 'no') { if (await choice('정말 버릴까요?', '버리면 되살릴 수 없습니다.', [['', '취소'], ['y', '버리기']]) === 'y') for (const x of L) H('recoverDel', x.id); return; }
  if (v !== 'yes') return;
  for (const x of L) await run('복구하는 중…', async () => { const t = await openBytes(await H('recoverGet', x.id), x.name, x.path || undefined); if (!t) return; H('recoverDel', x.id); t.dirtyNew = true; t.rid = x.id; drawTabs(); toast('복구했습니다. 확인한 뒤 저장해 주세요.'); });
}
async function restoreSession() { for (const x of cfg.session || []) { try { if (await openBytes(await H('read', x.p), base(x.p), x.p)) goto(Math.min(x.c || 0, N() - 1)); } catch {} } }
let closing = false; host.on('closing', async () => { if (closing || $('#dlg').open) return; closing = true; cfg.session = tabs.filter(t => t.path).map(t => ({ p: t.path, c: t.cur })); H('set', 'session', cfg.restore === false ? [] : cfg.session); for (const t of [...tabs]) if (!await closeTab(t)) { closing = false; return; } H('quit'); });
host.on('open-files', async l => { for (const p of l) await openPath(p); });
function activate(t) {
  if (T) { T.sx = $('#view').scrollLeft; T.sy = $('#view').scrollTop; } T = t; pick = tsel = finds = null; hidePop(); $('#findbar').hidden = true; document.body.classList.toggle('empty', !t); document.body.classList.remove('organize'); drawTabs(); drawRibbon(); if (!t) return home();
  layout(); $('#view').scrollTo(t.sx || 0, t.sy || 0); side(); status();
}
function drawTabs() { $('#tabs').replaceChildren(...tabs.map(t => el('div', { className: 'tab' + (t === T ? ' on' : ''), title: t.path || t.name, onclick: () => t !== T && activate(t), onauxclick: e => e.button === 1 && closeTab(t), oncontextmenu: e => tabMenu(e, t) }, el('span', { textContent: (isDirty(t) ? '● ' : '') + t.name }), el('button', { textContent: '×', ariaLabel: '닫기', onclick: e => { e.stopPropagation(); closeTab(t); } })))); H('title', (T ? T.name + ' - ' : '') + '나만의 PDF'); }
// 문서를 바꾸는 모든 작업은 여기를 거친다
async function allowed(k) { if (T.info.perm[k]) return true; const v = await form('편집 제한 문서', [{ name: 'pw', label: '소유자 암호', type: 'password' }], '확인', '작성자가 이 작업을 제한했습니다. 소유자(권한) 암호가 있어야 합니다.'); if (!v) return false; T.info = await E('auth', { id: T.id, password: v.pw }); if (T.info.perm[k]) return true; await alertBox('암호가 맞지 않습니다', '권한이 열리지 않았습니다.'); return false; }
async function act(fn, a = {}, perm = 'edit') {
  if (!await allowed(perm)) return; const t = T;
  try { const i = await E(fn, { id: t.id, ...a }); if (i?.needsPassword) return i; apply(t, i); return i; } catch (e) { apply(t, await E('info', { id: t.id })); await alertBox('처리하지 못했습니다', e.message); }
}
function apply(t, i) { const re = JSON.stringify(t.info.pages) !== JSON.stringify(i.pages); t.info = i; t.ver++; t.cache = {}; if (t !== T) return; tsel = null; $('#selbar').hidden = true; if (re) { t.cur = Math.min(t.cur, N() - 1); t.pages = new Set([...t.pages].filter(p => p < N())); const v = $('#view'), y = v.scrollTop; layout(); v.scrollTop = y; } side(); drawTabs(); status(); drawRibbon(); overlay(); pump(); }
const undo = () => T?.info.canUndo && (pick = null, hidePop(), act('undo')), redo = () => T?.info.canRedo && (pick = null, hidePop(), act('redo'));
// ── 화면 그리기 ──
const pgs = () => [...$('#pages').children];
function layout() {
  const z = T.zoom * PX, P = $('#pages'); P.className = two ? 'two' : ''; const old = pgs();
  T.info.pages.forEach(([w, h], i) => { let d = old[i]; if (!d) { d = el('div', { className: 'pg' }); d.append(document.createElementNS('http://www.w3.org/2000/svg', 'svg')); P.append(d); } d.dataset.i = i; d.style.width = w * z + 'px'; d.style.height = h * z + 'px'; d.querySelector('svg').setAttribute('viewBox', `0 0 ${w} ${h}`); });
  old.slice(N()).forEach(d => d.remove()); if (P.dataset.doc !== String(T.id)) { P.dataset.doc = T.id; pgs().forEach(d => { d.key = ''; d.querySelectorAll('canvas').forEach(c => c.remove()); }); } overlay(); pump();
}
function fit(m) { const v = $('#view'), [w, h] = T.info.pages[T.cur], W0 = (v.clientWidth - 52 - (two ? 12 : 0)) / (two ? 2 : 1), w2 = two ? Math.max(w, (T.info.pages[T.cur ^ 1] || [w])[0]) : w; setZoom(m === 'w' ? Math.min(W0 / w2 / PX, 3) : Math.min(W0 / w, (v.clientHeight - 32) / h) / PX); goto(T.cur); }
function setZoom(z, cx, cy) {
  const v = $('#view'), r = v.getBoundingClientRect(); z = Math.max(.1, Math.min(16, z)); cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
  const d = pgs()[T.cur], b = d?.getBoundingClientRect(), fx = b && (cx - b.left) / b.width, fy = b && (cy - b.top) / b.height; T.zoom = z; layout();
  if (b?.width) { const n = d.getBoundingClientRect(); v.scrollLeft += n.left + fx * n.width - cx; v.scrollTop += n.top + fy * n.height - cy; } status(); pump();
}
// 가로·세로 쪽이 섞인 문서는 넓은 쪽에 맞춰 칸이 넓어지므로, 고른 쪽이 화면 가운데 오게 옆으로도 맞춘다
function goto(i) { i = Math.max(0, Math.min(N() - 1, i)); T.cur = i; const d = pgs()[i], v = $('#view'); if (d) { const r = d.getBoundingClientRect(), b = v.getBoundingClientRect(); v.scrollTop += r.top - b.top - 10; const pr = two && pgs()[i ^ 1], q = pr ? pr.getBoundingClientRect() : r, L = Math.min(r.left, q.left), W = Math.max(r.right, q.right) - L; v.scrollLeft += W <= v.clientWidth ? L + W / 2 - (b.left + v.clientWidth / 2) : L - b.left - 16; } status(); }
function status() { if (!T) return; if (document.activeElement !== $('#pgno')) $('#pgno').value = T.cur + 1; $('#pgall').textContent = `/ ${N()}쪽`; $('#zoom').textContent = Math.round(T.zoom * 100) + '%'; document.querySelectorAll('.th').forEach((t, i) => { t.classList.toggle('cur', i === T.cur); t.classList.toggle('sel', T.pages.has(i)); }); }
let pumping = false, again = false;
async function pump() {
  if (pumping) { again = true; return; } pumping = true; try { do { again = false; while (await step()); } while (again); } catch (e) { if (!/문서를 찾을 수 없습니다/.test(e.message)) toast(e.message); } pumping = false; if (again) pump();
}
const CAP = 12e6;
async function step() {
  const t = T; if (!t || !t.zoom) return false; const v = $('#view').getBoundingClientRect(), L = pgs(), dpr = devicePixelRatio; const vis = [], near = [];
  if (v.height) L.forEach((d, i) => { const r = d.getBoundingClientRect(); if (r.bottom > v.top && r.top < v.bottom) vis.push([d, i, r]); else if (r.bottom > v.top - 900 && r.top < v.bottom + 1200) near.push([d, i]); else if (d.key && (r.bottom < v.top - 4000 || r.top > v.bottom + 4000)) { d.key = ''; d.querySelectorAll('canvas').forEach(c => c.remove()); } });
  const put = (d, im, cls) => { const c = el('canvas', { width: im.w, height: im.h, className: cls }); c.getContext('2d').putImageData(new ImageData(im.data, im.w, im.h), 0, 0); d.querySelector('canvas.' + cls)?.remove(); d.insertBefore(c, d.querySelector('svg')); return c; };
  const quick = async (d, i) => { const [w, h] = t.info.pages[i], k = Math.min(t.zoom * PX * dpr * .3, 600 / Math.max(w, h)), ver = t.ver, im = await E('render', { id: t.id, page: i, scale: k }); if (T !== t || ver !== t.ver || +d.dataset.i !== i || !d.isConnected || d.querySelector('canvas.lo')) return true; put(d, im, 'lo'); d.key = 'quick'; return true; };
  const one = async (d, i) => { const [w, h] = t.info.pages[i], s = t.zoom * PX * dpr, k = Math.min(s, Math.sqrt(CAP / w / h)), key = `${t.id}:${t.ver}:${k.toFixed(4)}`; if (d.key === key) return false; const ver = t.ver, im = await E('render', { id: t.id, page: i, scale: k }); if (T !== t || ver !== t.ver || +d.dataset.i !== i || !d.isConnected) return true; d.querySelector('canvas.hi')?.remove(); put(d, im, 'lo'); d.key = key; return true; };
  // 처음 보이는 쪽은 흐린 미리보기를 먼저 빠르게 보여 주고, 그 다음 선명하게 다시 그린다
  for (const [d, i] of vis) if (!d.querySelector('canvas.lo') && await quick(d, i)) return true;
  for (const [d, i] of vis) if (await one(d, i)) return true;
  for (const [d, i, r] of vis) { // 큰 도면 확대: 보이는 부분만 선명하게 다시 그린다
    const [w, h] = t.info.pages[i], s = t.zoom * PX * dpr; if (s <= Math.sqrt(CAP / w / h) * 1.01) { d.querySelector('canvas.hi')?.remove(); continue; }
    const c = [Math.max(0, v.left - r.left), Math.max(0, v.top - r.top), Math.min(r.width, v.right - r.left), Math.min(r.height, v.bottom - r.top)].map(x => Math.round(x * dpr)); if (c[2] - c[0] < 4 || c[3] - c[1] < 4) continue;
    const key = `${t.ver}:${s.toFixed(3)}:${c}`; if (d.querySelector('canvas.hi')?.key === key) continue;
    const ver = t.ver, im = await E('render', { id: t.id, page: i, scale: s, clip: c }); if (T !== t || ver !== t.ver || !d.isConnected || t.zoom * PX * dpr !== s) return true; const x = put(d, im, 'hi'); x.key = key; Object.assign(x.style, { left: c[0] / dpr + 'px', top: c[1] / dpr + 'px', width: im.w / dpr + 'px', height: im.h / dpr + 'px' }); return true;
  }
  if (!$('#thumbs').hidden && !document.body.classList.contains('noside')) { const tr = $('#thumbs').getBoundingClientRect(); for (const x of $('#thumbs').children) { const r = x.getBoundingClientRect(); if (r.bottom < tr.top || r.top > tr.bottom) continue; const i = +x.dataset.i, c = x.querySelector('canvas'), cw = c.clientWidth || TS, key = `${t.id}:${t.ver}:${Math.round(cw / 24)}`; if (c.key === key) continue; const [w, h] = t.info.pages[i], im = await E('render', { id: t.id, page: i, scale: Math.min(4, cw / w) * dpr }); if (T !== t) return true; c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(im.data, im.w, im.h), 0, 0); c.key = key; return true; } }
  for (const [d, i] of near.slice(0, 2)) if (await one(d, i)) return true;
  return false;
}
let st; $('#view').addEventListener('scroll', () => { if (!T) return; clearTimeout(st); st = setTimeout(() => { if (!T) return; const v = $('#view').getBoundingClientRect(), m = v.top + v.height * .35; let best = T.cur, bd = 1e9; pgs().forEach((d, i) => { const r = d.getBoundingClientRect(), k = r.top <= m && r.bottom >= m ? 0 : Math.min(Math.abs(r.top - m), Math.abs(r.bottom - m)); if (k < bd) { bd = k; best = i; } }); if (best !== T.cur) { T.cur = best; document.querySelectorAll('.th')[best]?.scrollIntoView({ block: 'nearest' }); } status(); pump(); }, 60); $('#selbar').hidden = true; });
$('#thumbs').addEventListener('scroll', () => pump());
addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
// 왼쪽 창 경계를 끌어서 폭(=미리보기 크기)을 바꾼다
function setTS(n, save) { TS = Math.round(Math.max(70, Math.min(innerWidth * .6 - 46, n))); document.documentElement.style.setProperty('--tw', TS + 'px'); side(); if (save) H('set', 'ts', TS); }
$('#split').onpointerdown = e => { e.preventDefault(); const s = $('#split'), x0 = e.clientX, t0 = TS; s.setPointerCapture(e.pointerId); s.classList.add('on'); let raf;
  s.onpointermove = m => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setTS(t0 + m.clientX - x0)); };
  s.onpointerup = () => { s.onpointermove = s.onpointerup = null; s.classList.remove('on'); setTS(TS, true); if (T) { fit('w'); pump(); } }; };
$('#split').ondblclick = () => { setTS(150, true); if (T) fit('w'); };
$('#thumbs').addEventListener('wheel', e => { if (!e.ctrlKey || !T) return; e.preventDefault(); const n = Math.round(Math.max(70, Math.min(480, TS * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))); if (n === TS) return; TS = n; document.documentElement.style.setProperty('--tw', TS + 'px'); H('set', 'ts', TS); side(); document.querySelector('.th.cur')?.scrollIntoView({ block: 'nearest' }); pump(); }, { passive: false });
addEventListener('pointerdown', e => { if (!e.target.closest('#ctx')) hideCtx(); sideActive = !!e.target.closest('aside'); }, true); addEventListener('resize', () => T && pump());
$('#view').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); setZoom(T.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); } }, { passive: false });
// ── 왼쪽 패널 ──
let lastTh = 0, dragTh = null;
function side() {
  const B = $('#thumbs'); while (B.children.length > N()) B.lastChild.remove();
  T.info.pages.forEach(([w, h], i) => { let d = B.children[i]; if (!d) { d = el('div', { className: 'th', draggable: true }, el('canvas'), el('span')); B.append(d); } d.dataset.i = i; const k = TS / Math.max(w, h), c = d.firstChild, org = document.body.classList.contains('organize');
    // 페이지 정리 화면: 줄마다 높이를 같게 하고 남는 폭은 늘려서 채운다 (빈칸 없이)
    if (org) { const ar = w / h; d.style.flexGrow = ar; d.style.flexBasis = ar * TS * 1.5 + 'px'; c.style.width = '100%'; c.style.height = 'auto'; c.style.aspectRatio = `${w} / ${h}`; }
    else { d.style.flexGrow = d.style.flexBasis = c.style.aspectRatio = ''; c.style.width = w * k + 'px'; c.style.height = h * k + 'px'; } const lb = T.info.labels?.[i]; d.lastChild.replaceChildren(String(i + 1), ...(lb ? [el('small', { textContent: lb })] : [])); }); status(); drawMarks(); if (!$('#notes').hidden) drawNotes();
}
$('#thumbs').onclick = e => { const d = e.target.closest('.th'); if (!d) return; const i = +d.dataset.i; if (e.shiftKey) { T.pages.clear(); for (let k = Math.min(lastTh, i); k <= Math.max(lastTh, i); k++) T.pages.add(k); } else if (e.ctrlKey) { T.pages.has(i) ? T.pages.delete(i) : T.pages.add(i); lastTh = i; } else { T.pages = new Set([i]); lastTh = i; } if (document.body.classList.contains('organize')) T.cur = i; else goto(i); status(); };
$('#thumbs').ondblclick = e => { const d = e.target.closest('.th'); if (d && document.body.classList.contains('organize')) { toggleOrg(); goto(+d.dataset.i); } };
$('#thumbs').ondragstart = e => { const i = +e.target.dataset.i; if (!T.pages.has(i)) T.pages = new Set([i]); dragTh = [...T.pages].sort((a, b) => a - b); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'page'); status(); };
const clr = () => document.querySelectorAll('.th').forEach(x => x.classList.remove('before', 'after'));
const side2 = (e, d) => { const r = d.getBoundingClientRect(); return document.body.classList.contains('organize') ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2; };
$('#thumbs').ondragover = e => { if (!dragTh) return; e.preventDefault(); clr(); const d = e.target.closest('.th'); if (d) d.classList.add(side2(e, d) ? 'after' : 'before'); };
$('#thumbs').ondrop = async e => { const d = e.target.closest('.th'), m = dragTh; clr(); dragTh = null; if (!m || !d) return; e.preventDefault(); e.stopPropagation(); const at = +d.dataset.i + (side2(e, d) ? 1 : 0), s = new Set(m), a = all(), o = [...a.slice(0, at).filter(i => !s.has(i)), ...m, ...a.slice(at).filter(i => !s.has(i))]; if (o.every((v, i) => v === i)) return; const f = o.indexOf(m[0]); if (await act('arrange', { order: o })) { T.pages = new Set(m.map((_, i) => f + i)); status(); } };
$('#thumbs').ondragend = () => { dragTh = null; clr(); };
function toggleOrg() { document.body.classList.toggle('organize'); document.body.classList.remove('noside'); showSide('thumbs'); side(); drawRibbon(); requestAnimationFrame(() => { layout(); if (!document.body.classList.contains('organize')) goto(T.cur); }); }
function showSide(s) { document.querySelectorAll('#sidetabs button').forEach(b => { b.classList.toggle('on', b.dataset.s === s); $('#' + b.dataset.s).hidden = b.dataset.s !== s; }); if (s === 'notes') drawNotes(); pump(); }
$('#sidetabs').onclick = e => e.target.dataset.s && showSide(e.target.dataset.s);
function drawMarks() { const r = []; const go = (l, n) => l.forEach(o => { r.push(el('div', { className: 'item', style: `padding-left:${6 + n * 12}px` }, el('span', { textContent: o.title, style: 'cursor:pointer', onclick: () => goto(o.page) }), el('small', { textContent: o.page >= 0 ? o.page + 1 : '' }), el('button', { textContent: '×', ariaLabel: '책갈피 삭제', style: 'padding:0 6px', onclick: () => act('bookmark', { remove: o.path }) }))); go(o.down, n + 1); }); go(T.info.outline, 0); $('#marks').replaceChildren(...(r.length ? r : [el('div', { className: 'side-empty', textContent: '책갈피가 없습니다. 편집 메뉴의 책갈피로 지금 쪽을 추가하세요.' })])); }
const KIND = { Text: '메모', Highlight: '형광펜', Underline: '밑줄', StrikeOut: '취소선', Squiggly: '물결 밑줄', Square: '사각형', Circle: '원', Line: '선', Ink: '펜', Stamp: '도장·그림', FreeText: '글상자' };
async function drawNotes() { const t = T, ver = t.ver, r = []; for (let i = 0; i < N() && i < 500; i++) { for (const a of await annots(i)) r.push(el('button', { className: 'item', onclick: () => { goto(i); pick = { page: i, a }; overlay(); } }, el('span', { textContent: (a.text ? '글상자' : KIND[a.type] || a.type) + (a.contents ? ': ' + a.contents.slice(0, 80) : '') }), el('small', { textContent: i + 1 + '쪽' }))); if (T !== t || t.ver !== ver) return; } $('#notes').replaceChildren(...(r.length ? r : [el('div', { className: 'side-empty', textContent: '주석이 없습니다.' })])); }
const cached = async (k, i) => { const t = T, c = t.cache ??= {}; return c[k + i] ??= E(k, { id: t.id, page: i }); }, annots = i => cached('annots', i);
// ── 덧그림(선택·찾기·편집 표시) ──
const poly = (q, f) => `<polygon points="${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}" fill="${f}"/>`, box = (r, s) => `<rect x="${r[0]}" y="${r[1]}" width="${Math.max(0, r[2] - r[0])}" height="${Math.max(0, r[3] - r[1])}" ${s}/>`;
let live = null, editLines = {};
function overlay() {
  if (!T) return; const u = 1 / (T.zoom * PX || 1);
  pgs().forEach((d, i) => { let s = ''; if (finds) finds.hits.forEach((h, k) => { if (h.page === i) h.quads.forEach(q => s += poly(q, k === finds.at ? '#ff7a0099' : '#ffd80066')); }); if (tsel?.page === i) tsel.quads.forEach(q => s += poly(q, '#2f7de155')); if (tool === 'edit' && editLines[i]?.ver === T.ver) editLines[i].l.forEach(l => s += box([l.bbox[0] - 1, l.bbox[1] - 1, l.bbox[2] + 1, l.bbox[3] + 1], `fill="#b8321f0a" stroke="#b8321f" stroke-width="${u * .8}" stroke-dasharray="${3 * u}"`)); if (pick?.page === i) { const r = pick.rect || pick.a.rect; s += box(r, `fill="none" stroke="#b8321f" stroke-width="${1.6 * u}" stroke-dasharray="${5 * u} ${3 * u}"`); if (canMove(pick.a)) s += box([r[2] - 5 * u, r[3] - 5 * u, r[2] + 5 * u, r[3] + 5 * u], 'fill="#b8321f"'); } if (live?.page === i) s += live.svg; d.querySelector('svg').innerHTML = s; });
}
const canMove = a => !['Highlight', 'Underline', 'StrikeOut', 'Squiggly'].includes(a.type);
async function showEdit() { if (tool !== 'edit' || !T) return; const t = T, v = $('#view').getBoundingClientRect(); for (const [i, d] of pgs().entries()) { const r = d.getBoundingClientRect(); if (r.bottom < v.top || r.top > v.bottom || editLines[i]?.ver === t.ver && editLines[i].id === t.id) continue; const ver = t.ver, l = await E('blocks', { id: t.id, page: i }); if (T !== t || ver !== t.ver) return; editLines[i] = { ver, id: t.id, l }; overlay(); } } setInterval(showEdit, 350);
function setTool(t, ph) { tool = t; placing = ph || null; if (t !== 'select') { pick = tsel = null; $('#selbar').hidden = true; } if (t !== 'edit') editLines = {}; hidePop(); document.body.classList.remove('t-select', 't-hand', 't-edit', 't-draw'); document.body.classList.add(['select', 'hand', 'edit'].includes(t) ? 't-' + t : 't-draw'); $('#hint').textContent = { edit: '점선 안의 글자를 눌러 고치세요', text: '글을 넣을 곳을 누르세요', note: '메모를 붙일 곳을 누르세요', place: '넣을 곳을 누르세요', redact: '지울 곳을 끌어서 표시하세요', crop: '남길 부분을 끌어서 표시하세요', link: '링크를 걸 곳을 끌어서 표시하세요', highlight: '글자를 끌어서 칠하세요', underline: '글자를 끌어서 그으세요', strike: '글자를 끌어서 그으세요' }[t] || ''; drawRibbon(); overlay(); showEdit(); }
// ── 마우스 ──
const at = (e, d) => { const r = d.getBoundingClientRect(), [w, h] = T.info.pages[+d.dataset.i]; return [(e.clientX - r.left) / r.width * w, (e.clientY - r.top) / r.height * h]; };
const norm = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], inR = (p, r, m = 0) => p[0] >= r[0] - m && p[0] <= r[2] + m && p[1] >= r[1] - m && p[1] <= r[3] + m;
const DRAG = ['rect', 'ellipse', 'line', 'arrow', 'redact', 'crop', 'link'], MARK = ['highlight', 'underline', 'strike'];
let drag = null, selBusy = false, lastDown = { t: 0, n: 0, x: 0, y: 0 };
const clicksAt = e => { const l = lastDown, n = e.timeStamp - l.t < 450 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 6 ? l.n + 1 : 1; lastDown = { t: e.timeStamp, n, x: e.clientX, y: e.clientY }; return n; };
$('#view').addEventListener('pointerdown', async e => {
  if (!T || e.button === 2) return; const V = $('#view'); if (e.offsetX > V.clientWidth && e.target === V) return; hidePop(); $('#selbar').hidden = true; V.focus({ preventScroll: true });
  if (tool === 'hand' || e.button === 1) { e.preventDefault(); drag = { pan: [e.clientX, e.clientY, V.scrollLeft, V.scrollTop] }; V.setPointerCapture(e.pointerId); return; }
  const d = e.target.closest('.pg'); if (!d) { pick = tsel = null; overlay(); return; } const i = +d.dataset.i, p = at(e, d), u = 1 / (T.zoom * PX); T.cur = i; V.setPointerCapture(e.pointerId);
  const g = drag = { d, i, a: p, b: p, sx: e.clientX, sy: e.clientY, pts: [p], clicks: clicksAt(e) };
  if (tool === 'select') {
    if (pick?.page === i && canMove(pick.a) && inR(p, [pick.a.rect[2], pick.a.rect[3], pick.a.rect[2], pick.a.rect[3]], 8 * u)) { g.size = pick.a; return; }
    g.wait = true; const l = await annots(i), hit = l.findLast(a => inR(p, a.rect, 2 * u)); g.wait = false;
    if (hit) { pick = { page: i, a: hit }; tsel = null; g.move = canMove(hit) ? hit : null; g.mark = !g.move; overlay(); } else { pick = null; tsel = null; overlay(); g.sel = true; }
  }
});
$('#view').addEventListener('pointermove', async e => {
  const g = drag; if (!g) { if (tool === 'select' && T) { const d = e.target.closest?.('.pg'); if (d && T.cache?.['links' + d.dataset.i]) { const l = await T.cache['links' + d.dataset.i]; d.style.cursor = l.some(x => inR(at(e, d), x.rect)) ? 'pointer' : ''; } else if (d) cached('links', +d.dataset.i); } return; }
  if (g.pan) { const V = $('#view'); V.scrollLeft = g.pan[2] + g.pan[0] - e.clientX; V.scrollTop = g.pan[3] + g.pan[1] - e.clientY; return; }
  g.b = at(e, g.d); if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) > 4) g.moved = true; if (!g.moved || g.wait) return; const u = 1 / (T.zoom * PX), dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1];
  if (g.move) { const r = g.move.rect; pick.rect = [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy]; overlay(); }
  else if (g.size) { const r = g.size.rect, keep = g.size.type === 'Stamp'; let w = Math.max(8, r[2] - r[0] + dx), h = Math.max(8, r[3] - r[1] + dy); if (keep) h = w * (r[3] - r[1]) / (r[2] - r[0]); pick.rect = [r[0], r[1], r[0] + w, r[1] + h]; overlay(); }
  else if (g.sel || g.mark || MARK.includes(tool)) { if (g.mark) pick = null; if (selBusy) return; selBusy = true; try { const s = await E('select', { id: T.id, page: g.i, a: g.a, b: g.b }); if (drag === g) { tsel = { page: g.i, ...s }; overlay(); } } finally { selBusy = false; } }
  else if (tool === 'ink') { g.pts.push(g.b); live = { page: g.i, svg: `<polyline points="${g.pts.join(' ')}" fill="none" stroke="${color}" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round"/>` }; overlay(); }
  else if (DRAG.includes(tool)) { const r = norm(g.a, g.b), s = `fill="none" stroke="${color}" stroke-width="${lw}"`; live = { page: g.i, svg: tool === 'line' || tool === 'arrow' ? `<line x1="${g.a[0]}" y1="${g.a[1]}" x2="${g.b[0]}" y2="${g.b[1]}" ${s}/>` : tool === 'ellipse' ? `<ellipse cx="${(r[0] + r[2]) / 2}" cy="${(r[1] + r[3]) / 2}" rx="${(r[2] - r[0]) / 2}" ry="${(r[3] - r[1]) / 2}" ${s}/>` : box(r, tool === 'rect' ? s : `fill="${tool === 'redact' ? '#000a' : '#b8321f22'}" stroke="#b8321f" stroke-width="${u}"`) }; overlay(); }
});
$('#view').addEventListener('pointerup', async e => {
  const g = drag; drag = null; if (!g || g.pan) return; const i = g.i; while (g.wait) await tick(); const r = norm(g.a, g.b), ok = g.moved && r[2] - r[0] + r[3] - r[1] > 4, c = rgb(color); live = null;
  const add = (d, p = 'annotate') => act('addAnnot', { page: i, d }, p);
  if (g.move || g.size) { if (g.moved && pick?.rect) { const n = pick.a.num; await act('editAnnot', { page: i, num: n, rect: pick.rect }, 'annotate'); const a = (await annots(i)).find(x => x.num === n); pick = a ? { page: i, a } : null; overlay(); } else if (g.clicks > 1 && pick) editPick(e); return; }
  if (g.mark && !g.moved) { if (g.clicks > 1 && pick) editPick(e); return; }
  if (tool === 'select') {
    if (!g.moved && g.clicks > 1) { const s = await E('select', { id: T.id, page: i, a: g.a, b: g.a, mode: g.clicks > 2 ? 'lines' : 'words' }); tsel = { page: i, ...s }; }
    else if (g.moved) tsel = { page: i, ...await E('select', { id: T.id, page: i, a: g.a, b: g.b }) };
    else { const w = (await cached('widgets', i)).find(w => inR(g.a, w.rect)); if (w && !w.ro) return fillWidget(i, w, e); const l = (await cached('links', i)).find(l => inR(g.a, l.rect)); if (l) { if (!l.ext) return goto(l.page); if (await choice('링크 열기', l.uri, [['', '취소'], ['y', '열기']]) === 'y') H('openLink', l.uri); } return; }
    overlay(); if (tsel?.text?.trim()) selBar(e); return;
  }
  if (MARK.includes(tool)) { if (g.moved) { const s = await E('select', { id: T.id, page: i, a: g.a, b: g.b }); tsel = null; if (s.quads.length) await add({ kind: tool, quads: s.quads, color: tool === 'highlight' ? rgb(hicolor) : c }); else toast('글자가 없는 곳입니다. 스캔 문서라면 도구 메뉴의 글자 인식(OCR)을 먼저 해 주세요.'); } }
  else if (tool === 'ink') { if (g.pts.length > 1) await add({ kind: 'ink', ink: [g.pts], color: c, width: lw }); }
  else if (tool === 'line' || tool === 'arrow') { if (ok) await add({ kind: tool, a: g.a, b: g.b, color: c, width: lw }); }
  else if (tool === 'rect' || tool === 'ellipse') { if (ok) await add({ kind: tool, rect: r, color: c, width: lw }); }
  else if (tool === 'redact') { if (ok && await choice('영구 가리기', '표시한 곳의 글자와 그림을 완전히 지우고 검게 덮습니다. 저장한 뒤에는 되살릴 수 없습니다.', [['', '취소'], ['y', '지우기']]) === 'y') await act('redact', { page: i, rects: [r] }); }
  else if (tool === 'crop') { if (ok) { const v = await choice('페이지 자르기', '표시한 부분만 보이게 합니다. 바깥 내용은 숨겨질 뿐 파일 안에는 남습니다.', [['', '취소'], ['all', '모든 쪽'], ['one', '이 쪽만']]); if (v) { await act('crop', { pages: v === 'all' ? all() : [i], rect: r }); setTool('select'); } } }
  else if (tool === 'link') { if (ok) { const v = await form('링크 추가', [{ name: 'u', label: '주소 또는 쪽 번호', ph: 'https://… 또는 12' }], '추가', '', v => /^\d+$/.test(v.u.trim()) ? (+v.u < 1 || +v.u > N() ? '없는 쪽입니다.' : '') : /^(https?:\/\/|mailto:)\S+$/i.test(v.u.trim()) ? '' : 'https://로 시작하는 주소나 쪽 번호를 넣어 주세요.'); if (v) { const s = v.u.trim(); await act('addLink', { page: i, rect: r, uri: /^\d+$/.test(s) ? '#page=' + s : s }); toast('링크를 추가했습니다.'); setTool('select'); } } }
  else if (tool === 'text') popText(e, { text: '', size: cfg.tsize || 12, color, font: cfg.tfont || fonts[0][0] }, d => add({ kind: 'text', x: g.a[0], y: g.a[1], ...d }).then(() => setTool('select')));
  else if (tool === 'note') popNote(e, '', t => add({ kind: 'note', x: g.a[0], y: g.a[1], text: t, color: [1, .82, .1] }).then(() => setTool('select')));
  else if (tool === 'place' && placing) { const { bytes, w, h } = placing, [pw, ph] = T.info.pages[i], k = ok ? 0 : Math.min(placing.size / w, pw * .6 / w, ph * .6 / h), W = ok ? r[2] - r[0] : w * k, R = ok ? [r[0], r[1], r[0] + W, r[1] + W * h / w] : [g.a[0] - w * k / 2, g.a[1] - h * k / 2, g.a[0] + w * k / 2, g.a[1] + h * k / 2]; const x = await add({ kind: 'image', bytes, rect: R }); setTool('select'); if (x?.num) { const a = (await annots(i)).find(q => q.num === x.num); if (a) pick = { page: i, a }; } }
  else if (tool === 'edit') { const L = editLines[i]?.l || [], k = L.findLastIndex(l => inR(g.a, l.bbox, 1)); if (k < 0) toast('여기는 고칠 수 있는 글자가 없습니다.\n스캔 문서이거나 글자 정보가 깨진 PDF(한글에서 만든 PDF에 흔함)라면\n도구 > 글자 인식(OCR)을 먼저 하면 고칠 수 있습니다.'); else { const l = L[k]; const fk = l.bold ? ['malgunb', 'nanumb'] : l.serif && /batang|바탕|myeong|명조|serif|times/i.test(l.font) ? ['batang', 'myeongjo'] : ['malgun', 'nanum']; const alt = fk.find(f => fonts.some(x => x[0] === f)); popText(e, { text: l.text, size: Math.round(l.size * 10) / 10, color: hexc(l.color), font: 'orig', orig: true }, async d => { const r = await act('replaceBlock', { page: i, block: l.block, expect: l.text, text: d.text, size: d.size, color: d.color, fontKey: d.font, fallback: alt }); if (r?.over > 0) toast(`문단이 원래보다 ${r.over}줄 길어졌습니다. 아래 내용과 겹치면 Ctrl+Z로 되돌리거나 글을 줄여 주세요.`); }, true, alt); } }
  overlay();
});
$('#view').addEventListener('pointercancel', () => { drag = live = null; overlay(); });
function popAt(e, ...k) { const p = $('#pop'); p.replaceChildren(...k); p.hidden = false; const r = p.getBoundingClientRect(); p.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 10)) + 'px'; p.style.top = Math.max(8, Math.min(e.clientY + 14, innerHeight - r.height - 10)) + 'px'; }
const hidePop = () => { $('#pop').hidden = true; };
const btns = (ok, t = '적용') => el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: '취소', onclick: hidePop }), el('button', { className: 'pri', textContent: t, onclick: ok }));
function popText(e, o, done, line, alt) {
  const t = el('textarea', { value: o.text, rows: Math.min(10, Math.max(line ? 2 : 3, Math.ceil(o.text.length / 34) + (o.text.match(/\n/g) || []).length)), ariaLabel: '내용' }), s = el('input', { type: 'number', min: 3, max: 400, step: .5, value: o.size, ariaLabel: '글자 크기' }), c = el('input', { type: 'color', value: o.color, ariaLabel: '글자 색' }), f = el('select', { ariaLabel: '글꼴' }, ...(o.orig ? [new Option('원래 글꼴 (없는 글자는 ' + (fonts.find(x => x[0] === alt)?.[1] || '나눔고딕') + ')', 'orig')] : []), ...fonts.map(x => new Option(x[1], x[0]))), b = el('input', { type: 'checkbox', checked: !!o.border }); f.value = o.font; if (!f.value) f.selectedIndex = 0;
  const ok = () => { const size = Math.max(3, Math.min(400, +s.value || 12)); if (!line && !t.value.trim()) return hidePop(); hidePop(); if (!line) { cfg.tsize = size; cfg.tfont = f.value; H('set', 'tsize', size); H('set', 'tfont', f.value); } done({ text: t.value, size, color: rgb(c.value), font: f.value, border: b.checked }); };
  t.onkeydown = k => { if (k.key === 'Enter' && !k.isComposing && k.ctrlKey) { k.preventDefault(); ok(); } if (k.key === 'Escape') hidePop(); };
  popAt(e, t, el('div', { className: 'r' }, f, s, c, ...(line ? [] : [el('label', {}, b, ' 테두리')])), btns(ok)); setTimeout(() => { t.focus(); if (line) t.select(); });
}
function popNote(e, v, done) { const t = el('textarea', { value: v, rows: 4, ariaLabel: '메모 내용' }); const ok = () => { hidePop(); done(t.value); }; t.onkeydown = k => { if (k.key === 'Enter' && k.ctrlKey) ok(); if (k.key === 'Escape') hidePop(); }; popAt(e, t, btns(ok)); setTimeout(() => t.focus()); }
function editPick(e) { const { page, a } = pick; if (a.text) popText(e, { ...a.text, color: hexc(a.text.color) }, d => act('editAnnot', { page, num: a.num, d: { ...a.text, ...d } }, 'annotate').then(() => { pick = null; overlay(); })); else if (a.type !== 'Stamp') popNote(e, a.contents || '', t => act('editAnnot', { page, num: a.num, text: t }, 'annotate')); }
function fillWidget(page, w, e) { const set = value => act('setWidget', { page, i: w.i, value }, 'form'); if (w.kind === 'check') return set(); if (w.kind === 'text') return popNote(e, w.value, v => set(w.multi ? v : v.replace(/\n/g, ' '))); if (w.kind === 'choice') { const s = el('select', { ariaLabel: '선택' }, ...w.options.map(o => new Option(Array.isArray(o) ? o[1] ?? o[0] : o, Array.isArray(o) ? o[0] : o))); s.value = w.value; popAt(e, s, btns(() => { hidePop(); set(s.value); })); } }
async function copySel() { if (!tsel?.text) return; if (!await allowed('copy')) return; await H('copy', tsel.text); toast('복사했습니다.'); }
function selBar(e) { const b = $('#selbar'), m = k => () => { const s = tsel; b.hidden = true; act('addAnnot', { page: s.page, d: { kind: k, quads: s.quads, color: rgb(k === 'highlight' ? hicolor : color) } }, 'annotate'); }; b.replaceChildren(...[['복사', () => { b.hidden = true; copySel(); }], ['형광펜', m('highlight')], ['밑줄', m('underline')], ['취소선', m('strike')]].map(([t, f]) => el('button', { textContent: t, onclick: f }))); b.hidden = false; b.style.left = Math.min(e.clientX, innerWidth - 260) + 'px'; b.style.top = Math.min(e.clientY + 12, innerHeight - 90) + 'px'; }
const delPick = async () => { if (!pick) return; const p = pick; pick = null; await act('delAnnot', { page: p.page, num: p.a.num }, 'annotate'); };
// ── 찾기 ──
let fseq = 0; function openFind() { $('#findbar').hidden = false; $('#find').focus(); $('#find').select(); } function closeFind() { $('#findbar').hidden = true; finds = null; fseq++; overlay(); }
async function doFind() { const q = $('#find').value.trim(), n = ++fseq, t = T; finds = null; overlay(); if (!q) return $('#findn').textContent = ''; const f = { q, hits: [], at: -1 }; for (let i = 0; i < N(); i++) { const h = await E('search', { id: t.id, needle: q, page: i }); if (n !== fseq || T !== t) return; h.forEach(quads => f.hits.push({ page: i, quads })); if (f.hits.length && f.at < 0) { finds = f; hop(1); } $('#findn').textContent = f.hits.length ? `${f.at + 1} / ${f.hits.length}` : `${i + 1}쪽 찾는 중`; } finds = f; if (!f.hits.length) $('#findn').textContent = '없음'; overlay(); }
function hop(d) { if (!finds?.hits.length) return; const L = finds.hits.length; finds.at = (finds.at + d + L) % L; const h = finds.hits[finds.at], p = pgs()[h.page], v = $('#view'), r = p.getBoundingClientRect(), b = v.getBoundingClientRect(), k = T.zoom * PX; v.scrollTop += r.top + h.quads[0][1] * k - b.top - b.height / 3; const x = r.left + h.quads[0][0] * k - b.left; if (x < 0 || x > b.width - 60) v.scrollLeft += x - b.width / 3; $('#findn').textContent = `${finds.at + 1} / ${L}`; overlay(); }
$('#find').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { if (finds?.q === $('#find').value.trim()) hop(e.shiftKey ? -1 : 1); else doFind(); } if (e.key === 'Escape') closeFind(); }; $('#findbar').onclick = e => { const f = e.target.dataset.f; if (f === '0') closeFind(); else if (f) finds?.q === $('#find').value.trim() ? hop(+f) : doFind(); };
// ── 도장·서명·그림 ──
const toBytes = async u => new Uint8Array(await (await fetch(u)).arrayBuffer()), load = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('그림을 읽지 못했습니다.')); i.src = u; });
async function place(url, size) { const i = await load(url); setTool('place', { bytes: await toBytes(url), w: i.naturalWidth, h: i.naturalHeight, size }); }
function drawStamp(t, date) { const c = el('canvas'), x = c.getContext('2d'); if (date) { c.width = c.height = 320; x.strokeStyle = x.fillStyle = '#c4281a'; x.lineWidth = 10; x.beginPath(); x.arc(160, 160, 150, 0, 7); x.stroke(); x.lineWidth = 6; for (const y of [120, 200]) { const w = Math.sqrt(150 ** 2 - (y - 160) ** 2); x.beginPath(); x.moveTo(160 - w, y); x.lineTo(160 + w, y); x.stroke(); } x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 50px "Malgun Gothic","Noto Sans CJK KR"'; x.fillText(t[0], 160, 76, 200); x.fillText(t[2], 160, 246, 200); x.font = 'bold 46px "Malgun Gothic","Noto Sans CJK KR"'; x.fillText(t[1], 160, 162, 270); } else { const f = 'bold 90px "Malgun Gothic","Noto Sans CJK KR"'; x.font = f; c.width = x.measureText(t).width + 90; c.height = 160; x.font = f; x.strokeStyle = x.fillStyle = '#c4281a'; x.lineWidth = 10; x.strokeRect(8, 8, c.width - 16, 144); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, c.width / 2, 84); } return c.toDataURL(); }
async function importImg(white) { const [p] = await H('pick', { filters: [{ name: '그림', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'gif'] }] }); if (!p) return; const b = new Blob([await H('read', p)]), u = URL.createObjectURL(b), i = await load(u), k = Math.min(1, (white ? 700 : 3000) / Math.max(i.naturalWidth, i.naturalHeight)), c = el('canvas', { width: i.naturalWidth * k, height: i.naturalHeight * k }), x = c.getContext('2d'); x.drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(u); if (white) { const d = x.getImageData(0, 0, c.width, c.height); for (let j = 0; j < d.data.length; j += 4) { const m = Math.min(d.data[j], d.data[j + 1], d.data[j + 2]); if (m > 200) d.data[j + 3] = Math.min(d.data[j + 3], Math.max(0, (245 - m) * 5.6)); } x.putImageData(d, 0, 0); } return c.toDataURL(!white && ['jpg', 'jpeg'].includes(ext(p)) ? 'image/jpeg' : 'image/png', .92); }
function gallery(title, items, extra, size) { const d = $('#dlg'), g = el('div', { className: 'stamps' }), f = el('form', { method: 'dialog', onsubmit: e => e.preventDefault() }, el('h3', { textContent: title }), g); const draw = () => g.replaceChildren(...items().map(s => el('div', {}, el('button', { type: 'button', className: 's', onclick: () => { d.close(); place(s.url, size); } }, el('img', { src: s.url, alt: s.name || '저장한 그림' })), s.del ? el('button', { type: 'button', className: 'x', textContent: '×', ariaLabel: '삭제', onclick: () => { s.del(); draw(); } }) : null))); draw(); f.append(...extra(draw), el('div', { className: 'btns' }, el('button', { type: 'button', className: 'sec', textContent: '닫기', onclick: () => d.close() }))); d.oncancel = null; d.replaceChildren(f); if (!d.open) d.showModal(); }
const store = k => (cfg[k] || []).map((url, i) => ({ url, del: () => { cfg[k].splice(i, 1); H('set', k, cfg[k]); } })), keep = (k, u) => { cfg[k] = [u, ...(cfg[k] || [])].slice(0, 16); H('set', k, cfg[k]); };
function stamps() {
  const name = el('input', { value: cfg.sname || '', placeholder: '부서', ariaLabel: '부서' }), who = el('input', { value: cfg.swho || '', placeholder: '이름', ariaLabel: '이름' }), txt = el('input', { placeholder: '직접 쓴 문구로 도장 만들기', ariaLabel: '도장 문구' }), today = new Date(), ds = `${String(today.getFullYear()).slice(2)}. ${today.getMonth() + 1}. ${today.getDate()}.`;
  gallery('도장', () => [...store('stamps'), { url: drawStamp([name.value || '확인', ds, who.value || ' '], true), name: '날짜 도장' }, ...['승인', '검토', '확인', '접수', '사본', '원본대조필', '대외비', '반려'].map(t => ({ url: drawStamp(t), name: t }))], draw => { name.oninput = () => { H('set', 'sname', cfg.sname = name.value); draw(); }; who.oninput = () => { H('set', 'swho', cfg.swho = who.value); draw(); }; return [el('label', {}, '날짜 도장', el('div', { style: 'display:flex;gap:6px' }, name, who)), el('label', {}, '문구 도장', el('div', { style: 'display:flex;gap:6px' }, txt, el('button', { type: 'button', className: 'sec', style: 'flex:none', textContent: '만들기', onclick: () => { if (txt.value.trim()) { keep('stamps', drawStamp(txt.value.trim())); txt.value = ''; draw(); } } }))), el('button', { type: 'button', className: 'sec', textContent: '내 도장 그림 가져오기 (흰 배경은 투명하게)', onclick: async () => { const u = await importImg(true).catch(e => toast(e.message)); if (u) { keep('stamps', u); draw(); } } })]; }, 75);
}
function signs() {
  gallery('서명', () => store('signs'), draw => { const c = el('canvas', { id: 'pad', width: 840, height: 300 }), x = c.getContext('2d'); let on = false, last, used; const P = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 840 / r.width, (e.clientY - r.top) * 300 / r.height]; }; c.onpointerdown = e => { on = true; last = P(e); c.setPointerCapture(e.pointerId); }; c.onpointerup = () => on = false; c.onpointermove = e => { if (!on) return; const p = P(e); x.lineWidth = 6; x.lineCap = 'round'; x.strokeStyle = '#111'; x.beginPath(); x.moveTo(...last); x.lineTo(...p); x.stroke(); last = p; used = true; }; const clear = () => { x.clearRect(0, 0, 840, 300); used = false; };
    const add = () => { if (!used) return; const d = x.getImageData(0, 0, 840, 300).data; let a = 840, b = 300, w = 0, h = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) { const X = (i >> 2) % 840, Y = (i >> 2) / 840 | 0; a = Math.min(a, X); w = Math.max(w, X); b = Math.min(b, Y); h = Math.max(h, Y); } const o = el('canvas', { width: w - a + 9, height: h - b + 9 }); o.getContext('2d').drawImage(c, 4 - a, 4 - b); keep('signs', o.toDataURL()); clear(); draw(); };
    return [el('p', { textContent: '아래에 서명을 그려 저장한 뒤, 위 목록에서 골라 문서에 넣으세요.' }), c, el('div', { className: 'btns', style: 'margin-top:6px' }, el('button', { type: 'button', className: 'sec', textContent: '그림 파일 가져오기', onclick: async () => { const u = await importImg(true).catch(e => toast(e.message)); if (u) { keep('signs', u); draw(); } } }), el('button', { type: 'button', className: 'sec', textContent: '다시 그리기', onclick: clear }), el('button', { type: 'button', className: 'pri', textContent: '서명 저장', onclick: add }))]; }, 130);
}
// ── 한글(HWP·HWPX) 내장 변환: rhwp(MIT)로 쪽을 그린 뒤 PDF로 인쇄 ──
let RH; async function rhwp() { if (!RH) { const m = await import('./vendor/rhwp.js'), c = el('canvas').getContext('2d'); let lf; globalThis.measureTextWidth = (f, t) => { if (f !== lf) { c.font = f; lf = f; } return c.measureText(t).width; }; await m.default({ module_or_path: new URL('vendor/rhwp_bg.wasm', location.href) }); RH = m; } return RH; }
async function hwpToPdf(bytes) {
  const m = await rhwp(); let d; try { d = new m.HwpDocument(new Uint8Array(bytes)); } catch (e) { throw new Error(/암호|비밀번호|password|encrypt/i.test(String(e?.message ?? e)) ? '암호가 걸린 한글 문서입니다. 한글에서 암호를 푼 뒤 다시 해 주세요.' : '한글 문서를 읽지 못했습니다. 손상되었거나 지원하지 않는 파일입니다.'); }
  try { const n = d.pageCount(), s = []; if (!n) throw new Error('빈 한글 문서입니다.'); for (let i = 0; i < n; i++) { s.push(d.renderPageSvg(i)); if (!$('#busy').hidden) busy(`한글 문서 읽는 중 ${i + 1} / ${n}쪽`, i, n); await tick(); } if (!$('#busy').hidden) busy('PDF 만드는 중…'); return await H('svgToPdf', s); } finally { d.free(); }
}
// ── 끌다가 Q 변환 메뉴에서 온 작업 ──
const NOTEXT = '글자가 없는 문서입니다. 스캔 문서라면 나만의 PDF의 글자 인식(OCR)을 먼저 해 주세요.', dirOf = p => p.replace(/[\\/][^\\/]*$/, '');
let jobChain = Promise.resolve();
host.on('job', j => { jobChain = jobChain.then(() => runJob(j)).catch(() => {}); });
async function imgTo(p, max, q) { const b = await createImageBitmap(new Blob([await H('read', p)])).catch(() => { throw new Error('사진을 읽지 못했습니다.'); }); const k = max ? Math.min(1, max / Math.max(b.width, b.height)) : 1, c = el('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close(); return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', q))).arrayBuffer()); }
const SAME = { word: ['doc', 'docx', 'rtf', 'odt'], excel: ['xls', 'xlsx', 'xlsm', 'csv'], ppt: ['ppt', 'pptx'], txt: ['txt'] }, NAME = { merge: '합친 PDF', pdf: 'PDF', img: '그림', word: '워드', excel: '엑셀', ppt: 'PPT', txt: '텍스트', size: '용량 줄이기', edit: '편집' };
async function convertOne(action, g) {
  const p = g[0], x = ext(p), dir = dirOf(p), name = stem(p), save = (n, b) => H('writeIn', dir, n, b), known = ['pdf', 'txt', 'hwp', 'hwpx', ...IMGX, ...OFFX];
  if (!known.includes(x)) throw new Error('바꿀 수 없는 형식입니다.');
  if (action === 'edit') { for (const q of g) await openPath(q); return; }
  if (action === 'merge') { const items = []; for (const q of g) { if (!known.includes(ext(q))) throw new Error(`${base(q)}: 합칠 수 없는 형식입니다.`); items.push({ ...await pdfBytes(q), name: base(q), fit: 'a4' }); } return save(`${name}${g.length > 1 ? ` 외 ${g.length - 1}개` : ''} 합침.pdf`, await E('merge', { items })); }
  if (SAME[action]?.includes(x)) throw new Error(`이미 ${NAME[action]} 파일입니다.`);
  if (IMGX.includes(x) && g.length === 1) { if (action === 'img') { if (x === 'jpg' || x === 'jpeg') throw new Error('이미 JPG 사진입니다.'); return save(`${name}.jpg`, await imgTo(p, 0, .92)); } if (action === 'size') return save(`${name}_작게.jpg`, await imgTo(p, 2000, .8)); }
  if (action === 'size' && x !== 'pdf') throw new Error('용량 줄이기는 PDF와 사진만 됩니다.');
  let bytes;
  if (x === 'pdf') { if (action === 'pdf') throw new Error('이미 PDF 파일입니다.'); bytes = await H('read', p); }
  else { const items = []; for (const q of g) items.push({ ...await pdfBytes(q), name: base(q), fit: 'a4' }); bytes = items.length === 1 && !items[0].image ? items[0].bytes : await E('merge', { items }); }
  if (action === 'pdf') return save(`${name}${g.length > 1 ? ` 외 ${g.length - 1}개` : ''}.pdf`, bytes);
  const o = await E('open', { bytes }); if (o.needsPassword) throw new Error('암호가 걸린 PDF입니다. 나만의 PDF에서 열어 암호를 푼 뒤 해 주세요.');
  try {
    const P = o.pages.map((_, i) => i);
    if (action === 'size') { const r = await E('compress', { id: o.id, dpi: 150, quality: 70 }); if (r.bytes.length > bytes.length * .97) throw new Error('더 줄일 내용이 거의 없는 파일입니다.'); return save(`${name}_압축.pdf`, r.bytes); }
    if (!o.perm.copy) throw new Error('작성자가 복사를 제한한 PDF라 바꿀 수 없습니다.');
    if (action === 'img') { if (P.length === 1) return save(`${name}.jpg`, await E('image', { id: o.id, page: 0, dpi: 150, format: 'jpg' })); const d = await H('mkdirIn', dir, `${name}_그림`); let l; for (const i of P) { H('progress', i / P.length); l = await H('writeIn', d, `${name}_${String(i + 1).padStart(3, '0')}.jpg`, await E('image', { id: o.id, page: i, dpi: 150, format: 'jpg' })); } return l; }
    if (action === 'txt') { const t = []; for (const i of P) t.push(await E('text', { id: o.id, page: i })); if (!t.join('').trim()) throw new Error(NOTEXT); return save(`${name}.txt`, new TextEncoder().encode('\ufeff' + t.join('\r\n\r\n').replace(/\r?\n/g, '\r\n'))); }
    const type = { word: 'docx', excel: 'xlsx', ppt: 'pptx' }[action];
    if (type === 'docx' && cfg.win) try { return await save(`${name}.docx`, await H('wordFromPdf', bytes)); } catch {}
    const d = []; for (const i of P) d.push(await E(type === 'pptx' ? 'slide' : 'layout', { id: o.id, page: i })); if (!d.some(v => (v.items || v.lines).length)) throw new Error(NOTEXT);
    return save(`${name}.${type}`, await H('build', type, d));
  } finally { E('close', { id: o.id }); }
}
async function runJob({ action, paths }) {
  const groups = action === 'merge' || action === 'pdf' && paths.length > 1 && paths.every(p => IMGX.includes(ext(p))) ? [paths] : paths.map(p => [p]), ok = [], bad = []; let last;
  for (const [n, g] of groups.entries()) { H('progress', groups.length > 1 ? n / groups.length : 2); try { last = await convertOne(action, g) || last; ok.push(base(g[0])); } catch (e) { bad.push(`${base(g[0])}: ${e.message}`); } }
  H('progress', -1); if (action === 'edit') { if (bad.length) toast(bad.join('\n')); return; }
  const title = !bad.length ? `${NAME[action]}(으)로 바꿨습니다` : ok.length ? '일부 파일을 바꾸지 못했습니다' : '바꾸지 못했습니다';
  H('notify', title, [ok.length ? `${ok.join(', ')}${last ? ' — 원본 옆에 저장' : ''}` : '', ...bad].filter(Boolean).join('\n').slice(0, 240), last); if (document.visibilityState === 'visible') toast(title + (bad.length ? '\n' + bad.join('\n') : ''), last);
}
ICON.vprint = ICON.print;
async function vprintDlg() {
  if (!cfg.win) return alertBox('윈도우 전용 기능', '나만의 PDF 프린터는 윈도우에서만 됩니다.');
  busy('프린터 확인 중…'); let on; try { on = await H('vpStatus'); } finally { busy(''); }
  const note = on
    ? '설치되어 있습니다.\n\n오토캐드·엑셀·한글 등에서 인쇄할 때 프린터를 "나만의 PDF"로 고르면, PDF가 "문서\\나만의 PDF 출력" 폴더에 저장되고 여기서 바로 열립니다.\n(나만의 PDF가 켜져 있거나 작업 표시줄 트레이에 있어야 바로 열립니다. 꺼져 있었으면 다음에 켤 때 가져옵니다.)'
    : '오토캐드·엑셀·한글 등 어느 프로그램에서든 인쇄 목록에 "나만의 PDF"가 나오게 합니다.\n\n설치를 누르면 윈도우가 "이 앱이 디바이스를 변경하도록 허용하시겠어요?"라고 묻습니다. "예"를 눌러 주세요. (처음 한 번만)';
  const v = await form('나만의 PDF 프린터', [], on ? '출력 폴더 열기' : '설치', note); 
  if (!v) return;
  if (on) return H('vpOpenDir');
  busy('프린터 설치 중… 권한 확인 창이 뜨면 "예"를 눌러 주세요'); try { on = await H('vpInstall'); } finally { busy(''); }
  await alertBox(on ? '설치했습니다' : '설치를 확인하지 못했습니다', on ? '이제 오토캐드의 플롯(인쇄) 창에서 프린터/플로터 이름을 "나만의 PDF"로 고르세요.\n오토캐드가 켜져 있었다면 한 번 껐다 켜야 목록에 나옵니다.' : '잠시 뒤 다시 시도해 주세요.');
}

async function bgSettings() { const b = await H('bgGet'); if (!b.win) return alertBox('윈도우 전용 기능', '끌다가 Q 변환 메뉴는 윈도우에서만 됩니다.'); const v = await form('끌다가 Q 변환 메뉴', [{ name: 'qmenu', label: '탐색기에서 파일을 끄는 중 Q를 누르면 변환 메뉴 열기', type: 'check', value: b.qmenu }, { name: 'auto', label: 'Windows를 켤 때 자동 실행 (창 없이 알림 영역에서)', type: 'check', value: b.auto }, { name: 'bg', label: '창을 닫아도 알림 영역에서 계속 실행', type: 'check', value: b.bg }], '저장', '탐색기·바탕화면에서 파일을 마우스로 끌다가 Q를 누르면 커서 자리에 동그란 메뉴가 뜹니다. 원하는 칸에 놓으면 원본 옆에 바뀐 파일이 생깁니다. 가운데에 놓으면 취소입니다.\n\n변환 메뉴는 나만의 PDF가 실행 중일 때만 뜹니다.'); if (v) { await H('bgSet', v); toast('저장했습니다.'); } }
// ── 여러 파일 한꺼번에 처리 ──
async function batch() {
  const f = fileList([]), v = await form('여러 파일 한꺼번에 처리', [{ type: 'node', node: f.node }, { name: 'act', label: '할 일', type: 'select', options: [['pdf', 'PDF로 변환 (파일마다)'], ['merge', 'PDF 하나로 합치기'], ['size', '용량 줄이기 (PDF·사진)'], ['img', '그림(JPG)으로'], ['word', '워드로'], ['excel', '엑셀로'], ['txt', '텍스트로'], ['water', '워터마크 글자 넣기']] }, { name: 'wm', label: '워터마크 문구', value: '대외비', ph: '워터마크를 고른 경우만' }], '시작', '결과는 원본 파일 옆에 저장되고, 원본은 그대로 둡니다.', v => !f.L.length ? '파일을 추가해 주세요.' : v.act === 'water' && !v.wm.trim() ? '워터마크 문구를 넣어 주세요.' : '');
  if (!v) return; const ok = [], bad = []; let last; stopFlag = false;
  try {
    if (v.act === 'merge') { busy('합치는 중…'); last = await convertOne('merge', f.L); ok.push(...f.L.map(base)); }
    else for (const [i, p] of f.L.entries()) {
      if (stopFlag) break; busy(`${base(p)} 처리 중 (${i + 1}/${f.L.length})`, i, f.L.length, true);
      try { last = (v.act === 'water' ? await waterOne(p, v.wm.trim()) : await convertOne(v.act, [p])) || last; ok.push(base(p)); } catch (e) { bad.push(`${base(p)}: ${e.message}`); }
    }
  } catch (e) { bad.push(e.message); } finally { busy(); }
  await alertBox(bad.length ? (ok.length ? '일부는 처리하지 못했습니다' : '처리하지 못했습니다') : `${ok.length}개 파일을 처리했습니다`, [stopFlag ? '중간에 멈췄습니다.' : '', ok.length ? `완료 ${ok.length}개 — 원본 옆에 저장했습니다.` : '', ...bad].filter(Boolean).join('\n').slice(0, 1200));
  if (last) H('show', last);
}
async function waterOne(p, text) {
  const x = ext(p), b = x === 'pdf' ? await H('read', p) : await (async () => { const r = await pdfBytes(p); return r.image ? E('merge', { items: [{ ...r, name: base(p), fit: 'a4' }] }) : r.bytes; })();
  const o = await E('open', { bytes: b }); if (o.needsPassword) throw new Error('암호가 걸린 PDF입니다.');
  try { if (!o.perm.edit) throw new Error('편집이 제한된 PDF입니다.'); await E('stampText', { id: o.id, pages: o.pages.map((_, i) => i), text, pos: 'center', size: 80, color: [.85, .17, .11], opacity: .18, angle: 45, fontKey: 'nanumb' }); return H('writeIn', dirOf(p), `${stem(p)}_워터마크.pdf`, await E('save', { id: o.id })); } finally { E('close', { id: o.id }); }
}
// ── 파일 합치기·변환 ──
async function pdfBytes(p) { const x = ext(p); if (x === 'hwp' || x === 'hwpx') { const b = await H('read', p); try { return { bytes: await hwpToPdf(b) }; } catch (e) { if (cfg.win) try { return { bytes: await H('toPdf', p) }; } catch {} throw e; } } if (OFFX.includes(x)) return { bytes: await H('toPdf', p) }; if (x === 'txt') { const b = await H('read', p); let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { t = new TextDecoder('euc-kr').decode(b); } return { bytes: await E('fromText', { text: t }) }; } let b = await H('read', p); if (x === 'pdf') return { bytes: b }; return { bytes: b, image: true }; }
function fileList(init) { const L = [...init], box = el('div', { className: 'flist' }), draw = () => box.replaceChildren(...L.map((p, i) => el('div', {}, el('span', { textContent: `${i + 1}. ${base(p)}`, title: p }), el('button', { type: 'button', textContent: '▲', ariaLabel: '위로', disabled: !i, onclick: () => { [L[i - 1], L[i]] = [L[i], L[i - 1]]; draw(); } }), el('button', { type: 'button', textContent: '▼', ariaLabel: '아래로', disabled: i === L.length - 1, onclick: () => { [L[i + 1], L[i]] = [L[i], L[i + 1]]; draw(); } }), el('button', { type: 'button', textContent: '×', ariaLabel: '빼기', onclick: () => { L.splice(i, 1); draw(); } })))); draw(); return { L, node: el('div', {}, box, el('button', { type: 'button', className: 'sec', textContent: '파일 추가', onclick: async () => { L.push(...await H('pick', { multi: true, filters: [{ name: '합칠 수 있는 파일', extensions: ['pdf', ...IMGX, ...OFFX, 'txt'] }] })); draw(); } })) }; }
async function merge(init = []) {
  const f = fileList(init), v = await form('여러 파일을 PDF 하나로', [{ type: 'node', node: f.node }, { name: 'fit', label: '사진 크기', type: 'select', options: [['a4', 'A4 용지에 맞춤'], ['real', '사진 크기 그대로']] }], '합치기', 'PDF, 사진, 워드·엑셀·파워포인트·한글 파일을 순서대로 합칩니다.', () => f.L.length ? '' : '파일을 추가해 주세요.'); if (!v) return;
  await run('합치는 중…', async () => { const items = []; for (const [i, p] of f.L.entries()) { busy(`${base(p)} 준비 중…`, i, f.L.length); const b = await pdfBytes(p); let pw; if (!b.image) { const o = await E('open', { bytes: b.bytes }); if (o.needsPassword) { busy(); const r = await askPw(base(p), async x => { const q = await E('open', { bytes: b.bytes, password: x }); if (q.id) await E('close', { id: q.id }); return q; }); if (!r) return; pw = r[1]; } else await E('close', { id: o.id }); } items.push({ ...b, name: base(p), password: pw, fit: v.fit }); } busy('합치는 중…'); await openBytes(await E('merge', { items }), (f.L.length > 1 ? '합친 문서' : stem(f.L[0])) + '.pdf'); toast('합친 문서를 열었습니다. 확인한 뒤 저장하세요.'); });
}
async function convertIn(L) { if (!L) L = await H('pick', { multi: true, filters: [{ name: '문서·사진', extensions: [...OFFX, ...IMGX, 'txt'] }] }); for (const [i, p] of L.entries()) await run(`${base(p)} 변환 중…`, async () => { busy(`${base(p)} 변환 중… (${i + 1}/${L.length})`); const b = await pdfBytes(p); await openBytes(b.image ? await E('merge', { items: [{ ...b, name: base(p), fit: 'a4' }] }) : b.bytes, stem(p) + '.pdf'); }); }
async function loop(pages, label, f) { stopFlag = false; const r = []; for (const [i, p] of pages.entries()) { if (stopFlag) { toast('중지했습니다.'); return null; } busy(`${label} ${i + 1} / ${pages.length}쪽`, i, pages.length, true); r.push(await f(p, i)); } return r; }
async function toOffice(type) {
  if (!await allowed('copy')) return; const X = { docx: ['워드', 'docx'], xlsx: ['엑셀', 'xlsx'], pptx: ['파워포인트', 'pptx'] }[type], F = [RF]; if (type === 'docx') F.push({ name: 'how', label: '변환 방법', type: 'select', options: [['ms', '설치된 Word로 변환 (모양 유지)'], ['in', '프로그램 자체 변환 (글과 표 위주)']], value: cfg.win ? 'ms' : 'in' });
  const v = await form(`PDF를 ${X[0]}(으)로`, F, '변환', type === 'xlsx' ? '쪽마다 시트 하나로, 표의 칸을 나눠 옮깁니다. 병합된 칸은 나뉠 수 있습니다.' : type === 'pptx' ? '배경은 그림으로, 글자는 고칠 수 있는 글상자로 옮깁니다.' : '', rchk); if (!v) return; const t = T, pages = range(v.range);
  await out(`${stem(t.name)}.${type}`, [{ name: X[0], extensions: [type] }], async () => {
    if (v.how === 'ms') try { busy('Word로 변환 중… (잠시 걸립니다)'); return await H('wordFromPdf', await E('extract', { id: t.id, pages })); } catch { toast('Word로 변환하지 못해 자체 변환으로 만들었습니다.'); }
    const d = await loop(pages, '읽는 중', p => E(type === 'pptx' ? 'slide' : 'layout', { id: t.id, page: p })); if (!d) return; if (!d.some(x => (x.items || x.lines).length)) throw new Error('글자가 없는 문서입니다. 스캔 문서라면 도구 메뉴의 글자 인식(OCR)을 먼저 해 주세요.'); busy('파일 만드는 중…'); return H('build', type, d);
  });
}
async function toImg(pre) { if (!await allowed('copy')) return; const v = await form('PDF를 그림으로', [{ ...RF, value: pre ? rs(pre) : '' }, { name: 'f', label: '형식', type: 'select', options: [['jpg', 'JPG'], ['png', 'PNG']] }, { name: 'dpi', label: '화질', type: 'select', options: [['100', '보통 (100dpi)'], ['150', '좋음 (150dpi)'], ['300', '인쇄용 (300dpi)']], value: '150' }], '폴더 선택', '', rchk); if (!v) return; const dir = await H('pickDir'); if (!dir) return; await run('변환 중…', async () => { let p; const r = await loop(range(v.range), '그림으로 저장', async i => p = await H('writeIn', dir, `${stem(T.name)}_${String(i + 1).padStart(3, '0')}.${v.f}`, await E('image', { id: T.id, page: i, dpi: +v.dpi, format: v.f }))); if (r) toast(`그림 ${r.length}장을 저장했습니다.`, p); }); }
async function toTxt() { if (!await allowed('copy')) return; out(stem(T.name) + '.txt', [{ name: '텍스트', extensions: ['txt'] }], async () => { const r = await loop(all(), '읽는 중', i => E('text', { id: T.id, page: i })); return r && new TextEncoder().encode('﻿' + r.join('\r\n\r\n').replace(/\r?\n/g, '\r\n')); }); }
// 인식기가 한글 낱말을 음절로 쪼개므로, 띄어쓰기가 맞는 줄 전체 글을 기준으로 다시 묶는다
function ocrLine(L, k) {
  const W = L.words.filter(x => x.text.trim()), tok = L.text.trim().split(/\s+/), G = []; if (!W.length || W.reduce((s, x) => s + x.confidence, 0) / W.length < 30) return [];
  if (tok.join('') === W.map(x => x.text.trim()).join('')) { let i = 0; for (const t of tok) { const g = []; let n = 0; while (n < t.length && i < W.length) { n += W[i].text.trim().length; g.push(W[i++]); } if (g.length) G.push({ text: t, x0: Math.min(...g.map(x => x.bbox.x0)), x1: Math.max(...g.map(x => x.bbox.x1)) }); } if (G.map(g => g.text).join('') !== tok.join('')) G.length = 0; }
  if (!G.length) W.forEach(x => G.push({ text: x.text.trim(), x0: x.bbox.x0, x1: x.bbox.x1 }));
  G.forEach((g, i) => { if (i) g.x0 = Math.max(g.x0, G[i - 1].x1 + 1); g.x1 = Math.max(g.x1, g.x0 + 2); });
  return G.map((g, i) => ({ text: g.text, rect: [g.x0 * k, L.bbox.y0 * k, g.x1 * k, L.bbox.y1 * k], gap: G[i + 1] ? (G[i + 1].x0 - g.x1) * k : 0 }));
}
async function ocr(pre) {
  if (!await allowed('edit')) return; const v = await form('글자 인식 (OCR)', [{ ...RF, value: pre ? rs(pre) : selStr() }, { name: 'lang', label: '언어', type: 'select', options: [['kor+eng', '한글 + 영어'], ['kor', '한글'], ['eng', '영어']] }, { name: 'skip', label: '이미 글자가 있는 쪽은 건너뛰기', type: 'check', value: true }], '시작', '스캔 문서의 글자를 읽어 검색하고 복사할 수 있게 합니다. 모양은 바뀌지 않으며, 한 쪽에 몇 초에서 수십 초 걸립니다.', rchk); if (!v) return;
  await run('글자 인식 준비 중…', async () => {
    const t = T, P = range(v.range), opt = { workerPath: new URL('ocr/worker.min.js', location.href).href, corePath: new URL('ocr', location.href).href, langPath: new URL('ocr', location.href).href, workerBlobURL: false, cacheMethod: 'none', gzip: true };
    // 쪽 여러 개를 동시에 읽어 속도를 높인다 (CPU 코어 수에 맞춰 최대 4개)
    const nw = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, P.length)), W = await Promise.all([...Array(nw)].map(async () => { const w = await Tesseract.createWorker(v.lang.split('+'), 1, opt); await w.setParameters({ preserve_interword_spaces: '1' }); return w; }));
    let n = 0, done = 0, seen = 0, next = 0; stopFlag = false;
    try {
      busy(`글자 인식 0 / ${P.length}쪽`, 0, P.length, true);
      await Promise.all(W.map(async w => { while (next < P.length && !stopFlag) { const i = P[next++]; try { if (v.skip && (await E('text', { id: t.id, page: i })).trim().length > 20) continue; const [a, b] = t.info.pages[i], dpi = Math.min(300, 7000 / Math.max(a, b) * 72), png = await E('image', { id: t.id, page: i, dpi }), { data } = await w.recognize(new Blob([png], { type: 'image/png' }), {}, { blocks: true, text: false }), k = 72 / dpi, words = []; for (const B of data.blocks || []) for (const Q of B.paragraphs) for (const L of Q.lines) words.push(...ocrLine(L, k)); if (words.length && !stopFlag) { t.info = await E('addOcr', { id: t.id, page: i, words }); n += words.length; } done++; } finally { seen++; busy(`글자 인식 ${seen} / ${P.length}쪽 (동시에 ${nw}쪽씩)`, seen, P.length, true); } } }));
      toast(stopFlag ? `중지했습니다. ${done}쪽은 인식했습니다.` : done ? `${done}쪽에서 낱말 ${n}개를 인식했습니다.` : '모든 쪽에 이미 글자가 있어 건너뛰었습니다.');
    } finally { await Promise.all(W.map(w => w.terminate())); apply(t, await E('info', { id: t.id })); }
  });
}
async function compress() { if (!await allowed('edit')) return; const v = await form('용량 줄이기', [{ name: 'l', label: '압축 정도', type: 'select', options: [['200,80', '약하게 (화질 우선)'], ['150,70', '보통'], ['96,55', '강하게 (용량 우선)']], value: '150,70' }], '줄여서 저장', '문서 안의 사진을 다시 압축해 새 파일로 저장합니다. 원본은 그대로 둡니다.'); if (!v) return; let a, b; const [dpi, quality] = v.l.split(',').map(Number); const p = await out(stem(T.name) + '_압축.pdf', PDFF, async () => { a = (await E('save', { id: T.id })).length; const r = await E('compress', { id: T.id, dpi, quality }); b = r.bytes.length; return r.bytes; }, '압축 중…'); const mb = x => x > 1e6 ? (x / 1e6).toFixed(1) + 'MB' : Math.round(x / 1e3) + 'KB'; if (p) toast(b < a * .97 ? `${mb(a)} → ${mb(b)} (${Math.round(100 - b / a * 100)}% 줄었습니다)` : '더 줄일 내용이 거의 없는 문서입니다.', p); }
async function split() { if (!await allowed('assemble')) return; const v = await form('PDF 나누기', [{ name: 'how', label: '방법', type: 'select', options: [['n', '몇 쪽씩 나누기'], ['r', '범위마다 한 파일']] }, { name: 'n', label: '몇 쪽씩', type: 'number', value: 1, min: 1 }, { name: 'r', label: '범위', ph: '예: 1-3, 4-10, 11' }], '폴더 선택', '', v => v.how === 'n' ? (v.n >= 1 ? '' : '1 이상을 넣어 주세요.') : v.r.trim() && v.r.split(',').every(x => x.trim() && range(x)) ? '' : '범위를 확인해 주세요. 예: 1-3, 4-10'); if (!v) return; const g = []; if (v.how === 'n') for (let i = 0; i < N(); i += v.n) g.push(all().slice(i, i + v.n)); else v.r.split(',').forEach(x => g.push(range(x))); const dir = await H('pickDir'); if (!dir) return; await run('나누는 중…', async () => { let p; for (let i = 0; i < g.length; i += 10) { busy('나누는 중…', i, g.length); const r = await E('split', { id: T.id, groups: g.slice(i, i + 10) }); for (const [k, b] of r.entries()) { const q = g[i + k]; p = await H('writeIn', dir, `${stem(T.name)}_${q[0] + 1}${q.length > 1 ? '-' + (q.at(-1) + 1) : ''}.pdf`, b); } } toast(`파일 ${g.length}개로 나눴습니다.`, p); }); }
async function printDoc(pre) {
  if (!await allowed('print')) return; const L = await H('printers'); if (!L.length) return alertBox('프린터가 없습니다', '윈도우 설정에서 프린터를 먼저 추가해 주세요.'); const s = cfg.print || {}, big = Math.max(...T.info.pages[T.cur]) > 1000;
  const v = await form('인쇄', [{ name: 'printer', label: '프린터', type: 'select', options: L.map(p => [p.name, p.label]), value: (L.find(p => p.name === s.printer) || L.find(p => p.def) || L[0]).name }, { ...RF, value: pre ? rs(pre) : selStr() }, { name: 'paper', label: '용지', type: 'select', options: [['A4', 'A4'], ['A3', 'A3']], value: big ? 'A3' : 'A4' }, { name: 'fit', label: '크기', type: 'select', options: [['1', '용지에 맞춤'], ['', '실제 크기 (100%)']] }, { name: 'duplex', label: '양면', type: 'select', options: [['simplex', '한 면'], ['longEdge', '양면 (긴 쪽 넘김)'], ['shortEdge', '양면 (짧은 쪽 넘김)']], value: s.duplex || 'simplex' }, { name: 'copies', label: '부수', type: 'number', value: 1, min: 1, max: 99 }, { name: 'color', label: '컬러로 인쇄', type: 'check', value: s.color ?? true }], '인쇄', '', rchk); if (!v) return; cfg.print = v; H('set', 'print', { printer: v.printer, duplex: v.duplex, color: v.color });
  await run('인쇄 준비 중…', async () => { const P = range(v.range), kinds = []; await H('printBegin'); if (!await loop(P, '인쇄 준비', async (p, i) => { const bl = await E('blends', { id: T.id, page: p }); let d = bl ? [] : await E('svg', { id: T.id, page: p }), k = 'svg'; if (bl || d.length > 60e6) { d = await E('image', { id: T.id, page: p, dpi: Math.min(bl ? 400 : 300, 9000 / Math.max(...T.info.pages[p]) * 72) }); k = 'png'; } kinds.push(k); return H('printPage', i, d, k); })) return; busy('프린터로 보내는 중…'); await H('printEnd', { ...v, fit: !!v.fit, pages: P.map(i => T.info.pages[i]), kinds }); toast('프린터로 보냈습니다.'); });
}
async function compare() {
  const how = await choice('문서 비교', '지금 문서와 비교할 다른 PDF를 고릅니다.\n\n글자 비교: 추가·삭제된 문장을 목록으로 보여 줍니다 (공문·계약서).\n모양 비교: 그림·도면처럼 눈에 보이는 차이를 표시합니다.', [['', '취소'], ['look', '모양 비교'], ['text', '글자 비교']]); if (!how) return; if (how === 'text') return textCompare();
  const [p] = await H('pick', { filters: PDFF }); if (!p) return; const t = T; await run('비교하는 중…', async () => {
    const b = await H('read', p); let o = await E('open', { bytes: b }); if (o.needsPassword) { busy(); const r = await askPw(base(p), pw => E('open', { bytes: b, password: pw })); if (!r) return; o = r[0]; } const M = Math.max(N(), o.pages.length), R = await loop([...Array(M).keys()], '비교', i => E('compare', { a: t.id, b: o.id, page: i })); if (!R) return E('close', { id: o.id }); busy();
    const diff = R.map((r, i) => r.boxes.length || r.only || r.sizeDiff ? i : -1).filter(i => i >= 0), d = $('#dlg'); if (!diff.length) { await E('close', { id: o.id }); return alertBox('비교 결과', '두 문서가 같습니다. 눈에 보이는 차이가 없습니다.'); }
    const A = el('div'), B = el('div'), s = el('select', { ariaLabel: '쪽' }, ...diff.map(i => new Option(`${i + 1}쪽 · ${R[i].only ? '한쪽에만 있음' : R[i].boxes.length ? R[i].boxes.length + '곳 다름' : '용지 크기 다름'}`, i))); const one = async (h, id, pages, i) => { if (i >= pages.length) return h.replaceChildren('이 문서에는 없는 쪽입니다.'); const [w, g] = pages[i], u = URL.createObjectURL(new Blob([await E('image', { id, page: i, dpi: Math.min(150, 2600 / Math.max(w, g) * 72) })])), m = el('div', { className: 'im' }, el('img', { src: u, onload: () => URL.revokeObjectURL(u), alt: '' })); for (const r of R[i].boxes) m.append(el('i', { style: `left:${r[0] / w * 100}%;top:${r[1] / g * 100}%;width:${(r[2] - r[0]) / w * 100}%;height:${(r[3] - r[1]) / g * 100}%` })); h.replaceChildren(m); };
    const show = async () => { await one(A, t.id, t.info.pages, +s.value); await one(B, o.id, o.pages, +s.value); }; s.onchange = show; const go = k => { s.selectedIndex = Math.max(0, Math.min(diff.length - 1, s.selectedIndex + k)); show(); }; A.onscroll = () => { B.scrollTop = A.scrollTop; B.scrollLeft = A.scrollLeft; };
    d.replaceChildren(el('div', { className: 'cmp' }, el('div', { className: 'bar' }, el('b', { textContent: `${t.name}  ↔  ${base(p)} — 다른 쪽 ${diff.length}개` }), el('button', { className: 'sec', textContent: '이전', onclick: () => go(-1) }), s, el('button', { className: 'sec', textContent: '다음', onclick: () => go(1) }), el('button', { className: 'pri', textContent: '닫기', onclick: () => fin() })), el('div', { className: 'two' }, A, B))); const fin = () => { d.oncancel = null; d.close(); E('close', { id: o.id }); }; d.oncancel = e => { e.preventDefault(); fin(); }; d.showModal(); show();
  });
}
// 줄 단위로 차이를 찾고(Myers), 바뀐 줄 안에서는 낱말 단위로 표시한다
function myers(a, b, cap = 3000) {
  const N = a.length, M = b.length, max = N + M, off = max + 1, V = new Int32Array(2 * max + 3), trace = [];
  for (let d = 0; d <= max; d++) {
    if (d > cap) return null; trace.push(V.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) { let x = k === -d || k !== d && V[off + k - 1] < V[off + k + 1] ? V[off + k + 1] : V[off + k - 1] + 1, y = x - k; while (x < N && y < M && a[x] === b[y]) { x++; y++; } V[off + k] = x; if (x >= N && y >= M) {
      const ops = []; let X = N, Y = M;
      for (let D = d; D > 0; D--) { const v = trace[D], g = q => v[q + D + 1], K = X - Y, pk = K === -D || K !== D && g(K - 1) < g(K + 1) ? K + 1 : K - 1, px = g(pk), py = px - pk; while (X > px && Y > py) ops.push(['=', --X, --Y]); if (D > 0) ops.push(X === px ? ['+', X, --Y] : ['-', --X, Y]); X = px; Y = py; }
      while (X > 0 && Y > 0) ops.push(['=', --X, --Y]); return ops.reverse(); } }
  }
  return null;
}
async function docLines(id, n, label) { const L = []; for (let i = 0; i < n; i++) { busy(`${label} 글자 읽는 중 ${i + 1}/${n}쪽`, i, n); for (const l of (await E('text', { id, page: i })).split('\n')) { const t = l.replace(/\s+/g, ' ').trim(); if (t) L.push({ t, p: i }); } } return L; }
function wordMark(a, b) { const A = a.split(/(\s+)/), B = b.split(/(\s+)/); let i = 0, j = 0; while (i < A.length && i < B.length && A[i] === B[i]) i++; while (j < A.length - i && j < B.length - i && A[A.length - 1 - j] === B[B.length - 1 - j]) j++; const mid = (X, cls) => [X.slice(0, i).join(''), el('mark', { className: cls, textContent: X.slice(i, X.length - j).join('') }), X.slice(X.length - j).join('')]; return [mid(A, 'del'), mid(B, 'add')]; }
async function textCompare() {
  const [p] = await H('pick', { filters: PDFF }); if (!p) return; const t = T;
  await run('글자 비교 준비 중…', async () => {
    const b = await H('read', p); let o = await E('open', { bytes: b }); if (o.needsPassword) { busy(); const r = await askPw(base(p), pw => E('open', { bytes: b, password: pw })); if (!r) return; o = r[0]; }
    try {
      const A = await docLines(t.id, N(), '지금 문서'), B = await docLines(o.id, o.pages.length, '비교 문서'); busy('차이 찾는 중…');
      if (!A.length || !B.length) return alertBox('글자 비교를 할 수 없습니다', '한쪽 문서에 글자가 없습니다. 스캔 문서라면 글자 인식(OCR)을 먼저 하거나 모양 비교를 쓰세요.');
      await tick(); const ops = myers(A.map(x => x.t), B.map(x => x.t)); if (!ops) return alertBox('차이가 너무 많습니다', '두 문서가 거의 다른 문서입니다. 모양 비교를 써 보세요.');
      // 연속된 삭제·추가를 한 묶음으로
      const H2 = []; let cur = null; for (const [k, i, j] of ops) { if (k === '=') { cur = null; continue; } if (!cur) H2.push(cur = { del: [], add: [] }); (k === '-' ? cur.del : cur.add).push(k === '-' ? A[i] : B[j]); }
      busy(); if (!H2.length) return alertBox('글자 비교 결과', '두 문서의 글자가 같습니다.');
      const list = el('div', { className: 'tdiff' }), d = $('#dlg');
      for (const h of H2.slice(0, 500)) {
        const pg = (h.del[0] || h.add[0]).p, box = el('div', { className: 'hunk' }, el('button', { className: 'pg', textContent: h.del.length ? `${h.del[0].p + 1}쪽` : `(비교 문서 ${h.add[0].p + 1}쪽)`, onclick: () => { if (h.del.length) { d.close(); goto(h.del[0].p); } } }));
        const n = Math.max(h.del.length, h.add.length);
        for (let k = 0; k < n; k++) { const x = h.del[k], y = h.add[k]; if (x && y) { const [m1, m2] = wordMark(x.t, y.t); box.append(el('div', { className: 'ln del' }, '− ', ...m1), el('div', { className: 'ln add' }, '+ ', ...m2)); } else if (x) box.append(el('div', { className: 'ln del' }, '− ' + x.t)); else box.append(el('div', { className: 'ln add' }, '+ ' + y.t)); }
        list.append(box); void pg;
      }
      const nd = H2.reduce((a, h) => a + h.del.length, 0), na = H2.reduce((a, h) => a + h.add.length, 0);
      d.replaceChildren(el('div', { className: 'cmp' }, el('div', { className: 'bar' }, el('b', { textContent: `${t.name} → ${base(p)} : 바뀐 곳 ${H2.length}군데 (빠진 줄 ${nd}, 생긴 줄 ${na})` }), el('button', { className: 'pri', textContent: '닫기', onclick: () => d.close() })), el('p', { textContent: '빨간 줄은 지금 문서에만, 초록 줄은 비교 문서에만 있는 글입니다. 쪽 번호를 누르면 그 쪽으로 갑니다.' }), list));
      d.oncancel = null; d.showModal();
    } finally { E('close', { id: o.id }); }
  });
}
async function protect() { if (!await allowed('edit')) return; const v = await form('암호 설정', [{ name: 'user', label: '열기 암호', type: 'password', ph: '비우면 누구나 열 수 있음' }, { name: 'owner', label: '권한 암호', type: 'password', ph: '제한을 풀 때 쓰는 암호' }, { name: 'again', label: '두 암호 다시', type: 'password', ph: '열기 암호와 권한 암호를 이어서 입력' }, { name: 'print', label: '인쇄 허용', type: 'check', value: true }, { name: 'copy', label: '글자 복사 허용', type: 'check', value: true }, { name: 'edit', label: '편집 허용', type: 'check', value: false }, { name: 'annotate', label: '주석·양식 입력 허용', type: 'check', value: true }], '암호 걸어 저장', '새 파일로 저장합니다(AES-256). 암호를 잊으면 열 수 없으니 꼭 적어 두세요.', v => !v.user && !v.owner ? '암호를 하나 이상 넣어 주세요.' : v.user && v.user === v.owner ? '열기 암호와 권한 암호는 서로 달라야 합니다.' : v.user + v.owner !== v.again ? '다시 입력한 암호가 다릅니다.' : /^[\x21-\x2b\x2d-\x7e]*$/.test(v.user + v.owner) ? '' : '암호는 영문·숫자·기호만 쓸 수 있습니다(쉼표·공백 제외).'); if (!v) return; const owner = v.owner || [...crypto.getRandomValues(new Uint8Array(12))].map(x => x.toString(16)).join(''); out(stem(T.name) + '_암호.pdf', PDFF, () => E('protect', { id: T.id, user: v.user, owner, allow: v })); }
async function unprotect() { if (T.info.encryption === 'None') return alertBox('암호가 없습니다', '이 문서에는 암호나 제한이 걸려 있지 않습니다.'); if (await allowed('edit')) out(stem(T.name) + '_해제.pdf', PDFF, () => E('unprotect', { id: T.id })); }
async function water() { const v = await form('워터마크', [{ name: 'text', label: '문구', value: '대외비', ph: '그림을 쓰려면 비워 두세요' }, { name: 'size', label: '글자 크기', type: 'number', value: 80, min: 8, max: 400 }, { name: 'color', label: '색', type: 'color', value: '#d92b1c' }, { name: 'op', label: '진하기', type: 'range', value: 18, min: 5, max: 100 }, { name: 'ang', label: '기울기(도)', type: 'number', value: 45, min: -90, max: 90 }, { ...RF, value: selStr() }], '넣기', '', rchk); if (!v) return; const pages = range(v.range); if (v.text.trim()) return act('stampText', { pages, text: v.text, pos: 'center', size: v.size, color: rgb(v.color), opacity: v.op / 100, angle: v.ang, fontKey: 'nanumb' }); const u = await importImg(false).catch(e => toast(e.message)); if (u) act('stampImage', { pages, bytes: await toBytes(u), opacity: v.op / 100, scale: .5 }); }
async function header(num) { const v = await form(num ? '쪽 번호' : '머리글·바닥글', [num ? { name: 'text', label: '모양', type: 'select', options: [['- {n} -', '- 1 -'], ['{n}', '1'], ['{n} / {N}', '1 / 10'], ['{n}쪽', '1쪽']] } : { name: 'text', label: '내용', ph: '{n} 쪽번호  {N} 전체쪽  {날짜} 오늘' }, { name: 'pos', label: '위치', type: 'select', options: [['bc', '아래 가운데'], ['bl', '아래 왼쪽'], ['br', '아래 오른쪽'], ['tc', '위 가운데'], ['tl', '위 왼쪽'], ['tr', '위 오른쪽']], value: num ? 'bc' : 'tr' }, { name: 'size', label: '글자 크기', type: 'number', value: 10, min: 4, max: 72 }, { name: 'color', label: '색', type: 'color', value: '#000000' }, { ...RF, value: selStr() }], '넣기', '', v => v.text.trim() ? rchk(v) : '내용을 넣어 주세요.'); if (v) act('stampText', { pages: range(v.range), text: v.text, pos: v.pos, size: v.size, color: rgb(v.color) }); }
async function insertFile(at) {
  const L = await H('pick', { multi: true, filters: [{ name: 'PDF·사진·오피스·한글', extensions: ['pdf', ...IMGX, ...OFFX, 'txt'] }] }); if (!L.length || !await allowed('assemble')) return; const t = T, n0 = N();
  await run('넣는 중…', async () => { let k = at; for (const p of L) { busy(`${base(p)} 넣는 중…`); const b = await pdfBytes(p), bytes = b.image ? await E('merge', { items: [{ ...b, name: base(p), fit: 'a4' }] }) : b.bytes, m = N(); let r = await act('insertPdf', { at: k, bytes }, 'assemble'); if (r?.needsPassword) { busy(); await askPw(base(p), async pw => await act('insertPdf', { at: k, bytes, password: pw }, 'assemble') || {}); } k += N() - m; } if (T === t && N() > n0) { T.pages = new Set([...Array(N() - n0).keys()].map(i => at + i)); goto(at); toast(`${N() - n0}쪽을 넣었습니다.`); } });
}
const insertPdf = () => insertFile(T.cur + 1);
async function copyPages(P = targets(), cut) { if (!await allowed('assemble')) return; clip = { bytes: await E('extract', { id: T.id, pages: P }), n: P.length }; if (cut) { if (P.length >= N()) return toast('복사했습니다. 모든 쪽을 잘라낼 수는 없어 삭제는 하지 않았습니다.'); const s = new Set(P); await act('arrange', { order: all().filter(i => !s.has(i)) }, 'assemble'); T.pages = new Set([Math.min(P[0], N() - 1)]); status(); } toast(`${P.length}쪽을 ${cut ? '잘라냈' : '복사했'}습니다. 다른 PDF의 페이지 창에서 Ctrl+V로 붙여넣으세요.`); drawRibbon(); }
async function pastePages(at) { if (!clip) return toast('복사한 페이지가 없습니다.'); at ??= (T.pages.size ? Math.max(...T.pages) : T.cur) + 1; const n0 = N(); await act('insertPdf', { at, bytes: clip.bytes }, 'assemble'); if (N() > n0) { T.pages = new Set([...Array(N() - n0).keys()].map(i => at + i)); goto(at); toast(`${N() - n0}쪽을 붙여넣었습니다.`); } }
const exportPages = async (P = targets()) => await allowed('assemble') && out(`${stem(T.name)}_${rs(P).replace(/,/g, '_')}.pdf`, PDFF, () => E('extract', { id: T.id, pages: P }));
const PAPER = [['A4', 210, 297], ['A3', 297, 420], ['A5', 148, 210], ['B4', 257, 364], ['B5', 182, 257], ['Letter', 215.9, 279.4], ['Legal', 215.9, 355.6]];
async function pageSize(P = targets()) {
  const [w, h] = T.info.pages[P[0]].map(x => Math.round(x * 25.4 / 72));
  const v = await form('페이지 크기', [{ name: 'paper', label: '용지', type: 'select', options: [...PAPER.map(p => [p[0], `${p[0]} (${p[1]} × ${p[2]}mm)`]), ['custom', '직접 입력']] }, { name: 'dir', label: '방향', type: 'select', options: [['auto', '지금 방향 유지'], ['p', '세로'], ['l', '가로']] }, { name: 'w', label: '너비(mm)', type: 'number', value: w, min: 10, max: 5000 }, { name: 'h', label: '높이(mm)', type: 'number', value: h, min: 10, max: 5000 }, { name: 'fit', label: '내용', type: 'select', options: [['1', '새 용지에 맞게 줄이거나 늘리기'], ['', '크기 그대로 가운데에 두기']] }, { ...RF, value: rs(P) }], '바꾸기', `지금 크기: ${w} × ${h}mm. 너비·높이는 '직접 입력'일 때만 씁니다.`, rchk);
  if (!v) return; let s = v.paper === 'custom' ? [v.w, v.h] : PAPER.find(p => p[0] === v.paper).slice(1); s = s.map(x => x * 72 / 25.4); const pages = range(v.range);
  if (v.paper !== 'custom') { const [a, b] = [Math.min(...s), Math.max(...s)]; s = v.dir === 'l' || v.dir === 'auto' && (([x, y]) => x > y)(T.info.pages[pages[0]]) ? [b, a] : [a, b]; }
  await act('resize', { pages, size: s, fit: !!v.fit }, 'assemble');
}
async function pageBox(P = targets()) {
  const mm = x => x * 72 / 25.4, v = await form('페이지 박스', [{ name: 'how', label: '방법', type: 'select', options: [['m', '여백 잘라내기'], ['reset', '원래대로 되돌리기']] }, ...[['l', '왼쪽'], ['t', '위'], ['r', '오른쪽'], ['b', '아래']].map(([name, l]) => ({ name, label: l + ' 여백(mm)', type: 'number', value: 0, min: 0 })), { ...RF, value: rs(P) }], '적용', '종이 가장자리에서 지정한 만큼 잘라 보이지 않게 합니다. 마우스로 고르려면 페이지 메뉴의 자르기를 쓰세요.', rchk);
  if (v) await act('margins', { pages: range(v.range), m: [mm(v.l), mm(v.t), mm(v.r), mm(v.b)], reset: v.how === 'reset' }, 'assemble');
}
async function pageLabel(P = targets()) {
  const v = await form('페이지 레이블', [{ name: 'from', label: '시작 쪽', type: 'number', value: P[0] + 1, min: 1, max: N() }, { name: 'style', label: '번호 모양', type: 'select', options: [['D', '1, 2, 3'], ['r', 'i, ii, iii'], ['R', 'I, II, III'], ['a', 'a, b, c'], ['A', 'A, B, C'], ['', '번호 없음 (접두어만)'], ['del', '이 쪽부터 레이블 지우기']] }, { name: 'prefix', label: '접두어', ph: '예: 부록-' }, { name: 'start', label: '시작 번호', type: 'number', value: 1, min: 1 }], '적용', '표지·목차처럼 쪽 번호를 따로 매길 때 씁니다. 다음 레이블이 시작되는 쪽 전까지 이어집니다.', v => v.from >= 1 && v.from <= N() ? '' : '없는 쪽입니다.');
  if (v) await act('labels', { from: v.from - 1, style: v.style, prefix: v.prefix, start: v.start, remove: v.style === 'del' });
}
function tabMenu(e, t) {
  e.preventDefault(); hidePop(); const mk = (k, x, f, dis) => { const b = el('button', { disabled: !!dis, onclick: () => { hideCtx(); f(); } }); b.innerHTML = icon(k); b.append(el('span', { textContent: x })); return b; };
  const c = $('#ctx'); c.replaceChildren(mk('del', '닫기', () => closeTab(t)), mk('del', '다른 탭 모두 닫기', async () => { for (const x of [...tabs]) if (x !== t && !await closeTab(x)) break; }, tabs.length < 2), el('hr'), mk('open', '파일 위치 열기', () => H('show', t.path), !t.path), mk('copy', '파일 경로 복사', () => { H('copy', t.path); toast('경로를 복사했습니다.'); }, !t.path));
  c.hidden = false; const r = c.getBoundingClientRect(); c.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px'; c.style.top = e.clientY + 'px';
}
// ── 페이지 우클릭 메뉴 ──
const hideCtx = () => { $('#ctx').hidden = true; };
function ctxMenu(e, i) {
  e.preventDefault(); if (!T) return; hidePop(); if (!T.pages.has(i)) { T.pages = new Set([i]); lastTh = i; } T.cur = i; status(); const P = targets(), last = P.at(-1), first = P[0];
  const mk = ([k, t, f, dis]) => { const b = el('button', { disabled: !!dis, onclick: () => { hideCtx(); Promise.resolve(f()).catch(x => alertBox('처리하지 못했습니다', x.message)); } }); b.innerHTML = icon(k); b.append(el('span', { textContent: t })); return b; };
  const sub = [['blank', '빈 페이지 (뒤에)', () => act('blank', { at: last + 1, size: T.info.pages[last] }, 'assemble')], ['blank', '빈 페이지 (앞에)', () => act('blank', { at: first, size: T.info.pages[first] }, 'assemble')], ['insert', '파일에서 (뒤에)', () => insertFile(last + 1)], ['insert', '파일에서 (앞에)', () => insertFile(first)], ['paste', '붙여넣기 (앞에)', () => pastePages(first), !clip]];
  const L = [['copy', '복사', () => copyPages(P)], ['cut', '잘라내기', () => copyPages(P, true)], ['paste', '붙여넣기', () => pastePages(last + 1), !clip], ['del', '삭제', delPages], 0, 'sub', ['extract', '페이지 내보내기', () => exportPages(P)], ['ocr', 'OCR 페이지', () => ocr(P)], ['resize', '페이지 크기', () => pageSize(P)], ['box', '페이지 박스', () => pageBox(P)], ['tag', '페이지 레이블', () => pageLabel(P)], ['print', '페이지 인쇄', () => printDoc(P)], ['jpg', '페이지를 이미지로 추출', () => toImg(P)], 0, ['rotl', '왼쪽으로 회전', () => act('rotate', { pages: P, by: -90 }, 'assemble')], ['rotr', '오른쪽으로 회전', () => act('rotate', { pages: P, by: 90 }, 'assemble')]];
  const c = $('#ctx'), S = el('div', { className: 'sub', hidden: true }, ...sub.map(mk));
  c.replaceChildren(...L.map(x => { if (!x) return el('hr'); if (x !== 'sub') return mk(x); const b = el('button', { className: 'has', onclick: () => S.hidden = false }); b.innerHTML = icon('blank'); b.append(el('span', { textContent: '페이지 삽입' })); b.onmouseenter = () => { const r = b.getBoundingClientRect(); S.hidden = false; const w = S.offsetWidth, h = S.offsetHeight; S.style.left = (r.right + w > innerWidth ? r.left - w : r.right) + 'px'; S.style.top = Math.min(r.top - 5, innerHeight - h - 8) + 'px'; }; return b; }), S);
  c.querySelectorAll(':scope > button:not(.has)').forEach(b => b.onmouseenter = () => S.hidden = true);
  c.hidden = false; const r = c.getBoundingClientRect(); c.style.left = Math.min(e.clientX, innerWidth - r.width - 8) + 'px'; c.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
}
$('#thumbs').addEventListener('contextmenu', e => { const d = e.target.closest('.th'); if (d) ctxMenu(e, +d.dataset.i); else e.preventDefault(); });
$('#view').addEventListener('contextmenu', e => { const d = e.target.closest('.pg'); e.preventDefault(); if (d && tool === 'select' && !tsel) ctxMenu(e, +d.dataset.i); });
addEventListener('blur', hideCtx); addEventListener('click', e => { if (!e.target.closest('#ctx,.more')) hideCtx(); }); $('#view').addEventListener('scroll', hideCtx);
async function delPages() { const s = new Set(targets()); if (s.size >= N()) return alertBox('삭제할 수 없습니다', '최소 한 쪽은 남아 있어야 합니다.'); if (await act('arrange', { order: all().filter(i => !s.has(i)) }, 'assemble')) { T.pages.clear(); status(); toast(`${s.size}쪽을 삭제했습니다. Ctrl+Z로 되돌릴 수 있습니다.`); } }
async function meta() { const m = await E('meta', { id: T.id }), v = await form('문서 정보', [['Title', '제목'], ['Author', '작성자'], ['Subject', '주제'], ['Keywords', '키워드']].map(([name, label]) => ({ name, label, value: m[name] })), '저장', `${N()}쪽 · ${T.info.pages[T.cur].map(x => Math.round(x * 25.4 / 72)).join(' × ')}mm · 암호: ${T.info.encryption === 'None' ? '없음' : T.info.encryption}\n만든 프로그램: ${m.Creator || m.Producer || '알 수 없음'}`); if (v) act('setMeta', { values: v }); }
// ── 메뉴 ──
const toolB = (k, t) => [k, t, () => setTool(tool === k ? 'select' : k), 'tool'];
// 아이콘 색: 기능 묶음마다 밝은 색 하나
const HUE = { blue: '#2f7cf6', green: '#1fa463', orange: '#f08a24', amber: '#d9a400', pink: '#e2477c', red: '#e5484d', violet: '#7c5cff', teal: '#0fa3b1' };
const IC = {}; for (const [c, ks] of Object.entries({ blue: 'open save saveas print topdf word mark insert extract merge split batch', green: 'excel jpg txt ocr compress fitw fitp', orange: 'edit text image link number header water organize rotl rotr blank copy cut paste crop resize box tag', amber: 'highlight underline strike note', pink: 'ink line arrow rect ellipse stamp sign flatten', red: 'del lock unlock redact', violet: 'select hand find undo redo compare qmenu def help meta two side night full more', teal: 'zoomin' })) for (const k of ks.split(' ')) IC[k] = HUE[c];
const icon = k => `<span class="ic" style="--c:${IC[k] || HUE.violet}">${ICON[k] || ''}</span>`;
const more = (t, items) => ['more', t, items];
const M = {
  홈: [['open', '열기', openDlg, 'any'], ['save', '저장', () => save()], ['saveas', '다른 이름', () => save(true)], ['print', '인쇄', printDoc], 0, ['undo', '되돌리기', undo], ['redo', '다시 하기', redo], 0, toolB('select', '선택'), toolB('hand', '이동'), ['find', '찾기', openFind], 0, ['fitw', '너비 맞춤', () => fit('w')], ['fitp', '쪽 맞춤', () => fit('p')], ['two', '두 쪽', () => { two = !two; fit('w'); drawRibbon(); }, 'mini'], ['side', '왼쪽 창', () => { document.body.classList.toggle('noside'); fit('w'); }, 'mini'], ['night', '어둡게', () => document.body.classList.toggle('night'), 'mini'], ['full', '전체 화면', () => H('full'), 'mini'], 0, ['batch', '여러 파일 처리', () => batch(), 'any'], more('설정', [['qmenu', 'Q 변환 메뉴', bgSettings], ['vprint', '나만의 PDF 프린터 (오토캐드 등)', vprintDlg], ['def', 'PDF 기본 프로그램 설정', async () => { await alertBox('PDF 기본 프로그램 설정', '확인을 누르면 윈도우 설정이 열립니다. 검색창에 .pdf를 입력하고 "나만의 PDF"를 고르세요.'); H('defaults'); }]]), ['help', '도움말', help, 'any']],
  편집: [['undo', '되돌리기', undo], ['redo', '다시 하기', redo], 0, toolB('edit', '글자 수정'), toolB('text', '글 넣기'), ['image', '그림 넣기', async () => { const u = await importImg(false).catch(e => toast(e.message)); if (u) place(u, 220); }], ['mark', '책갈피', async () => { const v = await form('책갈피 추가', [{ name: 't', label: '이름', value: `${T.cur + 1}쪽` }], '추가', '', v => v.t.trim() ? '' : '이름을 넣어 주세요.'); if (v) { await act('bookmark', { title: v.t, page: T.cur }); document.body.classList.remove('noside'); showSide('marks'); } }], 0, ['number', '쪽 번호', () => header(true)], ['header', '머리글·바닥글', () => header(false)], ['water', '워터마크', water], 0, more('더 보기', [['link', '링크 넣기', () => setTool('link')]])],
  주석: [['undo', '되돌리기', undo], ['redo', '다시 하기', redo], 0, toolB('highlight', '형광펜'), toolB('underline', '밑줄'), toolB('strike', '취소선'), toolB('note', '메모'), 0, toolB('ink', '펜'), toolB('line', '선'), toolB('arrow', '화살표'), toolB('rect', '사각형'), toolB('ellipse', '원'), 'style', 0, ['stamp', '도장', stamps], ['sign', '서명', signs], ['flatten', '주석 굳히기', async () => await choice('주석 굳히기', '주석·도장·서명·양식을 본문에 합쳐 다른 사람이 옮기거나 지우기 어렵게 합니다.', [['', '취소'], ['y', '굳히기']]) === 'y' && act('flatten')]],
  페이지: [['undo', '되돌리기', undo], ['redo', '다시 하기', redo], 0, ['organize', '페이지 정리', () => toggleOrg()], 0, ['rotl', '왼쪽 회전', () => act('rotate', { pages: targets(), by: -90 }, 'assemble')], ['rotr', '오른쪽 회전', () => act('rotate', { pages: targets(), by: 90 }, 'assemble')], ['del', '삭제', delPages], ['blank', '빈 쪽 추가', () => act('blank', { at: T.cur + 1, size: T.info.pages[T.cur] }, 'assemble')], ['insert', '파일 끼워넣기', insertPdf], ['extract', '추출', () => exportPages()], ['copy', '복사', () => copyPages()], ['paste', '붙여넣기', () => pastePages()], toolB('crop', '자르기'), 0, ['merge', '합치기', () => merge(T?.path ? [T.path] : []), 'any'], ['split', '나누기', split], 0, more('더 보기', [['resize', '페이지 크기', () => pageSize()], ['box', '페이지 박스(여백)', () => pageBox()], ['tag', '페이지 레이블', () => pageLabel()]])],
  변환: [['topdf', 'PDF로 변환', () => convertIn(), 'any'], 0, ['word', '워드로', () => toOffice('docx')], ['excel', '엑셀로', () => toOffice('xlsx')], ['jpg', '그림으로', toImg], ['txt', '텍스트로', toTxt], 0, ['batch', '여러 파일 처리', () => batch(), 'any']],
  보안: [['lock', '암호 설정', protect], ['unlock', '암호 해제', unprotect], toolB('redact', '영구 가리기'), 0, ['meta', '문서 정보', meta]],
  도구: [['ocr', '글자 인식(OCR)', ocr], ['compress', '용량 줄이기', compress], ['compare', '문서 비교', compare], 0, ['batch', '여러 파일 처리', () => batch(), 'any']],
};
function moreMenu(b, items) {
  const c = $('#ctx'), r = b.getBoundingClientRect(); hidePop();
  c.replaceChildren(...items.map(([k, t, f]) => { const x = el('button', { onclick: () => { hideCtx(); if (!T && !['qmenu', 'def', 'vprint'].includes(k)) return; Promise.resolve(f()).catch(e => alertBox('처리하지 못했습니다', e.message)); } }); x.innerHTML = icon(k); x.append(el('span', { textContent: t })); return x; }));
  c.hidden = false; c.style.left = Math.min(r.left, innerWidth - c.offsetWidth - 8) + 'px'; c.style.top = r.bottom + 4 + 'px';
}
function drawRibbon() {
  $('#menus').replaceChildren(...Object.keys(M).map(k => el('button', { textContent: k, className: k === menu ? 'on' : '', onclick: () => { menu = k; drawRibbon(); } })));
  $('#ribbon').replaceChildren(...M[menu].map(x => {
    if (!x) return el('i');
    if (x === 'style') { const w = el('div', { className: 'sty' }, '형광펜', el('input', { type: 'color', value: hicolor, ariaLabel: '형광펜 색', oninput: e => hicolor = e.target.value }), '선·글자', el('input', { type: 'color', value: color, ariaLabel: '선 색', oninput: e => color = e.target.value })), s = el('select', { ariaLabel: '선 굵기', style: 'width:auto', onchange: e => lw = +e.target.value }, ...[.5, 1, 2, 3, 5, 8].map(n => new Option(n + 'pt', n))); s.value = lw; w.append(s); return w; }
    if (x[0] === 'more') { const b = el('button', { className: 'more' }); b.innerHTML = icon('more'); b.append(x[1]); b.onclick = e => { e.stopPropagation(); moreMenu(b, x[2]); }; return b; }
    const [k, t, f, o] = x, b = el('button', { title: t, className: (o === 'any' ? '' : 'doc ') + (o === 'mini' ? 'mini ' : '') + (o === 'tool' && tool === k || k === 'two' && two || k === 'organize' && document.body.classList.contains('organize') ? 'on' : ''), onclick: () => { if (o !== 'any' && !T) return; if (document.body.classList.contains('organize') && menu !== '페이지' || document.body.classList.contains('organize') && k === 'crop') toggleOrg(); Promise.resolve(f()).catch(e => alertBox('처리하지 못했습니다', e.message)); } });
    b.innerHTML = icon(k); b.append(t); if (k === 'undo') b.disabled = !T?.info.canUndo; if (k === 'redo') b.disabled = !T?.info.canRedo; if (k === 'paste') b.disabled = !clip; return b;
  }));
}
function home() {
  const q = (k, t, f) => { const b = el('button', { onclick: f }); b.innerHTML = icon(k); b.append(t); return b; };
  const inst = cfg.canInstall ? el('div', { className: 'inst' }, el('div', {}, el('b', { textContent: '이 PC에 설치하기' }), el('p', { textContent: '시작 메뉴·바탕화면 바로가기와 PDF 연결이 만들어지고, 실행할 때 경고 창이 더 뜨지 않습니다. 관리자 권한은 필요 없습니다.' })), el('button', { className: 'pri', textContent: '설치', onclick: installApp })) : null;
  $('#home').replaceChildren(el('div', {}, el('h1', { textContent: '나만의 PDF' }), el('p', { textContent: '광고 없이, 파일은 이 PC 안에서만 처리합니다.' }), inst, el('div', { className: 'drop' }, el('button', { className: 'pri', textContent: '파일 열기', onclick: openDlg }), el('div', { textContent: '또는 파일을 여기로 끌어다 놓으세요' })), el('div', { className: 'quick' }, q('merge', '파일 합치기', () => merge()), q('topdf', 'PDF로 변환', () => convertIn()), q('jpg', '사진을 PDF로', () => merge()))), el('div', {}, el('h2', { textContent: '최근 문서' }), ...((cfg.recent || []).length ? cfg.recent.map(p => el('div', { className: 'item' }, el('button', { className: 'rl', title: p, textContent: base(p), onclick: () => openPath(p) }), el('small', { textContent: p.replace(/[\\/][^\\/]*$/, '').slice(-40) }), el('button', { textContent: '×', ariaLabel: '목록에서 빼기', onclick: () => { cfg.recent = cfg.recent.filter(x => x !== p); H('set', 'recent', cfg.recent); home(); } }))) : [el('p', { textContent: '아직 연 문서가 없습니다.' })]), el('p', { className: 'ver', textContent: `버전 ${cfg.version} · F1 도움말` })));
}
async function installApp() { if (tabs.some(isDirty)) return alertBox('먼저 저장해 주세요', '저장하지 않은 문서가 있습니다. 저장하거나 닫은 뒤 설치해 주세요.'); const ok = await run('설치하는 중… (1분 정도 걸립니다)', () => H('install')); if (!ok) return; await alertBox('설치했습니다', '확인을 누르면 설치된 나만의 PDF로 다시 시작합니다.\n지금 쓰던 압축 푼 폴더는 지워도 됩니다.'); closing = true; for (const t of [...tabs]) await closeTab(t); H('quit'); }
async function update(p) { const v = await run('업데이트 확인 중…', () => H('applyUpdate', p)); if (!v) return; if (await choice('업데이트 준비 완료', `버전 ${v}(으)로 바꿀 준비가 됐습니다. 지금 다시 시작할까요?`, [['', '나중에'], ['y', '다시 시작']]) !== 'y') return toast('다음에 실행할 때 새 버전으로 바뀝니다.'); await H('relaunch'); closing = false; for (const t of [...tabs]) if (!await closeTab(t)) return; H('quit'); }
host.on('update-ready', async u => {
  // 창을 닫아 둔 채(알림 영역) 쓰고 있고 저장 안 한 문서가 없으면 조용히 새 버전으로 다시 시작한다
  if (document.visibilityState === 'hidden' && !tabs.some(isDirty)) { await H('relaunch', true); closing = true; for (const t of [...tabs]) await closeTab(t); return H('quit'); } if (await choice('새 버전 준비 완료', `나만의 PDF ${u.version}을(를) 받아 두었습니다.${u.notes ? '\n\n바뀐 점: ' + u.notes : ''}\n\n지금 다시 시작하거나, 다음에 켤 때 자동으로 바뀝니다.`, [['', '나중에'], ['y', '지금 다시 시작']]) !== 'y') return; await H('relaunch'); closing = true; for (const t of [...tabs]) if (!await closeTab(t)) { closing = false; return; } H('quit'); });
async function checkUpd() { const r = await run('업데이트 확인 중…', () => H('checkUpdate')); if (!r) return; if (r.latest) toast(`최신 버전(${r.version})입니다.`); else if (r.staged) toast(`버전 ${r.staged}을(를) 받아 두었습니다. 다시 시작하면 바뀝니다.`); }
function help() {
  const K = [['Ctrl+O', '열기'], ['Ctrl+S / Ctrl+Shift+S', '저장 / 다른 이름으로'], ['Ctrl+P', '인쇄'], ['Ctrl+F', '찾기 (Enter 다음, Shift+Enter 이전)'], ['Ctrl+Z / Ctrl+Y', '되돌리기 / 다시 하기'], ['Ctrl+휠, Ctrl + / −', '확대·축소 (Ctrl+0 너비 맞춤)'], ['PageUp / PageDown, Home / End', '쪽 이동'], ['Ctrl+W, Ctrl+Tab', '탭 닫기, 다음 탭'], ['페이지 창 Ctrl+C / X / V', '쪽 복사 / 잘라내기 / 붙여넣기'], ['Delete', '선택한 주석·쪽 삭제'], ['더블클릭', '글상자·메모 고치기, 낱말 선택'], ['Esc', '도구 끝내기'], ['F11', '전체 화면'], ['탐색기에서 끌다가 Q', '동그란 변환 메뉴']];
  const d = $('#dlg'), f = el('form', { method: 'dialog', style: 'width:560px', onsubmit: e => e.preventDefault() }, el('h3', { textContent: `나만의 PDF ${cfg.version} 도움말` }), el('table', { className: 'keys' }, ...K.map(([a, b]) => el('tr', {}, el('td', { textContent: a }), el('td', { textContent: b })))), el('label', { className: 'chk' }, el('input', { type: 'checkbox', checked: cfg.autoUpdate !== false, onchange: e => { cfg.autoUpdate = e.target.checked; H('set', 'autoUpdate', cfg.autoUpdate); } }), ' 자동 업데이트 (켤 때·6시간마다 새 버전 확인. 문서는 보내지 않습니다)'), el('p', { textContent: '업데이트 파일(.npupdate)을 이 창에 끌어다 놓아도 적용됩니다. 문제가 생기면 오류 기록 파일을 보내 주세요.' }), el('div', { className: 'btns' }, el('button', { type: 'button', className: 'sec', textContent: '오류 기록 보기', onclick: () => H('openLog') }), el('button', { type: 'button', className: 'sec', textContent: '업데이트 확인', onclick: () => { d.close(); checkUpd(); } }), el('button', { type: 'button', className: 'sec', textContent: '파일로 업데이트', onclick: async () => { d.close(); const [p] = await H('pick', { filters: [{ name: '나만의 PDF 업데이트', extensions: ['npupdate'] }] }); if (p) update(p); } }), el('button', { type: 'button', className: 'pri', textContent: '닫기', onclick: () => d.close() })));
  d.oncancel = null; d.replaceChildren(f); if (!d.open) d.showModal();
}
// ── 단축키·끌어놓기 ──
addEventListener('keydown', e => {
  if ($('#dlg').open || !$('#busy').hidden) return; const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.target.type !== 'color', k = e.key.toLowerCase(), c = e.ctrlKey; const go = f => { e.preventDefault(); f(); };
  if (e.key === 'F1') return go(help); if (c && k === 'o') return go(openDlg); if (e.key === 'F11') return go(() => H('full')); if (!T) return;
  if (c && k === 's') return go(() => save(e.shiftKey)); if (c && k === 'p') return go(printDoc); if (c && k === 'f') return go(openFind); if (c && k === 'w') return go(() => closeTab(T)); if (c && k === 'tab') return go(() => activate(tabs[(tabs.indexOf(T) + 1) % tabs.length])); if (c && ['=', '+'].includes(k)) return go(() => setZoom(T.zoom * 1.2)); if (c && k === '-') return go(() => setZoom(T.zoom / 1.2)); if (c && k === '0') return go(() => fit('w'));
  if (typing) return; if (c && k === 'z') return go(e.shiftKey ? redo : undo); if (c && k === 'y') return go(redo); const pg = sideActive || document.body.classList.contains('organize'); if (c && k === 'c') return go(pg && !tsel ? () => copyPages() : copySel); if (c && k === 'x' && pg) return go(() => copyPages(undefined, true)); if (c && k === 'v' && pg && clip) return go(() => pastePages()); if (c && k === 'a' && document.body.classList.contains('organize')) return go(() => { T.pages = new Set(all()); status(); });
  if (e.key === 'Delete') return go(() => pick ? delPick() : sideActive || document.body.classList.contains('organize') && T.pages.size ? delPages() : 0); if (e.key === 'Escape') return go(() => { hideCtx(); closeFind(); setTool('select'); pick = tsel = null; overlay(); }); if (e.key === 'PageDown') return go(() => goto(T.cur + (two ? 2 : 1))); if (e.key === 'PageUp') return go(() => goto(T.cur - (two ? 2 : 1))); if (e.key === 'Home') return go(() => goto(0)); if (e.key === 'End') return go(() => goto(N() - 1));
});
addEventListener('dragover', e => { if (!dragTh) e.preventDefault(); }); addEventListener('drop', async e => { if (dragTh) return; e.preventDefault(); if ($('#dlg').open) return; const L = [...e.dataTransfer.files].map(f => host.pathOf(f)).filter(Boolean), img = L.filter(p => IMGX.includes(ext(p))); if (img.length > 1 && img.length === L.length) return merge(L); for (const p of L) if (['pdf', 'txt', 'npupdate', 'hwp', 'hwpx', ...IMGX, ...OFFX].includes(ext(p))) await openPath(p); else toast('열 수 없는 형식입니다: ' + base(p)); });
$('#prev').onclick = () => goto(T.cur - (two ? 2 : 1)); $('#next').onclick = () => goto(T.cur + (two ? 2 : 1)); $('#zo').onclick = () => setZoom(T.zoom / 1.2); $('#zi').onclick = () => setZoom(T.zoom * 1.2); $('#zoom').onclick = () => setZoom(1); $('#pgno').onkeydown = e => { if (e.key === 'Enter') { goto((+e.target.value || 1) - 1); e.target.blur(); } }; $('#pgno').onblur = status;
(async () => { const b = await H('boot'); cfg = b.cfg; cfg.win = b.win; cfg.version = b.version; cfg.autoUpdate = b.autoUpdate; cfg.canInstall = b.canInstall; TS = cfg.ts || 150; document.documentElement.style.setProperty('--tw', TS + 'px'); fonts = b.fonts; if (fonts.some(f => f[0] === 'malgun')) fonts.sort((a, b) => b[0].startsWith('malgun') - a[0].startsWith('malgun')); setTool('select'); home(); await engineReady; if (!b.hidden && cfg.restore !== false) await restoreSession(); await recoverAsk(); H('ready'); })();
