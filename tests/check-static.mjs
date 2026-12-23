// tests/check-static.mjs — kiểm tra tĩnh cho TNhan Lịch (không cần trình duyệt).
// Chạy: node tests/check-static.mjs
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failCount = 0;
function ok(name, pass, extra) {
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + (extra ? ' | ' + extra : ''));
  if (!pass) failCount++;
}

// --- 1. node --check mọi .js trong js/ + service-worker.js ---
const jsFiles = readdirSync(join(root, 'js')).filter((f) => f.endsWith('.js')).sort().map((f) => 'js/' + f);
jsFiles.push('service-worker.js');
ok('đủ 8 file .js (7 trong js/ + service-worker.js)', jsFiles.length === 8, jsFiles.length + ' file');
jsFiles.forEach((f) => {
  try {
    execFileSync(process.execPath, ['--check', join(root, f)], { stdio: 'pipe' });
    ok('node --check ' + f, true);
  } catch (err) {
    ok('node --check ' + f, false, String(err.stderr || err.message).split('\n')[0]);
  }
});

// --- 2. Quét CSP / XSS / zero-CDN / từ cấm / inline style ---
const scanFiles = ['index.html', 'css/style.css', 'manifest.webmanifest', ...jsFiles];
const bannedJs = [
  [/\beval\s*\(/, 'eval('],
  [/new Function/, 'new Function'],
  [/\.innerHTML\s*=/, 'innerHTML='],
  [/\.outerHTML\s*=/, 'outerHTML='],
  [/document\.write/, 'document.write'],
  [/insertAdjacentHTML/, 'insertAdjacentHTML'],
  [/javascript\s*:/i, 'javascript:'],
  [/data\s*:\s*text\/html/i, 'data:text/html'],
  [/\.style\.[a-zA-Z]+\s*=[^=]/, 'element.style.*='],
  [/setAttribute\(\s*['"]style['"]/, "setAttribute('style')"]
];
const cdnRe = /https?:\/\/(?:cdn\.|unpkg\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|ajax\.googleapis\.com|code\.jquery\.com)/i;
const commentLineRe = /^\s*(?:\/\/|\/\*|\*)/;
const onAttrRe = /\son[a-z]+\s*=/i;
const styleAttrRe = /\bstyle\s*=\s*["']/;

scanFiles.forEach((f) => {
  const text = readFileSync(join(root, f), 'utf8');
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const where = f + ':' + (i + 1);
    const isComment = commentLineRe.test(line);
    bannedJs.forEach(([re, label]) => {
      if (!isComment && re.test(line)) ok('cấm ' + label + ' @ ' + where, false, line.trim().slice(0, 120));
    });
    if (cdnRe.test(line)) ok('zero-CDN @ ' + where, false, line.trim().slice(0, 120));
    if (f === 'index.html') {
      if (onAttrRe.test(line)) ok('on*= trong HTML @ ' + where, false, line.trim().slice(0, 120));
      if (styleAttrRe.test(line)) ok('inline style trong HTML @ ' + where, false, line.trim().slice(0, 120));
    }
  });
});
ok('quét CSP/XSS/zero-CDN/từ cấm/inline style hoàn tất', true);

// --- 3. ASSETS trong service-worker.js tồn tại thật, CACHE đúng tên ---
const sw = readFileSync(join(root, 'service-worker.js'), 'utf8');
const m = sw.match(/const CACHE = ['"]([^'"]+)['"]/);
ok('CACHE là tnhan-lich-v5', !!m && m[1] === 'tnhan-lich-v5', m && m[1]);
const assetsBlock = sw.match(/ASSETS\s*=\s*\[([\s\S]*?)\]/);
let assets = [];
if (assetsBlock) assets = [...assetsBlock[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]);
ok('ASSETS có đủ 15 mục', assets.length === 15, assets.length + ' asset');
const missing = assets.filter((a) => a.indexOf('tests/') >= 0 || !existsSync(join(root, a === './' ? 'index.html' : a)));
ok('mọi ASSETS tồn tại trên đĩa và không chứa tests/', missing.length === 0, missing.join(', '));

// --- 3b. data/family-events.json hợp lệ + trong ASSETS + CSP connect-src 'self' ---
const dataPath = join(root, 'data', 'family-events.json');
ok('data/family-events.json tồn tại', existsSync(dataPath));
let dataJson = null;
try { dataJson = JSON.parse(readFileSync(dataPath, 'utf8')); } catch (e) { /* bỏ qua */ }
ok('family-events.json là JSON hợp lệ đúng schema', !!dataJson && dataJson.version === 1 && dataJson.app === 'tnhan-lich' && Array.isArray(dataJson.events) && Array.isArray(dataJson.deletedIds), dataJson ? 'version=' + dataJson.version : 'parse fail');
ok('family-events.json nằm trong ASSETS', assets.indexOf('./data/family-events.json') >= 0);
const htmlText = readFileSync(join(root, 'index.html'), 'utf8');
const cspOk = /connect-src\s+'self'/.test(htmlText) && !/connect-src[^;]*https?:/.test(htmlText);
ok("CSP giữ connect-src 'self', không domain ngoài", cspOk);

// --- 3c. README.md tiếng Việt tồn tại ---
ok('README.md tồn tại và có nội dung', existsSync(join(root, 'README.md')) && readFileSync(join(root, 'README.md'), 'utf8').length > 200);

// --- 4. Unit test js/lunar.js ---
const L = require(join(root, 'js/lunar.js'));
function jdOf(d, m, y) { return L.jdFromDate(d, m, y); }
function toDMY(jd) { const d = L.jdToDate(jd); return d.day + '/' + d.month + '/' + d.year; }

// 01/01/2000 = JDN 2451545, Can Chi ngày Mậu Ngọ
ok('JDN 01/01/2000 = 2451545', jdOf(1, 1, 2000) === 2451545, String(jdOf(1, 1, 2000)));
ok('Can Chi ngày 01/01/2000 = Mậu Ngọ', L.canChiDay(2451545) === 'Mậu Ngọ', L.canChiDay(2451545));

// Các mốc Tết
const tetCases = [
  ['10/02/2024', '1/1/2024 ÂL', 'Giáp Thìn'],
  ['29/01/2025', '1/1/2025 ÂL', 'Ất Tỵ'],
  ['17/02/2026', '1/1/2026 ÂL', 'Bính Ngọ'],
  ['06/02/2027', '1/1/2027 ÂL', 'Đinh Mùi']
];
tetCases.forEach(([dmyStr, expect, canChi]) => {
  const [dd, mm, yy] = dmyStr.split('/').map(Number);
  const lu = L.solarToLunar(dd, mm, yy);
  ok('Âm lịch ' + dmyStr + ' = ' + expect, lu && lu.day === 1 && lu.month === 1 && lu.year === Number(expect.match(/\d{4}/)[0]), lu ? (lu.day + '/' + lu.month + '/' + lu.year + (lu.isLeap ? 'n' : '')) : 'null');
  if (canChi) ok('Can Chi năm ' + yy + ' = ' + canChi, L.canChiYear(lu.year) === canChi, L.canChiYear(lu.year));
});

// Năm 2025 có tháng 6 nhuận; 2026 không nhuận
const li25 = L.lunarLeapInfo(2025);
const li26 = L.lunarLeapInfo(2026);
ok('Năm 2025 có tháng 6 nhuận', li25.hasLeap && li25.leapMonth === 6, JSON.stringify(li25));
ok('Năm 2026 không có tháng nhuận', !li26.hasLeap, JSON.stringify(li26));

// Round-trip toàn bộ 2020–2035
let bad = 0, firstBad = '';
const start = jdOf(1, 1, 2020), end = jdOf(31, 12, 2035);
for (let jd = start; jd <= end; jd++) {
  const sd = L.jdToDate(jd);
  const lu = L.solarToLunar(sd.day, sd.month, sd.year);
  const back = lu && L.lunarToSolar(lu.day, lu.month, lu.year, lu.isLeap);
  if (!back || back.day !== sd.day || back.month !== sd.month || back.year !== sd.year) {
    bad++;
    if (!firstBad) firstBad = toDMY(jd) + ' -> ' + JSON.stringify(lu) + ' -> ' + JSON.stringify(back);
  }
}
ok('Round-trip solar→lunar→solar 2020–2035 khớp 100%', bad === 0, bad + ' lỗi' + (firstBad ? ' | ' + firstBad : ''));

// nextSolarDateForLunar(30, 12, ...) không crash; tháng Chạp 2024 chỉ có 29 ngày → lùi về 29
let safe = true, adj = null;
try {
  const r = L.nextSolarDateForLunar(30, 12, false, { day: 1, month: 1, year: 2025 });
  adj = r;
} catch (e) { safe = false; }
ok('nextSolarDateForLunar(30,12) an toàn, tháng thiếu → adjustedTo29', safe && adj && adj.adjustedTo29 === true && adj.day === 28 && adj.month === 1 && adj.year === 2025, JSON.stringify(adj));

// Đủ 6 giờ Hoàng Đạo & 6 giờ Hắc Đạo cho mọi ngày test
let hoursOk = true;
for (const jd of [jdOf(10, 2, 2024), jdOf(29, 1, 2025), jdOf(17, 2, 2026), jdOf(6, 2, 2027), jdOf(1, 1, 2000)]) {
  const lu = L.solarToLunar(...(() => { const d = L.jdToDate(jd); return [d.day, d.month, d.year]; })());
  const hours = L.dayHours(jd, lu.month);
  const good = hours.filter((h) => h.hoangDao).length;
  const badH = hours.filter((h) => !h.hoangDao).length;
  if (hours.length !== 12 || good !== 6 || badH !== 6) { hoursOk = false; break; }
}
ok('12 khung giờ: đúng 6 Hoàng Đạo + 6 Hắc Đạo mọi ngày test', hoursOk);

// --- 5. v5: tiết khí hiển thị đúng ngày giao tiết (lấy mẫu cuối ngày) ---
const termCases = [
  ['21/12/2026', 'Đại tuyết'], ['22/12/2026', 'Đông chí'], ['23/12/2026', 'Đông chí'],
  ['03/02/2027', 'Đại hàn'], ['04/02/2027', 'Lập xuân'], ['05/02/2027', 'Lập xuân']
];
termCases.forEach(([s, expect]) => {
  const [dd, mm, yy] = s.split('/').map(Number);
  const i = L.solarInfo(dd, mm, yy);
  ok('tiết khí ' + s + ' = ' + expect, i.solarTerm === expect, i.solarTerm);
});
ok('22/12/2026 có giờ giao tiết (HH:MM)', /^\d{2}:\d{2}$/.test(L.solarInfo(22, 12, 2026).solarTermTime || ''), String(L.solarInfo(22, 12, 2026).solarTermTime));
ok('23/12/2026 không phải ngày giao tiết (không có giờ)', L.solarInfo(23, 12, 2026).solarTermTime === null);
ok('23/12/2026 tiết kế tiếp = Tiểu hàn', L.solarInfo(23, 12, 2026).nextSolarTerm === 'Tiểu hàn', L.solarInfo(23, 12, 2026).nextSolarTerm);
// regression Âm lịch không đổi
const luReg = L.solarToLunar(23, 12, 2026);
ok('23/12/2026 vẫn = 15/11/2026 ÂL', luReg.day === 15 && luReg.month === 11 && luReg.year === 2026);
const tetReg = L.solarToLunar(6, 2, 2027);
ok('Tết Đinh Mùi 06/02/2027 vẫn = 1/1 Âm', tetReg.day === 1 && tetReg.month === 1 && tetReg.year === 2027);

console.log('==== ' + (failCount ? 'FAIL ' + failCount : 'ALL PASS') + ' ====');
process.exit(failCount ? 1 : 0);
