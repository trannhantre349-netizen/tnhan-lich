/* js/lunar.js — Lịch Âm Việt Nam (thuật toán Hồ Ngọc Đức, UTC+7), Can Chi,
   24 tiết khí, giờ Hoàng Đạo/Hắc Đạo tham khảo.
   Chạy offline hoàn toàn, không phụ thuộc mạng. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TNhanLunar = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const PI = Math.PI;
  const INT = Math.floor;
  const TZ = 7; // UTC+7

  const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý'];
  const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi'];
  const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

  // 24 tiết khí theo thứ tự từ Lập xuân (kinh độ mặt trời ~315°)
  const TERMS = [
    'Lập xuân', 'Vũ thủy', 'Kinh trập', 'Xuân phân', 'Thanh minh', 'Cốc vũ',
    'Lập hạ', 'Tiểu mãn', 'Mang chủng', 'Hạ chí', 'Tiểu thử', 'Đại thử',
    'Lập thu', 'Xử thử', 'Bạch lộ', 'Thu phân', 'Hàn lộ', 'Sương giáng',
    'Lập đông', 'Tiểu tuyết', 'Đại tuyết', 'Đông chí', 'Tiểu hàn', 'Đại hàn'
  ];

  // 12 thần giờ (tham khảo): 6 vị trí đầu là giờ Hoàng Đạo, 6 vị trí sau là giờ Hắc Đạo
  const HOUR_GODS = [
    'Thanh Long', 'Minh Đường', 'Kim Quỹ', 'Thiên Đức', 'Ngọc Đường', 'Tư Mệnh',
    'Hảo Thần', 'Quan Đới', 'Tử Phù', 'Bạch Hổ', 'Lực Sĩ', 'Đại Bại'
  ];

  // 12 trực ngày (tham khảo)
  const DAY_OFFICIALS = [
    'Kiến', 'Trừ', 'Mãn', 'Bình', 'Định', 'Chấp', 'Phá', 'Nguy', 'Thành', 'Thu', 'Khai', 'Bế'
  ];

  const CHI_HOURS = ['Tý (23h–1h)', 'Sửu (1h–3h)', 'Dần (3h–5h)', 'Mão (5h–7h)',
    'Thìn (7h–9h)', 'Tỵ (9h–11h)', 'Ngọ (11h–13h)', 'Mùi (13h–15h)',
    'Thân (15h–17h)', 'Dậu (17h–19h)', 'Tuất (19h–21h)', 'Hợi (21h–23h)'];

  function jdFromDate(dd, mm, yy) {
    const a = INT((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
    if (jd < 2299161) {
      jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    }
    return jd;
  }

  function jdToDate(jd) {
    let a, b, c, d, e, m;
    if (jd > 2299160) {
      a = jd + 32044;
      b = INT((4 * a + 3) / 146097);
      c = a - INT((b * 146097) / 4);
    } else {
      b = 0;
      c = jd + 32082;
    }
    d = INT((4 * c + 3) / 1461);
    e = c - INT((1461 * d) / 4);
    m = INT((5 * e + 2) / 153);
    const day = e - INT((153 * m + 2) / 5) + 1;
    const month = m + 3 - 12 * INT(m / 10);
    const year = b * 100 + d - 4800 + INT(m / 10);
    return { day, month, year };
  }

  // Thời điểm sóc thứ k (số ngày từ 1/1/4713 TCN buổi trưa UTC) — thuật toán
  // đầy đủ Hồ Ngọc Đức (Astronomical Algorithms, Meeus 1998).
  function newMoon(k) {
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const dr = PI / 180;
    let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    jd1 = jd1 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    // Mean new moon
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    // Sun's mean anomaly
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    // Moon's mean anomaly
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    // Moon's argument of latitude
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr)
      + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr)
      + 0.0161 * Math.sin(dr * 2 * Mpr)
      - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F)
      - 0.0051 * Math.sin(dr * (M + Mpr))
      - 0.0074 * Math.sin(dr * (M - Mpr))
      + 0.0004 * Math.sin(dr * (2 * F + M))
      - 0.0004 * Math.sin(dr * (2 * F - M))
      - 0.0006 * Math.sin(dr * (2 * F + Mpr))
      + 0.0010 * Math.sin(dr * (2 * F - Mpr))
      + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return jd1 + C1 - deltat;
  }

  // Ngày (JDN) của sóc thứ k theo giờ địa phương (UTC+7)
  function newMoonDay(k) {
    return INT(newMoon(k) + 0.5 + TZ / 24);
  }

  // Vị trí mặt trời: trả về 0..11 (đoạn 30° kể từ tiết ngay sau Xuân phân).
  function sunLongitude(jdn) {
    const T = (jdn - 2451545.5 - TZ / 24) / 36525;
    const T2 = T * T;
    const dr = PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M)
      + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M)
      + 0.000290 * Math.sin(dr * 3 * M);
    let L = L0 + DL;
    const omega = 125.04 - 1934.136 * T;
    L = L - 0.00569 - 0.00478 * Math.sin(omega * dr);
    L = L * dr;
    L = L - PI * 2 * INT(L / (PI * 2));
    return INT(L / PI * 6);
  }

  // Kinh độ mặt trời (độ, 0..360) tại ngày jd (giờ VN) — cho hiển thị tiết khí
  function sunLongDeg(jdn) {
    const T = (jdn - 2451545.0 - 0.5 - TZ / 24) / 36525;
    const T2 = T * T;
    const dr = PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M)
      + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M)
      + 0.000290 * Math.sin(dr * 3 * M);
    let L = L0 + DL;
    const omega = 125.04 - 1934.136 * T;
    L = L - 0.00569 - 0.00478 * Math.sin(omega * dr);
    L = L * dr;
    L = L - PI * 2 * INT(L / (PI * 2));
    if (L < 0) L += PI * 2;
    return L / dr;
  }

  // Ngày bắt đầu tháng 11 âm của năm dương yy
  function lunarMonth11(yy) {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = INT(off / 29.530588853);
    let nm = newMoonDay(k);
    const sunLong = sunLongitude(nm);
    if (sunLong >= 9) nm = newMoonDay(k - 1);
    return nm;
  }

  // Chỉ số tháng nhuận (offset) sau tháng 11 bắt đầu ngày a11
  function leapMonthOffset(a11) {
    const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last = 0;
    let i = 1;
    let arc = sunLongitude(newMoonDay(k + i));
    for (;;) {
      last = arc;
      i += 1;
      arc = sunLongitude(newMoonDay(k + i));
      if (!(arc !== last && i < 14)) break;
    }
    return i - 1;
  }

  // ---- Chuyển đổi Âm -> Dương ----
  // Trả về JDN ngày mùng 1 của tháng âm (lunarM, lunarLeap) năm lunarY, hoặc null
  // nếu tháng nhuận được yêu cầu nhưng năm đó không có.
  function lunarMonthStartJd(lunarD, lunarM, lunarY, lunarLeap) {
    let a11, b11;
    if (lunarM < 11) {
      a11 = lunarMonth11(lunarY - 1);
      b11 = lunarMonth11(lunarY);
    } else {
      a11 = lunarMonth11(lunarY);
      b11 = lunarMonth11(lunarY + 1);
    }
    const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    let off = lunarM - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) {
      const leapOff = leapMonthOffset(a11);
      const leapM = leapOff - 2 < 0 ? leapOff - 2 + 12 : leapOff - 2;
      if (lunarLeap && lunarM !== leapM) return null;
      if (lunarLeap || off >= leapOff) off += 1;
    } else if (lunarLeap) {
      return null; // năm không có tháng nhuận
    }
    return newMoonDay(k + off);
  }

  function lunarToSolarRaw(lDay, lMonth, lYear, isLeap) {
    const start = lunarMonthStartJd(lDay, lMonth, lYear, isLeap ? 1 : 0);
    if (start == null) return null;
    return start + lDay - 1;
  }

  function nextRegularMonthStart(lYear, lMonth) {
    if (lMonth === 12) return lunarMonthStartJd(1, 1, lYear + 1, 0);
    return lunarMonthStartJd(1, lMonth + 1, lYear, 0);
  }

  // Số ngày của tháng âm (29 hoặc 30)
  function lunarMonthDays(lYear, lMonth, isLeap) {
    const start = lunarMonthStartJd(1, lMonth, lYear, isLeap ? 1 : 0);
    if (start == null) return 0;
    const li = lunarLeapInfo(lYear);
    let nextStart = null;
    if (isLeap) {
      nextStart = nextRegularMonthStart(lYear, lMonth);
    } else if (li.hasLeap && li.leapMonth === lMonth) {
      // Tháng nhuận nằm ngay sau tháng thường cùng số
      nextStart = lunarMonthStartJd(1, lMonth, lYear, 1);
    } else {
      nextStart = nextRegularMonthStart(lYear, lMonth);
    }
    if (nextStart == null) return 0;
    return nextStart - start;
  }

  // Năm âm có tháng nhuận không, và tháng nhuận là tháng mấy (0 nếu không có)
  function lunarLeapInfo(lYear) {
    const a11 = lunarMonth11(lYear - 1);
    const b11 = lunarMonth11(lYear);
    if (b11 - a11 <= 365) return { hasLeap: false, leapMonth: 0 };
    const leapOff = leapMonthOffset(a11);
    let leapM = leapOff - 2;
    if (leapM < 0) leapM += 12;
    return { hasLeap: true, leapMonth: leapM };
  }

  function lunarToSolar(lDay, lMonth, lYear, isLeap) {
    let jd = lunarToSolarRaw(lDay, lMonth, lYear, isLeap);
    let mappedFromLeap = false;
    if (jd == null && isLeap) {
      jd = lunarToSolarRaw(lDay, lMonth, lYear, false);
      mappedFromLeap = true;
    }
    if (jd == null) return null;
    const days = lunarMonthDays(lYear, lMonth, isLeap && !mappedFromLeap);
    if (lDay < 1 || (days > 0 && lDay > days)) return null;
    const d = jdToDate(jd);
    return { day: d.day, month: d.month, year: d.year, adjustedTo29: false, mappedFromLeap };
  }

  // Tìm ngày dương gần nhất (>= fromDate) ứng với ngày âm (lDay/lMonth[/nhuận]).
  function nextSolarDateForLunar(lDay, lMonth, isLeap, fromDate) {
    const from = fromDate || {};
    const fromJd = jdFromDate(from.day || 1, from.month || 1, from.year || 2000);
    const startYear = (from.year || 2000) - 1;
    for (let y = startYear; y <= startYear + 8; y++) {
      let jd = lunarToSolarRaw(lDay, lMonth, y, isLeap ? 1 : 0);
      let mappedFromLeap = false;
      if (jd == null && isLeap) {
        jd = lunarToSolarRaw(lDay, lMonth, y, 0);
        mappedFromLeap = true;
      }
      if (jd == null) continue;
      const days = lunarMonthDays(y, lMonth, isLeap && !mappedFromLeap);
      let effDay = lDay;
      let adjustedTo29 = false;
      if (days > 0 && effDay > days) {
        effDay = days;
        adjustedTo29 = true;
      }
      const candJd = jd - lDay + effDay; // startJd + effDay - 1
      if (candJd < fromJd) continue;
      const d = jdToDate(candJd);
      return {
        day: d.day, month: d.month, year: d.year,
        lunarYear: y, adjustedTo29, mappedFromLeap
      };
    }
    return null;
  }

  // ---- Chuyển đổi Dương -> Âm (port S2L) ----
  function solarToLunar(day, month, year) {
    const dayNumber = jdFromDate(day, month, year);
    const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = newMoonDay(k + 1);
    if (monthStart > dayNumber) monthStart = newMoonDay(k);
    const a11_0 = lunarMonth11(year);
    let a11 = a11_0;
    let b11 = a11_0;
    let lunarYear;
    if (a11 >= monthStart) {
      lunarYear = year;
      a11 = lunarMonth11(year - 1);
    } else {
      lunarYear = year + 1;
      b11 = lunarMonth11(year + 1);
    }
    const lunarDay = dayNumber - monthStart + 1;
    const diff = INT((monthStart - a11) / 29);
    let lunarLeap = 0;
    let lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      const leapMonthDiff = leapMonthOffset(a11);
      if (diff >= leapMonthDiff) {
        lunarMonth = diff + 10;
        if (diff === leapMonthDiff) lunarLeap = 1;
      }
    }
    if (lunarMonth > 12) lunarMonth -= 12;
    if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
    return { day: lunarDay, month: lunarMonth, year: lunarYear, isLeap: !!lunarLeap, jd: dayNumber };
  }

  // ---- Can Chi ----
  function yearStemIndex(lYear) {
    return ((lYear - 4) % 10 + 10) % 10;
  }
  function canChiYear(lYear) {
    const i = yearStemIndex(lYear);
    const j = ((lYear - 4) % 12 + 12) % 12;
    return CAN[i] + ' ' + CHI[j];
  }
  function canChiMonth(lMonth, lYear) {
    const ys = yearStemIndex(lYear);
    const base = (2 + (ys % 5) * 2) % 10;
    const stem = (base + (lMonth - 1)) % 10;
    const chi = (lMonth + 1) % 12;
    return CAN[stem] + ' ' + CHI[chi];
  }
  function dayStemIndex(jd) {
    return ((jd + 9) % 10 + 10) % 10;
  }
  function chiIndexOfDay(jd) {
    return ((jd + 1) % 12 + 12) % 12;
  }
  function canChiDay(jd) {
    return CAN[dayStemIndex(jd)] + ' ' + CHI[chiIndexOfDay(jd)];
  }
  function hourChiIndex(hour) {
    return Math.floor(((hour % 24) + 1) / 2) % 12;
  }
  function canChiHour(jd, hour) {
    const chiIdx = hourChiIndex(hour);
    const base = (dayStemIndex(jd) % 5) * 2;
    const stem = (base + chiIdx) % 10;
    return CAN[stem] + ' ' + CHI[chiIdx];
  }

  // ---- Tiết khí (chỉ phục vụ hiển thị; KHÔNG đụng thuật toán lõi Âm lịch) ----
  // Lấy mẫu kinh độ Mặt Trời ở CUỐI ngày dân sự jd (= 00:00 ICT của ngày jd+1)
  // để ngày chứa thời điểm giao tiết mang tên tiết khí mới — khớp lịch VN.
  function termIndexAt(jd) {
    const lambda = sunLongDeg(jd + 1);
    const rel = ((lambda - 315) % 360 + 360) % 360;
    return INT(rel / 15) % 24;
  }
  // Chỉ số tiết khí tại thời điểm phân số x (x = jdn.f → f ngày sau 0h ICT của jdToDate)
  function termIndexAtFrac(x) {
    const lambda = sunLongDeg(x);
    const rel = ((lambda - 315) % 360 + 360) % 360;
    return INT(rel / 15) % 24;
  }
  // Nếu ngày dân sự jd là ngày bắt đầu tiết khí mới → 'HH:MM' giờ giao tiết (ICT); ngược lại null
  function termStartTime(jd) {
    const idxNow = termIndexAtFrac(jd + 1); // cuối ngày jd
    const idxPrev = termIndexAtFrac(jd);    // đầu ngày jd (= cuối ngày jd-1)
    if (idxNow === idxPrev) return null;
    let lo = jd, hi = jd + 1;
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2;
      if (termIndexAtFrac(mid) === idxPrev) lo = mid; else hi = mid;
    }
    const frac = ((lo + hi) / 2) - jd;
    let mins = Math.round(frac * 24 * 60);
    if (mins >= 1440) mins = 1439;
    const hh = INT(mins / 60), mm = mins % 60;
    return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function solarTerm(jd) {
    const idx = termIndexAt(jd);
    let nextJd = null;
    for (let d = 1; d <= 20; d++) {
      if (termIndexAt(jd + d) !== idx) { nextJd = jd + d; break; }
    }
    return { name: TERMS[idx], index: idx, nextJd };
  }
  function nextSolarTerm(jd) {
    const cur = solarTerm(jd);
    return { name: TERMS[(cur.index + 1) % 24], jd: cur.nextJd };
  }

  // ---- Giờ Hoàng Đạo / Hắc Đạo (tham khảo) ----
  function dayHours(jd, lunarMonthNum) {
    const dayChi = chiIndexOfDay(jd);
    const out = [];
    for (let s = 0; s < 12; s++) {
      const godIdx = (((dayChi + (lunarMonthNum || 1) + s) % 12) + 12) % 12;
      out.push({
        slot: s,
        chi: CHI[s],
        label: CHI_HOURS[s],
        hourRange: s === 0 ? '23h–1h' : (s * 2 - 1) + 'h–' + (s * 2 + 1) + 'h',
        startHour: s === 0 ? 23 : s * 2 - 1,
        endHour: s === 0 ? 1 : s * 2 + 1,
        god: HOUR_GODS[godIdx],
        hoangDao: godIdx < 6
      });
    }
    return out;
  }

  function dayOfficial(jd) {
    return DAY_OFFICIALS[((jd % 12) + 12) % 12];
  }
  function weekday(jd) {
    return WEEKDAYS[((jd + 1) % 7 + 7) % 7];
  }

  function solarInfo(day, month, year) {
    const jd = jdFromDate(day, month, year);
    const lunar = solarToLunar(day, month, year);
    const term = solarTerm(jd);
    const nextTerm = nextSolarTerm(jd);
    return {
      jd,
      solar: { day, month, year },
      lunar,
      weekday: weekday(jd),
      canChiDay: canChiDay(jd),
      dayOfficial: dayOfficial(jd),
      canChiYear: lunar ? canChiYear(lunar.year) : null,
      canChiMonth: lunar ? canChiMonth(lunar.month, lunar.year) : null,
      solarTerm: term.name,
      solarTermTime: termStartTime(jd),
      nextSolarTerm: nextTerm.name,
      nextSolarTermJd: nextTerm.jd
    };
  }

  return {
    CAN, CHI, WEEKDAYS, TERMS, HOUR_GODS, DAY_OFFICIALS, CHI_HOURS,
    jdFromDate, jdToDate, newMoon, newMoonDay, sunLongitude, sunLongDeg,
    lunarMonth11, leapMonthOffset,
    solarToLunar, lunarToSolar, nextSolarDateForLunar,
    lunarMonthStartJd, lunarMonthDays, lunarLeapInfo,
    canChiYear, canChiMonth, canChiDay, canChiHour,
    chiIndexOfDay, dayStemIndex, hourChiIndex,
    dayHours, dayOfficial, weekday, solarTerm, nextSolarTerm, termStartTime, solarInfo,
    TZ
  };
});
