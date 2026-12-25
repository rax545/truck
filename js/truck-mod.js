/* ============================================================
   বান্দরবান এক্সপ্রেস — TRUCK MOD SHOP + ওভারহোল
   মেনু → গ্যারেজ ট্যাবে "🚛 ট্রাক মডস":
   বারোটি কসমেটিক মড, এক ক্লিকে লাগানো/সরানো যায়, স্থানীয়
   স্টোরেজে (bbx_truckmod_v1) সংরক্ষিত।

   মডসমূহ:
   🐂 বুল বার (ক্রোম)      🪜 সাইড স্টেপ        🛢 কাদা ফ্ল্যাপ
   🟠 রুফ মার্কার লাইট       📡 অ্যান্টেনা + পতাকা  🪞 টোয়িং মিরর
   🕶 উইন্ডশিল্ড ভাইজার      🪽 টেইল স্পোয়লার      🐃 স্নোরকেল
   🏎 হুড স্কুপ              🔩 টো হিচ            ⚙️ উইঞ্চ

   সবসময় কার্যকর থাকা সিস্টেম:
   - টার্ন সিগন্যাল (স্টিয়ারে ডানে/বাঁয়ে কমলা বাতি ব্লিংক + ক্লিক)
   - বর্ষার দিনে উইন্ডশিল্ড ওয়াইপার (ঝড়ে দ্রুত)
   - বুস্টে এক্সহস্ট স্মোক puff
   - ওডোমিটার (মোট কিমি, bbx_odo_v1) + প্রতি রানের ট্রিপ কিমি
   - অ্যান্টেনা পতাকার ওয়েভ অ্যানিমেশন
   window.BBX দিয়ে চিসড-স্পেসে (সামনের +Z) যোগ হয়।
   ============================================================ */
(function () {
  'use strict';
  var B = null, booted = false;
  function tryBoot() {
    if (!window.BBX || !window.BBX.chassis) return false;
    B = window.BBX;
    if (!booted) { booted = true; init(); }
    return true;
  }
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
  function toBn(n) { return B && B.toBn ? B.toBn(n) : String(Math.round(n)); }
  function toBnFixed(v, d) { return String(Number(v).toFixed(d)).replace(/[0-9]/g, function (ch) { return String.fromCharCode(0x09E6 + Number(ch)); }); }

  var LSKEY = 'bbx_truckmod_v1';
  var ODOKEY = 'bbx_odo_v1';
  var pref = lsGet(LSKEY, { steps: true, mudflaps: true, markers: true, antenna: true });
  function savePref() { lsSet(LSKEY, pref); }
  var odo = lsGet(ODOKEY, { total: 0 });
  if (typeof odo.total !== 'number') odo.total = 0;
  var tripKm = 0, odoSaveT = 0, uiT = 0, smokeT = 0, blinkSide = 0, blinkOn = false, blinkPhase = 0;
  var hazardOn = false;
  var hornStyle = lsGet('bbx_horn_v1', 'classic');

  /* ============ মড নির্মাতারা (চিসড-স্পেস: সামনের +Z, রুফ y≈2.0) ============ */
  function chromeMat() { return new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.9, roughness: 0.22 }); }
  function darkMat() { return new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.8, metalness: 0.15 }); }
  function aluMat() { return new THREE.MeshStandardMaterial({ color: 0x8a93a3, metalness: 0.75, roughness: 0.35 }); }
  function box(parent, w, h, d, x, y, z, m) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }
  function cyl(parent, r1, r2, h, x, y, z, m, seg) {
    var mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg || 10), m);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }

  var BUILDERS = {
    bullbar: function () {
      var g = new THREE.Group(), ch = chromeMat();
      [-0.58, 0.58].forEach(function (x) { cyl(g, 0.055, 0.062, 0.66, x, 0.76, 2.78, ch, 12); });
      box(g, 1.3, 0.11, 0.09, 0, 1.05, 2.78, ch);
      box(g, 1.3, 0.09, 0.07, 0, 0.78, 2.82, ch);
      box(g, 1.12, 0.09, 0.07, 0, 0.51, 2.78, ch);
      // ইরাক হর্ন শেপ (দুই ছোট বল)
      [-0.32, 0.32].forEach(function (x) {
        var horn = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), darkMat());
        horn.position.set(x, 0.66, 2.84); horn.scale.set(1.4, 0.8, 0.8); g.add(horn);
      });
      return g;
    },
    steps: function () {
      var g = new THREE.Group(), alu = aluMat(), dk = darkMat();
      [-1, 1].forEach(function (s) {
        box(g, 0.32, 0.055, 1.5, s * 1.05, 0.28, 0.4, alu);
        [0.02, 0.78].forEach(function (z) { box(g, 0.06, 0.14, 0.06, s * 0.93, 0.36, z, dk); });
        // অ্যান্টি-স্লিপ খাঁজ
        [-0.18, 0.4, 0.98].forEach(function (z) { box(g, 0.34, 0.02, 0.05, s * 1.05, 0.315, z, dk); });
      });
      return g;
    },
    mudflaps: function () {
      var g = new THREE.Group(), dk = darkMat();
      var geo = new THREE.PlaneGeometry(0.37, 0.3);
      [[-0.94, 1.16], [0.94, 1.16], [-0.94, -1.99], [0.94, -1.99]].forEach(function (p) {
        var f = new THREE.Mesh(geo, dk);
        f.position.set(p[0], 0.13, p[1]); f.rotation.x = 0.12;
        f.material.side = THREE.DoubleSide; g.add(f);
      });
      // ছোট সাদা লোগো স্ট্রিপ
      var strip = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      [[-0.94, 1.155], [0.94, 1.155], [-0.94, -1.985], [0.94, -1.985]].forEach(function (p) {
        var s = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.05), strip);
        s.position.set(p[0], 0.16, p[1] + 0.005); g.add(s);
      });
      return g;
    },
    markers: function () {
      var g = new THREE.Group();
      var amber = new THREE.MeshBasicMaterial({ color: 0xffb020 });
      var base = darkMat();
      box(g, 1.32, 0.045, 0.09, 0, 2.0, 1.12, base);
      [-0.6, -0.3, 0, 0.3, 0.6].forEach(function (x) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), amber);
        m.position.set(x, 2.05, 1.12); g.add(m);
      });
      return g;
    },
    antenna: function () {
      var g = new THREE.Group(), dk = darkMat();
      cyl(g, 0.013, 0.021, 0.74, 0.83, 2.32, -0.88, dk, 6);
      var ball = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), dk);
      ball.position.set(0.83, 2.7, -0.88); g.add(ball);
      var flag = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide }));
      flag.position.set(0.83 - 0.14, 2.56, -0.88); g.add(flag);
      g.userData.flag = flag;
      return g;
    },
    mirrors: function () {
      var g = new THREE.Group(), dk = darkMat();
      var face = new THREE.MeshStandardMaterial({ color: 0xd7e3ee, metalness: 0.95, roughness: 0.08 });
      [-1, 1].forEach(function (s) {
        box(g, 0.34, 0.035, 0.055, s * 1.08, 1.58, 1.18, dk);
        box(g, 0.16, 0.3, 0.13, s * 1.27, 1.5, 1.18, dk);
        var f = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.25), face);
        f.position.set(s * 1.27, 1.5, 1.108); f.rotation.y = Math.PI; g.add(f);
        // সিগন্যাল রিপিটার ডট (মিররে কমলা)
        var rep = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff9d0a }));
        rep.position.set(s * 1.27, 1.62, 1.13); g.add(rep);
      });
      return g;
    },
    visor: function () {
      var g = new THREE.Group();
      var v = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 0.24),
        new THREE.MeshBasicMaterial({ color: 0x0b0f14, transparent: true, opacity: 0.66, side: THREE.DoubleSide, depthWrite: false }));
      v.position.set(0, 1.86, 2.3); v.rotation.x = -0.42; g.add(v);
      return g;
    },
    spoiler: function () {
      var g = new THREE.Group(), dk = darkMat();
      [-0.55, 0.55].forEach(function (x) {
        var st = box(g, 0.09, 0.32, 0.09, x, 1.55, -2.08, dk);
        st.rotation.x = 0.22;
      });
      box(g, 1.45, 0.085, 0.3, 0, 1.74, -2.2, chromeMat());
      [-0.72, 0.72].forEach(function (x) { box(g, 0.05, 0.2, 0.36, x, 1.72, -2.2, dk); });
      return g;
    },
    snorkel: function () {
      var g = new THREE.Group(), dk = darkMat();
      cyl(g, 0.062, 0.075, 1.02, 0.92, 1.56, 1.3, dk, 10);
      box(g, 0.16, 0.13, 0.2, 0.92, 2.08, 1.3, dk);
      box(g, 0.17, 0.17, 0.36, 0.92, 2.2, 1.24, dk);
      // ইনটেক মুখ (সামনের দিকে খোলা)
      box(g, 0.15, 0.12, 0.03, 0.92, 2.2, 1.41, new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.9 }));
      return g;
    },
    scoop: function () {
      var g = new THREE.Group(), dk = darkMat();
      var base = box(g, 0.52, 0.09, 0.7, 0, 1.31, 1.82, dk);
      base.rotation.x = -0.045;
      box(g, 0.4, 0.06, 0.09, 0, 1.3, 2.16, new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.95 }));
      return g;
    },
    hitch: function () {
      var g = new THREE.Group(), ch = chromeMat();
      var bar = cyl(g, 0.048, 0.048, 0.3, 0, 0.3, -2.82, ch, 10);
      bar.rotation.x = Math.PI / 2;
      var ball = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), ch);
      ball.position.set(0, 0.31, -2.98); g.add(ball);
      box(g, 0.16, 0.1, 0.08, 0, 0.26, -2.72, darkMat());
      return g;
    },
    winch: function () {
      var g = new THREE.Group(), dk = darkMat();
      var drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.55, 12), aluMat());
      drum.rotation.z = Math.PI / 2; drum.position.set(0, 0.72, 2.72); g.add(drum);
      // দড়ির ভাঁজ টেক্সচার-এর বদলে ৫টি রিং
      [-0.18, -0.09, 0, 0.09, 0.18].forEach(function (x) {
        var ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.018, 6, 14), darkMat());
        ring.rotation.y = Math.PI / 2; ring.position.set(x, 0.72, 2.72); g.add(ring);
      });
      [-0.3, 0.3].forEach(function (x) { box(g, 0.055, 0.21, 0.26, x, 0.72, 2.72, dk); });
      box(g, 0.56, 0.085, 0.05, 0, 0.72, 2.84, dk);   // ফেয়ারলিড
      // হুক
      var hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.02, 6, 10, Math.PI * 1.4), chromeMat());
      hook.position.set(0, 0.66, 2.87); hook.rotation.z = Math.PI * 0.75; g.add(hook);
      return g;
    }
  };

  var MODS = [
    { id: 'bullbar',  ic: '🐂', label: 'বুল বার' },
    { id: 'steps',    ic: '🪜', label: 'সাইড স্টেপ' },
    { id: 'mudflaps', ic: '🛢', label: 'কাদা ফ্ল্যাপ' },
    { id: 'markers',  ic: '🟠', label: 'রুফ মার্কার' },
    { id: 'antenna',  ic: '📡', label: 'অ্যান্টেনা' },
    { id: 'mirrors',  ic: '🪞', label: 'টোয়িং মিরর' },
    { id: 'visor',    ic: '🕶', label: 'ভাইজার' },
    { id: 'spoiler',  ic: '🪽', label: 'স্পোয়লার' },
    { id: 'snorkel',  ic: '🐃', label: 'স্নোরকেল' },
    { id: 'scoop',    ic: '🏎', label: 'হুড স্কুপ' },
    { id: 'hitch',    ic: '🔩', label: 'টো হিচ' },
    { id: 'winch',    ic: '⚙️', label: 'উইঞ্চ' }
  ];
  var built = {};

  function disposeGroup(g) {
    g.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
  }
  function applyMod(id, on) {
    var cur = built[id];
    if (on && !cur && BUILDERS[id]) {
      var g = BUILDERS[id]();
      g.userData.modId = id;
      B.chassis.add(g);
      built[id] = g;
    } else if (!on && cur) {
      try { B.chassis.remove(cur); } catch (e) {}
      disposeGroup(cur);
      built[id] = null;
    }
  }
  function applyAll() {
    for (var i = 0; i < MODS.length; i++) applyMod(MODS[i].id, !!pref[MODS[i].id]);
  }

  /* ============ টার্ন সিগন্যাল (হাতছাড়া সবসময় লাগানো) ============ */
  var signalMats = [];
  function buildSignals() {
    var amber = function () { return new THREE.MeshBasicMaterial({ color: 0xff9d0a }); };
    // সামনের দুই উইং + পেছনের দুই কোণে
    [[-0.78, 1.02, 2.7], [0.78, 1.02, 2.7], [-0.82, 0.97, -2.73], [0.82, 0.97, -2.73]].forEach(function (p) {
      var m = amber();
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 6), m);
      lamp.position.set(p[0], p[1], p[2]);
      B.chassis.add(lamp);
      signalMats.push({ mat: m, side: p[0] < 0 ? -1 : 1 });
    });
  }
  var lastClick = 0;
  function updateSignals(now, dt) {
    var steer = (B.truck && typeof B.truck.steer === 'number') ? B.truck.steer : 0;
    var side = hazardOn ? 0 : (steer > 0.22 ? 1 : (steer < -0.22 ? -1 : 0));
    blinkPhase += dt;
    var on = (blinkPhase % 0.9) < 0.48;
    for (var i = 0; i < signalMats.length; i++) {
      var s = signalMats[i];
      var lit = hazardOn ? on : (side !== 0 && s.side === side && on);
      s.mat.color.setHex(lit ? 0xffb020 : 0x40260a);
    }
    if ((hazardOn || side !== 0) && on && !blinkOn && B.state === 'playing') {
      blinkOn = true;
      if (now - lastClick > 0.3) {
        lastClick = now;
        try { if (B.audioCtx && !B.isMuted && B.playTone) B.playTone([1500], 0.02, 'square', 0.028); } catch (e) {}
      }
    } else if (!on) blinkOn = false;
    blinkSide = side;
  }

  /* ============ উইন্ডশিল্ড ওয়াইপার (শুধু বর্ষার দিনে) ============ */
  var wipers = [];
  function buildWipers() {
    var armMat = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.6 });
    [-0.34, 0.34].forEach(function (px) {
      var pivot = new THREE.Group();
      pivot.position.set(px, 1.52, 2.42);
      var arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.46, 0.02), armMat);
      arm.position.y = 0.23;
      pivot.add(arm);
      var blade = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 0.028), armMat);
      blade.position.y = 0.42; blade.rotation.z = 0.18;
      pivot.add(blade);
      pivot.visible = false;
      B.chassis.add(pivot);
      wipers.push(pivot);
    });
  }
  var wipeT = 0;
  function updateWipers(dt) {
    var rain = !!window._isRain;
    for (var i = 0; i < wipers.length; i++) wipers[i].visible = rain;
    if (!rain) { wipeT = 0; return; }
    var speed = 1.25;
    wipeT += dt * speed * Math.PI * 2;
    var sweep = Math.sin(wipeT) * 0.62 + 0.15;
    for (var j = 0; j < wipers.length; j++) wipers[j].rotation.z = sweep;
  }

  /* ============ এক্সহস্ট স্মোক (বুস্টে) ============ */
  function updateSmoke(dt) {
    smokeT -= dt;
    if (smokeT > 0) return;
    var inp = B.input || {};
    var boosting = B.state === 'playing' && inp.boost && inp.gas && Math.abs(B.truck.speed) > 4;
    var hardAccel = B.state === 'playing' && inp.gas && B.truck.speed < 6 && Math.abs(B.truck.speed) > 1;
    if (!boosting && !hardAccel) return;
    smokeT = boosting ? 0.12 : 0.3;
    var yaw = B.truck.yaw;
    var tip = new THREE.Vector3(0.94, 1.62, -0.92);
    try { B.chassis.updateMatrixWorld(true); tip = B.chassis.localToWorld(tip.clone()); } catch (e) { tip.set(B.truck.pos.x, 1.6, B.truck.pos.z - 1); }
    var back = new THREE.Vector3(-Math.sin(yaw) * 1.6, 2.1, -Math.cos(yaw) * 1.6);
    try {
      B.spawnP(tip, back, boosting ? 0x2f3136 : 0x54442e, 0.75, { grav: -1.6, scale: boosting ? 0.34 : 0.22, grow: 2.1, opacity: 0.62 });
    } catch (e) {}
  }

  /* ============ ওডোমিটার ============ */
  function fmtKm(v, d) { return toBnFixed(v, d); }
  function updateOdo(now, dt) {
    if (B.state === 'playing' && B.truck) {
      var d = Math.abs(B.truck.speed) * dt / 1000;
      odo.total += d; tripKm += d;
      odoSaveT += dt;
      if (odoSaveT > 5) { odoSaveT = 0; lsSet(ODOKEY, odo); }
    }
    uiT += dt;
    if (uiT < 0.5) return;
    uiT = 0;
    var el = document.getElementById('odo-total');
    if (el) el.innerHTML = '🛣 ওডো ' + fmtKm(odo.total, 1) + ' কিমি<br>ট্রিপ ' + fmtKm(tripKm, 2) + ' কিমি';
    var vs = document.getElementById('veh-status');
    if (vs) {
      var t = (B.tireLvl != null) ? B.tireLvl : 100;
      var heat = (B.engineHeat != null) ? B.engineHeat : 0;
      vs.textContent = '🛞 টায়ার ' + toBn(t) + '% • 🔥 ইঞ্জিন ' + (B.limpMode ? 'লিম্প মোড!' : toBn(heat) + '° ' ) + (t < 35 ? '• ⚠️ পাম্পে ফুলিয়ে নাও' : '');
    }
  }

  /* ============ অ্যান্টেনা পতাকা ঢেউ ============ */
  function updateFlag(now) {
    var g = built.antenna;
    if (!g || !g.userData.flag) return;
    var v = Math.abs((B.truck && B.truck.speed) || 0);
    g.userData.flag.rotation.y = Math.sin(now * (3 + v * 0.55)) * (0.25 + Math.min(0.55, v * 0.04));
    g.userData.flag.rotation.x = Math.sin(now * (4.2 + v * 0.4) + 1.2) * 0.18;
  }

  /* ============ হর্ন ভ্যারিয়েন্ট + হ্যাজার্ড বাতি ============ */
  var HORNS = {
    classic: { label: '📯 ক্লাসিক', seq: [392, 494] },
    city:    { label: '🎺 সিটি',   seq: [880, 1108] },
    bus:     { label: '🚌 বাস',    seq: [233, 196, 155] }
  };
  function honk() {
    try {
      if (B.initAudio) B.initAudio();
      var h = HORNS[hornStyle] || HORNS.classic;
      if (B.playTone) B.playTone(h.seq, 0.42, 'sawtooth', 0.22);
    } catch (e) {}
  }
  window.__bbxHorn = honk;
  function wireHornButtons() {
    var wrap = document.getElementById('horn-pick');
    if (!wrap || wrap.childElementCount) return;
    Object.keys(HORNS).forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'horn-chip' + (hornStyle === key ? ' on' : '');
      b.textContent = HORNS[key].label;
      b.addEventListener('click', function () {
        hornStyle = key; lsSet('bbx_horn_v1', hornStyle);
        Array.prototype.forEach.call(wrap.children, function (c) { c.classList.toggle('on', c === b); });
        honk();
      });
      wrap.appendChild(b);
    });
  }
  function wireHazardKey() {
    window.addEventListener('keydown', function (e) {
      if (e.code === 'KeyG') {
        hazardOn = !hazardOn;
        B.toast(hazardOn ? '🚨 হ্যাজার্ড বাতি চালু' : 'হ্যাজার্ড বাতি বন্ধ');
      }
    });
  }

  /* ============ গ্যারেজ চিপ UI ============ */
  function buildModsUI() {
    var list = document.getElementById('tmod-list');
    if (!list || list.childElementCount) return;
    MODS.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tmod-chip' + (pref[m.id] ? ' on' : '');
      b.innerHTML = '<span class="tmod-ic">' + m.ic + '</span><span>' + m.label + '</span>';
      b.setAttribute('aria-pressed', pref[m.id] ? 'true' : 'false');
      b.addEventListener('click', function () {
        pref[m.id] = !pref[m.id];
        savePref();
        applyMod(m.id, pref[m.id]);
        b.classList.toggle('on', !!pref[m.id]);
        b.setAttribute('aria-pressed', pref[m.id] ? 'true' : 'false');
        try { if (B.initAudio) B.initAudio(); if (B.playCoin) B.playCoin(); } catch (e) {}
        B.toast((pref[m.id] ? '🔧 ' : '🗑 ') + m.label + (pref[m.id] ? ' লাগানো হলো' : ' সরানো হলো'));
      });
      list.appendChild(b);
    });
  }

  /* ============ __bbxRunStart/End চেইন — ট্রিপ রিসেট ও সেভ ============ */
  function chainRunHooks() {
    var prevStart = window.__bbxRunStart;
    window.__bbxRunStart = function () {
      tripKm = 0;
      try { if (prevStart) prevStart(); } catch (e) {}
    };
    var prevEnd = window.__bbxRunEnd;
    window.__bbxRunEnd = function (win, msg) {
      lsSet(ODOKEY, odo);
      try { if (prevEnd) prevEnd(win, msg); } catch (e) {}
    };
  }

  function init() {
    buildSignals();
    buildWipers();
    applyAll();
    buildModsUI();
    wireHornButtons();
    wireHazardKey();
    chainRunHooks();
    reg(function tick(dt) {
      var now = performance.now() * 0.001;
      updateSignals(now, dt);
      updateWipers(dt);
      updateSmoke(dt);
      updateOdo(now, dt);
      updateFlag(now);
    });
    // গ্যারেজ ট্যাব পরে খুললেও UI যেন বানায় (চেজ মডিউলের মতো পোলিং)
    var guard = setInterval(function () {
      buildModsUI();
      wireHornButtons();
      if (document.getElementById('tmod-list') && document.getElementById('tmod-list').childElementCount
          && document.getElementById('horn-pick') && document.getElementById('horn-pick').childElementCount) { clearInterval(guard); }
    }, 800);
    setTimeout(function () { clearInterval(guard); }, 60000);
  }
})();
