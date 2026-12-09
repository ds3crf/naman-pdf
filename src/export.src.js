const D = require('docx'), X = require('exceljs'), P = require('pptxgenjs');
const hex = c => (c || [0, 0, 0]).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const FONT = '맑은 고딕', safe = s => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
// 줄들을 문단으로 다시 묶는다: 같은 블록·같은 왼쪽·좁은 줄 간격이면 이어 붙임
function paragraphs(items, W) {
  const out = [];
  for (const it of items) {
    const p = out.at(-1);
    if (it.type === 'line' && it.cells.length === 1 && p?.type === 'para' && p.block === it.block && Math.abs(p.x - it.x) < it.size * 1.6 && it.y - p.last.y < it.size * 2 && Math.abs(p.size - it.size) < .6) {
      const e = p.text, wrapGap = p.right - p.last.r; p.text = e + (wrapGap > it.size * .5 && /[가-힣]$/.test(e) ? ' ' : /[가-힣]$/.test(e) && /^[가-힣]/.test(it.cells[0].text) ? '' : ' ') + it.cells[0].text; p.last = it; p.right = Math.max(p.right, it.r);
    } else if (it.type === 'line' && it.cells.length === 1) out.push({ type: 'para', block: it.block, x: it.x, y: it.y, size: it.size, bold: it.bold, color: it.color, text: it.cells[0].text, last: it, first: it, right: it.r });
    else out.push(it);
  }
  for (const p of out) if (p.type === 'para') { const c = (p.x + p.right) / 2; p.align = p.first === p.last && Math.abs(c - W / 2) < W * .03 && p.x > W * .2 ? 'center' : p.first === p.last && p.x > W / 2 && W - p.right < W * .15 ? 'right' : 'left'; }
  return out;
}
exports.buildDocx = async pages => {
  const sections = pages.map(({ size, items }) => {
    const W = size[0], left = Math.min(72, ...items.filter(i => i.type === 'line').map(i => i.x)), kids = [], tw = pt => Math.round(pt * 20), run = (t, it) => new D.TextRun({ text: safe(t), size: Math.max(2, Math.round(it.size * 2)), bold: it.bold, color: hex(it.color), font: FONT });
    for (const it of paragraphs(items, W)) {
      if (it.type === 'table') {
        const cw = it.widths.map(tw), cover = new Set(), span = {};
        for (const [r0, c0, r1, c1] of it.merges || []) { span[r0 + ',' + c0] = [r1 - r0 + 1, c1 - c0 + 1]; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (r !== r0 || c !== c0) cover.add(r + ',' + c); }
        // 아래로 합친 칸은 라이브러리가 이어 붙이므로 맨 윗칸만 넣는다
        const rows = it.rows.map((row, r) => new D.TableRow({ height: it.heights ? { value: tw(it.heights[r]), rule: D.HeightRule.ATLEAST } : undefined, children: row.flatMap((c, i) => { if (cover.has(r + ',' + i)) return []; const sp = span[r + ',' + i] || [1, 1]; return [new D.TableCell({ columnSpan: sp[1] > 1 ? sp[1] : undefined, rowSpan: sp[0] > 1 ? sp[0] : undefined, verticalAlign: D.VerticalAlign.CENTER, width: { size: cw.slice(i, i + sp[1]).reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, margins: { left: 60, right: 60 }, children: (c || '').split('\n').map(t => new D.Paragraph({ children: [new D.TextRun({ text: safe(t), size: 18, font: FONT })] })) })]; }) }));
        kids.push(new D.Table({ columnWidths: cw, width: { size: cw.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, rows }), new D.Paragraph({ children: [] }));
      } else if (it.type === 'image') {
        const k = Math.min(1, (W - left - 30) / it.w);
        kids.push(new D.Paragraph({ indent: { left: Math.max(0, tw(it.x - left)) }, children: [new D.ImageRun({ type: 'jpg', data: Buffer.from(it.png), transformation: { width: Math.round(it.w * k * 96 / 72), height: Math.round(it.h * k * 96 / 72) } })] }));
      } else if (it.type === 'para') kids.push(new D.Paragraph({ spacing: { after: 80 }, alignment: { center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, left: D.AlignmentType.LEFT }[it.align], indent: it.align === 'left' ? { left: Math.max(0, tw(it.x - left)) } : undefined, children: [run(it.text, it)] }));
      else kids.push(new D.Paragraph({ spacing: { after: 60 }, indent: { left: Math.max(0, tw(it.x - left)) }, tabStops: it.cells.slice(1).map(c => ({ type: D.TabStopType.LEFT, position: Math.max(1, tw(c.x - left)) })), children: it.cells.flatMap((c, i) => [...(i ? [new D.TextRun({ children: [new D.Tab()] })] : []), run(c.text, it)]) }));
    }
    if (!kids.length) kids.push(new D.Paragraph({ children: [] }));
    const m = tw(Math.max(20, left));
    return { properties: { page: { size: { width: tw(Math.min(...size)), height: tw(Math.max(...size)), orientation: size[0] > size[1] ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { left: m, right: 600, top: 800, bottom: 600 } } }, children: kids };
  });
  return D.Packer.toBuffer(new D.Document({ sections }));
};
exports.buildXlsx = async pages => {
  const wb = new X.Workbook();
  const val = s => { const t = s.trim(); return /^-?(0|[1-9]\d{0,2}(,\d{3})*|[1-9]\d{0,14})(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : safe(s); };
  pages.forEach(({ items }, n) => {
    const ws = wb.addWorksheet(`${n + 1}쪽`); let r = 1; const loose = [];
    const flush = () => { // 괘선 없는 표: 시작 위치가 비슷한 글끼리 같은 열
      if (!loose.length) return; const xs = []; if (loose.some(l => l.cells.length > 1)) for (const x of loose.flatMap(l => l.cells.map(c => c.x)).sort((a, b) => a - b)) if (!xs.length || x - xs.at(-1) > 18) xs.push(x);
      for (const l of loose) { l.cells.forEach(c => { let k = 1; if (xs.length) k = xs.findLastIndex(x => x <= c.x + .01) + 1; while (ws.getCell(r, k).value != null) k++; ws.getCell(r, k).value = val(c.text); }); r++; } loose.length = 0;
    };
    for (const it of items) {
      if (it.type === 'line') { loose.push(it); continue; } flush();
      if (it.type === 'image') { try { const im = wb.addImage({ buffer: Buffer.from(it.png), extension: 'jpeg' }); ws.addImage(im, { tl: { col: 0, row: r - 1 }, ext: { width: it.w * 96 / 72, height: it.h * 96 / 72 } }); r += Math.ceil(it.h / 15) + 1; } catch {} continue; }
      const s = { style: 'thin', color: { argb: 'FF999999' } };
      const r0 = r; it.rows.forEach((row, k) => { if (it.heights) ws.getRow(r + k).height = Math.max(15, Math.min(400, it.heights[k])); });
      for (const row of it.rows) { row.forEach((c, i) => { const q = ws.getCell(r, i + 1), v = val(c); if (c) q.value = v; if (typeof v === 'number' && c) q.numFmt = /\./.test(c) ? '#,##0.' + '0'.repeat(c.trim().split('.')[1].length) : /,/.test(c) ? '#,##0' : '0'; q.border = { top: s, left: s, right: s, bottom: s }; q.alignment = { wrapText: /\n/.test(c), vertical: 'middle' }; }); r++; }
      for (const [a, b, c, d] of it.merges || []) try { ws.mergeCells(r0 + a, b + 1, r0 + c, d + 1); } catch {}
      it.widths.forEach((w, i) => { const c = ws.getColumn(i + 1); c.width = Math.min(60, Math.max(c.width || 9, w / 5.5)); }); r++;
    } flush();
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
};
exports.buildPptx = async pages => {
  const p = new P(), [w, h] = pages[0].size.map(v => v / 72), k0 = Math.min(1, 55 / Math.max(w, h)); p.defineLayout({ name: 'N', width: w * k0, height: h * k0 }); p.layout = 'N';
  for (const g of pages) {
    const s = p.addSlide(), k = Math.min(w * 72 / g.size[0], h * 72 / g.size[1]) * k0 / 72;
    s.addImage({ data: 'image/png;base64,' + Buffer.from(g.bg).toString('base64'), x: 0, y: 0, w: g.size[0] * k, h: g.size[1] * k });
    for (const l of g.lines) if (Math.abs(l.dir[1]) < .1) s.addText(safe(l.text), { x: l.bbox[0] * k, y: l.bbox[1] * k, w: (l.bbox[2] - l.bbox[0]) * k * 1.08 + .05, h: (l.bbox[3] - l.bbox[1]) * k, margin: 0, fontSize: Math.max(1, Math.round(l.size * k * 72 * 10) / 10), color: hex(l.color), bold: l.bold, fontFace: FONT, wrap: false, valign: 'middle' });
  }
  return p.write({ outputType: 'nodebuffer' });
};
