/* ============================================================
   বান্দরবান এক্সপ্রেস — PWA: service worker + install prompt
   Registers sw.js (offline app shell), captures the
   beforeinstallprompt event and shows an install button.
   iOS gets manual "Add to Home Screen" guidance.
   ============================================================ */
(function () {
  'use strict';

  // --- service worker ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (e) {
        console.warn('SW registration failed:', e);
      });
    });
  }

  var deferred = null;
  var btn = null;

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function ensureBtn() {
    if (btn || isStandalone()) return;
    btn = document.createElement('button');
    btn.id = 'bbx-install';
    btn.type = 'button';
    btn.textContent = '📲 অ্যাপ ইনস্টল করো';
    btn.style.cssText = 'position:fixed;left:14px;top:150px;z-index:35;background:rgba(14,22,20,.88);border:1.5px solid rgba(245,158,11,.55);color:#fde68a;border-radius:999px;padding:7px 14px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;box-shadow:0 8px 24px rgba(0,0,0,.5);display:none;';
    btn.addEventListener('click', function () {
      if (deferred) {
        deferred.prompt();
        deferred.userChoice.then(function (choice) {
          if (choice && choice.outcome === 'accepted' && window.BBX) {
            try { window.BBX.toast('📲 অ্যাপ ইনস্টল হচ্ছে...'); } catch (e) {}
          }
          deferred = null;
          btn.style.display = 'none';
        }).catch(function () {});
      } else if (isIOS()) {
        if (window.BBX) {
          try { window.BBX.toast('🧭 Safari-তে শেয়ার (⬆) → "হোম স্ক্রিনে যোগ" চাপো'); } catch (e) {}
        } else {
          alert('Safari-তে শেয়ার বোতাম → "হোম স্ক্রিনে যোগ করো"');
        }
      }
    });
    document.body.appendChild(btn);
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    ensureBtn();
    if (btn) btn.style.display = 'block';
  });

  window.addEventListener('appinstalled', function () {
    deferred = null;
    if (btn) btn.style.display = 'none';
  });

  // iOS / no-prompt fallback: show the guide button after a few seconds in menu
  function boot() {
    if (isStandalone()) return;
    ensureBtn();
    if (isIOS()) {
      setTimeout(function () { if (btn && !deferred) btn.style.display = 'block'; }, 4000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
