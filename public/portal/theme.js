// Day or Night for the client portal (Patrick, 2026-12-10: "a light version"). Loaded in <head>, before the
// stylesheets apply, so the page never flashes the wrong ground. Auto follows the device; a tap on the masthead key
// picks Day or Night and is remembered on this device only. Nothing leaves the browser.
(function () {
  var KEY = 'portal_theme';
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function resolve(mode) { return mode === 'day' || mode === 'night' ? mode : mq && mq.matches ? 'day' : 'night'; }
  function apply(mode) {
    var t = resolve(mode);
    if (root.getAttribute('data-theme') === t) return;
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'day' ? '#f3f0e9' : '#111418');
    // charts read their colours from the page when they draw: ask them to draw again
    window.dispatchEvent(new CustomEvent('portal-theme', { detail: t }));
  }
  apply(stored());
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { var s = stored(); if (s !== 'day' && s !== 'night') apply(s); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-theme-toggle]');
    if (!b) return;
    var next = root.getAttribute('data-theme') === 'day' ? 'night' : 'day';
    try { localStorage.setItem(KEY, next); } catch (err) { /* private mode: the choice lasts this page only */ }
    apply(next);
    b.setAttribute('aria-label', next === 'day' ? 'Switch to the night theme' : 'Switch to the day theme');
  });
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.querySelector('[data-theme-toggle]');
    if (b) b.setAttribute('aria-label', root.getAttribute('data-theme') === 'day' ? 'Switch to the night theme' : 'Switch to the day theme');
  });
})();
