const { app, BrowserWindow, ipcMain, dialog, protocol, shell, session, Menu, clipboard, Tray, Notification, screen, nativeImage } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), { execFile } = require('child_process'), crypto = require('crypto');
const { buildDocx, buildXlsx, buildPptx } = require('./export.src.js');
const UI = path.join(__dirname, 'ui'), WIN = process.platform === 'win32';
app.setAppUserModelId('kr.naman.pdf');
if (process.env.NP_DATA) app.setPath('userData', process.env.NP_DATA);
const CORE = global.NP_CORE || { version: app.getVersion() }, VERSION = CORE.version;
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), INSTALL_DIR = path.join(LOCAL, 'Programs', 'NamanPDF'), VERS_DIR = path.join(LOCAL, 'NamanPDF', 'versions');
const REC = () => path.join(app.getPath('userData'), 'recover');
const LOGF = () => path.join(app.getPath('userData'), 'log.txt');
function log(...a) { try { const f = LOGF(); fs.mkdirSync(path.dirname(f), { recursive: true }); if (fs.existsSync(f) && fs.statSync(f).size > 1e6) fs.renameSync(f, f + '.old'); fs.appendFileSync(f, `[${new Date().toLocaleString('ko-KR')}] v${VERSION} ${a.join(' ')}\n`); } catch {} }
process.on('uncaughtException', e => log('main', e?.stack || e)); process.on('unhandledRejection', e => log('main-promise', e?.stack || e));
// 다시 시작할 때는 이전 프로그램이 완전히 꺼질 때까지 기다린다 (기다리지 않으면 새 버전이 '시작 실패'로 잘못 기록됨)
function gotLock() { if (app.requestSingleInstanceLock()) return true; if (!process.argv.includes('--relaunched')) return false; const z = new Int32Array(new SharedArrayBuffer(4)); for (let i = 0; i < 60; i++) { Atomics.wait(z, 0, 0, 250); if (app.requestSingleInstanceLock()) return true; } return false; }
if (process.argv.includes('--uninstall')) { app.whenReady().then(uninstall); } else if (!gotLock()) { if (CORE.trial) try { fs.unlinkSync(CORE.trial); } catch {} app.exit(); }
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const MIME = { '.html': 'text/html;charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.ttf': 'font/ttf', '.gz': 'application/octet-stream', '.png': 'image/png' };
const FONTS = { nanum: ['나눔고딕', path.join(UI, 'fonts/nanum.ttf')], nanumb: ['나눔고딕 굵게', path.join(UI, 'fonts/nanumb.ttf')], myeongjo: ['나눔명조', path.join(UI, 'fonts/myeongjo.ttf')] };
if (WIN) { const f = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts'); for (const [k, n, p, i] of [['malgun', '맑은 고딕', 'malgun.ttf'], ['malgunb', '맑은 고딕 굵게', 'malgunbd.ttf'], ['gulim', '굴림', 'gulim.ttc', 0], ['dotum', '돋움', 'gulim.ttc', 2], ['batang', '바탕', 'batang.ttc', 0]]) if (fs.existsSync(path.join(f, p))) FONTS[k] = [n, path.join(f, p), i]; }
const CFG = () => path.join(app.getPath('userData'), 'settings.json');
let cfg = {}, win, ready = false, quitting = false, queue = [], jobs = [], radial, tray, hintShown = false;
const HIDDEN = process.argv.includes('--hidden');
const saveCfg = () => { fs.mkdirSync(path.dirname(CFG()), { recursive: true }); fs.writeFileSync(CFG(), JSON.stringify(cfg)); };
const OPENX = /\.(pdf|npupdate)$/i, filesIn = argv => argv.slice(1).filter(a => OPENX.test(a) && fs.existsSync(a)).map(a => path.resolve(a));
const send = () => { if (!ready) return; if (queue.length) { win.webContents.send('open-files', queue); queue = []; } for (const j of jobs.splice(0)) win.webContents.send('job', j); };
app.on('second-instance', (e, argv, cwd) => { queue.push(...argv.slice(1).filter(a => OPENX.test(a)).map(a => path.resolve(cwd, a)).filter(fs.existsSync)); if (win) { showWin(); send(); } });
const showWin = () => { if (!win) return; if (win.isDestroyed()) { log('창이 없어 다시 시작'); app.relaunch({ args: process.argv.slice(1).filter(a => !['--hidden', '--relaunched'].includes(a) && !OPENX.test(a)) }); return app.exit(0); } if (!win.isVisible()) win.show(); if (win.isMinimized()) win.restore(); win.focus(); };
const unique = p => { const x = path.parse(p); let q = p, i = 1; while (fs.existsSync(q)) q = path.join(x.dir, `${x.name} (${i++})${x.ext}`); return q; };
async function atomic(p, data) {
  const t = path.join(path.dirname(p), `~np${crypto.randomBytes(4).toString('hex')}.tmp`);
  try { await fs.promises.writeFile(t, data); await fs.promises.rename(t, p); }
  catch (e) { fs.promises.unlink(t).catch(() => {}); if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw new Error('저장할 수 없습니다. 파일이 다른 프로그램에서 열려 있거나 쓰기 권한이 없는 폴더입니다.'); if (e.code === 'ENOSPC') throw new Error('디스크 공간이 부족합니다.'); throw e; }
}
// 설치된 오피스/한글 프로그램으로 변환. 경로는 환경변수로만 넘겨 명령에 섞이지 않게 한다.
function ps(script, env, ms = 180000) {
  return new Promise((ok, no) => {
    if (!WIN) return no(new Error('이 기능은 윈도우에서만 됩니다.'));
    const s = `$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8\ntry{\n${script}\n}catch{[Console]::Error.WriteLine('NPERR:'+$_.Exception.Message);exit 1}`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(s, 'utf16le').toString('base64')], { env: { ...process.env, ...env }, timeout: ms, windowsHide: true }, (e, out, err) => e ? no(new Error(e.killed ? `변환이 ${Math.round(ms / 60000 * 10) / 10}분 안에 끝나지 않아 멈췄습니다.` : (/NPERR:(.*)/.exec(err) || [])[1] || '변환 프로그램을 실행하지 못했습니다.')) : ok());
  });
}

// ── 가상 프린터 "나만의 PDF": 윈도우 기본 'Microsoft Print To PDF' 드라이버를 고정 파일 포트로 연결하고, 그 파일이 생기면 가져와 연다 ──
const VP = { name: '나만의 PDF', dir: 'C:\\ProgramData\\NamanPDF\\print' }; VP.file = VP.dir + '\\out.pdf';
function psOut(script, ms = 30000) {
  return new Promise(ok => { if (!WIN) return ok(''); const s = `$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8\n${script}`; execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(s, 'utf16le').toString('base64')], { timeout: ms, windowsHide: true }, (e, out) => ok(String(out || '').trim())); });
}
async function vpElevated(inner) {
  const body = `$ErrorActionPreference='Stop';$d='${VP.dir}';try{New-Item -ItemType Directory -Force -Path $d|Out-Null;Remove-Item "$d\\err.txt" -EA SilentlyContinue\n${inner}\nexit 0}catch{try{$_.ToString()|Out-File "$d\\err.txt" -Encoding utf8}catch{};exit 1}`;
  try { await ps(`$c=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($env:NP_S));$p=Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',$c);if($p.ExitCode -ne 0){throw 'FAIL'}`, { NP_S: body }, 300000); }
  catch (e) { if (e.message === 'FAIL') { let m = ''; try { m = fs.readFileSync(VP.dir + '\\err.txt', 'utf8').replace(/^\uFEFF/, '').trim(); } catch {} throw new Error('윈도우가 프린터 설정을 거부했습니다.' + (m ? '\n' + m : '')); } throw new Error(/cancel|취소/i.test(e.message) ? '관리자 권한 확인 창에서 "예"를 누르지 않아 취소했습니다.' : e.message); }
}
const vpQ = s => s.replace(/'/g, "''");
const vp = {
  status: async () => WIN && (await psOut(`if(Get-Printer -Name '${vpQ(VP.name)}' -EA SilentlyContinue){'yes'}else{'no'}`)) === 'yes',
  install: () => vpElevated(`& icacls.exe $d /grant '*S-1-5-32-545:(OI)(CI)M' /T /Q|Out-Null
$f=Join-Path $d 'out.pdf';$n='${vpQ(VP.name)}';$v='Microsoft Print To PDF'
if(-not(Get-PrinterDriver -Name $v -EA SilentlyContinue)){Enable-WindowsOptionalFeature -Online -FeatureName Printing-PrintToPDFServices-Features -All -NoRestart|Out-Null}
if(Get-Printer -Name $n -EA SilentlyContinue){Remove-Printer -Name $n}
if(-not(Get-PrinterPort -Name $f -EA SilentlyContinue)){Add-PrinterPort -Name $f}
Add-Printer -Name $n -DriverName $v -PortName $f`),
  remove: () => vpElevated(`$n='${vpQ(VP.name)}';$f=Join-Path $d 'out.pdf'
if(Get-Printer -Name $n -EA SilentlyContinue){Remove-Printer -Name $n}
Start-Sleep -Milliseconds 500;if(Get-PrinterPort -Name $f -EA SilentlyContinue){Remove-PrinterPort -Name $f}`),
};
let vpLast = null, vpBusy = false, vpTitle = null;
const vpOutDir = () => path.join(app.getPath('documents'), '나만의 PDF 출력');
const stamp = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}_${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`; };
function vpTitleOf(t) { t = String(t || '').split(/\r?\n/)[0].replace(/^Microsoft Word - |^AutoCAD - /i, '').replace(/\.(dwg|dxf|xlsx?|docx?|hwpx?|pptx?)(?=\b|\s|$)/ig, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); return t; }
async function vpTick() {
  if (vpBusy) return; vpBusy = true;
  try {
    const st = await fs.promises.stat(VP.file).catch(() => null);
    if (!st || !st.size) { vpLast = null; return; }
    if (!vpLast) { vpLast = { size: st.size, m: st.mtimeMs }; if (vpTitle === null) { vpTitle = ''; psOut(`(Get-PrintJob -PrinterName '${vpQ(VP.name)}' -EA SilentlyContinue|Select-Object -First 1).DocumentName`, 8000).then(t => { if (vpTitle === '') vpTitle = t; }); } return; }
    if (st.size !== vpLast.size || st.mtimeMs !== vpLast.m) { vpLast = { size: st.size, m: st.mtimeMs }; return; }
    const fd = await fs.promises.open(VP.file, 'r'); const b = Buffer.alloc(Math.min(1024, st.size)); await fd.read(b, 0, b.length, st.size - b.length); await fd.close();
    if (!b.toString('latin1').includes('%%EOF')) return;
    fs.mkdirSync(vpOutDir(), { recursive: true });
    const dest = unique(path.join(vpOutDir(), `${vpTitleOf(vpTitle) || '출력'}_${stamp()}.pdf`));
    try { await fs.promises.rename(VP.file, dest); } catch (e) { if (e.code !== 'EXDEV') return; await fs.promises.copyFile(VP.file, dest); await fs.promises.unlink(VP.file); }
    vpLast = null; vpTitle = null; log('가상 프린터 출력 → ' + dest);
    queue.push(dest); if (win) { showWin(); send(); }
  } catch {} finally { vpBusy = false; }
}
const COM = {
  word: `$a=New-Object -ComObject Word.Application;try{$a.Visible=$false;$a.DisplayAlerts=0;$a.AutomationSecurity=3;$d=$a.Documents.Open($env:NP_IN,$false,$true);$d.ExportAsFixedFormat($env:NP_OUT,17);$d.Close($false)}finally{$a.Quit()}`,
  excel: `$a=New-Object -ComObject Excel.Application;try{$a.Visible=$false;$a.DisplayAlerts=$false;$a.AutomationSecurity=3;$d=$a.Workbooks.Open($env:NP_IN,0,$true);$d.ExportAsFixedFormat(0,$env:NP_OUT);$d.Close($false)}finally{$a.Quit()}`,
  ppt: `$a=New-Object -ComObject PowerPoint.Application;try{$a.AutomationSecurity=3;$d=$a.Presentations.Open($env:NP_IN,-1,0,0);$d.SaveAs($env:NP_OUT,32);$d.Close()}finally{if($a.Presentations.Count -eq 0){$a.Quit()}}`,
  hwp: `$a=New-Object -ComObject HWPFrame.HwpObject;try{$a.XHwpWindows.Item(0).Visible=$true;if(-not $a.Open($env:NP_IN,'','forceopen:true')){throw '한글 파일을 열지 못했습니다.'};if(-not $a.SaveAs($env:NP_OUT,'PDF','')){throw '한글에서 PDF로 저장하지 못했습니다.'}}finally{$a.Clear(1);$a.Quit()}`,
  toword: `try{$k='HKCU:\\Software\\Microsoft\\Office\\16.0\\Word\\Options';if(-not (Test-Path $k)){New-Item -Path $k|Out-Null};Set-ItemProperty -Path $k -Name DisableConvertPdfWarning -Value 1 -Type DWord}catch{};$a=New-Object -ComObject Word.Application;try{$a.Visible=$false;$a.DisplayAlerts=0;$a.AutomationSecurity=3;$d=$a.Documents.Open($env:NP_IN,$false,$true);$d.SaveAs2($env:NP_OUT,16);$d.Close($false)}finally{$a.Quit()}`,
};
const kindOf = p => /\.(docx?|rtf|odt)$/i.test(p) ? 'word' : /\.(xlsx?|xlsm|csv)$/i.test(p) ? 'excel' : /\.(pptx?)$/i.test(p) ? 'ppt' : /\.(hwpx?)$/i.test(p) ? 'hwp' : null;
const tmp = ext => path.join(os.tmpdir(), `naman-${crypto.randomBytes(6).toString('hex')}${ext}`);
const api = {
  boot: () => ({ cfg, fonts: Object.entries(FONTS).map(([k, v]) => [k, v[0]]), win: WIN, hidden: HIDDEN, version: VERSION, autoUpdate: cfg.autoUpdate !== false, installed: isInstalled(), canInstall: WIN && !isInstalled() && !process.env.NP_DATA }),
  ready: () => { ready = true; send(); if (CORE.trial) try { fs.unlinkSync(CORE.trial); } catch {} },
  set: (k, v) => { cfg[k] = v; saveCfg(); },
  vpStatus: () => vp.status(), vpInstall: async () => { await vp.install(); fs.mkdirSync(vpOutDir(), { recursive: true }); return vp.status(); }, vpRemove: async () => { await vp.remove(); return vp.status(); }, vpOpenDir: () => { fs.mkdirSync(vpOutDir(), { recursive: true }); shell.openPath(vpOutDir()); },
  pick: async o => { const r = await dialog.showOpenDialog(win, { defaultPath: cfg.lastDir, properties: ['openFile', ...(o.multi ? ['multiSelections'] : [])], filters: o.filters }); if (!r.canceled && r.filePaths[0]) { cfg.lastDir = path.dirname(r.filePaths[0]); saveCfg(); } return r.canceled ? [] : r.filePaths; },
  pickDir: async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], title: '저장할 폴더 선택' }); return r.canceled ? null : r.filePaths[0]; },
  pickSave: async o => { const r = await dialog.showSaveDialog(win, { defaultPath: path.isAbsolute(o.name) || !cfg.lastDir ? o.name : path.join(cfg.lastDir, o.name), filters: o.filters }); if (!r.canceled && r.filePath) { cfg.lastDir = path.dirname(r.filePath); saveCfg(); } return r.canceled ? null : r.filePath; },
  read: async p => { try { return await fs.promises.readFile(p); } catch (e) { throw new Error(e.code === 'ENOENT' ? '파일이 없습니다. 이동했거나 삭제된 것 같습니다.' : '파일을 읽지 못했습니다: ' + e.message); } },
  write: (p, d) => atomic(p, d),
  writeIn: async (dir, name, d) => { const p = unique(path.join(dir, path.basename(name).replace(/[<>:"/\\|?*]/g, '_'))); await atomic(p, d); return p; },
  show: p => shell.showItemInFolder(p),
  openLink: u => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u); },
  copy: t => clipboard.writeText(t),
  full: () => win.setFullScreen(!win.isFullScreen()),
  title: t => win.setTitle(t),
  quit: () => { quitting = true; for (const o of [radial, tray]) try { if (o && !o.isDestroyed()) o.destroy(); } catch {} app.quit(); setTimeout(() => app.exit(0), 4000); },
  showWin: () => showWin(),
  log: m => log('ui', String(m).slice(0, 4000)),
  recoverPut: async (id, meta, bytes) => { if (!/^[a-z0-9]+$/.test(id)) return; const d = REC(); await fs.promises.mkdir(d, { recursive: true }); await atomic(path.join(d, id + '.pdf'), bytes); await fs.promises.writeFile(path.join(d, id + '.json'), JSON.stringify({ ...meta, time: Date.now() })); },
  recoverDel: async id => { if (!/^[a-z0-9]+$/.test(id)) return; for (const x of ['.pdf', '.json']) fs.promises.unlink(path.join(REC(), id + x)).catch(() => {}); },
  recoverList: async () => { try { const d = REC(), L = []; for (const f of await fs.promises.readdir(d)) if (f.endsWith('.json')) { const id = f.slice(0, -5); if (!fs.existsSync(path.join(d, id + '.pdf'))) continue; try { L.push({ id, ...JSON.parse(await fs.promises.readFile(path.join(d, f), 'utf8')) }); } catch {} } return L; } catch { return []; } },
  recoverGet: id => /^[a-z0-9]+$/.test(id) ? fs.promises.readFile(path.join(REC(), id + '.pdf')) : null,
  openLog: () => { const f = LOGF(); if (!fs.existsSync(f)) fs.writeFileSync(f, ''); shell.showItemInFolder(f); },
  install: () => install(),
  applyUpdate: f => applyUpdate(f),
  checkUpdate: () => checkUpdate(true),
  relaunch: hidden => { app.relaunch({ args: [...process.argv.slice(1).filter(a => !['--hidden', '--relaunched'].includes(a) && !OPENX.test(a)), '--relaunched', ...(hidden ? ['--hidden'] : [])] }); },
  progress: v => win.setProgressBar(v),
  notify: (title, body, p) => { if (!Notification.isSupported()) return; const n = new Notification({ title, body, icon: path.join(__dirname, 'icon.png'), silent: true }); n.on('click', () => p ? shell.showItemInFolder(p) : showWin()); n.show(); },
  mkdirIn: async (dir, name) => { let p = path.join(dir, name.replace(/[<>:"/\\|?*]/g, '_')), i = 1; while (fs.existsSync(p)) p = path.join(dir, `${name} (${i++})`); await fs.promises.mkdir(p); return p; },
  bgGet: () => bgCfg(),
  bgSet: v => { Object.assign(cfg, v); saveCfg(); applyBg(); return bgCfg(); },
  // 한글 문서를 그린 SVG 쪽들을 Chromium으로 인쇄해 PDF로 만든다 (글자가 살아 있는 벡터 PDF)
  svgToPdf: async svgs => {
    const dir = tmp(''); await fs.promises.mkdir(dir); const sizes = [], parts = [];
    try {
      for (const [i, s] of svgs.entries()) {
        const m = /<svg\b[^>]*?\swidth="([\d.]+)(?:px)?"[^>]*?\sheight="([\d.]+)(?:px)?"/.exec(s.slice(0, 1000)), w = m ? +m[1] : 793.7, h = m ? +m[2] : 1122.5;
        let k = sizes.findIndex(z => Math.abs(z[0] - w) < .6 && Math.abs(z[1] - h) < .6); if (k < 0) { k = sizes.length; sizes.push([w, h]); }
        // 쪽마다 id가 겹치지 않게 앞에 쪽 번호를 붙이고, 글자가 진짜 글꼴로 들어가도록 그림이 아니라 본문에 넣는다
        const q = s.replace(/<\?xml[^>]*>/, '').replace(/\sid="([^"]+)"/g, ` id="p${i}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#p${i}-$1)`).replace(/(href)="#([^"]+)"/g, `$1="#p${i}-$2"`).replace(/<svg\b/, '<svg class="v"');
        parts.push(`<div class="p s${k}">${q}</div>`);
      }
      await fs.promises.writeFile(path.join(dir, 'p.html'), `<meta charset=utf8><style>*{margin:0;padding:0}html,body{background:#fff}.p{break-after:page;overflow:hidden;position:relative}.p:last-child{break-after:auto}svg.v{display:block;width:100%;height:100%}${sizes.map(([w, h], k) => `.s${k}{page:s${k};width:${w}px;height:${h - .5}px}@page s${k}{size:${w}px ${h}px;margin:0}`).join('')}@page{margin:0;size:${sizes[0][0]}px ${sizes[0][1]}px}</style>${parts.join('')}`);
      const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
      try { await w.loadFile(path.join(dir, 'p.html')); return await w.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { marginType: 'none' } }); } finally { w.destroy(); }
    } finally { fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  },
  defaults: () => shell.openExternal('ms-settings:defaultapps'),
  toPdf: async p => { const k = kindOf(p); if (!k) throw new Error('지원하지 않는 형식입니다.'); const o = tmp('.pdf'); const N = { word: 'Word', excel: 'Excel', ppt: 'PowerPoint', hwp: '한글(한컴오피스)' }[k]; try { await ps(COM[k], { NP_IN: p, NP_OUT: o }); return await fs.promises.readFile(o); } catch (e) { throw new Error(`${N}(으)로 변환하지 못했습니다. 이 PC에 ${N} 프로그램이 설치되어 있어야 합니다.\n(${e.message})`); } finally { fs.promises.unlink(o).catch(() => {}); } },
  wordFromPdf: async d => { const i = tmp('.pdf'), o = tmp('.docx'); try { await fs.promises.writeFile(i, d); await ps(COM.toword, { NP_IN: i, NP_OUT: o }, 100000); return await fs.promises.readFile(o); } finally { for (const f of [i, o]) fs.promises.unlink(f).catch(() => {}); } },
  build: (type, data) => ({ docx: buildDocx, xlsx: buildXlsx, pptx: buildPptx })[type](data),
  printers: () => win.webContents.getPrintersAsync().then(l => l.map(p => ({ name: p.name, label: p.displayName || p.name, def: !!p.isDefault }))),
  printBegin: async () => { const d = tmp(''); await fs.promises.mkdir(d); return (printDir = d); },
  printPage: (i, data, k) => fs.promises.writeFile(path.join(printDir, `${i | 0}.${k === 'svg' ? 'svg' : 'png'}`), data),
  printEnd: async o => {
    const [W, H] = { A4: [210, 297], A3: [297, 420] }[o.paper], dir = printDir;
    const html = `<meta charset=utf8><style>@page{size:${W}mm ${H}mm;margin:0}*{margin:0}.p{width:${W}mm;height:${H - .3}mm;position:relative;overflow:hidden;break-after:page}.p:last-child{break-after:auto}img{position:absolute;left:50%;top:50%}</style>` + o.pages.map(([w, h], i) => {
      const r = w > h, pw = w * 25.4 / 72, ph = h * 25.4 / 72, k = o.fit ? Math.min((W - 8) / (r ? ph : pw), (H - 8) / (r ? pw : ph)) : 1;
      return `<div class=p><img src="${i}.${o.kinds?.[i] === 'svg' ? 'svg' : 'png'}" style="width:${pw * k}mm;height:${ph * k}mm;transform:translate(-50%,-50%)${r ? ' rotate(90deg)' : ''}"></div>`;
    }).join('');
    await fs.promises.writeFile(path.join(dir, 'p.html'), html);
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
    try {
      await w.loadFile(path.join(dir, 'p.html'));
      if (o.toPdf) return await w.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
      await new Promise((ok, no) => w.webContents.print({ silent: true, deviceName: o.printer, copies: o.copies, color: o.color, duplexMode: o.duplex, pageSize: o.paper, margins: { marginType: 'none' }, printBackground: true }, (s, why) => s ? ok() : no(new Error('인쇄하지 못했습니다: ' + why))));
    } finally { w.destroy(); fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  },
};
let printDir;
ipcMain.handle('api', async (e, fn, ...a) => { if (e.sender !== win?.webContents || !Object.hasOwn(api, fn)) return { err: '허용되지 않은 요청' }; try { return { ok: await api[fn](...a) }; } catch (x) { return { err: x.message }; } });
app.whenReady().then(() => {
  if (process.argv.includes('--uninstall')) return;
  try { cfg = JSON.parse(fs.readFileSync(CFG(), 'utf8')); } catch {}
  Menu.setApplicationMenu(null);
  protocol.handle('app', async q => {
    const u = new URL(q.url); let p;
    if (u.pathname.startsWith('/font/')) { const f = FONTS[u.pathname.slice(6)]; if (!f) return new Response('', { status: 404 }); return new Response(await fs.promises.readFile(f[1]), { headers: { 'content-type': 'font/ttf', 'x-index': String(f[2] || 0) } }); }
    p = path.normalize(path.join(UI, decodeURIComponent(u.pathname))); if (!p.startsWith(UI + path.sep)) return new Response('', { status: 403 });
    try { return new Response(await fs.promises.readFile(p), { headers: { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' } }); } catch { return new Response('', { status: 404 }); }
  });
  // 프로그램이 인터넷에 접속하지 못하도록 막는다
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) => cb({ cancel: true }));
  session.defaultSession.setSpellCheckerEnabled(false);
  queue = filesIn(process.argv);
  win = new BrowserWindow({ width: 1360, height: 880, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#e9eaec', title: '나만의 PDF', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false } });
  win.once('ready-to-show', () => { if (HIDDEN) return; if (cfg.max !== false && !process.env.NP_DATA) win.maximize(); win.show(); });
  win.on('close', e => {
    if (win.isVisible()) cfg.max = win.isMaximized(); try { saveCfg(); } catch {}
    if (quitting || !ready) return; e.preventDefault();
    if (bgCfg().bg && tray) { win.hide(); if (!hintShown && !cfg.bgHint) { hintShown = true; cfg.bgHint = 1; saveCfg(); api.notify('나만의 PDF가 계속 실행 중입니다', '끌다가 Q 변환 메뉴를 쓰려고 알림 영역(시계 옆)에 남아 있습니다. 완전히 끄려면 아이콘을 우클릭하고 [종료]를 누르세요.'); } }
    else win.webContents.send('closing');
  });
  win.webContents.on('will-navigate', e => e.preventDefault()); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => { if (!quitting) log('창이 예기치 않게 닫힘'); setTimeout(() => app.exit(0), 3000); });
  win.webContents.on('render-process-gone', (e, d) => { log('화면 프로세스 종료: ' + (d && d.reason)); quitting = true; dialog.showErrorBox('나만의 PDF', '프로그램에 문제가 생겨 종료합니다. 다시 실행해 주세요.'); app.quit(); });
  win.loadURL('app://app/index.html');
  startBg(); startAutoUpdate();
  if (process.env.NP_RADIAL_TEST) setTimeout(() => showRadial({ x: 500, y: 400 }), 1500);
});
// ── 알림 영역 · 끌다가 Q 변환 메뉴 ──
const bgCfg = () => ({ qmenu: WIN && cfg.qmenu !== false, auto: WIN && cfg.auto !== false, bg: WIN && cfg.bg !== false, win: WIN });
function applyBg() {
  const b = bgCfg();
  if (WIN && !process.env.NP_DATA) try { app.setLoginItemSettings({ openAtLogin: b.auto, path: process.execPath, args: ['--hidden'] }); } catch {}
  if (b.qmenu) startWatch(); else stopWatch();
  tray?.setContextMenu(trayMenu());
}
function trayMenu() {
  const b = bgCfg(), set = k => i => api.bgSet({ [k]: i.checked });
  return Menu.buildFromTemplate([{ label: '나만의 PDF 열기', click: showWin }, { type: 'separator' }, { label: '끌다가 Q 변환 메뉴 사용', type: 'checkbox', checked: b.qmenu, click: set('qmenu') }, { label: 'Windows를 켤 때 자동 실행', type: 'checkbox', checked: b.auto, click: set('auto') }, { label: '창을 닫아도 알림 영역에서 실행', type: 'checkbox', checked: b.bg, click: set('bg') }, { type: 'separator' }, { label: '종료', click: () => { if (!win || win.isDestroyed()) return app.exit(0); showWin(); win.webContents.send('closing'); } }]);
}
// 업데이트로 아이콘이 바뀌면 바로가기·PDF 연결 아이콘도 새 그림으로 바꾼다
async function refreshIcon() {
  if (!isInstalled()) return; const src = path.join(__dirname, 'icon.ico'), dst = path.join(LOCAL, 'NamanPDF', 'icon.ico');
  try { const a = await fs.promises.readFile(src); let b = null; try { b = await fs.promises.readFile(dst); } catch {} if (b && a.equals(b)) return; await fs.promises.mkdir(path.dirname(dst), { recursive: true }); await fs.promises.writeFile(dst, a);
    for (const l of LNK()) if (fs.existsSync(l)) try { shell.writeShortcutLink(l, 'update', { icon: dst, iconIndex: 0 }); } catch {}
    await regAdd('HKCU\\Software\\Classes\\NamanPDF.Document\\DefaultIcon', null, `"${dst}",0`); await regAdd('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NamanPDF', 'DisplayIcon', `"${dst}",0`);
    try { require('koffi').load('shell32.dll').func('void __stdcall SHChangeNotify(long id, uint32_t flags, void *a, void *b)')(0x08000000, 0, null, null); } catch {}
  } catch (e) { log('icon', e.message); }
}
function startBg() {
  if (WIN) refreshIcon();
  if (WIN) setInterval(vpTick, 1200);
  if (WIN) try { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 })); tray.setToolTip('나만의 PDF'); tray.on('click', showWin); } catch { tray = null; }
  if (cfg.qmenu == null && WIN) { cfg.qmenu = cfg.auto = cfg.bg = true; saveCfg(); }
  applyBg();
}
let U32, watch, dd = { down: false };
function user32() {
  if (U32 !== undefined) return U32;
  try {
    const k = require('koffi'), u = k.load('user32.dll'), P = k.struct('NP_POINT', { x: 'long', y: 'long' });
    U32 = { key: u.func('short __stdcall GetAsyncKeyState(int vk)'), pos: u.func('bool __stdcall GetCursorPos(_Out_ NP_POINT *p)'), from: u.func('void * __stdcall WindowFromPoint(NP_POINT p)'), root: u.func('void * __stdcall GetAncestor(void *h, uint32_t flags)'), cls: u.func('int __stdcall GetClassNameW(void *h, _Out_ uint8_t *buf, int n)') };
  } catch (e) { U32 = null; }
  return U32;
}
const EXPLORER = new Set(['CabinetWClass', 'ExploreWClass', 'Progman', 'WorkerW']);
function rootClass(u, p) { try { const h = u.from(p); if (!h) return ''; const r = u.root(h, 2) || h, b = Buffer.alloc(512), n = u.cls(r, b, 256); return b.toString('utf16le', 0, n * 2); } catch { return ''; } }
// 탐색기·바탕화면에서 파일을 끄는 동안 Q를 누르면 커서 자리에 변환 메뉴를 띄운다 (키를 가로채지 않고 상태만 살핀다)
function tickWatch() {
  const u = user32(); if (!u) return stopWatch();
  const down = !!(u.key(0x01) & 0x8000), p = {}; u.pos(p);
  if (down && !dd.down) dd = { down: true, x: p.x, y: p.y, ok: EXPLORER.has(rootClass(u, p)), drag: false, shown: false };
  else if (down) {
    if (!dd.drag && (p.x - dd.x) ** 2 + (p.y - dd.y) ** 2 > 64) dd.drag = true;
    if (dd.drag && dd.ok && !dd.shown && u.key(0x51) & 0x8000) { dd.shown = true; showRadial(p); }
  } else if (dd.down) { dd.down = false; if (dd.shown) setTimeout(() => { if (!dd.down) radial?.hide(); }, 700); }
}
function startWatch() { if (!WIN || watch || !user32()) return; makeRadial(); watch = setInterval(tickWatch, 25); }
function stopWatch() { clearInterval(watch); watch = null; radial?.hide(); }
function makeRadial() {
  if (radial) return;
  radial = new BrowserWindow({ width: 380, height: 380, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, alwaysOnTop: true, skipTaskbar: true, focusable: false, hasShadow: false, backgroundColor: '#00000000', webPreferences: { preload: path.join(__dirname, 'radial-preload.js'), contextIsolation: true, sandbox: true } });
  radial.setAlwaysOnTop(true, 'screen-saver'); radial.webContents.on('will-navigate', e => e.preventDefault());
  radial.loadURL('app://app/radial.html');
}
function showRadial(p) {
  makeRadial(); const d = WIN ? screen.screenToDipPoint(p) : p, s = 380;
  radial.setBounds({ x: Math.round(d.x - s / 2), y: Math.round(d.y - s / 2), width: s, height: s }); radial.webContents.send('radial-show'); radial.showInactive();
}
ipcMain.on('radial', (e, action, paths) => {
  if (e.sender !== radial?.webContents) return; radial.hide();
  if (!action) return;
  if (!Array.isArray(paths) || !paths.length) return api.notify('변환하지 못했습니다', '끌어 온 파일의 위치를 읽지 못했습니다. 탐색기나 바탕화면의 파일을 끌어 주세요.');
  const files = paths.filter(p => typeof p === 'string' && p && fs.existsSync(p) && fs.statSync(p).isFile());
  if (!files.length) return api.notify('변환할 수 없습니다', '폴더는 변환할 수 없습니다. 파일을 끌어 주세요.');
  if (action === 'edit') showWin();
  jobs.push({ action, paths: files }); send();
});
app.on('window-all-closed', () => app.quit());

// ── 설치 · 제거 · 업데이트 ──
const regAdd = (key, name, data, type = 'REG_SZ') => new Promise(ok => execFile('reg.exe', ['add', key, ...(name == null ? ['/ve'] : ['/v', name]), '/t', type, '/d', data, '/f'], { windowsHide: true }, () => ok()));
const regDel = (key, name) => new Promise(ok => execFile('reg.exe', ['delete', key, ...(name ? ['/v', name] : []), '/f'], { windowsHide: true }, () => ok()));
const appDir = () => path.dirname(process.execPath);
const isInstalled = () => WIN && path.resolve(appDir()).toLowerCase() === path.resolve(INSTALL_DIR).toLowerCase();
const LNK = () => [path.join(app.getPath('desktop'), '나만의 PDF.lnk'), path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', '나만의 PDF.lnk')];
// 파일을 바이트로 복사해 '인터넷에서 받은 파일' 표시가 따라오지 않게 한다 (설치 후 실행 경고 없음)
async function copyDir(a, b) { await fs.promises.mkdir(b, { recursive: true }); for (const e of await fs.promises.readdir(a, { withFileTypes: true })) { const x = path.join(a, e.name), y = path.join(b, e.name); if (e.isDirectory()) await copyDir(x, y); else if (e.isFile()) await fs.promises.writeFile(y, await fs.promises.readFile(x)); } }
async function register(exe) {
  const C = 'HKCU\\Software\\Classes', U = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NamanPDF';
  await regAdd(`${C}\\NamanPDF.Document`, null, 'PDF 문서'); await regAdd(`${C}\\NamanPDF.Document\\DefaultIcon`, null, `"${exe}",0`); await regAdd(`${C}\\NamanPDF.Document\\shell\\open\\command`, null, `"${exe}" "%1"`);
  await regAdd(`${C}\\.pdf\\OpenWithProgids`, 'NamanPDF.Document', '');
  await regAdd(`${C}\\.npupdate`, null, 'NamanPDF.Update'); await regAdd(`${C}\\NamanPDF.Update`, null, '나만의 PDF 업데이트 파일'); await regAdd(`${C}\\NamanPDF.Update\\DefaultIcon`, null, `"${exe}",0`); await regAdd(`${C}\\NamanPDF.Update\\shell\\open\\command`, null, `"${exe}" "%1"`);
  await regAdd('HKCU\\Software\\NamanPDF\\Capabilities', 'ApplicationName', '나만의 PDF'); await regAdd('HKCU\\Software\\NamanPDF\\Capabilities', 'ApplicationDescription', '광고 없는 PDF 프로그램'); await regAdd('HKCU\\Software\\NamanPDF\\Capabilities\\FileAssociations', '.pdf', 'NamanPDF.Document'); await regAdd('HKCU\\Software\\RegisteredApplications', 'NamanPDF', 'Software\\NamanPDF\\Capabilities');
  await regAdd(U, 'DisplayName', '나만의 PDF'); await regAdd(U, 'DisplayVersion', VERSION); await regAdd(U, 'DisplayIcon', `"${exe}",0`); await regAdd(U, 'Publisher', '개인 제작'); await regAdd(U, 'InstallLocation', path.dirname(exe)); await regAdd(U, 'UninstallString', `"${exe}" --uninstall`); await regAdd(U, 'NoModify', '1', 'REG_DWORD'); await regAdd(U, 'NoRepair', '1', 'REG_DWORD');
  try { const k = require('koffi'); k.load('shell32.dll').func('void __stdcall SHChangeNotify(long id, uint32_t flags, void *a, void *b)')(0x08000000, 0, null, null); } catch {}
}
async function install() {
  if (!WIN) throw new Error('윈도우에서만 설치할 수 있습니다.');
  if (isInstalled()) return INSTALL_DIR;
  const exe = path.join(INSTALL_DIR, path.basename(process.execPath));
  try { await fs.promises.rm(INSTALL_DIR, { recursive: true, force: true }); } catch { throw new Error('이전에 설치한 나만의 PDF가 실행 중입니다. 알림 영역에서 종료한 뒤 다시 해 주세요.'); }
  await copyDir(appDir(), INSTALL_DIR);
  for (const l of LNK()) try { fs.mkdirSync(path.dirname(l), { recursive: true }); shell.writeShortcutLink(l, 'create', { target: exe, icon: exe, iconIndex: 0, description: '광고 없는 PDF 프로그램' }); } catch {}
  await register(exe); log('installed to', INSTALL_DIR);
  app.relaunch({ execPath: exe, args: ['--relaunched'] }); return INSTALL_DIR;
}
async function uninstall() {
  const r = dialog.showMessageBoxSync({ type: 'question', buttons: ['취소', '제거'], defaultId: 1, cancelId: 0, title: '나만의 PDF 제거', message: '나만의 PDF를 이 PC에서 지울까요?', detail: '만든 PDF 파일은 지워지지 않습니다.' });
  if (r !== 1) return app.exit(0);
  try { app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: ['--hidden'] }); } catch {}
  try { if (await vp.status()) await vp.remove(); } catch {}
  for (const l of LNK()) try { fs.unlinkSync(l); } catch {}
  const C = 'HKCU\\Software\\Classes';
  for (const k of [`${C}\\NamanPDF.Document`, `${C}\\NamanPDF.Update`, `${C}\\.npupdate`, 'HKCU\\Software\\NamanPDF', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NamanPDF']) await regDel(k);
  await regDel(`${C}\\.pdf\\OpenWithProgids`, 'NamanPDF.Document'); await regDel('HKCU\\Software\\RegisteredApplications', 'NamanPDF');
  const dirs = [appDir(), path.join(LOCAL, 'NamanPDF')].filter(d => d.toLowerCase().includes('namanpdf'));
  require('child_process').spawn('cmd.exe', ['/d', '/c', `ping -n 3 127.0.0.1 >nul & ${dirs.map(d => `rmdir /s /q "${d}"`).join(' & ')}`], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  dialog.showMessageBoxSync({ type: 'info', buttons: ['확인'], title: '나만의 PDF', message: '제거했습니다.' }); app.exit(0);
}
const vcmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
async function applyUpdate(file) {
  const JSZip = require('jszip'); let z;
  try { z = await JSZip.loadAsync(await fs.promises.readFile(file)); } catch { throw new Error('업데이트 파일이 아니거나 손상되었습니다.'); }
  let meta; try { meta = JSON.parse(await z.file('version.json').async('string')); } catch { throw new Error('나만의 PDF 업데이트 파일이 아닙니다.'); }
  if (meta.name !== 'naman-pdf' || !/^\d+\.\d+\.\d+$/.test(meta.version) || !z.file('main.js') || !z.file('ui/index.html')) throw new Error('나만의 PDF 업데이트 파일이 아닙니다.');
  if (vcmp(meta.version, VERSION) <= 0) throw new Error(`이미 같거나 더 새 버전(${VERSION})을 쓰고 있습니다.`);
  const dest = path.join(VERS_DIR, meta.version), tmpd = dest + '.tmp';
  await fs.promises.rm(tmpd, { recursive: true, force: true });
  for (const [n, f] of Object.entries(z.files)) {
    const out = path.resolve(tmpd, n); if (!out.startsWith(path.resolve(tmpd) + path.sep)) throw new Error('업데이트 파일 안에 잘못된 경로가 있습니다.');
    if (f.dir) { await fs.promises.mkdir(out, { recursive: true }); continue; }
    await fs.promises.mkdir(path.dirname(out), { recursive: true }); await fs.promises.writeFile(out, await f.async('nodebuffer'));
  }
  await fs.promises.rm(dest, { recursive: true, force: true }); await fs.promises.rename(tmpd, dest);
  try { for (const d of await fs.promises.readdir(VERS_DIR)) if (d !== meta.version && d !== VERSION && !d.endsWith('.json')) await fs.promises.rm(path.join(VERS_DIR, d), { recursive: true, force: true }); } catch {}
  log('update staged', meta.version); return meta.version;
}

// ── 자동 업데이트: GitHub 릴리스에서 최신 버전을 받아 전자서명을 확인한 뒤 다음 실행 때 적용 ──
const UPDATE_URL = process.env.NP_UPDATE_URL || 'https://raw.githubusercontent.com/ds3crf/naman-pdf/updates/latest.json';
const UPDATE_KEY = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAQcg32rz5b4ZiFPNdAd2p8ChyZERMgr0hkb0Oswp9ocQ=\n-----END PUBLIC KEY-----\n';
let upd = { state: 'idle', staged: null, checking: null };
const upSession = () => session.fromPartition('naman-updater', { cache: false });
async function fetchT(url, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await upSession().fetch(url, { signal: c.signal, cache: 'no-store', headers: { 'User-Agent': 'NamanPDF/' + VERSION } }); if (!r.ok) throw new Error(r.status === 404 ? '아직 올라온 업데이트가 없습니다.' : `업데이트 서버 응답 ${r.status}`); return r; } catch (e) { throw new Error(e.name === 'AbortError' ? '업데이트 서버에 연결하지 못했습니다(시간 초과).' : /net::|fetch failed/i.test(e.message) ? '인터넷에 연결되어 있지 않거나 업데이트 서버에 접속할 수 없습니다.' : e.message); } finally { clearTimeout(t); } }
function checkUpdate(manual) {
  if (upd.checking) return upd.checking;
  upd.checking = (async () => {
    try {
      const m = await (await fetchT(UPDATE_URL + '?t=' + Date.now(), 15000)).json();
      if (m.name !== 'naman-pdf' || !/^\d+\.\d+\.\d+$/.test(m.version) || !/^[0-9a-f]{64}$/.test(m.sha256) || !m.sig || !(/^https:\/\/(raw\.githubusercontent\.com\/ds3crf\/naman-pdf\/updates\/|github\.com\/ds3crf\/naman-pdf\/releases\/download\/)/.test(m.url) || process.env.NP_UPDATE_URL && m.url.startsWith('http://127.0.0.1'))) throw new Error('업데이트 정보가 올바르지 않습니다.');
      if (vcmp(m.version, VERSION) <= 0) return { latest: true, version: VERSION };
      if (upd.staged === m.version) return { staged: m.version };
      const ok = crypto.verify(null, Buffer.from(`naman-pdf\n${m.version}\n${m.sha256}`), UPDATE_KEY, Buffer.from(m.sig, 'base64'));
      if (!ok) throw new Error('업데이트 파일의 전자서명이 맞지 않아 받지 않았습니다.');
      const b = Buffer.from(await (await fetchT(m.url, 600000)).arrayBuffer());
      if (crypto.createHash('sha256').update(b).digest('hex') !== m.sha256) throw new Error('받은 업데이트 파일이 손상되었습니다. 나중에 다시 시도합니다.');
      await fs.promises.mkdir(VERS_DIR, { recursive: true }); const f = path.join(VERS_DIR, 'download.npupdate'); await fs.promises.writeFile(f, b);
      try { await applyUpdate(f); } finally { fs.promises.unlink(f).catch(() => {}); }
      upd.staged = m.version; log('auto update staged', m.version);
      if (ready) win.webContents.send('update-ready', { version: m.version, notes: String(m.notes || '').slice(0, 400) });
      return { staged: m.version };
    } catch (e) { log('update check', e.message); if (manual) throw e; return { error: e.message }; }
    finally { upd.checking = null; }
  })();
  return upd.checking;
}
function startAutoUpdate() { if (process.env.NP_DATA && !process.env.NP_UPDATE_URL || cfg.autoUpdate === false) return; setTimeout(() => checkUpdate(false), 20000); setInterval(() => { if (cfg.autoUpdate !== false) checkUpdate(false); }, 6 * 3600e3); }
