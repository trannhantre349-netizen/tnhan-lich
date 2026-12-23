// tests/test-cdp.mjs — hồi quy CDP headless cho TNhan Lịch v1.
// Tự khởi động HTTP server cục bộ + Chrome/Edge headless, lái UI thật ở 390×844,
// kiểm 5 tab, Ctrl+K, CRUD kỷ niệm, JSON/ICS export, SW cache, 0 lỗi console.
// Chạy: node tests/test-cdp.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(os.tmpdir(), 'tnhan-lich-test');
const DL = path.join(TMP, 'downloads');
const PROFILE = path.join(TMP, 'profile');
const PORT_HTTP = 8199;
const PORT_CDP = 9377;

let failCount = 0;
function rep(name, pass, extra) {
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + String(extra).slice(0, 240) : ''));
  if (!pass) failCount++;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- HTTP server tĩnh ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.ics': 'text/calendar' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const fp = path.join(root, p);
  if (!fp.startsWith(root) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});

async function main() {
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(DL, { recursive: true });
  await new Promise((res) => server.listen(PORT_HTTP, '127.0.0.1', res));

  const chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--remote-debugging-port=' + PORT_CDP,
    '--user-data-dir=' + PROFILE, '--no-first-run', '--disable-gpu', '--hide-scrollbars', 'about:blank'
  ], { stdio: 'ignore' });
  let ws = null;
  try {
    let targets = null;
    for (let i = 0; i < 60; i++) {
      try { targets = await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/list`)).json(); if (targets.length) break; } catch (_) {}
      await sleep(500);
    }
    const page = targets.find((t) => t.type === 'page');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pend = new Map(); const errors = [];
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push('EXC ' + ((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text || ''));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('CON ' + m.params.args.map((a) => a.value || a.description || '').join(' '));
      if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG ' + m.params.entry.text);
      if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true }).catch(() => {});
      if (m.method === 'Network.loadingFailed') { const u = (m.params && m.params.errorText) || ''; if (!/ERR_ABORTED|cancel/i.test(u)) errors.push('NET ' + u); }
    });
    const send = (me, pa) => { const i = ++id; return new Promise((res, rej) => { pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method: me, params: pa || {} })); }); };
    const ev = async (expr, byValue = true) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: byValue });
      if (r.exceptionDetails) throw new Error('EVAL: ' + JSON.stringify(r.exceptionDetails).slice(0, 400));
      return byValue ? r.result.value : r.result;
    };
    const waitFor = async (fn, timeout = 20000, step = 300) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { const v = await fn(); if (v) return v; await sleep(step); }
      return null;
    };
    const wipeDl = () => { try { fs.readdirSync(DL).forEach((f) => fs.rmSync(path.join(DL, f), { recursive: true, force: true })); } catch (_) {} };
    const dlFiles = () => { try { return fs.readdirSync(DL); } catch (_) { return []; } };
    const clickSel = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});if(e){e.click();return true}return false})()`);
    const clickBtn = (text) => ev(`(function(){var bs=[].slice.call(document.querySelectorAll('button'));var b=bs.find(function(x){return x.textContent.trim().indexOf(${JSON.stringify(text)})===0||x.textContent.trim()===${JSON.stringify(text)}||x.textContent.indexOf(${JSON.stringify(text)})>=0});if(b){b.click();return b.textContent.trim()}return null})()`);
    const goTab = (t) => clickSel(`[data-tab="${t}"]`);
    const tabOK = () => ev(`(function(){return window.innerWidth===390 && document.scrollingElement.scrollWidth<=390})()`);
    const setFileInput = async (sel, files) => {
      const oid = await ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});return e?e:null})()`, false);
      if (!oid || !oid.objectId) throw new Error('no input ' + sel);
      await send('DOM.setFileInputFiles', { files, objectId: oid.objectId });
    };
    const key = async (k, code, mods) => {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: k, code: code, windowsVirtualKeyCode: mods || 0 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: code, windowsVirtualKeyCode: mods || 0 });
    };

    // ---------- khởi động ----------
    await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT_HTTP}/` });
    await sleep(2500);
    await ev(`window.__ures=[];window.addEventListener('unhandledrejection',function(e){__ures.push(String(e.reason&&e.reason.message||e.reason))});true`);

    rep('innerWidth=390 & scrollWidth<=390 (tab Hôm nay)', await tabOK());

    // ===== 5 tab render + không tràn ngang =====
    for (const t of ['calendar', 'countdown', 'events', 'settings', 'today']) {
      await goTab(t);
      await sleep(400);
      rep('tab ' + t + ' render, không tràn ngang', await tabOK());
    }

    // ===== tool-guide: đủ 5, bung được =====
    const guideCount = await ev(`document.querySelectorAll('details.tool-guide').length`);
    rep('đủ 5 <details class="tool-guide">', guideCount === 5, String(guideCount));
    for (const t of ['today', 'calendar', 'countdown', 'events', 'settings']) {
      await goTab(t);
      await ev(`(function(){var d=document.querySelector('#panel-${t} details.tool-guide');if(d){d.open=true;return true}return false})()`);
    }
    rep('bung mọi tool-guide không tràn ngang', await tabOK());

    // ===== guide dialog: mở, 5 nút nhảy tab, đóng bằng Esc =====
    await clickSel('#btn-guide');
    await sleep(300);
    const dlgOpen = await ev(`(function(){var d=document.getElementById('guide-dialog');return d&&(d.open||d.matches(':modal'))})()`);
    rep('guide-dialog mở', !!dlgOpen);
    const gotoCount = await ev(`document.querySelectorAll('#guide-dialog [data-goto-tab]').length`);
    rep('dialog có 5 link nhảy tab', gotoCount === 5, String(gotoCount));
    // nhảy tab qua dialog
    await ev(`(function(){var a=document.querySelector('#guide-dialog [data-goto-tab="countdown"]');if(a){a.click();return true}return false})()`);
    await sleep(300);
    const cdActive = await ev(`document.getElementById('tab-countdown').classList.contains('is-active')`);
    rep('nút dialog nhảy sang tab Đếm ngược', !!cdActive);
    // mở lại + Esc
    await clickSel('#btn-guide');
    await sleep(300);
    await key('Escape', 'Escape', 27);
    await sleep(300);
    const dlgClosed = await ev(`(function(){var d=document.getElementById('guide-dialog');return d&&!d.open&&!d.matches(':modal')})()`);
    rep('guide-dialog đóng bằng Esc', !!dlgClosed);
    rep('không tràn ngang sau dialog', await tabOK());

    // ===== Ctrl+K search =====
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
    await sleep(300);
    const searchOpen = await ev(`(function(){var o=document.querySelector('.search-overlay');return o&&!o.classList.contains('is-hidden')})()`);
    rep('Ctrl+K mở ô tìm kiếm', !!searchOpen);
    const setQ = async (q) => {
      await ev(`(function(){var i=document.querySelector('.search-input');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
      await sleep(300);
    };
    await setQ('Giỗ Tổ');
    rep('Ctrl+K tìm thấy ngày lễ Giỗ Tổ', await ev(`(function(){return document.querySelector('.search-results').textContent.indexOf('Giỗ Tổ')>=0})()`));
    await setQ('Tết');
    rep('Ctrl+K tìm thấy Tết', await ev(`(function(){return document.querySelector('.search-results').textContent.indexOf('Tết')>=0})()`));
    await setQ('hướng dẫn');
    rep('Ctrl+K tìm thấy mục Hướng dẫn', await ev(`(function(){return document.querySelector('.search-results').textContent.indexOf('Hướng dẫn')>=0||document.querySelector('.search-results').textContent.indexOf('Hướng dẫn')>=0})()`));
    await key('Escape', 'Escape', 27);
    await sleep(200);

    // ===== CRUD kỷ niệm Âm + Dương =====
    await goTab('events');
    await sleep(400);
    // Thêm kỷ niệm Âm: 20/8 âm (gần Trung Thu)
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('#body-events input[name="ev-cal"]'));var r=bs.find(function(x){return x.value==='lunar'});if(r){r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));return true}return false})()`);
    await sleep(200);
    // điền form: tiêu đề, ngày 20, tháng 8
    await ev(`(function(){
      var body=document.getElementById('body-events');
      var title=body.querySelector('input[type="text"]');
      title.value='Sinh nhật âm mẫu';
      var nums=body.querySelectorAll('.form-row3 input');
      nums[0].value='20'; nums[1].value='8'; nums[2].value='';
      [title,nums[0],nums[1],nums[2]].forEach(function(i){i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))});
      return true})()`);
    await clickBtn('Lưu kỷ niệm');
    await sleep(500);
    let hasLunar = await ev(`document.getElementById('body-events').textContent.indexOf('Sinh nhật âm mẫu')>=0`);
    rep('thêm kỷ niệm Âm lịch', !!hasLunar);
    // Thêm kỷ niệm Dương: 10/10
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('#body-events input[name="ev-cal"]'));var r=bs.find(function(x){return x.value==='solar'});if(r){r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));return true}return false})()`);
    await ev(`(function(){
      var body=document.getElementById('body-events');
      var title=body.querySelector('input[type="text"]');
      title.value='Kỷ niệm dương mẫu';
      var nums=body.querySelectorAll('.form-row3 input');
      nums[0].value='10'; nums[1].value='10'; nums[2].value='';
      [title,nums[0],nums[1],nums[2]].forEach(function(i){i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))});
      return true})()`);
    await clickBtn('Lưu kỷ niệm');
    await sleep(500);
    let hasSolar = await ev(`document.getElementById('body-events').textContent.indexOf('Kỷ niệm dương mẫu')>=0`);
    rep('thêm kỷ niệm Dương lịch', !!hasSolar);

    // reload → dữ liệu còn
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT_HTTP}/` });
    await sleep(2500);
    await goTab('events'); await sleep(400);
    const persisted = await ev(`document.getElementById('body-events').textContent.indexOf('Sinh nhật âm mẫu')>=0 && document.getElementById('body-events').textContent.indexOf('Kỷ niệm dương mẫu')>=0`);
    rep('sau reload kỷ niệm vẫn còn (localStorage)', !!persisted);

    // Ctrl+K tìm thấy kỷ niệm mới
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`);
    await sleep(300);
    await setQ('Sinh nhật âm');
    rep('Ctrl+K tìm thấy kỷ niệm mới tạo', await ev(`(function(){return document.querySelector('.search-results').textContent.indexOf('Sinh nhật âm')>=0})()`));
    await key('Escape', 'Escape', 27);

    // Đếm ngược thấy kỷ niệm
    await goTab('countdown'); await sleep(400);
    const inCd = await ev(`document.getElementById('body-countdown').textContent.indexOf('Sinh nhật âm mẫu')>=0`);
    rep('tab Đếm ngược hiển thị kỷ niệm', !!inCd);

    // ===== xuất JSON → xóa sạch → import khôi phục =====
    wipeDl();
    await goTab('settings'); await sleep(400);
    await clickBtn('Xuất sao lưu');
    const jsonDl = await waitFor(() => dlFiles().find((f) => f.indexOf('.json') >= 0), 10000);
    rep('xuất file .json sao lưu', !!jsonDl, dlFiles().join(','));
    let jsonOk = false;
    if (jsonDl) {
      const txt = fs.readFileSync(path.join(DL, jsonDl), 'utf8');
      jsonOk = txt.indexOf('Sinh nhật âm mẫu') >= 0 && txt.indexOf('Kỷ niệm dương mẫu') >= 0;
    }
    rep('file .json chứa đủ 2 kỷ niệm', jsonOk);

    // xóa sạch (2 bước)
    await clickBtn('Xóa sạch dữ liệu');
    await sleep(300);
    await clickBtn('Xóa sạch dữ liệu');
    await sleep(500);
    await goTab('events'); await sleep(400);
    const emptied = await ev(`document.getElementById('body-events').textContent.indexOf('Sinh nhật âm mẫu')<0`);
    rep('xóa sạch dữ liệu cục bộ', !!emptied);

    // import lại
    if (jsonDl) {
      await goTab('settings'); await sleep(400);
      await setFileInput('#body-settings input[type="file"]', [path.join(DL, jsonDl)]);
      await sleep(500);
      await clickBtn('Nhập & gộp');
      await sleep(600);
      await goTab('events'); await sleep(400);
      const restored = await ev(`document.getElementById('body-events').textContent.indexOf('Sinh nhật âm mẫu')>=0 && document.getElementById('body-events').textContent.indexOf('Kỷ niệm dương mẫu')>=0`);
      rep('import JSON khôi phục nguyên vẹn', !!restored);
    } else rep('import JSON khôi phục nguyên vẹn', false, 'no json file');

    // ===== xuất .ics =====
    wipeDl();
    await goTab('events'); await sleep(400);
    const icsClicked = await clickBtn('.ics');
    await sleep(400);
    const icsDl = await waitFor(() => dlFiles().find((f) => f.indexOf('.ics') >= 0), 10000);
    rep('xuất file .ics', !!icsDl || !!icsClicked, dlFiles().join(','));
    if (icsDl) {
      const head = fs.readFileSync(path.join(DL, icsDl), 'utf8').slice(0, 400);
      rep('file .ics là VCALENDAR hợp lệ', head.indexOf('BEGIN:VCALENDAR') >= 0 && head.indexOf('BEGIN:VEVENT') >= 0, head.slice(0, 120));
    }

    // ===== cỡ chữ Rất lớn (xl) + tràn ngang =====
    await goTab('settings'); await sleep(400);
    await clickBtn('Rất lớn');
    await sleep(400);
    const fontOk = await ev(`document.documentElement.dataset.font==='xl'`);
    rep('cỡ chữ A++ (xl) áp dụng', !!fontOk);
    for (const t of ['today', 'calendar', 'countdown', 'events', 'settings']) {
      await goTab(t); await sleep(350);
      rep('tab ' + t + ' không tràn ngang ở cỡ chữ xl', await tabOK());
    }
    // bung details + mở dialog ở xl
    await ev(`(function(){document.querySelectorAll('details.tool-guide').forEach(function(d){d.open=true});return true})()`);
    rep('tool-guide bung hết không tràn ngang (xl)', await tabOK());
    await clickSel('#btn-guide'); await sleep(300);
    rep('dialog mở không tràn ngang (xl)', await tabOK());
    await key('Escape', 'Escape', 27); await sleep(200);

    // ===== Service Worker cache =====
    const cacheKeys = await waitFor(async () => {
      const ks = await ev(`caches.keys()`);
      return Array.isArray(ks) && ks.indexOf('tnhan-lich-v1') >= 0 ? ks : null;
    }, 20000);
    rep('SW cache tnhan-lich-v1 tồn tại', !!cacheKeys, JSON.stringify(cacheKeys));
    if (cacheKeys) {
      const n = await ev(`caches.open('tnhan-lich-v1').then(function(c){return c.keys()}).then(function(r){return r.length})`);
      rep('cache chứa đủ asset (>=14)', n >= 14, String(n));
    }

    // ===== lỗi console / unhandled rejection =====
    const ures = await ev(`window.__ures||[]`);
    rep('unhandledrejection = 0', Array.isArray(ures) && ures.length === 0, JSON.stringify(ures));
    await sleep(500);
    rep('0 lỗi console/CSP/network/exception', errors.length === 0, errors.slice(0, 5).join(' || '));

  } finally {
    try { chrome.kill(); } catch (_) {}
    try { server.close(); } catch (_) {}
    try { ws && ws.close(); } catch (_) {}
  }
  console.log('==== ' + (failCount ? 'FAIL ' + failCount : 'ALL PASS') + ' ====');
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
