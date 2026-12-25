/* ============================================================
   বান্দরবান এক্সপ্রেস — PHASE C: শব্দ-পরিচয় (Audio Identity)
   ১. ডুডু-ডান হর্ন — sound-v2.js-এ (H/📢); BD truck-horn minor 3rd।
   ২. FM Station ID "বান্দরবান FM ৯৮.০" chiptune জিঙ্গেল (FM চালু/খুললে)।
   ৩. বর্ষার আকাশ — বৃষ্টি হলে thunderclap (৯–১৮ সেকেন্ড অন্তর) +
      FM বন্ধ থাকলে খুব হালকা বর্ষার ambient pad (392+415.3Hz beat)।
   ৪. জিতলে — ঢোল/ধামাল রিদম + সানাই + crowd roar (১.৬s)।
   ৫. হেলপার ভয়েস — ভূমিধ্বস সতর্কীকরণে সিরেন + বাংলা TTS:
      "ভেঙে পড়ছে পাহাড়! সাবধান ওস্তাদ!"
   ৬. Rival ট্রাকের আলাদা sig-হর্ন (F2+A#2 bass) — phase-b taunt-এ ব্যবহৃত।
   WebAudio-only (কোনো নতুন asset নেই)। window.BBX-driven, fail-safe.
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
  function ac() {
    try { if (B && B.initAudio) B.initAudio(); } catch (e) {}
    try { return (B && B.audioCtx) || null; } catch (e) { return null; }
  }
  function muted() { try { return !!(B && B.isMuted); } catch (e) { return false; } }
  function noiseSrc(ctx, dur, decayPow) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decayPow || 2.2);
    var src = ctx.createBufferSource(); src.buffer = buf;
    return src;
  }

  /* ---------- ৬. Rival signature horn — F2+A#2 bass, ডগভীর rumble ---------- */
  function rivalHorn() {
    if (!B || muted()) return;
    var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime, dur = 0.85;
    var out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.3, t + 0.045);
    out.gain.setValueAtTime(0.3, t + dur - 0.16);
    out.gain.exponentialRampToValueAtTime(0.001, t + dur);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 850; lp.Q.value = 2.1;
    out.connect(lp); lp.connect(ctx.destination);
    [[87.31, 'sawtooth', 1], [116.54, 'sawtooth', 0.8], [43.65, 'sine', 1.6]].forEach(function (h) {
      var o = ctx.createOscillator(); o.type = h[1]; o.frequency.setValueAtTime(h[0], t);
      var g = ctx.createGain(); g.gain.value = h[2];
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  /* ---------- ২. FM Station ID: "বান্দরবান FM ৯৮.০" ---------- */
  var ID_MOTIF = [659.25, 783.99, 880.0, 1046.5, 880.0, 783.99]; // E5 G5 A5 C6 A5 G5
  function stationID() {
    if (!B || muted()) return;
    var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime;
    // mic pre-amp click
    var click = noiseSrc(ctx, 0.03, 0.6);
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
    var cg = ctx.createGain(); cg.gain.setValueAtTime(0.3, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    click.connect(hp); hp.connect(cg); cg.connect(ctx.destination); click.start(t);
    // airy pad underneath (G4)
    var pad = ctx.createOscillator(); pad.type = 'sine'; pad.frequency.value = 392.0;
    var pg = ctx.createGain();
    pg.gain.setValueAtTime(0.0001, t + 0.1);
    pg.gain.exponentialRampToValueAtTime(0.05, t + 0.25);
    pg.gain.setValueAtTime(0.05, t + 0.75);
    pg.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    pad.connect(pg); pg.connect(ctx.destination);
    pad.start(t + 0.1); pad.stop(t + 1.0);
    // motif
    ID_MOTIF.forEach(function (f, i) {
      var t0 = t + 0.12 + i * 0.115;
      var o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + 0.18);
    });
  }

  /* ---------- ৩. Monitor: বৃষ্টি-গর্জন + বর্ষার pad ---------- */
  var thunderT = 6, pad = null;
  function thunder() {
    if (!B || muted()) return;
    var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime, dur = 1.9;
    var src = noiseSrc(ctx, dur, 2.4);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, t);
    lp.frequency.exponentialRampToValueAtTime(70, t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.42, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(lp); lp.connect(g); g.connect(ctx.destination);
    src.start(t);
    // sub drop
    var sub = ctx.createOscillator(); sub.type = 'sine';
    sub.frequency.setValueAtTime(49, t);
    sub.frequency.exponentialRampToValueAtTime(36, t + dur);
    var sg = ctx.createGain();
    sg.gain.setValueAtTime(0.0001, t);
    sg.gain.exponentialRampToValueAtTime(0.22, t + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.001, t + dur);
    sub.connect(sg); sg.connect(ctx.destination);
    sub.start(t); sub.stop(t + dur);
  }
  function buildRainPad() {
    var ctx = ac(); if (!ctx || pad) return;
    try {
      var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 0.6;
      var g = ctx.createGain(); g.gain.value = 0;
      [392.0, 415.3].forEach(function (f) {   // G4 + G#4 — বর্ষার beating
        var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
        o.detune.value = (Math.random() - 0.5) * 9;
        o.connect(lp); o.start();
      });
      var lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.07;
      var lfoG = ctx.createGain(); lfoG.gain.value = 90;
      lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      lp.connect(g); g.connect(ctx.destination);
      pad = { gain: g };
    } catch (e) { pad = null; }
  }
  function setPadTarget(v) {
    if (!pad || !pad.gain) return;
    try { pad.gain.gain.setTargetAtTime(clamp(v, 0, 1), B.audioCtx.currentTime, 0.6); } catch (e) {}
  }
  function rainTick(dt) {
    if (!B) return;
    var raining = !!window._isRain && B.state === 'playing';
    var fmOff = true;
    try { fmOff = !B.fmPlaying; } catch (e) {}
    if (raining && fmOff && !pad) buildRainPad();
    if (pad) setPadTarget(raining && fmOff && !muted() ? 0.021 : 0);
    if (raining && !muted()) {
      thunderT -= dt;
      if (thunderT <= 0) { thunderT = 9 + Math.random() * 9; thunder(); }
    } else if (!raining) thunderT = 6;
  }

  /* ---------- ৪. জয়: ঢোল/ধামাল + সানাই + crowd roar ---------- */
  function dholHit(ctx, t0, freq, vol) {
    var o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(freq * 2.5, t0);
    o.frequency.exponentialRampToValueAtTime(freq, t0 + 0.055);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.23);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + 0.26);
  }
  function winJingle() {
    if (!B || muted()) return;
    var ctx = ac(); if (!ctx) return;
    var t = ctx.currentTime;
    // ধা ধি না | না ধা ধি | না — classic ধামাল থিম
    var HITS = [[0.00, 110, 0.5], [0.16, 165, 0.4], [0.32, 220, 0.42],
                [0.46, 220, 0.36], [0.68, 110, 0.5], [0.84, 165, 0.42], [1.04, 220, 0.5]];
    HITS.forEach(function (h) { dholHit(ctx, t + h[0], h[1], h[2]); });
    // সানাই lead: D4 → A4
    var sh = ctx.createOscillator(); sh.type = 'sawtooth';
    sh.frequency.setValueAtTime(587.33, t + 0.12);
    sh.frequency.exponentialRampToValueAtTime(880, t + 0.6);
    var shf = ctx.createBiquadFilter(); shf.type = 'bandpass'; shf.frequency.value = 1250; shf.Q.value = 1.6;
    var shg = ctx.createGain();
    shg.gain.setValueAtTime(0.0001, t + 0.12);
    shg.gain.exponentialRampToValueAtTime(0.11, t + 0.2);
    shg.gain.setValueAtTime(0.11, t + 0.85);
    shg.gain.exponentialRampToValueAtTime(0.001, t + 1.15);
    sh.connect(shf); shf.connect(shg); shg.connect(ctx.destination);
    sh.start(t + 0.12); sh.stop(t + 1.2);
    // crowd roar — swell then fade
    var roar = noiseSrc(ctx, 1.7, 1.6);
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(280, t);
    bp.frequency.exponentialRampToValueAtTime(1250, t + 0.45);
    bp.frequency.exponentialRampToValueAtTime(240, t + 1.7);
    var rg = ctx.createGain();
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(0.3, t + 0.16);
    rg.gain.setValueAtTime(0.3, t + 0.7);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 1.7);
    roar.connect(bp); bp.connect(rg); rg.connect(ctx.destination);
    roar.start(t);
  }

  /* ---------- ৫. ভূমিধ্বস সিরেন + হেলপার বাংলা ভয়েস ---------- */
  var lastAlert = -99;
  function alertTick(dt) {
    if (!B || B.state !== 'playing' || muted()) return;
    var warn = document.getElementById('bbx-landslide-warn');
    if (!warn || warn.style.display === 'none') return;
    var now = performance.now() * 0.001;
    if (now - lastAlert < 7) return;
    lastAlert = now;
    var ctx = ac();
    if (ctx) {
      var t = ctx.currentTime;
      for (var i = 0; i < 3; i++) {
        [740, 616].forEach(function (f, k) {
          var t0 = t + i * 0.34 + k * 0.17;
          var o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f;
          var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1050; bp.Q.value = 2.2;
          var g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
          g.gain.setValueAtTime(0.16, t0 + 0.12);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
          o.connect(bp); bp.connect(g); g.connect(ctx.destination);
          o.start(t0); o.stop(t0 + 0.17);
        });
      }
    }
    try { if (B.helperSay) B.helperSay('ভেঙে পড়ছে পাহাড়! সাবধান ওস্তাদ!'); } catch (e) {}
    if (B.toast) B.toast('🔊 হেলপার: "ভেঙে পড়ছে পাহাড়! সাবধান ওস্তাদ!"');
  }

  /* ---------- boot ---------- */
  function init() {
    reg(rainTick);
    reg(alertTick);
    // জয় জিঙ্গেল — chain-aware
    window.__bbxRunEnd = (function (prev) {
      return function (win, msg) {
        try { if (win) winJingle(); } catch (e) { console.warn('phase-c win jingle failed:', e); }
        if (prev) prev(win, msg);
      };
    })(window.__bbxRunEnd);
    // FM চালু/প্যানেল খুললে — Station ID
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t.closest('#fm-play')) {
        // toggle আগে চলবে; fmPlaying false হলে এটা স্টার্ট ক্লিক
        var starting = true;
        try { starting = !B.fmPlaying; } catch (err) {}
        if (starting) stationID();
        return;
      }
      if (t.closest('#btn-radio')) stationID();
    }, true);
    console.log('Phase C loaded: BD audio identity (ডুডু-ডান, FM ID, বর্ষার আকাশ, ঢোল-ধামাল)');
  }

  window.BBXAudioC = {
    rivalHorn: rivalHorn,
    stationID: stationID,
    win: winJingle,
    thunder: thunder
  };
})();
