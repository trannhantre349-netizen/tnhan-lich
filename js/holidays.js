/* js/holidays.js — Ngày lễ Việt Nam (Dương & Âm lịch) + kho ca dao tục ngữ.
   Mọi tính toán ngày âm dùng TNhanLunar, chạy offline. */
(function (root, factory) {
  const L = (typeof module !== 'undefined' && module.exports)
    ? require('./lunar.js')
    : root.TNhanLunar;
  const api = factory(L);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TNhanHolidays = api;
})(typeof self !== 'undefined' ? self : globalThis, function (L) {
  'use strict';

  // Lễ dương lịch cố định: [month, day, name, category]
  const SOLAR_HOLIDAYS = [
    [1, 1, 'Tết Dương lịch', 'Tet'],
    [3, 8, 'Quốc tế Phụ nữ 8/3', 'Le'],
    [4, 30, 'Giải phóng miền Nam 30/4', 'Le'],
    [5, 1, 'Quốc tế Lao động 1/5', 'Le'],
    [9, 2, 'Quốc khánh 2/9', 'Le'],
    [10, 20, 'Phụ nữ Việt Nam 20/10', 'Le'],
    [11, 20, 'Nhà giáo Việt Nam 20/11', 'Le'],
    [12, 24, 'Giáng sinh 24/12', 'Tet'],
    [12, 25, 'Giáng sinh 25/12', 'Tet']
  ];

  // Lễ âm lịch: [lunarMonth, lunarDay, name, category] — năm âm suy ra từ ngày dương
  const LUNAR_HOLIDAYS = [
    [12, 23, 'Ông Công Ông Táo', 'Tet'],
    [1, 1, 'Tết Nguyên Đán (Mùng 1)', 'Tet'],
    [1, 2, 'Tết Nguyên Đán (Mùng 2)', 'Tet'],
    [1, 3, 'Tết Nguyên Đán (Mùng 3)', 'Tet'],
    [1, 15, 'Rằm tháng Giêng', 'Tet'],
    [3, 10, 'Giỗ Tổ Hùng Vương', 'Tet'],
    [4, 15, 'Phật Đản', 'Tet'],
    [5, 5, 'Tết Đoan Ngọ', 'Tet'],
    [7, 15, 'Vu Lan (Rằm tháng Bảy)', 'Tet'],
    [8, 15, 'Tết Trung Thu', 'Tet']
  ];

  // Kho ca dao / tục ngữ / châm ngôn gia đình Việt Nam
  const CA_DAO = [
    'Ăn quả nhớ kẻ trồng cây.',
    'Uống nước nhớ nguồn.',
    'Một con ngựa đau, cả tàu bỏ cỏ.',
    'Bầu ơi thương lấy bí cùng.',
    'Chim khôn kêu tiếng hay, người khôn ăn nói đáng mến.',
    'Lá lành đùm lá rách.',
    'Một giọt máu đào hơn ao nước lã.',
    'Cái nết đánh chết cái đẹp.',
    'Gần mực thì đen, gần đèn thì rạng.',
    'Có công mài sắt, có ngày nên kim.',
    'Không vội không được, đợi mà không chán.',
    'Đường đi khó không khó vì ngăn sông cách núi.',
    'Chúng ta hơn nhau ở cách làm người.',
    'Của rẻ là của ôi, của bền là của tốt.',
    'Tiên học lễ, hậu học văn.',
    'Học một biết mười.',
    'Gia đình êm ấm, nền nếp vui vẻ.',
    'Nhà có ba đời sống êm, nhà vui tiếng cười nói khắp ngõ xóm.',
    'Bố mẹ công cha như núi Thái Sơn, nghĩa mẹ như nước trong nguồn chảy ra.',
    'Lá lành đùm lá rách, lá rách đùm lá rách.',
    'Một người làm quan, cả họ được nhờ.',
    'Người sinh việc trồng cây, trời sinh việc đánh răng.',
    'Chớ vội mà chọn bạn, chọn bạn không bằng chọn thầy.',
    'Đêm tháng năm chưa nằm đã sáng, ngày tháng mười chưa cười đã tối.',
    'Nắng hạn ngô úa, mưa đồng lúa xanh.',
    'Trồng tre đợi mọc thành trúc, trồng trúc đợi thành tre.',
    'Đêm đông cắt bánh chưng, ngày Tết treo câu đối.',
    'Tết đến xuân về, nhà nhà sum họp.',
    'Cây lộc cắm đầy nhà, nhà yên ấm vui khắp bốn bề.',
    'May mắn đón xuân tới, sức khỏe dồi dào, một năm an vui.'
  ];

  const jdCache = new Map();
  function jdOf(d, m, y) { return L.jdFromDate(d, m, y); }

  // Tất cả các ngày lễ (dương + âm) trong khoảng [fromJd, toJd]
  function getHolidaysBetween(from, to) {
    const out = [];
    const y0 = L.jdToDate(from).year - 1;
    const y1 = L.jdToDate(to).year + 1;
    for (let y = y0; y <= y1; y++) {
      for (const [m, d, name, cat] of SOLAR_HOLIDAYS) {
        const jd = jdOf(d, m, y);
        if (jd >= from && jd <= to) out.push({ jd, day: d, month: m, year: y, name, category: cat, calendar: 'solar' });
      }
      for (const [lm, ld, name, cat] of LUNAR_HOLIDAYS) {
        const sol = L.lunarToSolar(ld, lm, y, false);
        if (!sol) continue;
        const jd = jdOf(sol.day, sol.month, sol.year);
        if (jd >= from && jd <= to) out.push({ jd, day: sol.day, month: sol.month, year: sol.year, name, category: cat, calendar: 'lunar', lunarMonth: lm, lunarDay: ld, lunarYear: y });
      }
      // Giao thừa: ngày cuối tháng 12 âm (ngày trước 1/1)
      const nextTet = L.lunarToSolar(1, 1, y + 1, false);
      if (nextTet) {
        const jd = jdOf(nextTet.day, nextTet.month, nextTet.year) - 1;
        if (jd >= from && jd <= to) {
          const lu = L.solarToLunar(...(() => { const dd = L.jdToDate(jd); return [dd.day, dd.month, dd.year]; })());
          out.push({ jd, day: L.jdToDate(jd).day, month: L.jdToDate(jd).month, year: L.jdToDate(jd).year, name: 'Giao thừa', category: 'Tet', calendar: 'lunar', lunarMonth: lu.month, lunarDay: lu.day, lunarYear: lu.year });
        }
      }
    }
    out.sort((a, b) => a.jd - b.jd);
    return out;
  }

  function getHolidayOn(jd) {
    const list = getHolidaysBetween(jd - 2, jd + 2);
    return list.filter((h) => h.jd === jd);
  }

  function getCaDao(jd) {
    const idx = ((jd % CA_DAO.length) + CA_DAO.length) % CA_DAO.length;
    return CA_DAO[idx];
  }

  return { SOLAR_HOLIDAYS, LUNAR_HOLIDAYS, CA_DAO, getHolidaysBetween, getHolidayOn, getCaDao };
});
