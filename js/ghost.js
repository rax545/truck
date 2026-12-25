/* ============================================================
   বান্দরবান এক্সপ্রেস — GHOST REPLAY
   Records your best run per route (position/rotation at
   ~15 Hz) on this device and races a translucent "ghost"
   truck against you on the next attempt. Toggle with 👻.
   ============================================================ */
(function () {
  'use strict';
  var B = null, booted = false;
  function tryBoot() {
    if (!window.BBX) return false;
    B = window.BBX;
    if (!booted) { booted = true; init(); }
    return true;
  }
  // defer boot one tick so all module-level vars are initialized first
  setTimeout(function () {
    if (!tryBoot()) {
      var iv = setInterval(function () { if (tryBoot()) clearInterval(iv); }, 60);
      setTimeout(function () { clearInterval(iv); }, 30000);
    }
  }, 0);
  function reg(f) { (window.BBXTickers = window.BBXTickers || []).push(f); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var enabled = lsGet('bbx_ghost_on', true) !== false;
  var recording = false, startStamp = 0, recT = 0, frames = [];
  var ghostGroup = null, ghostData = null, ghostIdx = 0, ghostPending = false;
  var btn = null;

  function ghostKey(route) { return 'bbx_ghost_' + route; }

  function makeGhostGroup() {
    if (!window.BBXVehicles) return null;
    var g = window.BBXVehicles.build(0xf8fafc);
    g.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = false;
      o.renderOrder = 6;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m, i) {
        if (!m.userData._bbxGhost) {
          m = m.clone(); m.userData._bbxGhost = 1;
          if (Array.isArray(o.material)) o.material[i] = m; else o.material = m;
        }
        m.transparent = true;
        m.opacity = 0.34;
        m.depthWrite = false;
        if (m.emissive) m.emissive.setHex(0x223344);
      });
    });
    g.visible = false;
    B.scene.add(g);
    return g;
  }

  function spawnGhost() {
    ghostData = lsGet(ghostKey(B.routeKey), null);
    ghostPending = !!ghostData && enabled;
    ghostIdx = 0;
    if (!ghostPending) { if (ghostGroup) ghostGroup.visible = false; return; }
    if (!ghostGroup) ghostGroup = makeGhostGroup();
    if (ghostGroup) {
      ghostGroup.visible = true;
      B.toast('👻 সেরা রানের "ভূত" তোমার সঙ্গে দৌড়াচ্ছে!');
    }
  }

  function tickRecord(dt) {
    if (!recording || B.state !== 'playing') return;
    recT += dt;
    if (recT < 0.066) return;
    recT = 0;
    var t = B.truck;
    frames.push([
      Math.round((performance.now() - startStamp) / 10) / 100,
      Math.round(t.pos.x * 100) / 100,
      Math.round(t.pos.y * 100) / 100,
      Math.round(t.pos.z * 100) / 100,
      Math.round(t.yaw * 1000) / 1000,
      Math.round(t.pitch * 1000) / 1000,
      Math.round(t.roll * 1000) / 1000
    ]);
    if (frames.length > 4000) frames.shift();
  }

  function angleLerp(a, b, f) {
    var d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * f;
  }

  function tickGhost() {
    if (!ghostPending || !ghostData || !ghostGroup) return;
    if (B.state !== 'playing' && B.state !== 'paused') { ghostGroup.visible = false; return; }
    ghostGroup.visible = true;
    var t = (performance.now() - startStamp) / 1000;
    var f = ghostData.f;
    if (!f || !f.length) return;
    if (t >= f[f.length - 1][0]) {
      var last = f[f.length - 1];
      ghostGroup.position.set(last[1], last[2], last[3]);
      ghostGroup.rotation.order = 'YXZ';
      ghostGroup.rotation.set(last[5], last[4], last[6]);
      return;
    }
    while (ghostIdx < f.length - 2 && f[ghostIdx + 1][0] < t) ghostIdx++;
    while (ghostIdx > 0 && f[ghostIdx][0] > t) ghostIdx--;
    var a = f[ghostIdx], b = f[Math.min(ghostIdx + 1, f.length - 1)];
    var span = Math.max(0.0001, b[0] - a[0]);
    var k = clamp((t - a[0]) / span, 0, 1);
    ghostGroup.position.set(
      a[1] + (b[1] - a[1]) * k,
      a[2] + (b[2] - a[2]) * k,
      a[3] + (b[3] - a[3]) * k
    );
    ghostGroup.rotation.order = 'YXZ';
    ghostGroup.rotation.set(
      a[5] + (b[5] - a[5]) * k,
      angleLerp(a[4], b[4], k),
      a[6] + (b[6] - a[6]) * k
    );
  }

  function tick(dt) { tickRecord(dt); tickGhost(); }

  function ensureBtn() {
    if (btn) return;
    var menuBtn = document.getElementById('btn-menu');
    if (!menuBtn || !menuBtn.parentElement) return;
    btn = document.createElement('button');
    btn.id = 'bbx-ghost-btn';
    btn.className = menuBtn.className;
    btn.title = 'ভূত রিপ্লে চালু/বন্ধ';
    btn.textContent = enabled ? '👻' : '👻✕';
    btn.style.opacity = enabled ? '1' : '0.45';
    btn.addEventListener('click', function () {
      enabled = !enabled;
      try { localStorage.setItem('bbx_ghost_on', JSON.stringify(enabled)); } catch (e) {}
      btn.textContent = enabled ? '👻' : '👻✕';
      btn.style.opacity = enabled ? '1' : '0.45';
      if (!enabled && ghostGroup) ghostGroup.visible = false;
      if (enabled && B.state === 'playing') spawnGhost();
      B.toast(enabled ? '👻 ভূত রিপ্লে চালু' : 'ভূত রিপ্লে বন্ধ');
    });
    menuBtn.parentElement.insertBefore(btn, menuBtn);
  }

  function init() {
    reg(tick);
    ensureBtn();

    window.__bbxRunStart = (function (prev) {
      return function () {
        startStamp = performance.now();
        frames = []; recT = 0;
        recording = true;
        ghostPending = false; ghostIdx = 0;
        setTimeout(spawnGhost, 350);   // small delay so start pop animation settles
        if (prev) prev();
      };
    })(window.__bbxRunStart);

    window.__bbxRunEnd = (function (prev) {
      return function (win, msg) {
        var wasRecording = recording;
        recording = false;
        if (win && wasRecording && frames.length > 30) {
          var dur = (performance.now() - startStamp) / 1000;
          var key = ghostKey(B.routeKey);
          var old = lsGet(key, null);
          if (!old || dur < old.time) {
            lsSet(key, { time: Math.round(dur * 10) / 10, f: frames });
            setTimeout(function () { B.toast('👻 নতুন সেরা রান রেকর্ড হয়েছে — পরেরবার ভূতের সঙ্গে রেস!'); }, 600);
          }
          ghostPending = false;
          if (ghostGroup) ghostGroup.visible = false;
        }
        if (prev) prev(win, msg);
      };
    })(window.__bbxRunEnd);

    window.BBXGhost = {
      get enabled() { return enabled; },
      get hasGhost() { return !!lsGet(ghostKey(B.routeKey), null); }
    };
  }
})();
