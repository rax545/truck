/* ============================================================
   বান্দরবান এক্সপ্রেস — AI TRAFFIC + VEHICLE FACTORY
   Rival pickups travel the hill road: same-direction trucks
   you overtake (they pull to the shoulder), oncoming trucks
   with headlights at night. Reuses the real Isuzu GLB when
   loaded (cloned + repainted), procedural fallback otherwise.
   Exposes window.BBXVehicles for police chase & ghost replay.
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
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  var PAINTS = [0xb91c1c, 0x2563eb, 0xd97706, 0x059669, 0xe7e5e4, 0x475569, 0x7c3aed, 0x0ea5e9];
  var proto = null, protoReady = false, protoFailed = false;
  var glowTex = null;

  function makeGlowTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  function proceduralPickup(colorHex) {
    var g = new THREE.Group();
    var paint = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45, metalness: 0.35 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.8, metalness: 0.2 });
    var glass = new THREE.MeshStandardMaterial({ color: 0x0f2438, roughness: 0.15, metalness: 0.6 });
    function box(w, h, d, x, y, z, m) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); g.add(mesh); return mesh;
    }
    box(1.82, 0.62, 2.3, 0, 0.82, -1.35, paint);              // bed
    box(1.7, 0.1, 2.1, 0, 1.08, -1.35, dark);                 // bed cover lip
    box(1.8, 0.78, 1.55, 0, 1.12, 0.55, paint);               // cab lower
    box(1.66, 0.62, 1.3, 0, 1.78, 0.45, glass);               // cab glasshouse
    box(1.74, 0.08, 1.4, 0, 2.12, 0.45, paint);               // roof
    box(1.8, 0.55, 1.0, 0, 0.86, 1.85, paint);                // hood (front +Z)
    box(1.86, 0.3, 0.16, 0, 0.52, 2.38, dark);                // bumper
    var wg = new THREE.CylinderGeometry(0.44, 0.44, 0.3, 14); wg.rotateZ(Math.PI / 2);
    var wm = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95 });
    [[-0.86, 1.62], [0.86, 1.62], [-0.86, -1.55], [0.86, -1.55]].forEach(function (p) {
      var w = new THREE.Mesh(wg, wm); w.position.set(p[0], 0.44, p[1]); g.add(w);
    });
    return g;
  }

  function repaint(group, hex) {
    var seen = [];
    group.traverse(function (o) {
      if (!o.isMesh || !o.material || !o.material.color) return;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach(function (m, i) {
        if (!m.userData._bbxClone) { m = m.clone(); m.userData._bbxClone = 1; if (Array.isArray(o.material)) o.material[i] = m; else o.material = m; }
        if (seen.indexOf(m) >= 0) return;
        seen.push(m);
        var lum = (m.color.r + m.color.g + m.color.b) / 3;
        if (lum > 0.35 && (m.roughness === undefined || m.roughness < 0.72)) m.color.setHex(hex);
      });
    });
  }

  function loadProto() {
    if (protoReady || protoFailed) return;
    try {
      fetch('assets/isuzu_dmax.glb').then(function (r) {
        if (!r.ok) throw new Error('glb');
        return r.arrayBuffer();
      }).then(function (buf) {
        var model = B.parseGlbBuffer(buf);
        var box = new THREE.Box3().setFromObject(model);
        var size = new THREE.Vector3(); box.getSize(size);
        if (size.x > size.z) { model.rotation.y = Math.PI / 2; model.updateMatrixWorld(true); box.setFromObject(model); box.getSize(size); }
        model.rotation.y += Math.PI;   // hood forward +Z (same as player truck)
        model.updateMatrixWorld(true);
        box.setFromObject(model); box.getSize(size);
        var sc = 5.6 / Math.max(size.z, 0.1);
        model.scale.setScalar(sc);
        model.updateMatrixWorld(true);
        box.setFromObject(model);
        var center = new THREE.Vector3(); box.getCenter(center);
        model.position.set(-center.x, -box.min.y + 0.30, -center.z);
        var wrap = new THREE.Group(); wrap.add(model);
        proto = wrap; protoReady = true;
      }).catch(function () { protoFailed = true; });
    } catch (e) { protoFailed = true; }
  }

  // Shared factory: returns a painted pickup group (forward = +Z, ground y=0)
  function buildVehicle(colorHex) {
    var g;
    if (protoReady && proto) {
      g = proto.clone(true);
      repaint(g, colorHex === undefined ? pick(PAINTS) : colorHex);
    } else {
      g = proceduralPickup(colorHex === undefined ? pick(PAINTS) : colorHex);
    }
    g.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return g;
  }
  window.BBXVehicles = {
    build: buildVehicle,
    get ready() { return protoReady; },
    makeGlowTexture: function () { if (!glowTex) glowTex = makeGlowTexture(); return glowTex; }
  };

  // ---------- headlight / taillight dressing ----------
  function dressLights(group, isOncoming) {
    try {
      if (!glowTex) glowTex = makeGlowTexture();
      var beams = [], glows = [];
      var coneGeo = new THREE.ConeGeometry(1.25, 7.5, 12, 1, true);
      coneGeo.rotateX(Math.PI / 2);          // point +Z
      coneGeo.translate(0, 0, 3.75);
      [-0.58, 0.58].forEach(function (x) {
        var bm = new THREE.MeshBasicMaterial({ color: 0xffedb5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
        var beam = new THREE.Mesh(coneGeo, bm);
        beam.position.set(x, 0.85, 2.45); beam.scale.set(1, 0.72, 1);
        group.add(beam); beams.push(bm);
        var sm = new THREE.SpriteMaterial({ map: glowTex, color: 0xfff3c4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
        var sp = new THREE.Sprite(sm); sp.position.set(x, 0.88, 2.5); sp.scale.setScalar(0.85);
        group.add(sp); glows.push({ m: sm, base: 0.9, col: 0xfff3c4 });
      });
      if (!isOncoming) {   // taillights face the player when following
        [-0.68, 0.68].forEach(function (x) {
          var sm2 = new THREE.SpriteMaterial({ map: glowTex, color: 0xff4444, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
          var sp2 = new THREE.Sprite(sm2); sp2.position.set(x, 0.95, -2.52); sp2.scale.setScalar(0.7);
          group.add(sp2); glows.push({ m: sm2, base: 0.55, col: 0xff4444 });
        });
      }
      group.userData._beams = beams;
      group.userData._glows = glows;
    } catch (e) {}
  }

  // ---------- traffic pool ----------
  var MAXV = 6;
  var vehicles = [];
  var spawnT = 3, bumpCd = 0, honkCd = 0;

  function makeVehicle(mode, z, speed, lane) {
    var g = buildVehicle();
    var oncoming = mode === 'oncoming';
    dressLights(g, oncoming);
    g.visible = false;
    B.scene.add(g);
    var v = { g: g, mode: mode, z: z, speed: speed, lane: lane, tLane: lane, active: true, yaw: 0, honkUsed: false };
    vehicles.push(v);
    return v;
  }
  function freeVehicle(v) {
    v.active = false; v.g.visible = false;
  }
  function clearAll() { vehicles.forEach(freeVehicle); vehicles.length = 0; }

  function spawnOne() {
    var pz = B.truck.pos.z;
    var roll = Math.random();
    var mode, z, speed, lane;
    if (roll < 0.52) {          // same direction, ahead (overtake target)
      mode = 'same'; z = pz + rand(120, 185); speed = rand(5.5, 8.5); lane = 2.0;
    } else if (roll < 0.9) {    // oncoming
      mode = 'oncoming'; z = pz + rand(145, 200); speed = rand(8.5, 12.5); lane = -2.0;
    } else {                    // same direction behind (will catch slow player)
      mode = 'same'; z = pz - rand(90, 130); speed = rand(10, 13); lane = 2.0;
    }
    var bz = [165, 365, 545];
    for (var i = 0; i < bz.length; i++) if (Math.abs(z - bz[i]) < 20) z += 34;
    z = clamp(z, 12, B.FINISH_Z - 25);
    if (Math.abs(z - pz) < 70) return;
    makeVehicle(mode, z, speed, lane);
  }

  function updateVehicle(v, dt) {
    var dir = v.mode === 'oncoming' ? -1 : 1;
    v.z += dir * v.speed * dt;
    // overtake courtesy: pull toward shoulder when player closes in behind
    if (v.mode === 'same') {
      var dzToPlayer = v.z - B.truck.pos.z;
      var closing = B.truck.speed > v.speed + 1;
      v.tLane = (dzToPlayer > 4 && dzToPlayer < 26 && closing) ? 3.1 : 2.0;
    }
    v.lane += (v.tLane - v.lane) * Math.min(1, dt * 1.4);
    var x = B.roadCenterX(v.z) + v.lane;
    var y = B.terrainHeight(x, v.z);
    var yaw = Math.atan(B.roadCenterDX(v.z)) + (v.mode === 'oncoming' ? Math.PI : 0);
    v.yaw = yaw;
    v.g.position.set(x, y, v.z);
    v.g.rotation.order = 'YXZ';
    v.g.rotation.y = yaw;
    var slope = (B.roadHeight(v.z + 2.5 * dir) - B.roadHeight(v.z - 2.5 * dir)) / 5;
    v.g.rotation.x = clamp(-Math.atan(slope) * dir, -0.3, 0.3) * (v.mode === 'oncoming' ? -1 : 1);
    v.g.visible = true;
    // lights by darkness
    var nf = clamp(window._nightF || 0, 0, 1);
    var rainDim = window._isRain ? 0.55 : 0;
    var lightLv = clamp(nf + rainDim, 0, 1);
    if (v.g.userData._beams) v.g.userData._beams.forEach(function (m) { m.opacity += (lightLv * 0.14 - m.opacity) * Math.min(1, dt * 4); });
    if (v.g.userData._glows) v.g.userData._glows.forEach(function (gl) {
      var tg = (gl.col === 0xff4444 ? clamp(nf * 0.8 + 0.12, 0, 1) : lightLv) * gl.base;
      gl.m.opacity += (tg - gl.m.opacity) * Math.min(1, dt * 4);
    });
    // despawn far away
    if (Math.abs(v.z - B.truck.pos.z) > 260 || v.z < -30 || v.z > B.FINISH_Z + 30) freeVehicle(v);
  }

  function collisions(dt) {
    var t = B.truck;
    bumpCd -= dt; honkCd -= dt;
    for (var i = 0; i < vehicles.length; i++) {
      var v = vehicles[i];
      if (!v.active) continue;
      var dx = t.pos.x - v.g.position.x, dz = t.pos.z - v.g.position.z;
      var d2 = dx * dx + dz * dz;
      var minD = 3.15;
      if (d2 >= minD * minD || d2 < 0.0001) continue;
      var d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ov = minD - d;
      t.pos.x += nx * ov * 1.05;
      t.pos.z += nz * ov * 1.05;
      var headOn = -(Math.sin(t.yaw) * nx + Math.cos(t.yaw) * nz);
      if (headOn > 0.5) t.speed = Math.abs(t.speed) > 3 ? -t.speed * 0.18 : t.speed * 0.1;
      else t.speed *= 0.82;
      if (v.mode === 'same') v.speed = Math.min(v.speed + 1.2, 15);  // rival pulls away
      if (Math.abs(t.speed) > 2 && bumpCd <= 0) {
        bumpCd = 0.4;
        window._hitShake = Math.min(0.5, Math.abs(t.speed) * 0.035 + 0.12);
        try { B.playThud(); } catch (e) {}
        for (var k = 0; k < 6; k++) {
          var p = new THREE.Vector3(t.pos.x + (Math.random() - 0.5) * 2, t.pos.y + 0.6, t.pos.z + (Math.random() - 0.5) * 2);
          var vel = new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 2, (Math.random() - 0.5) * 4);
          try { B.spawnP(p, vel, 0x8a5a33, 0.5, { grav: 10, scale: 0.35, opacity: 0.8 }); } catch (e) {}
        }
        B.toast('💥 গাড়ির সঙ্গে ধাক্কা!');
      }
    }
    // oncoming rival honks when you stray into its lane very close ahead
    if (honkCd <= 0) {
      for (var j = 0; j < vehicles.length; j++) {
        var v2 = vehicles[j];
        if (!v2.active || v2.mode !== 'oncoming') continue;
        var dz2 = v2.z - t.pos.z;
        if (dz2 > 10 && dz2 < 26 && Math.abs(t.pos.x - v2.g.position.x) < 2.2 && !v2.honkUsed) {
          v2.honkUsed = true; honkCd = 4;
          try { B.playHorn(); } catch (e) {}
          break;
        }
      }
    }
  }

  function tick(dt) {
    if (!B || B.state !== 'playing') return;
    if (!protoReady) loadProto();
    spawnT -= dt;
    var activeCount = vehicles.filter(function (v) { return v.active; }).length;
    if (spawnT <= 0) {
      spawnT = rand(5, 10);
      if (activeCount < MAXV && B.truck.pos.z > 25 && B.truck.pos.z < B.FINISH_Z - 60 && !B.freeMode) spawnOne();
    }
    for (var i = vehicles.length - 1; i >= 0; i--) {
      var v = vehicles[i];
      if (!v.active) continue;
      updateVehicle(v, dt);
    }
    collisions(dt);
    // prune inactive groups from scene occasionally
    if (vehicles.length > MAXV + 4) {
      for (var k = 0; k < vehicles.length; k++) {
        if (!vehicles[k].active) { try { B.scene.remove(vehicles[k].g); } catch (e) {} }
      }
      vehicles = vehicles.filter(function (v) { return v.active; });
    }
  }

  function init() {
    reg(tick);
    loadProto();
    window.__bbxRunStart = (function (prev) {
      return function () { clearAll(); spawnT = 2.5; if (prev) prev(); };
    })(window.__bbxRunStart);
  }
})();
