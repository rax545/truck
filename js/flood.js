/* ============================================================
   বান্দরবান এক্সপ্রেস — FLOOD: হঠাৎ বন্যায় ডুবা রাস্তা
   হাওর ও নদী রুটে (হ + সাঙ্গু/থানচি) বৃষ্টির সময় র‍্যান্ডম
   একটি ~৩২ মিটার অংশ পানিতে ডুবে যায় — নীলচে স্বচ্ছ পানি,
   ৪৫ মি আগে হলুদ "⚠ পানি" সাইন, ভেতরে ঢুকে পড়লে ভার পানি:
   গতি ভারী drag-এ কমে, চাকার ছিটে পানি ওঠে, toast + ব্যানার।
   প্রতি রানে একবার টস (হাওর ৭৫% / সাঙ্গু-থানচি ৪০% / হালকা রুট ১৫%),
   সেতু এড়িয়ে জোন বসানো হয়, নতুন রানে পুরনো জোন সাফ।
   ============================================================ */
(function () {
  'use strict';
  var B = null, booted = false;
  function tryBoot() {
    if (!window.BBX || !window.BBX.worldGroup) return false;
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

  var zone = null;      // {z0, z1, water, signGroup, warned}
  var sprayT = 0;
  var banner = null;

  function ensureBanner() {
    if (banner) return banner;
    banner = document.createElement('div');
    banner.id = 'bbx-flood-banner';
    banner.textContent = '🌊 পানি বেড়েছে — ধীরে পার হও!';
    banner.style.cssText = 'position:fixed;top:86px;left:50%;transform:translateX(-50%);z-index:26;' +
      'background:rgba(29,78,216,.92);color:#eff6ff;font-size:12px;font-weight:800;letter-spacing:.3px;' +
      'padding:5px 16px;border-radius:10px;border:2px solid #93c5fd;display:none;pointer-events:none;' +
      'box-shadow:0 4px 14px rgba(0,0,0,.45);';
    document.body.appendChild(banner);
    return banner;
  }
  function showBanner() { ensureBanner(); if (banner) banner.style.display = 'block'; }
  function hideBanner() { if (banner) banner.style.display = 'none'; }

  function clearZone() {
    if (zone) {
      try { B.worldGroup.remove(zone.water); } catch (e) {}
      try { B.worldGroup.remove(zone.signGroup); } catch (e) {}
      try { zone.water.material.dispose(); zone.water.geometry.dispose(); } catch (e) {}
      zone = null;
    }
    hideBanner();
  }

  function makeSignTexture() {
    var c = document.createElement('canvas'); c.width = 256; c.height = 160;
    var x = c.getContext('2d');
    x.fillStyle = '#facc15'; x.fillRect(0, 0, 256, 160);
    x.strokeStyle = '#111827'; x.lineWidth = 10; x.strokeRect(6, 6, 244, 148);
    x.fillStyle = '#111827'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = 'bold 46px "Hind Siliguri", sans-serif';
    x.fillText('🌊 পানি', 128, 58);
    x.font = 'bold 30px "Hind Siliguri", sans-serif';
    x.fillText('ধীর গতিতে যাও', 128, 116);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function rollFlood() {
    clearZone();
    if (B.freeMode) return;
    var key = B.routeKey || 'nilachal';
    var chance = (key === 'haor') ? 0.75 : (key === 'sangu' || key === 'thanchi') ? 0.4 : 0.15;
    var rainy = !!window._isRain;
    if (Math.random() > chance) return;
    if (!rainy && Math.random() > 0.35) return;   // বৃষ্টি না হলে কম জোটে
    var F = B.FINISH_Z || 720;
    var zc = F * (0.3 + Math.random() * 0.4);
    // সেতু এড়িয়ে সামঞ্জস্য
    var bz = window._bridgeZones || [];
    for (var tries = 0; tries < 8; tries++) {
      var bad = false;
      for (var j = 0; j < bz.length; j++) {
        if (zc + 17 > bz[j].zMin - 14 && zc - 17 < bz[j].zMax + 14) { bad = true; break; }
      }
      if (!bad) break;
      zc += 95;
      if (zc > F * 0.85) zc = Math.round(F * 0.55);
    }
    var z0 = Math.round(zc - 16), z1 = Math.round(zc + 16);
    var cx = B.roadCenterX(zc);
    var y = B.terrainHeight(cx, zc) + 0.07;

    // পানির তল
    var geo = new THREE.PlaneGeometry(9.6, z1 - z0 + 2);
    geo.rotateX(-Math.PI / 2);
    var mat = new THREE.MeshStandardMaterial({ color: 0x2f6bd6, transparent: true, opacity: 0.55, roughness: 0.12, metalness: 0.45, depthWrite: false });
    var water = new THREE.Mesh(geo, mat);
    water.position.set(cx, y, zc);
    water.rotation.y = Math.atan(B.roadCenterDX(zc));
    B.worldGroup.add(water);
    // হালকা স্রোতের রেখা (২টি লম্বা ফিতো)
    var streakMat = new THREE.MeshBasicMaterial({ color: 0xbfdbfe, transparent: true, opacity: 0.5, depthWrite: false });
    [-1.6, 1.7].forEach(function (off) {
      var sg = new THREE.PlaneGeometry(0.5, z1 - z0);
      sg.rotateX(-Math.PI / 2);
      var s = new THREE.Mesh(sg, streakMat);
      s.position.set(cx + off, y + 0.015, zc);
      s.rotation.y = water.rotation.y;
      B.worldGroup.add(s);
    });

    // ৪৫ মি আগে সতর্ক সাইন
    var signZ = z0 - 45;
    var sx = B.roadCenterX(signZ) + (B.ROAD_HALF_WIDTH || 4.2) + 1.3;
    var sy = B.terrainHeight(sx, signZ);
    var signGroup = new THREE.Group();
    var postMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 2.8, 6), postMat);
    post.position.set(0, 1.4, 0); signGroup.add(post);
    var board = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.45), new THREE.MeshBasicMaterial({ map: makeSignTexture(), side: THREE.DoubleSide }));
    board.position.set(0, 3.0, 0); board.rotation.y = 0.3; signGroup.add(board);
    signGroup.position.set(sx, sy, signZ);
    B.worldGroup.add(signGroup);

    zone = { z0: z0, z1: z1, water: water, signGroup: signGroup, warned: false };
  }

  function tick(dt) {
    if (!zone) return;
    var t = B.truck;
    if (B.state !== 'playing') { hideBanner(); return; }
    // পানিতে আলোর ঢেউ
    zone.water.material.opacity = 0.46 + Math.sin(performance.now() * 0.0032) * 0.13;
    var z = t.pos.z;
    var inZ = z > zone.z0 - 3 && z < zone.z1 + 3;
    if (inZ) {
      t.speed *= Math.pow(0.30, dt);              // ভারী পানির ড্র্যাগ
      showBanner();
      if (!zone.warned) { zone.warned = true; B.toast('🌊 পানি বেড়েছে! ধীরে পার হও'); }
      sprayT -= dt;
      if (sprayT <= 0 && Math.abs(t.speed) > 2) {
        sprayT = 0.07;
        var back = new THREE.Vector3(-Math.sin(t.yaw) * 2.4, 1.6 + Math.random(), -Math.cos(t.yaw) * 2.4);
        var pos = new THREE.Vector3(t.pos.x + (Math.random() - 0.5) * 1.8, t.pos.y + 0.3, z - Math.cos(t.yaw) * 1.3);
        try { B.spawnP(pos, back, 0xa8cdf0, 0.6, { grav: 9, scale: 0.3, grow: 0.75, opacity: 0.78 }); } catch (e) {}
      }
    } else {
      hideBanner();
    }
  }

  function init() {
    reg(tick);
    // নতুন রানে টস
    var prevStart = window.__bbxRunStart;
    window.__bbxRunStart = function () {
      try { if (prevStart) prevStart(); } catch (e) {}
      try { rollFlood(); } catch (e) { zone = null; }
    };
    var prevEnd = window.__bbxRunEnd;
    window.__bbxRunEnd = function (win, msg) {
      hideBanner();
      try { if (prevEnd) prevEnd(win, msg); } catch (e) {}
    };
    ensureBanner();
  }
})();
