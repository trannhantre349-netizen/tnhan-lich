/* js/store.js — Lưu trữ cục bộ (localStorage) cho TNhan Lịch.
   - Kỷ niệm/sinh nhật/ngày giỗ: prefix 'tnhan_lich_v1_'
   - Cấu hình giao diện/cỡ chữ
   - Xuất/nhập JSON sao lưu (validate schema), xuất .ics RFC 5545 */
(function (root) {
  'use strict';
  const L = root.TNhanLunar;

  const P = 'tnhan_lich_v1_';
  const KEY_EVENTS = P + 'events';
  const KEY_SETTINGS = P + 'settings';
  const KEY_DELETED = P + 'deleted_repo_ids';

  const CATEGORIES = {
    birthday: 'Sinh nhật',
    memorial: 'Ngày giỗ',
    anniversary: 'Kỷ niệm',
    other: 'Khác'
  };

  function uid() {
    return 'ev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function readJSON(key, fallback) {
    try {
      const raw = root.localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function writeJSON(key, val) {
    try { root.localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* đầy */ }
  }

  // ---------- Settings ----------
  function getSettings() {
    const s = readJSON(KEY_SETTINGS, {});
    return {
      theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
      font: s.font === 'lg' || s.font === 'xl' ? s.font : 'md'
    };
  }
  function setSettings(patch) {
    const s = Object.assign(getSettings(), patch || {});
    writeJSON(KEY_SETTINGS, s);
    return s;
  }

  // ---------- Events ----------
  function listEvents() {
    const arr = readJSON(KEY_EVENTS, []);
    return Array.isArray(arr) ? arr : [];
  }
  function saveEvents(arr) { writeJSON(KEY_EVENTS, arr); }

  function validateEvent(e) {
    if (!e || typeof e !== 'object') return 'Dữ liệu không hợp lệ';
    if (typeof e.title !== 'string' || !e.title.trim()) return 'Thiếu tiêu đề';
    if (e.title.length > 120) return 'Tiêu đề quá dài';
    if (e.calendarType !== 'solar' && e.calendarType !== 'lunar') return 'Loại lịch không hợp lệ';
    const d = Number(e.day), m = Number(e.month);
    if (!Number.isInteger(d) || !Number.isInteger(m) || d < 1 || m < 1 || m > 12 || d > 31) return 'Ngày/tháng không hợp lệ';
    if (e.calendarType === 'solar' && (d > 31 || (m === 2 && d > 29) || ([4, 6, 9, 11].indexOf(m) >= 0 && d > 30))) return 'Ngày dương không tồn tại';
    if (e.calendarType === 'lunar' && d > 30) return 'Ngày âm tối đa 30';
    if (e.year != null && e.year !== '') {
      const y = Number(e.year);
      if (!Number.isInteger(y) || y < 1900 || y > 2200) return 'Năm không hợp lệ';
    }
    if (e.category && !CATEGORIES[e.category]) return 'Nhóm không hợp lệ';
    return null;
  }

  function normalizeEvent(e) {
    return {
      id: typeof e.id === 'string' && e.id ? e.id : uid(),
      title: String(e.title).trim().slice(0, 120),
      calendarType: e.calendarType === 'lunar' ? 'lunar' : 'solar',
      day: Number(e.day),
      month: Number(e.month),
      year: e.year === '' || e.year == null ? null : Number(e.year),
      isLeap: !!e.isLeap,
      category: CATEGORIES[e.category] ? e.category : 'other',
      note: typeof e.note === 'string' ? e.note.slice(0, 500) : '',
      createdAt: e.createdAt || new Date().toISOString(),
      updatedAt: e.updatedAt ? Number(e.updatedAt) : Date.now()
    };
  }

  function addEvent(input) {
    const err = validateEvent(input);
    if (err) return { ok: false, error: err };
    const ev = normalizeEvent(input);
    ev.updatedAt = Date.now();
    const arr = listEvents();
    arr.push(ev);
    saveEvents(arr);
    return { ok: true, event: ev };
  }

  function updateEvent(id, input) {
    const err = validateEvent(input);
    if (err) return { ok: false, error: err };
    const arr = listEvents();
    const idx = arr.findIndex((e) => e.id === id);
    if (idx < 0) return { ok: false, error: 'Không tìm thấy kỷ niệm' };
    const ev = normalizeEvent(input);
    ev.id = id;
    ev.createdAt = arr[idx].createdAt || ev.createdAt;
    ev.updatedAt = Date.now();
    arr[idx] = ev;
    saveEvents(arr);
    return { ok: true, event: ev };
  }

  // ID các sự kiện đã xóa cục bộ (kèm timestamp) — chống "hồi sinh" khi repo còn bản cũ
  function getDeletedMap() {
    const raw = readJSON(KEY_DELETED, {});
    const out = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      Object.keys(raw).forEach((k) => { const t = Number(raw[k]); if (k && t > 0) out[k] = t; });
    }
    return out;
  }
  function saveDeletedMap(map) { writeJSON(KEY_DELETED, map); }

  function removeEvent(id) {
    const arr = listEvents();
    const existed = arr.some((e) => e.id === id);
    const next = arr.filter((e) => e.id !== id);
    saveEvents(next);
    if (existed) {
      const map = getDeletedMap();
      map[id] = Date.now();
      saveDeletedMap(map);
    }
    return next;
  }

  function clearEvents() {
    // Đánh dấu mọi id hiện có là đã xóa để payload repo cũ không "hồi sinh" chúng
    const map = getDeletedMap();
    const now = Date.now();
    listEvents().forEach((e) => { if (e.id) map[e.id] = now; });
    saveDeletedMap(map);
    saveEvents([]);
  }

  // ---------- Next occurrence (ngày dương sắp tới) ----------
  // Trả về {day,month,year,jd,lunarYear,adjustedTo29,mappedFromLeap,daysUntil,label}
  function nextOccurrence(ev, fromJd) {
    fromJd = fromJd || L.jdFromDate(...(() => { const n = new Date(); return [n.getDate(), n.getMonth() + 1, n.getFullYear()]; })());
    if (ev.calendarType === 'solar') {
      // Tìm ngày dương gần nhất >= fromJd cho (d/m[/y])
      const y0 = L.jdToDate(fromJd).year - 1;
      for (let y = y0; y <= y0 + 60; y++) {
        if (ev.year != null && y !== ev.year) continue;
        const valid = ev.year == null || y === ev.year;
        if (!valid) continue;
        let jd;
        try { jd = L.jdFromDate(ev.day, ev.month, y); } catch (e) { continue; }
        // kiểm tra ngày tồn tại (jdToDate roundtrip)
        const dd = L.jdToDate(jd);
        if (dd.day !== ev.day || dd.month !== ev.month) continue;
        if (jd >= fromJd) {
          const d = L.jdToDate(jd);
          return { day: d.day, month: d.month, year: d.year, jd, daysUntil: jd - fromJd, label: fmtDMY(d.day, d.month, d.year) };
        }
        if (ev.year != null) break;
      }
      return null;
    }
    // lunar
    const from = L.jdToDate(fromJd);
    const r = L.nextSolarDateForLunar(ev.day, ev.month, !!ev.isLeap, { day: from.day, month: from.month, year: from.year });
    if (!r) return null;
    return {
      day: r.day, month: r.month, year: r.year, jd: L.jdFromDate(r.day, r.month, r.year),
      lunarYear: r.lunarYear, adjustedTo29: r.adjustedTo29, mappedFromLeap: r.mappedFromLeap,
      daysUntil: L.jdFromDate(r.day, r.month, r.year) - fromJd,
      label: fmtDMY(r.day, r.month, r.year)
    };
  }

  function fmtDMY(d, m, y) { return String(d).padStart(2, '0') + '/' + String(m).padStart(2, '0') + '/' + y; }

  // Tuổi / số năm kỷ niệm tại năm dương y (nếu có năm gốc)
  function ageInfo(ev, solYear) {
    if (ev.year == null) return null;
    if (ev.calendarType === 'solar') {
      const age = solYear - ev.year;
      if (age < 0) return null;
      return { years: age, text: age === 0 ? 'Năm nay tròn tuổi' : (ev.category === 'birthday' ? 'Tròn ' + age + ' tuổi' : 'Kỷ niệm ' + age + ' năm') };
    }
    // âm: tính theo năm âm của ngày dương sắp tới
    const lu = L.solarToLunar(1, 1, solYear); // placeholder, caller truyền lunarYear
    return null;
  }

  // ---------- JSON backup ----------
  function exportJSON() {
    const payload = {
      app: 'tnhan-lich',
      version: 1,
      exportedAt: new Date().toISOString(),
      events: listEvents()
    };
    return JSON.stringify(payload, null, 2);
  }

  function importJSON(text, mode) {
    // mode: 'merge' | 'overwrite'
    let data;
    try { data = JSON.parse(text); } catch (e) { return { ok: false, error: 'File JSON không hợp lệ' }; }
    if (!data || typeof data !== 'object') return { ok: false, error: 'File JSON không hợp lệ' };
    let rawEvents = data.events;
    if (!Array.isArray(rawEvents)) {
      if (Array.isArray(data)) rawEvents = data; // chấp nhận mảng trần
      else return { ok: false, error: 'Không tìm thấy danh sách kỷ niệm (events)' };
    }
    const valid = [];
    const errors = [];
    rawEvents.forEach((e, i) => {
      const err = validateEvent(e);
      if (err) { errors.push('Mục ' + (i + 1) + ': ' + err); return; }
      valid.push(normalizeEvent(e));
    });
    if (!valid.length && errors.length) return { ok: false, error: errors.join('; ') };
    if (mode === 'overwrite') {
      saveEvents(valid);
    } else {
      const arr = listEvents();
      const ids = new Set(arr.map((e) => e.id));
      valid.forEach((e) => { if (!ids.has(e.id)) arr.push(e); });
      saveEvents(arr);
    }
    return { ok: true, imported: valid.length, errors: errors.slice(0, 5) };
  }

  // ---------- ICS export (RFC 5545) ----------
  function icsEscape(s) {
    return String(s == null ? '' : s)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }
  function icsStamp(dt) { // dt: Date -> YYYYMMDDTHHMMSSZ
    return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  function icsDate(jd) {
    const d = L.jdToDate(jd);
    return d.year + String(d.month).padStart(2, '0') + String(d.day).padStart(2, '0');
  }
  const utf8Enc = (typeof TextEncoder !== 'undefined') ? new TextEncoder() : null;
  function byteLen(s) { return utf8Enc ? utf8Enc.encode(s).length : String(s).length; }
  // Gập dòng theo 75 BYTE UTF-8 (RFC 5545), dòng tiếp theo bắt đầu bằng 1 space
  function foldLine(line) {
    if (byteLen(line) <= 75) return line;
    const parts = [];
    let cur = '';
    let curBytes = 0;
    for (const ch of String(line)) {
      const b = byteLen(ch);
      if (cur && curBytes + b > 75) {
        parts.push(cur);
        cur = ' ' + ch;
        curBytes = 1 + b;
      } else {
        cur += ch;
        curBytes += b;
      }
    }
    parts.push(cur);
    return parts.join('\r\n');
  }

  // VEVENT cho 1 lần xảy ra (ngày dương jd). withAlarm: VALARM trước 1 ngày.
  function veventFor(jd, title, desc, withAlarm) {
    const dtStamp = icsStamp(new Date());
    const dtStart = icsDate(jd);
    const nextJd = jd + 1;
    const dtEnd = icsDate(nextJd);
    const lines = [
      'BEGIN:VEVENT',
      'UID:' + uid() + '@tnhan-lich',
      'DTSTAMP:' + dtStamp,
      'DTSTART;VALUE=DATE:' + dtStart,
      'DTEND;VALUE=DATE:' + dtEnd,
      'SUMMARY:' + icsEscape(title),
      'DESCRIPTION:' + icsEscape(desc || ''),
      'CATEGORIES:' + icsEscape('Vietnam')
    ];
    if (withAlarm) {
      lines.push('BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape('Sắp đến: ' + title), 'END:VALARM');
    }
    lines.push('END:VEVENT');
    return lines.map(foldLine).join('\r\n');
  }

  // Sinh ICS cho 1 sự kiện. Ngày âm -> bung các lần xảy ra trong `years` năm tới.
  function eventToICS(ev, opts) {
    opts = opts || {};
    const years = opts.years || 5;
    const parts = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TNhan Lich//VN Lunar Calendar//VI',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    const cat = CATEGORIES[ev.category] || ev.category || '';
    const descBase = [cat, ev.note || '', ev.calendarType === 'lunar' ? 'Ngày âm lịch' : 'Ngày dương lịch'].filter(Boolean).join(' | ');
    if (ev.calendarType === 'solar') {
      const y0 = new Date().getFullYear();
      for (let y = y0 - 1; y <= y0 + years; y++) {
        if (ev.year != null && y !== ev.year) continue;
        const jd = L.jdFromDate(ev.day, ev.month, y);
        const dd = L.jdToDate(jd);
        if (dd.day !== ev.day || dd.month !== ev.month) continue;
        if (jd < L.jdFromDate(new Date().getDate(), new Date().getMonth() + 1, new Date().getFullYear())) continue;
        parts.push(veventFor(jd, ev.title, descBase, true));
      }
    } else {
      const from = new Date();
      const fromJd = L.jdFromDate(from.getDate(), from.getMonth() + 1, from.getFullYear());
      // duyệt từng năm âm, lấy lần gần nhất >= fromJd
      let cursor = { day: from.getDate(), month: from.getMonth() + 1, year: from.getFullYear() };
      const seen = new Set();
      for (let i = 0; i < years; i++) {
        const r = L.nextSolarDateForLunar(ev.day, ev.month, !!ev.isLeap, cursor);
        if (!r) break;
        const jd = L.jdFromDate(r.day, r.month, r.year);
        if (seen.has(jd)) break;
        seen.add(jd);
        parts.push(veventFor(jd, ev.title + (r.adjustedTo29 ? ' (29)' : ''), descBase + ' | Âm ' + ev.day + '/' + ev.month + (ev.isLeap ? ' nhuận' : ''), true));
        cursor = { day: r.day + 1, month: r.month, year: r.year };
        if (cursor.day > 28) { cursor.day = 1; cursor.month += 1; if (cursor.month > 12) { cursor.month = 1; cursor.year += 1; } }
      }
    }
    parts.push('END:VCALENDAR');
    return parts.join('\r\n') + '\r\n';
  }

  function eventsToICS(events, opts) {
    const blocks = events.map((e) => eventToICS(e, opts));
    if (blocks.length <= 1) return blocks[0] || '';
    // Gộp nhiều VEVENT vào 1 VCALENDAR
    const merged = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TNhan Lich//VN Lunar Calendar//VI', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    blocks.forEach((b) => {
      const lines = b.split('\r\n').filter((l) => l && l !== 'BEGIN:VCALENDAR' && l !== 'END:VCALENDAR' && l.indexOf('VERSION:') !== 0 && l.indexOf('PRODID:') !== 0 && l.indexOf('CALSCALE:') !== 0 && l.indexOf('METHOD:') !== 0);
      merged.push.apply(merged, lines);
    });
    merged.push('END:VCALENDAR');
    return merged.join('\r\n') + '\r\n';
  }

  // ---------- Đồng bộ qua data/family-events.json (repo GitHub) ----------
  // Merge payload repo vào localStorage. Trả về { ok, added, updated, removed }.
  function mergeRepoEvents(payload) {
    let data = payload;
    if (typeof payload === 'string') {
      try { data = JSON.parse(payload); } catch (e) {
        return { ok: false, error: 'JSON không hợp lệ', added: 0, updated: 0, removed: 0 };
      }
    }
    let repoEvents = [];
    let repoDeleted = [];
    let repoUpdatedAt = 0;
    if (Array.isArray(data)) {
      repoEvents = data;
    } else if (data && typeof data === 'object') {
      if (Array.isArray(data.events)) repoEvents = data.events;
      if (Array.isArray(data.deletedIds)) repoDeleted = data.deletedIds;
      repoUpdatedAt = Number(data.updatedAt) || 0;
    } else {
      return { ok: false, error: 'Payload không đúng định dạng', added: 0, updated: 0, removed: 0 };
    }

    const res = { ok: true, added: 0, updated: 0, removed: 0 };
    const local = listEvents();
    const byId = new Map();
    local.forEach((e) => { if (e.id) byId.set(e.id, e); });
    const deletedMap = getDeletedMap();
    let deletedChanged = false;
    let eventsChanged = false;
    const now = Date.now();

    // deletedIds từ repo (string hoặc {id, deletedAt})
    const repoDeletedSet = new Set();
    repoDeleted.forEach((d) => {
      const id = typeof d === 'string' ? d : (d && typeof d === 'object' ? d.id : null);
      if (!id) return;
      repoDeletedSet.add(id);
      const ev = byId.get(id);
      if (ev && (Number(ev.updatedAt) || 0) <= repoUpdatedAt) {
        byId.delete(id);
        eventsChanged = true;
        res.removed++;
        if (!(id in deletedMap)) { deletedMap[id] = now; deletedChanged = true; }
      }
    });

    // events từ repo
    repoEvents.forEach((raw) => {
      if (!raw || typeof raw !== 'object') return;
      if (validateEvent(raw)) return;
      const id = typeof raw.id === 'string' && raw.id ? raw.id : null;
      if (!id || repoDeletedSet.has(id)) return;
      const repoTs = Number(raw.updatedAt) || repoUpdatedAt || 0;
      const localEv = byId.get(id);
      if (!localEv) {
        // Chống hồi sinh: id đã bị xóa cục bộ với timestamp mới hơn bản repo
        const delTs = deletedMap[id];
        if (delTs != null && delTs > repoTs) return;
        const clone = normalizeEvent(raw);
        clone.id = id;
        clone.updatedAt = repoTs || clone.updatedAt;
        byId.set(id, clone);
        eventsChanged = true;
        res.added++;
        return;
      }
      // Cả hai đều có: repo mới hơn mới ghi đè
      if (repoTs > (Number(localEv.updatedAt) || 0)) {
        const clone = normalizeEvent(raw);
        clone.id = id;
        clone.createdAt = localEv.createdAt || clone.createdAt;
        clone.updatedAt = repoTs || clone.updatedAt;
        byId.set(id, clone);
        eventsChanged = true;
        res.updated++;
      }
    });

    if (deletedChanged) saveDeletedMap(deletedMap);
    if (eventsChanged) saveEvents(Array.from(byId.values()));
    return res;
  }

  // Payload chuẩn để xuất lên repo (sort theo id cho diff gọn; stripNotes bỏ ghi chú tự do)
  function buildRepoFamilyEventsPayload(opts) {
    opts = opts || {};
    const strip = opts.stripNotes !== false;
    const events = listEvents().map((e) => {
      const c = Object.assign({}, e);
      c.updatedAt = Number(c.updatedAt) || 0;
      if (strip) c.note = '';
      return c;
    }).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const deletedIds = Object.keys(getDeletedMap()).sort();
    return JSON.stringify({
      version: 1,
      app: 'tnhan-lich',
      updatedAt: Date.now(),
      events,
      deletedIds
    }, null, 2);
  }

  // Tải ./data/family-events.json (network-first) rồi merge. Lỗi → bỏ qua êm dịu.
  function syncFromRepo() {
    if (typeof fetch !== 'function') return Promise.resolve({ ok: false, skipped: true });
    return fetch('./data/family-events.json', { cache: 'no-store' })
      .then((res) => {
        if (!res || !res.ok) return { ok: false, skipped: true, status: res ? res.status : 0 };
        return res.json();
      })
      .then((data) => {
        if (data == null) return { ok: false, skipped: true };
        const r = mergeRepoEvents(data);
        return {
          ok: true,
          added: r.added || 0,
          updated: r.updated || 0,
          removed: r.removed || 0,
          changed: (r.added + r.updated + r.removed) > 0
        };
      })
      .catch(() => ({ ok: false, skipped: true }));
  }

  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }

  const api = {
    CATEGORIES, P,
    getSettings, setSettings,
    listEvents, addEvent, updateEvent, removeEvent, clearEvents,
    validateEvent, normalizeEvent, nextOccurrence, ageInfo,
    getDeletedMap, mergeRepoEvents, buildRepoFamilyEventsPayload, syncFromRepo,
    exportJSON, importJSON,
    eventToICS, eventsToICS, downloadFile
  };
  root.TNhanStore = api;
})(typeof self !== 'undefined' ? self : globalThis);
