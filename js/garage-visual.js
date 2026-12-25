/* ============================================================
   বান্দরবান এক্সপ্রেস — VISUAL GARAGE
   Roof-rack styles (swap between none / standard / +jerry
   cans / light-bar rack), side decal styles (stripes or the
   driver's name), and persistence of the body paint color
   and banner theme so the truck looks the same next visit.
   Preview: the menu camera slowly orbits the truck.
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
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var LSKEY = 'bbx_garage_visual_v1';
  var pref = Object.assign({ rack: 'std', decal: 'stripes', paint: null, theme: null }, lsGet(LSKEY, {}));
  function savePref() { lsSet(LSKEY, pref); }

  var rackGroup = null, decalGroup = null, uiBuilt = false, applying = false;

  function mat(color, rough, metal) {
    return new THREE.MeshStandardMaterial({ color: color, roughness: rough === undefined ? 0.55 : rough, metalness: metal || 0.25 });
  }
  function box(parent, w, h, d, x, y, z, m) {
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }

  function buildRack(style) {
    if (rackGroup) {
      try { B.chassis.remove(rackGroup); } catch (e) {}
      rackGroup = null;
    }
    if (style === 'none') return;
    rackGroup = new THREE.Group();
    var steel = mat(0x334155, 0.45, 0.7);
    var darkM = mat(0x1f2937, 0.7, 0.3);
    // cab-roof rack: rails + crossbars + feet (model space: front +Z, roof y≈1.95)
    [-0.55, 0.55].forEach(function (x) {
      box(rackGroup, 0.07, 0.07, 1.5, x, 2.08, 0.55, steel);
      [0.05, 1.05].forEach(function (z) { box(rackGroup, 0.09, 0.14, 0.09, x, 1.99, z, darkM); });
    });
    [0.05, 0.55, 1.05].forEach(function (z) {
      box(rackGroup, 1.17, 0.05, 0.09, 0, 2.1, z, steel);
    });
    if (style === 'jerry') {
      var red = mat(0xb91c1c, 0.6, 0.1);
      var olive = mat(0x4d5b2f, 0.65, 0.1);
      box(rackGroup, 0.34, 0.42, 0.16, -0.33, 2.16, 0.0, red);
      box(rackGroup, 0.34, 0.42, 0.16, 0.33, 2.16, 0.0, olive);
      box(rackGroup, 0.9, 0.28, 0.7, 0, 2.08, 0.85, darkM);   // cargo crate
    }
    if (style === 'lightbar') {
      box(rackGroup, 1.25, 0.1, 0.18, 0, 2.14, 1.28, mat(0x111827, 0.5, 0.4));
      var lampM = new THREE.MeshBasicMaterial({ color: 0xffedb5 });
      [-0.42, 0, 0.42].forEach(function (x) {
        var lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.08, 10), lampM);
        lamp.rotation.x = Math.PI / 2;
        lamp.position.set(x, 2.14, 1.38);
        rackGroup.add(lamp);
      });
      box(rackGroup, 0.8, 0.24, 0.6, 0, 2.06, 0.3, mat(0x374151, 0.7, 0.2));
    }
    B.chassis.add(rackGroup);
  }

  function decalTexture() {
    var c = document.createElement('canvas'); c.width = 1024; c.height = 192;
    var x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 192);
    x.fillStyle = '#f59e0b';
    x.beginPath(); x.moveTo(0, 30); x.lineTo(1024, 30); x.lineTo(1024, 58); x.lineTo(0, 58); x.closePath(); x.fill();
    x.beginPath(); x.moveTo(0, 134); x.lineTo(1024, 134); x.lineTo(1024, 162); x.lineTo(0, 162); x.closePath(); x.fill();
    x.font = '800 84px "Hind Siliguri", sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 10; x.strokeStyle = 'rgba(12,10,8,0.9)';
    var txt = (B.driverName && B.driverName !== 'ওস্তাদ' ? B.driverName : 'বান্দরবান এক্সপ্রেস');
    x.strokeText(txt, 512, 98);
    x.fillStyle = '#fff7e0';
    x.fillText(txt, 512, 98);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildDecals(style) {
    if (decalGroup) {
      try { B.chassis.remove(decalGroup); } catch (e) {}
      decalGroup = null;
    }
    if (style === 'none') return;
    decalGroup = new THREE.Group();
    if (style === 'stripes') {
      var amber = mat(0xf59e0b, 0.4, 0.3);
      var teal = mat(0x0f766e, 0.4, 0.3);
      [-1, 1].forEach(function (side) {
        box(decalGroup, 0.02, 0.16, 2.6, side * 0.9, 1.08, 0.15, amber);
        box(decalGroup, 0.02, 0.1, 2.6, side * 0.9, 0.9, 0.15, teal);
      });
    } else if (style === 'name') {
      var tex = decalTexture();
      var m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.FrontSide });
      [-1, 1].forEach(function (side) {
        var p = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.47), m);
        p.position.set(side * 0.905, 1.02, 0.12);
        p.rotation.y = side * Math.PI / 2;
        if (side < 0) p.scale.x = -1;   // un-mirror far side text
        decalGroup.add(p);
      });
    }
    B.chassis.add(decalGroup);
  }

  function applyVisuals() {
    if (!B.chassis || !window._isuzuWheels) return false;
    try { buildRack(pref.rack); buildDecals(pref.decal); return true; } catch (e) { return false; }
  }

  function styledBtn(label, active, onclick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'padding:2px 8px;border-radius:6px;font-size:10px;font-weight:700;cursor:pointer;border:1px solid ' + (active ? '#fbbf24' : 'rgba(255,255,255,.18)') + ';background:' + (active ? 'rgba(251,191,36,.25)' : 'rgba(255,255,255,.06)') + ';color:#e7e5e4;';
    b.addEventListener('click', onclick);
    return b;
  }

  function buildUI() {
    if (uiBuilt) return;
    var anchor = document.querySelector('[data-btheme="fire"]');
    var row = anchor ? anchor.parentElement : null;
    if (!row || !row.parentElement) return;
    uiBuilt = true;

    function group(title, options, current, onPick) {
      var wrap = document.createElement('div');
      wrap.className = 'flex items-center justify-between';
      var label = document.createElement('span');
      label.className = 'text-[11px] text-stone-300';
      label.textContent = title;
      var btns = document.createElement('div');
      btns.className = 'flex gap-1 flex-wrap justify-end';
      options.forEach(function (o) {
        btns.appendChild(styledBtn(o.label, current === o.key, function () {
          onPick(o.key);
          Array.prototype.forEach.call(btns.children, function (c) {
            c.style.borderColor = 'rgba(255,255,255,.18)';
            c.style.background = 'rgba(255,255,255,.06)';
          });
          this.style.borderColor = '#fbbf24';
          this.style.background = 'rgba(251,191,36,.25)';
        }));
      });
      wrap.appendChild(label); wrap.appendChild(btns);
      return wrap;
    }

    var rackWrap = group('ছাদ র্যাক:', [
      { key: 'none', label: 'নেই' },
      { key: 'std', label: 'র্যাক' },
      { key: 'jerry', label: 'র্যাক+ক্যান' },
      { key: 'lightbar', label: 'লাইটবার' }
    ], pref.rack, function (k) {
      pref.rack = k; savePref();
      if (applyVisuals()) B.toast('🚙 ছাদ র্যাক বদলানো হলো!');
    });
    var decalWrap = group('সাইড ডেকাল:', [
      { key: 'none', label: 'নেই' },
      { key: 'stripes', label: 'স্ট্রাইপ' },
      { key: 'name', label: 'নাম' }
    ], pref.decal, function (k) {
      pref.decal = k; savePref();
      if (applyVisuals()) B.toast('🎨 ডেকাল বদলানো হলো!');
    });
    row.after(decalWrap);
    row.after(rackWrap);
  }

  function restorePaintTheme() {
    if (applying) return;
    applying = true;
    try {
      if (pref.paint) {
        var pb = document.querySelector('.paint-btn[data-paint="' + pref.paint + '"]');
        if (pb) pb.click();
      }
      if (pref.theme) {
        var tb = document.querySelector('.btheme-btn[data-btheme="' + pref.theme + '"]');
        if (tb) tb.click();
      }
    } catch (e) {}
    applying = false;
  }

  function init() {
    buildUI();
    // remember paint / theme choices (capture, never block the game handlers)
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target : null;
      if (!el || !el.closest) return;
      var pb = el.closest('.paint-btn');
      if (pb && pb.dataset.paint) { pref.paint = pb.dataset.paint; savePref(); return; }
      var tb = el.closest('.btheme-btn');
      if (tb && tb.dataset.btheme) { pref.theme = tb.dataset.btheme; savePref(); }
    }, true);
    // apply saved visuals once the truck model exists; re-apply after model reloads
    var tries = 0;
    var iv = setInterval(function () {
      if (applyVisuals()) { clearInterval(iv); restorePaintTheme(); }
      if (++tries > 120) clearInterval(iv);   // ~24s max
    }, 200);
    var oldStart = window.__bbxRunStart;
    window.__bbxRunStart = function () {
      if (oldStart) oldStart();
      setTimeout(function () { if (!applyVisuals()) { /* model may reload later; interval already handled first load */ } }, 60);
    };
    window.BBXGarageVisual = {
      get pref() { return pref; },
      apply: applyVisuals
    };
  }
})();
