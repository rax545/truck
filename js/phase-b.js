/* ============================================================
   বান্দরবান এক্সপ্রেস — PHASE B: গেমপ্লে গভীরতা
   ১. Rival Championship — ৬ রেসের সিরিজ, নামধারী প্রতিদ্বন্দ্বী,
      পয়েন্ট টেবিল, জেতা হলে +৪০০ কয়েন ও "চ্যাম্পিয়ন" ট্যাগ।
   ২. Campaign (ডেলিভারি কোম্পানি) — অর্ডার বোর্ড: গ্রাহক, মাল,
      পে-আউট, পিকলার/সময়; জয় হলে XP, স্টার রিভিউ, কোম্পানি লেভেল।
   ৩. GPS HUD — পরের বাঁক (↰/↱/⬆), বাকি দূরত্ব, রুট নাম, Rain
      ভেতরে দৃশ্যতা কমানো vignette।
   ৪. সিএনজি/অটো (স্থানীয় যান) — ধীর, রঙিন, সাহসিক চোরা-চোখ;
      পিছু থেকে গেলে পাশে সরে যায়।
   ৫. রেস চলাকালীন প্রতিদ্বন্দ্বীর "রেডিও ট্যান্ট" (হর্ন + গালমন্দ বার্তা)।
   ৬. প্রতিদ্বন্দ্বী ওভারহোল: বাঁকের ভেতরের লাইন ধরে,
      তীব্র বাঁকে ব্রেক করে, সোজা পথে গতি ধরে — খাঁটি রেসার।
   Externally boosted module: window.BBX + window.__bbxRunStart/End.
   localStorage: bbx_champ_v1, bbx_campaign_v1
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
  setTimeout(function () {
    if (!tryBoot()) {
      var iv = setInterval(function () { if (tryBoot()) clearInterval(iv); }, 60);
      setTimeout(function () { clearInterval(iv); }, 30000);
    }
  }, 0);
  function reg(f) { (window.BBXTickers = window.BBXTickers || []).push(f); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pickOne(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function toBn(n) { return B && B.toBn ? B.toBn(n) : String(n); }

  var ROUTE_NAMES = { nilachal: 'নীলাচল', nilgiri: 'নীলগিরি', thanchi: 'থানচি', sangu: 'সাঙ্গু ভ্যালি', srimangal: 'শ্রীমঙ্গল', haor: 'হাওর পাড়', coxs: 'কক্সবাজার' };

  /* ================= ১. RIVAL CHAMPIONSHIP ================= */
  var CHAMP_LS = 'bbx_champ_v1';
  var CHAMP_RACES = [
    { opp: 'মনির ভাই', route: 'nilachal', color: 0x16a34a, pace: 9.0, car: 'সবুজ লাইন' },
    { opp: 'রুবেল', route: 'nilgiri', color: 0x2563eb, pace: 10.5, car: 'নীল সিটি' },
    { opp: 'শাহজাহান', route: 'thanchi', color: 0xb91c1c, pace: 11.5, car: 'থান্চি এক্সপ্রেস' },
    { opp: 'রফিকুল', route: 'srimangal', color: 0x0f766e, pace: 12.0, car: 'চা-বাগান কিং' },
    { opp: 'হাবিবুল্লাহ', route: 'haor', color: 0x0e7490, pace: 13.0, car: 'ভাটি রকেট' },
    { opp: 'জাহিদুল', route: 'coxs', color: 0x7c3aed, pace: 14.0, car: 'সমুদ্র সম্রাট' }
  ];
  var TAUNTS = ['ভাইয়া, পারবেন না!', 'পাহাড়ের রাজা আমি!', 'এই রোড আমার চেনা!', 'হর্ন শুনে পিছিয়ে যাবেন না!', 'সমুদ্র পর্যন্ত আমাকে ধরতেই হবে না!', 'বাঁকটা আমার জন্য সৃষ্টি!', 'তেল ছাড়া গাড়ি চলে না, ভাই!', 'এমএস করলে হর্ন লাগবে না!', 'বাজারের খবর রাখেন তো? আমিই বাজার!', 'একটু ফাঁকা দিন, উড়ে যাই!', 'পাহাড়ি বাতাসে উড়তে আছি!', 'হর্ন দিলে রাস্তা ছেড়ে দিতে হয়!'];
  var champ = lsGet(CHAMP_LS, { race: 0, pts: 0, oppPts: 0, results: [], champion: null });
  var champArmed = -1, rival = null, tauntT = 0;

  function saveChamp() { lsSet(CHAMP_LS, champ); }

  function buildRivalTruck(colorHex) {
    try {
      if (window.BBXVehicles && window.BBXVehicles.build) return window.BBXVehicles.build(colorHex);
    } catch (e) {}
    // procedural fallback — tiny pickup silhouette
    var g = new THREE.Group();
    var paint = new THREE.MeshLambertMaterial({ color: colorHex });
    var dark = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
    var box = function (w, h, d, x, y, z, m) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || paint);
      mesh.position.set(x, y, z); g.add(mesh); return mesh;
    };
    box(1.8, 0.6, 2.2, 0, 0.85, -1.2);
    box(1.75, 0.75, 1.5, 0, 1.15, 0.6);
    box(1.7, 0.08, 1.4, 0, 1.58, 0.5, dark);
    box(1.82, 0.5, 0.95, 0, 0.9, 1.75);
    return g;
  }

  function clearRival() {
    if (rival && rival.group) { try { B.scene.remove(rival.group); } catch (e) {} }
    rival = null;
  }
  function spawnRival() {
    clearRival();
    if (champArmed < 0) return;
    var race = CHAMP_RACES[champArmed];
    var g = buildRivalTruck(race.color);
    g.visible = false;
    B.scene.add(g);
    rival = {
      group: g, z: -2, lane: 1.7, laneSm: 1.7, wobble: rand(0, 6.28),
      pace: race.pace * rand(0.97, 1.03), curPace: 0, done: false, finishZ: 0
    };
    rival.curPace = rival.pace;
    tauntT = 12;
  }
  function rivalTick(dt) {
    if (!rival) return;
    if (B.state !== 'playing') { rival.group.visible = false; return; }
    // —— নতুন ড্রাইভিং মডেল: বাঁক আন্দাজ, ভেতরের লাইন, ব্রেকিং ——
    var lookDX = B.roadCenterDX(rival.z + 16);            // সামনে বাঁকের তীব্রতা
    var bend = Math.abs(lookDX);
    // ভেতরের দিকে লাইন (ডান বাঁকে ডানে, বাঁ বাঁকে বাঁয়ে), রাস্তার ভেতরে
    var inside = clamp(lookDX * 15, -2.35, 2.35);
    // সোজা পথে সূক্ষ্ম ওয়েবল, বাঁকে একদম স্থির লাইন
    rival.wobble += dt * (bend > 0.16 ? 0.55 : 1.15);
    var sway = Math.sin(rival.wobble) * (bend > 0.16 ? 0.04 : 0.16);
    var laneTarget = clamp(inside + sway, -2.35, 2.35);
    // মসৃণ লাইন পরিবর্তন — কখনো লাফ দেয় না
    rival.laneSm += (laneTarget - rival.laneSm) * Math.min(1, dt * (bend > 0.16 ? 2.8 : 1.7));
    // তীব্র বাঁকে ব্রেক, সোজা পথে রেস পেস ধরে রাখে
    var paceTarget = rival.pace * (bend > 0.30 ? 0.62 : bend > 0.18 ? 0.79 : 1.0);
    rival.curPace += (paceTarget - rival.curPace) * Math.min(1, dt * 2.1);
    rival.z += rival.curPace * dt;
    var x = B.roadCenterX(rival.z) + rival.laneSm;
    var y = B.terrainHeight(x, rival.z);
    rival.group.position.set(x, y, rival.z);
    rival.group.rotation.order = 'YXZ';
    rival.group.rotation.y = Math.atan(B.roadCenterDX(rival.z) + ((rival.laneSm - (rival.laneSmPrev || rival.laneSm)) * 2.2));
    rival.group.rotation.z = clamp(-lookDX * 0.35, -0.16, 0.16);   // কর্নারে শরীর হেলে
    rival.laneSmPrev = rival.laneSm;
    var slope = (B.roadHeight(rival.z + 2.5) - B.roadHeight(rival.z - 2.5)) / 5;
    rival.group.rotation.x = clamp(-Math.atan(slope), -0.3, 0.3);
    rival.group.visible = true;
    if (rival.z >= B.FINISH_Z) rival.done = true;
    // simple side collision with player
    var dx = B.truck.pos.x - rival.group.position.x, dz = B.truck.pos.z - rival.group.position.z;
    var d2 = dx * dx + dz * dz;
    if (d2 < 9.6 && d2 > 0.0001) {
      var d = Math.sqrt(d2), ov = 3.1 - d;
      B.truck.pos.x += (dx / d) * ov * 0.8;
      B.truck.pos.z += (dz / d) * ov * 0.5;
      B.truck.speed *= 0.86;
      rival.pace = Math.min(rival.pace + 0.25, 16.5);
      rival.curPace = Math.min((rival.curPace || rival.pace) + 0.25, 16.5);
    }
    // radio taunts
    tauntT -= dt;
    if (tauntT <= 0 && B.state === 'playing') {
      tauntT = rand(15, 24);
      try { if (window.BBXAudioC && window.BBXAudioC.rivalHorn) window.BBXAudioC.rivalHorn(); else B.playHorn(); } catch (e) {}
      if (B.toast) B.toast('📻 ' + CHAMP_RACES[champArmed].opp + ': "' + pickOne(TAUNTS) + '"');
    }
  }
  function updateChampHUD() {
    var el = document.getElementById('bbx-champ-hud');
    if (champArmed < 0 || !rival || B.state !== 'playing') { if (el) el.style.display = 'none'; return; }
    if (!el) {
      var hud = document.getElementById('hud');
      if (!hud) return;
      el = document.createElement('div');
      el.id = 'bbx-champ-hud';
      el.style.cssText = 'position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:24;width:min(320px,72vw);background:rgba(20,12,2,.78);border:1px solid rgba(251,191,36,.55);border-radius:12px;padding:5px 10px;pointer-events:none;text-align:center;';
      el.innerHTML = '<div style="font-size:11px;font-weight:800;color:#fde68a">🏁 <span id="bbx-champ-opp"></span></div>'
        + '<div style="display:flex;align-items:center;gap:6px;margin-top:3px;font-size:9px;color:#d6d3d1"><span>তুমি</span><div style="flex:1;height:6px;background:rgba(255,255,255,.14);border-radius:99px;overflow:hidden"><div id="bbx-champ-me" style="height:100%;width:0%;background:linear-gradient(90deg,#34d399,#a3e635)"></div></div></div>'
        + '<div style="display:flex;align-items:center;gap:6px;margin-top:2px;font-size:9px;color:#d6d3d1"><span>Rival</span><div style="flex:1;height:6px;background:rgba(255,255,255,.14);border-radius:99px;overflow:hidden"><div id="bbx-champ-rival" style="height:100%;width:0%;background:linear-gradient(90deg,#f87171,#fb923c)"></div></div></div>';
      hud.appendChild(el);
    }
    var race = CHAMP_RACES[champArmed];
    var oppEl = document.getElementById('bbx-champ-opp'); if (oppEl) oppEl.textContent = race.opp + ' · রেস ' + toBn(champArmed + 1) + '/৬';
    var me = clamp(B.truck.pos.z / B.FINISH_Z, 0, 1) * 100, ri = clamp(rival.z / B.FINISH_Z, 0, 1) * 100;
    var meBar = document.getElementById('bbx-champ-me'); if (meBar) meBar.style.width = me + '%';
    var riBar = document.getElementById('bbx-champ-rival'); if (riBar) riBar.style.width = ri + '%';
    el.style.display = 'block';
  }
  function switchRouteAndStart(route) {
    var btn = document.querySelector('.route-btn[data-route="' + route + '"]');
    if (btn) btn.click();
    var start = document.getElementById('btn-start');
    if (start) start.click();
    else if (B.startGame) B.startGame();
  }
  function armRace(idx) {
    var race = CHAMP_RACES[idx];
    if (!race) return;
    champArmed = idx;
    if (B.toast) B.toast('🏁 রেস ' + toBn(idx + 1) + ': বনাম ' + race.opp + ' (' + ROUTE_NAMES[race.route] + ')');
    switchRouteAndStart(race.route);
  }
  function champFinish(playerWon) {
    if (champArmed < 0) return;
    var rivalWon = rival ? rival.done : false;
    if (playerWon && rivalWon) { /* neck and neck — player takes it */ }
    else if (!playerWon && !rivalWon) { /* both failed — race void, no points */ champArmed = -1; clearRival(); return; }
    var playerGot = playerWon ? 25 : 10;
    var rivalGot = playerWon ? 10 : 25;
    champ.pts += playerGot; champ.oppPts += rivalGot;
    champ.results.push(!!playerWon);
    champ.race++;
    if (champ.race >= CHAMP_RACES.length) {
      champ.champion = champ.pts > champ.oppPts;
      var bonus = champ.champion ? 400 : 100;
      B.totalCoins += bonus;
      try { B.saveGarage(); } catch (e) {}
      setTimeout(function () {
        if (champ.champion) {
          if (B.toast) B.toast('🏆 চ্যাম্পিয়ন! +🪙' + toBn(bonus));
          try { B.playWin(); } catch (e) {}
        } else {
          if (B.toast) B.toast('সিরিজ শেষ — ' + toBn(champ.pts) + ' বনাম ' + toBn(champ.oppPts) + ' পয়েন্ট · সান্ত্বনা 🪙' + toBn(bonus));
        }
      }, 400);
    } else {
      setTimeout(function () {
        if (B.toast) B.toast(playerWon ? '✅ রেস জিতলে! +' + toBn(25) + ' পয়েন্ট' : '😵 রেস হচ্ছো! +' + toBn(10) + ' পয়েন্ট');
      }, 250);
    }
    champArmed = -1; clearRival();
    saveChamp(); renderChamp();
  }

  /* ================= ২. CAMPAIGN (ORDER BOARD) ================= */
  var CAMP_LS = 'bbx_campaign_v1';
  var CUSTOMERS = [
    { n: 'রতন স্টোর', p: 'বান্দরবান বাজার' }, { n: 'মিতা ঔষধালয়', p: 'সাজেক রোড' },
    { n: 'দিলরুবা দর্জি', p: 'লামা বাজার' }, { n: 'জাহাঙ্গীর ইলেকট্রিক', p: 'থানচি' },
    { n: 'চেয়ারম্যান সাহেব', p: 'প্রশাসনিক পাড়া' }, { n: 'শাহীন মুদিখানা', p: 'সুয়ালক' },
    { n: 'করিম ফিশিং কন্ট্রাক্টর', p: 'কাসালং ঘাট' }, { n: 'তাহসিন প্যার্টস', p: 'রাঙ্গামাটি রোড' }
  ];
  var CARGOES = ['কলার ছড়ি', 'চালের বস্তা', 'চায়ের পাতা', 'মাছের খাঁচা', 'কমলার ঝুরি', 'পাট', 'যন্ত্রাংশ', 'খেজুর বস্তা'];
  var ROUTE_PAY = { nilachal: 0, nilgiri: 10, thanchi: 18, sangu: 18, srimangal: 12, haor: 12, coxs: 14 };
  var LEVELS = [
    { xp: 0, t: 'নতুন খেলোয়াড়' }, { xp: 75, t: 'স্থানীয় ওস্তাদ' },
    { xp: 175, t: 'বাজারের নাম' }, { xp: 300, t: 'জেলা স্টার' }, { xp: 450, t: 'কিং অব দ্য হিল' }
  ];
  var REVIEWS = ['মাল আসছে সময়মতো!', 'খুব ভালো ওস্তাদ!', 'গাড়ির কোনো ক্ষতি নেই!', 'পরের বারও পাঠান!', 'দাম একটু বাড়লেও চলে!'];

  function genOffer(id) {
    var routeKeys = Object.keys(ROUTE_PAY);
    var route = routeKeys[(Math.random() * routeKeys.length) | 0];
    return {
      id: id || ('o' + Date.now() + ((Math.random() * 1e5) | 0)),
      customer: pickOne(CUSTOMERS),
      cargo: pickOne(CARGOES),
      route: route,
      par: 110,
      payout: 70 + Math.round(Math.random() * 40) + (ROUTE_PAY[route] || 0)
    };
  }
  function seedOffers() { return [genOffer('o1'), genOffer('o2'), genOffer('o3')]; }
  var camp = lsGet(CAMP_LS, null) || { xp: 0, delivered: 0, earned: 0, ratings: [], offers: null, accepted: null };
  if (!camp.offers || !camp.offers.length) camp.offers = seedOffers();
  function saveCamp() { lsSet(CAMP_LS, camp); }
  function campLevel(xp) {
    var idx = 0;
    for (var i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i].xp) idx = i;
    return { idx: idx, cur: LEVELS[idx], next: LEVELS[idx + 1] || null };
  }
  function cargoStars() {
    var left = B.cargo.filter(function (c) { return c.attached; }).length;
    if (left >= 15) return 5;
    if (left >= 13) return 4;
    if (left >= 10) return 3;
    if (left >= 6) return 2;
    return 1;
  }
  function campFinish(playerWon) {
    var acc = camp.accepted;
    if (!acc) return;
    if (!playerWon || B.routeKey !== acc.route) return; // order বাতিল নয়, আবার চেষ্টা সম্ভব
    var stars = cargoStars();
    var bonus = stars >= 4 ? 25 : stars >= 3 ? 12 : 0;
    var pay = acc.payout + bonus;
    camp.xp += 25;
    camp.delivered++;
    camp.earned += pay;
    camp.ratings.push(stars);
    if (camp.ratings.length > 20) camp.ratings.shift();
    B.totalCoins += pay;
    try { B.saveGarage(); } catch (e) {}
    camp.accepted = null;
    camp.offers.push(genOffer());
    if (camp.offers.length > 3) camp.offers.shift();
    saveCamp(); renderOrders();
    setTimeout(function () {
      if (B.toast) B.toast('📦 ডেলিভারি সম্পন্ন! +🪙' + toBn(pay) + ' (' + '★'.repeat(stars) + ')');
      var lv = campLevel(camp.xp);
      if (camp.xp - 25 < lv.cur.xp) { /* level-up happened */ if (B.toast) B.toast('🎖️ লেভেল আপ: ' + lv.cur.t + '!'); }
    }, 350);
  }

  /* ================= Panels (delivery tab injection) ================= */
  var champBox = null, orderBox = null;

  function ensurePanels() {
    var tab = document.getElementById('tab-delivery');
    if (!tab) return false;
    if (!champBox) { champBox = document.createElement('div'); champBox.id = 'bbx-champ'; tab.appendChild(champBox); }
    if (!orderBox) { orderBox = document.createElement('div'); orderBox.id = 'bbx-orders'; tab.appendChild(orderBox); }
    return true;
  }
  function starsHTML(n) { var s = ''; for (var i = 0; i < 5; i++) s += i < n ? '★' : '☆'; return s; }

  function renderChamp() {
    if (!champBox) return;
    var html = '<div style="border-top:1px solid rgba(255,255,255,.12);margin-top:8px;padding-top:8px">'
      + '<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-weight:800;color:#fde68a">🏁 চ্যাম্পিয়নশিপ সিরিজ</span>'
      + '<span style="color:#e7e5e4;font-size:11px">তুমি ' + toBn(champ.pts) + ' : ' + toBn(champ.oppPts) + ' Rival</span></div>';
    if (champ.champion !== null) {
      html += '<div style="background:rgba(251,191,36,.16);border:1px solid rgba(251,191,36,.5);border-radius:10px;padding:8px 10px;margin:6px 0;font-weight:800;color:#fde68a">'
        + (champ.champion ? '🏆 তুমি চ্যাম্পিয়ন! ব্যাংকে বোনাস জমা হয়েছে।' : 'সিরিজ হচ্ছো — পরের সিরিজে ফেরত এসো!')
        + '</div><button data-action="champ-reset" style="width:100%;margin:4px 0 8px;padding:6px;border-radius:10px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#e7e5e4;font-size:11px;font-weight:700;cursor:pointer">নতুন সিরিজ শুরু করো</button>';
    } else {
      var doneCount = champ.results.length;
      for (var i = 0; i < CHAMP_RACES.length; i++) {
        var r = CHAMP_RACES[i];
        var stateIcon = i < doneCount ? (champ.results[i] ? '✅' : '❌') : (i === doneCount ? '▶️' : '🔒');
        var rowColor = i === doneCount ? 'color:#fef3c7' : (i < doneCount ? 'color:#a8a29e' : 'color:#78716c');
        html += '<div style="display:flex;justify-content:space-between;align-items:center;padding:3px 6px;border-radius:8px;' + (i === doneCount ? 'background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.35);' : '') + '">'
          + '<span style="font-size:11px;' + rowColor + '">' + stateIcon + ' রেস ' + toBn(i + 1) + ': বনাম ' + r.opp + ' <span style="color:#a8a29e">(' + ROUTE_NAMES[r.route] + ')</span></span>'
          + (i === doneCount ? '<button data-action="champ-race" data-idx="' + i + '" style="padding:2px 8px;border-radius:8px;border:1px solid #fbbf24;background:#f59e0b;color:#1c0a00;font-size:10px;font-weight:800;cursor:pointer">শুরু করো</button>' : '')
          + '</div>';
      }
      html += '<div style="font-size:10px;color:#a8a29e;margin-top:4px">জিতলে ২৫ পয়েন্ট, হারলে ১০। ৬ রেসের পর বেশি পয়েন্ট = চ্যাম্পিয়ন (+🪙৪০০)।</div>';
    }
    html += '</div>';
    champBox.innerHTML = html;
  }

  function renderOrders() {
    if (!orderBox) return;
    var lv = campLevel(camp.xp);
    var avg = camp.ratings.length ? (camp.ratings.reduce(function (a, b) { return a + b; }, 0) / camp.ratings.length).toFixed(1) : '—';
    var html = '<div style="border-top:1px solid rgba(255,255,255,.12);margin-top:8px;padding-top:8px">'
      + '<div style="display:flex;justify-content:space-between;align-items:center"><span style="font-weight:800;color:#fde68a">📋 অর্ডার বোর্ড</span>'
      + '<span style="color:#e7e5e4;font-size:10px">' + toBn(camp.delivered) + ' ডেলিভারি · 🪙' + toBn(camp.earned) + ' আয়</span></div>'
      + '<div style="display:flex;justify-content:space-between;align-items:center;margin:4px 0 2px"><span style="font-size:11px;color:#fcd34d">🎖️ ' + lv.cur.t + '</span><span style="font-size:10px;color:#a8a29e">পর্যালোচনা: ' + avg + '★</span></div>';
    if (lv.next) {
      var span = lv.next.xp - lv.cur.xp, done = camp.xp - lv.cur.xp;
      html += '<div style="height:6px;background:rgba(255,255,255,.12);border-radius:99px;overflow:hidden"><div style="height:100%;width:' + Math.round(clamp(done / span, 0, 1) * 100) + '%;background:linear-gradient(90deg,#fbbf24,#f97316)"></div></div>'
        + '<div style="font-size:9px;color:#a8a29e;margin:1px 0 4px">' + toBn(done) + '/' + toBn(span) + ' XP পরের লেভেলে</div>';
    } else {
      html += '<div style="font-size:10px;color:#86efac;margin:2px 0 4px">সর্বোচ্চ লেভেল!</div>';
    }
    if (camp.accepted) {
      var a = camp.accepted;
      html += '<div style="background:rgba(34,197,94,.13);border:1px solid rgba(34,197,94,.45);border-radius:10px;padding:8px 10px;margin:6px 0">'
        + '<div style="font-weight:800;color:#86efac">✅ গৃহীত অর্ডার: ' + a.cargo + ' → ' + ROUTE_NAMES[a.route] + '</div>'
        + '<div style="font-size:11px;color:#d6d3d1">' + a.customer.n + ' (' + a.customer.p + ') · পরিশোধ 🪙' + toBn(a.payout) + '</div>'
        + '<div style="display:flex;gap:6px;margin-top:6px">'
        + '<button data-action="order-start" style="flex:1;padding:6px;border-radius:9px;border:none;background:#22c55e;color:#052e12;font-weight:800;font-size:11px;cursor:pointer">শুরু করো →</button>'
        + '<button data-action="order-cancel" style="padding:6px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#d6d3d1;font-size:10px;cursor:pointer">বাতিল</button>'
        + '</div></div>';
    } else {
      camp.offers.forEach(function (o, i) {
        html += '<div style="background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:7px 9px;margin:5px 0">'
          + '<div style="display:flex;justify-content:space-between;gap:6px"><span style="font-size:11px;font-weight:700;color:#fafaf9">' + o.cargo + '</span><span style="font-size:11px;color:#fde68a;font-weight:800">🪙' + toBn(o.payout) + '</span></div>'
          + '<div style="font-size:10px;color:#a8a29e">' + o.customer.n + ' · ' + o.customer.p + ' → ' + ROUTE_NAMES[o.route] + '</div>'
          + '<button data-action="order-accept" data-idx="' + i + '" style="margin-top:4px;padding:3px 10px;border-radius:8px;border:1px solid rgba(251,191,36,.5);background:rgba(245,158,11,.18);color:#fcd34d;font-size:10px;font-weight:800;cursor:pointer">অর্ডার গ্রহণ করো</button>'
          + '</div>';
      });
      html += '<button data-action="order-refresh" style="width:100%;margin:2px 0 4px;padding:5px;border-radius:9px;border:1px dashed rgba(255,255,255,.25);background:transparent;color:#a8a29e;font-size:10px;cursor:pointer">🔄 নতুন অফার ডাকো</button>';
    }
    var lastReview = camp.ratings.length ? camp.ratings[camp.ratings.length - 1] : 0;
    if (camp.ratings.length) html += '<div style="font-size:10px;color:#86efac">সাম্প্রতিক রিভিউ: ' + starsHTML(lastReview) + ' — "' + REVIEWS[(camp.delivered + camp.ratings.length) % REVIEWS.length] + '"</div>';
    html += '</div>';
    orderBox.innerHTML = html;
  }

  function panelClick(e) {
    var t = e.target;
    while (t && t !== e.currentTarget && !t.dataset.action) t = t.parentElement;
    if (!t || !t.dataset.action) return;
    var action = t.dataset.action;
    if (action === 'champ-race') { armRace(parseInt(t.dataset.idx, 10) || 0); }
    else if (action === 'champ-reset') { champ = { race: 0, pts: 0, oppPts: 0, results: [], champion: null }; saveChamp(); renderChamp(); if (B.toast) B.toast('🏁 নতুন সিরিজ শুরু!'); }
    else if (action === 'order-accept') {
      var idx = parseInt(t.dataset.idx, 10);
      var offer = camp.offers.splice(idx, 1)[0];
      if (offer) { camp.accepted = offer; saveCamp(); renderOrders(); if (B.toast) B.toast('✅ অর্ডার গ্রহণ: ' + offer.cargo + ' → ' + ROUTE_NAMES[offer.route]); }
    }
    else if (action === 'order-cancel') {
      if (camp.accepted) { camp.offers.unshift(camp.accepted); camp.accepted = null; saveCamp(); renderOrders(); }
    }
    else if (action === 'order-start') {
      if (camp.accepted) { var r = camp.accepted.route; if (B.toast) B.toast('📦 অর্ডার: ' + camp.accepted.cargo + ' → ' + ROUTE_NAMES[r]); switchRouteAndStart(r); }
    }
    else if (action === 'order-refresh') {
      camp.offers = seedOffers(); saveCamp(); renderOrders();
    }
  }

  /* ================= ৩. GPS HUD + Rain vignette ================= */
  var gps = null, gpsRouteEl = null, gpsArrowEl = null, gpsDistEl = null, gpsFillEl = null;
  var vignette = null;

  function ensureGPS() {
    var hud = document.getElementById('hud');
    if (!hud) return false;
    if (!gps) {
      gps = document.createElement('div');
      gps.id = 'bbx-gps';
      gps.style.cssText = 'position:absolute;top:54px;right:10px;z-index:24;display:none;flex-direction:column;align-items:flex-end;gap:2px;pointer-events:none;text-align:right;';
      gps.innerHTML = '<div id="bbx-gps-route" style="font-size:10px;font-weight:700;color:#a5f3fc;text-shadow:0 1px 2px #000"></div>'
        + '<div id="bbx-gps-arrow" style="font-size:26px;line-height:1;font-weight:900;color:#22d3ee;text-shadow:0 2px 4px #000;font-family:monospace"></div>'
        + '<div style="width:110px;height:5px;background:rgba(255,255,255,.18);border-radius:99px;overflow:hidden"><div id="bbx-gps-fill" style="height:100%;width:0%;background:linear-gradient(90deg,#22d3ee,#34d399)"></div></div>'
        + '<div id="bbx-gps-dist" style="font-size:10px;font-weight:700;color:#e0f2fe;text-shadow:0 1px 2px #000"></div>';
      hud.appendChild(gps);
      gpsRouteEl = gps.querySelector('#bbx-gps-route');
      gpsArrowEl = gps.querySelector('#bbx-gps-arrow');
      gpsDistEl = gps.querySelector('#bbx-gps-dist');
      gpsFillEl = gps.querySelector('#bbx-gps-fill');
    }
    return true;
  }
  function ensureVignette() {
    if (vignette) return true;
    vignette = document.createElement('div');
    vignette.id = 'bbx-rain-vignette';
    vignette.style.cssText = 'position:fixed;inset:0;z-index:15;pointer-events:none;display:none;' +
      'background:radial-gradient(ellipse at center, rgba(15,23,42,0) 46%, rgba(15,23,42,.58) 100%), linear-gradient(rgba(56,89,138,.08), rgba(56,89,138,.08));';
    document.body.appendChild(vignette);
    return true;
  }
  function gpsTick(dt) {
    if (!B) return;
    var raining = !!window._isRain;
    try { ensureVignette(); if (vignette) vignette.style.display = (raining && B.state === 'playing') ? 'block' : 'none'; } catch (e) {}
    if (B.state !== 'playing') { if (gps) gps.style.display = 'none'; return; }
    if (!ensureGPS()) return;
    gps.style.display = 'flex';
    var z = B.truck.pos.z;
    var dx = B.roadCenterDX(z + 26);
    var arrow, label;
    if (Math.abs(dx) < 0.22) { arrow = '⬆'; label = 'সোজা'; }
    else if (dx > 0.34) { arrow = '‹‹'; label = 'বিপজ্জনক বাঁক ←'; }
    else if (dx > 0) { arrow = '‹'; label = 'হালকা বাঁক ←'; }
    else if (dx < -0.34) { arrow = '››'; label = 'বিপজ্জনক বাঁক →'; }
    else { arrow = '›'; label = 'হালকা বাঁক →'; }
    var remaining = Math.max(0, Math.round(B.FINISH_Z - z));
    if (gpsRouteEl) gpsRouteEl.textContent = '🗺 ' + (ROUTE_NAMES[B.routeKey] || 'রুট');
    if (gpsArrowEl) gpsArrowEl.textContent = arrow;
    if (gpsDistEl) gpsDistEl.textContent = toBn(remaining) + ' মি বাকি · ' + label;
    if (gpsFillEl) gpsFillEl.style.width = (clamp(z / B.FINISH_Z, 0, 1) * 100) + '%';
  }

  /* ================= ৪. সিএনজি / অটো (স্থানীয় যান) ================= */
  var autos = [], autoSpawnT = 6;
  var autoTex = null;
  function makeAutoTexture() {
    if (autoTex) return autoTex;
    var c = document.createElement('canvas'); c.width = 128; c.height = 64;
    var x = c.getContext('2d');
    x.fillStyle = '#0f2b1d'; x.fillRect(0, 0, 128, 64);
    // windshield gloss
    var g = x.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(0.5, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 64);
    // eyes
    x.fillStyle = '#ffffff';
    x.beginPath(); x.ellipse(40, 32, 13, 11, 0, 0, 6.29); x.fill();
    x.beginPath(); x.ellipse(88, 32, 13, 11, 0, 0, 6.29); x.fill();
    x.fillStyle = '#111111';
    x.beginPath(); x.arc(42, 34, 5.5, 0, 6.29); x.fill();
    x.beginPath(); x.arc(86, 34, 5.5, 0, 6.29); x.fill();
    autoTex = new THREE.CanvasTexture(c);
    return autoTex;
  }
  function buildAutoRickshaw() {
    var g = new THREE.Group();
    var bodyMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
    var stripeMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
    var canopyMat = new THREE.MeshLambertMaterial({ color: 0x166534 });
    var darkMat = new THREE.MeshLambertMaterial({ color: 0x111111 });
    function box(w, h, d, x, y, z, m) {
      var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); g.add(mesh); return mesh;
    }
    box(1.5, 0.55, 2.0, 0, 0.62, 0, bodyMat);           // body
    box(1.56, 0.1, 2.05, 0, 0.95, 0, stripeMat);        // yellow stripe
    box(1.38, 0.5, 1.85, 0, 1.22, -0.05, canopyMat);    // canopy
    // windshield with eyes (front = +Z)
    var shield = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.42), new THREE.MeshBasicMaterial({ map: makeAutoTexture() }));
    shield.position.set(0, 1.15, 0.9); g.add(shield);
    // 3 wheels
    var wg = new THREE.CylinderGeometry(0.26, 0.26, 0.16, 10); wg.rotateZ(Math.PI / 2);
    [[-0.72, 0.62], [0.72, 0.62], [0, -0.78]].forEach(function (p) {
      var w = new THREE.Mesh(wg, darkMat); w.position.set(p[0], 0.26, p[1]); g.add(w);
    });
    // handlebar hint
    box(0.7, 0.07, 0.07, 0, 1.1, 1.02, darkMat);
    return g;
  }
  function spawnAuto() {
    var pz = B.truck.pos.z;
    var z = pz + rand(95, 165);
    var bz = [165, 365, 545];
    for (var i = 0; i < bz.length; i++) if (Math.abs(z - bz[i]) < 20) z += 32;
    if (z > B.FINISH_Z - 8) return;
    var g = buildAutoRickshaw();
    g.visible = false;
    B.scene.add(g);
    autos.push({ g: g, z: z, speed: rand(4.2, 5.8), lane: rand(1.4, 2.4), tLane: 2.0, honkCd: rand(4, 9) });
  }
  function updateAuto(a, dt) {
    a.z += a.speed * dt;
    var dzToPlayer = a.z - B.truck.pos.z;
    var closing = B.truck.speed > a.speed + 1.2;
    a.tLane = (dzToPlayer > 3 && dzToPlayer < 24 && closing) ? 3.15 : 2.0;
    a.lane += (a.tLane - a.lane) * Math.min(1, dt * 1.6);
    var x = B.roadCenterX(a.z) + a.lane;
    var y = B.terrainHeight(x, a.z);
    a.g.position.set(x, y, a.z);
    a.g.rotation.order = 'YXZ';
    a.g.rotation.y = Math.atan(B.roadCenterDX(a.z)) + Math.sin(a.z * 0.22) * 0.03;
    a.g.visible = true;
    a.honkCd -= dt;
    if (a.honkCd <= 0 && dzToPlayer > 12 && dzToPlayer < 40) {
      a.honkCd = rand(9, 14);
      try { B.playTone([587, 660], 0.09, 'square', 0.07); } catch (e) {}
    }
    var dx = B.truck.pos.x - a.g.position.x, dz = B.truck.pos.z - a.g.position.z;
    var d2 = dx * dx + dz * dz;
    if (d2 < 7.29 && d2 > 0.0001) {
      var d = Math.sqrt(d2), ov = 2.7 - d;
      B.truck.pos.x += (dx / d) * ov * 0.85;
      B.truck.pos.z += (dz / d) * ov * 0.6;
      B.truck.speed *= 0.9;
      if (B.toast && Math.random() < 0.02) B.toast('🚲 অটোকে একটু জায়গা দে!');
    }
  }
  function autosTick(dt) {
    if (!B || B.state !== 'playing') return;
    autoSpawnT -= dt;
    if (autoSpawnT <= 0) {
      autoSpawnT = rand(6, 11);
      if (autos.length < 2 && B.truck.pos.z > 15 && B.truck.pos.z < B.FINISH_Z - 70 && !B.freeMode) spawnAuto();
    }
    for (var i = autos.length - 1; i >= 0; i--) {
      var a = autos[i];
      updateAuto(a, dt);
      if (Math.abs(a.z - B.truck.pos.z) > 250 || a.z > B.FINISH_Z + 20) {
        try { B.scene.remove(a.g); } catch (e) {}
        autos.splice(i, 1);
      }
    }
  }

  /* ================= boot ================= */
  function renderAll() { renderChamp(); renderOrders(); }
  function panelsPoll() {
    if (!ensurePanels()) return;
    var tab = document.getElementById('tab-delivery');
    var visible = tab && !tab.classList.contains('hidden');
    if (visible && champBox && !champBox.dataset.shown) { renderChamp(); champBox.dataset.shown = '1'; }
    if (!visible && champBox) delete champBox.dataset.shown;
    if (visible && orderBox && !orderBox.dataset.shown) { renderOrders(); orderBox.dataset.shown = '1'; }
    if (!visible && orderBox) delete orderBox.dataset.shown;
  }
  function init() {
    // panels via event delegation
    try {
      var tab = document.getElementById('tab-delivery');
      if (tab) tab.addEventListener('click', panelClick);
      ensurePanels();
      renderChamp(); renderOrders();
    } catch (e) { console.warn('phase-b panels failed:', e); }
    setInterval(panelsPoll, 700);

    // championship finish — wrap outermost hook chain
    window.__bbxRunEnd = (function (prev) {
      return function (win, msg) {
        try {
          if (champArmed >= 0) champFinish(!!win);
          campFinish(!!win);
        } catch (e) { console.warn('phase-b finish failed:', e); }
        if (prev) prev(win, msg);
      };
    })(window.__bbxRunEnd);

    window.__bbxRunStart = (function (prev) {
      return function () {
        try {
          if (champArmed >= 0) spawnRival();
          else clearRival();
          autoSpawnT = 5;
          if (camp.accepted) {
            setTimeout(function () { if (B.toast) B.toast('📦 অর্ডার: ' + camp.accepted.cargo + ' → ' + ROUTE_NAMES[camp.accepted.route]); }, 400);
          }
        } catch (e) { console.warn('phase-b start failed:', e); }
        if (prev) prev();
      };
    })(window.__bbxRunStart);

    reg(rivalTick);
    reg(function (dt) { updateChampHUD(); });
    reg(gpsTick);
    reg(autosTick);
    console.log('Phase B loaded: championship + campaign + GPS + autos');
  }
})();
