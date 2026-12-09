// 나만의 PDF 시작 파일: 설치된 업데이트 가운데 가장 새 버전을 골라 실행한다.
// 새 버전이 한 번 시작에 실패하면 다음부터 건너뛰고 기본 버전으로 돌아간다.
const fs = require('fs'), path = require('path'), os = require('os');
const own = path.join(__dirname, 'core'), root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'NamanPDF', 'versions');
const ver = d => { try { const v = JSON.parse(fs.readFileSync(path.join(d, 'version.json'), 'utf8')); return v.name === 'naman-pdf' && v.version; } catch { return null; } };
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
let best = own, bv = ver(own) || '0.0.0', trial = null;
if (!process.argv.includes('--safe')) try {
  const badf = path.join(root, 'bad.json'); let bad = []; try { bad = JSON.parse(fs.readFileSync(badf, 'utf8')); } catch {}
  for (const d of fs.readdirSync(root)) {
    const p = path.join(root, d), v = ver(p); if (!v || bad.includes(v) || cmp(v, bv) <= 0 || !fs.existsSync(path.join(p, 'main.js'))) continue;
    const t = path.join(root, `trying-${v}`); if (fs.existsSync(t)) { bad.push(v); fs.writeFileSync(badf, JSON.stringify(bad)); fs.unlinkSync(t); continue; }
    best = p; bv = v;
  }
  if (best !== own) { trial = path.join(root, `trying-${bv}`); fs.writeFileSync(trial, ''); }
} catch {}
global.NP_CORE = { dir: best, version: bv, trial };
try { require(path.join(best, 'main.js')); }
catch (e) {
  if (best === own) throw e;
  // 새 버전이 시작하자마자 오류가 나면 표시해 두고 기본 버전으로 연다
  try { const badf = path.join(root, 'bad.json'); let bad = []; try { bad = JSON.parse(fs.readFileSync(badf, 'utf8')); } catch {} bad.push(bv); fs.writeFileSync(badf, JSON.stringify(bad)); if (trial) fs.unlinkSync(trial); } catch {}
  global.NP_CORE = { dir: own, version: ver(own) || '0.0.0', trial: null };
  require(path.join(own, 'main.js'));
}
