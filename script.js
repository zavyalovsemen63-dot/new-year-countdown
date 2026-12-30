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
  const hoursWord = (n) => plural(n, 'час', 'часа', 'часов');
  const minutesWord = (n) => plural(n, 'минута', 'минуты', 'минут');
  const secondsWord = (n) => plural(n, 'секунда', 'секунды', 'секунд');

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

  /* пишем в DOM только когда значение реально изменилось:
     на слабом ТВ лишние перерисовки каждую секунду заметны */
  const setText = (node, value) => {
    if (!node) return;
    const s = String(value);
    if (node.textContent !== s) node.textContent = s;
  };

  const nyYear = el('ny-year');
  const yearNum = el('year-num');
  const yearPct = el('year-pct');
  const yearFill = el('year-fill');
  const daysEl = el('days');
  const daysWordEl = el('days-word');
  const countEl = el('count');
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
  let dayKey = '';
  let dayLabel = '';

  function tick() {
    const now = new Date();

    if (todayEl) {
      const key = now.getFullYear() + '-' + now.getMonth() + '-' + now.getDate();
      if (key !== dayKey) {
        dayKey = key;
        dayLabel = now.toLocaleDateString('ru-RU', {
          day: 'numeric', month: 'long', weekday: 'short'
        });
      }
      setText(todayEl, dayLabel);
    }

    /* --- Новый год --- */
    const ny = nextNewYear(now);
    const d = split(ny - now);

    /* крупная цифра — старшая ненулевая единица: дни → часы → минуты → секунды.
       Когда дни кончились, вместо «0 дней» показываем часы, и так далее. */
    const lead = d.days > 0 ? 'days'
      : d.hours > 0 ? 'hours'
      : d.minutes > 0 ? 'minutes' : 'seconds';

    if (lead === 'days') {
      setText(daysEl, d.days);
      setText(daysWordEl, daysWord(d.days));
    } else if (lead === 'hours') {
      setText(daysEl, d.hours);
      setText(daysWordEl, hoursWord(d.hours));
    } else if (lead === 'minutes') {
      setText(daysEl, d.minutes);
      setText(daysWordEl, minutesWord(d.minutes));
    } else {
      setText(daysEl, d.seconds);
      setText(daysWordEl, secondsWord(d.seconds));
    }
    if (countEl && countEl.dataset.lead !== lead) countEl.dataset.lead = lead;

    setText(hoursEl, pad(d.hours));
    setText(minEl, pad(d.minutes));
    setText(secEl, pad(d.seconds));

    setText(nyYear, ny.getFullYear());
    setText(eyebrow, 'до полуночи · ' + fmtRoman(new Date(ny.getTime() - 864e5)));
    setText(footYears, (ny.getFullYear() - 1) + ' → ' + ny.getFullYear());
    setText(dialCap, 'до ' + fmtRoman(ny) + ' · 00:00');

    updateHands(now);

    /* --- прогресс года --- */
    const yStart = new Date(now.getFullYear(), 0, 1);
    const yEnd = new Date(now.getFullYear() + 1, 0, 1);
    const pct = ((now - yStart) / (yEnd - yStart)) * 100;
    setText(yearNum, now.getFullYear());
    setText(yearPct, Math.floor(pct) + ' %');
    const pctW = pct.toFixed(2) + '%';
    if (yearFill.style.width !== pctW) yearFill.style.width = pctW;

    /* --- каникулы --- */
    const h = holidaysFor(now);
    const season = inSeason(now, h);
    const untilStart = split(h.start - now);
    const untilEnd = split(h.end - now);

    if (agendaEl) agendaEl.classList.toggle('is-off', !season);

    setText(startDate, fmtShort(h.start));
    setText(endDate, fmtShort(new Date(h.end.getTime() - 1)));
    if (holRange) holRange.textContent = fmtRoman(h.start) + ' — ' + fmtRoman(new Date(h.end.getTime() - 1));

    if (h.active) {
      const dayNum = Math.floor((now - h.start) / 864e5) + 1;
      setText(startDays, dayNum);
      setText(startWord, 'день идёт');
    } else {
      setText(startDays, untilStart.days);
      setText(startWord, daysWord(untilStart.days));
    }
    setText(endDays, untilEnd.days);
    setText(endWord, daysWord(untilEnd.days));

    startRow.classList.toggle('active', h.active);
    endRow.classList.toggle('active', h.active);

    const totalDays = Math.round((h.end - h.start) / 864e5);
    if (noteLeft) {
      setText(noteLeft, h.active
        ? 'каникулы · осталось ' + Math.max(1, untilEnd.days + 1) + ' ' + daysWord(Math.max(1, untilEnd.days + 1))
        : 'каникулы · ' + totalDays + ' ' + daysWord(totalDays));
    }
    if (noteRight) {
      setText(noteRight, h.active
        ? 'свобода до ' + fmtRoman(new Date(h.end.getTime() - 1))
        : 'до начала · ' + untilStart.days + ' ' + daysWord(untilStart.days));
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
  let snowRebuild = null; /* назначается ниже, когда снег готов */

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
    /* в ТВ-режиме снега меньше — пересобираем слои на лету */
    if (snowRebuild) snowRebuild(false);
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
     Снег: два слоя — дальний мелкий и ближний крупный с блюром.
     Профиль зависит от экрана: на ТВ и телефонах частиц заметно
     меньше, падают они медленнее, а блюр ближнего слоя отключён
     в CSS — старому железу так легче.
     --------------------------------------------------------- */
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flakesBack = el('flakes');
  const flakesFront = el('flakes-front');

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

  function snowProfile() {
    const w = window.innerWidth || 1280;

    /* ТВ: медленный спокойный снег, минимум частиц */
    if (root.classList.contains('tv-mode')) {
      return {
        key: 'tv',
        back: { count: 56, min: 1.2, max: 2.8, durMin: 26, durMax: 52, sway: 2.6, opMin: 0.2, opMax: 0.55 },
        front: { count: 5, min: 3.6, max: 6.4, durMin: 22, durMax: 34, sway: 6, opMin: 0.12, opMax: 0.26 }
      };
    }

    /* телефон: меньше и без размытия (см. CSS) */
    if (w <= 620) {
      return {
        key: 'narrow',
        back: { count: 64, min: 0.9, max: 2.4, durMin: 16, durMax: 40, sway: 3.4, opMin: 0.22, opMax: 0.66 },
        front: { count: 7, min: 3.2, max: 6, durMin: 10, durMax: 20, sway: 9, opMin: 0.14, opMax: 0.3 }
      };
    }

    if (w <= 900) {
      return {
        key: 'mid',
        back: { count: 130, min: 0.9, max: 2.5, durMin: 15, durMax: 39, sway: 3.4, opMin: 0.22, opMax: 0.68 },
        front: { count: 14, min: 3.4, max: 6.6, durMin: 9, durMax: 19, sway: 9, opMin: 0.14, opMax: 0.32 }
      };
    }

    return {
      key: 'wide',
      back: { count: 220, min: 0.9, max: 2.6, durMin: 14, durMax: 38, sway: 3.4, opMin: 0.22, opMax: 0.7 },
      front: { count: 26, min: 3.4, max: 7, durMin: 8, durMax: 18, sway: 10, opMin: 0.14, opMax: 0.34 }
    };
  }

  let snowKey = '';

  function buildSnow(force) {
    if (!flakesBack) return;
    const p = snowProfile();
    if (!force && p.key === snowKey) return;
    snowKey = p.key;

    flakesBack.textContent = '';
    if (flakesFront) flakesFront.textContent = '';
    if (reduce) return;

    /* дальний план: мелкие, частые, медленные */
    makeSnow(flakesBack, p.back.count, p.back);

    /* ближний план: крупные, быстрые, чуть размытые */
    if (flakesFront) makeSnow(flakesFront, p.front.count, p.front);
  }

  snowRebuild = buildSnow;
  buildSnow(true);

  /* при смене размера окна пересобираем только если сменился профиль */
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => buildSnow(false), 300);
  });
})();
