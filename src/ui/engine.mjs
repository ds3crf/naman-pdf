// PDF 처리 엔진 (MuPDF). UI와 분리되어 있어 worker와 자동 시험에서 같이 쓴다.
export function createEngine(m, loadFont) {
  const { Matrix, ColorSpace } = m;
  const docs = new Map(); let seq = 1;
  const RGB = ColorSpace.DeviceRGB;
  const u8 = b => new Uint8Array(b.asUint8Array());   // wasm 메모리에서 복사
  const D = id => { const s = docs.get(id); if (!s) throw new Error('문서를 찾을 수 없습니다.'); return s; };
  const n = v => (Math.round(v * 1000) / 1000).toString();
  const mat = a => a.map(n).join(' ');
  const fontCache = new Map();
  async function font(key) {
    if (!fontCache.has(key)) { const r = await loadFont(key); fontCache.set(key, new m.Font(key, r.data, r.index || 0)); }
    return fontCache.get(key);
  }
  const hex = (f, s) => '<' + [...s].map(c => f.encodeCharacter(c.codePointAt(0)).toString(16).padStart(4, '0')).join('') + '>';
  const width = (f, s, size) => [...s].reduce((w, c) => w + f.advanceGlyph(f.encodeCharacter(c.codePointAt(0)), 0), 0) * size;
  // 쓰인 글자만 담은 작은 글꼴을 만들어 문서에 넣는다 (파일이 커지지 않게)
  function embed(doc, f, text) {
    const d = new m.PDFDocument(), ref = d.addFont(f);
    d.insertPage(-1, d.addPage([0, 0, 100, 100], 0, { Font: { F: ref } }, `BT /F 10 Tf ${hex(f, [...new Set(text + ' ')].join(''))} Tj ET`));
    d.subsetFonts();
    const r = doc.graftObject(d.findPage(0).get('Resources', 'Font', 'F')); d.destroy(); return r;
  }
  // 글꼴 상자 그대로 쓰면 윗줄·아랫줄까지 칠해지는 글꼴이 있어, 실제 글자 크기(기준선 위 0.88, 아래 0.2)로 위아래를 줄인다
  function tight(st, quads) {
    const ch = []; st.walk({ onChar(c, o, f, size, q) { if (c.trim()) ch.push({ x: (q[0] + q[2] + q[4] + q[6]) / 4, y0: Math.min(q[1], q[3]), y1: Math.max(q[5], q[7]), t: o[1] - size * .88, b: o[1] + size * .2 }); } });
    return quads.map(q => {
      if (Math.abs(q[1] - q[3]) > .5 || Math.abs(q[0] - q[4]) > .5) return q;
      const x0 = Math.min(q[0], q[4]), x1 = Math.max(q[2], q[6]), y0 = Math.min(q[1], q[3]), y1 = Math.max(q[5], q[7]);
      let t = 1e9, b = -1e9; for (const c of ch) if (c.x >= x0 && c.x <= x1 && c.y0 >= y0 - .5 && c.y1 <= y1 + .5 && (c.y1 - c.y0) > (y1 - y0) * .6) { t = Math.min(t, c.t); b = Math.max(b, c.b); }
      if (t > b) return q; t = Math.max(t, y0); b = Math.min(b, y1); if (b - t < 2) return q;
      return [q[0], t, q[2], t, q[4], b, q[6], b];
    });
  }
  function clean(s) { s.lists.clear(); }
  function op(s, name, fn) {
    s.doc.beginOperation(name);
    let r; try { r = fn(s.doc); s.doc.endOperation(); } catch (e) { try { s.doc.abandonOperation(); } catch {} clean(s); throw e; }
    clean(s); s.dirty = true; return r;
  }
  const bounds = p => { const b = p.getBounds(); return [b[2] - b[0], b[3] - b[1]]; };
  function info(id) {
    const s = D(id), pages = [], labels = [];
    for (let i = 0; i < s.doc.countPages(); i++) { const p = s.doc.loadPage(i); pages.push(bounds(p)); let l = ''; try { l = p.getLabel() || ''; } catch {} labels.push(l === String(i + 1) ? '' : l); p.destroy(); }
    const perm = {}; for (const k of ['print', 'copy', 'edit', 'annotate', 'form', 'assemble']) { try { perm[k] = !!s.doc.hasPermission(k); } catch { perm[k] = true; } }
    return { id, pages, labels, perm, dirty: s.dirty, canUndo: s.doc.canUndo(), canRedo: s.doc.canRedo(), encryption: s.doc.getMetaData('encryption') || 'None', outline: outline(s.doc) };
  }
  function outline(doc) {
    const walk = (a, path) => (a || []).map((o, i) => ({ title: o.title || '', page: o.page ?? -1, path: [...path, i], down: walk(o.down, [...path, i]) }));
    try { return walk(doc.loadOutline(), []); } catch { return []; }
  }
  function adopt(doc) { const id = seq++; doc.enableJournal(); docs.set(id, { doc, dirty: false, lists: new Map() }); return id; }
  const openPdf = (bytes, pw) => {
    const d = m.Document.openDocument(bytes, 'application/pdf');
    if (d.needsPassword() && !d.authenticatePassword(pw || '')) { d.destroy(); return null; }
    if (!d.isPDF()) throw new Error('PDF 파일이 아닙니다.');
    return d;
  };
  const clone = s => openPdf(u8(s.doc.saveToBuffer('encrypt=none,garbage=1')));
  // 화면 좌표(위→아래)로 그린 내용을 페이지 본문에 덧붙인다
  function addContent(doc, page, body, res, under) {
    const o = page.getObject(); let R = o.getInheritable('Resources');
    if (R.isNull()) { R = doc.newDictionary(); }
    if (o.get('Resources').isNull()) o.put('Resources', R);
    R = o.get('Resources');
    for (const cat in res) { if (R.get(cat).isNull()) R.put(cat, doc.newDictionary()); for (const k in res[cat]) R.get(cat).put(k, res[cat][k]); }
    const old = o.get('Contents'), arr = doc.newArray(), st = t => doc.addStream(t, {});
    if (under) arr.push(st(`q\n${body}\nQ\n`)); else arr.push(st('q\n'));
    if (old.isArray()) old.forEach(v => { arr.push(v); }); else if (!old.isNull()) arr.push(old);
    if (!under) arr.push(st(`\nQ\nq\n${body}\nQ\n`));
    o.put('Contents', arr);
  }
  let uniq = 0; const key = p => `NP${p}${Date.now().toString(36)}${uniq++}`;
  const inv = page => Matrix.invert(page.getTransform());
  const rgb = c => (c || [0, 0, 0]).map(n).join(' ');
  function textAt(f, fk, str, x, y, size, color, I, ang = 0, hs = 1, mode = 0) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const tm = Matrix.concat([c * hs, s * hs, s, -c, x, y], I);
    return `BT ${rgb(color)} rg ${mode} Tr /${fk} ${n(size)} Tf ${tm.map(v => +v.toFixed(5)).join(' ')} Tm ${hex(f, str)} Tj ET\n`;
  }
  function lines(page, keep) {
    const out = []; let cur, block = -1;
    const st = page.toStructuredText('preserve-whitespace');
    st.walk({
      beginTextBlock() { block++; },
      beginLine(bbox, wmode, dir) { cur = { block, bbox: [...bbox], wmode, dir: [...dir], text: '', chars: 0, cx: [] }; },
      onChar(c, origin, f, size, quad, color) {
        if (c === '\ufffd') { cur.bad = (cur.bad || 0) + 1; return; } // 글자 코드가 없는(깨진) 글자는 버린다
        if (!cur.chars++ || cur.origin == null) { cur.origin = [...origin]; cur.size = size; cur.color = color ? [...color] : [0, 0, 0]; cur.font = f.getName(); cur.bold = f.isBold(); cur.serif = f.isSerif(); if (keep) cur.fobj = f; }
        // 글자를 한 자씩 따로 찍은 PDF(한글 문서 변환본 등)는 띄어쓰기 문자가 없으므로 간격을 보고 넣는다
        else if (c !== ' ' && cur.last !== ' ' && cur.right != null && Math.abs(cur.dir[1]) < .1 && quad[0] - cur.right > size * .2) { cur.text += ' '; cur.cx.push(cur.right); }
        cur.text += c; for (let k = 0; k < c.length; k++) cur.cx.push(Math.min(quad[0], quad[4])); cur.last = c; cur.right = Math.max(quad[2], quad[6]);
      },
      endLine() { if (cur.text.trim()) { if (cur.color.length === 1) cur.color = [cur.color[0], cur.color[0], cur.color[0]]; if (cur.color.length !== 3) cur.color = [0, 0, 0]; out.push(cur); } },
    });
    st.destroy(); return out;
  }
  const findAnnot = (page, num) => page.getAnnotations().find(a => a.getObject().asIndirect() === num);
  const pageRot = p => { const r = p.getObject().getInheritable('Rotate'); return ((r.isNumber() ? r.asNumber() : 0) % 360 + 360) % 360; };
  const upright = p => ({ 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, -1, 1, 0, 0, 0] })[pageRot(p)];
  // MuPDF가 도장 모양을 다시 그리지 못하게 모양(AP)과 위치를 직접 기록한다
  const putRect = (page, a, r) => a.getObject().put('Rect', m.Rect.transform(r, inv(page)));
  function putLook(doc, page, a, bbox, res, body) {
    a.update(); const f = doc.addStream(body, { Type: doc.newName('XObject'), Subtype: doc.newName('Form'), BBox: bbox, Matrix: upright(page), Resources: res });
    const ap = doc.newDictionary(); ap.put('N', f); a.getObject().put('AP', ap);
  }
  function setText(doc, page, a, d, f) {
    const ls = d.text.split('\n'), lh = d.size * 1.3, pad = 3;
    const w = Math.max(10, ...ls.map(l => width(f, l, d.size))) + pad * 2, h = ls.length * lh + pad * 2;
    let c = '';
    if (d.fill) c += `${rgb(d.fill)} rg 0 0 ${n(w)} ${n(h)} re f\n`;
    if (d.border) c += `${rgb(d.color)} RG 1 w .5 .5 ${n(w - 1)} ${n(h - 1)} re S\n`;
    ls.forEach((l, i) => { c += `BT ${rgb(d.color)} rg /F ${n(d.size)} Tf ${pad} ${n(h - pad - lh * i - d.size)} Td ${hex(f, l)} Tj ET\n`; });
    putLook(doc, page, a, [0, 0, w, h], { Font: { F: embed(doc, f, d.text) } }, c); putRect(page, a, [d.x, d.y, d.x + w, d.y + h]);
    a.getObject().put('Contents', doc.newString(d.text)); a.getObject().put('NPText', doc.newString(JSON.stringify({ ...d })));
  }
  const color255 = p => p.map(v => v);
  function segments(page) { // 표의 가로·세로 괘선 찾기
    const H = [], V = [];
    const add = (x0, y0, x1, y1) => { const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), a = Math.min(x0, x1), b = Math.min(y0, y1); if (h < 2 && w > 8) H.push([a, (y0 + y1) / 2, a + w]); else if (w < 2 && h > 5) V.push([(x0 + x1) / 2, b, b + h]); };
    const walk = (path, ctm, stroke) => {
      let pts = [], st, cv = false; const T = (x, y) => [x * ctm[0] + y * ctm[2] + ctm[4], x * ctm[1] + y * ctm[3] + ctm[5]];
      const flush = () => {
        if (pts.length > 1 && !cv) {
          const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          if (stroke) for (let i = 1; i < pts.length; i++) add(...pts[i - 1], ...pts[i]); else if (x1 - x0 < 2 || y1 - y0 < 2) add(x0, y0, x1, y1);
        } pts = []; cv = false;
      };
      path.walk({ moveTo(x, y) { flush(); st = T(x, y); pts = [st]; }, lineTo(x, y) { pts.push(T(x, y)); }, curveTo() { cv = true; }, closePath() { if (st) pts.push(st); } }); flush();
    };
    const dev = new m.Device({ strokePath(p, s, c) { walk(p, c, true); }, fillPath(p, e, c) { walk(p, c, false); } });
    page.runPageContents(dev, Matrix.identity); dev.close(); return { H, V };
  }
  const cluster = (a, t = 3) => { const r = []; for (const v of [...a].sort((x, y) => x - y)) if (!r.length || v - r[r.length - 1] > t) r.push(v); return r; };
  // 칸 사이에 괘선이 없으면 합쳐진 칸으로 본다 (한국식 서식표의 병합 칸)
  function merges(t, rows) {
    const T = 2.5, R = rows.length, C = t.xs.length - 1, cov = (list, at, a, b, vert) => { let c = 0; for (const s of list) { if (vert ? !s[4] : s[4]) continue; const p = vert ? s[0] : s[1], s0 = vert ? s[1] : s[0], s1 = vert ? s[3] : s[2]; if (Math.abs(p - at) <= T) c += Math.max(0, Math.min(b, s1) - Math.max(a, s0)); } return c >= (b - a) * .6; };
    const par = [...Array(R * C).keys()], find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, uni = (a, b) => { par[find(a)] = find(b); };
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      if (c + 1 < C && !cov(t.segs, t.xs[c + 1], t.ys[r], t.ys[r + 1], true)) uni(r * C + c, r * C + c + 1);
      if (r + 1 < R && !cov(t.segs, t.ys[r + 1], t.xs[c], t.xs[c + 1], false)) uni(r * C + c, (r + 1) * C + c);
    }
    const g = {}; for (let i = 0; i < R * C; i++) (g[find(i)] ??= []).push(i); const out = [];
    for (const k in g) { const L = g[k]; if (L.length < 2) continue; const rs = L.map(i => i / C | 0), cs = L.map(i => i % C), r0 = Math.min(...rs), r1 = Math.max(...rs), c0 = Math.min(...cs), c1 = Math.max(...cs); if ((r1 - r0 + 1) * (c1 - c0 + 1) !== L.length) continue; const txt = L.map(i => rows[i / C | 0][i % C]).filter(Boolean); L.forEach(i => rows[i / C | 0][i % C] = ''); rows[r0][c0] = txt.join('\n'); out.push([r0, c0, r1, c1]); }
    return out;
  }
  // 투명한 부분이 있는 그림은 흰 바탕에 얹어 검게 나오지 않게 한다
  function flat(img) {
    const mk = img.getMask(); if (!mk) return img;
    let c = img.toPixmap(); if (!c.getColorSpace()?.isRGB() || c.getAlpha()) c = c.convertToColorSpace(RGB, false); const a = mk.toPixmap(), w = c.getWidth(), h = c.getHeight();
    if (a.getWidth() !== w || a.getHeight() !== h || a.getNumberOfComponents() < 1) return img;
    const P = c.getPixels(), A = a.getPixels(), cs = c.getStride(), as = a.getStride(), an = a.getNumberOfComponents();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = A[y * as + x * an] / 255, i = y * cs + x * 3; for (let k = 0; k < 3; k++) P[i + k] = P[i + k] * t + 255 * (1 - t); }
    return new m.Image(c);
  }
  function images(page) {
    const out = []; let st;
    try { st = page.toStructuredText('preserve-images'); st.walk({ onImageBlock(bbox, tr, img) { try { const w = bbox[2] - bbox[0], h = bbox[3] - bbox[1]; if (w < 12 || h < 12 || out.length > 40) return; const iw = img.getWidth(), ih = img.getHeight(), k = Math.min(1, 1400 / Math.max(iw, ih)), nw = Math.max(1, Math.round(iw * k)), nh = Math.max(1, Math.round(ih * k)), px = new m.Pixmap(RGB, [0, 0, nw, nh], false); px.clear(255); const d = new m.DrawDevice(Matrix.identity, px); d.fillImage(flat(img), [nw, 0, 0, nh, 0, 0], 1); d.close(); out.push({ type: 'image', x: bbox[0], y: bbox[1], w, h, png: new Uint8Array(px.asJPEG(85)) }); } catch {} } }); } catch {} finally { st?.destroy(); }
    return out;
  }
  // 줄바꿈이 자동 줄넘김인지(이어 붙임) 일부러 끊은 줄인지(짧은 줄) 판단해 문단 글로 되돌린다
  const isWrap = (L, i, right) => i < L.length - 1 && right - L[i].bbox[2] <= L[i].size * 2;
  const joinBlock = L => { const right = Math.max(...L.map(l => l.bbox[2])); return L.map((l, i) => { const t = l.text; if (i === L.length - 1) return t.trim(); if (!isWrap(L, i, right)) return t.trimEnd() + '\n'; const e = t.trimEnd(), nx = L[i + 1].text.trimStart(); return e + (/\s$/.test(t) || right - l.bbox[2] > l.size * .5 || /[\x21-\x7e]$/.test(e) && /^[\x21-\x7e]/.test(nx) ? ' ' : ''); }).join('').replace(/^\s+/, ''); };
  // 문단(블록) 단위로 묶기: 글자 수정에서 씀
  function blocks(page) {
    const g = new Map(); for (const [i, l] of lines(page).entries()) { if (!g.has(l.block)) g.set(l.block, []); g.get(l.block).push({ ...l, i }); }
    return [...g.values()].map(L => { const b = [Math.min(...L.map(l => l.bbox[0])), Math.min(...L.map(l => l.bbox[1])), Math.max(...L.map(l => l.bbox[2])), Math.max(...L.map(l => l.bbox[3]))]; return { block: L[0].block, bbox: b, text: joinBlock(L), n: L.length, size: L[0].size, color: L[0].color, bold: L[0].bold, serif: L[0].serif, font: L[0].font, vertical: L.some(l => Math.abs(l.dir[0]) < .5) }; });
  }
  function layout(page) { // 본문을 문단과 표로 나눈다
    const ls = lines(page).filter(l => Math.abs(l.dir[0] * l.dir[1]) < .05), { H, V } = segments(page), T = 3;
    const segs = [...H.map(s => [s[0], s[1], s[2], s[1], 0]), ...V.map(s => [s[0], s[1], s[0], s[2], 1])];
    const tables = [];
    if (segs.length < 6000) {
      const par = segs.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
      for (let i = 0; i < H.length; i++) for (let j = 0; j < V.length; j++) { const h = H[i], v = V[j]; if (v[0] >= h[0] - T && v[0] <= h[2] + T && h[1] >= v[1] - T && h[1] <= v[2] + T) par[find(i)] = find(H.length + j); }
      const g = {}; segs.forEach((s, i) => (g[find(i)] ??= []).push(s));
      for (const k in g) {
        const xs = cluster(g[k].filter(s => s[4]).map(s => s[0])), ys = cluster(g[k].filter(s => !s[4]).map(s => s[1]));
        if (xs.length < 3 && ys.length < 3 || xs.length < 2 || ys.length < 2 || xs.length > 60) continue;
        tables.push({ type: 'table', x: xs[0], y: ys[0], x1: xs.at(-1), y1: ys.at(-1), xs, rows: ys.slice(1).map(() => xs.slice(1).map(() => [])), ys, segs: g[k] });
      }
    }
    tables.sort((a, b) => (a.x1 - a.x) * (a.y1 - a.y) - (b.x1 - b.x) * (b.y1 - b.y));
    const rest = [];
    for (const l of ls) {
      const cx = (l.bbox[0] + l.bbox[2]) / 2, cy = (l.bbox[1] + l.bbox[3]) / 2, t = tables.find(t => cx > t.x && cx < t.x1 && cy > t.y && cy < t.y1);
      if (!t) { rest.push(l); continue; }
      const r = t.ys.findLastIndex(y => y <= cy); let piece = null, pc = -1;
      // 한 줄이 여러 칸에 걸쳐 읽혔으면 글자 위치로 칸을 나눈다
      for (let k = 0; k < l.text.length; k++) { const x = (l.cx[k] ?? l.bbox[0]) + l.size * .3, c = Math.max(0, Math.min(t.xs.length - 2, t.xs.findLastIndex(v => v <= x))); if (c !== pc) { if (piece) t.rows[r][pc].push(piece); piece = { text: '', bbox: [l.cx[k] ?? l.bbox[0], l.bbox[1], l.bbox[2], l.bbox[3]] }; pc = c; } piece.text += l.text[k]; }
      if (piece) t.rows[r][pc].push(piece);
    }
    const items = tables.filter(t => t.rows.flat(2).length).map(t => {
      const rows = t.rows.map(r => r.map(c => c.sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]).map(l => l.text.trim()).join('\n')));
      return { type: 'table', y: t.y, widths: t.xs.slice(1).map((x, i) => x - t.xs[i]), heights: t.ys.slice(1).map((y, i) => y - t.ys[i]), merges: merges(t, rows), rows };
    });
    items.push(...images(page));
    // 괘선 밖 글은 같은 높이끼리 한 줄로 묶는다
    rest.sort((a, b) => a.bbox[1] - b.bbox[1]); const rows = [];
    for (const l of rest) { const c = (l.bbox[1] + l.bbox[3]) / 2, r = rows.at(-1); if (r && Math.abs(r.c - c) < (l.bbox[3] - l.bbox[1]) * .45) r.l.push(l); else rows.push({ c, l: [l] }); }
    for (const r of rows) { r.l.sort((a, b) => a.bbox[0] - b.bbox[0]); const f = r.l[0]; items.push({ type: 'line', y: f.bbox[1], x: f.bbox[0], r: Math.max(...r.l.map(l => l.bbox[2])), h: f.bbox[3] - f.bbox[1], block: f.block, cells: r.l.map(l => ({ x: l.bbox[0], text: l.text.trim() })), size: f.size, bold: f.bold, color: f.color }); }
    return items.sort((a, b) => a.y - b.y);
  }
  function draw(s, i, scale, clip, extras = true, alpha = false) {
    let dl = extras && s.lists.get(i);
    if (!dl) { const p = s.doc.loadPage(i); dl = p.toDisplayList(extras); p.destroy(); if (extras) { s.lists.set(i, dl); if (s.lists.size > 8) s.lists.delete(s.lists.keys().next().value); } }
    const b = dl.getBounds(); const r = clip || [0, 0, Math.max(1, Math.round((b[2] - b[0]) * scale)), Math.max(1, Math.round((b[3] - b[1]) * scale))];
    const pix = new m.Pixmap(RGB, r, alpha); pix.clear(255);
    const dev = new m.DrawDevice(Matrix.identity, pix); dl.run(dev, [scale, 0, 0, scale, -b[0] * scale, -b[1] * scale]); dev.close(); dev.destroy();
    return pix;
  }
  function rgba(pix) {
    // 투명 채널이 있는 그림은 이미 화면용 RGBA 배열이므로 그대로 복사만 한다
    if (pix.getAlpha() && pix.getStride() === pix.getWidth() * 4) { const w = pix.getWidth(), h = pix.getHeight(), out = new Uint8ClampedArray(pix.getPixels()); pix.destroy(); return { w, h, data: out }; }
    const w = pix.getWidth(), h = pix.getHeight(), src = pix.getPixels(), st = pix.getStride(), out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0, o = 0; y < h; y++) for (let x = 0, p = y * st; x < w; x++, p += 3, o += 4) { out[o] = src[p]; out[o + 1] = src[p + 1]; out[o + 2] = src[p + 2]; out[o + 3] = 255; }
    pix.destroy(); return { w, h, data: out };
  }
  const imgPage = (doc, bytes, fit) => {
    const im = new m.Image(bytes), iw = im.getWidth(), ih = im.getHeight(); let W, H, w, h, x = 0, y = 0;
    if (fit === 'a4') { [W, H] = iw > ih ? [842, 595] : [595, 842]; const k = Math.min((W - 40) / iw, (H - 40) / ih); w = iw * k; h = ih * k; x = (W - w) / 2; y = (H - h) / 2; }
    else { const k = Math.min(1, 1684 / Math.max(iw, ih)) * .75; W = w = iw * k; H = h = ih * k; }
    doc.insertPage(-1, doc.addPage([0, 0, W, H], 0, { XObject: { I: doc.addImage(im) } }, `q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /I Do Q`));
  };
  const m_rect = (r, p) => m.Rect.transform(r, inv(p));
  const fillTpl = (t, i, N) => t.replaceAll('{n}', i + 1).replaceAll('{N}', N).replaceAll('{날짜}', new Date().toLocaleDateString('ko-KR'));

  const api = {
    open({ bytes, password }) { const d = openPdf(bytes, password); return d ? info(adopt(d)) : { needsPassword: true }; },
    close({ id }) { const s = docs.get(id); if (s) { clean(s); docs.delete(id); s.doc.destroy(); m.emptyStore(); } },
    info: ({ id }) => info(id),
    auth({ id, password }) { D(id).doc.authenticatePassword(password); return info(id); },
    undo({ id }) { const s = D(id); clean(s); if (s.doc.canUndo()) s.doc.undo(); s.dirty = true; return info(id); },
    redo({ id }) { const s = D(id); clean(s); if (s.doc.canRedo()) s.doc.redo(); s.dirty = true; return info(id); },
    render: ({ id, page, scale, clip }) => rgba(draw(D(id), page, scale, clip, true, true)),
    image({ id, page, dpi = 150, format = 'png', extras = true }) { const p = draw(D(id), page, dpi / 72, null, extras); p.setResolution(dpi, dpi); const r = new Uint8Array(format === 'jpg' ? p.asJPEG(88) : p.asPNG()); p.destroy(); return r; },
    lines: ({ id, page }) => lines(D(id).doc.loadPage(page)),
    // 글자를 위→아래 읽는 순서로 (고친 글은 문서 끝에 덧붙여지므로 위치로 다시 정렬)
    text({ id, page }) { let b = -1, t = ''; const L = lines(D(id).doc.loadPage(page)), top = {}; for (const l of L) top[l.block] = Math.min(top[l.block] ?? 1e9, l.bbox[1]); L.sort((x, y) => x.block === y.block ? 0 : (Math.abs(top[x.block] - top[y.block]) < 3 ? x.bbox[0] - y.bbox[0] : top[x.block] - top[y.block])); for (const l of L) { if (b >= 0 && l.block !== b) t += '\n'; b = l.block; t += l.text.trimEnd() + '\n'; } return t; },
    select({ id, page, a, b, mode }) {
      const st = D(id).doc.loadPage(page).toStructuredText('');
      if (mode) { const q = st.snap(a, b, mode); a = [q[0] + .1, (q[1] + q[5]) / 2]; b = [q[6] - .1, (q[3] + q[7]) / 2]; }
      return { quads: tight(st, st.highlight(a, b, 2000).map(q => [...q])), text: st.copy(a, b), a, b };
    },
    search({ id, needle, page }) { return D(id).doc.loadPage(page).search(needle, 'ignore-case').map(h => h.map(q => [...q])); },
    layout({ id, page }) { const p = D(id).doc.loadPage(page); return { size: bounds(p), items: layout(p) }; },
    // PPT용: 글자를 뺀 배경 그림 + 글상자 위치
    slide({ id, page }) {
      const s = D(id), d = openPdf(u8(s.doc.saveToBuffer('encrypt=none')));
      const p = d.loadPage(page), ls = lines(p), size = bounds(p), a = p.createAnnotation('Redact'); a.setRect([-9, -9, size[0] + 9, size[1] + 9]); p.applyRedactions(false, 0, 0, 0);
      const px = draw({ doc: d, lists: new Map() }, page, 150 / 72); const bg = new Uint8Array(px.asPNG()); d.destroy(); return { size, lines: ls, bg };
    },
    annots({ id, page }) {
      const p = D(id).doc.loadPage(page);
      return p.getAnnotations().filter(a => !['Popup', 'Link'].includes(a.getType())).map(a => {
        const o = a.getObject(), t = o.get('NPText'); return { num: o.asIndirect(), type: a.getType(), rect: [...a.getBounds()], contents: a.getContents(), text: t.isNull() ? null : JSON.parse(t.asString()) };
      });
    },
    links({ id, page }) { const d = D(id).doc; return d.loadPage(page).getLinks().map(l => ({ rect: [...l.getBounds()], uri: l.getURI(), ext: l.isExternal(), page: l.isExternal() ? -1 : d.resolveLink(l) })); },
    widgets({ id, page }) {
      return D(id).doc.loadPage(page).getWidgets().map((w, i) => ({ i, rect: [...w.getBounds()], kind: w.isText() ? 'text' : w.isCheckbox() || w.isRadioButton() ? 'check' : w.isChoice() ? 'choice' : 'other', value: w.getValue(), multi: w.isText() && w.isMultiline(), ro: w.isReadOnly(), options: w.isChoice() ? w.getOptions() : null }));
    },
    setWidget({ id, page, i, value }) { const s = D(id); op(s, '양식 입력', d => { const p = d.loadPage(page), w = p.getWidgets()[i]; if (w.isText()) w.setTextValue(value); else if (w.isChoice()) w.setChoiceValue(value); else w.toggle(); w.update(); p.update(); }); return info(id); },
    async addAnnot({ id, page, d }) {
      const s = D(id), f = d.kind === 'text' ? await font(d.font) : null; let num;
      op(s, '주석 추가', doc => {
        const p = doc.loadPage(page); const a = p.createAnnotation(({ text: 'Stamp', image: 'Stamp', note: 'Text', rect: 'Square', ellipse: 'Circle', line: 'Line', arrow: 'Line', ink: 'Ink', highlight: 'Highlight', underline: 'Underline', strike: 'StrikeOut' })[d.kind]);
        if (d.kind === 'text') setText(doc, p, a, d, f);
        else if (d.kind === 'image') {
          const im = doc.addImage(new m.Image(d.bytes)); 
          putLook(doc, p, a, [0, 0, 100, 100], { XObject: { I: im }, ExtGState: { G: { ca: d.opacity ?? 1 } } }, '/G gs 100 0 0 100 0 0 cm /I Do'); putRect(p, a, d.rect);
        } else {
          a.setColor(d.color);
          if (d.kind === 'note') { a.setRect([d.x, d.y, d.x + 20, d.y + 20]); a.setContents(d.text); a.setIcon('Comment'); }
          else if (d.quads) a.setQuadPoints(d.quads);
          else { a.setBorderWidth(d.width || 2); if (d.kind === 'ink') a.setInkList(d.ink); else if (d.kind === 'line' || d.kind === 'arrow') { a.setLine(d.a, d.b); if (d.kind === 'arrow') a.setLineEndingStyles('None', 'ClosedArrow'); if (d.kind === 'arrow') a.setInteriorColor(d.color); } else { a.setRect(d.rect); if (d.fill) a.setInteriorColor(d.fill); } }
          if (d.opacity) a.setOpacity(d.opacity); a.update();
        }
        a.getObject().put('F', 4); num = a.getObject().asIndirect(); p.update();
      });
      return { ...info(id), num };
    },
    async editAnnot({ id, page, num, text, rect, d }) {
      const s = D(id), f = d ? await font(d.font) : null;
      op(s, '주석 수정', doc => {
        const p = doc.loadPage(page), a = findAnnot(p, num); if (!a) throw new Error('주석을 찾을 수 없습니다.');
        if (d) setText(doc, p, a, d, f);
        else if (text != null) { a.setContents(text); a.update(); }
        if (rect) {
          const o = a.getBounds(), t = a.getType(), k = [(rect[2] - rect[0]) / Math.max(1, o[2] - o[0]), (rect[3] - rect[1]) / Math.max(1, o[3] - o[1])];
          const M = q => [rect[0] + (q[0] - o[0]) * k[0], rect[1] + (q[1] - o[1]) * k[1]];
          if (t === 'Line') { const [x, y] = a.getLine(); a.setLine(M(x), M(y)); a.update(); }
          else if (t === 'Ink') { a.setInkList(a.getInkList().map(l => l.map(M))); a.update(); }
          else if (t === 'Polygon' || t === 'PolyLine') { a.setVertices(a.getVertices().map(M)); a.update(); }
          else if (a.hasRect() && !a.hasQuadPoints()) {
            if (t === 'Stamp') putRect(p, a, rect); else { a.setRect(rect); a.update(); }
            const T = a.getObject().get('NPText'); if (!T.isNull()) { const v = JSON.parse(T.asString()); v.x = rect[0]; v.y = rect[1]; v.size *= k[1]; a.getObject().put('NPText', doc.newString(JSON.stringify(v))); }
          }
        }
        p.update();
      }); return info(id);
    },
    delAnnot({ id, page, num }) { op(D(id), '주석 삭제', d => { const p = d.loadPage(page), a = findAnnot(p, num); if (a) p.deleteAnnotation(a); p.update(); }); return info(id); },
    addLink({ id, page, rect, uri }) { op(D(id), '링크 추가', d => { d.loadPage(page).createLink(rect, /^#page=/.test(uri) ? uri : uri); }); return info(id); },
    async replaceLine({ id, page, index, expect, text, size, color, fontKey }) {
      const s = D(id), f = await font(fontKey);
      op(s, '글자 수정', d => {
        const p = d.loadPage(page), l = lines(p)[index]; if (!l || l.text !== expect) throw new Error('글자 위치가 바뀌었습니다. 다시 눌러 주세요.');
        const b = l.bbox, v = Math.abs(l.dir[1]) > .5, a = p.createAnnotation('Redact'), w = b[2] - b[0], h = b[3] - b[1];
        a.setRect(v ? [b[0] + w * .4, b[1] + .3, b[0] + w * .6, b[3] - .3] : [b[0] + .3, b[1] + h * .4, b[2] - .3, b[1] + h * .6]);
        a.applyRedaction(0, 0, 0, 0);
        const q = d.loadPage(page);
        for (const x of q.getAnnotations()) if (x.getType() === 'Redact' && x.getObject().asIndirect() === a.getObject().asIndirect()) q.deleteAnnotation(x);
        if (text.trim()) { const k = key('F'); addContent(d, q, textAt(f, k, text, l.origin[0], l.origin[1], size, color, inv(q), Math.atan2(l.dir[1], l.dir[0])), { Font: { [k]: embed(d, f, text) } }); }
      }); return info(id);
    },
    blocks: ({ id, page }) => blocks(D(id).doc.loadPage(page)),
    async replaceBlock({ id, page, block, expect, text, size, color, fontKey, fallback, align }) {
      let over = 0; const s = D(id), fb = await font(fontKey === 'orig' ? fallback || 'nanum' : fontKey);
      op(s, '글자 수정', d => {
        const p = d.loadPage(page), L = lines(p, true).filter(l => l.block === block);
        if (!L.length || joinBlock(L) !== expect) throw new Error('글자 위치가 바뀌었습니다. 다시 눌러 주세요.');
        let f = fb, fo = null;
        if (fontKey === 'orig') { const o = L[0].fobj; try { if ([...text.replace(/\s/g, '')].every(c => o.encodeCharacter(c.codePointAt(0)) > 0)) { fo = embed(d, o, text); f = o; } } catch { fo = null; f = fb; } }
        const left = Math.min(...L.map(l => l.bbox[0])), right = Math.max(...L.map(l => l.bbox[2])), W = right - left, x0 = Math.min(...L.map(l => l.origin[0]));
        const lh = L.length > 1 ? (L.at(-1).origin[1] - L[0].origin[1]) / (L.length - 1) : size * 1.35, ang = Math.atan2(L[0].dir[1], L[0].dir[0]);
        const centered = align ?? (L.length > 1 && L.every(l => Math.abs((l.bbox[0] + l.bbox[2]) / 2 - (left + right) / 2) < 2) && L.some(l => l.bbox[0] - left > 4));
        for (const l of L) { const b = l.bbox, h = b[3] - b[1], a = p.createAnnotation('Redact'); a.setRect([b[0] + .3, b[1] + h * .4, b[2] - .3, b[1] + h * .6]); }
        p.applyRedactions(false, 0, 0, 0);
        const q = d.loadPage(page);
        for (const x of q.getAnnotations()) if (x.getType() === 'Redact') q.deleteAnnotation(x);
        // 원래 줄 구조를 지키고, 넘치는 줄만 문단 너비에 맞춰 다시 나눈다
        const right0 = Math.max(...L.map(l => l.bbox[2])), charWrap = L.some((l, i) => isWrap(L, i, right0) && !/\s$/.test(l.text) && right0 - l.bbox[2] <= l.size * .5 && /[가-힣]$/.test(l.text) && /^[가-힣]/.test(L[i + 1].text));
        const out = []; for (const para of text.split('\n')) { if (L.length === 1) { out.push(para); continue; } let line = '', w = 0; for (const word of charWrap ? [...para] : para.split(/(?<=\s)/)) { const ww = width(f, word, size); if (w + ww > W * 1.02 && line.trim()) { out.push(line.trimEnd()); line = ''; w = 0; } if (ww > W * 1.02) { for (const c of word) { const cw = width(f, c, size); if (w + cw > W * 1.02 && line) { out.push(line); line = ''; w = 0; } line += c; w += cw; } } else { line += word; w += ww; } } out.push(line.trimEnd()); }
        if (!text.trim()) return;
        const k = key('F'), I = inv(q); let c = '';
        out.forEach((t, i) => { const tw = width(f, t, size), x = centered ? (left + right) / 2 - tw / 2 : x0, y = L[0].origin[1] + lh * i; c += textAt(f, k, t, x + Math.sin(ang) * 0, y, size, color, I, ang); });
        addContent(d, q, c, { Font: { [k]: fo || embed(d, f, text) } }); over = out.length - L.length;
      }); return { ...info(id), over };
    },
    // 인쇄용: 쪽을 벡터 SVG로 (글자는 선으로 바꿔 글꼴 문제 없이)
    svg({ id, page }) { const p = D(id).doc.loadPage(page), buf = new m.Buffer(), w = new m.DocumentWriter(buf, 'svg', 'text=path'), dev = w.beginPage(p.getBounds()); p.run(dev, Matrix.identity); w.endPage(); w.close(); const r = buf.asUint8Array().slice(); buf.destroy?.(); return r; },
    // 형광펜처럼 '곱하기' 혼합을 쓰는 페이지인지 (SVG로는 글자를 덮어 버리므로 이런 페이지는 이미지로 인쇄)
    blends({ id, page }) { const p = D(id).doc.loadPage(page); const hit = p.getAnnotations().some(a => { if (a.getType() === 'Highlight') return true; try { return /\/BM\s*\/(?!Normal)/.test(a.getObject().get('AP').get('N').readStream().asString() + '') ; } catch { return false; } }); return hit || /\/BM\s*\/(?!Normal|Compatible)/.test(String(p.getObject().get('Resources'))); },
    redact({ id, page, rects }) {
      op(D(id), '영구 가림', d => {
        const p = d.loadPage(page);
        for (const a of p.getAnnotations()) { const b = a.getBounds(); if (a.getType() !== 'Redact' && rects.some(r => b[0] < r[2] && b[2] > r[0] && b[1] < r[3] && b[3] > r[1])) p.deleteAnnotation(a); }
        for (const r of rects) { const a = p.createAnnotation('Redact'); a.setRect(r); }
        p.applyRedactions(true, 2, 1, 0);
      }); return info(id);
    },
    rotate({ id, pages, by }) { op(D(id), '회전', d => { for (const i of pages) { const p = d.loadPage(i); p.getObject().put('Rotate', (pageRot(p) + by + 360) % 360); } }); return info(id); },
    arrange({ id, order }) { if (!order.length) throw new Error('최소 한 쪽은 남아 있어야 합니다.'); op(D(id), '페이지 정리', d => d.rearrangePages(order)); return info(id); },
    blank({ id, at, size }) { op(D(id), '빈 페이지', d => d.insertPage(at, d.addPage([0, 0, ...size], 0, {}, ''))); return info(id); },
    crop({ id, pages, rect }) {
      op(D(id), '자르기', d => { for (const i of pages) { const p = d.loadPage(i), [W, H] = bounds(p), r = [Math.max(0, rect[0]), Math.max(0, rect[1]), Math.min(W, rect[2]), Math.min(H, rect[3])]; if (r[2] - r[0] < 5 || r[3] - r[1] < 5) continue; p.getObject().put('CropBox', m.Rect.transform(r, inv(p))); } }); return info(id);
    },
    insertPdf({ id, at, bytes, password }) {
      const src = openPdf(bytes, password); if (!src) return { needsPassword: true };
      if (!src.hasPermission('assemble') && !src.hasPermission('edit')) throw new Error('이 PDF는 페이지 추출이 제한되어 있습니다.');
      op(D(id), 'PDF 삽입', d => { const g = d.newGraftMap(); for (let i = 0; i < src.countPages(); i++) g.graftPage(at < 0 ? -1 : at + i, src, i); }); src.destroy(); return info(id);
    },
    // 용지 크기 바꾸기: 내용을 새 용지에 맞춰 줄이거나 늘리고 가운데 둔다 (주석도 같이 옮긴다)
    resize({ id, pages, size, fit }) {
      op(D(id), '페이지 크기', d => {
        for (const i of pages) {
          const p = d.loadPage(i), o = p.getObject(), r = pageRot(p), [W, H] = r % 180 ? [size[1], size[0]] : size;
          let bx = o.getInheritable('CropBox'); if (!bx.isArray()) bx = o.getInheritable('MediaBox');
          const v = [0, 1, 2, 3].map(k => bx.get(k).asNumber()), x0 = Math.min(v[0], v[2]), y0 = Math.min(v[1], v[3]), bw = Math.abs(v[2] - v[0]), bh = Math.abs(v[3] - v[1]);
          const k = fit ? Math.min(W / bw, H / bh) : 1, tx = (W - bw * k) / 2 - x0 * k, ty = (H - bh * k) / 2 - y0 * k, T = (x, y) => [x * k + tx, y * k + ty];
          const old = o.get('Contents'), arr = d.newArray(); arr.push(d.addStream(`q ${n(k)} 0 0 ${n(k)} ${n(tx)} ${n(ty)} cm\n`, {})); if (old.isArray()) old.forEach(x => arr.push(x)); else if (!old.isNull()) arr.push(old); arr.push(d.addStream('\nQ\n', {})); o.put('Contents', arr);
          for (const b of ['MediaBox', 'CropBox']) o.put(b, [0, 0, W, H]); for (const b of ['BleedBox', 'TrimBox', 'ArtBox']) o.delete(b);
          const pts = a => { if (!a.isArray()) return; const q = []; a.forEach(x => q.push(x.isNumber() ? x.asNumber() : null)); if (q.some(x => x == null)) { a.forEach(x => pts(x.resolve())); return; } for (let j = 0; j + 1 < q.length; j += 2) { const [x, y] = T(q[j], q[j + 1]); a.put(j, x); a.put(j + 1, y); } };
          const an = o.get('Annots'); if (an.isArray()) an.forEach(x => { x = x.resolve(); for (const key of ['QuadPoints', 'L', 'Vertices', 'CL', 'InkList']) pts(x.get(key)); const R = x.get('Rect'); if (R.isArray()) { const q = [0, 1, 2, 3].map(j => R.get(j).asNumber()), a = T(q[0], q[1]), b = T(q[2], q[3]); x.put('Rect', [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]); } });
        }
      }); return info(id);
    },
    // 페이지 박스: 여백(pt)만큼 보이는 영역을 줄이거나 원래대로
    margins({ id, pages, m, reset }) {
      op(D(id), '페이지 박스', d => { for (const i of pages) { const p = d.loadPage(i), o = p.getObject(); if (reset) { o.put('CropBox', o.getInheritable('MediaBox')); for (const b of ['TrimBox', 'BleedBox', 'ArtBox']) o.delete(b); continue; } const [W, H] = bounds(p), r = [m[0], m[1], W - m[2], H - m[3]]; if (r[2] - r[0] < 10 || r[3] - r[1] < 10) throw new Error('여백이 너무 커서 남는 부분이 없습니다.'); o.put('CropBox', m_rect(r, p)); } });
      return info(id);
    },
    labels({ id, from, style, prefix, start, remove }) { op(D(id), '페이지 레이블', d => remove ? d.deletePageLabels(from) : d.setPageLabels(from, style || '\0', prefix || '', start || 1)); return info(id); },
    extract({ id, pages }) { const s = D(id), d = clone(s); d.rearrangePages(pages); const r = u8(d.saveToBuffer('garbage=4,compress')); d.destroy(); return r; },
    split({ id, groups }) { const b = u8(D(id).doc.saveToBuffer('encrypt=none,garbage=1')); return groups.map(g => { const d = openPdf(b); d.rearrangePages(g); const r = u8(d.saveToBuffer('garbage=4,compress')); d.destroy(); return r; }); },
    merge({ items }) {
      const d = new m.PDFDocument(), marks = [];
      for (const it of items) {
        const at = d.countPages();
        if (it.image) imgPage(d, it.bytes, it.fit);
        else { const s = openPdf(it.bytes, it.password); if (!s) throw new Error(`암호가 걸린 파일입니다: ${it.name}`); if (!s.hasPermission('assemble') && !s.hasPermission('edit')) throw new Error(`편집이 제한된 파일입니다: ${it.name}`); const g = d.newGraftMap(); for (let i = 0; i < s.countPages(); i++) g.graftPage(-1, s, i); s.destroy(); }
        marks.push([it.name.replace(/\.[^.]+$/, ''), at]);
      }
      if (!d.countPages()) throw new Error('합칠 페이지가 없습니다.');
      if (items.length > 1) { const it = d.outlineIterator(); for (const [title, p] of marks) it.insert({ title, uri: `#page=${p + 1}`, open: false }); }
      const r = u8(d.saveToBuffer('garbage=3,compress')); d.destroy(); return r;
    },
    async fromText({ text }) {
      const f = await font('nanum'), d = new m.PDFDocument(), W = 495, size = 11, out = [];
      for (const raw of text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n')) { let l = '', w = 0; for (const c of raw) { const cw = width(f, c, size); if (w + cw > W) { out.push(l); l = ''; w = 0; } l += c; w += cw; } out.push(l); }
      const fo = embed(d, f, text.replace(/\s/g, ' '));
      for (let i = 0; i < out.length; i += 42) d.insertPage(-1, d.addPage([0, 0, 595, 842], 0, { Font: { F: fo } }, `BT /F ${size} Tf 17.5 TL 50 780 Td ` + out.slice(i, i + 42).map(l => `${hex(f, l)} Tj T*`).join(' ') + ' ET'));
      const r = u8(d.saveToBuffer('garbage=3,compress')); d.destroy(); return r;
    },
    async stampText({ id, pages, text, pos, size, color, opacity, angle = 0, fontKey = 'nanum', under = false, margin = 28 }) { // 워터마크·쪽번호·머리글
      const s = D(id), f = await font(fontKey), N = s.doc.countPages();
      op(s, '글자 넣기', d => {
        const ref = embed(d, f, pages.map(i => fillTpl(text, i, N)).join(''));
        for (const i of pages) {
          const p = d.loadPage(i), [W, H] = bounds(p), t = fillTpl(text, i, N), w = width(f, t, size), k = key('F'), g = key('G'), I = inv(p), a = -angle * Math.PI / 180;
          let x, y; if (pos === 'center') { x = W / 2 - Math.cos(a) * w / 2 - Math.sin(a) * size * .35; y = H / 2 - Math.sin(a) * w / 2 + Math.cos(a) * size * .35; }
          else { x = pos.includes('l') ? margin : pos.includes('r') ? W - margin - w : (W - w) / 2; y = pos[0] === 't' ? margin + size * .8 : H - margin; }
          addContent(d, p, `/${g} gs ` + textAt(f, k, t, x, y, size, color, I, pos === 'center' ? a : 0), { Font: { [k]: ref }, ExtGState: { [g]: { ca: opacity ?? 1, CA: opacity ?? 1 } } }, under);
        }
      }); return info(id);
    },
    stampImage({ id, pages, bytes, opacity, scale }) {
      op(D(id), '그림 워터마크', d => { const im = new m.Image(bytes), ref = d.addImage(im); for (const i of pages) { const p = d.loadPage(i), [W, H] = bounds(p), r = Math.min(W * scale / im.getWidth(), H * scale / im.getHeight()), w = im.getWidth() * r, h = im.getHeight() * r, k = key('I'), g = key('G'); addContent(d, p, `/${g} gs ${mat(Matrix.concat([w, 0, 0, -h, (W - w) / 2, (H + h) / 2], inv(p)))} cm /${k} Do`, { XObject: { [k]: ref }, ExtGState: { [g]: { ca: opacity } } }); } }); return info(id);
    },
    async addOcr({ id, page, words }) {
      const s = D(id), f = await font('nanum');
      op(s, '글자 인식', d => { const p = d.loadPage(page), k = key('F'), I = inv(p); let c = ''; for (const w of words) { const [x0, y0, x1, y1] = w.rect, size = Math.max(1, (y1 - y0) * .9), tw = width(f, w.text, size) || 1; c += textAt(f, k, w.text, x0, y1 - size * .12, size, [0, 0, 0], I, 0, (x1 - x0) / tw, 3); if (w.gap) c += textAt(f, k, ' ', x1, y1 - size * .12, size, [0, 0, 0], I, 0, w.gap / width(f, ' ', size), 3); } addContent(d, p, c, { Font: { [k]: embed(d, f, words.map(w => w.text).join('')) } }); });
      return info(id);
    },
    bookmark({ id, title, page, remove }) {
      op(D(id), '책갈피', d => { const it = d.outlineIterator(); if (remove) { const go = (p, lv) => { for (let i = 0; i < p[lv]; i++) it.next(); if (lv < p.length - 1) { it.down(); go(p, lv + 1); } }; go(remove, 0); it.delete(); } else { while (it.item()) if (it.next() !== 0) break; it.insert({ title, uri: `#page=${page + 1}`, open: false }); } }); return info(id);
    },
    meta: ({ id }) => Object.fromEntries(['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'].map(k => [k, D(id).doc.getMetaData('info:' + k) || ''])),
    setMeta({ id, values }) { op(D(id), '문서 정보', d => { for (const k in values) d.setMetaData('info:' + k, values[k]); }); return info(id); },
    flatten({ id }) { op(D(id), '주석 굳히기', d => d.bake(true, true)); return info(id); },
    save({ id }) { return u8(D(id).doc.saveToBuffer('garbage=3,compress,encrypt=keep')); },
    saved({ id }) { D(id).dirty = false; return info(id); },
    protect({ id, user = '', owner, allow }) {
      for (const p of [user, owner]) if (!/^[\x21-\x2b\x2d-\x7e]*$/.test(p)) throw new Error('암호는 영문·숫자·기호만 쓸 수 있습니다(쉼표와 공백 제외).');
      if (!user && !owner) throw new Error('암호를 하나 이상 입력해 주세요.');
      let P = -3904 & ~0; if (allow.print) P |= 4 | 2048; if (allow.copy) P |= 16 | 512; if (allow.edit) P |= 8 | 1024; if (allow.annotate) P |= 32 | 256;
      return u8(D(id).doc.saveToBuffer(`garbage=3,compress,encrypt=aes-256,${user ? `user-password=${user},` : ''}owner-password=${owner},permissions=${P}`));
    },
    unprotect: ({ id }) => u8(D(id).doc.saveToBuffer('garbage=3,compress,encrypt=none')),
    compress({ id, dpi, quality }) {
      const d = clone(D(id)), imgs = new Map(), seen = new Set();
      const scan = (res, inch) => { if (res.isNull()) return; res.get('XObject').forEach(o => { const num = o.isIndirect() ? o.asIndirect() : 0; if (!num) return; const st = o.get('Subtype'); if (st.isNull()) return; if (st.asName() === 'Image') imgs.set(num, [o, Math.max(inch, imgs.get(num)?.[1] || 0)]); else if (st.asName() === 'Form') { const k = num + ':' + Math.ceil(inch); if (!seen.has(k)) { seen.add(k); scan(o.get('Resources'), inch); } } }); };
      for (let i = 0; i < d.countPages(); i++) { const p = d.loadPage(i); scan(p.getObject().getInheritable('Resources'), Math.max(...bounds(p)) / 72); }
      let changed = 0;
      for (const [, [o, inch]] of imgs) try {
        const bpc = o.get('BitsPerComponent'); if (o.get('ImageMask').valueOf() === true || bpc.isNumber() && bpc.asNumber() === 1 || !o.get('Decode').isNull() || !o.get('SMask', 'Matte').isNull() || o.get('Mask').isArray()) continue;
        const raw = o.readRawStream().getLength(); if (raw < 20000) continue;
        const img = d.loadImage(o); let px = img.toPixmap(); if (!px.getColorSpace()?.isRGB() || px.getAlpha()) px = px.convertToColorSpace(RGB, false);
        const w = px.getWidth(), h = px.getHeight(), k = Math.min(1, inch * dpi / Math.max(w, h));
        if (k < .95) { const nw = Math.max(1, Math.round(w * k)), nh = Math.max(1, Math.round(h * k)), q = new m.Pixmap(RGB, [0, 0, nw, nh], false); q.clear(255); const dev = new m.DrawDevice(Matrix.identity, q); dev.fillImage(new m.Image(px), [nw, 0, 0, nh, 0, 0], 1); dev.close(); px.destroy(); px = q; }
        const j = new Uint8Array(px.asJPEG(quality)); const nw = px.getWidth(), nh = px.getHeight(); px.destroy();
        if (j.length < raw * .9) { o.writeRawStream(j); o.put('Filter', d.newName('DCTDecode')); o.delete('DecodeParms'); o.put('Width', nw); o.put('Height', nh); o.put('ColorSpace', d.newName('DeviceRGB')); o.put('BitsPerComponent', 8); changed++; }
      } catch (e) { /* 처리할 수 없는 그림은 원본 유지 */ }
      const r = u8(d.saveToBuffer('garbage=4,compress,compress-images,compress-fonts')); d.destroy(); m.emptyStore(); return { bytes: r, changed };
    },
    compare({ a, b, page, dpi = 100 }) { // 두 문서의 같은 쪽을 그림으로 비교해 달라진 구역을 돌려준다
      const A = D(a), B = D(b), k = dpi / 72, pa = page < A.doc.countPages() ? draw(A, page, k) : null, pb = page < B.doc.countPages() ? draw(B, page, k) : null;
      if (!pa || !pb) { pa?.destroy(); pb?.destroy(); return { only: pa ? 'a' : 'b', boxes: [] }; }
      const x = rgba(pa), y = rgba(pb), C = 12, W = Math.min(x.w, y.w), H = Math.min(x.h, y.h), gw = Math.ceil(W / C), gh = Math.ceil(H / C), g = new Uint8Array(gw * gh);
      const L = 45, dif = (p, i, q, j) => Math.max(Math.abs(p.data[i] - q.data[j]), Math.abs(p.data[i + 1] - q.data[j + 1]), Math.abs(p.data[i + 2] - q.data[j + 2]));
      const ix = (im, px, py) => (py * im.w + px) * 4;
      const miss = (p, q, px, py) => { for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = px + i, Y = py + j; if (X >= 0 && Y >= 0 && X < W && Y < H && dif(p, ix(p, px, py), q, ix(q, X, Y)) < L) return false; } return true; };
      for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) if (dif(x, ix(x, px, py), y, ix(y, px, py)) > L && (miss(x, y, px, py) || miss(y, x, px, py))) { const c = (py / C | 0) * gw + (px / C | 0); if (g[c] < 255) g[c]++; }
      const boxes = [], vis = new Uint8Array(g.length);
      for (let i = 0; i < g.length; i++) if (g[i] > 1 && !vis[i]) { const q = [i]; vis[i] = 1; let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; while (q.length) { const c = q.pop(), cx = c % gw, cy = c / gw | 0; x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy); for (let dy = -2; dy < 3; dy++) for (let dx = -2; dx < 3; dx++) { const X = cx + dx, Y = cy + dy, j = Y * gw + X; if (X >= 0 && Y >= 0 && X < gw && Y < gh && g[j] > 1 && !vis[j]) { vis[j] = 1; q.push(j); } } } boxes.push([x0 * C / k, y0 * C / k, (x1 + 1) * C / k, (y1 + 1) * C / k]); }
      return { boxes, sizeDiff: Math.abs(x.w - y.w) > 2 || Math.abs(x.h - y.h) > 2 };
    },
  };
  return api;
}
