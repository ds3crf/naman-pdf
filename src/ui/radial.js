'use strict';
const S = [['pdf', 'PDF', 'topdf'], ['img', '그림', 'jpg'], ['word', '워드', 'word'], ['excel', '엑셀', 'excel'], ['merge', '합치기', 'merge'], ['txt', '텍스트', 'txt'], ['edit', '편집', 'edit'], ['size', '용량', 'compress']];
const C = 190, R = 182, r = 64, n = S.length, ring = document.getElementById('ring'), labs = document.getElementById('labs');
const pt = (a, d) => [C + Math.sin(a) * d, C - Math.cos(a) * d];
let html = '';
S.forEach(([k, t, ic], i) => {
  const a0 = (i - .5) / n * 2 * Math.PI + .012, a1 = (i + .5) / n * 2 * Math.PI - .012, [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R), [x2, y2] = pt(a1, r), [x3, y3] = pt(a0, r);
  html += `<path class="seg" data-i="${i}" d="M${x0} ${y0}A${R} ${R} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 0 0 ${x3} ${y3}Z"/>`;
  const [lx, ly] = pt(i / n * 2 * Math.PI, (R + r) / 2), d = document.createElement('div'); d.className = 'lab'; d.style.left = lx + 'px'; d.style.top = ly + 'px'; d.innerHTML = ICON[ic] || ''; d.append(t); labs.append(d);
});
ring.innerHTML = html + `<circle class="mid" cx="${C}" cy="${C}" r="${r - 4}"/>`;
const segs = [...ring.querySelectorAll('.seg')], mid = ring.querySelector('.mid'), L = [...labs.children];
function which(e) { const x = e.clientX - C, y = e.clientY - C, d = Math.hypot(x, y); if (d > R + 2) return -2; if (d < r) return -1; let a = Math.atan2(x, -y); if (a < 0) a += 2 * Math.PI; return Math.round(a / (2 * Math.PI) * n) % n; }
function light(i) { segs.forEach((s, k) => s.classList.toggle('on', k === i)); L.forEach((s, k) => s.classList.toggle('on', k === i)); mid.classList.toggle('on', i === -1); }
addEventListener('dragover', e => { e.preventDefault(); const i = which(e); e.dataTransfer.dropEffect = i >= 0 ? 'copy' : 'none'; light(i); });
addEventListener('dragleave', e => { if (!e.relatedTarget) light(-3); });
addEventListener('drop', e => { e.preventDefault(); const i = which(e); light(-3); radial.drop(i >= 0 ? S[i][0] : '', [...e.dataTransfer.files]); });
radial.onShow(() => { light(-3); document.body.classList.remove('show'); void document.body.offsetWidth; document.body.classList.add('show'); });
