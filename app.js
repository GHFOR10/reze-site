/* ===========================================================
   رزه — موتور صحنه: ذرات، ورود، بوس، قلب و جرقه
   =========================================================== */
(function () {
  'use strict';

  var body = document.body;
  var fx = document.getElementById('fx');
  var ambient = document.getElementById('ambient');
  var canvas = document.getElementById('particles');
  var replayBtn = document.getElementById('replay');
  var soundBtn = document.getElementById('sound');

  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(reduceMQ && reduceMQ.matches);

  var soundOn = false;
  var audioCtx = null;
  var timers = [];
  var busy = false;

  var HEART_D = 'M16 29.6S1.3 20.2 1.3 10.8C1.3 5.7 5.3 1.6 10.2 1.6c3.2 0 5.4 1.8 6.1 3.5.7-1.7 2.9-3.5 6.1-3.5 4.9 0 8.9 4.1 8.9 9.2 0 9.4-14.7 18.8-14.7 18.8z';
  var HEART_COLORS = ['#ff3f74', '#ff5f92', '#ff2d5e', '#ff7aa8', '#e01b57'];

  /* ---------------- helpers ---------------- */
  function later(fn, ms) {
    var id = window.setTimeout(fn, ms);
    timers.push(id);
    return id;
  }
  function clearTimers() {
    for (var i = 0; i < timers.length; i++) window.clearTimeout(timers[i]);
    timers = [];
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function vw() { return window.innerWidth || 320; }
  function vh() { return window.innerHeight || 640; }

  function heartMarkup(color, opacity) {
    return '<svg viewBox="0 0 32 31" aria-hidden="true"><path d="' + HEART_D +
      '" fill="' + color + '" stroke="rgba(255,220,236,' + (opacity || 0.8) + ')" stroke-width="0.7"/></svg>';
  }

  /* ---------------- صدا (پیش‌فرض خاموش) ---------------- */
  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended' && audioCtx.resume) {
      audioCtx.resume();
    }
    return audioCtx;
  }

  function kissSound() {
    var ctx = ensureAudio();
    if (!ctx) return;
    var t = ctx.currentTime + 0.02;

    // «ماااچ»: سوییپ فرکانس پایین‌رونده
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, t);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(230, t + 0.17);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.16, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.34);

    // جرقهٔ صوتی کوتاه بعد از بوس
    var o2 = ctx.createOscillator();
    var g2 = ctx.createGain();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(1180, t + 0.16);
    o2.frequency.exponentialRampToValueAtTime(1760, t + 0.32);
    g2.gain.setValueAtTime(0.0001, t + 0.16);
    g2.gain.linearRampToValueAtTime(0.05, t + 0.2);
    g2.gain.exponentialRampToValueAtTime(0.0006, t + 0.5);
    o2.connect(g2);
    g2.connect(ctx.destination);
    o2.start(t + 0.16);
    o2.stop(t + 0.52);
  }

  /* ---------------- موتور ذرات روی canvas ---------------- */
  var pctx = (canvas && canvas.getContext) ? canvas.getContext('2d') : null;
  var W = 0, H = 0, dpr = 1;
  var parts = [];
  var sprite = null;
  var rafId = 0;
  var lastT = 0;

  function makeSprite() {
    var size = 64;
    var c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    var g = c.getContext('2d');
    if (!g) return null;
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.32, 'rgba(255,190,230,0.72)');
    grad.addColorStop(0.62, 'rgba(214,130,255,0.28)');
    grad.addColorStop(1, 'rgba(180,90,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  }

  function newParticle(anywhere) {
    return {
      x: Math.random() * W,
      y: anywhere ? Math.random() * H : H + 24,
      r: rnd(1.4, 5.6),
      vx: rnd(-0.09, 0.09),
      vy: rnd(-0.055, -0.016),
      a: rnd(0.16, 0.62),
      ph: Math.random() * Math.PI * 2,
      sp: rnd(0.0009, 0.0026)
    };
  }

  function buildParticles() {
    parts = [];
    if (!pctx || reduced) return;
    var target = Math.round((W * H) / 21000);
    var n = Math.max(16, Math.min(58, target));
    for (var i = 0; i < n; i++) parts.push(newParticle(true));
  }

  function sizeCanvas() {
    if (!pctx) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || vw();
    H = canvas.clientHeight || vh();
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildParticles();
  }

  function frame(t) {
    rafId = 0;
    if (!pctx) return;
    if (!lastT) lastT = t;
    var dt = Math.min(60, t - lastT);
    lastT = t;

    pctx.clearRect(0, 0, W, H);
    pctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.x += p.vx * dt * 0.06;
      p.y += p.vy * dt * 0.06;
      p.ph += p.sp * dt * 0.06;
      if (p.y < -40 || p.x < -50 || p.x > W + 50) { parts[i] = newParticle(false); continue; }
      var tw = 0.55 + 0.45 * Math.sin(p.ph);
      var size = p.r * 6;
      pctx.globalAlpha = Math.max(0, Math.min(1, p.a * tw));
      if (sprite) pctx.drawImage(sprite, p.x - size / 2, p.y - size / 2, size, size);
    }
    pctx.globalAlpha = 1;
    pctx.globalCompositeOperation = 'source-over';
    rafId = window.requestAnimationFrame(frame);
  }

  function startParticles() {
    if (!pctx || reduced) return;
    if (!sprite) sprite = makeSprite();
    sizeCanvas();
    if (!rafId) rafId = window.requestAnimationFrame(frame);
  }

  /* ---------------- قلب‌های شناور محیطی ---------------- */
  function buildAmbient() {
    if (!ambient || reduced) return;
    ambient.innerHTML = '';
    for (var i = 0; i < 9; i++) {
      var box = document.createElement('div');
      box.className = 'amb';
      var size = rnd(10, 26);
      box.style.width = size + 'px';
      box.style.height = size + 'px';
      box.style.left = rnd(2, 92) + 'vw';
      box.style.setProperty('--dur', rnd(14, 26).toFixed(1) + 's');
      box.style.setProperty('--delay', (-rnd(0, 22)).toFixed(1) + 's');
      box.style.setProperty('--drift', rnd(-6, 6).toFixed(1) + 'vw');
      box.style.opacity = rnd(0.35, 0.75).toFixed(2);
      box.innerHTML = heartMarkup(pick(HEART_COLORS), 0.55);
      ambient.appendChild(box);
    }
  }

  /* ---------------- مکان دهان ---------------- */
  function mouthPoint() {
    var a = document.querySelector('.kiss-anchor');
    if (a && a.getBoundingClientRect) {
      var r = a.getBoundingClientRect();
      var cx = r.left + r.width / 2;
      var cy = r.top + r.height / 2;
      if (isFinite(cx) && isFinite(cy) && (r.width || r.height)) return { x: cx, y: cy };
    }
    return { x: vw() / 2, y: vh() * 0.42 };
  }

  /* ---------------- افکت‌ها ---------------- */
  function burst(origin) {
    if (!fx || reduced) return;

    var glow = document.createElement('div');
    glow.className = 'kiss-burst';
    glow.style.left = origin.x + 'px';
    glow.style.top = origin.y + 'px';
    glow.style.setProperty('--w', Math.round(Math.min(vw() * 0.55, 240)) + 'px');
    fx.appendChild(glow);
    window.setTimeout(function () { if (glow.parentNode) glow.parentNode.removeChild(glow); }, 1000);

    var ring = document.createElement('div');
    ring.className = 'kiss-ring';
    ring.style.left = origin.x + 'px';
    ring.style.top = origin.y + 'px';
    fx.appendChild(ring);
    window.setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 1300);
  }

  function spawnHearts(count, origin) {
    if (!fx || reduced) return;
    for (var i = 0; i < count; i++) {
      var el = document.createElement('div');
      el.className = 'heart';
      var size = rnd(16, 40);
      var spread = vw() * 0.42;
      el.style.left = origin.x + 'px';
      el.style.top = origin.y + 'px';
      el.style.setProperty('--w', size.toFixed(0) + 'px');
      el.style.setProperty('--dx', rnd(-spread, spread).toFixed(0) + 'px');
      el.style.setProperty('--dy', rnd(-vh() * 0.5, -vh() * 0.1).toFixed(0) + 'px');
      el.style.setProperty('--sc', rnd(1.6, 3.6).toFixed(2));
      el.style.setProperty('--rot', rnd(-45, 45).toFixed(0) + 'deg');
      el.style.setProperty('--dur', rnd(1.4, 2.6).toFixed(2) + 's');
      el.style.setProperty('--delay', rnd(0, 0.4).toFixed(2) + 's');
      el.innerHTML = heartMarkup(pick(HEART_COLORS), 0.85);
      fx.appendChild(el);
      removeLater(el, 3400);
    }
  }

  function spawnSparks(count, origin) {
    if (!fx || reduced) return;
    for (var i = 0; i < count; i++) {
      var el = document.createElement('div');
      el.className = 'spark';
      var ang = rnd(0, Math.PI * 2);
      var dist = rnd(vh() * 0.12, vh() * 0.45);
      var s = rnd(7, 16);
      el.style.left = origin.x + 'px';
      el.style.top = origin.y + 'px';
      el.style.setProperty('--s', s.toFixed(0) + 'px');
      el.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(0) + 'px');
      el.style.setProperty('--dy', (Math.sin(ang) * dist * 0.8 - vh() * 0.1).toFixed(0) + 'px');
      el.style.setProperty('--sc', rnd(0.8, 1.8).toFixed(2));
      el.style.setProperty('--dur', rnd(0.7, 1.3).toFixed(2) + 's');
      el.style.setProperty('--delay', rnd(0, 0.22).toFixed(2) + 's');
      fx.appendChild(el);
      removeLater(el, 1900);
    }
  }

  function removeLater(el, ms) {
    window.setTimeout(function () {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }, ms);
  }

  function staticHearts(origin) {
    if (!fx) return;
    for (var i = 0; i < 7; i++) {
      var el = document.createElement('div');
      el.className = 'heart heart-static';
      var size = 18;
      el.style.left = (origin.x + rnd(-vw() * 0.35, vw() * 0.35)) + 'px';
      el.style.top = (origin.y + rnd(-vh() * 0.32, -vh() * 0.08)) + 'px';
      el.style.setProperty('--w', size + 'px');
      el.innerHTML = heartMarkup(pick(HEART_COLORS), 0.9);
      fx.appendChild(el);
    }
  }

  /* ---------------- سکانس ---------------- */
  function blinkOnce() {
    if (reduced) return;
    body.classList.add('blink');
    later(function () { body.classList.remove('blink'); }, 160);
  }

  function doKiss() {
    body.classList.add('kiss');
    var origin = mouthPoint();
    burst(origin);
    if (soundOn) kissSound();

    if (reduced) {
      staticHearts(origin);
      later(function () { body.classList.remove('kiss'); }, 700);
      return;
    }

    later(function () {
      spawnHearts(13, origin);
      spawnSparks(20, origin);
    }, 90);
    later(function () { spawnHearts(6, mouthPoint()); }, 620);
    later(function () { body.classList.remove('kiss'); }, 850);
  }

  function run(instant) {
    busy = true;
    clearTimers();
    if (fx) fx.innerHTML = '';
    body.classList.remove('kiss', 'done', 'enter');

    // یک فریم صبر می‌کنیم تا کلاس ورود با ترنزیشن اجرا شود
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () { body.classList.add('enter'); });
    });

    if (reduced || instant) {
      later(function () { body.classList.add('enter'); }, 30);
      later(function () { doKiss(); }, 420);
      later(function () { body.classList.add('done'); busy = false; }, 900);
      return;
    }

    startParticles();
    later(blinkOnce, 1700);
    later(doKiss, 2900);
    later(function () { body.classList.add('done'); busy = false; }, 5200);
  }

  /* ---------------- رویدادها ---------------- */
  if (replayBtn) {
    replayBtn.addEventListener('click', function (e) {
      e.preventDefault();
      run(false);
    });
  }

  if (soundBtn) {
    soundBtn.addEventListener('click', function (e) {
      e.preventDefault();
      soundOn = !soundOn;
      soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
      soundBtn.textContent = soundOn ? 'صدا: روشن' : 'صدا: خاموش';
      if (soundOn) {
        ensureAudio();
        kissSound();
      }
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
    } else if (!reduced && parts.length) {
      lastT = 0;
      if (!rafId) rafId = window.requestAnimationFrame(frame);
    }
  });

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      sizeCanvas();
    }, 220);
  });

  if (reduceMQ && reduceMQ.addEventListener) {
    reduceMQ.addEventListener('change', function (ev) {
      reduced = !!ev.matches;
      if (reduced && rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
      if (!reduced) startParticles();
      buildAmbient();
    });
  }

  /* ---------------- شروع ---------------- */
  buildAmbient();
  run(false);
  if (!reduced) startParticles();
})();
