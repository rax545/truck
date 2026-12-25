/* ============================================================
   বান্দরবান এক্সপ্রেস — SOUND v2
   3-layer engine (combustion base in game + intake square +
   turbo whistle/noise) · turbo spool & wastegate chirp ·
   gear clunk · reverse beep · brake squeal · skid by lateral
   slip · enhanced truck horn · rain patter · wind rush by
   speed · river & jungle ambience · FM ducking when the
   helper speaks · UI jingles.
   Hooks into window.BBX from the base game; never throws.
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

  var ctx = null, master = null, ready = false;
  var N = {};            // nodes
  var spool = 0, prevBoost = false, prevTh = false;
  var skidGainV = 0, squealPhase = 0;
  var beepT = 0, chirpT = 2, cricketT = 1;
  var duckFactor = 1;
  var prevPos = null, slip = 0;
  var riverZs = [];

  function noiseBuffer(c) {
    var len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function loopNoise(c, buf, type, freq, q) {
    var src = c.createBufferSource(); src.buffer = buf; src.loop = true;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;
    var f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7;
    var g = c.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
    return { src: src, f: f, g: g };
  }

  function buildAudio() {
    ctx = B.audioCtx;
    if (!ctx || ready) return;
    try {
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      var buf = noiseBuffer(ctx);

      // --- Layer 2: intake honk (square, detuned, follows engine pitch)
      N.l2Osc = ctx.createOscillator(); N.l2Osc.type = 'square';
      N.l2Filt = ctx.createBiquadFilter(); N.l2Filt.type = 'bandpass'; N.l2Filt.frequency.value = 900; N.l2Filt.Q.value = 1.1;
      N.l2Gain = ctx.createGain(); N.l2Gain.gain.value = 0;
      N.l2Osc.connect(N.l2Filt); N.l2Filt.connect(N.l2Gain); N.l2Gain.connect(master);
      N.l2Osc.start();

      // --- Layer 3: turbo whistle (sine) + spool noise (bandpass)
      N.tWhistle = ctx.createOscillator(); N.tWhistle.type = 'sine';
      N.tWhistleG = ctx.createGain(); N.tWhistleG.gain.value = 0;
      N.tWhistle.connect(N.tWhistleG); N.tWhistleG.connect(master); N.tWhistle.start();
      N.tNoise = loopNoise(ctx, buf, 'bandpass', 1500, 5);
      N.tNoise.f.frequency.value = 1300;

      // --- Wind rush (speed) ---
      N.wind = loopNoise(ctx, buf, 'bandpass', 520, 0.55);
      // --- Rain patter ---
      N.rain = loopNoise(ctx, buf, 'highpass', 1900, 0.5);
      // --- Skid (lateral slip) ---
      N.skid = loopNoise(ctx, buf, 'bandpass', 980, 1.4);
      // --- River flow ---
      N.river = loopNoise(ctx, buf, 'lowpass', 430, 0.4);

      // --- Brake squeal voice ---
      N.squeal = ctx.createOscillator(); N.squeal.type = 'sine'; N.squeal.frequency.value = 2300;
      N.squeal2 = ctx.createOscillator(); N.squeal2.type = 'triangle'; N.squeal2.frequency.value = 3450;
      N.squealG = ctx.createGain(); N.squealG.gain.value = 0;
      N.squeal.connect(N.squealG); N.squeal2.connect(N.squealG); N.squealG.connect(master);
      N.squeal.start(); N.squeal2.start();

      ready = true;
    } catch (e) { /* audio optional */ }
  }

  function refreshRivers() {
    riverZs = [];
    try {
      var rs = window._rivers || [];
      var v = new THREE.Vector3();
      for (var i = 0; i < rs.length; i++) {
        if (rs[i].mesh) { rs[i].mesh.getWorldPosition(v); riverZs.push(v.z); }
      }
    } catch (e) {}
    if (!riverZs.length) riverZs = [165, 365, 545];
  }

  // ---------- one-shots ----------
  function oneShotNoise(dur, type, f0, f1, vol, q) {
    if (!ready || !ctx) return;
    var t = ctx.currentTime, len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q || 0.8;
    f.frequency.setValueAtTime(f0, t);
    if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(f1, 40), t + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(master); src.start(t);
  }
  function gearClunk(dir) {
    if (!ready) return;
    oneShotNoise(0.09, 'lowpass', dir > 0 ? 340 : 260, 90, 0.5);
    tone(dir > 0 ? 140 : 100, dir > 0 ? 62 : 48, 0.1, 'square', 0.16);
  }
  function tone(f0, f1, dur, type, vol, delay) {
    if (!ready || !ctx) return;
    var t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
  }
  function wastegateChirp() {
    tone(2600, 850, 0.2, 'sine', 0.055);
    oneShotNoise(0.16, 'bandpass', 2400, 900, 0.1, 2.5);
  }
  function reverseBeep() { tone(950, 950, 0.13, 'sine', 0.1); }

  // BD-style "ডুডু-ডান" truck horn — two quick toots + one long, A3+C#4 (minor 3rd)
  function v2Horn() {
    try { B.initAudio(); } catch (e) {}
    if (!ctx) { buildAudio(); }
    if (!ready || !ctx || B.isMuted) { if (!B.isMuted) try { B.playHorn(); } catch (e) {} return; }
    var t = ctx.currentTime;
    var out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1050, t);
    lp.Q.value = 1.4;
    out.connect(lp); lp.connect(master);
    // A3 (220) + C#4 (277.18) — classic BD truck-horn minor third, each twice-staccato then long
    [220.0, 277.18].forEach(function (fr) {
      [[0, 0.22], [0.32, 0.22], [0.64, 0.78]].forEach(function (seg) {
        var start = seg[0], dur = seg[1];
        var o = ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(fr, t + start);
        o.frequency.linearRampToValueAtTime(fr * 0.988, t + start + dur);
        var g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t + start);
        g.gain.exponentialRampToValueAtTime(0.27, t + start + 0.035);
        g.gain.setValueAtTime(0.27, t + start + dur - 0.06);
        g.gain.exponentialRampToValueAtTime(0.001, t + start + dur);
        o.connect(g); g.connect(out);
        o.start(t + start); o.stop(t + start + dur + 0.05);
      });
    });
    // metallic overtone ping on the long tail
    var ping = ctx.createOscillator(); ping.type = 'square'; ping.frequency.value = 554.37;
    var pg = ctx.createGain(); pg.gain.setValueAtTime(0.05, t + 0.64); pg.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
    ping.connect(pg); pg.connect(out); ping.start(t + 0.64); ping.stop(t + 1.36);
  }

  function uiJingle(kind) {
    if (!ready) return;
    if (kind === 'start') { tone(523, 523, 0.12, 'triangle', 0.12); tone(659, 659, 0.12, 'triangle', 0.12, 0.07); tone(784, 784, 0.2, 'triangle', 0.14, 0.14); }
    else if (kind === 'click') tone(1180, 760, 0.06, 'sine', 0.045);
    else if (kind === 'win') { tone(659, 659, 0.12, 'sine', 0.12); tone(880, 880, 0.12, 'sine', 0.12, 0.08); tone(1318, 1318, 0.22, 'sine', 0.13, 0.16); }
  }

  function birdChirpSoft() {
    if (!ready || B.isMuted) return;
    var b = 1900 + Math.random() * 900, n = 2 + (Math.random() * 2 | 0);
    for (var i = 0; i < n; i++) {
      (function (k) {
        setTimeout(function () { tone(b, b * 1.35, 0.09, 'sine', 0.028); }, k * 110);
      })(i);
    }
  }
  function cricketPulse() {
    if (!ready || B.isMuted) return;
    var n = 3 + (Math.random() * 3 | 0);
    for (var i = 0; i < n; i++) {
      (function (k) { setTimeout(function () { tone(4300, 4300, 0.045, 'sine', 0.016); }, k * 70); })(i);
    }
  }

  // ---------- per-frame ----------
  function lateralSlip(dt) {
    var t = B.truck;
    if (!prevPos) { prevPos = t.pos.clone(); return 0; }
    if (dt <= 0) return slip;
    var vx = (t.pos.x - prevPos.x) / dt, vz = (t.pos.z - prevPos.z) / dt;
    prevPos.copy(t.pos);
    var lx = Math.cos(t.yaw), lz = -Math.sin(t.yaw);       // lateral axis
    var s = vx * lx + vz * lz;
    slip += (s - slip) * Math.min(1, dt * 10);
    return slip;
  }

  function setG(g, v, tc) {
    if (!g || !ctx) return;
    g.gain.setTargetAtTime(clamp(v, 0, 1), ctx.currentTime, tc || 0.09);
  }

  function duckFM(dt) {
    var speaking = false;
    try { speaking = !!B.helperSpeaking || (window.speechSynthesis && speechSynthesis.speaking); } catch (e) {}
    var target = speaking ? 0.2 : 1;
    duckFactor += (target - duckFactor) * Math.min(1, dt * 7);
    try {
      var base = parseFloat((document.getElementById('fm-vol') || {}).value || '0.75');
      if (B.radioGainNode && ctx) B.radioGainNode.gain.setTargetAtTime(base * duckFactor, ctx.currentTime, 0.05);
      if (B.fmPlaying && B.fmAudio) B.fmAudio.volume = clamp(base * duckFactor, 0, 1);
    } catch (e) {}
  }

  function tick(dt) {
    if (!B) return;
    if (!ready) { buildAudio(); if (!ready) return; }
    if (ctx && ctx.state === 'suspended' && B.state === 'playing') { try { ctx.resume(); } catch (e) {} }
    var t = B.truck, inp = B.input || {};
    var playing = B.state === 'playing';
    var muted = !!B.isMuted;
    var active = playing && !muted;
    var now = ctx.currentTime;

    var s = lateralSlip(dt);
    var speedAbs = Math.abs(t.speed), kmh = speedAbs * 3.6;
    var th = playing && inp.gas, bst = playing && inp.gas && inp.boost;

    // --- turbo spool dynamics ---
    var spoolTarget = (!active || speedAbs < 0.8) ? 0 : (bst ? 1 : (th ? 0.5 : 0));
    spool += (spoolTarget - spool) * Math.min(1, dt * (spoolTarget > spool ? 2.2 : 3.2));
    if (prevBoost && !bst && spool > 0.45 && prevTh) wastegateChirp();
    prevBoost = bst; prevTh = th;
    if (N.tWhistle) {
      N.tWhistle.frequency.setTargetAtTime(680 + spool * 1750, now, 0.08);
      setG(N.tWhistleG, active ? spool * 0.028 : 0, 0.08);
      N.tNoise.f.frequency.setTargetAtTime(1000 + spool * 1900 + speedAbs * 18, now, 0.1);
      setG(N.tNoise.g, active ? spool * 0.075 : 0, 0.1);
    }
    // --- layer 2 intake follows base engine ---
    if (N.l2Osc && B.engineOsc) {
      var ef = 0; try { ef = B.engineOsc.frequency.value || 0; } catch (e) {}
      N.l2Osc.frequency.setTargetAtTime(Math.max(30, ef * 1.498), now, 0.06);
      N.l2Filt.frequency.setTargetAtTime(500 + ef * 4.5, now, 0.08);
      setG(N.l2Gain, active ? 0.02 + (th ? 0.035 : 0) + (bst ? 0.03 : 0) : 0, 0.08);
    }
    // --- wind rush by speed ---
    if (N.wind) {
      N.wind.f.frequency.setTargetAtTime(380 + kmh * 6.5, now, 0.15);
      setG(N.wind.g, active ? clamp((kmh - 18) / 220, 0, 1) * 0.2 : 0, 0.18);
    }
    // --- rain patter ---
    var raining = !!window._isRain;
    if (N.rain) setG(N.rain.g, active && raining ? 0.05 : 0, 0.4);
    // --- skid by lateral slip ---
    skidGainV = active ? clamp((Math.abs(s) - 1.1) / 4.2, 0, 1) * 0.15 : 0;
    if (N.skid) { N.skid.f.frequency.setTargetAtTime(820 + Math.abs(s) * 60, now, 0.08); setG(N.skid.g, skidGainV, 0.05); }
    // --- river ambience near bridges ---
    if (N.river) {
      var rd = 1e9;
      for (var i = 0; i < riverZs.length; i++) rd = Math.min(rd, Math.abs(t.pos.z - riverZs[i]));
      setG(N.river.g, active ? clamp(1 - rd / 55, 0, 1) * 0.11 : 0, 0.3);
    }
    // --- brake squeal ---
    var squealing = active && inp.brake && speedAbs > 4 && t.az < -2.2;
    if (N.squeal) {
      squealPhase += dt * 9;
      var wob = Math.sin(squealPhase) * 160;
      N.squeal.frequency.setTargetAtTime(2250 + wob, now, 0.03);
      N.squeal2.frequency.setTargetAtTime(3380 + wob * 1.4, now, 0.03);
      setG(N.squealG, squealing ? 0.028 + Math.abs(Math.sin(squealPhase * 0.7)) * 0.016 : 0, 0.04);
    }
    // --- reverse beep ---
    if (active && t.speed < -0.4) {
      beepT += dt;
      if (beepT > 0.85) { beepT = 0; reverseBeep(); }
    } else beepT = 0.6;
    // --- jungle / night ambience scheduling ---
    if (active) {
      var night = (window._nightF || 0) > 0.5;
      chirpT -= dt; cricketT -= dt;
      if (!night && chirpT <= 0) { chirpT = 3.5 + Math.random() * 4; birdChirpSoft(); }
      if (night && cricketT <= 0) { cricketT = 1.2 + Math.random() * 2.2; cricketPulse(); }
    }
    duckFM(dt);
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, now, 0.06);
  }

  function init() {
    reg(tick);
    window.__gearHook = function (dir) {
      buildAudio();
      if (!ready || B.isMuted || B.state !== 'playing') return;
      gearClunk(dir);
    };
    window.__bbxRunStart = function () { refreshRivers(); prevPos = null; buildAudio(); };
    window.__bbxRunEnd = function (win) {
      if (win) uiJingle('win');
      if (riverZs.length === 0) refreshRivers();
    };
    // Enhanced horn: capture so the base horn doesn't double-play
    document.addEventListener('keydown', function (e) {
      if (e.code === 'KeyH') { e.stopPropagation(); e.stopImmediatePropagation(); buildAudio(); v2Horn(); }
    }, true);
    // parent-level capture so the base horn handler (registered earlier on the button) never fires
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('#btn-horn') : null;
      if (el) { e.stopPropagation(); e.stopImmediatePropagation(); buildAudio(); v2Horn(); }
    }, true);
    // UI jingles
    document.addEventListener('pointerdown', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('.touch-btn') : null;
      if (el) { buildAudio(); uiJingle('click'); }
    }, true);
    var bs = document.getElementById('btn-start');
    if (bs) bs.addEventListener('click', function () { buildAudio(); uiJingle('start'); }, true);
    var bt = document.getElementById('btn-timerace');
    if (bt) bt.addEventListener('click', function () { buildAudio(); uiJingle('start'); }, true);
    refreshRivers();
  }

  window.BBXSound2 = { horn: v2Horn, get ready() { return ready; } };
})();
