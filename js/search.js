/* js/search.js — Modal tìm nhanh Ctrl+K: ngày lễ, kỷ niệm, tab, hướng dẫn. */
(function (root) {
  'use strict';
  const L = root.TNhanLunar;
  const H = root.TNhanHolidays;
  const S = root.TNhanStore;

  const GUIDE_TOPICS = [
    { title: 'Hướng dẫn sử dụng', tab: 'today', hint: 'Mở hộp thoại hướng dẫn đầy đủ' },
    { title: 'Cài đặt lên iPhone / Android', tab: 'settings', hint: 'Cách thêm vào màn hình chính' },
    { title: 'Sao lưu & khôi phục dữ liệu', tab: 'settings', hint: 'Xuất/nhập file .json' },
    { title: 'Xuất file .ics nhắc chuông', tab: 'events', hint: 'Đưa kỷ niệm vào Lịch điện thoại' },
    { title: 'Giờ Hoàng Đạo / Hắc Đạo', tab: 'today', hint: 'Lưu ý chỉ mang tính tham khảo' },
    { title: 'Đổi ngày Dương ↔ Âm', tab: 'settings', hint: 'Tra cứu nhanh hai loại lịch' }
  ];

  const TABS = [
    { title: 'Tab Hôm nay', tab: 'today', hint: 'Xem ngày, giờ tốt, đếm ngược ngắn' },
    { title: 'Tab Lịch tháng', tab: 'calendar', hint: 'Lưới lịch tháng kèm ngày âm và lễ' },
    { title: 'Tab Đếm ngược', tab: 'countdown', hint: 'Đếm ngược Tết và các ngày lễ' },
    { title: 'Tab Kỷ niệm', tab: 'events', hint: 'Thêm/sửa sinh nhật, ngày giỗ' },
    { title: 'Tab Đổi ngày & Cài đặt', tab: 'settings', hint: 'Đổi lịch, giao diện, sao lưu' }
  ];

  let els = null;

  function ensureDOM() {
    if (els) return els;
    const overlay = document.createElement('div');
    overlay.className = 'search-overlay is-hidden';
    const box = document.createElement('div');
    box.className = 'search-box';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Tìm nhanh');
    const input = document.createElement('input');
    input.type = 'search';
    input.className = 'input search-input';
    input.placeholder = 'Tìm lễ, kỷ niệm, tab, hướng dẫn… (Esc để đóng)';
    input.setAttribute('aria-label', 'Từ khóa tìm kiếm');
    const list = document.createElement('div');
    list.className = 'search-results';
    list.setAttribute('role', 'listbox');
    box.appendChild(input);
    box.appendChild(list);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    els = { overlay, box, input, list };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        open();
      } else if (e.key === 'Escape' && !els.overlay.classList.contains('is-hidden')) {
        close();
      }
    });
    return els;
  }

  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }

  function collect(query) {
    const q = norm(query).trim();
    const results = [];
    const push = (type, title, hint, action) => results.push({ type, title, hint, action });

    TABS.forEach((t) => {
      if (!q || norm(t.title + ' ' + t.hint).indexOf(q) >= 0) push('tab', t.title, t.hint, () => goTab(t.tab));
    });
    GUIDE_TOPICS.forEach((g) => {
      if (!q || norm(g.title + ' ' + g.hint).indexOf(q) >= 0) push('guide', g.title, g.hint, () => openGuide(g));
    });
    // Ngày lễ ±1 năm
    const now = new Date();
    const jd0 = L.jdFromDate(now.getDate(), now.getMonth() + 1, now.getFullYear());
    H.getHolidaysBetween(jd0 - 200, jd0 + 400).forEach((hh) => {
      if (q && norm(hh.name).indexOf(q) < 0) return;
      push('holiday', hh.name, hh.day + '/' + hh.month + '/' + hh.year + (hh.calendar === 'lunar' ? ' (âm)' : ''), () => goTab('calendar'));
    });
    // Kỷ niệm
    S.listEvents().forEach((ev) => {
      if (q && norm(ev.title + ' ' + (ev.note || '')).indexOf(q) < 0) return;
      const occ = S.nextOccurrence(ev, jd0);
      push('event', ev.title, (S.CATEGORIES[ev.category] || '') + (occ ? ' — sắp tới ' + occ.label : ''), () => goTab('events'));
    });
    return results.slice(0, 30);
  }

  function renderResults(query) {
    const { list } = els;
    while (list.firstChild) list.removeChild(list.firstChild);
    const results = collect(query);
    if (!results.length) {
      list.appendChild(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Không tìm thấy kết quả.' }));
      return;
    }
    results.forEach((r, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'search-item';
      item.setAttribute('role', 'option');
      const t = document.createElement('span');
      t.className = 'search-item-title';
      t.textContent = r.title;
      const hint = document.createElement('span');
      hint.className = 'search-item-hint';
      hint.textContent = r.type + ' · ' + (r.hint || '');
      item.appendChild(t); item.appendChild(hint);
      item.addEventListener('click', () => { r.action(); close(); });
      list.appendChild(item);
    });
  }

  function open() {
    ensureDOM();
    els.overlay.classList.remove('is-hidden');
    els.input.value = '';
    renderResults('');
    setTimeout(() => els.input.focus({ preventScroll: true }), 30);
  }
  function close() {
    if (els) els.overlay.classList.add('is-hidden');
  }

  function goTab(tab) {
    if (root.TNhanApp && root.TNhanApp.goTab) root.TNhanApp.goTab(tab);
  }
  function openGuide(topic) {
    if (root.TNhanApp && root.TNhanApp.openGuide) root.TNhanApp.openGuide(topic.tab);
  }

  function init() {
    ensureDOM();
    els.input.addEventListener('input', () => renderResults(els.input.value));
  }

  root.TNhanSearch = { init, open, close };
})(typeof self !== 'undefined' ? self : globalThis);
