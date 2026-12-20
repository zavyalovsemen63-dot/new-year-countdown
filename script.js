(function () {
  'use strict';

  /* ---------------------------------------------------------
     Настройки каникул: месяцы 0 = январь … 11 = декабрь
     endDay — последний день каникул включительно
     --------------------------------------------------------- */
  const HOLIDAYS = { startMonth: 11, startDay: 29, endMonth: 0, endDay: 11 };

  /* Цитаты меняются каждые 5 минут */
  const QUOTE_SLOT_MS = 5 * 60 * 1000;

  const pad = (n) => String(n).padStart(2, '0');

  /* склонение: 1 день / 2 дня / 5 дней */
  function plural(n, one, few, many) {
    const n10 = n % 10;
    const n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return one;
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
    return many;
  }
  const daysWord = (n) => plural(n, 'день', 'дня', 'дней');

  const fmtShort = (d) =>
    d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const fmtRoman = (d) => d.getDate() + ' ' + ROMAN[d.getMonth()];

  /* ближайшая полночь 1 января */
  function nextNewYear(now) {
    let y = now.getFullYear();
    let d = new Date(y, 0, 1, 0, 0, 0, 0);
    if (now >= d) d = new Date(++y, 0, 1, 0, 0, 0, 0);
    return d;
  }

  /* текущий или ближайший период каникул */
  function holidaysFor(now) {
    const y = now.getFullYear();
    for (let yy = y; yy >= y - 1; yy--) {
      const start = new Date(yy, HOLIDAYS.startMonth, HOLIDAYS.startDay);
      const end = new Date(yy + 1, HOLIDAYS.endMonth, HOLIDAYS.endDay + 1);
      if (now >= start && now < end) return { start, end, active: true };
    }
    let start = new Date(y, HOLIDAYS.startMonth, HOLIDAYS.startDay);
    if (now >= start) start = new Date(y + 1, HOLIDAYS.startMonth, HOLIDAYS.startDay);
    const end = new Date(start.getFullYear() + 1, HOLIDAYS.endMonth, HOLIDAYS.endDay + 1);
    return { start, end, active: false };
  }

  /* Блок каникул живёт только в свой сезон: с 1 декабря по 11 января.
     В межсезонье он прячется, чтобы не висело «до начала · 350 дней». */
  const SEASON_LEAD_DAYS = 28;

  function inSeason(now, h) {
    const openFrom = new Date(h.start.getTime());
    openFrom.setDate(openFrom.getDate() - SEASON_LEAD_DAYS);
    return now >= openFrom && now < h.end;
  }

  function split(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    return {
      ms: Math.max(0, ms),
      days: Math.floor(s / 86400),
      hours: Math.floor((s % 86400) / 3600),
      minutes: Math.floor((s % 3600) / 60),
      seconds: s % 60
    };
  }

  /* ---------------------------------------------------------
     DOM
     --------------------------------------------------------- */
  const el = (id) => document.getElementById(id);

  const nyYear = el('ny-year');
  const yearNum = el('year-num');
  const yearPct = el('year-pct');
  const yearFill = el('year-fill');
  const daysEl = el('days');
  const daysWordEl = el('days-word');
  const hoursEl = el('hours');
  const minEl = el('minutes');
  const secEl = el('seconds');

  const handHour = el('hand-hour');
  const handMinute = el('hand-minute');
  const handSecond = el('hand-second');
  const ticks = el('ticks');

  const startRow = el('row-start');
  const endRow = el('row-end');
  const startDate = el('start-date');
  const endDate = el('end-date');
  const startDays = el('start-days');
  const startWord = el('start-word');
  const endDays = el('end-days');
  const endWord = el('end-word');
  const noteLeft = el('note-left');
  const noteRight = el('note-right');
  const agendaEl = el('agenda');
  const todayEl = el('today');
  const dialCap = el('dial-cap');
  const holRange = el('hol-range');
  const eyebrow = el('eyebrow');
  const footYears = el('foot-years');
  const quoteN = el('quote-n');
  const quoteText = el('quote-text');
  const quoteSrc = el('quote-src');
  const quoteFill = el('quote-fill');
  const quoteBox = document.querySelector('.quote');

  /* циферблат: 60 делений */
  (function buildTicks() {
    const NS = 'http://www.w3.org/2000/svg';
    const cx = 150, cy = 150;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const quarter = i % 15 === 0;
      const major = i % 5 === 0;
      const r1 = 112;
      const r2 = quarter ? 122 : (major ? 120 : 117);
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', (cx + Math.cos(a) * r1).toFixed(2));
      line.setAttribute('y1', (cy + Math.sin(a) * r1).toFixed(2));
      line.setAttribute('x2', (cx + Math.cos(a) * r2).toFixed(2));
      line.setAttribute('y2', (cy + Math.sin(a) * r2).toFixed(2));
      if (quarter) line.setAttribute('class', 'quarter');
      else if (major) line.setAttribute('class', 'major');
      ticks.appendChild(line);
    }
  })();

  /* ---------------------------------------------------------
     Стрелки — обычные, как на настоящих часах: все три идут
     по часовой стрелке. Секундная движется плавно (rAF),
     при reduced-motion — шагом раз в секунду.
     --------------------------------------------------------- */
  function updateHands(now) {
    const mins = now.getMinutes() + now.getSeconds() / 60;
    const hours = (now.getHours() % 12) + mins / 60;
    const secs = now.getSeconds() + now.getMilliseconds() / 1000;

    if (handMinute) handMinute.style.transform = 'rotate(' + (mins * 6) + 'deg)';
    if (handHour) handHour.style.transform = 'rotate(' + (hours * 30) + 'deg)';
    if (handSecond) handSecond.style.transform = 'rotate(' + (secs * 6) + 'deg)';
  }

  /* ---------------------------------------------------------
     Цитаты: одна на 5-минутный слот.
     Индекс берётся как (слот × шаг) mod N, шаг взаимно прост с N,
     поэтому внутри полного круга повторов нет.
     --------------------------------------------------------- */
  const QUOTES = Array.isArray(window.NY_QUOTES) ? window.NY_QUOTES : [];
  const Q_N = QUOTES.length;
  const Q_STRIDE = 2711;
  let lastSlot = -1;

  function quoteAt(slot) {
    if (!Q_N) return null;
    const i = ((slot * Q_STRIDE) % Q_N + Q_N) % Q_N;
    return { i, q: QUOTES[i] };
  }

  function renderQuote(now, force) {
    if (!quoteText || !Q_N) return;
    const slot = Math.floor(now.getTime() / QUOTE_SLOT_MS);
    if (slot === lastSlot && !force) return;
    const first = lastSlot === -1;
    lastSlot = slot;

    const item = quoteAt(slot);
    if (!item) return;

    const apply = () => {
      quoteText.textContent = item.q.t;
      if (quoteSrc) quoteSrc.textContent = item.q.s;
      if (quoteN) quoteN.textContent = String(item.i + 1).padStart(3, '0') + ' / ' + Q_N;
      if (quoteBox) quoteBox.classList.remove('is-fading');
    };

    if (first) {
      apply();
    } else {
      if (quoteBox) quoteBox.classList.add('is-fading');
      setTimeout(apply, 420);
    }

    if (quoteFill) {
      quoteFill.style.transition = 'none';
      quoteFill.style.width = '0%';
      void quoteFill.offsetWidth;
      quoteFill.style.transition = '';
    }
  }

  /* ---------------------------------------------------------
     Тик
     --------------------------------------------------------- */
  function tick() {
    const now = new Date();

    if (todayEl) {
      todayEl.textContent = now.toLocaleDateString('ru-RU', {
        day: 'numeric', month: 'long', weekday: 'short'
      });
    }

    /* --- Новый год --- */
    const ny = nextNewYear(now);
    const d = split(ny - now);

    daysEl.textContent = d.days;
    daysWordEl.textContent = daysWord(d.days);
    hoursEl.textContent = pad(d.hours);
    minEl.textContent = pad(d.minutes);
    secEl.textContent = pad(d.seconds);

    nyYear.textContent = ny.getFullYear();
    if (eyebrow) eyebrow.textContent = 'до полуночи · ' + fmtRoman(new Date(ny.getTime() - 864e5));
    if (footYears) footYears.textContent = (ny.getFullYear() - 1) + ' → ' + ny.getFullYear();
    if (dialCap) dialCap.textContent = 'до ' + fmtRoman(ny) + ' · 00:00';

    updateHands(now);

    /* --- прогресс года --- */
    const yStart = new Date(now.getFullYear(), 0, 1);
    const yEnd = new Date(now.getFullYear() + 1, 0, 1);
    const pct = ((now - yStart) / (yEnd - yStart)) * 100;
    yearNum.textContent = now.getFullYear();
    yearPct.textContent = Math.floor(pct) + ' %';
    yearFill.style.width = pct.toFixed(2) + '%';

    /* --- каникулы --- */
    const h = holidaysFor(now);
    const season = inSeason(now, h);
    const untilStart = split(h.start - now);
    const untilEnd = split(h.end - now);

    if (agendaEl) agendaEl.classList.toggle('is-off', !season);

    startDate.textContent = fmtShort(h.start);
    endDate.textContent = fmtShort(new Date(h.end.getTime() - 1));
    if (holRange) holRange.textContent = fmtRoman(h.start) + ' — ' + fmtRoman(new Date(h.end.getTime() - 1));

    if (h.active) {
      const dayNum = Math.floor((now - h.start) / 864e5) + 1;
      startDays.textContent = dayNum;
      startWord.textContent = 'день идёт';
    } else {
      startDays.textContent = untilStart.days;
      startWord.textContent = daysWord(untilStart.days);
    }
    endDays.textContent = untilEnd.days;
    endWord.textContent = daysWord(untilEnd.days);

    startRow.classList.toggle('active', h.active);
    endRow.classList.toggle('active', h.active);

    const totalDays = Math.round((h.end - h.start) / 864e5);
    if (noteLeft) {
      noteLeft.textContent = h.active
        ? 'каникулы · осталось ' + Math.max(1, untilEnd.days + 1) + ' ' + daysWord(Math.max(1, untilEnd.days + 1))
        : 'каникулы · ' + totalDays + ' ' + daysWord(totalDays);
    }
    if (noteRight) {
      noteRight.textContent = h.active
        ? 'свобода до ' + fmtRoman(new Date(h.end.getTime() - 1))
        : 'до начала · ' + untilStart.days + ' ' + daysWord(untilStart.days);
    }

    /* --- заголовок вкладки --- */
    document.title = (d.days > 0 ? d.days + ' д ' : '') +
      pad(d.hours) + ':' + pad(d.minutes) + ':' + pad(d.seconds) + ' до Нового года';

    renderQuote(now);
    if (quoteFill) {
      const p = ((now.getTime() % QUOTE_SLOT_MS) / QUOTE_SLOT_MS) * 100;
      quoteFill.style.width = p.toFixed(2) + '%';
    }
  }

  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tick();
  });

  /* плавный ход секундной стрелки */
  const smoothHands = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (smoothHands && handSecond) {
    (function frame() {
      if (document.visibilityState !== 'hidden') updateHands(new Date());
      requestAnimationFrame(frame);
    })();
  }

  /* ---------------------------------------------------------
     Тема
     --------------------------------------------------------- */
  const root = document.documentElement;
  const themeBtn = el('theme');

  function applyTheme(mode) {
    root.dataset.theme = mode;
    themeBtn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', mode === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему');
    themeBtn.querySelector('.theme-txt').textContent = mode === 'dark' ? 'День' : 'Ночь';
  }

  let saved = null;
  try { saved = localStorage.getItem('ny-theme'); } catch (e) {}

  if (saved === 'light' || saved === 'dark') {
    applyTheme(saved);
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    applyTheme('light');
  } else {
    applyTheme('dark');
  }

  themeBtn.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem('ny-theme', next); } catch (e) {}
  });

  /* ---------------------------------------------------------
     Режим телевизора (?tv=1, кнопка «ТВ» или клавиша T).
     В нём всё крупное и помещается в один экран 16:9,
     а служебные строки притухают и прячутся от взгляда.
     --------------------------------------------------------- */
  const tvBtn = el('tv');
  let idleTimer = null;

  function setIdle(on) {
    root.classList.toggle('is-idle', on);
  }

  function armIdle() {
    if (!tvMode) {
      setIdle(false);
      return;
    }
    root.classList.remove('is-idle', 'idle-hide');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => setIdle(true), 5000);
  }

  function setTvMode(on, remember) {
    tvMode = !!on;
    root.classList.toggle('tv-mode', tvMode);
    if (tvBtn) tvBtn.setAttribute('aria-pressed', tvMode ? 'true' : 'false');
    if (remember) {
      try { localStorage.setItem('ny-tv', tvMode ? '1' : '0'); } catch (e) {}
    }
    armIdle();
  }

  let tvMode = false;
  let savedTv = null;
  try { savedTv = localStorage.getItem('ny-tv'); } catch (e) {}

  const query = new URLSearchParams(location.search);
  const tvFromUrl = query.get('tv');
  if (tvFromUrl === '1' || tvFromUrl === 'true') {
    setTvMode(true, false);
  } else if (tvFromUrl === '0') {
    setTvMode(false, false);
  } else if (savedTv === '1') {
    setTvMode(true, false);
  }

  if (tvBtn) {
    tvBtn.addEventListener('click', () => setTvMode(!tvMode, true));
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 't' || event.key === 'T' || event.key === 'е' || event.key === 'Е') {
      if (event.target && /input|textarea/i.test(event.target.tagName)) return;
      setTvMode(!tvMode, true);
    }
    if (event.key === 'f' || event.key === 'F' || event.key === 'а' || event.key === 'А') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    }
    armIdle();
  });

  ['mousemove', 'pointerdown', 'wheel', 'touchstart', 'focus'].forEach((ev) => {
    window.addEventListener(ev, armIdle, { passive: true });
  });

  /* ---------------------------------------------------------
     Снег: два слоя — дальний мелкий и ближний крупный с блюром
     --------------------------------------------------------- */
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function makeSnow(box, count, opts) {
    if (!box) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const f = document.createElement('i');
      const size = opts.min + Math.random() * (opts.max - opts.min);
      const dur = opts.durMin + Math.random() * (opts.durMax - opts.durMin);
      f.style.width = size.toFixed(1) + 'px';
      f.style.height = size.toFixed(1) + 'px';
      f.style.left = (Math.random() * 100).toFixed(2) + '%';
      f.style.setProperty('--sway', (Math.random() * 2 * opts.sway - opts.sway).toFixed(1) + 'vw');
      f.style.animationDuration = dur.toFixed(1) + 's';
      f.style.animationDelay = (-Math.random() * dur).toFixed(1) + 's';
      f.style.opacity = (opts.opMin + Math.random() * (opts.opMax - opts.opMin)).toFixed(2);
      frag.appendChild(f);
    }
    box.appendChild(frag);
  }

  if (!reduce) {
    const wide = window.innerWidth > 900;
    const narrow = window.innerWidth <= 620;

    /* дальний план: мелкие, частые, медленные */
    makeSnow(el('flakes'), narrow ? 90 : (wide ? 220 : 150), {
      min: 0.9, max: 2.6, durMin: 14, durMax: 38, sway: 3.4, opMin: 0.22, opMax: 0.7
    });

    /* ближний план: крупные, размытые, быстрые */
    makeSnow(el('flakes-front'), narrow ? 12 : (wide ? 26 : 18), {
      min: 3.4, max: 7, durMin: 8, durMax: 18, sway: 10, opMin: 0.14, opMax: 0.34
    });
  }
})();
