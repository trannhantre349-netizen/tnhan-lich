/* js/app.js — Điều hướng tab, phím tắt, toast, guide dialog, Service Worker. */
(function (root) {
  'use strict';
  const V = root.TNhanViews;
  const S = root.TNhanStore;

  const ctx = {};

  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'toast';
      t.className = 'toast is-hidden';
      t.setAttribute('role', 'status');
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.remove('is-hidden');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.add('is-hidden'), 2600);
  }

  function goTab(tab) {
    V.state.tab = tab;
    V.render(ctx);
    // Luôn đưa khung nhìn về đầu trang, không để tabbar/header che nội dung
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    if (window.scrollY !== 0) window.scrollTo(0, 0);
  }

  function openGuide(focusTab) {
    const dlg = document.getElementById('guide-dialog');
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    if (focusTab) {
      // highlight link tương ứng
      dlg.querySelectorAll('[data-goto-tab]').forEach((a) => {
        a.classList.toggle('is-active', a.getAttribute('data-goto-tab') === focusTab);
      });
    }
  }
  function closeGuide() {
    const dlg = document.getElementById('guide-dialog');
    if (!dlg) return;
    if (typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }

  function init() {
    // Áp dụng cài đặt đã lưu
    V.applySettings(ctx);

    // Tab buttons
    document.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => goTab(b.getAttribute('data-tab')));
    });

    // Nút Hướng dẫn
    const guideBtn = document.getElementById('btn-guide');
    if (guideBtn) guideBtn.addEventListener('click', () => openGuide());

    // Dialog: đóng bằng nút, click nền, Esc (dialog tự xử lý Esc khi showModal)
    const dlg = document.getElementById('guide-dialog');
    if (dlg) {
      const closeBtn = dlg.querySelector('[data-close-dialog]');
      if (closeBtn) closeBtn.addEventListener('click', closeGuide);
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) closeGuide();
      });
      // Nút nhảy tab trong dialog
      dlg.querySelectorAll('[data-goto-tab]').forEach((a) => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          goTab(a.getAttribute('data-goto-tab'));
          closeGuide();
        });
      });
    }

    // Phím tắt: 1-5 chuyển tab, Ctrl+K tìm kiếm (search.js tự bắt)
    document.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      const map = { '1': 'today', '2': 'calendar', '3': 'countdown', '4': 'events', '5': 'settings' };
      if (map[e.key]) goTab(map[e.key]);
    });

    // Nút tìm kiếm trên topbar
    const searchBtn = document.getElementById('btn-search');
    if (searchBtn) searchBtn.addEventListener('click', () => { if (root.TNhanSearch) root.TNhanSearch.open(); });

    // Search
    if (root.TNhanSearch) root.TNhanSearch.init();

    // Render tab đầu tiên (ngay từ localStorage)
    V.render(ctx);

    // Đồng bộ family-events.json từ repo (network-first, lỗi thì bỏ qua êm dịu)
    function syncAndNotify(manual) {
      return S.syncFromRepo().then((r) => {
        if (r && r.ok && r.changed) {
          V.render(ctx);
          const n = (r.added || 0) + (r.updated || 0) + (r.removed || 0);
          toast('Đã cập nhật ' + n + ' ngày từ dữ liệu gia đình');
          return r;
        }
        return r;
      });
    }
    syncAndNotify(false).catch(() => {});

    root.TNhanAppSync = syncAndNotify;

    // Service Worker
    if ('serviceWorker' in navigator) {
      const swPath = './service-worker.js';
      navigator.serviceWorker.register(swPath).then((reg) => {
        // đã đăng ký
      }).catch(() => { /* offline/không hỗ trợ */ });
    }

    // Thông báo khi online/offline đổi
    window.addEventListener('online', () => toast('Đã có mạng trở lại.'));
    window.addEventListener('offline', () => toast('Đang ngoại tuyến — dữ liệu vẫn dùng bình thường.'));
  }

  root.TNhanApp = { init, goTab, openGuide, closeGuide, toast };
  // syncNow được gán trong init (cần ctx/render sẵn sàng)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(typeof self !== 'undefined' ? self : globalThis);
