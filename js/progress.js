/* বান্দরবান এক্সপ্রেস — প্রোগ্রেস ও প্লেয়িংগ লুপ:
   অর্জন (Achievements) + আজকের মিশন (দৈনিক চ্যালেঞ্জ) + জয়-ধারা (win streak) + ওস্তাদ গ্রেড + ফলাফল শেয়ার
   সব localStorage-এ — সার্ভার লাগে না। BBX ব্রিজ দিয়ে গেমের সাথে যুক্ত। */
(function () {
  'use strict';

  var STATS_KEY = 'bbx_stats_v1', ACH_KEY = 'bbx_ach_v1', DAILY_KEY = 'bbx_daily_v1';
  var ROUTE_NAMES = { nilachal: 'নীলাচল', nilgiri: 'নীলগিরি', thanchi: 'থানচি', sangu: 'সাঙ্গু ভ্যালি', srimangal: 'শ্রীমঙ্গল', haor: 'হাওর পাড়', coxs: 'কক্সবাজার' };
  var ROUTE_KEYS = ['nilachal', 'nilgiri', 'thanchi', 'sangu', 'srimangal', 'haor', 'coxs'];
  var DANGER_ROUTES = { thanchi: 1, sangu: 1 };
  var DAILY_REWARD = 150;

  // ---- achievements (everything derived from lifetime stats) ----
  var ACH = [
    { id: 'runs1',  icon: '🛞', name: 'প্রথম চরকা',        desc: '১টি দৌড় সম্পন্ন',                  test: function (s) { return s.runs >= 1; } },
    { id: 'runs10', icon: '🚚', name: 'নিয়মিত ওস্তাদ',     desc: '১০টি দৌড় সম্পন্ন',                test: function (s) { return s.runs >= 10; } },
    { id: 'runs25', icon: '🚛', name: 'অভিজ্ঞ চালক',        desc: '২৫টি দৌড় সম্পন্ন',                test: function (s) { return s.runs >= 25; } },
    { id: 'wins1',  icon: '🏅', name: 'প্রথম ডেলিভারি',     desc: 'প্রথম রুট শেষ পর্যন্ত জিতেছো',      test: function (s) { return s.wins >= 1; } },
    { id: 'wins5',  icon: '⭐', name: 'নির্ভরযোগ্য ওস্তাদ',  desc: '৫টি জয়',                          test: function (s) { return s.wins >= 5; } },
    { id: 'perfect1', icon: '🍌', name: 'পূর্ণ মালের রাজা',  desc: 'একটিও কলা না পড়েই ডেলিভারি',     test: function (s) { return s.perfect >= 1; } },
    { id: 'perfect5', icon: '🌟', name: 'অটুট সেট',          desc: '৫টি পূর্ণ ডেলিভারি (পুরো মাল ঠিকঠাক)', test: function (s) { return s.perfect >= 5; } },
    { id: 'danger1', icon: '⛰️', name: 'পাহাড়-বিজেতা',      desc: 'থানচি বা সাঙ্গু রুটে জয়',         test: function (s) { return s.dangerWins >= 1; } },
    { id: 'danger3', icon: '🌋', name: 'দুটি পর্বতের রাজা',  desc: 'বিপজ্জনক পাহাড়ি রুটে ৩টি জয়',    test: function (s) { return s.dangerWins >= 3; } },
    { id: 'streak2', icon: '🔥', name: 'জুটি বাঁধ',          desc: 'টানা ২টি জয়',                     test: function (s) { return s.bestStreak >= 2; } },
    { id: 'streak4', icon: '☄️', name: 'আগুন লাইন',          desc: 'টানা ৪টি জয়',                     test: function (s) { return s.bestStreak >= 4; } },
    { id: 'roads3',  icon: '🗺️', name: 'তিন রুটের নায়ক',    desc: '৩টি আলাদা রুটে জয়',               test: function (s) { return s.routesWonCount >= 3; } },
    { id: 'roads7',  icon: '👑', name: 'সাত রুটের রাজা',     desc: 'সব ৭টি রুটে জয়',                  test: function (s) { return s.routesWonCount >= 7; } },
    { id: 'dist50',  icon: '🛣️', name: '৫০ কিমি যাত্রী',     desc: 'মোট ৫০ কিলোমিটার ড্রাইভ',          test: function (s) { return s.totalDist >= 50000; } },
    { id: 'coins1500', icon: '🪙', name: 'কয়েন কোষাগার',     desc: 'জীবনে মোট ১৫০০ কয়েন উপার্জন',     test: function (s) { return s.totalCoins >= 1500; } },
    { id: 'goat21',   icon: '🐐', name: 'সড়কের দানব',       desc: 'গোপন — সব ৭ রুটেই পূর্ণ ⭐⭐⭐!',   test: function () { try { var st = JSON.parse(localStorage.getItem('bbx_stars_v1') || '{}'); return ['nilachal','nilgiri','thanchi','sangu','srimangal','haor','coxs'].every(function (r) { return (st[r] | 0) >= 3; }); } catch (e) { return false; } } }
  ];

  var RANKS = [
    { wins: 0,  name: 'শিক্ষানবিস' },
    { wins: 3,  name: 'সহকারী ড্রাইভার' },
    { wins: 7,  name: 'ওস্তাদ' },
    { wins: 12, name: 'ট্রাক মাস্টার' },
    { wins: 20, name: 'কিংবদন্তি' }
  ];

  function bnNum(n) {
    return String(Math.round(n || 0)).replace(/[0-9]/g, function (ch) { return String.fromCharCode(0x09E6 + Number(ch)); });
  }
  function el(id) { return document.getElementById(id); }
  function toastSafe(msg) { try { if (window.BBX && BBX.toast) BBX.toast(msg); } catch (e) {} }

  function defaultStats() {
    return { runs: 0, wins: 0, perfect: 0, dangerWins: 0, totalDist: 0, totalCoins: 0, streak: 0, bestStreak: 0, routeWins: {} };
  }
  function loadStats() {
    try {
      var s = JSON.parse(localStorage.getItem(STATS_KEY) || 'null');
      if (!s || typeof s !== 'object') return defaultStats();
      var d = defaultStats();
      for (var k in d) if (s[k] !== undefined) d[k] = s[k];
      if (!d.routeWins || typeof d.routeWins !== 'object') d.routeWins = {};
      return d;
    } catch (e) { return defaultStats(); }
  }
  function saveStats(s) { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)); } catch (e) {} }
  function loadUnlocked() { try { var a = JSON.parse(localStorage.getItem(ACH_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveUnlocked(a) { try { localStorage.setItem(ACH_KEY, JSON.stringify(a)); } catch (e) {} }

  function achView(s) {
    var v = {
      runs: s.runs, wins: s.wins, perfect: s.perfect, dangerWins: s.dangerWins,
      bestStreak: s.bestStreak, totalDist: s.totalDist, totalCoins: s.totalCoins,
      routesWonCount: Object.keys(s.routeWins || {}).length
    };
    return v;
  }

  function checkAchievements(s) {
    var v = achView(s), unlocked = loadUnlocked(), newly = [];
    for (var i = 0; i < ACH.length; i++) {
      var a = ACH[i];
      if (unlocked.indexOf(a.id) >= 0) continue;
      var ok = false;
      try { ok = !!a.test(v); } catch (e) {}
      if (ok) { unlocked.push(a.id); newly.push(a); }
    }
    if (newly.length) {
      saveUnlocked(unlocked);
      newly.forEach(function (a) { setTimeout(function () { toastSafe('🏆 অর্জন আনলক: ' + a.name + ' ' + a.icon); }, 120); });
    }
    return newly;
  }

  function routeStars() {
    try { var st = JSON.parse(localStorage.getItem('bbx_stars_v1') || '{}'); return st || {}; } catch (e) { return {}; }
  }
  function totalStars() {
    var st = routeStars(), sum = 0;
    for (var k in st) sum += (st[k] | 0);
    return sum;
  }
  function renderEndStars(stars) {
    var box = el('end-stars'); if (!box) return;
    var html = '';
    for (var i = 0; i < 3; i++) {
      var filled = i < stars;
      html += '<span class="star-pop" style="animation-delay:' + (0.18 + i * 0.22).toFixed(2) + 's">' + (filled ? '⭐' : '<span style="opacity:.35;filter:grayscale(1)">⭐</span>') + '</span>';
    }
    box.innerHTML = html;
  }

  function rankFor(wins) {
    var r = RANKS[0];
    for (var i = 0; i < RANKS.length; i++) if ((wins || 0) >= RANKS[i].wins) r = RANKS[i];
    return r;
  }

  function setEndRank(s) {
    var elr = el('end-rank'); if (!elr) return;
    var r = rankFor(s.wins);
    elr.textContent = '🪪 ওস্তাদ গ্রেড: ' + r.name + ' · মোট জয় ' + bnNum(s.wins) + 'টি';
  }

  // ---- record a finished run (called from inline endGame) ----
  window.__bbxRecordRun = function (o) {
    if (!o) return;
    var s = loadStats();
    s.runs++;
    s.totalDist += Math.max(0, o.dist || 0);
    s.totalCoins += Math.max(0, o.coins || 0);
    if (o.win) {
      // route stars: ৩⭐ = সব মাল ঠিকঠাক, ২⭐ = ≥৫০%, নাহলে ১⭐
      var tot = Math.max(1, o.total || 1), stars = (o.left >= tot) ? 3 : ((o.left / tot) >= 0.5 ? 2 : 1);
      try {
        var stRaw = JSON.parse(localStorage.getItem('bbx_stars_v1') || '{}');
        stRaw[o.routeKey] = Math.max(stRaw[o.routeKey] | 0, stars);
        localStorage.setItem('bbx_stars_v1', JSON.stringify(stRaw));
      } catch (e) {}
      renderEndStars(stars);
      s.wins++;
      s.streak = (s.streak || 0) + 1;
      if (s.streak > (s.bestStreak || 0)) s.bestStreak = s.streak;
      if (DANGER_ROUTES[o.routeKey]) s.dangerWins++;
      if (o.total && o.left >= o.total) s.perfect++;
      s.routeWins[o.routeKey] = (s.routeWins[o.routeKey] || 0) + 1;
      if (s.streak >= 2) setTimeout(function () { toastSafe('🔥 টানা ' + bnNum(s.streak) + 'টি জয় — আগুন!'); }, 900);
    } else {
      s.streak = 0;
      renderEndStars(0);
    }
    saveStats(s);
    checkAchievements(s);
    setEndRank(s);
    renderAchTab();
    renderDailyBanner();
  };

  // ---- daily mission ----
  function localTodayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function hashStr(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function dailyState() {
    var today = localTodayKey();
    var pick = ROUTE_KEYS[hashStr('bbx-daily-' + today) % ROUTE_KEYS.length];
    try {
      var d = JSON.parse(localStorage.getItem(DAILY_KEY) || 'null');
      if (d && d.date === today) return { date: today, done: !!d.done, route: pick };
    } catch (e) {}
    return { date: today, done: false, route: pick };
  }
  function saveDaily(d) { try { localStorage.setItem(DAILY_KEY, JSON.stringify({ date: d.date, done: d.done })); } catch (e) {} }

  window.__bbxDailyBonus = function (routeKey) {
    var d = dailyState();
    if (d.done || d.route !== routeKey) return 0;
    d.done = true;
    saveDaily(d);
    var line = el('end-daily');
    if (line) line.classList.remove('hidden');
    renderDailyBanner();
    setTimeout(function () { toastSafe('🎯 আজকের মিশন সম্পন্ন! +🪙' + DAILY_REWARD); }, 700);
    return DAILY_REWARD;
  };

  function renderDailyBanner() {
    var b = el('daily-mission'); if (!b) return;
    var d = dailyState();
    if (d.done) {
      b.innerHTML = '<span class="text-lime-300">✅ আজকের মিশন সম্পন্ন!</span><br/><span class="text-stone-400 font-normal">কালকে মিশন বদলে যাবে</span>';
    } else {
      b.innerHTML = '<span class="text-amber-300">🎯 আজকের মিশন</span><br/><span class="text-lime-200">' +
        (ROUTE_NAMES[d.route] || d.route) + ' রুটে ডেলিভারি জিতলে +🪙' + bnNum(DAILY_REWARD) + '</span>';
    }
    b.classList.remove('hidden');
  }

  // ---- achievements drawer tab ----
  function renderAchTab() {
    var sum = el('ach-summary'), grid = el('ach-grid');
    if (!sum || !grid) return;
    var s = loadStats(), unlocked = loadUnlocked();
    var cell = function (icon, val, label) {
      return '<div class="bg-black/40 rounded-lg px-1 py-1.5"><div class="text-base leading-none">' + icon + '</div>' +
        '<div class="text-sm font-black text-amber-200 tabular-nums">' + bnNum(val) + '</div>' +
        '<div class="text-[8px] text-stone-400">' + label + '</div></div>';
    };
    sum.innerHTML = cell('🚚', s.runs, 'মোট দৌড়') + cell('🏅', s.wins, 'মোট জয়') + cell('🍌', s.perfect, 'পূর্ণ লোড');
    var rows = [];
    for (var i = 0; i < ACH.length; i++) {
      var a = ACH[i], got = unlocked.indexOf(a.id) >= 0;
      rows.push('<div class="rounded-xl border p-2 ' + (got ? 'border-amber-400/45 bg-amber-400/10' : 'border-white/10 bg-white/5') + '">' +
        '<div class="text-base leading-none">' + (got ? a.icon : '🔒') + '</div>' +
        '<div class="text-[9.5px] font-bold mt-1 ' + (got ? 'text-amber-100' : 'text-stone-400') + '">' + a.name + '</div>' +
        '<div class="text-[8px] leading-snug text-stone-500">' + a.desc + '</div></div>');
    }
    grid.innerHTML = rows.join('');
    var ms = el('modes-stars');
    if (ms) ms.textContent = '⭐ মোট তারকা: ' + bnNum(totalStars()) + ' / ২১';
  }

  // ---- share result ----
  var lastEnd = null;
  var origRecord = window.__bbxRecordRun;
  window.__bbxRecordRun = function (o) {
    lastEnd = o || lastEnd;
    if (typeof origRecord === 'function') return origRecord(o);
  };

  function shareResult() {
    var rk = 'nilachal', rn = 'নীলাচল', name = 'ওস্তাদ';
    try {
      if (window.BBX) {
        rk = BBX.routeKey || rk;
        var r = BBX.route; if (r && r.name) rn = r.name;
        var d = BBX.driverName; if (d && String(d).trim()) name = 'ওস্তাদ ' + String(d).trim();
      }
    } catch (e) {}
    var winLine = lastEnd && lastEnd.win ? '🚚 ডেলিভারি সম্পন্ন!' : '🛣️ আজকের রান শেষ';
    var text = '🚛 বান্দরবান এক্সপ্রেস\n' + rn + ' রুটে ' + winLine + '\nখেলোয়াড়: ' + name + '\n#বান্দরবানএক্সপ্রেস';
    var done = function () { toastSafe('কপি হয়েছে — শেয়ার করো!'); };
    try {
      if (navigator.share) { navigator.share({ title: 'বান্দরবান এক্সপ্রেস', text: text }).catch(function () {}); return; }
    } catch (e) {}
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, done); return; }
    } catch (e) {}
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
      done();
    } catch (e) { toastSafe('শেয়ার করা গেলো না'); }
  }

  // ---- screenshot share ----
  function sharePhoto() {
    var btn = el('btn-share-photo'); if (btn) btn.disabled = true;
    var finish = function () { if (btn) btn.disabled = false; };
    try {
      // PDB ছাড়া স্ক্রিনশট — গেম এক ফ্রেম render করে দেয় (window.__bbxShoot)
      if (window.__bbxShoot) {
        window.__bbxShoot(function (blob) { handleBlob(blob); finish(); });
        return;
      }
      var c = document.getElementById('game-canvas') || document.querySelector('canvas');
      if (!c || !c.toBlob) { toastSafe('ছবি নেওয়া গেলো না'); finish(); return; }
      c.toBlob(function (blob) { handleBlob(blob); finish(); }, 'image/png');
      return;
    } catch (e) { toastSafe('ছবি নেওয়া গেলো না'); finish(); return; }
    // ---- blob → share/download ----
    function handleBlob(blob) {
        if (!blob) { toastSafe('ছবি নেওয়া গেলো না'); return; }
        var routeName = 'নীলাচল', drv = 'ওস্তাদ';
        try { if (window.BBX) { routeName = (BBX.route && BBX.route.name) || routeName; var d = BBX.driverName; if (d && String(d).trim()) drv = 'ওস্তাদ ' + String(d).trim(); } } catch (e) {}
        var text = '🚛 বান্দরবান এক্সপ্রেস — ' + routeName + ' রুট | ' + drv + '\n#বান্দরবানএক্সপ্রেস';
        var shared = false;
        try {
          if (navigator.canShare) {
            var file = new File([blob], 'bandarban-express.png', { type: 'image/png' });
            var data = { files: [file], title: 'বান্দরবান এক্সপ্রেস', text: text };
            if (navigator.canShare(data)) { navigator.share(data).catch(function () {}); shared = true; }
          }
        } catch (e) {}
        if (!shared) {
          try {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'bandarban-express.png';
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
            toastSafe('ছবি ডাউনলোড হয়েছে');
          } catch (e) { toastSafe('শেয়ার করা গেলো না'); }
        }
    }
  }

  // ---- wiring ----
  window.__bbxRefreshAch = renderAchTab;

  function wire() {
    renderDailyBanner();
    renderAchTab();
    var shareBtn = el('btn-share-result');
    if (shareBtn) shareBtn.addEventListener('click', shareResult);
    var photoBtn = el('btn-share-photo');
    if (photoBtn) photoBtn.addEventListener('click', sharePhoto);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
