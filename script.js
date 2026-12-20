(function () {
  'use strict';

  /* =======================================================
     НАСТРОЙКИ КАНИКУЛ (меняйте под себя)
     Месяцы: 0 = январь, 11 = декабрь
     startDay — первый день каникул
     endDay   — ПОСЛЕДНИЙ день каникул (включительно)
     ======================================================= */
  const HOLIDAYS = {
    startMonth: 11, startDay: 29,   // 29 декабря — начало каникул
    endMonth:   0,  endDay:   11    // 11 января  — последний день каникул
  };

  /* ======================= УТИЛИТЫ ======================= */
  const pad = (n, len = 2) => String(n).padStart(len, '0');

  const fmtDate = (d) =>
    d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

  /* Ближайший Новый год (1 января строго в будущем) */
  function getNewYear(now) {
    let y = now.getFullYear();
    let d = new Date(y, 0, 1, 0, 0, 0, 0);
    if (now >= d) {
      y++;
      d = new Date(y, 0, 1, 0, 0, 0, 0);
    }
    return d;
  }

  /* Текущий или ближайший период каникул.
     end — момент, когда каникулы заканчиваются: 00:00 следующего
     дня после последнего дня каникул (т.е. 12 января). */
  function getHolidays(now) {
    const y = now.getFullYear();

    for (let yy = y; yy >= y - 1; yy--) {
      const start = new Date(yy, HOLIDAYS.startMonth, HOLIDAYS.startDay, 0, 0, 0, 0);
      const end   = new Date(yy + 1, HOLIDAYS.endMonth, HOLIDAYS.endDay + 1, 0, 0, 0, 0);
      if (now >= start && now < end) return { start, end, active: true };
    }

    // каникулы ещё не начались — берём ближайшие
    let yy = y;
    let start = new Date(yy, HOLIDAYS.startMonth, HOLIDAYS.startDay, 0, 0, 0, 0);
    if (now >= start) {
      start = new Date(yy + 1, HOLIDAYS.startMonth, HOLIDAYS.startDay, 0, 0, 0, 0);
    }
    const end = new Date(start.getFullYear() + 1, HOLIDAYS.endMonth, HOLIDAYS.endDay + 1, 0, 0, 0, 0);
    return { start, end, active: false };
  }

  /* Разница между датами */
  function diff(target, now) {
    let ms = target - now;
    if (ms < 0) ms = 0;
    const s = Math.floor(ms / 1000);
    return {
      ms,
      days:    Math.floor(s / 86400),
      hours:   Math.floor((s % 86400) / 3600),
      minutes: Math.floor((s % 3600) / 60),
      seconds: s % 60
    };
  }

  /* ==================== ТАЙМЕРЫ (DOM) ==================== */
  function createTimer(el) {
    const units = [
      ['d', 'дней'],
      ['h', 'часов'],
      ['m', 'минут'],
      ['s', 'секунд']
    ];
    const refs = {};
    el.innerHTML = '';
    units.forEach(([key, label]) => {
      const unit = document.createElement('div');
      unit.className = 'unit';

      const num = document.createElement('div');
      num.className = 'num';
      num.textContent = '00';

      const lbl = document.createElement('div');
      lbl.className = 'lbl';
      lbl.textContent = label;

      unit.append(num, lbl);
      el.append(unit);
      refs[key] = num;
    });
    return refs;
  }

  function updateTimer(refs, d) {
    refs.d.textContent = pad(d.days);
    refs.h.textContent = pad(d.hours);
    refs.m.textContent = pad(d.minutes);
    refs.s.textContent = pad(d.seconds);
  }

  const nyYearEl  = document.getElementById('ny-year');
  const nyRefs    = createTimer(document.getElementById('ny-timer'));
  const hsRefs    = createTimer(document.getElementById('hs-timer'));
  const heRefs    = createTimer(document.getElementById('he-timer'));

  const hsDateEl   = document.getElementById('hs-date');
  const heDateEl   = document.getElementById('he-date');
  const hsStatusEl = document.getElementById('hs-status');
  const heStatusEl = document.getElementById('he-status');
  const hsCardEl   = document.getElementById('hs-card');
  const heCardEl   = document.getElementById('he-card');

  /* ==================== ОСНОВНОЙ ТИК ==================== */
  let lastNewYearMs = Infinity;

  function tick() {
    const now = new Date();

    // --- Новый год ---
    const newYear = getNewYear(now);
    const dNy = diff(newYear, now);
    updateTimer(nyRefs, dNy);
    nyYearEl.textContent = newYear.getFullYear();

    // --- Каникулы ---
    const hol = getHolidays(now);
    const dHs = diff(hol.start, now);
    const dHe = diff(hol.end, now);

    updateTimer(hsRefs, dHs);
    updateTimer(heRefs, dHe);

    hsDateEl.textContent = fmtDate(hol.start);
    heDateEl.textContent = fmtDate(new Date(hol.end.getTime() - 1));

    hsCardEl.classList.toggle('active', hol.active);
    heCardEl.classList.toggle('active', hol.active);

    hsStatusEl.textContent = hol.active
      ? '🎉 Каникулы уже идут!'
      : '⏳ Осталось дождаться';

    heStatusEl.textContent = hol.active
      ? '🎄 Успей насладиться!'
      : '📅 Потом снова в школу';

    // --- Заголовок вкладки ---
    const title = dNy.days > 0
      ? `${dNy.days} д ${pad(dNy.hours)}:${pad(dNy.minutes)}:${pad(dNy.seconds)}`
      : `${pad(dNy.hours)}:${pad(dNy.minutes)}:${pad(dNy.seconds)}`;

    document.title = `🎄 ${title} до Нового года`;

    // --- Салют прямо в Новый год ---
    if (dNy.ms < 10000 && dNy.ms > 0 && Math.random() < 0.35) {
      launchRocket();
    }
    if (dNy.ms === 0 && lastNewYearMs > 0) {
      for (let i = 0; i < 10; i++) setTimeout(launchRocket, i * 120);
    }
    lastNewYearMs = dNy.ms;
  }

  tick();
  setInterval(tick, 1000);

  /* ========================= СНЕГ ========================= */
  const snowCanvas = document.getElementById('snow');
  const sctx = snowCanvas.getContext('2d');
  let SW = 0, SH = 0, flakes = [];

  function makeFlake(initial) {
    const r = 1 + Math.random() * 2.6;
    return {
      x: Math.random() * SW,
      y: initial ? Math.random() * SH : -12,
      r,
      speed: 0.4 + Math.random() * 1.3 + r * 0.15,
      drift: (Math.random() - 0.5) * 0.5,
      phase: Math.random() * Math.PI * 2,
      sway: 0.3 + Math.random() * 0.9,
      alpha: 0.35 + Math.random() * 0.55
    };
  }

  function resizeSnow() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    SW = window.innerWidth;
    SH = window.innerHeight;
    snowCanvas.width  = Math.floor(SW * dpr);
    snowCanvas.height = Math.floor(SH * dpr);
    snowCanvas.style.width  = SW + 'px';
    snowCanvas.style.height = SH + 'px';
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.max(60, Math.round((SW * SH) / 15000));
    flakes = [];
    for (let i = 0; i < count; i++) flakes.push(makeFlake(true));
  }

  function drawSnow(dt) {
    sctx.clearRect(0, 0, SW, SH);

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];

      f.phase += 0.012 * dt;
      f.y += f.speed * dt;
      f.x += (f.drift + Math.sin(f.phase) * f.sway * 0.45) * dt;

      if (f.y > SH + 12) { flakes[i] = makeFlake(false); continue; }
      if (f.x > SW + 12)  f.x = -12;
      if (f.x < -12)      f.x = SW + 12;

      sctx.beginPath();
      sctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sctx.fillStyle = 'rgba(255,255,255,' + f.alpha + ')';
      sctx.fill();
    }
  }

  /* ======================= САЛЮТЫ ======================= */
  const fwCanvas = document.getElementById('fireworks');
  const fctx = fwCanvas.getContext('2d');
  let FW = 0, FH = 0;

  const rockets = [];
  const sparks  = [];

  const PALETTE = ['#ff5e5e', '#ffd166', '#7bffb2', '#66d9ff', '#c77dff', '#ff8ad8', '#ffffff'];

  const randColor = () => PALETTE[(Math.random() * PALETTE.length) | 0];

  function resizeFw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    FW = window.innerWidth;
    FH = window.innerHeight;
    fwCanvas.width  = Math.floor(FW * dpr);
    fwCanvas.height = Math.floor(FH * dpr);
    fwCanvas.style.width  = FW + 'px';
    fwCanvas.style.height = FH + 'px';
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function launchRocket() {
    const x = FW * (0.10 + Math.random() * 0.80);
    const targetY = FH * (0.08 + Math.random() * 0.34);
    rockets.push({
      x,
      y: FH + 10,
      vx: (Math.random() - 0.5) * 0.9,
      vy: -(7 + Math.random() * 2.6),
      targetY,
      color: randColor()
    });
  }

  function explode(x, y, color) {
    const n = 55 + ((Math.random() * 45) | 0);
    for (let i = 0; i < n; i++) {
      const a  = Math.random() * Math.PI * 2;
      const sp = Math.random() * 3.4 + 0.5;
      sparks.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        color: Math.random() < 0.22 ? '#ffffff' : color,
        life: 1,
        decay: 0.008 + Math.random() * 0.013,
        size: 1 + Math.random() * 1.6
      });
    }
  }

  function drawFireworks(dt) {
    fctx.globalCompositeOperation = 'destination-out';
    fctx.fillStyle = 'rgba(0,0,0,0.16)';
    fctx.fillRect(0, 0, FW, FH);

    fctx.globalCompositeOperation = 'lighter';

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      r.vy += 0.055 * dt;

      fctx.beginPath();
      fctx.arc(r.x, r.y, 2, 0, Math.PI * 2);
      fctx.fillStyle = r.color;
      fctx.fill();

      if (r.y <= r.targetY || r.vy >= -0.6) {
        explode(r.x, r.y, r.color);
        rockets.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 0.05 * dt;
      s.vx *= Math.pow(0.985, dt);
      s.vy *= Math.pow(0.985, dt);
      s.life -= s.decay * dt;

      if (s.life <= 0) { sparks.splice(i, 1); continue; }

      fctx.globalAlpha = Math.max(s.life, 0);
      fctx.beginPath();
      fctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      fctx.fillStyle = s.color;
      fctx.fill();
    }

    fctx.globalAlpha = 1;
    fctx.globalCompositeOperation = 'source-over';
  }

  /* ==================== ОБЩИЙ ЦИКЛ ==================== */
  let lastTime = performance.now();

  function loop(now) {
    let dt = (now - lastTime) / 16.667;
    lastTime = now;
    dt = Math.min(Math.max(dt, 0.2), 3);

    drawSnow(dt);
    drawFireworks(dt);

    requestAnimationFrame(loop);
  }

  /* ==================== АВТОЗАПУСК САЛЮТОВ ==================== */
  function scheduleFireworks() {
    const delay = 700 + Math.random() * 1600;
    setTimeout(() => {
      if (document.visibilityState === 'visible') {
        launchRocket();
        if (Math.random() < 0.4) {
          setTimeout(launchRocket, 180 + Math.random() * 450);
        }
      }
      scheduleFireworks();
    }, delay);
  }

  /* ==================== СТАРТ ==================== */
  function onResize() {
    resizeSnow();
    resizeFw();
  }

  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) lastTime = performance.now();
  });

  onResize();
  requestAnimationFrame(loop);
  scheduleFireworks();

  setTimeout(() => { launchRocket(); }, 500);
  setTimeout(() => { launchRocket(); }, 1100);
})();