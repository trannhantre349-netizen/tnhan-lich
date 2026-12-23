/* js/views.js — Render 5 tab của TNhan Lịch.
   Chỉ dùng createElement/textContent (không innerHTML, không inline style). */
(function (root) {
  'use strict';
  const L = root.TNhanLunar;
  const H = root.TNhanHolidays;
  const S = root.TNhanStore;

  const CATS = S.CATEGORIES;

  function h(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function btn(label, cls, onClick) {
    const b = h('button', 'btn ' + (cls || ''), label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  function chip(text, cls) { return h('span', 'chip ' + (cls || ''), text); }

  function pad(n) { return String(n).padStart(2, '0'); }
  function dmy(d, m, y) { return pad(d) + '/' + pad(m) + '/' + y; }

  // Trạng thái dùng chung do app.js quản lý
  const state = {
    tab: 'today',
    viewDate: null, // {day,month,year} ngày đang xem (mặc định hôm nay)
    calMonth: null, // {month,year} đang hiển thị ở tab lịch
    editingId: null,
    cdFilter: 'all',
    convResult: null
  };
  let activeCtx = null; // ctx của lần render gần nhất (cho shiftDay/shiftMonth)

  function todayJd() {
    const n = new Date();
    return L.jdFromDate(n.getDate(), n.getMonth() + 1, n.getFullYear());
  }

  // ============ TAB 1: HÔM NAY ============
  function renderToday(ctx) {
    const mount = document.getElementById('body-today');
    if (!mount) return;
    clear(mount);
    const jd = state.viewDate ? L.jdFromDate(state.viewDate.day, state.viewDate.month, state.viewDate.year) : todayJd();
    const d = L.jdToDate(jd);
    const info = L.solarInfo(d.day, d.month, d.year);
    const lun = info.lunar;
    const holidays = H.getHolidayOn(jd);
    const caDao = H.getCaDao(jd);

    // Thanh ngày
    const nav = h('div', 'day-nav');
    nav.appendChild(btn('‹ Hôm qua', 'btn-ghost', () => shiftDay(-1)));
    const todayBtn = btn('Hôm nay', 'btn-ghost', () => { state.viewDate = null; render(ctx); });
    nav.appendChild(todayBtn);
    nav.appendChild(btn('Ngày mai ›', 'btn-ghost', () => shiftDay(1)));
    mount.appendChild(nav);

    // Tờ lịch bloc
    const bloc = h('section', 'bloc');
    const blocHead = h('div', 'bloc-head');
    blocHead.appendChild(h('span', 'bloc-weekday', info.weekday));
    const isToday = jd === todayJd();
    if (isToday) blocHead.appendChild(chip('Hôm nay', 'chip-red'));
    bloc.appendChild(blocHead);

    const solarRow = h('div', 'bloc-solar');
    solarRow.appendChild(h('span', 'bloc-day', String(d.day)));
    solarRow.appendChild(h('span', 'bloc-my', 'Tháng ' + d.month + ' năm ' + d.year));
    bloc.appendChild(solarRow);

    const lunRow = h('div', 'bloc-lunar');
    const lparts = [lun.day + '/' + lun.month + (lun.isLeap ? ' (nhuận)' : '')];
    lunRow.appendChild(h('span', 'bloc-lun-day', lparts[0] + ' âm'));
    lunRow.appendChild(h('span', 'bloc-canChi', 'Năm ' + info.canChiYear + ' · Tháng ' + info.canChiMonth + ' · Ngày ' + info.canChiDay));
    bloc.appendChild(lunRow);

    const meta = h('div', 'bloc-meta');
    meta.appendChild(h('span', '', 'Tiết khí: ' + info.solarTerm + (info.solarTermTime ? ' (' + info.solarTermTime + ')' : '')));
    meta.appendChild(h('span', '', 'Tiết kế tiếp: ' + info.nextSolarTerm));
    if (lun.day === 1) meta.appendChild(chip('Mùng 1', 'chip-red'));
    if (lun.day === 15) meta.appendChild(chip('Rằm', 'chip-gold'));
    holidays.forEach((hh) => meta.appendChild(chip(hh.name, 'chip-red')));
    bloc.appendChild(meta);
    mount.appendChild(bloc);

    // Ca dao
    mount.appendChild(h('p', 'ca-dao', '“' + caDao + '”'));

    // Giờ tốt / giờ xấu
    const hoursCard = h('section', 'card');
    hoursCard.appendChild(h('h2', 'card-title', 'Giờ Hoàng Đạo / Hắc Đạo (tham khảo)'));
    hoursCard.appendChild(h('p', 'note', 'Mang tính tham khảo theo lịch truyền thống, chỉ để tham khảo, không phải lời khuyên.'));
    const now = new Date();
    const curChi = L.hourChiIndex(now.getHours());
    const grid = h('div', 'hours-grid');
    L.dayHours(jd, lun.month).forEach((hh) => {
      const cell = h('div', 'hour-cell ' + (hh.hoangDao ? 'hour-good' : 'hour-bad') + (hh.slot === curChi ? ' hour-now' : ''));
      cell.appendChild(h('span', 'hour-name', hh.chi));
      cell.appendChild(h('span', 'hour-time', hh.hourRange));
      cell.appendChild(h('span', 'hour-god', hh.god));
      grid.appendChild(cell);
    });
    hoursCard.appendChild(grid);
    mount.appendChild(hoursCard);

    // Đếm ngược ngắn: Tết + 2 sự kiện gần nhất
    const cdCard = h('section', 'card');
    cdCard.appendChild(h('h2', 'card-title', 'Sắp tới'));
    const tet = nextTetInfo(jd);
    if (tet) {
      const row = h('div', 'cd-row cd-tet');
      row.appendChild(h('span', 'cd-label', 'Tết ' + tet.lunarYear + ' (' + tet.canChi + ')'));
      row.appendChild(h('span', 'cd-days', tet.daysUntil === 0 ? 'Hôm nay!' : 'Còn ' + tet.daysUntil + ' ngày'));
      row.appendChild(h('span', 'cd-date', dmy(tet.day, tet.month, tet.year) + ' DL'));
      cdCard.appendChild(row);
    }
    const ups = upcomingList(jd, 3, true);
    ups.forEach((u) => {
      const row = h('div', 'cd-row');
      row.appendChild(h('span', 'cd-label', u.title));
      row.appendChild(h('span', 'cd-days', u.daysUntil === 0 ? 'Hôm nay!' : 'Còn ' + u.daysUntil + ' ngày'));
      row.appendChild(h('span', 'cd-date', u.when));
      cdCard.appendChild(row);
    });
    mount.appendChild(cdCard);
  }

  function shiftDay(delta) {
    const base = state.viewDate || (() => { const n = new Date(); return { day: n.getDate(), month: n.getMonth() + 1, year: n.getFullYear() }; })();
    const jd = L.jdFromDate(base.day, base.month, base.year) + delta;
    const d = L.jdToDate(jd);
    state.viewDate = { day: d.day, month: d.month, year: d.year };
    render(activeCtx);
  }

  function nextTetInfo(fromJd) {
    const from = L.jdToDate(fromJd);
    const r = L.nextSolarDateForLunar(1, 1, false, { day: from.day, month: from.month, year: from.year });
    if (!r) return null;
    const jd = L.jdFromDate(r.day, r.month, r.year);
    return {
      day: r.day, month: r.month, year: r.year,
      lunarYear: r.lunarYear,
      canChi: L.canChiYear(r.lunarYear),
      daysUntil: jd - fromJd
    };
  }

  // Danh sách sự kiện sắp tới: ngày lễ + kỷ niệm, gộp sort theo daysUntil
  function upcomingList(fromJd, limit, includeHolidays) {
    const out = [];
    const horizon = fromJd + 400;
    if (includeHolidays) {
      H.getHolidaysBetween(fromJd, horizon).forEach((hh) => {
        out.push({
          kind: 'holiday', category: hh.category === 'Tet' ? 'Tet' : 'Le',
          title: hh.name, when: dmy(hh.day, hh.month, hh.year),
          jd: hh.jd, daysUntil: hh.jd - fromJd
        });
      });
    }
    S.listEvents().forEach((ev) => {
      const occ = S.nextOccurrence(ev, fromJd);
      if (!occ) return;
      out.push({
        kind: 'event', category: 'Gia dinh', ev,
        title: ev.title + ' (' + (CATS[ev.category] || '') + ')',
        when: occ.label + (occ.adjustedTo29 ? ' (tháng thiếu, tính ngày 29)' : '') + (occ.mappedFromLeap ? ' (không có tháng nhuận, tính tháng thường)' : ''),
        jd: occ.jd, daysUntil: occ.daysUntil
      });
    });
    out.sort((a, b) => a.daysUntil - b.daysUntil);
    return out.slice(0, limit || 20);
  }

  // ============ TAB 2: LỊCH THÁNG ============
  function renderCalendar(ctx) {
    const mount = document.getElementById('body-calendar');
    if (!mount) return;
    clear(mount);
    const now = new Date();
    const cm = state.calMonth || { month: now.getMonth() + 1, year: now.getFullYear() };
    state.calMonth = cm;

    // Điều hướng tháng
    const nav = h('div', 'cal-nav');
    nav.appendChild(btn('‹', 'btn-ghost cal-arrow', () => shiftMonth(-1)));
    const title = h('h2', 'cal-title', 'Tháng ' + cm.month + '/' + cm.year);
    nav.appendChild(title);
    nav.appendChild(btn('›', 'btn-ghost cal-arrow', () => shiftMonth(1)));
    nav.appendChild(btn('Hôm nay', 'btn-ghost', () => { state.calMonth = null; render(ctx); }));
    mount.appendChild(nav);

    // Lưới 7 cột T2..CN
    const grid = h('div', 'cal-grid');
    ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].forEach((w) => grid.appendChild(h('div', 'cal-dow', w)));

    const first = L.jdFromDate(1, cm.month, cm.year);
    const firstDow = (L.weekday(first) === 'Chủ Nhật') ? 6 : ['Thứ Hai','Thứ Ba','Thứ Tư','Thứ Năm','Thứ Sáu','Thứ Bảy'].indexOf(L.weekday(first));
    const daysInMonth = new Date(cm.year, cm.month, 0).getDate();
    const todayJ = todayJd();
    // Ngày đang chọn: chỉ hợp lệ khi thuộc tháng đang hiển thị (tránh 31/1 nhảy cóc sang tháng khác)
    const selJd = (state.viewDate && state.viewDate.month === cm.month && state.viewDate.year === cm.year)
      ? L.jdFromDate(state.viewDate.day, state.viewDate.month, state.viewDate.year)
      : todayJ;

    // Sự kiện & lễ theo jd
    const marks = new Map(); // jd -> [{cls,label}]
    function addMark(jd, cls, label) {
      if (!marks.has(jd)) marks.set(jd, []);
      marks.get(jd).push({ cls, label });
    }
    H.getHolidaysBetween(first - 7, first + daysInMonth * 1 + 14).forEach((hh) => {
      if (hh.jd < first - 7 || hh.jd > first + daysInMonth + 14) return;
      addMark(hh.jd, 'mark-holiday', hh.name);
    });
    // mùng 1 & rằm
    for (let jd = first - 7; jd <= first + daysInMonth + 14; jd++) {
      const lu = L.solarToLunar(...(() => { const dd = L.jdToDate(jd); return [dd.day, dd.month, dd.year]; })());
      if (!lu) continue;
      if (lu.day === 1) addMark(jd, 'mark-tiet', 'Mùng 1');
      if (lu.day === 15) addMark(jd, 'mark-ram', 'Rằm');
    }
    // kỷ niệm: đánh dấu các lần xảy ra trong khoảng đang hiển thị
    const evMarks = new Map();
    const markFrom = first - 7;
    const markTo = first + daysInMonth + 14;
    const yFrom = L.jdToDate(markFrom).year;
    const yTo = L.jdToDate(markTo).year;
    S.listEvents().forEach((ev) => {
      const put = (jd) => {
        if (jd >= markFrom && jd <= markTo) {
          if (!evMarks.has(jd)) evMarks.set(jd, []);
          evMarks.get(jd).push(ev.title);
        }
      };
      if (ev.calendarType === 'solar') {
        for (let y = Math.max(yFrom - 1, ev.year != null ? ev.year : yFrom - 1); y <= (ev.year != null ? ev.year : yTo + 1); y++) {
          if (ev.year != null && y !== ev.year) break;
          const jd = L.jdFromDate(ev.day, ev.month, y);
          const dd = L.jdToDate(jd);
          if (dd.day === ev.day && dd.month === ev.month) put(jd);
          if (y > markTo + 400) break;
        }
      } else {
        // duyệt các năm âm phủ khoảng hiển thị
        const luFrom = L.solarToLunar(...(() => { const dd = L.jdToDate(markFrom); return [dd.day, dd.month, dd.year]; })());
        for (let ly = luFrom.year - 1; ly <= luFrom.year + 2; ly++) {
          if (ev.year != null && ly !== ev.year) continue;
          let jd = L.lunarToSolar(ev.day, ev.month, ly, !!ev.isLeap);
          if (!jd && ev.day === 30) jd = L.lunarToSolar(29, ev.month, ly, !!ev.isLeap); // tháng thiếu: lùi về ngày 29
          if (!jd) continue;
          const j = L.jdFromDate(jd.day, jd.month, jd.year);
          put(j);
        }
      }
    });

    for (let i = 0; i < firstDow; i++) grid.appendChild(h('div', 'cal-cell cal-empty'));
    for (let day = 1; day <= daysInMonth; day++) {
      const jd = first + day - 1;
      const lu = L.solarToLunar(day, cm.month, cm.year);
      const dow = L.weekday(jd);
      const mk0 = marks.get(jd) || [];
      const hasHoliday = mk0.some((mm) => mm.cls === 'mark-holiday');
      const isM1 = lu.day === 1;
      const isRam = lu.day === 15;
      const cls = 'cal-cell'
        + (jd === todayJ ? ' cal-today' : '')
        + (jd === selJd ? ' cal-selected' : '')
        + ((dow === 'Chủ Nhật' || hasHoliday) ? ' cal-red' : '')
        + (isM1 ? ' cal-tiet' : '')
        + (isRam ? ' cal-ramday' : '');
      const cell = h('button', cls, '');
      cell.type = 'button';
      cell.dataset.jd = String(jd);
      const num = h('span', 'cal-solar' + (dow === 'Chủ Nhật' ? ' cal-sun' : ''), String(day));
      cell.appendChild(num);
      const lunTxt = isM1 ? '1/' + lu.month : String(lu.day);
      cell.appendChild(h('span', 'cal-lunar', lunTxt + (lu.isLeap ? '*' : '')));
      const mk = mk0;
      if (mk.length || (evMarks.get(jd) || []).length) {
        const dots = h('span', 'cal-dots');
        mk.forEach((m) => dots.appendChild(h('i', 'dot ' + m.cls)));
        (evMarks.get(jd) || []).forEach(() => dots.appendChild(h('i', 'dot dot-event')));
        cell.appendChild(dots);
      }
      cell.addEventListener('click', () => {
        state.viewDate = { day, month: cm.month, year: cm.year };
        render(activeCtx);
      });
      grid.appendChild(cell);
    }
    mount.appendChild(grid);

    // Chi tiết ngày đang chọn
    const detailMount = h('div', 'cal-detail');
    mount.appendChild(detailMount);
    renderDayDetail(detailMount, selJd, ctx);
  }

  function shiftMonth(delta) {
    const cm = state.calMonth || { month: new Date().getMonth() + 1, year: new Date().getFullYear() };
    let m = cm.month + delta, y = cm.year;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    state.calMonth = { month: m, year: y };
    render(activeCtx);
  }

  function renderDayDetail(mount, jd, ctx) {
    clear(mount);
    const d = L.jdToDate(jd);
    const info = L.solarInfo(d.day, d.month, d.year);
    const lun = info.lunar;
    const card = h('section', 'card day-detail');
    card.appendChild(h('h2', 'card-title', dmy(d.day, d.month, d.year) + ' — ' + info.weekday));
    const rows = [
      ['Dương lịch', dmy(d.day, d.month, d.year)],
      ['Âm lịch', lun.day + '/' + lun.month + (lun.isLeap ? ' (nhuận)' : '') + ' năm ' + lun.year],
      ['Can Chi', 'Ngày ' + info.canChiDay + ' · Tháng ' + info.canChiMonth + ' · Năm ' + info.canChiYear],
      ['Tiết khí', info.solarTerm + (info.solarTermTime ? ' (' + info.solarTermTime + ')' : '')],
      ['Trực ngày (tham khảo)', info.dayOfficial]
    ];
    rows.forEach((r) => {
      const row = h('div', 'dl-row');
      row.appendChild(h('span', 'dl-k', r[0]));
      row.appendChild(h('span', 'dl-v', r[1]));
      card.appendChild(row);
    });
    const hol = H.getHolidayOn(jd);
    if (hol.length) {
      const hr = h('div', 'dl-row');
      hr.appendChild(h('span', 'dl-k', 'Ngày lễ'));
      hr.appendChild(h('span', 'dl-v', hol.map((x) => x.name).join(', ')));
      card.appendChild(hr);
    }

    // Sự kiện trong ngày
    const evs = S.listEvents().filter((ev) => {
      // kiểm tra ngày dương hoặc âm trùng
      if (ev.calendarType === 'solar') {
        return ev.day === d.day && ev.month === d.month && (ev.year == null || ev.year === d.year);
      }
      return lun && ev.day === lun.day && ev.month === lun.month && !!ev.isLeap === !!lun.isLeap && (ev.year == null || ev.year === lun.year);
    });
    if (evs.length) {
      card.appendChild(h('h3', 'sub-title', 'Kỷ niệm trong ngày'));
      evs.forEach((ev) => card.appendChild(eventRow(ev, ctx)));
    }
    card.appendChild(btn('+ Thêm kỷ niệm vào ngày này', 'btn btn-primary', () => {
      state.prefill = { calendarType: 'solar', day: d.day, month: d.month, year: d.year };
      goTab('events', ctx);
    }));
    mount.appendChild(card);
  }

  // ============ TAB 3: ĐẾM NGƯỢC ============
  function renderCountdown(ctx) {
    const mount = document.getElementById('body-countdown');
    if (!mount) return;
    clear(mount);
    const jd = todayJd();

    // Card Tết nổi bật
    const tet = nextTetInfo(jd);
    if (tet) {
      const card = h('section', 'card cd-hero');
      card.appendChild(h('h2', 'card-title', 'Tết Nguyên Đán sắp tới'));
      card.appendChild(h('p', 'cd-hero-year', 'Năm ' + tet.lunarYear + ' — ' + tet.canChi));
      card.appendChild(h('p', 'cd-hero-days', tet.daysUntil === 0 ? 'Hôm nay!' : 'Còn ' + tet.daysUntil + ' ngày'));
      card.appendChild(h('p', 'note', 'Mùng 1 rơi vào ' + dmy(tet.day, tet.month, tet.year) + ' (dương lịch)'));
      mount.appendChild(card);
    }

    // Bộ lọc
    const filters = h('div', 'filter-row');
    [['all', 'Tất cả'], ['Tet', 'Lễ Tết'], ['Le', 'Lễ thường'], ['Gia dinh', 'Gia đình']].forEach(([k, label]) => {
      const b = btn(label, 'btn-ghost' + (state.cdFilter === k ? ' is-active' : ''), () => { state.cdFilter = k; render(ctx); });
      filters.appendChild(b);
    });
    mount.appendChild(filters);

    const list = h('div', 'cd-list');
    const items = upcomingList(jd, 60, true).filter((u) => {
      if (state.cdFilter === 'all') return true;
      if (state.cdFilter === 'Tet') return u.category === 'Tet';
      if (state.cdFilter === 'Le') return u.category === 'Le';
      return u.kind === 'event';
    });
    if (!items.length) list.appendChild(h('p', 'note', 'Không có mục nào phù hợp.'));
    items.forEach((u) => {
      const row = h('div', 'cd-row' + (u.daysUntil === 0 ? ' cd-today' : ''));
      row.appendChild(h('span', 'cd-cat ' + (u.category === 'Tet' ? 'cat-tet' : u.category === 'Le' ? 'cat-le' : 'cat-ev'), u.kind === 'event' ? 'Kỷ niệm' : (u.category === 'Tet' ? 'Lễ Tết' : 'Lễ')));
      row.appendChild(h('span', 'cd-label', u.title));
      row.appendChild(h('span', 'cd-days', u.daysUntil === 0 ? 'Hôm nay!' : 'Còn ' + u.daysUntil + ' ngày'));
      row.appendChild(h('span', 'cd-date', u.when));
      if (u.kind === 'event' && u.ev) {
        const icsBtn = btn('.ics', 'btn-ghost btn-mini', () => {
          S.downloadFile(safeName(u.ev.title) + '.ics', S.eventToICS(u.ev), 'text/calendar');
        });
        row.appendChild(icsBtn);
      }
      list.appendChild(row);
    });
    mount.appendChild(list);
  }

  function safeName(s) {
    return String(s).replace(/[^\w\dÀ-ỹ -]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'nhan-ky-niem';
  }

  // ============ TAB 4: KỶ NIỆM ============
  function renderEvents(ctx) {
    const mount = document.getElementById('body-events');
    if (!mount) return;
    clear(mount);

    // Form
    const form = h('section', 'card');
    form.appendChild(h('h2', 'card-title', state.editingId ? 'Sửa kỷ niệm' : 'Thêm kỷ niệm / sinh nhật / ngày giỗ'));

    const grid = h('div', 'form-grid');
    const titleInput = h('input', 'input');
    titleInput.type = 'text'; titleInput.maxLength = 120; titleInput.placeholder = 'Ví dụ: Sinh nhật mẫu';
    grid.appendChild(field('Tiêu đề', titleInput));

    const catSel = document.createElement('select');
    catSel.className = 'input';
    Object.keys(CATS).forEach((k) => {
      const o = document.createElement('option');
      o.value = k; o.textContent = CATS[k];
      catSel.appendChild(o);
    });
    grid.appendChild(field('Nhóm', catSel));

    const typeWrap = h('div', 'seg');
    const radioSolar = radio('solar', 'Dương lịch', 'ev-cal');
    const radioLunar = radio('lunar', 'Âm lịch', 'ev-cal');
    typeWrap.appendChild(radioSolar.label);
    typeWrap.appendChild(radioLunar.label);
    grid.appendChild(field('Loại ngày', typeWrap));

    const dayInput = numInput(1, 31, 1);
    const monthInput = numInput(1, 12, 1);
    const yearInput = numInput(1900, 2200, '');
    yearInput.placeholder = 'VD: 1990 (tùy chọn)';
    const rowDate = h('div', 'form-row3');
    rowDate.appendChild(field('Ngày', dayInput));
    rowDate.appendChild(field('Tháng', monthInput));
    rowDate.appendChild(field('Năm (tùy chọn)', yearInput));
    grid.appendChild(rowDate);

    const leapWrap = h('label', 'check-row');
    const leapChk = document.createElement('input');
    leapChk.type = 'checkbox';
    leapWrap.appendChild(leapChk);
    leapWrap.appendChild(h('span', '', 'Là tháng nhuận (chỉ khi năm âm có tháng nhuận)'));
    const leapHint = h('p', 'note', '');
    grid.appendChild(leapWrap);
    grid.appendChild(leapHint);

    const noteInput = document.createElement('textarea');
    noteInput.className = 'input'; noteInput.rows = 2; noteInput.maxLength = 500;
    noteInput.placeholder = 'Ghi chú (tùy chọn)';
    grid.appendChild(field('Ghi chú', noteInput));

    const errBox = h('p', 'alert alert-error is-hidden', '');
    const actions = h('div', 'actions');
    const saveBtn = btn('Lưu kỷ niệm', 'btn btn-primary', save);
    const cancelBtn = btn('Hủy', 'btn btn-ghost', () => { state.editingId = null; state.prefill = null; render(ctx); });
    const delBtn = btn('Xóa mục này', 'btn btn-danger is-hidden', deleteCurrent);
    actions.appendChild(saveBtn); actions.appendChild(cancelBtn); actions.appendChild(delBtn);

    function radio(val, label, name) {
      const lab = document.createElement('label');
      lab.className = 'check-row';
      const r = document.createElement('input');
      r.type = 'radio'; r.name = name; r.value = val; r.checked = (val === 'solar');
      lab.appendChild(r);
      lab.appendChild(h('span', '', label));
      return { label: lab, input: r };
    }
    function field(label, input) {
      const w = h('div', 'field');
      const lab = h('label', 'field-label', label);
      w.appendChild(lab); w.appendChild(input);
      return w;
    }
    function numInput(min, max, val) {
      const i = document.createElement('input');
      i.type = 'number'; i.className = 'input'; i.min = min; i.max = max;
      if (val !== '') i.value = val;
      return i;
    }

    // Prefill khi thêm từ chi tiết ngày / sửa
    let editing = null;
    if (state.editingId) editing = S.listEvents().find((e) => e.id === state.editingId) || null;
    if (editing) {
      titleInput.value = editing.title;
      catSel.value = editing.category;
      radioSolar.input.checked = editing.calendarType === 'solar';
      radioLunar.input.checked = editing.calendarType === 'lunar';
      dayInput.value = editing.day; monthInput.value = editing.month;
      if (editing.year != null) yearInput.value = editing.year;
      leapChk.checked = !!editing.isLeap;
      noteInput.value = editing.note || '';
      delBtn.classList.remove('is-hidden');
    } else if (state.prefill) {
      const p = state.prefill;
      radioSolar.input.checked = p.calendarType !== 'lunar';
      radioLunar.input.checked = p.calendarType === 'lunar';
      dayInput.value = p.day; monthInput.value = p.month;
      if (p.year != null) yearInput.value = p.year;
      state.prefill = null;
    }

    function currentType() { return radioLunar.input.checked ? 'lunar' : 'solar'; }
    function refreshLeapHint() {
      if (currentType() !== 'lunar') { leapWrap.classList.add('is-hidden'); leapHint.textContent = ''; return; }
      leapWrap.classList.remove('is-hidden');
      const y = Number(yearInput.value);
      if (!y) { leapHint.textContent = 'Nhập năm âm để biết năm đó có tháng nhuận không.'; leapChk.disabled = true; return; }
      const li = L.lunarLeapInfo(y);
      leapChk.disabled = !(li.hasLeap && li.leapMonth === Number(monthInput.value));
      if (leapChk.disabled) leapChk.checked = false;
      leapHint.textContent = li.hasLeap
        ? 'Năm ' + y + ' có tháng ' + li.leapMonth + ' nhuận.' + (li.leapMonth === Number(monthInput.value) ? ' Tháng này đang chọn chính là tháng nhuận.' : '')
        : 'Năm ' + y + ' không có tháng nhuận.';
    }
    [radioSolar.input, radioLunar.input, monthInput, yearInput].forEach((el) => el.addEventListener('change', refreshLeapHint));
    monthInput.addEventListener('input', refreshLeapHint);
    yearInput.addEventListener('input', refreshLeapHint);
    refreshLeapHint();

    function save() {
      errBox.classList.add('is-hidden');
      const input = {
        title: titleInput.value,
        calendarType: currentType(),
        day: Number(dayInput.value),
        month: Number(monthInput.value),
        year: yearInput.value === '' ? null : Number(yearInput.value),
        isLeap: currentType() === 'lunar' && leapChk.checked,
        category: catSel.value,
        note: noteInput.value
      };
      const res = state.editingId ? S.updateEvent(state.editingId, input) : S.addEvent(input);
      if (!res.ok) { errBox.textContent = res.error; errBox.classList.remove('is-hidden'); return; }
      state.editingId = null;
      render(ctx);
    }
    function deleteCurrent() {
      if (!state.editingId) return;
      S.removeEvent(state.editingId);
      state.editingId = null;
      render(ctx);
    }

    form.appendChild(grid);
    form.appendChild(errBox);
    form.appendChild(actions);
    mount.appendChild(form);

    // Danh sách
    const listCard = h('section', 'card');
    listCard.appendChild(h('h2', 'card-title', 'Danh sách kỷ niệm (' + S.listEvents().length + ')'));
    const list = h('div', 'ev-list');
    const events = S.listEvents();
    if (!events.length) list.appendChild(h('p', 'note', 'Chưa có kỷ niệm nào. Dữ liệu chỉ lưu trên thiết bị này.'));
    // sort theo ngày dương sắp tới
    const jd0 = todayJd();
    const decorated = events.map((ev) => ({ ev, occ: S.nextOccurrence(ev, jd0) })).sort((a, b) => (a.occ ? a.occ.daysUntil : 9999) - (b.occ ? b.occ.daysUntil : 9999));
    decorated.forEach(({ ev, occ }) => {
      list.appendChild(eventRow(ev, ctx, occ));
    });
    listCard.appendChild(list);
    mount.appendChild(listCard);

    // Nút xuất/import đặt ở settings; ở đây chỉ có nút xuất tất cả .ics
    const allCard = h('section', 'card');
    allCard.appendChild(h('h2', 'card-title', 'Xuất lịch'));
    allCard.appendChild(h('p', 'note', 'File .ics mở được bằng Lịch trên iPhone/Android để đặt nhắc chuông. Ngày âm được bung thành các ngày dương trong 5 năm tới.'));
    const icsAll = btn('Xuất tất cả (.ics)', 'btn btn-primary', () => {
      if (!S.listEvents().length) return;
      S.downloadFile('nhan-ky-niem.ics', S.eventsToICS(S.listEvents()), 'text/calendar');
    });
    allCard.appendChild(icsAll);
    mount.appendChild(allCard);
  }

  function eventRow(ev, ctx, occ) {
    const occInfo = occ || S.nextOccurrence(ev, todayJd());
    const row = h('div', 'ev-row');
    const main = h('div', 'ev-main');
    main.appendChild(h('span', 'ev-title', ev.title));
    const meta = [CATS[ev.category] || '', ev.calendarType === 'lunar' ? 'Âm ' : 'DL ', ev.day + '/' + ev.month + (ev.isLeap ? 'n' : '') + (ev.year != null ? '/' + ev.year : '')];
    main.appendChild(h('span', 'ev-meta', meta.join(' · ')));
    if (occInfo) {
      let ageTxt = '';
      if (ev.year != null && occInfo.year) {
        const age = occInfo.year - ev.year;
        if (age >= 0) ageTxt = ev.category === 'birthday' ? ' · ' + age + ' tuổi' : ' · ' + age + ' năm';
      }
      main.appendChild(h('span', 'ev-when', 'Sắp tới: ' + occInfo.label + ageTxt + (occInfo.adjustedTo29 ? ' (tháng thiếu, tính ngày 29)' : '') + (occInfo.mappedFromLeap ? ' (không có tháng nhuận, tính tháng thường)' : '')));
    }
    row.appendChild(main);
    const acts = h('div', 'ev-actions');
    acts.appendChild(btn('Sửa', 'btn btn-ghost btn-mini', () => { state.editingId = ev.id; render(ctx); }));
    acts.appendChild(btn('.ics', 'btn btn-ghost btn-mini', () => {
      S.downloadFile(safeName(ev.title) + '.ics', S.eventToICS(ev), 'text/calendar');
    }));
    acts.appendChild(btn('Xóa', 'btn btn-danger btn-mini', () => {
      if (root.confirm && root.confirm('Xóa kỷ niệm "' + ev.title + '"?')) { S.removeEvent(ev.id); render(ctx); }
    }));
    row.appendChild(acts);
    return row;
  }

  // ============ TAB 5: ĐỔI NGÀY & CÀI ĐẶT ============
  function renderSettings(ctx) {
    const mount = document.getElementById('body-settings');
    if (!mount) return;
    clear(mount);

    // --- Bộ đổi ngày ---
    const conv = h('section', 'card');
    conv.appendChild(h('h2', 'card-title', 'Đổi ngày Dương ↔ Âm'));

    // Dương -> Âm
    conv.appendChild(h('h3', 'sub-title', 'Dương → Âm'));
    const d2a = h('div', 'conv-row');
    const iD = numInput(1, 31, new Date().getDate());
    const iM = numInput(1, 12, new Date().getMonth() + 1);
    const iY = numInput(1900, 2200, new Date().getFullYear());
    const goD2A = btn('Đổi', 'btn btn-primary', () => runD2A());
    const outD2A = h('p', 'conv-out', '');
    d2a.appendChild(iD); d2a.appendChild(h('span', 'conv-sep', '/')); d2a.appendChild(iM); d2a.appendChild(h('span', 'conv-sep', '/')); d2a.appendChild(iY); d2a.appendChild(goD2A);
    conv.appendChild(d2a);
    conv.appendChild(outD2A);
    function runD2A() {
      const d = Number(iD.value), m = Number(iM.value), y = Number(iY.value);
      const lu = L.solarToLunar(d, m, y);
      if (!lu) { outD2A.textContent = 'Ngày không hợp lệ.'; return; }
      const info = L.solarInfo(d, m, y);
      outD2A.textContent = 'Âm: ' + lu.day + '/' + lu.month + (lu.isLeap ? ' (nhuận)' : '') + '/' + lu.year +
        ' · ' + info.weekday + ' · Ngày ' + info.canChiDay + ' · Tháng ' + info.canChiMonth + ' · Năm ' + info.canChiYear;
    }
    iD.addEventListener('change', runD2A); iM.addEventListener('change', runD2A); iY.addEventListener('change', runD2A);

    // Âm -> Dương
    conv.appendChild(h('h3', 'sub-title', 'Âm → Dương'));
    const a2d = h('div', 'conv-row');
    const iAD = numInput(1, 30, 1);
    const iAM = numInput(1, 12, 1);
    const iAY = numInput(1900, 2200, new Date().getFullYear());
    const iALeap = document.createElement('input');
    iALeap.type = 'checkbox'; iALeap.className = 'conv-check';
    const leapLab = h('label', 'check-row conv-leap');
    leapLab.appendChild(iALeap); leapLab.appendChild(h('span', '', 'Tháng nhuận'));
    const goA2D = btn('Đổi', 'btn btn-primary', () => runA2D());
    const outA2D = h('p', 'conv-out', '');
    a2d.appendChild(iAD); a2d.appendChild(h('span', 'conv-sep', '/')); a2d.appendChild(iAM); a2d.appendChild(h('span', 'conv-sep', '/')); a2d.appendChild(iAY);
    conv.appendChild(a2d);
    conv.appendChild(leapLab);
    const a2dRow2 = h('div', 'conv-row'); a2dRow2.appendChild(goA2D);
    conv.appendChild(a2dRow2);
    conv.appendChild(outA2D);
    function runA2D() {
      const r = L.lunarToSolar(Number(iAD.value), Number(iAM.value), Number(iAY.value), iALeap.checked);
      if (!r) { outA2D.textContent = 'Không có ngày âm này (có thể năm không có tháng nhuận, hoặc ngày 30 của tháng thiếu).'; return; }
      const jd = L.jdFromDate(r.day, r.month, r.year);
      const info = L.solarInfo(r.day, r.month, r.year);
      outA2D.textContent = 'Dương: ' + dmy(r.day, r.month, r.year) + ' · ' + info.weekday +
        ' · Ngày ' + info.canChiDay + ' · Tháng ' + info.canChiMonth + ' · Năm ' + info.canChiYear;
    }
    mount.appendChild(conv);

    // --- Giao diện ---
    const ui = h('section', 'card');
    ui.appendChild(h('h2', 'card-title', 'Giao diện & chữ'));
    const themeRow = h('div', 'seg-row');
    themeRow.appendChild(h('span', 'seg-label', 'Giao diện:'));
    const themes = [['system', 'Hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']];
    const themeBtns = {};
    themes.forEach(([v, label]) => {
      const b = btn(label, 'btn-ghost btn-mini' + (S.getSettings().theme === v ? ' is-active' : ''), () => {
        S.setSettings({ theme: v });
        applySettings(ctx);
        renderSettings(ctx);
      });
      themeBtns[v] = b;
      themeRow.appendChild(b);
    });
    ui.appendChild(themeRow);

    const fontRow = h('div', 'seg-row');
    fontRow.appendChild(h('span', 'seg-label', 'Cỡ chữ:'));
    const fonts = [['md', 'Thường (A)'], ['lg', 'Lớn (A+)'], ['xl', 'Rất lớn (A++)']];
    fonts.forEach(([v, label]) => {
      const b = btn(label, 'btn-ghost btn-mini' + (S.getSettings().font === v ? ' is-active' : ''), () => {
        S.setSettings({ font: v });
        applySettings(ctx);
        renderSettings(ctx);
      });
      fontRow.appendChild(b);
    });
    ui.appendChild(fontRow);
    ui.appendChild(h('p', 'note', 'Cỡ chữ "Rất lớn" giúp người lớn tuổi dễ đọc hơn.'));
    mount.appendChild(ui);

    // --- Sao lưu ---
    const bk = h('section', 'card');
    bk.appendChild(h('h2', 'card-title', 'Sao lưu & khôi phục'));
    bk.appendChild(h('p', 'note', 'Dữ liệu kỷ niệm chỉ lưu trên thiết bị này (localStorage). Hãy xuất file .json định kỳ để chuyển sang máy khác hoặc máy của người thân.'));
    const bkRow = h('div', 'actions');
    bkRow.appendChild(btn('Xuất sao lưu (.json)', 'btn btn-primary', () => {
      S.downloadFile('nhan-lich-sao-luu.json', S.exportJSON(), 'application/json');
    }));
    const importBtn = btn('Nhập file .json', 'btn btn-ghost', () => fileInput.click());
    const fileInput = document.createElement('input');
    fileInput.type = 'file'; fileInput.accept = '.json,application/json';
    fileInput.className = 'visually-hidden';
    const mergeBtn = btn('Nhập & gộp', 'btn btn-ghost', () => doImport('merge'));
    const overBtn = btn('Nhập & ghi đè', 'btn btn-ghost', () => doImport('overwrite'));
    bkRow.appendChild(importBtn); bkRow.appendChild(mergeBtn); bkRow.appendChild(overBtn);
    bk.appendChild(bkRow);
    bk.appendChild(fileInput);
    const bkMsg = h('p', 'note', '');
    bk.appendChild(bkMsg);
    let pendingText = null;
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => { pendingText = String(rd.result || ''); bkMsg.textContent = 'Đã đọc "' + f.name + '". Chọn "Nhập & gộp" hoặc "Nhập & ghi đè".'; };
      rd.readAsText(f);
    });
    function doImport(mode) {
      if (pendingText == null) { bkMsg.textContent = 'Hãy chọn file .json trước.'; return; }
      const res = S.importJSON(pendingText, mode);
      if (!res.ok) { bkMsg.textContent = 'Lỗi: ' + res.error; return; }
      bkMsg.textContent = 'Đã nhập ' + res.imported + ' kỷ niệm' + (res.errors.length ? ' (bỏ qua ' + res.errors.length + ' mục lỗi)' : '') + '.';
      pendingText = null;
      fileInput.value = '';
      render(ctx);
    }
    mount.appendChild(bk);

    // --- Đồng bộ file GitHub ---
    const sync = h('section', 'card');
    sync.appendChild(h('h2', 'card-title', 'Đồng bộ file GitHub (data/family-events.json)'));
    sync.appendChild(h('p', 'note', 'Chỉ nên ghi tên ngắn gọn (VD: Giỗ ông nội, Sinh nhật mẹ) — không ghi SĐT, địa chỉ hay ghi chú riêng tư nếu repo để công khai.'));
    sync.appendChild(h('p', 'note', 'Quy trình 3 bước: 1) Xuất file → 2) Chép đè vào data/family-events.json trong repo → 3) git push. Máy khác mở app sẽ tự nhận ngày mới.'));
    const stripLab = h('label', 'check-row');
    const stripChk = document.createElement('input');
    stripChk.type = 'checkbox';
    stripChk.checked = true;
    stripLab.appendChild(stripChk);
    stripLab.appendChild(h('span', '', 'Bỏ ghi chú chi tiết khi xuất file GitHub'));
    sync.appendChild(stripLab);
    const syncRow = h('div', 'actions');
    syncRow.appendChild(btn('Xuất family-events.json', 'btn btn-primary', () => {
      S.downloadFile('family-events.json', S.buildRepoFamilyEventsPayload({ stripNotes: stripChk.checked }), 'application/json');
    }));
    const syncMsg = h('p', 'note', '');
    const checkBtn = btn('Kiểm tra cập nhật ngay', 'btn btn-ghost', () => {
      checkBtn.disabled = true;
      const p = (root.TNhanAppSync ? root.TNhanAppSync(true) : S.syncFromRepo());
      Promise.resolve(p).then((r) => {
        checkBtn.disabled = false;
        if (!r || !r.ok) { syncMsg.textContent = 'Không tải được file đồng bộ (offline hoặc file chưa có).'; return; }
        if (r.changed) {
          const n = (r.added || 0) + (r.updated || 0) + (r.removed || 0);
          syncMsg.textContent = 'Có thay đổi: +' + (r.added || 0) + ' mới, ' + (r.updated || 0) + ' sửa, ' + (r.removed || 0) + ' xóa.';
          render(ctx);
        } else {
          syncMsg.textContent = 'Đã có đủ ngày mới nhất.';
        }
      }).catch(() => { checkBtn.disabled = false; syncMsg.textContent = 'Lỗi khi đồng bộ.'; });
    });
    syncRow.appendChild(checkBtn);
    sync.appendChild(syncRow);
    sync.appendChild(syncMsg);
    mount.appendChild(sync);

    // --- Dữ liệu mẫu & xóa ---
    const data = h('section', 'card');
    data.appendChild(h('h2', 'card-title', 'Dữ liệu mẫu & xóa'));
    data.appendChild(h('p', 'note', 'Không tự tạo dữ liệu cá nhân. Bạn có thể nạp 2–3 ví dụ trung tính để thử, hoặc tự thêm kỷ niệm của mình.'));
    const dataRow = h('div', 'actions');
    dataRow.appendChild(btn('Nạp ví dụ mẫu', 'btn btn-ghost', () => {
      const samples = [
        { title: 'Sinh nhật mẫu', calendarType: 'solar', day: 15, month: 8, year: null, isLeap: false, category: 'birthday', note: 'Ví dụ minh họa' },
        { title: 'Ngày giỗ mẫu', calendarType: 'lunar', day: 15, month: 7, year: null, isLeap: false, category: 'memorial', note: 'Ví dụ minh họa (Âm lịch)' },
        { title: 'Kỷ niệm cưới mẫu', calendarType: 'solar', day: 20, month: 11, year: null, isLeap: false, category: 'anniversary', note: 'Ví dụ minh họa' }
      ];
      let n = 0;
      samples.forEach((s) => { if (S.addEvent(s).ok) n++; });
      render(ctx);
    }));
    dataRow.appendChild(btn('Xóa sạch dữ liệu cục bộ', 'btn btn-danger', armClear));
    data.appendChild(dataRow);
    const clearMsg = h('p', 'note', '');
    data.appendChild(clearMsg);
    let clearArmed = false;
    let clearTimer = null;
    function armClear() {
      if (!clearArmed) {
        clearArmed = true;
        clearMsg.textContent = 'Nhấn lần nữa để xác nhận xóa TOÀN BỘ kỷ niệm trên thiết bị này.';
        clearTimer = setTimeout(() => { clearArmed = false; clearMsg.textContent = ''; }, 5000);
        return;
      }
      clearTimeout(clearTimer);
      clearArmed = false;
      S.clearEvents();
      clearMsg.textContent = 'Đã xóa toàn bộ dữ liệu kỷ niệm.';
      render(ctx);
    }
    mount.appendChild(data);

    // --- Liên kết hệ sinh thái ---
    const links = h('section', 'card');
    links.appendChild(h('h2', 'card-title', 'Công cụ khác của TNhan'));
    const linkRow = h('div', 'actions');
    [['TNhan Office', 'https://trannhantre349-netizen.github.io/tnhan-office/'],
     ['TNhan PDF', 'https://trannhantre349-netizen.github.io/tnhan-pdf/'],
     ['TNhan Rescue', 'https://trannhantre349-netizen.github.io/tnhan-rescue/']].forEach(([label, url]) => {
      const a = h('a', 'btn btn-ghost', label);
      a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      linkRow.appendChild(a);
    });
    links.appendChild(linkRow);
    mount.appendChild(links);
  }

  function numInput(min, max, val) {
    const i = document.createElement('input');
    i.type = 'number'; i.className = 'input'; i.min = min; i.max = max;
    if (val !== '') i.value = val;
    return i;
  }

  // ============ ĐIỀU KHIỂN CHUNG ============
  function goTab(tab, ctx) {
    state.tab = tab;
    render(ctx);
  }

  function applySettings(ctx) {
    const s = S.getSettings();
    const de = document.documentElement;
    de.dataset.font = s.font;
    if (s.theme === 'system') de.removeAttribute('data-theme');
    else de.dataset.theme = s.theme;
  }

  function render(ctx) {
    activeCtx = ctx;
    // ẩn/hiện panel
    ['today', 'calendar', 'countdown', 'events', 'settings'].forEach((t) => {
      const p = document.getElementById('panel-' + t);
      if (p) p.classList.toggle('is-hidden', t !== state.tab);
      const b = document.getElementById('tab-' + t);
      if (b) {
        b.classList.toggle('is-active', t === state.tab);
        b.setAttribute('aria-selected', t === state.tab ? 'true' : 'false');
      }
    });
    if (state.tab === 'today') renderToday(ctx);
    else if (state.tab === 'calendar') renderCalendar(ctx);
    else if (state.tab === 'countdown') renderCountdown(ctx);
    else if (state.tab === 'events') renderEvents(ctx);
    else if (state.tab === 'settings') renderSettings(ctx);
  }

  const api = {
    state, render, goTab, applySettings,
    renderToday, renderCalendar, renderCountdown, renderEvents, renderSettings,
    upcomingList, nextTetInfo, safeName
  };
  root.TNhanViews = api;
})(typeof self !== 'undefined' ? self : globalThis);
