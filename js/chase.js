/* ============================================================
   বান্দরবান এক্সপ্রেস — POLICE CHASE + SPEED CAMERA
   At night (or with a wanted level) a police pickup hunts
   you down with flashing lightbar and siren. Speed cameras
   on the hill road fine you for breaking 78 km/h and raise
   your wanted stars. Escape by breaking away or finish first.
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

  var LIMIT_KMH = 78;
  var CAM_Z = [210, 430, 610];
  var FINE = 150;

  var wanted = 0;                 // 0..3 stars
  var cleanT = 0;                 // time since last violation
  var prevZ = 0, camArmed = true;
  var speedOverT = 0;
  var cooldown = 0;               // respawn cooldown after escape
  var escapeT = 0, touchT = 0;

  var police = null;              // {g, pos, yaw, speed, red, blue, redM, blueM}
  var siren = null;               // {osc, g, hi}
  var camProps = [];
  var lastRoute = null, lastBuild = -1e9;

  var chip = null, flashDiv = null;

  function starsText() {
    var s = '';
    for (var i = 0; i < 3; i++) s += i < wanted ? '★' : '☆';
    return s;
  }
  function ensureUI() {
    if (!chip) {
      chip = document.createElement('div');
      chip.id = 'bbx-wanted';
      chip.style.cssText = 'position:fixed;top:122px;left:50%;transform:translateX(-50%);z-index:25;background:rgba(10,10,18,.78);border:1px solid rgba(96,165,250,.55);color:#fca5a5;border-radius:999px;padding:3px 12px;font-size:12px;font-weight:700;display:none;pointer-events:none;font-family:inherit;';
      document.body.appendChild(chip);
    }
    if (!flashDiv) {
      flashDiv = document.createElement('div');
      flashDiv.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:0;z-index:60;pointer-events:none;transition:opacity .45s ease-out;';
      document.body.appendChild(flashDiv);
    }
  }
  function updateChip() {
    ensureUI();
    if (wanted > 0 && B.state === 'playing') {
      chip.style.display = 'block';
      chip.textContent = '🚔 ওয়ান্টেড ' + starsText();
    } else {
      chip.style.display = 'none';
    }
  }
  function addWanted(n, why) {
    wanted = clamp(wanted + n, 0, 3);
    cleanT = 0;
    updateChip();
    if (why) B.toast(why);
  }

  // ---------- speed camera props ----------
  function buildCameras() {
    // remove old
    camProps.forEach(function (c) {
      try { B.scene.remove(c); } catch (e) {}
    });
    camProps = [];
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6, metalness: 0.5 });
    var boxMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5, metalness: 0.3 });
    var lensMat = new THREE.MeshBasicMaterial({ color: 0x1e3a8a });
    CAM_Z.forEach(function (z, idx) {
      var side = idx % 2 === 0 ? 1 : -1;
      var x = B.roadCenterX(z) + side * (B.ROAD_HALF_WIDTH + 1.6);
      var y = B.terrainHeight(x, z);
      var g = new THREE.Group();
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.1, 8), poleMat);
      pole.position.set(0, 1.55, 0); g.add(pole);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.3), boxMat);
      head.position.set(0, 3.15, 0); g.add(head);
      var lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), lensMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(-side * 0.14, 3.15, -0.18); g.add(lens);
      var sign = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.03), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      sign.position.set(0, 2.55, 0); g.add(sign);
      g.position.set(x, y, z);
      g.rotation.y = Math.atan(B.roadCenterDX(z)) + (side > 0 ? Math.PI : 0);
      B.scene.add(g);
      camProps.push(g);
    });
    lastRoute = B.routeKey;
  }

  function camFlash() {
    ensureUI();
    flashDiv.style.transition = 'none';
    flashDiv.style.opacity = '0.9';
    requestAnimationFrame(function () {
      flashDiv.style.transition = 'opacity .5s ease-out';
      flashDiv.style.opacity = '0';
    });
    try { B.initAudio(); B.playTone([1568], 0.12, 'square', 0.14); } catch (e) {}
  }

  function checkCameras() {
    var t = B.truck;
    var kmh = Math.abs(t.speed) * 3.6;
    for (var i = 0; i < CAM_Z.length; i++) {
      var z = CAM_Z[i];
      if (prevZ < z && t.pos.z >= z && B.state === 'playing' && !B.freeMode) {
        if (kmh > LIMIT_KMH) {
          camFlash();
          var fine = Math.min(FINE, Math.max(0, B.runCoins));
          B.runCoins -= fine;
          addWanted(1, '📸 স্পিড ক্যামেরা! ' + B.toBn(Math.round(kmh)) + ' কিমি/ঘ — জরিমানা 🪙' + B.toBn(fine));
          speedOverT = 0;
        } else if (kmh > LIMIT_KMH - 18 && Math.abs(t.speed) > 4) {
          B.toast('📸 সামনে স্পিড ক্যামেরা — গতি কমাও!');
        }
      }
    }
    prevZ = t.pos.z;
  }

  // ---------- police vehicle ----------
  function buildPolice() {
    var g = window.BBXVehicles ? window.BBXVehicles.build(0x111827) : null;
    if (!g) return null;
    // white door band hint: thin white box around middle
    var band = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.34, 5.2), new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 }));
    band.position.set(0, 0.95, -0.1); g.add(band);
    // lightbar
    var bar = new THREE.Group();
    var barBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.34), new THREE.MeshStandardMaterial({ color: 0x0b0b0f, roughness: 0.5 }));
    bar.add(barBase);
    var redM = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    var blueM = new THREE.MeshBasicMaterial({ color: 0x2266ff });
    var red = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), redM); red.position.set(-0.32, 0.1, 0);
    var blue = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), blueM); blue.position.set(0.32, 0.1, 0);
    bar.add(red); bar.add(blue);
    var glowTex = window.BBXVehicles.makeGlowTexture();
    function glow(x, color) {
      var m = new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
      var s = new THREE.Sprite(m); s.position.set(x, 0.12, 0); s.scale.setScalar(1.5); bar.add(s);
      return m;
    }
    var redGlow = glow(-0.32, 0xff3333), blueGlow = glow(0.32, 0x3377ff);
    var bbox = new THREE.Box3().setFromObject(g);
    var topY = (bbox.max.y || 2) + 0.1;
    bar.position.set(0, topY, 0.35);
    g.add(bar);
    g.visible = false;
    B.scene.add(g);
    return { g: g, pos: new THREE.Vector3(), yaw: 0, speed: 0, redM: redM, blueM: blueM, redGlow: redGlow, blueGlow: blueGlow, phase: 0 };
  }

  function startSiren() {
    if (siren || !B.audioCtx) return;
    try {
      var c = B.audioCtx;
      var o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 760;
      var g = c.createGain(); g.gain.value = 0;
      var f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
      o.connect(f); f.connect(g); g.connect(c.destination); o.start();
      siren = { osc: o, g: g, hi: false, t: 0 };
    } catch (e) {}
  }
  function stopSiren() {
    if (!siren) return;
    try { siren.g.gain.setTargetAtTime(0, B.audioCtx.currentTime, 0.1); var s = siren; setTimeout(function () { try { s.osc.stop(); } catch (e) {} }, 400); } catch (e) {}
    siren = null;
  }

  function spawnPolice() {
    if (!police) police = buildPolice();
    if (!police) return;
    var t = B.truck;
    var behind = 34;
    var z = clamp(t.pos.z - behind, 4, B.FINISH_Z - 10);
    var x = B.roadCenterX(z) + (Math.random() < 0.5 ? -1.6 : 1.6);
    police.pos.set(x, B.terrainHeight(x, z), z);
    police.yaw = Math.atan(B.roadCenterDX(z));
    police.speed = Math.abs(t.speed) + 3;
    police.g.visible = true;
    startSiren();
    addWanted(0, '🚔 পুলিশ পিছু নিয়েছে! পালাও!');
  }

  function despawnPolice() {
    if (police) police.g.visible = false;
    stopSiren();
    cooldown = 12;
    escapeT = 0; touchT = 0;
  }

  function updatePolice(dt) {
    if (!police) return;
    var t = B.truck;
    var dist = police.pos.distanceTo(t.pos);
    // target: slightly ahead of player
    var fx = Math.sin(t.yaw), fz = Math.cos(t.yaw);
    var tx = t.pos.x + fx * 2.2, tz = t.pos.z + fz * 2.2;
    // max chase speed: a touch above player's current pace, capped
    var maxSpd = clamp(Math.abs(t.speed) + 3.2, 10, 27);
    var dx = tx - police.pos.x, dz = tz - police.pos.z;
    var d = Math.sqrt(dx * dx + dz * dz) || 0.001;
    var desired = Math.atan2(dx, dz);
    var dy = desired - police.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    police.yaw += clamp(dy, -1.8 * dt, 1.8 * dt);
    // rubber-band: if far behind, close gap faster (but escapable)
    var effMax = maxSpd + clamp((dist - 30) * 0.06, 0, 4);
    police.speed += ((d > 3 ? effMax : Math.abs(t.speed)) - police.speed) * Math.min(1, dt * 1.6);
    if (Math.abs(dy) > 1.2) police.speed *= Math.pow(0.4, dt); // slow in sharp turns
    police.pos.x += Math.sin(police.yaw) * police.speed * dt;
    police.pos.z += Math.cos(police.yaw) * police.speed * dt;
    // keep on the hill (soft clamp to road corridor)
    var cx = B.roadCenterX(police.pos.z);
    var off = police.pos.x - cx;
    if (Math.abs(off) > 10) police.pos.x = cx + Math.sign(off) * 10;
    police.pos.y = B.terrainHeight(police.pos.x, police.pos.z);
    police.g.position.copy(police.pos);
    police.g.rotation.order = 'YXZ';
    police.g.rotation.y = police.yaw;
    var slope = (B.roadHeight(police.pos.z + 2.5) - B.roadHeight(police.pos.z - 2.5)) / 5;
    police.g.rotation.x = clamp(-Math.atan(slope), -0.3, 0.3);
    // lightbar strobe
    police.phase += dt * 7;
    var on = Math.sin(police.phase) > 0;
    police.redM.color.setHex(on ? 0xff2222 : 0x550000);
    police.blueM.color.setHex(on ? 0x000a33 : 0x2266ff);
    police.redGlow.opacity = on ? 0.95 : 0.08;
    police.blueGlow.opacity = on ? 0.08 : 0.95;
    // siren volume by distance
    if (siren && B.audioCtx) {
      siren.t += dt;
      if (siren.t > 0.42) {
        siren.t = 0; siren.hi = !siren.hi;
        siren.osc.frequency.setTargetAtTime(siren.hi ? 985 : 740, B.audioCtx.currentTime, 0.05);
      }
      var vol = B.isMuted ? 0 : clamp(0.085 * (1 - dist / 130), 0, 0.085);
      siren.g.gain.setTargetAtTime(vol, B.audioCtx.currentTime, 0.12);
    }
    // caught?
    if (dist < 3.1 && Math.abs(t.speed) < police.speed + 2) {
      touchT += dt;
      if (touchT > 0.9) {
        wanted = 0; updateChip();
        despawnPolice();
        B.toast('🚔 ধরা পড়েছো!');
        B.endGame(false, 'পুলিশের হাতে ধরা পড়লে!');
        return;
      }
    } else touchT = Math.max(0, touchT - dt * 2);
    // escaped?
    if (dist > 58) {
      escapeT += dt;
      if (escapeT > 3.5) {
        addWanted(-1, '😎 পুলিশকে ফাঁকি দিয়েছো!');
        despawnPolice();
      }
    } else escapeT = 0;
    // stuck far behind → warp closer (fair pressure, still escapable with speed)
    if (dist > 95) {
      var wz = clamp(t.pos.z - 30, 4, B.FINISH_Z - 10);
      var wx = B.roadCenterX(wz);
      police.pos.set(wx, B.terrainHeight(wx, wz), wz);
    }
  }

  function tick(dt) {
    if (!B) return;
    if (B.state !== 'playing') { if (chip) chip.style.display = 'none'; return; }
    var now = performance.now() * 0.001;
    if (now - lastBuild > 2 && lastRoute !== B.routeKey) buildCameras();
    var t = B.truck;
    var kmh = Math.abs(t.speed) * 3.6;
    cooldown -= dt;
    cleanT += dt;
    if (cleanT > 25 && wanted > 0 && !police) { wanted--; cleanT = 0; updateChip(); }

    checkCameras();

    // sustained speeding at night builds heat
    var night = (window._nightF || 0) > 0.5;
    if (kmh > LIMIT_KMH && Math.abs(t.speed) > 5) {
      speedOverT += dt;
      if (night && speedOverT > 2.2 && wanted < 2) {
        addWanted(1, '🚔 রাতে গতি বেশি! হাইওয়ে পুলিশ সতর্ক!');
        speedOverT = 0;
      }
    } else speedOverT = Math.max(0, speedOverT - dt * 2);

    var shouldChase = !B.freeMode && (night || wanted >= 2) && Math.abs(t.speed) > 5;
    if (!police || !police.g.visible) {
      if (shouldChase && cooldown <= 0 && t.pos.z > 40) spawnPolice();
    } else {
      if (!shouldChase && wanted === 0 && !night) { despawnPolice(); }
      else updatePolice(dt);
    }
    updateChip();
  }

  function init() {
    reg(tick);
    ensureUI();
    buildCameras();
    window.__bbxRunStart = (function (prev) {
      return function () {
        wanted = 0; cleanT = 0; speedOverT = 0; cooldown = 6; escapeT = 0; touchT = 0;
        prevZ = B.truck.pos.z;
        buildCameras();
        if (police) { police.g.visible = false; stopSiren(); }
        updateChip();
        if (prev) prev();
      };
    })(window.__bbxRunStart);
    window.__bbxRunEnd = (function (prev) {
      return function (win, msg) {
        if (police) { police.g.visible = false; stopSiren(); }
        wanted = 0; updateChip();
        if (prev) prev(win, msg);
      };
    })(window.__bbxRunEnd);
    window.BBXChase = {
      get wanted() { return wanted; },
      get active() { return !!(police && police.g.visible); }
    };
  }
})();
