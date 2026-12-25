/* ============================================================
   বান্দরবান এক্সপ্রেস — PHASE A: বাংলাদেশি পরিচয় (BD Identity)
   ১. ভূমিধ্বস (landslide) জোন — বৃষ্টি হলে পাহাড় থেকে পাথর পড়ে,
      হারালে কয়েন কাটে, HUD-এ সতর্কবার্তা দেখায়।
   ২. পহেলা বৈশাখ সাজ — ট্রাকে রঙিন পতাকা মালা (bunting)
      গ্যারেজ থেকে চালু/বন্ধ, রিসেট হলেও মনে রাখে।
   ৩. জিতলে কনফেটি ফোয়ারা (spawnP দিয়ে) + নববর্ষী শুভেচ্ছা।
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
  // defer boot one tick so module-level vars everywhere are initialized first
  setTimeout(function () {
    if (!tryBoot()) {
      var iv = setInterval(function () { if (tryBoot()) clearInterval(iv); }, 60);
      setTimeout(function () { clearInterval(iv); }, 30000);
    }
  }, 0);
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var LSKEY = 'bbx_phase_a_v1';
  var pref = Object.assign({ bunting: true }, lsGet(LSKEY, {}));
  function savePref() { lsSet(LSKEY, pref); }

  /* ---------------- ১. ভূমিধ্বস জোন ---------------- */
  var LANDSLIDE = {
    nilachal: [[125, 155], [430, 458]],
    nilgiri:  [[250, 282], [520, 552]],
    thanchi:  [[200, 232], [380, 412]],
    sangu:    [[140, 172], [470, 502]],
    srimangal: [[225, 252]],
    haor:     [[300, 328], [478, 508]],
    coxs:     [[160, 188], [390, 418]]
  };
  var rocks = [], rockGeo = null, rockMats = null, spawnT = 0, lastHit = -10;

  function ensureWarnBanner() {
    var el = document.getElementById('bbx-landslide-warn');
    if (el) return el;
    var hud = document.getElementById('hud');
    if (!hud) return null;
    el = document.createElement('div');
    el.id = 'bbx-landslide-warn';
    el.textContent = '⚠️ ভূমিধ্বস জোন — সাবধানে চালান!';
    el.style.cssText = 'position:fixed;top:52px;left:50%;transform:translateX(-50%);z-index:25;' +
      'background:#dc2626;color:#fef2f2;font-size:11px;font-weight:800;letter-spacing:.4px;' +
      'padding:4px 14px;border-radius:8px;border:2px solid #fbbf24;display:none;pointer-events:none;' +
      'animation:bbx-warn-pulse 0.9s ease-in-out infinite;';
    var style = document.createElement('style');
    style.textContent = '@keyframes bbx-warn-pulse { 0%,100% { opacity:1; transform:translateX(-50%) scale(1); } 50% { opacity:0.65; transform:translateX(-50%) scale(0.96); } }';
    document.head.appendChild(style);
    hud.appendChild(el);
    return el;
  }

  function inLandslideZone(z) {
    var zlist = LANDSLIDE[B.routeKey] || [];
    for (var i = 0; i < zlist.length; i++) if (z >= zlist[i][0] && z <= zlist[i][1]) return true;
    return false;
  }
  function onAnyBridge(z) {
    var bz = window._bridgeZones;
    if (!bz) return false;
    for (var i = 0; i < bz.length; i++) if (z >= bz[i].zMin && z <= bz[i].zMax) return true;
    return false;
  }
  function spawnRock() {
    if (!rockGeo) rockGeo = new THREE.DodecahedronGeometry(0.75, 0);
    if (!rockMats) rockMats = [new THREE.MeshLambertMaterial({ color: 0x5b5248 }), new THREE.MeshLambertMaterial({ color: 0x6e6355 }), new THREE.MeshLambertMaterial({ color: 0x4b443c })];
    var mesh = new THREE.Mesh(rockGeo, rockMats[Math.floor(Math.random() * 3)]);
    var s = 0.55 + Math.random() * 0.55;
    mesh.scale.setScalar(s);
    var cx = B.roadCenterX(B.truck.pos.z);
    mesh.position.set(cx + (Math.random() - 0.5) * 7, B.truck.pos.y + 11 + Math.random() * 4, B.truck.pos.z + (Math.random() - 0.5) * 8);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    B.scene.add(mesh);
    rocks.push({ mesh: mesh, vy: 0, r: 0.75 * s, bounces: 0, tumble: (Math.random() - 0.5) * 3 });
  }
  function stepLandslide(dt) {
    if (!B || B.state !== 'playing') { hideWarn(); return; }
    var t = performance.now() * 0.001;
    var z = B.truck.pos.z, raining = !!window._isRain;
    var inZone = raining && inLandslideZone(z) && !onAnyBridge(z);
    var warn = document.getElementById('bbx-landslide-warn');
    if (inZone) { if (!warn) warn = ensureWarnBanner(); if (warn) warn.style.display = 'block'; }
    else if (warn) warn.style.display = 'none';
    if (inZone) {
      spawnT += dt;
      if (spawnT > 2.3 && rocks.length < 5) { spawnT = 0; spawnRock(); }
    } else spawnT = 0;
    var hitCd = t - lastHit > 3;
    for (var i = rocks.length - 1; i >= 0; i--) {
      var rk = rocks[i];
      rk.vy -= 21 * dt;
      rk.mesh.position.y += rk.vy * dt;
      rk.mesh.rotation.x += rk.tumble * dt; rk.mesh.rotation.y += rk.tumble * 0.7 * dt;
      var gy = B.terrainHeight(rk.mesh.position.x, rk.mesh.position.z) + rk.r * 0.55;
      if (rk.mesh.position.y <= gy) {
        rk.mesh.position.y = gy;
        rk.vy = Math.abs(rk.vy) > 3 ? -rk.vy * 0.35 : 0;
        rk.bounces++;
        try {
          B.spawnP(rk.mesh.position.clone(), new THREE.Vector3((Math.random() - 0.5) * 3, 2.2 + Math.random() * 2, (Math.random() - 0.5) * 3), 0x6b5b49, 0.55, { grav: 12, scale: 0.45, grow: 1.6, opacity: 0.8 });
          if (B.playThud) B.playThud();
        } catch (e) {}
        if (rk.bounces > 1 || rk.vy === 0) {
          try { B.scene.remove(rk.mesh); } catch (e) {}
          rocks.splice(i, 1);
        }
        continue;
      }
      var dx = B.truck.pos.x - rk.mesh.position.x, dz = B.truck.pos.z - rk.mesh.position.z;
      var dy = B.truck.pos.y + 1.0 - rk.mesh.position.y;
      var d2 = dx * dx + dz * dz + dy * dy;
      if (hitCd && d2 < Math.pow(rk.r + 1.5, 2)) {
        lastHit = t;
        try {
          B.truck.speed *= 0.3;
          window._hitShake = Math.max(window._hitShake || 0, 0.6);
          if (B.playThud) B.playThud();
          var newCoins = Math.max(0, (B.runCoins || 0) - 25);
          B.runCoins = newCoins;
          B.toast('🪨 পাথর আঘাত করেছে! −২৫ কয়েন');
        } catch (e) {}
        try { B.scene.remove(rk.mesh); } catch (e) {}
        rocks.splice(i, 1);
      }
    }
  }
  function hideWarn() { var w = document.getElementById('bbx-landslide-warn'); if (w) w.style.display = 'none'; }
  function clearRocks() {
    for (var i = 0; i < rocks.length; i++) { try { B.scene.remove(rocks[i].mesh); } catch (e) {} }
    rocks.length = 0;
  }

  /* ---------------- ২. পহেলা বৈশাখ: পতাকা মালা ---------------- */
  var flagGroup = null, flagBuilt = false;
  var FLAG_COLORS = ['#c8102e', '#006a4e', '#facc15', '#f8fafc'];

  function buildBunting() {
    if (flagGroup) return flagGroup;
    if (!B || !B.chassis) return null;
    flagGroup = new THREE.Group();
    var stringMat = new THREE.MeshLambertMaterial({ color: 0x2d2419 });
    var string = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.95, 5), stringMat);
    string.rotation.z = Math.PI / 2;
    string.position.set(0, 2.07, 1.66);
    flagGroup.add(string);
    var triShape = new THREE.BufferGeometry();
    triShape.setAttribute('position', new THREE.Float32BufferAttribute([-0.085, 0, 0, 0.085, 0, 0, 0, -0.19, 0], 3));
    triShape.setIndex([0, 1, 2]);
    triShape.computeVertexNormals();
    for (var i = 0; i < 11; i++) {
      var u = (i + 0.5) / 11, x = -0.9 + u * 1.8;
      var sag = 2.05 - 0.10 * (1 - Math.pow(x / 0.95, 2));
      var flagMat = new THREE.MeshLambertMaterial({ color: FLAG_COLORS[i % FLAG_COLORS.length], side: THREE.DoubleSide, emissive: 0x0a0a0a });
      var tri = new THREE.Mesh(triShape, flagMat);
      tri.position.set(x, sag, 1.66);
      flagGroup.add(tri);
    }
    // মাঝে ৩টি গাঁদাফুল (মালা)
    var flowerGeo = new THREE.SphereGeometry(0.075, 6, 5);
    var flowerMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0x3a2503 });
    [-0.32, 0, 0.32].forEach(function (x) {
      var f = new THREE.Mesh(flowerGeo, flowerMat);
      f.position.set(x, 1.93, 1.66);
      flagGroup.add(f);
    });
    flagGroup.visible = pref.bunting;
    B.chassis.add(flagGroup);
    flagBuilt = true;
    return flagGroup;
  }
  function applyBunting() {
    var g = buildBunting();
    if (g) g.visible = pref.bunting;
    return !!g;
  }
  function buildBuntingUI() {
    var anchor = document.querySelector('[data-btheme="fire"]');
    var row = anchor ? anchor.parentElement : null;
    if (!row) return;
    var wrap = document.createElement('div');
    wrap.className = 'flex items-center justify-between';
    wrap.innerHTML = '<span class="text-[11px] text-stone-300">নববর্ষ সাজ:</span>' +
      '<button id="bbx-boishakh-toggle" type="button" class="px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ' +
      (pref.bunting ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-white/15 bg-white/5 text-stone-300') + '">' +
      (pref.bunting ? 'পতাকা মালা চালু' : 'পতাকা মালা বন্ধ') + '</button>';
    row.parentElement.insertBefore(wrap, row.nextSibling);
    var btn = wrap.querySelector('#bbx-boishakh-toggle');
    btn.addEventListener('click', function () {
      pref.bunting = !pref.bunting; savePref();
      applyBunting();
      btn.textContent = pref.bunting ? 'পতাকা মালা চালু' : 'পতাকা মালা বন্ধ';
      btn.className = 'px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer border ' +
        (pref.bunting ? 'border-amber-400 bg-amber-400/20 text-amber-200' : 'border-white/15 bg-white/5 text-stone-300');
      if (B.toast) B.toast(pref.bunting ? '🎉 পহেলা বৈশাখ সাজ চালু!' : 'পতাকা মালা সরানো হলো');
    });
  }

  /* ---------------- ২.৫ বাংলা ট্রাক-আর্ট কুইক পিক ---------------- */
  var TRUCK_ART_LINES = ['মায়ের দোয়া', 'আল্লাহ ভরসা', 'মায়া গাড়ি', 'পথের বন্ধু', 'বান্দরবান এক্সপ্রেস'];
  function buildBannerChips() {
    var bannerInput = document.getElementById('inp-banner');
    if (!bannerInput || document.getElementById('bbx-art-chips')) return;
    var wrap = document.createElement('div');
    wrap.id = 'bbx-art-chips';
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:-2px;';
    TRUCK_ART_LINES.forEach(function (line) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.textContent = line;
      chip.style.cssText = 'font-size:10px;font-weight:700;padding:2px 8px;border-radius:6px;cursor:pointer;' +
        'border:1px solid rgba(251,191,36,0.4);background:rgba(120,53,15,0.35);color:#fcd34d;';
      chip.addEventListener('click', function () {
        bannerInput.value = line;
        try { bannerInput.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        if (B.toast) B.toast('🚚 লেখা সেট হলো: ' + line);
      });
      wrap.appendChild(chip);
    });
    bannerInput.parentElement.insertBefore(wrap, bannerInput.nextSibling);
  }

  /* ---------------- ৩. জিতলে কনফেটি ---------------- */
  var CONFETTI = [0xc8102e, 0x006a4e, 0xfacc15, 0xf8fafc, 0x22c55e, 0xf97316, 0x38bdf8];
  function confettiBurst() {
    if (!B) return;
    try {
      for (var i = 0; i < 70; i++) {
        var col = CONFETTI[i % CONFETTI.length];
        _cf1.set(B.truck.pos.x + (Math.random() - 0.5) * 2.4, B.truck.pos.y + 2.6 + Math.random() * 1.6, B.truck.pos.z + (Math.random() - 0.5) * 2.4);
        _cf2.set((Math.random() - 0.5) * 5.5, 1.5 + Math.random() * 3.2, (Math.random() - 0.5) * 5.5);
        B.spawnP(_cf1, _cf2, col, 1.5 + Math.random() * 0.7, { grav: 7.5, scale: 0.22, grow: 1.5, opacity: 0.95 });
      }
      if (B.toast) B.toast('🎉 শুভ নববর্ষ · সাবাশ ওস্তাদ!');
    } catch (e) {}
  }
  var _cf1 = new THREE.Vector3(), _cf2 = new THREE.Vector3();

  /* ---------------- boot ---------------- */
  function init() {
    try {
      ensureWarnBanner();
      buildBuntingUI();
      buildBannerChips();
      // confetti on win — chain whatever __bbxRunEnd already exists (drift/ghost/chase)
      var prev = window.__bbxRunEnd;
      window.__bbxRunEnd = function (win, msg) { try { if (win) confettiBurst(); } catch (e) {} if (prev) prev(win, msg); };
      // re-hide warn + clear rocks on run boundaries
      var prevStart = window.__bbxRunStart;
      window.__bbxRunStart = function () { clearRocks(); hideWarn(); if (prevStart) prevStart(); };
      // tick for landslides
      window.BBXTickers = window.BBXTickers || [];
      window.BBXTickers.push(stepLandslide);
      // apply bunting once truck model exists (retry like other modules)
      var tries = 0;
      var iv = setInterval(function () {
        if (applyBunting()) clearInterval(iv);
        if (++tries > 150) clearInterval(iv);
      }, 200);
    } catch (e) { console.warn('phase-a init failed:', e); }
  }
})();
