/* কনভয় মোড — ৪ জন একসাথে এক রুটে (PeerJS/WebRTC, star topology via host)
   Host তৈরি করে room code; বাকিরা কোড দিয়ে যোগ দেয়। গেমের ভেতরে ভিনদেশীয় ট্রাক
   ভূত-গাড়ি হিসেবে লাইভে দেখা যায়। ট্র্যাফিক/সংঘর্ষের সাথে কোনো সম্পর্ক নেই।
   নেতৃত্ব: হোস্ট রুট বাছাই করে, host-ই সবাইকে শুরু করায়; ফলাফল host জারি করে।
   ব্যর্থ হলে গেম একাই যেমন চালায় তেমনই চলে — convoy ছাড়া কোনো ঝামেলা নয়। */
(function () {
  'use strict';
  if (!window.THREE) { console.warn('convoy: THREE missing, convoy disabled'); return; }

  var PEER_PREFIX = 'bbx-convoy-';
  var CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  var MAX_PLAYERS = 4;
  var SLOT_COLORS = [0xfbbf24, 0x38bdf8, 0xf472b6, 0x34d399];
  var SLOT_COLORS_CSS = ['#fbbf24', '#38bdf8', '#f472b6', '#34d399'];
  var BROADCAST_MS = 130;

  function randCode() {
    var out = '';
    for (var i = 0; i < 5; i++) out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    return out;
  }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function el(id) { return document.getElementById(id); }
  function toastSafe(msg) { try { if (window.BBX && BBX.toast) BBX.toast(msg); } catch (e) {} }

  // ---------- state ----------
  var cs = {
    isHost: false, active: false, started: false,
    code: null, peer: null, hostConn: null,
    guestConns: {},            // host only: peerId -> DataConnection
    slots: {},                 // peerId -> slot index
    names: {},                 // peerId -> name
    players: {},               // peerId -> remote render state
    myId: null, myName: 'ড্রাইভার', mySlot: 0,
    finishOrder: [],           // [{id, name, t}]
    sendAcc: 0, hudAcc: 0,
    resultsShown: false
  };

  function myColor() { return SLOT_COLORS[cs.mySlot % MAX_PLAYERS]; }
  function myColorCss() { return SLOT_COLORS_CSS[cs.mySlot % MAX_PLAYERS]; }
  function routeLabel() {
    try { var r = window.BBX && window.BBX.route; if (r && r.name) return String(r.name) + ' রোড'; } catch (e) {}
    return 'নীলাচল রোড';
  }
  function playerCount() { return 1 + Object.keys(cs.guestConns).length; }

  // ========== PeerJS plumbing ==========
  function peerAvailable() { return typeof window.Peer === 'function'; }

  function teardown(silent) {
    try { if (cs.hostConn) cs.hostConn.close(); } catch (e) {}
    try { Object.keys(cs.guestConns).forEach(function (k) { try { cs.guestConns[k].close(); } catch (e) {} }); } catch (e) {}
    try { if (cs.peer) cs.peer.destroy(); } catch (e) {}
    Object.keys(cs.players).forEach(function (id) { removeRemoteMesh(id); });
    cs.isHost = false; cs.active = false; cs.started = false; cs.code = null;
    cs.peer = null; cs.hostConn = null; cs.guestConns = {}; cs.slots = {}; cs.names = {}; cs.players = {};
    cs.finishOrder = []; cs.resultsShown = false;
    if (!silent) setStatus('কনভয় থেকে বেরিয়েছেন', true);
    renderRoster();
    updateHudBadge();
  }

  function hostRoom(name) {
    if (!peerAvailable()) { setStatus('PeerJS লোড হয়নি — কনভয় বন্ধ (ইন্টারনেট লাগে)', true); return; }
    cs.myName = sanitizeName(name);
    var code = randCode();
    var peerId = PEER_PREFIX + code;
    cs.isHost = true;
    setStatus('কনভয় খোলা হচ্ছে…');
    cs.peer = new window.Peer(peerId, { debug: 0 });
    cs.peer.on('open', function (id) {
      cs.myId = id; cs.mySlot = 0; cs.active = true; cs.code = code;
      cs.slots[id] = 0; cs.names[id] = cs.myName;
      showCodePanel(code);
      setStatus('কোড শেয়ার করুন — বন্ধুরা এটা লিখে যোগ দেবে');
      renderRoster();
    });
    cs.peer.on('connection', function (conn) {
      conn.on('data', function (msg) { onHostMessage(conn, msg); });
      conn.on('close', function () { dropGuest(conn.peer); });
      conn.on('error', function () { dropGuest(conn.peer); });
    });
    cs.peer.on('error', function (err) {
      var t = (err && err.type) || 'error';
      setStatus(t === 'unavailable-id'
        ? 'এই কোডটা ইতিমধ্যে ব্যবহৃত — আবার চেষ্টা করুন'
        : 'কনভয় সার্ভারে গোলোযোগ (' + t + ') — আবার চেষ্টা করুন', true);
      cs.isHost = false; cs.peer = null;
    });
    cs.peer.on('disconnected', function () { setStatus('সার্ভার থেকে সংযোগ বিচ্ছিন্ন — রিট্রাই করুন', true); });
  }

  function joinRoom(code, name) {
    if (!peerAvailable()) { setStatus('PeerJS লোড হয়নি — কনভয় বন্ধ (ইন্টারনেট লাগে)', true); return; }
    code = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 5) { setStatus('কোড ৫ অক্ষরের হতে হবে', true); return; }
    cs.myName = sanitizeName(name);
    cs.isHost = false;
    setStatus('যোগ দেওয়া হচ্ছে…');
    cs.peer = new window.Peer({ debug: 0 });
    cs.peer.on('open', function (id) {
      cs.myId = id;
      var conn = cs.peer.connect(PEER_PREFIX + code, { reliable: true });
      cs.hostConn = conn;
      conn.on('open', function () { conn.send({ t: 'join', name: cs.myName }); });
      conn.on('data', function (msg) { onGuestMessage(msg); });
      conn.on('close', function () { setStatus('হোস্টের সাথে সংযোগ বিচ্ছিন্ন হলো', true); teardown(true); });
      conn.on('error', function () { setStatus('সংযোগে সমস্যা হলো', true); });
    });
    cs.peer.on('error', function (err) {
      var t = (err && err.type) || 'error';
      setStatus(t === 'peer-unavailable'
        ? 'কোড পাওয়া যায়নি — হোস্ট হয়তো কনভয় বন্ধ করেছেন'
        : 'কনভয় সার্ভারে গোলোযোগ (' + t + ')', true);
      cs.peer = null;
    });
  }

  function sanitizeName(n) {
    n = String(n || '').trim().slice(0, 14);
    return n || 'ড্রাইভার';
  }

  function nextSlot() {
    var used = {};
    Object.keys(cs.slots).forEach(function (id) { used[cs.slots[id]] = true; });
    for (var i = 0; i < MAX_PLAYERS; i++) if (!used[i]) return i;
    return -1;
  }

  function dropGuest(id) {
    if (cs.guestConns[id]) { try { cs.guestConns[id].close(); } catch (e) {} delete cs.guestConns[id]; }
    delete cs.slots[id]; delete cs.names[id];
    removeRemoteMesh(id); delete cs.players[id];
    broadcastRoster();
    renderRoster();
    updateHudBadge();
    maybeShowResults();   // মাঝ-রেসে বেরিয়ে গেলে ফলাফল আটকে থাকবে না
    toastSafe('একজন খেলোয়াড় কনভয় ছাড়া হলো');
  }

  function rosterArray() {
    var list = [];
    Object.keys(cs.slots).forEach(function (id) {
      list.push({ id: id, slot: cs.slots[id], name: cs.names[id] || 'ড্রাইভার' });
    });
    list.sort(function (a, b) { return a.slot - b.slot; });
    return list;
  }

  function broadcastRoster() {
    var roster = rosterArray();
    broadcastToAll({ t: 'roster', roster: roster });
  }

  function broadcastToAll(msg) {
    if (cs.isHost) {
      Object.keys(cs.guestConns).forEach(function (id) {
        try { cs.guestConns[id].send(msg); } catch (e) {}
      });
    } else if (cs.hostConn) {
      try { cs.hostConn.send(msg); } catch (e) {}
    }
  }

  // ---- host receives from a guest ----
  function onHostMessage(conn, msg) {
    if (!msg || typeof msg !== 'object') return;
    var id = conn.peer;
    if (msg.t === 'join') {
      if (Object.keys(cs.guestConns).length >= MAX_PLAYERS - 1) {
        try { conn.send({ t: 'full' }); } catch (e) {}
        try { conn.close(); } catch (e) {}
        return;
      }
      var slot = nextSlot();
      if (slot < 0) { try { conn.send({ t: 'full' }); } catch (e) {} return; }
      cs.guestConns[id] = conn; cs.slots[id] = slot; cs.names[id] = sanitizeName(msg.name);
      cs.active = true;
      try { conn.send({ t: 'welcome', slot: slot, myId: id }); } catch (e) {}
      broadcastRoster();
      renderRoster();
      updateHudBadge();
      toastSafe((cs.names[id] || 'একজন') + ' কনভয়ে যোগ দিলো');
      return;
    }
    if (msg.t === 'state') {
      // relay to other guests
      var out = { t: 'remote-state', from: id, z: msg.z, lane: msg.lane, kmh: msg.kmh, steer: msg.steer };
      Object.keys(cs.guestConns).forEach(function (gid) { if (gid !== id) { try { cs.guestConns[gid].send(out); } catch (e) {} } });
      applyRemoteState(id, msg);
      return;
    }
    if (msg.t === 'end') {
      var outEnd = { t: 'remote-end', from: id, win: !!msg.win, at: msg.at || 0 };
      Object.keys(cs.guestConns).forEach(function (gid) { if (gid !== id) { try { cs.guestConns[gid].send(outEnd); } catch (e) {} } });
      noteFinish(id, !!msg.win, msg.at || 0);
      return;
    }
  }

  // ---- guest receives from host ----
  function onGuestMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'welcome') { cs.mySlot = msg.slot | 0; cs.active = true; setStatus('যোগ দেওয়া হয়েছে! যাত্রার জন্য অপেক্ষা করুন'); renderRoster(); return; }
    if (msg.t === 'full') { setStatus('কনভয় ভরে গেছে (৪/৪)', true); return; }
    if (msg.t === 'roster') {
      cs.slots = {}; cs.names = {};
      (msg.roster || []).forEach(function (p) { cs.slots[p.id] = p.slot; cs.names[p.id] = p.name; });
      if (typeof msg.roster !== 'undefined' && cs.myId != null) {
        var me = (msg.roster || []).filter(function (p) { return p.id === cs.myId; })[0];
        if (me) cs.mySlot = me.slot;
      }
      cs.active = true;
      renderRoster();
      updateHudBadge();
      return;
    }
    if (msg.t === 'start') { startConvoyRun(msg.routeKey); return; }
    if (msg.t === 'remote-state' || (msg.t === 'state' && msg.from)) { applyRemoteState(msg.from, msg); return; }
    if (msg.t === 'remote-end') { noteFinish(msg.from, !!msg.win, msg.at || 0); return; }
    if (msg.t === 'results') { showResults(msg.order || []); return; }
  }

  // ========== remote truck meshes ==========
  function makeTruckMesh(colorHex, name) {
    var g = new THREE.Group();
    var mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.6, metalness: 0.25 });
    var dark = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.85 });
    var glass = new THREE.MeshStandardMaterial({ color: 0x9fd8e8, roughness: 0.15, metalness: 0.6 });
    var cargo = new THREE.MeshStandardMaterial({ color: 0xd8c690, roughness: 0.8 });

    var chassis = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.5, 3.6), mat);
    chassis.position.set(0, 0.78, 0); g.add(chassis);
    var bed = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.66, 2.15), cargo);
    bed.position.set(0, 1.28, -0.62); g.add(bed);
    var cab = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.78, 1.28), mat);
    cab.position.set(0, 1.32, 1.12); g.add(cab);
    var win = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.06), glass);
    win.position.set(0, 1.42, 1.77); g.add(win);
    var bumper = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.2, 0.12), dark);
    bumper.position.set(0, 0.55, 1.83); g.add(bumper);

    var wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.3, 12);
    [[-0.88, 1.15], [0.88, 1.15], [-0.88, -1.15], [0.88, -1.15]].forEach(function (p) {
      var w = new THREE.Mesh(wheelGeo, dark);
      w.rotation.z = Math.PI / 2;
      w.position.set(p[0], 0.34, p[1]);
      g.add(w);
    });

    // নাম-ব্যানার স্প্রাইট
    var canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(20,24,30,0.82)';
    var r = 14;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(2, 2, 252, 60, r); else ctx.rect(2, 2, 252, 60);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(name || 'ড্রাইভার').slice(0, 14), 128, 34);
    var tex = new THREE.CanvasTexture(canvas);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    var sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    sprite.scale.set(2.6, 0.65, 1);
    sprite.position.set(0, 2.6, 0);
    g.add(sprite);

    g.visible = false;
    return g;
  }

  function ensureRemoteMesh(id) {
    var p = cs.players[id];
    if (!p) return null;
    if (!p.mesh) {
      var slot = (cs.slots[id] != null) ? cs.slots[id] : 1;
      p.mesh = makeTruckMesh(SLOT_COLORS[slot % MAX_PLAYERS], cs.names[id] || 'ড্রাইভার');
      try { window.BBX.scene.add(p.mesh); } catch (e) { return null; }
    }
    return p.mesh;
  }

  function removeRemoteMesh(id) {
    var p = cs.players[id];
    if (p && p.mesh) {
      try { window.BBX.scene.remove(p.mesh); } catch (e) {}
      p.mesh = null;
    }
  }

  function applyRemoteState(id, msg) {
    if (typeof msg.z !== 'number' || !isFinite(msg.z)) return;
    var lane = (typeof msg.lane === 'number' && isFinite(msg.lane)) ? msg.lane : 0;
    var kmh = (typeof msg.kmh === 'number' && isFinite(msg.kmh)) ? msg.kmh : 0;
    var p = cs.players[id] || (cs.players[id] = { z: msg.z, targetZ: msg.z, lane: lane, targetLane: lane, kmh: kmh, mesh: null, lastSeen: 0, finished: false, finishAt: 0 });
    p.targetZ = Math.max(-40, Math.min((window.BBX && BBX.FINISH_Z ? BBX.FINISH_Z : 4000) + 60, msg.z));
    p.targetLane = Math.max(-4.2, Math.min(4.2, lane));
    p.kmh = kmh;
    p.lastSeen = performance.now();
  }

  function positionRemotes(dt) {
    var B = window.BBX, fin = B.FINISH_Z || 2400;
    Object.keys(cs.players).forEach(function (id) {
      var p = cs.players[id];
      var mesh = ensureRemoteMesh(id);
      if (!mesh) return;
      var k = Math.min(1, dt * 6.5);
      p.z += (p.targetZ - p.z) * k;
      p.lane += (p.targetLane - p.lane) * k;
      var z = p.z, lane = p.lane;
      var x = B.roadCenterX(z) + lane;
      var y = 0;
      try { y = B.terrainHeight(x, z); } catch (e) { y = B.roadHeight(z); }
      if (!isFinite(y)) y = B.roadHeight(z);
      mesh.position.set(x, y, z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = Math.atan(B.roadCenterDX(z));
      var slope = (B.roadHeight(z + 2.5) - B.roadHeight(Math.max(0, z - 2.5))) / 5;
      mesh.rotation.x = Math.max(-0.32, Math.min(0.32, -Math.atan(slope)));
      // দূর হলে লুকিয়ে ফেলো (পপকর্ন এড়াতে)
      mesh.visible = Math.abs(z - B.truck.pos.z) < 320 && (performance.now() - p.lastSeen) < 8000;
    });
  }

  // ========== HUD badge ==========
  function updateHudBadge() {
    var hud = el('convoy-hud');
    if (!cs.active) { if (hud) hud.classList.add('hidden'); return; }
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'convoy-hud';
      hud.className = 'fixed top-16 sm:top-4 left-2 z-40 px-3 py-1.5 rounded-xl text-[10px] font-bold text-amber-200 bg-black/55 border border-amber-400/30 backdrop-blur-sm flex gap-2 items-center pointer-events-none';
      document.body.appendChild(hud);
    }
    hud.classList.remove('hidden');
    var total = Object.keys(cs.slots).length || 1;
    var others = Object.keys(cs.players).map(function (id) {
      var nm = (cs.names[id] || '?').slice(0, 8);
      var fin = (window.BBX && BBX.FINISH_Z) ? BBX.FINISH_Z : 2400;
      var pct = clamp01((cs.players[id].z || 0) / fin) * 100;
      return nm + ' ' + Math.round(pct) + '%';
    });
    hud.textContent = '🚛 কনভয় · ' + routeLabel() + ' · ' + total + '/' + MAX_PLAYERS + (others.length ? ' · ' : '') + others.join(' · ');
  }

  // ========== tick ==========
  function tick(dt) {
    if (!cs.active) return;
    positionRemotes(dt);
    cs.sendAcc += dt; cs.hudAcc += dt;
    if (cs.sendAcc >= BROADCAST_MS / 1000) {
      cs.sendAcc = 0;
      var t = window.BBX.truck;
      var z = t.pos.z;
      var lane = z > 0.5 ? (t.pos.x - window.BBX.roadCenterX(z)) : 0;
      var payload = { z: z, lane: lane, kmh: Math.round((t.speed || 0) * 3.6), steer: t.steer || 0 };
      if (cs.isHost) {
        // হোস্ট সরাসরি 'remote-state' হিসেবে সবাইকে পাঠায় (গেস্টরা এভাবেই দেখে)
        var out = { t: 'remote-state', from: cs.myId, z: payload.z, lane: payload.lane, kmh: payload.kmh, steer: payload.steer };
        Object.keys(cs.guestConns).forEach(function (id) { try { cs.guestConns[id].send(out); } catch (e) {} });
      } else {
        payload.t = 'state';
        broadcastToAll(payload);
      }
    }
    if (cs.hudAcc >= 0.5) { cs.hudAcc = 0; updateHudBadge(); }
  }

  // ========== finish / results ==========
  function noteFinish(id, win, at) {
    var exists = cs.finishOrder.some(function (f) { return f.id === id; });
    if (!exists) cs.finishOrder.push({ id: id, name: cs.names[id] || 'ড্রাইভার', win: win, at: at || Date.now() });
    maybeShowResults();
  }

  function maybeShowResults() {
    if (cs.resultsShown) return;
    if (!cs.isHost) return;
    var total = Object.keys(cs.slots).length;
    if (cs.finishOrder.length < total) return;
    var order = cs.finishOrder.slice();   // হোস্টের কাছে পৌঁছানোর ক্রমই আসল অর্ডার
    var out = order.map(function (f) { return { name: f.name, win: f.win, at: f.at, id: f.id }; });
    broadcastToAll({ t: 'results', order: out });
    showResults(out);
  }

  function showResults(order) {
    cs.resultsShown = true;
    var box = el('convoy-result-list');
    if (box) {
      var medals = ['🥇', '🥈', '🥉', '৪র্থ'];
      box.innerHTML = order.map(function (f, i) {
        var status = f.win ? '🏁 শেষ' : 'মাঝপথে';
        return '<div class="flex items-center justify-between gap-2 py-1 border-b border-white/10"><span>' + (medals[i] || '•') + ' ' + escapeHtml(f.name) + '</span><span class="text-emerald-300 text-[11px]">' + status + '</span></div>';
      }).join('');
    }
    var ov = el('convoy-result-overlay');
    if (ov) ov.classList.remove('hidden');
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ========== UI ==========
  function setStatus(msg, isErr) {
    var s = el('convoy-status');
    if (!s) return;
    s.textContent = msg || '';
    s.style.color = isErr ? '#fca5a5' : '#a7f3d0';
  }

  function showCodePanel(code) {
    var panel = el('convoy-code-panel');
    if (!panel) return;
    panel.classList.remove('hidden');
    var big = el('convoy-code-big'); if (big) big.textContent = code;
    var link = el('convoy-share-link');
    if (link) {
      try {
        var base = location.href.split('#')[0].split('?')[0];
        link.textContent = base + '?convoy=' + code;
      } catch (e) { link.textContent = '?convoy=' + code; }
    }
  }

  function hideCodePanel() { var panel = el('convoy-code-panel'); if (panel) panel.classList.add('hidden'); }

  function renderRoster() {
    var list = el('convoy-roster');
    var startBtn = el('convoy-start-run');
    if (!list) return;
    syncRouteSelect(cs.active && !cs.isHost);
    var roster = rosterArray();
    var rows = [];
    for (var i = 0; i < MAX_PLAYERS; i++) {
      var p = null;
      for (var j = 0; j < roster.length; j++) if (roster[j].slot === i) { p = roster[j]; break; }
      if (p) {
        rows.push('<div class="flex items-center gap-2 py-1"><span class="w-3.5 h-3.5 rounded-full inline-block" style="background:' + SLOT_COLORS_CSS[i] + '"></span><span class="flex-1 text-[12px] font-bold text-amber-100">' + escapeHtml(p.name) + (p.id === cs.myId ? ' (আপনি)' : '') + '</span><span class="text-[10px] text-emerald-300">✓ প্রস্তুত</span></div>');
      } else {
        rows.push('<div class="flex items-center gap-2 py-1 opacity-45"><span class="w-3.5 h-3.5 rounded-full inline-block border border-white/30"></span><span class="flex-1 text-[12px] text-stone-400">খালি স্লট</span><span class="text-[10px] text-stone-500">অপেক্ষারত</span></div>');
      }
    }
    list.innerHTML = rows.join('');
    if (startBtn) {
      var n = playerCount();
      if (cs.isHost) {
        startBtn.classList.remove('hidden');
        startBtn.disabled = n < 2;
        startBtn.textContent = '🚩 ' + routeLabel() + '-এ রওনা! (' + n + '/' + MAX_PLAYERS + ')';
        startBtn.style.opacity = n < 2 ? '0.55' : '1';
      } else {
        startBtn.classList.add('hidden');
      }
    }
  }

  function syncRouteSelect(disabled) {
    var rs = el('convoy-route'); if (!rs) return;
    try { var k = (window.BBX && window.BBX.routeKey) || 'nilachal'; if ([].some.call(rs.options, function (o) { return o.value === k; })) rs.value = k; } catch (e) {}
    rs.disabled = !!disabled;
  }

  function openOverlay() {
    var ov = el('convoy-overlay'); if (!ov) return;
    syncRouteSelect(true);   // অতিথি (যোগ দেয়া) হলে পরে renderRoster() সেট করে
    var nameInp = el('convoy-name');
    if (nameInp && !nameInp.value) {
      var garageName = el('inp-driver');
      nameInp.value = (garageName && garageName.value && garageName.value.trim()) ? garageName.value.trim() : '';
    }
    ov.classList.remove('hidden');
    renderRoster();
  }
  function closeOverlay() {
    var ov = el('convoy-overlay'); if (ov) ov.classList.add('hidden');
    if (!cs.started && cs.active) teardown(false);
  }

  function startConvoyRun(routeKey) {
    if (cs.started) return;
    cs.started = true;
    var rk = routeKey || (window.BBX.routeKey || 'nilachal');
    try {
      var btn = document.querySelector('.route-btn[data-route="' + rk + '"]');
      if (btn) btn.click();
    } catch (e) {}
    var ov = el('convoy-overlay'); if (ov) ov.classList.add('hidden');
    var go = el('btn-start'); if (go) go.click();
    toastSafe('কনভয় যাত্রা শুরু! সবার আগে পৌঁছানো জিতবে 🏁');
  }

  function copyText(text, okMsg) {
    var done = function () { toastSafe(okMsg); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, done); return; }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) {}
  }

  // ========== wiring ==========
  function wire() {
    var B = window.BBX;
    if (!B) return;

    // finish hook (chain প্রচলিত __bbxRunEnd থাকলে তাকে কল করা হবে)
    var prevEnd = window.__bbxRunEnd;
    window.__bbxRunEnd = function (win, msg) {
      try { if (cs.active && cs.started) { cs.myFinish = { win: !!win, at: Date.now() }; noteFinish(cs.myId, !!win, cs.myFinish.at); broadcastToAll({ t: 'end', win: !!win, at: cs.myFinish.at }); } } catch (e) {}
      if (typeof prevEnd === 'function') { try { return prevEnd(win, msg); } catch (e) {} }
    };

    var openBtns = document.querySelectorAll('.convoy-open'); for (var i = 0; i < openBtns.length; i++) openBtns[i].addEventListener('click', openOverlay);
    var btnClose = el('convoy-close'); if (btnClose) btnClose.addEventListener('click', closeOverlay);
    var btnHost = el('convoy-host'); if (btnHost) btnHost.addEventListener('click', function () { teardown(true); hideCodePanel(); hostRoom(el('convoy-name') ? el('convoy-name').value : ''); });
    var btnJoin = el('convoy-join-btn'); if (btnJoin) btnJoin.addEventListener('click', function () { teardown(true); joinRoom(el('convoy-code') ? el('convoy-code').value : '', el('convoy-name') ? el('convoy-name').value : ''); });
    var codeInp = el('convoy-code');
    if (codeInp) codeInp.addEventListener('input', function () { codeInp.value = codeInp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); });
    var copyCode = el('convoy-copy-code'); if (copyCode) copyCode.addEventListener('click', function () { copyText(cs.code || '', 'কোড কপি হয়েছে'); });
    var copyLink = el('convoy-copy-link'); if (copyLink) copyLink.addEventListener('click', function () { var l = el('convoy-share-link'); copyText(l ? l.textContent : '', 'লিংক কপি হয়েছে'); });
    var routeSel = el('convoy-route');
    if (routeSel) routeSel.addEventListener('change', function () {
      var v = routeSel.value;
      try { var btn = document.querySelector('.route-btn[data-route="' + v + '"]'); if (btn) btn.click(); } catch (e) {}
      renderRoster();
    });
    var startRun = el('convoy-start-run'); if (startRun) startRun.addEventListener('click', function () {
      if (!cs.isHost) return;
      var rk = (window.BBX.routeKey) || 'nilachal';
      broadcastToAll({ t: 'start', routeKey: rk });
      startConvoyRun(rk);
    });
    var resultClose = el('convoy-result-close'); if (resultClose) resultClose.addEventListener('click', function () { var ov = el('convoy-result-overlay'); if (ov) ov.classList.add('hidden'); });

    // URL ?convoy=CODE — auto-open + auto-join
    try {
      var m = /[?&]convoy=([A-Za-z0-9]{5})/.exec(location.search || '');
      if (m) {
        openOverlay();
        var ci = el('convoy-code');
        if (ci) { ci.value = m[1].toUpperCase(); }
        setStatus('লিংক থেকে কোড পাওয়া গেছে — চাইলে নাম লিখে "যোগ দাও" চাপুন');
      }
    } catch (e) {}

    window.BBXTickers = window.BBXTickers || [];
    window.BBXTickers.push(function (dt) { try { tick(dt); } catch (e) { /* convoy tick কখনও গেম থামাবে না */ } });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wire);
  } else {
    wire();
  }
})();
