/* theme-init.js — áp theme/font trước khi render để tránh nháy. */
(function () {
  'use strict';
  try {
    var raw = localStorage.getItem('tnhan_lich_v1_settings');
    var s = raw ? JSON.parse(raw) : {};
    var de = document.documentElement;
    if (s.font === 'lg' || s.font === 'xl') de.dataset.font = s.font;
    else de.dataset.font = 'md';
    if (s.theme === 'light' || s.theme === 'dark') de.dataset.theme = s.theme;
  } catch (e) { /* bỏ qua */ }
})();
