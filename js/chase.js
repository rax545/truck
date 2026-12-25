/* ============================================================
   বান্দরবান এক্সপ্রেস — POLICE CHASE + SPEED CAMERA
   At night (or with a wanted level >= 1, e.g. after a speed
   camera fine) a liveried police pickup — white body, navy band,
   "পুলিশ" door/tailgate stencils, red/blue lightbar — hunts you
   down with flashing lightbar and siren. Speed cameras are placed
   proportionally along the route (20% / 45% / 70% of FINISH_Z).
   Escape by breaking away or finish first.
   রোডব্লক (wanted ≥ ২): রাস্তার মাঝে পুলিশ ব্যারিকেড —
   পাশ ফাঁক দিয়ে এড়িয়ে যাও, ধাক্কা লাগলে গতি ধসে পড়ে।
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
  var FINE = 150;
  function getCamZs() {
    var F = (B && B.FINISH_Z) || 720;
    return [Math.round(F * 0.20), Math.round(F * 0.45), Math.round(F * 0.70)];
  }

  var wanted = 0;                 // 0..3 stars
  var cleanT = 0;                 // time since last violation
  var prevZ = 0, camArmed = true;
  var speedOverT = 0;
  var cooldown = 0;               // respawn cooldown after escape
  var escapeT = 0, touchT = 0;

  var police = null;              // {g, pos, yaw, speed, red, blue, redM, blueM}
  var roadblock = null;           // {g, z, x, half} — পুলিশ ব্যারিকেড (wanted >= 2)
  var rbCooldown = 0;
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
    getCamZs().forEach(function (z, idx) {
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
    var camZs = getCamZs();
    for (var i = 0; i < camZs.length; i++) {
      var z = camZs[i];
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
  function textPanel(w, h, pxPerUnit, draw) {
    var c = document.createElement('canvas');
    c.width = Math.max(4, Math.round(w * pxPerUnit));
    c.height = Math.max(4, Math.round(h * pxPerUnit));
    var ctx = c.getContext('2d');
    if (ctx) draw(ctx, c.width, c.height);
    var tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    tex.colorSpace = (THREE.SRGBColorSpace !== undefined) ? THREE.SRGBColorSpace : undefined;
    var mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.05, transparent: true });
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }
  function paintDoorSide(ctx, W, H) {
    // white base
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, W, H);
    // navy band across the middle
    ctx.fillStyle = '#0f2a43'; ctx.fillRect(0, H * 0.34, W, H * 0.40);
    // gold pinstripes
    ctx.fillStyle = '#d4af37'; ctx.fillRect(0, H * 0.315, W, H * 0.035); ctx.fillRect(0, H * 0.735, W, H * 0.035);
    // star badge
    ctx.fillStyle = '#d4af37';
    var sx = W * 0.135, sy = H * 0.54, r = H * 0.155;
    ctx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a = -Math.PI / 2 + (i * Math.PI * 2) / 5, a2 = a + Math.PI / 5;
      ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
      ctx.lineTo(sx + Math.cos(a2) * r * 0.45, sy + Math.sin(a2) * r * 0.45);
    }
    ctx.closePath(); ctx.fill();
    // Bengali + Latin stencils
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 ' + Math.round(H * 0.30) + 'px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('পুলিশ', W * 0.48, H * 0.475);
    ctx.font = '800 ' + Math.round(H * 0.155) + 'px sans-serif';
    ctx.fillStyle = '#dbe4ee';
    ctx.fillText('P O L I C E', W * 0.48, H * 0.665);
    // small unit line above the band
    ctx.font = '700 ' + Math.round(H * 0.11) + 'px "Hind Siliguri", sans-serif';
    ctx.fillStyle = '#12395b';
    ctx.fillText('বান্দরবান হাইওয়ে পুলিশ', W * 0.5, H * 0.155);
  }
  function paintTailgate(ctx, W, H) {
    ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#0f2a43'; ctx.fillRect(0, H * 0.08, W, H * 0.84);
    ctx.fillStyle = '#d4af37'; ctx.fillRect(0, H * 0.06, W, H * 0.05); ctx.fillRect(0, H * 0.89, W, H * 0.05);
    ctx.fillStyle = '#d4af37';
    ctx.font = '800 ' + Math.round(H * 0.52) + 'px "Hind Siliguri", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('পুলিশ', W * 0.44, H * 0.52);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 ' + Math.round(H * 0.30) + 'px sans-serif';
    ctx.fillText('★', W * 0.13, H * 0.52);
    ctx.fillText('★', W * 0.75, H * 0.52);
  }
  function buildPolice() {
    var g = new THREE.Group();
    var white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.08 });
    var navy = new THREE.MeshStandardMaterial({ color: 0x0f2a43, roughness: 0.5, metalness: 0.12 });
    var darkGlass = new THREE.MeshStandardMaterial({ color: 0x111c26, roughness: 0.15, metalness: 0.65 });
    var bumper = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.6, metalness: 0.3 });
    var chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.5, 4.9), navy);
    chassis.position.set(0, 0.62, 0); g.add(chassis);
    var body = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.55, 4.7), white);
    body.position.set(0, 1.02, 0); g.add(body);
    var hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.3, 1.05), white);
    hood.position.set(0, 1.12, 1.85); g.add(hood);
    var cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.58, 2.05), white);
    cab.position.set(0, 1.55, -0.25); g.add(cab);
    var windshield = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.4, 0.06), darkGlass);
    windshield.position.set(0, 1.6, 0.79); windshield.rotation.x = 0.22; g.add(windshield);
    var rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.36, 0.06), darkGlass);
    rearGlass.position.set(0, 1.58, -1.28); g.add(rearGlass);
    var bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 1.15), navy);
    bed.position.set(0, 1.34, -1.62); g.add(bed);
    [[-0.92], [0.92]].forEach(function ([sx]) {
      var doorMat = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.6, 1.7), white);
      doorMat.position.set(sx, 1.04, 0.28); g.add(doorMat);
    });
    var fB = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.18), bumper); fB.position.set(0, 0.72, 2.48); g.add(fB);
    var rB = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.22, 0.18), bumper); rB.position.set(0, 0.72, -2.48); g.add(rB);
    // wheels (dark, slightly larger than livery truck)
    var wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    var wheelMat = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.85 });
    var hubMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.35, metalness: 0.7 });
    [[-0.86, 1.55], [0.86, 1.55], [-0.86, -1.5], [0.86, -1.5]].forEach(function ([wx, wz]) {
      var w = new THREE.Mesh(wheelGeo, wheelMat); w.position.set(wx, 0.42, wz); g.add(w);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.32, 10).rotateZ(Math.PI / 2), hubMat);
      hub.position.set(wx, 0.42, wz); g.add(hub);
    });
    // livery decals — doors (both sides) + tailgate (faces the pursued truck)
    var sideL = textPanel(3.4, 0.68, 190, paintDoorSide);
    sideL.position.set(0.935, 1.04, 0.1); sideL.rotation.y = Math.PI / 2; g.add(sideL);
    var sideR = textPanel(3.4, 0.68, 190, paintDoorSide);
    sideR.position.set(-0.935, 1.04, 0.1); sideR.rotation.y = -Math.PI / 2; g.add(sideR);
    var tail = textPanel(1.58, 0.55, 190, paintTailgate);
    tail.position.set(0, 1.03, -2.4); tail.rotation.y = Math.PI; g.add(tail);
    // lightbar
    var bar = new THREE.Group();
    var barBase = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.34), new THREE.MeshStandardMaterial({ color: 0x0b0b0f, roughness: 0.5 }));
    bar.add(barBase);
    var redM = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    var blueM = new THREE.MeshBasicMaterial({ color: 0x2266ff });
    var red = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), redM); red.position.set(-0.32, 0.1, 0);
    var blue = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), blueM); blue.position.set(0.32, 0.1, 0);
    bar.add(red); bar.add(blue);
    var glowTex = (window.BBXVehicles && window.BBXVehicles.makeGlowTexture) ? window.BBXVehicles.makeGlowTexture() : (function () {
      var c = document.createElement('canvas'); c.width = c.height = 64;
      var ctx = c.getContext('2d');
      var gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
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

  // ---------- roadblock: পুলিশ ব্যারিকেড ----------
  function buildRoadblock() {
    var g = new THREE.Group();
    // striped barricade boards
    var orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, emissive: 0x2a1500 });
    var white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 });
    function board(y) {
      var b = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.34, 0.14), orange);
      b.position.set(0, y, 0); g.add(b);
      [-1.35, 0, 1.35].forEach(function (sx) {
        var s = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.35, 0.15), white);
        s.position.set(sx, y, 0.005); g.add(s);
      });
    }
    board(1.05); board(0.62);
    // legs
    [-2.0, 2.0].forEach(function (lx) {
      var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.35, 8), dark);
      leg.position.set(lx, 0.67, 0); g.add(leg);
    });
    // cones on both ends
    [-2.6, 2.6].forEach(function (cx) {
      var cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 8), orange);
      cone.position.set(cx, 0.34, 0.3); g.add(cone);
      var band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.14, 8), white);
      band.position.set(cx, 0.3, 0.3); g.add(band);
    });
    // strobe lamps (amber) for visibility
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xffb020 });
    var lamps = [];
    [-1.0, 1.0].forEach(function (lx) {
      var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), lampMat.clone());
      lamp.position.set(lx, 1.34, 0); g.add(lamp); lamps.push(lamp);
    });
    g.userData.lamps = lamps;
    return g;
  }
  function removeRoadblock() {
    if (roadblock) { try { B.scene.remove(roadblock.g); } catch (e) {} }
    roadblock = null;
  }
  function ensureRoadblock() {
    if (roadblock || rbCooldown > 0) return;
    if (wanted < 2 || B.state !== 'playing' || B.freeMode) return;
    var t = B.truck;
    if (!t) return;
    var z = clamp(t.pos.z + 150, 40, B.FINISH_Z - 30);
    if (Math.abs(z - t.pos.z) < 60) return;
    var lane = Math.random() < 0.5 ? -1.35 : 1.35;   // one side blocked — the other is open
    var x = B.roadCenterX(z) + lane;
    var g = buildRoadblock();
    g.position.set(x, B.terrainHeight(x, z), z);
    g.rotation.y = Math.atan(B.roadCenterDX(z));
    B.scene.add(g);
    roadblock = { g: g, z: z, x: x, half: 2.2 };
    B.toast('🚧 সামনে পুলিশ ব্যারিকেড! ফাঁকা জায়গা দিয়ে যাও');
  }
  function updateRoadblock(dt) {
    rbCooldown -= dt;
    if (!roadblock) return;
    var t = B.truck;
    if (B.state !== 'playing' || wanted < 2) { removeRoadblock(); rbCooldown = 8; return; }
    // amber lamp strobe
    if (roadblock.g && roadblock.g.userData.lamps) {
      var on = Math.sin(performance.now() * 0.011) > 0;
      roadblock.g.userData.lamps.forEach(function (l) { l.material.color.setHex(on ? 0xffc84a : 0x5a3a00); });
    }
    if (Math.abs(t.pos.z - roadblock.z) < 1.7 && Math.abs(t.pos.x - roadblock.x) < roadblock.half + 1.15) {
      t.speed *= 0.3;
      try { window._hitShake = 0.7; } catch (e) {}
      try { if (B.playThud) B.playThud(); } catch (e) {}
      B.toast('🚧 ব্যারিকেডে ধাক্কা! বড় গতি হারালে');
      removeRoadblock();
      rbCooldown = 18;
      return;
    }
    if (t.pos.z > roadblock.z + 14) { removeRoadblock(); rbCooldown = 14; }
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
    if (B.state !== 'playing') { if (chip) chip.style.display = 'none'; if (roadblock) roadblock.g.visible = false; return; }
    if (roadblock) roadblock.g.visible = true;
    var now = performance.now() * 0.001;
    if (now - lastBuild > 2 && lastRoute !== B.routeKey) { removeRoadblock(); rbCooldown = 6; buildCameras(); }
    var t = B.truck;
    var kmh = Math.abs(t.speed) * 3.6;
    cooldown -= dt;
    cleanT += dt;
    if (cleanT > 25 && wanted > 0 && !police) { wanted--; cleanT = 0; updateChip(); }

    checkCameras();
    ensureRoadblock();
    updateRoadblock(dt);

    // sustained speeding at night builds heat
    var night = (window._nightF || 0) > 0.5;
    if (kmh > LIMIT_KMH && Math.abs(t.speed) > 5) {
      speedOverT += dt;
      if (night && speedOverT > 2.2 && wanted < 2) {
        addWanted(1, '🚔 রাতে গতি বেশি! হাইওয়ে পুলিশ সতর্ক!');
        speedOverT = 0;
      }
    } else speedOverT = Math.max(0, speedOverT - dt * 2);

    var shouldChase = !B.freeMode && (night || wanted >= 1) && Math.abs(t.speed) > 6;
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
