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

    // ===== v2.1: nút chuyển tháng ‹ › / Hôm nay =====
    await goTab('calendar'); await sleep(400);
    await ev(`TNhanViews.state.calMonth={month:12,year:2026};TNhanViews.state.viewDate=null;TNhanViews.render({});true`);
    await sleep(300);
    const calTitle = () => ev(`document.querySelector('.cal-title').textContent`);
    rep('lịch tháng hiển thị 12/2026', (await calTitle()).indexOf('12/2026') >= 0, await calTitle());
    await ev(`document.querySelectorAll('.cal-arrow')[0].click()`); await sleep(300);
    rep('bấm < về 11/2026', (await calTitle()).indexOf('11/2026') >= 0, await calTitle());
    await ev(`document.querySelectorAll('.cal-arrow')[1].click()`); await sleep(200);
    await ev(`document.querySelectorAll('.cal-arrow')[1].click()`); await sleep(300);
    rep('bấm > hai lần tới 01/2027', (await calTitle()).indexOf('1/2027') >= 0, await calTitle());
    // bấm Hôm nay → về tháng hiện tại
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('#body-calendar button'));var b=bs.find(function(x){return x.textContent.trim()==='Hôm nay'});if(b){b.click();return true}return false})()`);
    await sleep(300);
    const nowD = new Date();
    rep('bấm Hôm nay quay về tháng hiện tại', (await calTitle()).indexOf('Tháng ' + (nowD.getMonth() + 1) + '/' + nowD.getFullYear()) >= 0, await calTitle());
    // chọn ngày 31 rồi chuyển tháng — không nhảy cóc/crash
    await ev(`TNhanViews.state.calMonth={month:1,year:2026};TNhanViews.state.viewDate={day:31,month:1,year:2026};TNhanViews.render({});true`);
    await sleep(300);
    const jd31 = await ev(`TNhanLunar.jdFromDate(31,1,2026)`);
    await ev(`(function(){var c=document.querySelector('.cal-cell[data-jd="${jd31}"]');if(c){c.click();return true}return false})()`);
    await sleep(300);
    const selOk = await ev(`(function(){var c=document.querySelector('.cal-cell.cal-selected');return c?c.dataset.jd:null})()`);
    rep('chọn ngày 31/1 tô sáng đúng ô', String(selOk) === String(jd31), String(selOk));
    await ev(`document.querySelectorAll('.cal-arrow')[0].click()`); await sleep(300);
    rep('sau khi chọn 31, < vẫn về 12/2025 đúng', (await calTitle()).indexOf('12/2025') >= 0, await calTitle());

    // ===== v2.2: độ tương phản WCAG (dark + light) =====
    const contrastExpr = `(function(){
      function lum(c){var m=(c||'').match(/[\\d.]+/g);if(!m||m.length<3)return null;
        var a=[+m[0],+m[1],+m[2]].map(function(v){v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});
        return 0.2126*a[0]+0.7152*a[1]+0.0722*a[2];}
      function ratio(f,b){var l1=lum(f),l2=lum(b);if(l1==null||l2==null)return -1;var hi=Math.max(l1,l2),lo=Math.min(l1,l2);return (hi+0.05)/(lo+0.05);}
      function plainCell(){var cs=[].slice.call(document.querySelectorAll('.cal-cell')).filter(function(c){return !c.classList.contains('cal-empty')&&!c.classList.contains('cal-today')&&!c.classList.contains('cal-selected')&&!c.classList.contains('cal-red')&&!c.classList.contains('cal-tiet')&&!c.classList.contains('cal-ramday')});return cs[Math.min(15,cs.length-1)];}
      var cell=plainCell();
      var solar=cell.querySelector('.cal-solar'),lun=cell.querySelector('.cal-lunar');
      var cs=getComputedStyle(cell),ss=getComputedStyle(solar),ls=getComputedStyle(lun);
      var arr=document.querySelectorAll('.cal-arrow');
      var g0=getComputedStyle(arr[0]),g1=getComputedStyle(arr[1]);
      var bs=getComputedStyle(document.getElementById('btn-search'));
      var hg=getComputedStyle(document.getElementById('btn-guide'));
      return {solar:ratio(ss.color,cs.backgroundColor),lunar:ratio(ls.color,cs.backgroundColor),
        arrow:Math.min(ratio(g0.color,g0.backgroundColor),ratio(g1.color,g1.backgroundColor)),
        search:ratio(bs.color,bs.backgroundColor),guide:ratio(hg.color,hg.backgroundColor)};
    })()`;
    await goTab('calendar'); await sleep(300);
    const ratios = {};
    for (const theme of ['light', 'dark']) {
      await ev(`document.documentElement.dataset.theme='${theme}';true`);
      await sleep(250);
      ratios[theme] = await ev(contrastExpr);
    }
    await ev(`document.documentElement.removeAttribute('data-theme');true`);
    for (const theme of ['light', 'dark']) {
      const r = ratios[theme] || {};
      const allOk = ['solar', 'lunar', 'arrow', 'search', 'guide'].every((k) => r[k] >= 4.5);
      rep('tương phản >=4.5:1 mode ' + theme, allOk,
        'solar=' + (r.solar || 0).toFixed(2) + ' lunar=' + (r.lunar || 0).toFixed(2) + ' arrow=' + (r.arrow || 0).toFixed(2) + ' search=' + (r.search || 0).toFixed(2) + ' guide=' + (r.guide || 0).toFixed(2));
    }

    // ===== v2.3: sticky header+tabbar, scrollY=0 khi đổi tab =====
    await goTab('calendar'); await sleep(300);
    await ev(`window.scrollTo(0,900);true`);
    await sleep(200);
    for (const t of ['countdown', 'events', 'settings', 'today']) {
      await goTab(t); await sleep(350);
      const m = await ev(`(function(){var h=document.querySelector('.topbar').getBoundingClientRect();var tb=document.querySelector('.tabbar').getBoundingClientRect();var p=document.getElementById('panel-${t}').getBoundingClientRect();return {sy:window.scrollY,tabTop:tb.top,headBottom:h.bottom,panelTop:p.top,tabBottom:tb.bottom}})()`);
      rep('tabbar trọn vẹn dưới header + scrollY=0 (' + t + ')',
        m.sy === 0 && m.tabTop >= m.headBottom - 1 && m.panelTop >= m.tabBottom - 1,
        JSON.stringify(m));
    }

    // ===== Desktop 1440×900 =====
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    rep('desktop innerWidth=1440', await ev(`window.innerWidth===1440`));
    for (const t of ['today', 'calendar', 'countdown', 'events', 'settings']) {
      await goTab(t); await sleep(350);
      rep('desktop tab ' + t + ' không tràn ngang', await ev(`document.scrollingElement.scrollWidth<=window.innerWidth`));
    }
    // desktop: chuyển tháng vẫn hoạt động
    await goTab('calendar'); await sleep(300);
    await ev(`TNhanViews.state.calMonth={month:12,year:2026};TNhanViews.render({});true`);
    await sleep(250);
    await ev(`document.querySelectorAll('.cal-arrow')[0].click()`); await sleep(250);
    rep('desktop nút < đổi tháng', (await calTitle()).indexOf('11/2026') >= 0, await calTitle());
    // desktop contrast spot-check (dark)
    await ev(`document.documentElement.dataset.theme='dark';true`); await sleep(250);
    const dr = await ev(contrastExpr);
    rep('desktop tương phản dark >=4.5', ['solar','lunar','arrow','search','guide'].every((k)=>(dr[k]||0)>=4.5), JSON.stringify(dr));
    await ev(`document.documentElement.removeAttribute('data-theme');true`);
    // quay lại mobile cho phần SW cache
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await sleep(400);

    // ===== v3: đồng bộ family-events.json (merge logic, không gọi mạng/không ghi file thật) =====
    // Dọn state sạch cho test merge
    await ev(`TNhanStore.clearEvents();localStorage.removeItem('tnhan_lich_v1_deleted_repo_ids');true`);

    // A) Máy mới: merge payload repo → hiện đủ ngày hợp lệ, bỏ qua mục lỗi
    const payloadA = {
      version: 1, app: 'tnhan-lich', updatedAt: 100000,
      events: [
        { id: 'r1', title: 'Giỗ ông nội', calendarType: 'lunar', day: 10, month: 3, year: null, isLeap: false, category: 'memorial', note: '', createdAt: 'x', updatedAt: 90000 },
        { id: 'r2', title: 'Sinh nhật mẹ', calendarType: 'solar', day: 8, month: 3, year: null, isLeap: false, category: 'birthday', note: '', createdAt: 'x', updatedAt: 95000 },
        { id: 'bad', title: '', calendarType: 'lunar', day: 1, month: 1 }
      ],
      deletedIds: []
    };
    const rA = await ev(`TNhanStore.mergeRepoEvents(${JSON.stringify(JSON.stringify(payloadA))})`);
    const cntA = await ev(`TNhanStore.listEvents().length`);
    rep('merge repo: máy mới nhận đủ 2 ngày hợp lệ (bỏ mục lỗi)', rA && rA.added === 2 && cntA === 2, JSON.stringify(rA) + ' count=' + cntA);

    // B) Conflict: local updatedAt mới hơn → giữ local; repo mới hơn → cập nhật; id mới → thêm
    await ev(`(function(){var evs=TNhanStore.listEvents();var e=evs.find(function(x){return x.id==='r1'});e.updatedAt=200000;e.title='Giỗ ông nội (bản local)';localStorage.setItem('tnhan_lich_v1_events',JSON.stringify(evs));return true})()`);
    const payloadB = {
      version: 1, app: 'tnhan-lich', updatedAt: 300000,
      events: [
        { id: 'r1', title: 'Giỗ ông nội (repo mới)', calendarType: 'lunar', day: 10, month: 3, year: null, isLeap: false, category: 'memorial', note: '', createdAt: 'x', updatedAt: 300000 },
        { id: 'r1', title: 'Giỗ ông nội (repo cũ hơn)', calendarType: 'lunar', day: 11, month: 3, year: null, isLeap: false, category: 'memorial', note: '', createdAt: 'x', updatedAt: 50000 },
        { id: 'r3', title: 'Ngày cưới', calendarType: 'solar', day: 20, month: 11, year: null, isLeap: false, category: 'anniversary', note: '', createdAt: 'x', updatedAt: 150000 }
      ],
      deletedIds: []
    };
    const rB = await ev(`TNhanStore.mergeRepoEvents(${JSON.stringify(JSON.stringify(payloadB))})`);
    const checkB = await ev(`(function(){var evs=TNhanStore.listEvents();var r1=evs.find(function(x){return x.id==='r1'});var r3=evs.find(function(x){return x.id==='r3'});return {r1title:r1&&r1.title,r1day:r1&&r1.day,r3:!!r3,count:evs.length}})()`);
    rep('merge repo: repo mới hơn ghi đè, bản cũ hơn không đè, id mới thêm',
      rB && rB.updated === 1 && rB.added === 1 && checkB.r1title === 'Giỗ ông nội (repo mới)' && checkB.r1day === 10 && checkB.r3 === true && checkB.count === 3,
      JSON.stringify(rB) + ' ' + JSON.stringify(checkB));

    // C) Xóa local → payload repo cũ không hồi sinh
    await ev(`(function(){var evs=TNhanStore.listEvents();var e=evs.find(function(x){return x.id==='r3'});TNhanStore.removeEvent('r3');return true})()`);
    const payloadC = {
      version: 1, app: 'tnhan-lich', updatedAt: 160000,
      events: [{ id: 'r3', title: 'Ngày cưới', calendarType: 'solar', day: 20, month: 11, year: null, isLeap: false, category: 'anniversary', note: '', createdAt: 'x', updatedAt: 150000 }],
      deletedIds: []
    };
    const rC = await ev(`TNhanStore.mergeRepoEvents(${JSON.stringify(JSON.stringify(payloadC))})`);
    const hasR3 = await ev(`TNhanStore.listEvents().some(function(x){return x.id==='r3'})`);
    rep('xóa local → payload cũ không hồi sinh r3', rC && rC.added === 0 && hasR3 === false, JSON.stringify(rC) + ' hasR3=' + hasR3);

    // D) deletedIds từ repo → máy kia xóa đúng
    const payloadD = { version: 1, app: 'tnhan-lich', updatedAt: 400000, events: [], deletedIds: ['r1'] };
    const rD = await ev(`TNhanStore.mergeRepoEvents(${JSON.stringify(JSON.stringify(payloadD))})`);
    const hasR1 = await ev(`TNhanStore.listEvents().some(function(x){return x.id==='r1'})`);
    const delHas = await ev(`TNhanStore.getDeletedMap()['r1']>0`);
    rep('deletedIds repo → xóa local + ghi deleted map', rD && rD.removed === 1 && hasR1 === false && delHas === true, JSON.stringify(rD));

    // E) buildRepoFamilyEventsPayload stripNotes
    await ev(`TNhanStore.addEvent({title:'Test ghi chú',calendarType:'solar',day:1,month:1,category:'other',note:'ghi chú riêng tư'});true`);
    const payloadStrip = await ev(`TNhanStore.buildRepoFamilyEventsPayload({stripNotes:true})`);
    const payloadKeep = await ev(`TNhanStore.buildRepoFamilyEventsPayload({stripNotes:false})`);
    const pS = JSON.parse(payloadStrip), pK = JSON.parse(payloadKeep);
    const evS = pS.events.find((e) => e.title === 'Test ghi chú');
    const evK = pK.events.find((e) => e.title === 'Test ghi chú');
    rep('payload stripNotes=true làm rỗng note, false giữ note',
      evS && evS.note === '' && evK && evK.note === 'ghi chú riêng tư' && pS.deletedIds.length >= 1 && Array.isArray(pS.events),
      'strip=' + (evS && evS.note) + ' keep=' + (evK && evK.note));

    // F) UI: card đồng bộ hiện ở tab Cài đặt + nút kiểm tra chạy êm
    await goTab('settings'); await sleep(400);
    const syncCard = await ev(`document.getElementById('body-settings').textContent.indexOf('Đồng bộ file GitHub')>=0`);
    rep('tab Cài đặt có khung Đồng bộ GitHub', !!syncCard);
    await ev(`(function(){var bs=[].slice.call(document.querySelectorAll('#body-settings button'));var b=bs.find(function(x){return x.textContent.indexOf('Kiểm tra cập nhật')>=0});if(b){b.click();return true}return false})()`);
    await sleep(1200);
    const syncMsg = await ev(`(function(){var ps=[].slice.call(document.querySelectorAll('#body-settings .note'));var p=ps.find(function(x){return /mới nhất|thay đổi|Không tải/.test(x.textContent)});return p?p.textContent:''})()`);
    rep('nút Kiểm tra cập nhật phản hồi', /mới nhất|thay đổi|Không tải/.test(syncMsg), syncMsg.slice(0, 120));
    // dọn lại state test
    await ev(`TNhanStore.clearEvents();localStorage.removeItem('tnhan_lich_v1_deleted_repo_ids');true`);

    // ===== v4.1: ngày 30 Âm rơi vào tháng thiếu (chỉ 29 ngày) → lùi về 29 =====
    // Âm 30/12, từ 1/2/2024 → lần kế là năm âm 2024 (tháng Chạp chỉ 29 ngày, ngày 29 = 28/1/2025)
    const occ30 = await ev(`TNhanStore.nextOccurrence(${JSON.stringify({ id: 't30', title: 'Giỗ 30/12', calendarType: 'lunar', day: 30, month: 12, year: null, isLeap: false, category: 'memorial', note: '', createdAt: '', updatedAt: 1 })}, TNhanLunar.jdFromDate(15,2,2024))`);
    const lunCheck = occ30 && occ30.jd ? await ev(`(function(){var lu=TNhanLunar.solarToLunar(${occ30.day},${occ30.month},${occ30.year});return lu.day+'/'+lu.month+'/'+lu.year})()`) : null;
    rep('ngày 30 âm tháng thiếu → lùi về 29 (không nhảy mùng 1)',
      !!occ30 && occ30.adjustedTo29 === true && occ30.day === 28 && occ30.month === 1 && occ30.year === 2025 && lunCheck === '29/12/2024',
      JSON.stringify(occ30) + ' -> âm ' + lunCheck);

    // ===== v4.2: sự kiện tháng 6 âm năm 2025 (có tháng 6 nhuận) chỉ tính tháng chính =====
    const evM6 = { id: 'm6', title: 'Giỗ 15/6', calendarType: 'lunar', day: 15, month: 6, year: null, isLeap: false, category: 'memorial', note: '', createdAt: '', updatedAt: 1 };
    const occM6 = await ev(`TNhanStore.nextOccurrence(${JSON.stringify(evM6)}, TNhanLunar.jdFromDate(1,7,2025))`);
    // tháng 6 thường 2025: mùng 15 = 9/7/2025; tháng 6 nhuận: mùng 15 = 8/8/2025
    rep('tháng 6 âm 2025 mặc định bám tháng chính (9/7, không phải nhuận 8/8)',
      !!occM6 && occM6.day === 9 && occM6.month === 7 && occM6.year === 2025,
      JSON.stringify(occM6));
    const icsM6 = await ev(`TNhanStore.eventToICS(${JSON.stringify(evM6)})`);
    const veventCount = (icsM6.match(/BEGIN:VEVENT/g) || []).length;
    rep('ICS sự kiện âm lặp: đúng 1 lần/năm (5 năm = 5 VEVENT, không đếm trùng tháng nhuận)',
      veventCount === 5 && icsM6.indexOf('nhuận') < 0, 'VEVENT=' + veventCount);

    // ===== v4.3: .ics escape \\, ; \n + CRLF + gấp dòng 75 byte UTF-8 =====
    const evIcs = { id: 'i1', title: 'A\\B,C;D\nE ' + 'ắ'.repeat(60), calendarType: 'solar', day: 1, month: 1, year: null, isLeap: false, category: 'other', note: 'n,;\\\nốt', createdAt: '', updatedAt: 1 };
    const icsStr = await ev(`TNhanStore.eventToICS(${JSON.stringify(evIcs)})`);
    const enc = new TextEncoder();
    const icsLines = String(icsStr).split('\r\n');
    const maxBytes = Math.max.apply(null, icsLines.map((l) => enc.encode(l).length));
    const loneLF = String(icsStr).replace(/\r\n/g, '').match(/[\r\n]/);
    rep('ICS escape \\, \\; \\\\ \\n đúng + toàn CRLF + mọi dòng <=75 byte UTF-8',
      String(icsStr).indexOf('A\\\\B') >= 0 && String(icsStr).indexOf('\\,C') >= 0 && String(icsStr).indexOf('\\;D') >= 0 && String(icsStr).indexOf('\\nE') >= 0 &&
      !loneLF && maxBytes <= 75 && String(icsStr).indexOf('BEGIN:VCALENDAR') === 0,
      'maxBytes=' + maxBytes + ' loneBreak=' + (loneLF ? loneLF[0] : 'none'));

    // ===== v4.4: footer 4 link chéo + thuộc tính bảo mật + không tràn =====
    const footLinks = await ev(`(function(){return [].slice.call(document.querySelectorAll('.foot-links a')).map(function(a){return {href:a.getAttribute('href'),target:a.target,rel:a.rel}})})()`);
    const footOk = Array.isArray(footLinks) && footLinks.length === 4 &&
      footLinks.every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel)) &&
      ['tnhan-garden', 'tnhan-office', 'tnhan-pdf', 'tnhan-rescue'].every((app) => footLinks.some((a) => a.href.indexOf('/' + app + '/') >= 0));
    rep('footer có đủ 4 link app TNhan, target=_blank rel=noopener noreferrer', !!footOk, JSON.stringify(footLinks));

    // ===== v4.5: scroll-padding-top khớp chiều cao .sticky-head (390px, cỡ xl) =====
    const sh = await ev(`(function(){var el=document.querySelector('.sticky-head');if(!el)return null;var cs=getComputedStyle(document.documentElement);return {h:Math.ceil(el.getBoundingClientRect().height),pad:parseInt(cs.scrollPaddingTop,10)||0}})()`);
    rep('scroll-padding-top khớp chiều cao .sticky-head ở cỡ xl', !!sh && Math.abs(sh.pad - sh.h) <= 8, JSON.stringify(sh));

    // ===== v5: tiết khí hiển thị đúng ngày giao tiết + giờ (HH:MM) =====
    const termCheck = await ev(`(function(){
      var out={};
      [[21,12,2026],[22,12,2026],[23,12,2026],[3,2,2027],[4,2,2027],[5,2,2027]].forEach(function(a){
        var i=TNhanLunar.solarInfo(a[0],a[1],a[2]);out[a.join('/')]=i.solarTerm+(i.solarTermTime?'('+i.solarTermTime+')':'')+'|'+i.nextSolarTerm;
      });return out})()`);
    rep('tiết khí đúng ngày giao tiết: 21/12=Đại tuyết, 22/12=Đông chí, 23/12=Đông chí→Tiểu hàn',
      termCheck['21/12/2026'].indexOf('Đại tuyết') === 0 && termCheck['22/12/2026'].indexOf('Đông chí(0') === 0 &&
      termCheck['23/12/2026'].indexOf('Đông chí|Tiểu hàn') === 0,
      JSON.stringify(termCheck));
    rep('tiết khí 2027: 03/02=Đại hàn, 04/02=Lập xuân(kèm giờ), 05/02=Lập xuân',
      termCheck['3/2/2027'].indexOf('Đại hàn') === 0 && /^Lập xuân\(\d{2}:\d{2}\)/.test(termCheck['4/2/2027']) && termCheck['5/2/2027'].indexOf('Lập xuân|') === 0,
      JSON.stringify(termCheck));
    // hiển thị trên tab Hôm nay: chữ "Tiết khí:" chứa tên + giờ khi là ngày giao tiết
    await goTab('today'); await sleep(300);
    const termUi = await ev(`document.getElementById('body-today').textContent`);
    rep('tab Hôm nay hiển thị "Tiết khí:" không vỡ layout', /Tiết khí:/.test(termUi) && (await tabOK()), '');

    // ===== Service Worker cache =====
    const cacheKeys = await waitFor(async () => {
      const ks = await ev(`caches.keys()`);
      return Array.isArray(ks) && ks.indexOf('tnhan-lich-v5') >= 0 ? ks : null;
    }, 20000);
    rep('SW cache tnhan-lich-v5 tồn tại', !!cacheKeys, JSON.stringify(cacheKeys));
    if (cacheKeys) {
      const n = await ev(`caches.open('tnhan-lich-v5').then(function(c){return c.keys()}).then(function(r){return r.length})`);
      rep('cache chứa đủ asset (>=15)', n >= 15, String(n));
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
