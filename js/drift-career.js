/* ============================================================
   বান্দরবান এক্সপ্রেস — DRIFT COMBO + CAREER LADDER
   Drift: true lateral-slip detection (velocity decomposed
   against heading). Chain drifts to raise the multiplier,
   bank points + coins when you straighten out.
   Career: 10-delivery ladder with named cargo types, route
   targets and 1–5 star ratings, shown in the ডেলিভারি tab.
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
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // ================= DRIFT =================
  var prevPos = null, slip = 0, fSpeed = 0;
  var drifting = false, driftTime = 0, comboScore = 0, mult = 1, endT = 0;
  var bankedRun = 0, smokeT = 0;
  var chip = null;

  function ensureChip() {
    if (chip) return;
    chip = document.createElement('div');
    chip.id = 'bbx-drift';
    chip.style.cssText = 'position:fixed;top:158px;left:50%;transform:translateX(-50%);z-index:25;background:rgba(20,12,2,.82);border:1px solid rgba(251,191,36,.6);color:#fde68a;border-radius:999px;padding:3px 14px;font-size:13px;font-weight:800;display:none;pointer-events:none;font-family:inherit;text-shadow:0 1px 3px #000;';
    document.body.appendChild(chip);
  }

  function bank() {
    if (comboScore < 40) { comboScore = 0; mult = 1; driftTime = 0; return; }
    var pts = Math.round(comboScore);
    var coins = Math.max(1, Math.round(pts / 12));
    bankedRun += pts;
    B.runCoins += coins;
    B.toast('🔥 ড্রিফট কম্বো +' + B.toBn(pts) + ' · 🪙' + B.toBn(coins));
    try { B.playTone([740, 1108], 0.16, 'triangle', 0.11); } catch (e) {}
    comboScore = 0; mult = 1; driftTime = 0;
  }

  function driftTick(dt) {
    if (!B || B.state !== 'playing') { if (chip) chip.style.display = 'none'; return; }
    var t = B.truck;
    if (prevPos && dt > 0) {
      var vx = (t.pos.x - prevPos.x) / dt, vz = (t.pos.z - prevPos.z) / dt;
      var fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
      var lx = Math.cos(t.yaw), lz = -Math.sin(t.yaw);
      fSpeed = vx * fx + vz * fz;
      var s = vx * lx + vz * lz;
      slip += (s - slip) * Math.min(1, dt * 11);
    }
    prevPos = prevPos || new THREE.Vector3();
    prevPos.copy(t.pos);

    var isDrift = Math.abs(slip) > 1.5 && Math.abs(fSpeed) > 6 && t.speed > 0;
    if (isDrift) {
      drifting = true; endT = 0;
      driftTime += dt;
      mult = clamp(1 + Math.floor(driftTime / 1.8), 1, 5);
      comboScore += Math.abs(slip) * dt * 9 * mult;
      // tyre smoke at rear wheels
      smokeT -= dt;
      if (smokeT <= 0) {
        smokeT = 0.045;
        for (var k = 0; k < 2; k++) {
          var side = k ? 1 : -1;
          var wx = t.pos.x - fxSafe(t.yaw) * 2.2 + Math.cos(t.yaw) * 1.0 * side;
          var wz = t.pos.z - fzSafe(t.yaw) * 2.2 - Math.sin(t.yaw) * 1.0 * side;
          var p = new THREE.Vector3(wx, t.pos.y + 0.25, wz);
          var vel = new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.9 + Math.random() * 0.9, (Math.random() - 0.5) * 1.6);
          try { B.spawnP(p, vel, 0xe7e5e4, 0.55, { grav: 1.5, scale: 0.42, grow: 1.6, opacity: 0.5 }); } catch (e) {}
        }
      }
    } else if (drifting) {
      endT += dt;
      if (endT > 0.55) { drifting = false; bank(); }
    }
    ensureChip();
    if (drifting && comboScore > 5) {
      chip.style.display = 'block';
      chip.textContent = '🔥 ড্রিফট ×' + B.toBn(mult) + ' · +' + B.toBn(Math.round(comboScore));
    } else if (comboScore > 0 && !drifting) {
      chip.style.display = 'block';
      chip.textContent = '🔥 কম্বো +' + B.toBn(Math.round(comboScore));
    } else {
      chip.style.display = 'none';
    }
  }
  function fxSafe(yaw) { return Math.sin(yaw); }
  function fzSafe(yaw) { return Math.cos(yaw); }

  // ================= CAREER =================
  var LADDER = [
    { cargo: 'কলার ছড়ি', route: 'nilachal', par: 150 },
    { cargo: 'বাঁশের ঝুড়ি', route: 'nilgiri', par: 175 },
    { cargo: 'চালের বস্তা', route: 'thanchi', par: 195 },
    { cargo: 'মাছের খাঁচা', route: 'sangu', par: 220 },
    { cargo: 'সবজির ক্রেট', route: 'nilachal', par: 160 },
    { cargo: 'মাটির হাঁড়ি', route: 'nilgiri', par: 185 },
    { cargo: 'চায়ের পাতা', route: 'thanchi', par: 205 },
    { cargo: 'কাঠের তক্তা', route: 'sangu', par: 230 },
    { cargo: 'মোরগের খাঁচা', route: 'nilgiri', par: 195 },
    { cargo: 'মিশ্র পণ্য (বিশেষ)', route: 'sangu', par: 240 }
  ];
  var ROUTE_NAMES = { nilachal: 'নীলাচল', nilgiri: 'নীলগিরি', thanchi: 'থানচি', sangu: 'সাঙ্গু ভ্যালি' };
  var career = lsGet('bbx_career_v1', { idx: 0, stars: {} });
  var runStartStamp = 0, runJob = null;
  var box = null;

  function saveCareer() { lsSet('bbx_career_v1', career); }

  function ensureBox() {
    var tab = document.getElementById('tab-delivery');
    if (!tab || box) return;
    box = document.createElement('div');
    box.id = 'bbx-career';
    tab.appendChild(box);
    renderCareer();
  }

  function starStr(s) { return '★'.repeat(s) + '☆'.repeat(5 - s); }

  function renderCareer() {
    if (!box) return;
    var idx = Math.min(career.idx, 10);
    var doneRows = LADDER.slice(0, idx).map(function (j, i) {
      var st = career.stars[i] || 0;
      return '<div style="display:flex;justify-content:space-between;padding:2px 0;border-bottom:1px solid rgba(255,255,255,.06)"><span>🚚 ' + j.cargo + ' <span style="color:#a8a29e">(' + ROUTE_NAMES[j.route] + ')</span></span><span style="color:#fbbf24">' + starStr(st) + '</span></div>';
    }).join('');
    var next = career.idx < 10 ? LADDER[career.idx] : null;
    var nextHtml = next
      ? '<div style="background:rgba(245,158,11,.14);border:1px solid rgba(245,158,11,.45);border-radius:10px;padding:8px 10px;margin:8px 0">'
        + '<div style="font-weight:800;color:#fde68a">পরের ডেলিভারি: ' + next.cargo + '</div>'
        + '<div style="color:#d6d3d1;font-size:11px">রুট: ' + ROUTE_NAMES[next.route] + ' · লক্ষ্য সময়: ' + B.toBn(next.par) + ' সে · ⭐ বেশি পেতে মাল বাঁচাও!</div></div>'
      : '<div style="background:rgba(34,197,94,.15);border:1px solid rgba(34,197,94,.5);border-radius:10px;padding:8px 10px;margin:8px 0;font-weight:800;color:#86efac">🏆 ক্যারিয়ার সম্পূর্ণ! তুমি পাহাড়ের সেরা ওস্তাদ!</div>';
    var pct = Math.round(idx * 10);
    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px">'
      + '<span style="font-weight:800;color:#fde68a">🏆 ক্যারিয়ার ল্যাডার</span>'
      + '<span style="color:#e7e5e4">' + B.toBn(idx) + '/১০</span></div>'
      + '<div style="height:8px;background:rgba(255,255,255,.12);border-radius:99px;overflow:hidden;margin:4px 0 2px"><div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#34d399,#fbbf24)"></div></div>'
      + nextHtml + doneRows;
    var mc = document.getElementById('menu-coins');
    if (mc) mc.textContent = '🪙 ' + B.toBn(B.totalCoins);
  }

  function computeStars(timeSec) {
    var left = B.cargo.filter(function (c) { return c.attached; }).length;
    var job = runJob || LADDER[career.idx];
    var s = 1;
    if (left >= 12) s++;
    if (left >= 15) s++;
    if (job && timeSec <= job.par) s++;
    if (left >= 15 && job && timeSec <= job.par) s++;
    if (bankedRun >= 250) s++;
    return clamp(s, 1, 5);
  }

  function careerPoll() {
    var tab = document.getElementById('tab-delivery');
    if (!tab) return;
    ensureBox();
    var visible = !tab.classList.contains('hidden');
    if (visible && box && !box.dataset.shown) { renderCareer(); box.dataset.shown = '1'; }
    if (!visible && box) delete box.dataset.shown;
  }

  function init() {
    reg(driftTick);
    ensureChip();
    ensureBox();
    setInterval(careerPoll, 700);

    window.__bbxRunStart = (function (prev) {
      return function () {
        runStartStamp = performance.now();
        bankedRun = 0; comboScore = 0; mult = 1; driftTime = 0; drifting = false; slip = 0;
        prevPos = null;
        runJob = career.idx < 10 ? LADDER[career.idx] : null;
        if (runJob && B.routeKey === runJob.route && !B.freeMode) {
          B.toast('📦 ক্যারিয়ার: ' + runJob.cargo + ' → ' + ROUTE_NAMES[runJob.route]);
        }
        if (prev) prev();
      };
    })(window.__bbxRunStart);

    window.__bbxRunEnd = (function (prev) {
      return function (win, msg) {
        var wasJob = runJob, wasIdx = career.idx;
        if (win && !B.freeMode && wasJob && B.routeKey === wasJob.route && career.idx < 10) {
          var timeSec = (performance.now() - runStartStamp) / 1000;
          var s = computeStars(timeSec);
          var reward = 40 * s + 50;
          career.stars[career.idx] = s;
          career.idx++;
          B.totalCoins += reward;
          B.saveGarage();
          saveCareer();
          var sub = document.getElementById('end-sub');
          if (sub) {
            setTimeout(function () {
              sub.textContent = '⭐ ' + starStr(s) + ' · ' + wasJob.cargo + ' · ক্যারিয়ার ' + B.toBn(career.idx) + '/১০ · বোনাস 🪙' + B.toBn(reward);
            }, 40);
          }
          setTimeout(function () {
            if (career.idx >= 10) { B.toast('🏆 ক্যারিয়ার সম্পূর্ণ! অভিনন্দন ওস্তাদ!'); try { B.playWin(); } catch (e) {} }
            else B.toast('⭐ ' + B.toBn(s) + ' স্টার! পরেরটা: ' + LADDER[career.idx].cargo);
          }, 250);
        }
        if (chip) chip.style.display = 'none';
        renderCareer();
        if (prev) prev(win, msg);
      };
    })(window.__bbxRunEnd);

    window.BBXDriftCareer = {
      get slip() { return slip; },
      get banked() { return bankedRun; },
      get career() { return career; }
    };
  }
})();
