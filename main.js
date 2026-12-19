// Deep Mine: browser front end (rendering, input, UI, saving).
(function () {
  'use strict';
  const DM = window.DM;
  const KEY = 'deep-mine:save';
  const $ = id => document.getElementById(id);

  // ---------- Layout ----------
  const SURF = 296;      // surface section height (top 56px sit under the bar)
  const GROUND = 200;    // y of ground line inside the surface section
  const ROW = 136;       // shaft row height
  const DIG = 170;       // dig row height
  const LIFT_X = 10, LIFT_W = 60;
  const TUN_X = 76;
  const TUN_TOP = 26, TUN_FLOOR = 94; // within a row

  // ---------- State ----------
  let s = load();
  let paused = false;
  let buyMode = [1, 10, 'max'].includes(s.settings.buy) ? s.settings.buy : 1; // 1, 10, 'max' (kept in the save)
  let at = 0; // animation clock
  const MAXW = 640;
  let W = innerWidth, H = innerHeight, dpr = 1, OX = 0, FW = innerWidth;
  // Z: world zoom. Short landscape screens (phones on their side) draw the mine smaller so 3+ shaft rows fit; bar and modals stay full size.
  let Z = 1;
  const SY = () => view.scrollTop / Z; // world-space scroll position
  const toTop = y => view.scrollTo({ top: Math.max(0, y) * Z, behavior: 'smooth' });
  const perf = [];
  const particles = [];
  const floaters = []; // world-space rising text: {x, y, text, c, life, max, big}
  let saleAcc = 0, saleT = 0, dispCash = null;
  const offlineInfo = DM.applyOffline(s, Date.now());
  DM.checkAch(s);

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      return raw ? DM.migrate(raw, Date.now()) : DM.newState(Date.now());
    } catch (e) { return DM.newState(Date.now()); }
  }
  function save() {
    if (!paused) s.lastSeen = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ }
  }

  // ---------- Audio (synth, no files) ----------
  let actx = null;
  function ac() {
    if (s.settings.muted) return null;
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type, vol, slide) {
    const a = ac(); if (!a) return;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, a.currentTime + dur);
    g.gain.value = vol || 0.05;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  function thunk() {
    const a = ac(); if (!a) return;
    const len = 0.08, b = a.createBuffer(1, a.sampleRate * len, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    f.type = 'lowpass'; f.frequency.value = 900 + Math.random() * 500; g.gain.value = 0.25;
    src.buffer = b; src.connect(f).connect(g).connect(a.destination); src.start();
    tone(140 + Math.random() * 30, 0.07, 'triangle', 0.08, 70);
  }
  const sfx = {
    dig: thunk,
    buy: () => { tone(520, 0.08, 'square', 0.04); setTimeout(() => tone(780, 0.1, 'square', 0.04), 60); },
    big: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.06), i * 80)); },
    no: () => tone(160, 0.12, 'sawtooth', 0.03, 110),
    kick: () => tone(330, 0.05, 'triangle', 0.05),
    coin: () => tone(1320 + Math.random() * 200, 0.05, 'square', 0.018),
    ms: () => { [659, 880, 1175].forEach((f, i) => setTimeout(() => tone(f, 0.12, 'square', 0.045), i * 55)); },
    biome: () => { [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.06), i * 110)); },
  };

  // ---------- Canvas & textures ----------
  const cv = $('scene'), ctx = cv.getContext('2d');
  const view = $('view'), rowsEl = $('rows');
  const frost = () => s.site === 1;
  let tiles = DM.BIOMES.map(makeTile);

  function hash(x, y) { let h = x * 374761393 + y * 668265263; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967296; }
  function makeTile(b, bi) {
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = b.rock; g.fillRect(0, 0, 96, 96);
    const U = 8;
    for (let y = 0; y < 96; y += U) for (let x = 0; x < 96; x += U) {
      const r = hash(x + bi * 997, y);
      if (r < 0.28) { g.fillStyle = b.rock2; g.fillRect(x, y, U, U); }
      else if (r < 0.4) { g.fillStyle = b.dark; g.fillRect(x, y, U, U); }
      else if (r > 0.985) { g.fillStyle = b.accent; g.fillRect(x + 2, y + 2, 4, 4); }
    }
    // chunky cracks
    g.fillStyle = b.dark;
    for (let k = 0; k < 4; k++) { const x = Math.floor(hash(k, bi) * 12) * U, y = Math.floor(hash(bi, k + 9) * 12) * U; g.fillRect(x, y, U * 2, 4); }
    // each biome's rock has its own grain
    const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    if (frost()) {
      // Frostpeak: frost flecks everywhere, ice cracks, then a touch per band
      for (let k = 0; k < 20; k++) R(Math.floor(hash(k, 19 + bi) * 94), Math.floor(hash(19 + bi, k) * 94), 2, 2, '#e8f6ff');
      for (let k = 0; k < 3; k++) { let x = Math.floor(hash(k, 3 + bi) * 90), y = Math.floor(hash(3 + bi, k) * 80); for (let j = 0; j < 5; j++) { R(x, y, 2, 4, '#dff2ffaa'); x += 2; y += 4; } }
      if (bi === 3) for (let k = 0; k < 6; k++) R(Math.floor(hash(k, 88) * 90), Math.floor(hash(88, k) * 90), 6, 4, '#ff9a6a');
      if (bi === 4) for (let k = 0; k < 3; k++) { const x = 6 + k * 30, y = 10 + k * 28; R(x, y, 14, 4, '#f2e8d0'); R(x + 12, y - 4, 4, 4, '#f2e8d0'); }
      if (bi === 6) for (let k = 0; k < 10; k++) R(Math.floor(hash(k, 66) * 94), Math.floor(hash(66, k) * 94), 2, 2, k % 2 ? '#7dff9a' : '#c77dff');
      return ctx.createPattern(c, 'repeat');
    }
    if (bi === 0) for (let k = 0; k < 10; k++) R(Math.floor(hash(k, 31) * 92), Math.floor(hash(31, k) * 92), 4, 4, k % 3 ? '#8a6a4a' : '#4a3018'); // pebbles
    if (bi === 1) { // granite: strata bands and pale flecks
      for (let y = 10; y < 96; y += 32) R(0, y, 96, 3, b.dark);
      for (let k = 0; k < 26; k++) R(Math.floor(hash(k, 77) * 94), Math.floor(hash(77, k) * 94), 2, 2, k % 2 ? '#c9ced4' : '#e9ecef');
    }
    if (bi === 2) for (let k = 0; k < 6; k++) { // crystal: slanted shards
      const x = Math.floor(hash(k, 5) * 84), y = Math.floor(hash(5, k) * 80);
      for (let j = 0; j < 4; j++) R(x + j * 2, y + 12 - j * 4, 4, 6, j === 3 ? '#efe2ff' : b.accent);
    }
    if (bi === 3) for (let k = 0; k < 3; k++) { // magma: a few thin, dim vein lines with one hot spot each
      let x = Math.floor(hash(k, 13) * 80), y = 8 + k * 32 + Math.floor(hash(13, k) * 12);
      for (let j = 0; j < 6; j++) { R(x, y, 6, 2, j === 2 ? '#ffb04a' : '#a8401c'); x = (x + 6) % 96; if (hash(j, k) < 0.3) y = (y + 2) % 96; }
    }
    if (bi === 4) { // ruins: masonry
      R(0, 0, 96, 96, b.rock);
      for (let y = 0; y < 96; y += 16) { R(0, y, 96, 2, b.dark); for (let x = (y / 16) % 2 ? 12 : 0; x < 96; x += 24) R(x, y, 2, 16, b.dark); }
      for (let k = 0; k < 3; k++) { const x = 4 + Math.floor(hash(k, 41) * 3) * 24 + (k % 2) * 12, y = 4 + k * 32; R(x, y, 10, 2, b.accent); R(x + 4, y + 2, 2, 6, b.accent); R(x, y + 8, 10, 2, b.accent); }
    }
    if (bi === 5) { // core: circuit-like cyan veins
      for (let k = 0; k < 4; k++) { const y = 8 + k * 24, x = Math.floor(hash(k, 9) * 40); R(x, y, 40, 2, '#2a8a8a'); R(x + 38, y, 2, 14, '#2a8a8a'); R(x + 36, y + 12, 6, 6, b.accent); }
    }
    if (bi === 6) for (let k = 0; k < 18; k++) R(Math.floor(hash(k, 61) * 94), Math.floor(hash(61, k) * 94), 2, 2, k % 4 ? '#b8a8e8' : '#fff3b0'); // star specks
    return ctx.createPattern(c, 'repeat');
  }

  function resize() {
    const oldZ = Z, keep = view.scrollTop / oldZ;
    Z = innerHeight <= 500 && innerWidth > innerHeight ? Math.max(0.6, Math.min(1, (innerHeight - 57) / 450)) : 1;
    rowsEl.style.zoom = Z === 1 ? '' : String(Z);
    document.body.classList.toggle('zoomed', Z < 1);
    FW = innerWidth / Z; W = Math.min(FW, MAXW); OX = Math.floor((FW - W) / 2); H = innerHeight / Z; dpr = Math.min(2, devicePixelRatio || 1);
    rowsEl.style.width = W + 'px'; rowsEl.style.marginLeft = OX + 'px';
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    ctx.setTransform(dpr * Z, 0, 0, dpr * Z, 0, 0); ctx.imageSmoothingEnabled = false;
    buildRows(true);
    if (oldZ !== Z) view.scrollTop = keep * Z;
  }

  // ---------- Geometry helpers ----------
  function rowY(i) { return SURF + i * ROW; }
  function digY() { return SURF + s.shafts.length * ROW; }
  function worldH() { return digY() + DIG + 160; }
  function faceX() { return W - 14; }

  // ---------- DOM rows ----------
  let builtFor = -1, builtW = -1;
  const rowEls = [];
  let surfEls = null, digEls = null;

  function el(tag, cls, parent, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }

  function buildRows(force) {
    const n = s.shafts.length;
    if (!force && builtFor === n && builtW === W) return;
    builtFor = n; builtW = W;
    rowsEl.innerHTML = '';
    rowsEl.style.height = worldH() + 'px';
    rowEls.length = 0;

    // Surface
    const sr = el('div', 'row', rowsEl); sr.style.top = '0px'; sr.style.height = SURF + 'px';
    const liftTap = el('button', 'tapzone', sr); liftTap.setAttribute('aria-label', 'Run the elevator');
    Object.assign(liftTap.style, { left: '0px', top: '70px', width: (LIFT_X + LIFT_W + 30) + 'px', height: (GROUND - 70) + 'px' });
    liftTap.onclick = e => { DM.tapLift(s); sfx.kick(); pop(e, 'Lift!'); };
    const whTap = el('button', 'tapzone', sr); whTap.setAttribute('aria-label', 'Run the warehouse');
    Object.assign(whTap.style, { right: '0px', top: '70px', width: '150px', height: (GROUND - 70) + 'px' });
    whTap.onclick = e => { DM.tapWh(s); sfx.kick(); pop(e, 'Haul!'); };
    const half = (W - 16) / 2;
    const mk = (x, name) => {
      const box = el('div', '', sr); Object.assign(box.style, { position: 'absolute', left: x + 'px', width: (half - 4) + 'px', top: (GROUND + 4) + 'px', bottom: '0px' });
      const lab = el('div', 'label', box); lab.style.top = '0px';
      // Elevator label sits right of the lift shaft so it never covers the cage; Warehouse label hugs the right edge.
      if (name === 'lift') lab.style.left = (LIFT_X + LIFT_W - 2) + 'px'; else { lab.style.left = 'auto'; lab.style.right = '2px'; }
      const ctr = el('div', 'ctrls', box); ctr.style.left = '0px'; ctr.style.right = '0px'; ctr.style.bottom = '8px';
      const up = el('button', 'up', ctr); const fm = el('button', 'fm', ctr); fm.style.width = '72px';
      return { lab, up, fm, name };
    };
    const L = mk(8, 'lift'), Wh = mk(8 + half + 4, 'wh');
    L.up.onclick = () => buyUp('lift'); L.fm.onclick = () => buyFm('lift');
    Wh.up.onclick = () => buyUp('wh'); Wh.fm.onclick = () => buyFm('wh');
    const liftHint = el('div', 'hint hidden', sr); liftHint.style.left = '30px'; liftHint.style.top = '120px'; liftHint.textContent = 'Tap the elevator!';
    const whHint = el('div', 'hint hidden', sr); whHint.style.right = '20px'; whHint.style.top = '96px'; whHint.textContent = 'Tap the warehouse!';
    const musTap = el('button', 'tapzone hidden', sr); musTap.setAttribute('aria-label', 'Open the museum');
    Object.assign(musTap.style, { left: (museumX() - 44) + 'px', top: (GROUND - 74) + 'px', width: '88px', height: '74px' });
    musTap.onclick = () => showAch(true);
    surfEls = { L, Wh, liftHint, whHint, musTap };

    // Shafts
    for (let i = 0; i < n; i++) {
      const r = el('div', 'row', rowsEl); r.style.top = rowY(i) + 'px'; r.style.height = ROW + 'px';
      const tap = el('button', 'tapzone', r); tap.setAttribute('aria-label', 'Put shaft ' + (i + 1) + ' to work');
      Object.assign(tap.style, { left: TUN_X + 'px', right: '0px', top: TUN_TOP + 'px', height: (TUN_FLOOR - TUN_TOP + 4) + 'px' });
      tap.onclick = e => { DM.tapShaft(s, i); sfx.kick(); pop(e, 'Dig!'); };
      const lab = el('div', 'label', r);
      const rate = el('div', 'rateTxt', r);
      const ctr = el('div', 'ctrls', r);
      const up = el('button', 'up', ctr); up.onclick = () => buyUp('shaft', i);
      const fm = el('button', 'fm', ctr); fm.onclick = () => buyFm('shaft', i);
      const hint = el('div', 'hint hidden', r); hint.style.left = (TUN_X + 60) + 'px'; hint.style.top = (TUN_TOP + 10) + 'px'; hint.textContent = 'Tap the miners!';
      rowEls.push({ lab, rate, up, fm, hint });
    }

    // Dig row (next shaft)
    const dr = el('div', 'row digRow', rowsEl); dr.style.top = digY() + 'px'; dr.style.height = DIG + 'px';
    const dtap = el('button', 'tapzone', dr); dtap.setAttribute('aria-label', 'Dig by hand');
    Object.assign(dtap.style, { left: '0px', right: '0px', top: '0px', bottom: '0px' });
    dtap.onclick = e => digTap(e);
    const title = el('div', 'digTitle', dr);
    const open = el('button', 'open', dr); open.onclick = () => openNext();
    const dhint = el('div', 'hint hidden', dr); dhint.style.left = '50%'; dhint.style.top = '56px'; dhint.style.marginLeft = '-50px'; dhint.textContent = 'Tap the rock to dig!';
    digEls = { title, open, dhint, dr };
    evEl = null; placeEvent();
    refreshUI(true);
  }

  // ---------- Actions ----------
  function nFor(what, i) {
    if (buyMode === 'max') return Math.max(1, DM.maxAffordable(s, what, i));
    return buyMode;
  }
  function levelOf(what, i) { return what === 'shaft' ? s.shafts[i].level : s[what].level; }
  // where a stage sits in the world (column coordinates), for bursts and floating text
  function stageAt(what, i) {
    if (what === 'shaft') return { x: TUN_X + 70, y: rowY(i) + TUN_FLOOR - 40 };
    if (what === 'lift') return { x: LIFT_X + LIFT_W / 2, y: GROUND - 40 };
    return { x: W - 76, y: GROUND - 60 };
  }
  function burst(x, y, n, cols, speed) {
    for (let k = 0; k < n; k++) particles.push({ x, y, vx: (Math.random() - 0.5) * speed, vy: -Math.random() * speed * 0.9 - 40, life: 0.7 + Math.random() * 0.4, c: cols[k % cols.length], sz: 4 + (k % 3 === 0 ? 2 : 0) });
  }
  function floatText(x, y, text, c, big) { floaters.push({ x, y, text, c, life: big ? 1.8 : 1.1, max: big ? 1.8 : 1.1, big: !!big }); if (floaters.length > 40) floaters.shift(); }
  function buyUp(what, i) {
    const n = nFor(what, i);
    const before = levelOf(what, i);
    if (DM.upgrade(s, what, i, n)) {
      const after = levelOf(what, i);
      const crossed = DM.MILESTONES.filter(m => before < m && after >= m).length;
      if (crossed) {
        const p = stageAt(what, i);
        const mult = what === 'shaft' ? Math.pow(2, crossed) : Math.pow(1.5, crossed);
        burst(p.x, p.y, 22, ['#ffe066', '#fff6c0', '#ffb43a'], 320);
        floatText(p.x + 20, p.y - 10, '★ Lv ' + after + ' · speed ×' + (Math.round(mult * 100) / 100), '#ffe066', true);
        sfx.ms();
      } else sfx.buy();
      if (!s.settings.tipMs) { s.settings.tipMs = 1; toast('<b>★10 ×2</b> on a button is the next milestone: at that level the stage works <b>twice as fast</b> (elevator and warehouse ×1.5). The thin bar under the price fills up toward it.'); }
      afterBuy();
    } else sfx.no();
  }
  function buyFm(what, i) {
    if (DM.hireForeman(s, what, i)) {
      sfx.big(); toast('<b>Foreman hired!</b> That stage now runs on its own.');
      const p = stageAt(what, i); burst(p.x, p.y, 16, ['#ffd76a', '#e8e0d0', '#7ad0ff'], 260); floatText(p.x + 10, p.y - 6, '👷 On duty!', '#ffe7b0', true);
      afterBuy();
    } else sfx.no();
  }
  function biomeBanner(b) {
    const B = DM.BIOMES[b];
    const d = el('div', 'banner', document.body, '<small>New biome</small>' + B.name);
    d.style.color = B.accent; d.style.borderColor = B.accent;
    setTimeout(() => d.remove(), 2800);
  }
  function openNext() {
    if (DM.openShaft(s)) {
      sfx.big();
      const i = s.shafts.length - 1;
      const b = DM.biomeOf(i);
      if (i > 0 && i % 5 === 0) { toast('<b>New biome: ' + DM.BIOMES[b].name + '!</b> ' + DM.ORES[i][0] + ' found.'); biomeBanner(b); setTimeout(sfx.biome, 150); }
      if (i === 1 && !s.settings.tipJump) { s.settings.tipJump = 1; toast('<b>Each new shaft costs about ' + Math.round(DM.BAL.V * DM.BAL.UC) + '× the one before</b>, but its ore sells for ' + DM.BAL.V + '× more. Level up the shafts you have while you save for the next.'); }
      buildRows(true);
      // dust along the new tunnel
      const oc = DM.ORES[i][1], B = DM.BIOMES[b];
      for (let x = TUN_X + 30; x < W - 30; x += 60) burst(x, rowY(i) + TUN_FLOOR - 20, 4, [B.rock2, oc, B.accent], 200);
      floatText(W / 2, rowY(i) + TUN_TOP + 30, DM.ORES[i][0] + '!', oc, true);
      afterBuy();
    } else sfx.no();
  }
  function digTap(e) {
    const v = DM.tapDig(s);
    sfx.dig();
    const r = rowsEl.getBoundingClientRect();
    const wx = (e.clientX - r.left) / Z, wy = (e.clientY - r.top) / Z;
    const b = DM.BIOMES[DM.biomeOf(Math.min(DM.NSHAFTS - 1, s.shafts.length))];
    for (let k = 0; k < 7; k++) particles.push({ x: wx, y: wy, vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 220 - 40, life: 0.6 + Math.random() * 0.3, c: Math.random() < 0.5 ? b.rock2 : b.accent, sz: 4 + Math.floor(Math.random() * 2) * 2 });
    pop(e, '+' + DM.fmt(v));
    afterBuy();
  }
  function afterBuy() {
    for (const a of DM.checkAch(s)) { toast('🏆 <b>' + a.name + '</b> — ' + a.desc); sfx.big(); }
    refreshUI(true);
  }
  function pop(e, text) {
    const f = el('div', 'float', document.body, text);
    f.style.left = (e.clientX - 20) + 'px'; f.style.top = (e.clientY - 20) + 'px'; f.style.position = 'fixed';
    setTimeout(() => f.remove(), 900);
  }
  // Toasts queue: one at a time on phones and short landscape screens (three otherwise); a pile-up merges into one card.
  const toastQ = [];
  function toast(html) { toastQ.push(html); pumpToasts(); }
  function pumpToasts() {
    const box = $('toasts'), max = W <= 420 || innerHeight <= 500 ? 1 : 3;
    while (box.children.length < max && toastQ.length) {
      let html;
      if (toastQ.length > 2) {
        const cnt = new Map(); for (const m of toastQ.splice(0)) cnt.set(m, (cnt.get(m) || 0) + 1);
        const all = [...cnt].map(([m, k]) => k > 1 ? m + ' <b>×' + k + '</b>' : m);
        html = all.slice(0, 3).join('<br>') + (all.length > 3 ? '<br><small>+' + (all.length - 3) + ' more</small>' : '');
      } else html = toastQ.shift();
      const t = el('div', 'toast', box, html);
      setTimeout(() => { t.remove(); pumpToasts(); }, 3800);
    }
  }

  // ---------- UI refresh ----------
  let lastUI = 0;
  function upBtn(btn, what, i, level) {
    const n = nFor(what, i);
    const cost = DM.multiCost(s, what, i, n);
    const nm = DM.nextMilestone(level);
    const msx = what === 'shaft' ? '×2' : '×1.5';
    const msTxt = nm && nm - level <= 15 ? ' <span class="ms">★' + nm + ' <small>' + msx + '</small></span>' : '';
    btn.title = nm ? 'Milestone: at level ' + nm + ' this ' + (what === 'shaft' ? 'shaft digs twice as fast' : (what === 'lift' ? 'elevator' : 'warehouse') + ' works 1.5× as fast') + '. The bar shows progress to it.' : '';
    let bar = '';
    if (nm) { const prev = DM.MILESTONES.filter(m => m <= level).pop() || 1; bar = '<i class="msbar" style="width:' + Math.round(100 * (level - prev) / (nm - prev)) + '%"></i>'; }
    btn.innerHTML = '<span class="l1">Lv ' + level + ' → ' + (level + n) + msTxt + '</span>◆ ' + DM.fmt(cost) + bar;
    btn.classList.toggle('no', cost > s.cash);
  }
  function fmBtn(btn, what, i, has) {
    if (has) { btn.innerHTML = '👷 Foreman<br><span style="font-size:10px">on duty</span>'; btn.className = 'fm has'; return; }
    const c = DM.foremanCost(s, what, i);
    btn.innerHTML = 'Hire foreman<br>◆ ' + DM.fmt(c);
    btn.className = 'fm' + (c > s.cash ? ' no' : '');
  }
  function refreshUI(force) {
    const now = performance.now();
    if (!force && now - lastUI < 150) return;
    lastUI = now;
    if (dispCash === null || s.cash < dispCash) dispCash = s.cash;
    else dispCash += (s.cash - dispCash) * 0.45;
    if (Math.abs(s.cash - dispCash) <= Math.max(0.5, s.cash * 0.002)) dispCash = s.cash;
    $('cash').textContent = DM.fmt(dispCash);
    const inc = DM.potentialIncome(s);
    const idle = DM.automatedIncome(s);
    const bst = s.boost && s.boost.t > 0 ? ' · 🔥×' + s.boost.mult + ' ' + Math.ceil(s.boost.t) + 's' : '';
    $('rate').textContent = s.shafts.length ? '◆' + DM.fmt(inc) + '/s' + (idle < inc * 0.999 ? ' · idle ◆' + DM.fmt(idle) + '/s' : '') + (s.deeds && W > 420 ? ' · 📜' + s.deeds : '') + bst : 'Tap the rock to dig';
    const lim = $('limit');
    if (s.shafts.length) {
      const b = DM.bottleneck(s);
      lim.textContent = 'Limit: ' + (b === 'mine' ? 'Shafts' : b === 'lift' ? 'Elevator' : 'Warehouse') + ' ⓘ';
      lim.classList.add('on');
    } else lim.classList.remove('on');
    $('bBuy').textContent = buyMode === 'max' ? 'Max' : '×' + buyMode;
    $('bMute').textContent = s.settings.muted ? '🔇' : '🔊';
    $('bSell').classList.toggle('lit', DM.canPrestige(s));
    $('shopDot').classList.toggle('on', DM.SHOP.some(u => !s.shop[u.id] && s.shafts.length >= u.at && s.cash >= DM.shopCost(u)));

    const wingDue = wingAffordable();
    $('achDot').classList.toggle('on', wingDue >= 0);
    if (!surfEls) return;
    surfEls.musTap.classList.toggle('hidden', !museumBuilt());
    const bn = s.shafts.length ? DM.bottleneck(s) : '';
    const { L, Wh } = surfEls;
    L.lab.innerHTML = 'Elevator <small' + (bn === 'lift' ? ' class="warn"' : '') + '>' + DM.fmt(DM.liftRateS(s)) + '/s</small>';
    Wh.lab.innerHTML = 'Warehouse <small' + (bn === 'wh' ? ' class="warn"' : '') + '>' + DM.fmt(DM.whRateS(s)) + '/s</small>';
    upBtn(L.up, 'lift', 0, s.lift.level); fmBtn(L.fm, 'lift', 0, s.lift.foreman);
    upBtn(Wh.up, 'wh', 0, s.wh.level); fmBtn(Wh.fm, 'wh', 0, s.wh.foreman);

    for (let i = 0; i < rowEls.length && i < s.shafts.length; i++) {
      const r = rowEls[i], sh = s.shafts[i];
      const ore = DM.ORES[i];
      const B = DM.BIOMES[DM.biomeOf(i)];
      r.lab.innerHTML = '<span class="ore" style="background:' + ore[1] + '"></span>' + (i + 1) + ' · ' + ore[0] + (i % 5 === 0 ? '<small class="biomeTag" style="color:' + B.accent + ';border-color:' + B.accent + '">' + B.name + '</small>' : '');
      r.rate.textContent = DM.fmt(DM.shaftRateS(s, i)) + '/s';
      upBtn(r.up, 'shaft', i, sh.level);
      fmBtn(r.fm, 'shaft', i, sh.foreman);
    }
    // Dig row
    const n = s.shafts.length;
    if (n < DM.NSHAFTS) {
      const c = DM.shaftUnlockCost(n);
      const b = DM.BIOMES[DM.biomeOf(n)];
      digEls.title.innerHTML = (n === 0 ? 'Tap the rock to dig' : 'Dig deeper · shaft ' + (n + 1)) + '<small>' + DM.ORES[n][0] + ' · ' + b.name + ' · tap for ◆' + DM.fmt(DM.tapValue(s)) + '</small>';
      // early on, say why the price leaps: each shaft costs ~13× the last, its ore sells for 6×
      // (shaft 1 has a token price, so the ratio only means something from shaft 3)
      const early = n >= 1 && n < 10 && s.prestiges === 0, jump = n >= 2 ? Math.round(c / DM.shaftUnlockCost(n - 1)) : 0;
      digEls.open.innerHTML = 'Open shaft ' + (n + 1) + ' · ◆ ' + DM.fmt(c) + (early ? '<small class="why">' + (jump > 1 ? jump + '× the last shaft · ' : '') + DM.ORES[n][0] + ' sells for ' + DM.BAL.V + '× more</small>' : '');
      digEls.open.className = 'open' + (c > s.cash ? ' no' : '');
      digEls.open.style.display = '';
    } else {
      digEls.title.innerHTML = (frost() ? 'Permafrost. Nothing below but ice!' : 'Bedrock. You reached the bottom!') + '<small>tap for ◆' + DM.fmt(DM.tapValue(s)) + '</small>';
      digEls.open.style.display = 'none';
    }
    // Tutorial hints
    const sh0 = s.shafts[0];
    digEls.dhint.classList.toggle('hidden', !(n === 0 && s.cash < 10));
    digEls.dhint.textContent = n === 0 && s.cash < 10 ? 'Tap the rock to dig!' : '';
    let step = '';
    if (s.prestiges > 0) {} // veterans don't need the tutorial again
    else if (sh0 && !sh0.foreman && sh0.work <= 0 && sh0.stash < 5 && s.surface < 5 && s.runEarned < 200) step = 'shaft';
    else if (sh0 && !s.lift.foreman && s.lift.work <= 0 && sh0.stash > 0.5 && s.runEarned < 400) step = 'lift';
    else if (sh0 && !s.wh.foreman && s.wh.work <= 0 && s.surface > 0.5 && s.runEarned < 400) step = 'wh';
    // Nothing runs on its own (idle ◆0/s). If some foremen are hired and the missing one is affordable,
    // point at it (elevator, then warehouse, then shaft 1). Otherwise, when nobody is working, point at the
    // stage that needs a tap: ore waiting below → elevator, ore at the top → warehouse, else the first shaft without a foreman.
    let row = step === 'shaft' ? 0 : -1, rowText = 'Tap the miners!';
    let liftTxt = 'Tap the elevator!', whTxt = 'Tap the warehouse!';
    if (!step && n > 0 && DM.automatedIncome(s) <= 0) {
      const hire = 'Hire a foreman to earn while away ↓';
      const someFm = s.lift.foreman || s.wh.foreman || s.shafts.some(x => x.foreman);
      const gap = !s.lift.foreman ? 'lift' : !s.wh.foreman ? 'wh' : null;
      if (someFm && gap && DM.foremanCost(s, gap) <= s.cash) { step = gap; if (gap === 'lift') liftTxt = hire; else whTxt = hire; }
      else if (someFm && !gap && DM.foremanCost(s, 'shaft', 0) <= s.cash) { row = 0; rowText = hire; }
      else if (!(s.shafts.some(x => x.work > 0) || s.lift.work > 0 || s.wh.work > 0)) {
        const i = s.shafts.findIndex(x => !x.foreman);
        const stash = s.shafts.reduce((a, x) => a + x.stash, 0);
        if (!s.lift.foreman && stash > 0.5) step = 'lift';
        else if (!s.wh.foreman && s.surface > 0.5) step = 'wh';
        else if (i >= 0) { row = i; rowText = 'Tap the miners, or hire a foreman'; }
      }
    }
    rowEls.forEach((r, i) => { r.hint.classList.toggle('hidden', i !== row); if (i === row) r.hint.textContent = rowText; });
    // the foreman button the hire hint means gets a pulsing glow
    const hiring = t => t.startsWith('Hire a foreman to');
    surfEls.L.fm.classList.toggle('nudge', step === 'lift' && hiring(liftTxt));
    surfEls.Wh.fm.classList.toggle('nudge', step === 'wh' && hiring(whTxt));
    rowEls.forEach((r, i) => r.fm.classList.toggle('nudge', i === row && hiring(rowText)));
    surfEls.liftHint.classList.toggle('hidden', step !== 'lift'); surfEls.liftHint.textContent = liftTxt;
    surfEls.whHint.classList.toggle('hidden', step !== 'wh'); surfEls.whHint.textContent = whTxt;
  }

  // ---------- Drawing ----------
  function px(x) { return Math.round(x / 2) * 2; }
  function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(px(x), px(y), px(w), px(h)); }

  function drawSky(sy) {
    const g = ctx.createLinearGradient(0, sy, 0, sy + GROUND);
    g.addColorStop(0, frost() ? '#6f95c8' : '#3b6fa8'); g.addColorStop(1, frost() ? '#f4dff0' : '#f0b77a');
    ctx.fillStyle = g; ctx.fillRect(0, sy, W, GROUND);
    if (frost()) for (let k = 0; k < 24; k++) { const fx = (hash(k, 7) * W + Math.sin(at * 0.7 + k) * 12 + W) % W, fyy = sy + 56 + ((at * 18 + hash(7, k) * 200) % (GROUND - 56)); rect(fx, fyy, 2, 2, '#ffffff'); }
    // sun + clouds + far hills
    rect(W * 0.62, sy + 74, 28, 28, '#ffe6a0');
    for (let k = 0; k < 3; k++) {
      const cx = ((k * 173 + at * 6) % (W + 120)) - 60, cy = sy + 66 + k * 22;
      rect(cx, cy, 44, 10, '#ffffffb0'); rect(cx + 10, cy - 8, 22, 10, '#ffffffb0');
    }
    drawHills(sy, 0, W);
  }
  function drawHills(sy, xa, xb) {
    const a16 = Math.floor(xa / 16) * 16, a12 = Math.floor(xa / 12) * 12;
    ctx.fillStyle = frost() ? '#9fb0cc' : '#6d5a7a';
    for (let x = a16; x < xb; x += 16) { const h = 20 + Math.sin(x * 0.02) * 10 + Math.sin(x * 0.07) * 6; ctx.fillRect(x, sy + GROUND - h, 16, h); }
    ctx.fillStyle = frost() ? '#e8f0fa' : '#4c6b3a';
    for (let x = a12; x < xb; x += 12) { const h = 10 + Math.sin(x * 0.05 + 2) * 6; ctx.fillRect(x, sy + GROUND - h, 12, h); }
  }

  function drawSurface(sy) {
    drawSky(sy);
    // ground slab
    ctx.fillStyle = tiles[0]; ctx.save(); ctx.translate(0, sy); ctx.fillRect(0, GROUND, W, SURF - GROUND); ctx.restore();
    rect(0, sy + GROUND, W, 8, frost() ? '#f4f8ff' : '#5fa83f'); rect(0, sy + GROUND + 8, W, 4, frost() ? '#b8cce0' : '#3f7a2a');
    // headframe over elevator
    const hx = LIFT_X, hy = sy + GROUND;
    rect(hx - 4, hy - 110, 6, 110, '#7a4a22'); rect(hx + LIFT_W - 2, hy - 110, 6, 110, '#7a4a22');
    for (let k = 0; k < 4; k++) rect(hx, hy - 100 + k * 26, LIFT_W, 4, '#5a3416');
    rect(hx - 8, hy - 118, LIFT_W + 16, 10, '#5a3416');
    // wheel
    ctx.save(); ctx.translate(hx + LIFT_W / 2, hy - 124); ctx.rotate(liftWorking() ? at * 4 : 0);
    rect(-14, -14, 28, 28, '#3a2414'); rect(-10, -10, 20, 20, '#9a6a3a'); rect(-2, -14, 4, 28, '#3a2414'); rect(-14, -2, 28, 4, '#3a2414');
    ctx.restore();
    // surface ore pile
    const pileH = Math.min(36, Math.log10(1 + s.surface) * 7);
    const pc = topOreColor();
    for (let k = 0; k < 6; k++) { const w = 46 - k * 7; const h = pileH / 6; rect(TUN_X + 8 + k * 3.5, hy - (k + 1) * h, w, h + 1, k % 2 ? pc : shade(pc, -30)); }
    // warehouse
    const wx = W - 140, wy = hy - 96;
    rect(wx, wy + 18, 128, 78, '#8a3a24'); rect(wx, wy + 18, 128, 6, '#5a2414');
    for (let k = 0; k < 7; k++) rect(wx + 6 + k * 18, wy + 30, 4, 66, '#6e2c1a');
    rect(wx - 8, wy + 6, 144, 14, '#3a2414'); rect(wx + 4, wy, 120, 8, '#4e301a');
    rect(wx + 44, wy + 50, 40, 46, '#2a160c'); rect(wx + 48, wy + 54, 32, 42, whWorking() ? '#ffcf6a' : '#3a2414');
    rect(wx + 10, wy + 36, 22, 14, '#ffe1a0'); rect(wx + 96, wy + 36, 22, 14, '#ffe1a0');
    // money sign
    if (frost()) { rect(wx + 4, wy - 22, 120, 20, '#1f3a55'); rect(wx + 4, wy - 22, 120, 3, '#f4f8ff'); ctx.fillStyle = '#e8f6ff'; ctx.font = 'bold 13px monospace'; ctx.textAlign = 'center'; ctx.fillText('❄FROSTPEAK❄', wx + 64, wy - 7); }
    else { rect(wx + 40, wy - 22, 48, 20, '#2b1a0e'); ctx.fillStyle = '#ffd76a'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.fillText('◆ORE◆', wx + 64, wy - 7); }
    if (museumBuilt()) drawMuseum(museumX(), hy);
    // transporter walking between pile and warehouse
    drawEvent(-sy, true);
    const workers = Math.min(4, 1 + Math.floor(s.wh.level / 25));
    for (let k = 0; k < workers; k++) {
      const per = 6, t = ((at + k * per / workers) % per) / per;
      const going = t < 0.5, f = going ? t * 2 : (1 - t) * 2;
      const x0 = TUN_X + 60, x1 = wx + 30;
      const x = whWorking() ? x0 + (x1 - x0) * f : x0 + 10 + k * 16;
      drawCart(x, hy, !going, pc);
    }
    if (s.wh.foreman) drawForeman(wx + 100, hy);
    if (s.lift.foreman) drawForeman(hx + LIFT_W + 10, hy, true);
  }

  // Museum: appears once the first relic is found; one column per biome wing, lit in that biome's colour once open.
  function museumBuilt() { return Object.keys(s.relics).length > 0; }
  function museumX() { return Math.round((TUN_X + 60 + W - 140) / 2); }
  function drawMuseum(cx, floor) {
    const w = 80, x = cx - w / 2, top = floor - 58;
    rect(x - 6, floor - 6, w + 12, 6, '#8d8a80');                    // steps
    rect(x - 2, floor - 10, w + 4, 4, '#a9a598');
    rect(x, top + 16, w, floor - 10 - top - 16, '#c9c2ad');           // hall
    rect(x - 4, top + 10, w + 8, 8, '#e2dcc6');                       // entablature
    for (let k = 0; k < 10; k++) rect(x + 2 + k * 8, top + 4 + Math.abs(k - 4.5) * 1.4, 8, 8, '#e2dcc6'); // pediment steps
    rect(cx - 5, top + 4, 10, 6, '#b39a5a');
    const due = wingAffordable() >= 0;
    for (let b = 0; b < DM.BIOMES.length; b++) {
      const colX = x + 5 + b * 11, open = DM.wingOpen(s, b), ready = DM.wingReady(s, b);
      rect(colX, top + 18, 5, floor - 10 - top - 18, open ? DM.BIOMES[b].accent : '#9b9480');
      if (open) { ctx.globalAlpha = 0.25 + 0.12 * Math.sin(at * 2 + b); rect(colX - 3, top + 18, 11, floor - 10 - top - 18, DM.BIOMES[b].accent); ctx.globalAlpha = 1; }
      else if (ready && due) { ctx.globalAlpha = 0.4 + 0.4 * Math.sin(at * 6); rect(colX - 1, top + 18, 7, 4, '#ffd23f'); ctx.globalAlpha = 1; }
    }
    rect(cx - 7, floor - 30, 14, 20, '#4a3a22');                     // door
    // little visitors when any wing is open
    const nOpen = DM.wingCount(s);
    for (let k = 0; k < Math.min(3, nOpen); k++) {
      const t = ((at * 0.12 + k / 3) % 1), vx = x - 30 + t * (w / 2 + 30);
      if (t < 0.97) { rect(vx, floor - 14, 5, 8, ['#3f6fd8', '#e0115f', '#2fdc7a'][k]); rect(vx, floor - 19, 5, 5, '#f1c08a'); }
    }
    if (due) { ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f'; ctx.fillText(dueSite === s.site ? 'NEW WING!' : dueSite === 1 ? 'ICE HALL WING!' : 'HOME WING!', cx, top - 4 + Math.sin(at * 4) * 2); }
  }
  // First biome whose wing can be opened now, or -1.
  let dueSite = 0; // site of the wing wingAffordable() found
  function wingAffordable() { for (const site of [s.site, 1 - s.site]) for (let b = 0; b < 7; b++) if (DM.wingReady(s, b, site) && s.cash >= DM.wingCost(b)) { dueSite = site; return b; } return -1; }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1, 7), 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  function topOreColor() { const n = s.shafts.length; return n ? DM.ORES[n - 1][1] : '#8a6a4a'; }
  function liftWorking() { return s.lift.foreman || s.lift.work > 0; }
  function whWorking() { return s.wh.foreman || s.wh.work > 0; }

  function drawCart(x, floor, full, c) {
    const bob = Math.abs(Math.sin(at * 10 + x)) * 2;
    // person
    rect(x - 10, floor - 26 - bob, 8, 8, '#f1c08a'); rect(x - 11, floor - 30 - bob, 10, 4, '#ffcc33');
    rect(x - 11, floor - 18 - bob, 10, 12, '#3a6ea8'); rect(x - 10, floor - 6, 3, 6, '#2a2a2a'); rect(x - 5, floor - 6, 3, 6, '#2a2a2a');
    // cart
    rect(x, floor - 16, 22, 12, '#6a4a2a'); rect(x + 2, floor - 4, 5, 4, '#222'); rect(x + 15, floor - 4, 5, 4, '#222');
    if (full) { rect(x + 2, floor - 21, 18, 6, c); rect(x + 6, floor - 24, 10, 4, shade(c, 30)); }
  }
  function drawForeman(x, floor, small) {
    rect(x, floor - 30, 10, 10, '#f1c08a'); rect(x - 1, floor - 33, 12, 4, '#222');
    rect(x - 1, floor - 20, 12, 14, '#3a3050'); rect(x + 4, floor - 20, 2, 10, '#d23a3a');
    rect(x, floor - 6, 4, 6, '#222'); rect(x + 6, floor - 6, 4, 6, '#222');
    rect(x + 11, floor - 18, 6, 8, '#e8dcc0');
  }
  function drawMiner(x, floor, phase, swing, carrying, c, facing) {
    const bob = phase === 'walk' ? Math.abs(Math.sin(at * 12 + x)) * 2 : 0;
    const y = floor - bob;
    rect(x - 5, y - 26, 10, 8, '#f1c08a');
    rect(x - 6, y - 30, 12, 5, '#ffcc33'); rect(x + (facing > 0 ? 4 : -6), y - 29, 3, 3, '#fff6c0');
    rect(x - 6, y - 18, 12, 12, '#c25a2a'); rect(x - 6, y - 12, 12, 3, '#7a3a1a');
    const lg = phase === 'walk' ? Math.sin(at * 12 + x) * 2 : 0;
    rect(x - 5 + lg, y - 6, 4, 6, '#3a2a1a'); rect(x + 1 - lg, y - 6, 4, 6, '#3a2a1a');
    if (phase === 'mine') {
      // pickaxe swing
      ctx.save(); ctx.translate(px(x + 4 * facing), px(y - 16)); ctx.rotate(facing * (-0.9 + swing * 1.5));
      rect(-1, -16, 3, 16, '#8a5a2a'); rect(-7, -18, 14, 4, '#c8ccd2');
      ctx.restore();
    }
    if (carrying) { rect(x - 6 - 8 * facing, y - 22, 9, 10, '#a8845a'); rect(x - 4 - 8 * facing, y - 25, 5, 4, c); }
  }

  // Per-biome lamp light: warm oil, cold electric, violet glow, ember red, gold torch, cyan, starlight.
  const LAMP = ['#ffd27a', '#dff2ff', '#c79bff', '#ff6a2a', '#ffcf5a', '#5ff2e0', '#e8dcff'];
  function drawShaftRow(i, sy) {
    const b = DM.biomeOf(i), B = DM.BIOMES[b];
    const sh = s.shafts[i];
    ctx.save(); ctx.translate(0, -SY()); ctx.fillStyle = tiles[b]; ctx.fillRect(0, rowY(i), W, ROW); ctx.restore();
    const ty = sy + TUN_TOP, fy = sy + TUN_FLOOR, x0 = TUN_X, x1 = faceX();
    // tunnel cavity
    rect(x0, ty, x1 - x0, fy - ty, shade(B.dark, 8));
    rect(x0, fy, x1 - x0, 6, shade(B.dark, -10));
    // back-wall texture
    for (let x = x0; x < x1; x += 16) rect(x + ((i * 7 + x) % 5), ty + 8 + ((x * 3) % 20), 6, 4, shade(B.dark, 18));
    // supports / pillars, one style per biome
    const lc = frost() ? FLAMP[b] : LAMP[b];
    if (frost()) drawFrostRow(i, b, sy, ty, fy, x0, x1, lc);
    else for (let x = x0 + 50; x < x1 - 30; x += 74) {
      if (b === 6) { rect(x, ty, 6, fy - ty, '#cfc4ff'); rect(x - 3, ty, 12, 4, '#efe8ff'); ctx.globalAlpha = 0.25; rect(x - 4, ty, 14, fy - ty, '#c77dff'); ctx.globalAlpha = 1; }
      else if (b === 5) { rect(x, ty, 8, fy - ty, '#26323e'); rect(x - 2, ty, 12, 5, '#3a4a5a'); for (let yy = ty + 12; yy < fy - 6; yy += 14) { ctx.globalAlpha = 0.5 + 0.5 * Math.sin(at * 4 - yy * 0.2 + i); rect(x + 2, yy, 4, 4, '#5ff2e0'); } ctx.globalAlpha = 1; }
      else if (b === 4) { rect(x, ty, 12, fy - ty, '#a89a6a'); rect(x - 3, ty, 18, 6, '#c8b880'); rect(x - 3, fy - 6, 18, 6, '#c8b880'); rect(x + 4, ty + 22, 4, 4, '#e8c45a'); }
      else if (b === 3) { rect(x, ty, 8, fy - ty, '#2a2a30'); rect(x - 2, ty, 12, 5, '#45454c'); rect(x, fy - 14, 8, 14, '#5a2a1a'); ctx.globalAlpha = 0.5 + 0.3 * Math.sin(at * 3 + x); rect(x, fy - 6, 8, 4, '#ff7a2a'); ctx.globalAlpha = 1; }
      else if (b === 2) { rect(x + 1, ty, 4, fy - ty, '#6a5a9a'); rect(x - 3, ty, 12, 4, '#8a78c8'); rect(x - 2, fy - 10, 10, 10, '#4a3b72'); rect(x, fy - 16, 6, 6, '#b98cff'); }
      else if (b === 1) { rect(x, ty, 8, fy - ty, '#5a6a7a'); rect(x + 2, ty, 4, fy - ty, '#3e4a56'); rect(x - 4, ty, 16, 5, '#6e7e8e'); rect(x - 4, fy - 4, 16, 4, '#6e7e8e'); }
      else { rect(x, ty, 6, fy - ty, '#7a4a22'); rect(x - 4, ty, 14 + 10, 5, '#5a3416'); }
      // lamp (ruins get a wall torch with a flickering flame)
      const fl = 0.85 + Math.sin(at * 7 + x) * 0.08 + (b === 4 || b === 3 ? Math.sin(at * 17 + x) * 0.06 : 0);
      ctx.globalAlpha = 0.18 * fl; rect(x - 20, ty + 4, 46, fy - ty - 4, lc); ctx.globalAlpha = 1;
      if (b === 4) { rect(x + 14, ty + 18, 4, 10, '#5a3416'); rect(x + 13, ty + 12 - fl * 2, 6, 6, '#ff9a2a'); rect(x + 14, ty + 10 - fl * 3, 4, 4, '#ffe08a'); }
      else rect(x + 1, ty + 6, 4, 5, shade(lc, 20));
    }
    // biome decor (Home Valley; Frostpeak's lives in drawFrostRow)
    if (frost()) { /* drawn above */ }
    else if (b === 0) {
      // roots hang from the ceiling, thinning out as you go down; the odd worm in the floor
      for (let x = x0 + 20; x < x1; x += 40 + i * 8) { rect(x, ty, 2, 8 + (x % 9) - i, '#4a3018'); rect(x + 2, ty + 6 + (x % 5), 4, 2, '#4a3018'); }
      const wx = x0 + 120 + ((i * 53) % 160) + Math.sin(at * 1.5 + i) * 8; if (wx < x1 - 30) { rect(wx, fy + 1, 10, 3, '#d98a8a'); rect(wx + 10, fy, 3, 3, '#c07070'); }
    }
    if (!frost() && b === 1) {
      // granite: stalactites and slow water drips into puddles
      for (let x = x0 + 34; x < x1 - 20; x += 58) { const h = 6 + ((x * 7 + i * 13) % 10); rect(x, ty, 8, h - 4, '#5a5f66'); rect(x + 2, ty + h - 4, 4, 4, '#6c727a'); }
      for (let k = 0; k < 2; k++) {
        const dx = x0 + 34 + 2 + ((k * 3 + i) % 5) * 58; if (dx > x1 - 30) continue;
        const per = 2.2 + k * 0.7, p = ((at + k * 1.1 + i * 0.37) % per) / per, h = 6 + ((dx - 2) * 7 + i * 13) % 10;
        if (p < 0.75) rect(dx, ty + h + p / 0.75 * (fy - ty - h - 4), 3, 4, '#9fd4ff');
        rect(dx - 8, fy - 1, 18, 2, '#6fa4c8aa');
        if (p >= 0.75) { const r = (p - 0.75) * 40; rect(dx - 2 - r, fy - 3, 3, 2, '#9fd4ff'); rect(dx + 2 + r, fy - 3, 3, 2, '#9fd4ff'); }
      }
    }
    if (!frost() && b === 2) {
      // crystal caves: violet wash, ceiling and floor clusters, floating glow motes
      ctx.globalAlpha = 0.12; rect(x0, ty, x1 - x0, fy - ty, '#b98cff'); ctx.globalAlpha = 1;
      for (let x = x0 + 30; x < x1 - 20; x += 46) { const c = DM.ORES[10 + (x % 5)][1]; ctx.globalAlpha = 0.85 + Math.sin(at * 2 + x) * 0.15; rect(x, ty, 6, 10, c); rect(x + 6, ty, 4, 6, c); rect(x - 4, ty, 4, 5, c); ctx.globalAlpha = 1; }
      for (let x = x0 + 70; x < x1 - 40; x += 92) { const c = DM.ORES[11 + ((x + i) % 4)][1]; rect(x, fy - 12, 5, 12, c); rect(x + 5, fy - 8, 4, 8, shade(c, 30)); rect(x - 4, fy - 6, 4, 6, shade(c, -20)); }
      for (let k = 0; k < 5; k++) { const mx = x0 + 20 + hash(k, i) * (x1 - x0 - 40) + Math.sin(at * 0.7 + k) * 10, my = ty + 14 + hash(i, k) * (fy - ty - 30) + Math.cos(at * 0.9 + k * 2) * 6; ctx.globalAlpha = 0.4 + 0.4 * Math.sin(at * 2 + k); rect(mx, my, 3, 3, '#efe2ff'); ctx.globalAlpha = 1; }
    }
    if (!frost() && b === 3) {
      // magma: red heat, lava seams top and bottom, rising embers
      ctx.globalAlpha = 0.14 + 0.04 * Math.sin(at * 1.3 + i); rect(x0, ty, x1 - x0, fy - ty, '#ff3a1a'); ctx.globalAlpha = 1;
      for (let x = x0 + 10; x < x1; x += 60) { const g = 0.6 + Math.sin(at * 3 + x) * 0.4; ctx.globalAlpha = g; rect(x, sy + ROW - 8, 30, 4, '#ff7a2a'); rect(x + 8, sy + 4, 4, 14, '#ff5a1a'); ctx.globalAlpha = 1; }
      for (let k = 0; k < 7; k++) { const per = 2.5 + hash(k, i) * 2, p = ((at + k * 0.9) % per) / per, ex = x0 + 20 + hash(i, k) * (x1 - x0 - 40) + Math.sin(at * 2 + k) * 6; ctx.globalAlpha = 1 - p; rect(ex, fy - 4 - p * (fy - ty - 8), 3, 3, p < 0.5 ? '#ffc24a' : '#ff6a2a'); ctx.globalAlpha = 1; }
    }
    if (!frost() && b === 6) {
      // Starfall Hollow: a night sky inside the rock, twinkling stars, drifting meteor shards
      for (let k = 0; k < 14; k++) {
        const sx = x0 + 10 + hash(k, i * 7) * (x1 - x0 - 40), syy = ty + 4 + hash(i, k * 3) * (fy - ty - 30);
        ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(at * (1 + hash(k, i)) + k));
        rect(sx, syy, k % 4 ? 2 : 4, k % 4 ? 2 : 4, k % 3 ? '#e8dcff' : '#fff3b0');
      }
      ctx.globalAlpha = 1;
      const mx = x0 + ((at * 40 + i * 97) % (x1 - x0 + 80)) - 40;
      rect(mx, ty + 10 + (i % 3) * 6, 6, 2, '#fff3b0'); rect(mx - 10, ty + 10 + (i % 3) * 6, 10, 2, '#c77dff88');
      // drifting meteor shards: dark rock with a faceted lit edge and a slow glint
      for (let k = 0; k < 3; k++) {
        const fx = Math.round(x0 + 60 + k * 130 + Math.sin(at + k) * 6), fyy = Math.round(sy + 6 + Math.cos(at * 0.8 + k) * 3);
        if (fx >= x1 - 40) continue;
        rect(fx + 2, fyy, 8, 2, '#30244f'); rect(fx, fyy + 2, 14, 4, '#30244f'); rect(fx + 4, fyy + 6, 8, 2, '#30244f');
        rect(fx + 2, fyy, 4, 2, '#8a74c8'); rect(fx, fyy + 2, 2, 4, '#6a58a8'); rect(fx + 10, fyy + 6, 2, 2, '#c77dff');
        const gl = Math.sin(at * 1.5 + k * 2.1 + i); if (gl > 0.85) rect(fx + 4, fyy + 2, 2, 2, '#fff3b0');
      }
    }
    if (!frost() && b === 5) {
      // the core: cyan glow, floor grating, energy pulses racing along the walls
      ctx.globalAlpha = 0.1 + 0.05 * Math.sin(at * 2 + i); rect(x0, ty, x1 - x0, fy - ty, '#5ff2e0'); ctx.globalAlpha = 1;
      for (let x = 0; x < W; x += 34) { ctx.globalAlpha = 0.4 + Math.sin(at * 2.5 + x * 0.1 + i) * 0.3; rect(x, sy + 4 + (x % 3) * 4, 18, 2, '#5ff2e0'); ctx.globalAlpha = 1; }
      for (let x = x0; x < x1; x += 12) rect(x, fy, 6, 3, '#2a8a8a');
      const px1 = x0 + ((at * 160 + i * 71) % (x1 - x0)); rect(px1, ty + 2, 14, 2, '#dffffb'); rect(px1 - 14, ty + 2, 14, 2, '#5ff2e088');
      // floating energy orbs: round pixel spheres with a halo, a faint tether to the floor and a spark in orbit
      for (let k = 0; k < 2; k++) {
        const ox = Math.round(x0 + 100 + k * 170 + Math.sin(at * 1.2 + k + i) * 14), oy = Math.round(ty + 26 + Math.sin(at * 1.7 + k * 2 + i) * 4);
        if (ox >= x1 - 40) continue;
        const pulse = 0.5 + 0.5 * Math.sin(at * 3 + k + i);
        ctx.globalAlpha = 0.12 + 0.08 * pulse; rect(ox - 1, oy + 8, 2, fy - oy - 8, '#5ff2e0'); rect(ox - 6, fy - 3, 12, 3, '#5ff2e0');
        ctx.globalAlpha = 0.18 + 0.12 * pulse; pxBall(ox, oy, 11, '#5ff2e0'); ctx.globalAlpha = 1;
        pxBall(ox, oy, 7, '#2fc8c0'); pxBall(ox, oy, 5, '#9ff8ee'); pxBall(ox - 1, oy - 1, 3, '#ffffff');
        const a = at * 2.4 + k * 3 + i; rect(ox + Math.round(Math.cos(a) * 12) - 1, oy + Math.round(Math.sin(a) * 5) - 1, 3, 3, '#dffffb');
      }
    }
    if (!frost() && b === 4) {
      // ruins: carved glyph panels on the back wall, a gold sheen, a broken statue head now and then
      ctx.globalAlpha = 0.08; rect(x0, ty, x1 - x0, fy - ty, '#e8c45a'); ctx.globalAlpha = 1;
      for (let x = x0 + 22; x < x1 - 40; x += 74) {
        rect(x, ty + 12, 22, 26, '#4a4128'); rect(x + 2, ty + 14, 18, 22, '#6e6343');
        const gk = (x + i * 3) % 4;
        rect(x + 5, ty + 17, 12, 2, '#e8c45a'); rect(x + 5 + gk * 3, ty + 19, 2, 8, '#e8c45a'); rect(x + 5, ty + 29 - (gk % 2) * 4, 12, 2, '#e8c45a');
      }
      if (i % 2) { const hx = x0 + 150 + (i * 37) % 80; if (hx < x1 - 50) { rect(hx, fy - 14, 16, 14, '#a89a6a'); rect(hx + 3, fy - 10, 3, 3, '#2b2617'); rect(hx + 10, fy - 10, 3, 3, '#2b2617'); rect(hx - 2, fy - 16, 20, 4, '#c8b880'); } }
    }
    // rock face with ore chunks
    const oc = DM.ORES[i][1];
    for (let k = 0; k < 6; k++) {
      const yy = ty + k * ((fy - ty) / 6);
      const jag = (hash(i, k) * 14) | 0;
      rect(x1 - 18 - jag, yy, 18 + jag, (fy - ty) / 6 + 1, B.rock2);
      if (hash(k, i + 3) < 0.6) rect(x1 - 14 - jag + 4, yy + 3, 6, 6, oc);
    }
    // stash crate
    const cx = x0 + 6;
    rect(cx, fy - 18, 26, 18, '#7a5a2a'); rect(cx, fy - 18, 26, 3, '#5a3a1a'); rect(cx + 11, fy - 18, 3, 18, '#5a3a1a');
    const ph = Math.min(18, Math.log10(1 + sh.stash) * 3);
    if (ph > 0.5) { rect(cx + 2, fy - 18 - ph, 22, ph, oc); rect(cx + 6, fy - 22 - ph * 0.6, 12, 4, shade(oc, 30)); }
    if (sh.stash >= 1) { ctx.font = 'bold 11px monospace'; ctx.textAlign = 'left'; ctx.fillStyle = '#000a'; const tx = DM.fmt(sh.stash); ctx.fillText(tx, cx + 1, fy - 25 - ph); ctx.fillStyle = '#ffe7b0'; ctx.fillText(tx, cx, fy - 26 - ph); }
    // miners
    const working = sh.foreman || sh.work > 0;
    const nW = DM.shaftWorkers(sh.level);
    const homeX = x0 + 44, faceStop = x1 - 34;
    for (let k = 0; k < nW; k++) {
      const off = k / nW;
      if (!working) { drawMiner(homeX + k * 14, fy, 'idle', 0, false, oc, 1); continue; }
      const per = 4, t = ((at / per + off + i * 0.13) % 1);
      const fx = faceStop - k * 8;
      if (t < 0.3) drawMiner(homeX + (fx - homeX) * (t / 0.3), fy, 'walk', 0, false, oc, 1);
      else if (t < 0.6) { const sw = Math.abs(Math.sin((t - 0.3) / 0.3 * Math.PI * 3)); drawMiner(fx, fy, 'mine', sw, false, oc, 1); if (sw > 0.97 && Math.random() < 0.3) spark(fx + 10, fy - 18 + SY() - sy + rowY(i), oc); }
      else if (t < 0.95) drawMiner(fx - (fx - homeX) * ((t - 0.6) / 0.35), fy, 'walk', 0, true, oc, -1);
      else drawMiner(homeX, fy, 'idle', 0, false, oc, -1);
    }
    if (sh.foreman) drawForeman(x0 + 32 + 6, fy - 0);
    else if (!working) { ctx.fillStyle = '#fff8'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'left'; ctx.fillText('z z', homeX + 6, fy - 36 - Math.sin(at * 2) * 3); }
  }
  // a round pixel ball centred on (cx, cy), radius r, drawn in 2px rows so it stays chunky
  function pxBall(cx, cy, r, col) {
    ctx.fillStyle = col;
    for (let y = -r; y < r; y += 2) { const yy = y + 1, w = Math.round(Math.sqrt(Math.max(0, r * r - yy * yy))); if (w > 0) ctx.fillRect(cx - w, cy + y, w * 2, 2); }
  }
  // Frostpeak tunnels: ice pillars, icicles, snow drifts, and one living detail per band.
  const FLAMP = ['#eaf6ff', '#bfe9ff', '#7ff0ff', '#ffb08a', '#fff0d0', '#9ff6ff', '#7dff9a'];
  function drawFrostRow(i, b, sy, ty, fy, x0, x1, lc) {
    ctx.globalAlpha = 0.1; rect(x0, ty, x1 - x0, fy - ty, '#cfeaff'); ctx.globalAlpha = 1;
    if (b === 6) { // aurora ribbons across the roof
      for (let x = x0; x < x1; x += 8) { const yy = ty + 10 + Math.sin(at * 0.8 + x * 0.03 + i) * 6; ctx.globalAlpha = 0.35 + 0.2 * Math.sin(at + x * 0.05); rect(x, yy, 8, 4, '#7dff9a'); rect(x, yy + 5, 8, 3, '#c77dff'); } ctx.globalAlpha = 1;
    }
    for (let x = x0 + 50; x < x1 - 30; x += 74) {
      ctx.globalAlpha = 0.75; rect(x, ty, 8, fy - ty, b === 3 ? '#5a5a66' : '#bfe0f4'); ctx.globalAlpha = 1;
      rect(x + 2, ty, 2, fy - ty, '#ffffff88'); rect(x - 3, ty, 14, 4, '#e8f6ff');
      const fl = 0.85 + Math.sin(at * 5 + x) * 0.08;
      ctx.globalAlpha = 0.16 * fl; rect(x - 20, ty + 4, 46, fy - ty - 4, lc); ctx.globalAlpha = 1;
      rect(x + 2, ty + 6, 4, 5, lc);
    }
    for (let x = x0 + 14; x < x1 - 10; x += 22) { const h = 4 + ((x * 5 + i * 11) % 9); rect(x, ty, 4, h, '#dff2ff'); rect(x + 1, ty + h, 2, 3, '#ffffff'); }
    for (let x = x0; x < x1; x += 10) rect(x, fy - 3 - ((x * 3 + i) % 3), 10, 3 + ((x * 3 + i) % 3), b === 3 ? '#6a6a74' : '#f2f8ff');
    if (b === 0) for (let k = 0; k < 10; k++) { const fx = x0 + (hash(k, i) * (x1 - x0) + Math.sin(at + k) * 10), fyy = ty + ((at * 14 + hash(i, k) * 80) % (fy - ty)); rect(fx, fyy, 2, 2, '#ffffff'); }
    if (b === 1) { const gx = x0 + ((at * 70 + i * 90) % (x1 - x0 + 60)) - 30; ctx.globalAlpha = 0.25; for (let k = 0; k < 6; k++) rect(gx + k * 3, ty + 4 + k * 10, 6, 10, '#ffffff'); ctx.globalAlpha = 1; }
    if (b === 2) { rect(x0, fy - 8, x1 - x0, 5, '#3a8aa8'); for (let k = 0; k < 2; k++) { const fx = x0 + ((at * (18 + k * 7) + i * 60 + k * 140) % (x1 - x0 - 20)); rect(fx, fy - 7, 10, 3, '#1f5a70'); rect(fx - 3, fy - 8, 3, 5, '#1f5a70'); } }
    if (b === 3) for (let x = x0 + 90; x < x1 - 30; x += 140) { rect(x, fy - 6, 14, 6, '#2a2a33'); for (let k = 0; k < 4; k++) { const p = ((at * 0.6 + k * 0.25 + x * 0.01) % 1); ctx.globalAlpha = 0.5 * (1 - p); rect(x + 2 + Math.sin(at * 2 + k) * 4 - p * 6, fy - 10 - p * (fy - ty - 16), 10 + p * 12, 8, '#f4f0f0'); } ctx.globalAlpha = 1; }
    if (b === 4) for (let x = x0 + 130; x < x1 - 40; x += 150) { rect(x, fy - 8, 20, 4, '#f2e8d0'); rect(x + 18, fy - 14, 4, 8, '#f2e8d0'); rect(x + 20, fy - 18, 4, 4, '#e2d8c0'); rect(x - 6, fy - 6, 8, 6, '#d8ccb0'); }
    if (b === 5) { const p = 0.5 + 0.5 * Math.sin(at * 1.6 + i); ctx.globalAlpha = 0.08 + 0.08 * p; rect(x0, ty, x1 - x0, fy - ty, '#9ff6ff'); ctx.globalAlpha = 1; for (let x = x0 + 110; x < x1 - 40; x += 160) { rect(x, fy - 22, 8, 22, '#9ff6ff'); rect(x + 8, fy - 14, 6, 14, '#cff8ff'); rect(x - 5, fy - 12, 5, 12, '#6fd8ea'); } }
  }
  function spark(wx, wy, c) {
    particles.push({ x: wx, y: wy, vx: (Math.random() - 0.3) * 120, vy: -Math.random() * 120, life: 0.4, c, sz: 4 });
  }

  function drawLiftShaft(top, bottom) {
    // vertical shaft from ground to the dig row
    const x = LIFT_X;
    const y0 = Math.max(top, 0), y1 = Math.min(bottom, H);
    if (y1 <= y0) return;
    rect(x, y0, LIFT_W, y1 - y0, '#140d08');
    rect(x + 6, y0, 3, y1 - y0, '#4a4a50'); rect(x + LIFT_W - 9, y0, 3, y1 - y0, '#4a4a50');
    for (let yy = Math.floor((y0 - top) / 40) * 40 + top; yy < y1; yy += 40) rect(x, yy, LIFT_W, 3, '#2a1a10');
  }
  function liftCabinY() {
    // world y of cabin floor
    const n = s.shafts.length;
    const topY = GROUND;
    if (!n) return topY;
    const bottomY = rowY(n - 1) + TUN_FLOOR;
    if (!liftWorking()) return topY;
    const per = 3 + 0.35 * n;
    const t = (at % per) / per;
    const f = t < 0.5 ? t * 2 : (1 - t) * 2;
    const e = f * f * (3 - 2 * f);
    return topY + (bottomY - topY) * e;
  }
  function drawCabin(sy) {
    const x = LIFT_X + 6, w = LIFT_W - 12;
    rect(LIFT_X + LIFT_W / 2 - 1, -SY() + GROUND - 124, 2, sy - (-SY() + GROUND - 124) - 40, '#bbb');
    rect(x, sy - 40, w, 40, '#9a6a3a'); rect(x, sy - 40, w, 4, '#5a3416'); rect(x, sy - 4, w, 4, '#5a3416');
    rect(x + 4, sy - 34, w - 8, 28, '#2a1a10');
    const full = s.shafts.reduce((a, b) => a + b.stash, 0) > 1;
    if (liftWorking() && full) { const c = topOreColor(); rect(x + 6, sy - 16, w - 12, 10, c); rect(x + 12, sy - 20, w - 24, 4, shade(c, 30)); }
  }

  // Below the dig row: a glimpse of the next band's rock fading into the dark, with a sign saying
  // where it starts (its name stays ??? until you've been that deep once); plain bedrock once all shafts are open.
  function drawDeepPreview(y, n, b) {
    const nb = n >= DM.NSHAFTS ? -1 : b + 1 < DM.BIOMES.length ? b + 1 : -1;
    if (nb >= 0) { ctx.save(); ctx.translate(0, -SY()); ctx.fillStyle = tiles[nb]; ctx.fillRect(0, digY() + DIG, W, 160); ctx.restore(); }
    else rect(0, y, W, 160, '#14100c');
    // jagged seam between the bands, then darkness deepening downwards
    const seam = nb >= 0 ? DM.BIOMES[nb].dark : '#0a0705';
    for (let x = 0; x < W; x += 12) rect(x, y, 12, 4 + ((x * 7 + n * 3) % 5) * 2, seam);
    for (let k = 0; k < 8; k++) { ctx.globalAlpha = 0.35 + k * 0.085; rect(0, y + 8 + k * 19, W, 20, '#0a0705'); }
    ctx.globalAlpha = 1;
    let line1, line2, col;
    if (nb >= 0) {
      const at0 = nb * 5 + 1, known = DM.siteBest(s, s.site) >= at0, B = DM.BIOMES[nb];
      line1 = '▼ ' + (known ? B.name : '???') + ' · shaft ' + at0;
      line2 = (at0 - n - 1) + ' more shaft' + (at0 - n - 1 === 1 ? '' : 's') + ' to dig';
      col = known ? B.accent : '#b8a890';
    } else if (n < DM.NSHAFTS) {
      line1 = '▼ The deepest band'; line2 = 'Shaft ' + DM.NSHAFTS + ' is the last one'; col = DM.BIOMES[b].accent;
    } else return; // the dig row itself already says Bedrock / Permafrost
    ctx.textAlign = 'center'; ctx.font = 'bold 13px monospace';
    ctx.fillStyle = '#000c'; ctx.fillText(line1, W / 2 + 1, y + 55); ctx.fillStyle = col; ctx.fillText(line1, W / 2, y + 54);
    ctx.font = '11px monospace'; ctx.fillStyle = '#cbbfa8aa'; ctx.fillText(line2, W / 2, y + 72);
  }

  function drawDigRow(sy) {
    const n = s.shafts.length;
    const b = DM.biomeOf(Math.min(DM.NSHAFTS - 1, n));
    ctx.save(); ctx.translate(0, -SY()); ctx.fillStyle = tiles[b]; ctx.fillRect(0, digY(), W, DIG + 160); ctx.restore();
    drawDeepPreview(sy + DIG, n, b);
    if (n >= DM.NSHAFTS) return;
    // dig face with cracks by progress
    const cx = W / 2, cy = sy + 92;
    rect(cx - 70, cy - 26, 140, 52, DM.BIOMES[b].dark);
    rect(cx - 60, cy - 20, 120, 40, DM.BIOMES[b].rock2);
    const oc = DM.ORES[n][1];
    for (let k = 0; k < 5; k++) rect(cx - 50 + k * 22, cy - 10 + (k % 2) * 12, 8, 8, oc);
    ctx.fillStyle = '#0008';
    for (let k = 0; k < s.digProgress; k++) { const a = k * 0.7; ctx.fillRect(px(cx + Math.cos(a) * (8 + k * 4)), px(cy + Math.sin(a) * (4 + k * 2)), 10, 4); }
    // pickaxe icon swinging
    ctx.save(); ctx.translate(cx + 78, cy - 6); ctx.rotate(Math.sin(at * 4) * 0.4 - 0.6);
    rect(-2, -22, 4, 26, '#8a5a2a'); rect(-12, -26, 24, 6, '#c8ccd2'); ctx.restore();
  }

  function draw() {
    const st = SY();
    ctx.setTransform(dpr * Z, 0, 0, dpr * Z, 0, 0);
    ctx.clearRect(0, 0, FW, H);
    if (OX > 0) {
      // side margins: sky above ground, rock below, dimmed
      const g = ctx.createLinearGradient(0, -st, 0, GROUND - st);
      g.addColorStop(0, frost() ? '#6f95c8' : '#3b6fa8'); g.addColorStop(1, frost() ? '#f4dff0' : '#f0b77a');
      ctx.fillStyle = g; ctx.fillRect(0, -st, FW, GROUND);
      const n = s.shafts.length;
      ctx.save(); ctx.translate(OX, -st); // same pattern origin as the column, so the rock lines up
      for (let i = -1; i <= n; i++) {
        const y0 = i < 0 ? GROUND : rowY(i), h = i < 0 ? SURF - GROUND : i === n ? DIG : ROW;
        ctx.fillStyle = tiles[DM.biomeOf(Math.max(0, Math.min(DM.NSHAFTS - 1, i)))];
        ctx.fillRect(-OX, y0, FW, h);
      }
      // the deep preview band continues into the margins
      const nb = n >= DM.NSHAFTS ? -1 : DM.biomeOf(Math.min(DM.NSHAFTS - 1, n)) + 1;
      ctx.fillStyle = nb > 0 && nb < DM.BIOMES.length ? tiles[nb] : '#14100c'; ctx.fillRect(-OX, digY() + DIG, FW, 160);
      ctx.fillStyle = '#0a0705b3'; ctx.fillRect(-OX, digY() + DIG, FW, 160);
      ctx.restore();
      ctx.save(); ctx.translate(OX, 0); drawHills(-st, -OX, FW - OX); ctx.restore();
      rect(0, GROUND - st, FW, 8, frost() ? '#f4f8ff' : '#5fa83f'); rect(0, GROUND - st + 8, FW, 4, frost() ? '#b8cce0' : '#3f7a2a');
      ctx.fillStyle = '#0000004d'; ctx.fillRect(0, GROUND - st + 12, OX, H); ctx.fillRect(OX + W, GROUND - st + 12, FW - OX - W, H);
      // column edge shadows
      const eg = ctx.createLinearGradient(OX - 14, 0, OX, 0); eg.addColorStop(0, '#0000'); eg.addColorStop(1, '#0006');
      ctx.fillStyle = eg; ctx.fillRect(OX - 14, Math.max(0, GROUND - st + 12), 14, H);
      const eg2 = ctx.createLinearGradient(OX + W, 0, OX + W + 14, 0); eg2.addColorStop(0, '#0006'); eg2.addColorStop(1, '#0000');
      ctx.fillStyle = eg2; ctx.fillRect(OX + W, Math.max(0, GROUND - st + 12), 14, H);
      ctx.translate(OX, 0);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    }
    const n = s.shafts.length;
    // surface
    if (st < SURF) drawSurface(-st);
    for (let i = 0; i < n; i++) {
      const sy = rowY(i) - st;
      if (sy > H || sy + ROW < 0) continue;
      drawShaftRow(i, sy);
    }
    const dy = digY() - st;
    if (dy < H) drawDigRow(dy);
    drawLiftShaft(GROUND + 12 - st, (n ? rowY(n - 1) + ROW : GROUND + 40) - st);
    if (st < SURF) { rect(LIFT_X, GROUND - st, LIFT_W, 12, '#140d08'); }
    drawCabin(liftCabinY() - st);
    drawEvent(st);
    // particles
    for (const p of particles) { ctx.globalAlpha = Math.min(1, p.life * 2); rect(p.x, p.y - st, p.sz, p.sz, p.c); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of floaters) {
      const y = f.y - st; if (y < -20 || y > H + 20) continue;
      const a = Math.min(1, f.life / (f.max * 0.35));
      const grow = f.big ? 1 + Math.max(0, f.life - f.max + 0.2) * 1.5 : 1;
      ctx.globalAlpha = a; ctx.font = 'bold ' + Math.round((f.big ? 16 : 13) * grow) + 'px monospace';
      const hw = ctx.measureText(f.text).width / 2 + 6, x = Math.max(hw, Math.min(W - hw, f.x));
      ctx.fillStyle = '#000c'; ctx.fillText(f.text, x + 1, y + 2); ctx.fillStyle = f.c; ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }


  // ---------- Mine events ----------
  let ev = null, evEl = null, evWait = DM.EVENT_FIRST[0] + Math.random() * (DM.EVENT_FIRST[1] - DM.EVENT_FIRST[0]);
  function visibleShafts() {
    const st = SY(), out = [];
    // a shaft counts as on screen when its tunnel is clear of the top bar and the bottom chip
    for (let i = 0; i < s.shafts.length; i++) { const y = rowY(i) - st; if (y + TUN_TOP > 64 && y + TUN_FLOOR < H - 70) out.push(i); }
    return out;
  }
  function nearestShaft() {
    const mid = SY() + H / 2;
    let best = 0, bd = Infinity;
    for (let i = 0; i < s.shafts.length; i++) { const d = Math.abs(rowY(i) + ROW / 2 - mid); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function spawnEvent() {
    const n = s.shafts.length;
    if (!n) return;
    const vis = visibleShafts();
    const pickShaft = () => (vis.length ? vis[Math.floor(Math.random() * vis.length)] : nearestShaft());
    const surfaceOnScreen = SY() < GROUND - 60;
    let r = Math.random();
    // Looking at the surface with no shaft on screen: the buyer is the event you can see.
    if (surfaceOnScreen && !vis.length && s.wh.foreman) r = 0;
    const type = DM.rollEventType(s, r);
    ev = { type, t: DM.EVENTS[type].life };
    if (type !== 'buyer') ev.shaft = pickShaft();
    ev.x = 70 + Math.random() * Math.max(40, W - TUN_X - 200);
    placeEvent();
    tone(1320, 0.12, 'sine', 0.04); setTimeout(() => tone(1760, 0.14, 'sine', 0.04), 90);
  }
  function evWorld() {
    if (!ev) return null;
    if (ev.type === 'buyer') return { x: Math.round(W * 0.42) - 34, y: GROUND - 58, w: 76, h: 58 };
    return { x: TUN_X + ev.x, y: rowY(ev.shaft) + TUN_TOP + 4, w: 56, h: 56 };
  }
  function placeEvent() {
    if (evEl) { evEl.remove(); evEl = null; }
    const nav = $('evNav'); if (nav) nav.remove();
    if (ev && ev.shaft != null && ev.shaft >= s.shafts.length) ev = null;
    if (!ev) return;
    const p = evWorld();
    evEl = el('button', 'tapzone evzone', rowsEl);
    evEl.setAttribute('aria-label', DM.EVENTS[ev.type].name);
    Object.assign(evEl.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px', zIndex: 2 });
    evEl.onclick = e => { e.stopPropagation(); catchEv(e); };
    const b = el('button', 'evNav', document.body); b.id = 'evNav';
    b.textContent = '✨ ' + DM.EVENTS[ev.type].name + (ev.type === 'buyer' ? ' at the surface' : ' · shaft ' + (ev.shaft + 1));
    b.onclick = () => { const q = evWorld(); toTop(q.y - H / 2); };
  }
  function catchEv(e) {
    if (!ev) return;
    const res = DM.catchEvent(s, ev);
    const p = evWorld();
    for (let k = 0; k < 18; k++) particles.push({ x: p.x + p.w / 2, y: p.y + p.h / 2, vx: (Math.random() - 0.5) * 300, vy: -Math.random() * 280, life: 0.9, c: k % 2 ? '#ffe066' : '#fff6c0', sz: 4 });
    sfx.big();
    if (res.cash) { pop(e, '+◆' + DM.fmt(res.cash)); toast('⛏ <b>Ore Vein!</b> +◆' + DM.fmt(res.cash)); }
    if (res.relic) relicFound(res.relic);
    if (res.boost) toast('🐴 <b>Big Buyer!</b> Ore sells ×3 for 30 seconds.');
    ev = null; placeEvent(); afterBuy();
  }
  function tickEvent(dt) {
    if (ev) { ev.t -= dt; if (ev.t <= 0) { ev = null; placeEvent(); } return; }
    if (!s.shafts.length || s.runEarned < 100) return;
    evWait -= dt;
    if (evWait <= 0) { evWait = DM.EVENT_GAP[0] + Math.random() * (DM.EVENT_GAP[1] - DM.EVENT_GAP[0]); spawnEvent(); }
  }
  function drawEvent(st, surfaceLayer) {
    if (!ev || (ev.type === 'buyer') !== !!surfaceLayer) return;
    const p = evWorld(), x = p.x, y = p.y - st;
    if (y > H || y + p.h < 0) return;
    const fade = ev.t < 3 ? (Math.sin(at * 20) > 0 ? 1 : 0.35) : 1;
    ctx.globalAlpha = fade;
    if (ev.type === 'vein') {
      const c = DM.ORES[ev.shaft][1];
      rect(x + 8, y + 18, 40, 26, shade(DM.BIOMES[DM.biomeOf(ev.shaft)].rock2, 10));
      for (let k = 0; k < 6; k++) rect(x + 12 + (k % 3) * 11, y + 20 + Math.floor(k / 3) * 11, 8, 8, k % 2 ? c : '#ffe066');
    } else if (ev.type === 'lantern') {
      const b = Math.sin(at * 3) * 4;
      ctx.globalAlpha = fade * 0.25; rect(x - 4, y + 2 + b, 64, 52, '#ffd27a'); ctx.globalAlpha = fade;
      rect(x + 24, y + 6 + b, 8, 4, '#3a2a1a'); rect(x + 18, y + 10 + b, 20, 26, '#7a5a2a'); rect(x + 21, y + 13 + b, 14, 20, '#ffe066'); rect(x + 18, y + 36 + b, 20, 4, '#3a2a1a');
    } else {
      // buyer wagon: parked a little back from the path so the cart workers pass in front of it
      const by = y + p.h - 6;
      rect(x + 18, by - 30, 50, 20, '#8a5a2a'); rect(x + 18, by - 34, 50, 4, '#5a3416');
      rect(x + 22, by - 10, 10, 10, '#222'); rect(x + 54, by - 10, 10, 10, '#222');
      rect(x + 2, by - 26, 16, 14, '#b07a4a'); rect(x - 4, by - 32, 10, 10, '#b07a4a'); rect(x + 4, by - 12, 4, 12, '#6a4a2a'); rect(x + 12, by - 12, 4, 12, '#6a4a2a');
      rect(x + 60, by - 58, 3, 28, '#5a3416'); rect(x + 63, by - 58, 18, 12, Math.sin(at * 6) > 0 ? '#ffd23f' : '#ffb000');
      ctx.fillStyle = '#2a1a0e'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.fillText('×3', x + 65, by - 49);
    }
    // sparkles
    for (let k = 0; k < 3; k++) { const a = at * 3 + k * 2.1; rect(x + p.w / 2 + Math.cos(a) * 26, y + p.h / 2 + Math.sin(a) * 20, 4, 4, '#fff6c0'); }
    ctx.globalAlpha = 1;
  }

  // ---------- Loop ----------
  let last = performance.now(), saveT = 0;
  let lastCt = 0;
  function frame(now) {
    let dt = (now - last) / 1000; last = now;
    if (dt > 1) dt = 1; // long gaps are handled by visibility/offline logic
    if (!paused) {
      at += dt;
      let left = dt;
      const e0 = s.runEarned;
      while (left > 0) { const h = Math.min(0.1, left); const f = DM.step(s, h); if (f && f.length) f.forEach(relicFound); left -= h; }
      for (let k = particles.length - 1; k >= 0; k--) {
        const p = particles[k]; p.life -= dt; p.vy += 600 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.life <= 0) particles.splice(k, 1);
      }
      saleAcc += Math.max(0, s.runEarned - e0);
      saleT += dt;
      if (saleT >= 1.2) {
        if (saleAcc > 0 && SY() < SURF) {
          const wx = W - 140;
          floatText(wx + 64 + (Math.random() - 0.5) * 30, GROUND - 46, '+◆' + DM.fmt(saleAcc), '#ffd76a', false);
          burst(wx + 64, GROUND - 30, 3, ['#ffd76a', '#ffb43a'], 160);
          if (saleAcc > s.cash * 0.02) sfx.coin();
        }
        saleAcc = 0; saleT = 0;
      }
      for (let k = floaters.length - 1; k >= 0; k--) { const f = floaters[k]; f.life -= dt; f.y -= (f.big ? 26 : 38) * dt; if (f.life <= 0) floaters.splice(k, 1); }
      tickEvent(dt);
      const cr = DM.tickContract(s, dt); if (cr) onContract(cr);
      const xr = DM.tickExp(s, dt); if (xr) expBack(xr);
      saveT += dt;
      if (saveT > 5) { saveT = 0; save(); for (const a of DM.checkAch(s)) { toast('🏆 <b>' + a.name + '</b> — ' + a.desc); sfx.big(); } }
    }
    if (s.shafts.length !== builtFor) buildRows(true);
    refreshUI(false);
    const t0 = performance.now();
    draw();
    if (OX > 0) ctx.restore();
    perf.push(performance.now() - t0); if (perf.length > 240) perf.shift();
    updateJump();
    if (now - lastCt > 250) { lastCt = now; contractUI(); expUI(); }
    requestAnimationFrame(frame);
  }

  // ⬇ goes to the dig face, ⬆ back to the surface; hidden when the whole mine fits on screen
  function jumpDown() { const maxS = view.scrollHeight - view.clientHeight; return view.scrollTop < maxS / 2; }
  function updateJump() {
    const j = $('jump');
    const maxS = view.scrollHeight - view.clientHeight;
    j.textContent = jumpDown() ? '⬇' : '⬆';
    j.style.display = maxS > 120 ? '' : 'none';
  }
  $('jump').onclick = () => {
    view.scrollTo({ top: jumpDown() ? view.scrollHeight - view.clientHeight : 0, behavior: 'smooth' });
  };

  // ---------- Panels ----------
  function openModal(title, html) { $('mTitle').textContent = title; $('mBody').innerHTML = html; $('modal').classList.remove('hidden'); }
  function closeModal() { $('modal').classList.add('hidden'); modalKind = ''; }
  let modalKind = '';
  $('mClose').onclick = closeModal;
  $('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(); });

  function shopHtml() {
    let h = '<p class="p">One-time upgrades for this mine. They reset when you sell it.</p>';
    let lockedShown = 0;
    for (const u of DM.SHOP) {
      const owned = !!s.shop[u.id], locked = s.shafts.length < u.at, cost = DM.shopCost(u);
      if (locked) { if (lockedShown++ >= 2) continue; h += '<div class="item locked"><div class="t"><b>🔒 ' + u.name + '</b><span>Open shaft ' + u.at + ' to unlock</span></div></div>'; continue; }
      h += '<div class="item' + (owned ? ' owned' : '') + '"><div class="t"><b>' + u.name + '</b><span>' + u.desc + '</span></div>' +
        (owned ? '<span>✓ Owned</span>' : '<button data-shop="' + u.id + '" class="' + (cost > s.cash ? 'no' : '') + '">◆ ' + DM.fmt(cost) + '</button>') + '</div>';
    }
    return h;
  }
  function showShop() { modalKind = 'shop'; openModal('Shop', shopHtml()); }
  $('mBody').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.shop) { if (DM.buyShop(s, b.dataset.shop)) { sfx.buy(); afterBuy(); showShop(); } else sfx.no(); }
    if (b.id === 'doSell') doSell(b);
    if (b.dataset.expb != null) { expPick = +b.dataset.expb; sfx.kick(); showExp(); }
    if (b.dataset.expgo) {
      const kind = b.dataset.expgo, B = DM.BIOMES[expPick];
      if (DM.startExp(s, kind, expPick)) { sfx.buy(); closeModal(); toast('🧭 <b>Crew sent to ' + B.name + '!</b> Back in ' + DM.fmtTime(DM.EXPS[kind].secs) + ', even while you are away.'); save(); expUI(); }
      else sfx.no();
    }
    if (b.dataset.site != null) { s.nextSite = +b.dataset.site; sfx.kick(); save(); showSell(); }
    if (b.id === 'okOff') closeModal();
    if (b.dataset.wing != null) {
      const wb = +b.dataset.wing, ws = +(b.dataset.wsite || 0), WB = DM.SITES[ws].biomes[wb];
      if (DM.openWing(s, wb, ws)) {
        sfx.biome(); DM.checkAch(s).forEach(a => toast('🏆 <b>' + a.name + '</b> ' + a.desc));
        toast('🏛 <b>' + WB.name + ' Wing opened!</b> Ore sells ×' + DM.BAL.WING + ' forever.');
        floatText(museumX(), GROUND - 70, '🏛 ×' + DM.BAL.WING, WB.accent, true);
        for (let k = 0; k < 24; k++) particles.push({ x: museumX(), y: GROUND - 40, vx: (Math.random() - 0.5) * 300, vy: -Math.random() * 300, life: 1, c: WB.accent, sz: 4 });
        afterBuy(); showAch(); save();
      } else sfx.no();
    }
  });
  $('bShop').onclick = showShop;

  function relicFound(g) {
    sfx.big();
    toast('💎 <b>Relic found: ' + g.relic.name + '</b>' + (g.tier > 1 ? ' (tier ' + g.tier + ')' : '') + ' · +5% ore sales forever');
    if (g.tier === 1 && DM.wingReady(s, g.relic.biome, g.relic.site)) setTimeout(() => toast('🏛 <b>Set complete!</b> The ' + DM.SITES[g.relic.site].biomes[g.relic.biome].name + ' Wing can open at the museum (🏆).'), 1200);
    else if (g.relic.site === 1 && g.tier === 1 && DM.FROST_RELIC_LIST.filter(r => s.relics[r.id]).length === 1) setTimeout(() => toast('❄ <b>A Frostpeak relic!</b> Frostpeak has 21 relics of its own and an Ice Hall at the museum.'), 1200);
    else if (Object.keys(s.relics).length === 1 && g.tier === 1) setTimeout(() => toast('🏛 A <b>museum</b> went up next to the mine. Tap it to see your relics.'), 1200);
    const sh = g.relic.site === s.site ? s.shafts.findIndex((x, i) => x.foreman && DM.biomeOf(i) === g.relic.biome) : -1;
    if (sh >= 0) floatText(TUN_X + 90, rowY(sh) + TUN_FLOOR - 50, '💎 ' + g.relic.name, DM.BIOMES[g.relic.biome].accent, true);
    if (sh >= 0) for (let k = 0; k < 16; k++) particles.push({ x: TUN_X + 20, y: rowY(sh) + TUN_FLOOR - 30, vx: (Math.random() - 0.5) * 260, vy: -Math.random() * 260, life: 0.9, c: DM.BIOMES[g.relic.biome].accent, sz: 4 });
    afterBuy();
  }
  // Each site has its own relics and its own museum wings (Home Valley wings, Frostpeak's Ice Hall).
  const frostKnown = () => DM.siteOpen(s, 1) || s.site === 1 || DM.FROST_RELIC_LIST.some(r => s.relics[r.id]);
  function siteSeen(site, b) { return site === 1 ? DM.siteBest(s, 1) > b * 5 || DM.FROST_RELICS[b].some(r => s.relics[r.id]) || DM.wingOpen(s, b, 1) : s.stats.bestShafts > b * 5 || DM.RELICS[b].some(r => s.relics[r.id]) || DM.wingOpen(s, b, 0); }
  function wingRows(site) {
    const SB = DM.SITES[site].biomes;
    let h = '';
    for (let b = 0; b < SB.length; b++) {
      const B = SB[b], seen = siteSeen(site, b), open = DM.wingOpen(s, b, site), ready = DM.wingReady(s, b, site);
      const have = DM.relicSet(site)[b].filter(r => s.relics[r.id]).length;
      const name = seen ? B.name + ' Wing' : 'Unknown Wing';
      let btn;
      if (open) btn = '<button class="owned" disabled>Open ✓</button>';
      else if (ready) btn = '<button data-wing="' + b + '" data-wsite="' + site + '"' + (s.cash >= DM.wingCost(b) ? '' : ' class="no"') + '>◆' + DM.fmt(DM.wingCost(b)) + '</button>';
      else btn = '<button class="no" disabled>' + have + '/3 relics</button>';
      h += '<div class="item"><div class="t"><b style="color:' + (open || ready ? B.accent : 'inherit') + '">' + name + '</b><span>' + (open ? 'On display. ×' + DM.BAL.WING + ' ore sales.' : ready ? 'All three relics found. Open the wing!' : 'Needs all three relics from ' + (seen ? B.name : 'deeper down') + (site === 1 ? ' at Frostpeak' : '') + '.') + '</span></div>' + btn + '</div>';
    }
    return h;
  }
  function museumHtml() {
    const fk = frostKnown();
    let h = '<p class="p">🏛 <b>Museum</b>: when all three relics from a biome are found, open its wing. Each open wing: ore sells <b>×' + DM.BAL.WING + '</b>, kept forever. Now ×' + DM.wingMult(s).toFixed(2) + '.</p>';
    const order = s.site === 1 ? [1, 0] : (fk ? [0, 1] : [0]);
    for (const site of order) h += (fk ? '<h3 class="mh">' + (site === 1 ? '❄ Ice Hall · Frostpeak' : '⛰ Home Valley wings') + ' <small>' + DM.wingCount(s, site) + '/7</small></h3>' : '') + '<div class="shop">' + wingRows(site) + '</div>';
    return h;
  }
  function relicCards(site) {
    let h = '<div class="ach">';
    const SB = DM.SITES[site].biomes;
    for (const r of [].concat.apply([], DM.relicSet(site))) {
      const t = s.relics[r.id] || 0, B = SB[r.biome];
      h += '<div class="' + (t ? 'got' : '') + '"><b style="color:' + (t ? B.accent : 'inherit') + '">' + (t ? '💎 ' + r.name : '❔ ' + (siteSeen(site, r.biome) ? B.name : 'Deeper down')) + '</b>' + (t ? '★'.repeat(t) + '☆'.repeat(DM.RELIC_MAX - t) : 'Not found yet') + '</div>';
    }
    return h + '</div>';
  }
  function relicHtml() {
    const fk = frostKnown(), list = fk ? DM.ALL_RELICS : DM.RELIC_LIST;
    const kinds = list.filter(r => s.relics[r.id]).length;
    let h = '<p class="p">💎 Relics: ' + kinds + ' of ' + list.length + ' found · ' + DM.relicTiers(s) + ' of ' + (list.length * DM.RELIC_MAX) + ' tiers · ore sells ×' + DM.relicMult(s).toFixed(2) + '. Shafts with a foreman turn them up now and then; repeat finds raise the tier. Relics stay when you sell the mine.' + (fk ? ' Each site digs up its own relics.' : '') + '</p>';
    const order = s.site === 1 ? [1, 0] : (fk ? [0, 1] : [0]);
    for (const site of order) h += (fk ? '<h3 class="mh">' + (site === 1 ? '❄ Frostpeak relics' : '⛰ Home Valley relics') + '</h3>' : '') + relicCards(site);
    return h;
  }
  function showAch() {
    modalKind = 'ach';
    // Site achievements stay hidden until that site opens (or one is already earned).
    const list = DM.ACH.filter(a => !a.site || s.ach[a.id] || frostKnown()), hidden = DM.ACH.length - list.length;
    const got = list.filter(a => s.ach[a.id]).length;
    let h = (museumBuilt() ? museumHtml() : '') + relicHtml() + '<h2 style="margin-top:14px">Achievements</h2><p class="p">' + got + ' of ' + list.length + ' earned.' + (hidden ? ' <span style="opacity:.7">' + hidden + ' more appear later.</span>' : '') + '</p><div class="ach">';
    for (const a of list) h += '<div class="' + (s.ach[a.id] ? 'got' : '') + '"><b>' + (s.ach[a.id] ? '🏆 ' : '') + a.name + '</b>' + a.desc + '</div>';
    h += '</div><p class="p" style="opacity:.7">Played ' + DM.fmtTime(s.stats.playTime) + ' · ' + s.stats.taps + ' hand digs · deepest shaft ' + s.stats.bestShafts + '</p>';
    openModal(museumBuilt() ? 'Museum & Collection' : 'Collection', h);
  }
  $('bAch').onclick = showAch;

  let sellArmed = false;
  function sellHtml() {
    const gain = DM.prestigeGain(s);
    const can = DM.canPrestige(s);
    const cur = DM.deedMult(s), next = 1 + DM.DEED_BONUS * (s.deeds + gain);
    let h = '<p class="p">Sell this mine to a big company for <b>deeds</b>. Each deed adds <b>+10%</b> to all ore sales, forever. You start a fresh mine with a purse of ◆' + DM.fmt(400 * next) + '. Relics and achievements stay.</p>';
    h += '<p class="p">Deeds held: <b>' + s.deeds + '</b> (×' + cur.toFixed(1) + ')</p>';
    h += '<div class="big">+' + gain + ' deeds</div><p class="p">New bonus: ×' + next.toFixed(1) + '</p>';
    if (s.shafts.length < DM.PRESTIGE_MIN_SHAFT) h += '<p class="p warn">Buyers want at least ' + DM.PRESTIGE_MIN_SHAFT + ' shafts. You have ' + s.shafts.length + '.</p>';
    else if (!gain) h += '<p class="p warn">Earn more to raise the price. Next deed at ◆' + DM.fmt(nextDeedAt()) + ' lifetime.</p>';
    if (DM.siteOpen(s, 1)) {
      h += '<p class="p" style="margin-top:10px"><b>Where will the next mine be?</b></p><div class="shop">';
      DM.SITES.forEach((S, k) => { const on = (s.nextSite || 0) === k; h += '<div class="item"><div class="t"><b' + (on ? ' style="color:#ffd76a"' : '') + '>' + (k === 1 ? '❄ ' : '⛰ ') + S.name + (s.site === k ? ' <small>(here now)</small>' : '') + '</b><span>' + S.desc + '</span></div><button data-site="' + k + '"' + (on ? ' class="owned"' : '') + '>' + (on ? 'Chosen ✓' : 'Choose') + '</button></div>'; });
      h += '</div>';
    } else if (s.stats.bestShafts >= 8) h += '<p class="p" style="opacity:.8">❄ Surveyors say there is a second site up north. Dig to the Magma Depths (shaft ' + DM.SITE_UNLOCK + ') to open it.</p>';
    h += '<button id="doSell" class="cta' + (can ? '' : ' no') + '">' + (can ? 'Sell the mine' : 'Not yet') + '</button>';
    return h;
  }
  function nextDeedAt() {
    const want = DM.deedsFor(s.totalEarned) + 1;
    const x = Math.sqrt(want / DM.BAL.DEED_K) + DM.BAL.DEED_LOG0;
    return Math.pow(10, x);
  }
  function showSell() { modalKind = 'sell'; sellArmed = false; openModal('Sell the Mine', sellHtml()); }
  function doSell(b) {
    if (!DM.canPrestige(s)) { sfx.no(); return; }
    if (!sellArmed) { sellArmed = true; b.textContent = 'Tap again to sell for ' + DM.prestigeGain(s) + ' deeds'; return; }
    const before = s.site;
    const g = DM.prestige(s);
    tiles = DM.BIOMES.map(makeTile);
    sfx.big(); save();
    view.scrollTop = 0;
    buildRows(true);
    afterBuy();
    openModal('Sold!', '<p class="p">You sold the mine for <b>' + g + ' deeds</b>. Every ore now sells for ×' + DM.deedMult(s).toFixed(1) + '.</p><p class="p">' + (s.site !== before || s.site ? 'New mine at <b>' + DM.siteOf(s).name + '</b>. ' : '') + 'Time to dig again, faster.</p><button id="okOff" class="cta">Start digging</button>');
  }
  $('bSell').onclick = showSell;

  // ---------- Contracts ----------
  const mmss = x => { x = Math.max(0, Math.ceil(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
  function ctText(c) {
    if (c.kind === 'level') return 'Raise shaft ' + (c.i + 1) + ' (' + DM.ORES[c.i][0] + ') to Lv ' + c.target;
    if (c.kind === 'stage') return 'Raise the ' + (c.i === 'lift' ? 'elevator' : 'warehouse') + ' to Lv ' + c.target;
    if (c.kind === 'earn') return 'Earn ◆' + DM.fmt(c.target) + ' in ' + mmss(c.time);
    if (c.kind === 'dig') return 'Dig by hand ' + c.target + ' times in ' + c.time + 's';
    return 'Open shaft ' + c.target;
  }
  function ctShort(c) {
    const [cur, tgt] = DM.contractProgress(s, c);
    if (c.kind === 'earn') return DM.fmt(cur) + ' / ' + DM.fmt(tgt);
    if (c.kind === 'level' || c.kind === 'stage') return 'Lv ' + cur + ' / ' + tgt;
    return cur + ' / ' + tgt;
  }
  function contractUI() {
    const b = $('contract'), c = s.contract;
    if (!c || paused) { b.classList.remove('on'); return; }
    b.classList.add('on');
    b.classList.toggle('offer', !c.accepted);
    if (!c.accepted) { b.innerHTML = '📋 <b>New contract!</b> <span>' + mmss(c.offer) + '</span>'; return; }
    const [cur, tgt] = DM.contractProgress(s, c);
    const pct = Math.max(0, Math.min(100, c.kind === 'level' || c.kind === 'stage' ? 100 * (cur - (c.startLv || 0)) / Math.max(1, tgt - (c.startLv || 0)) : 100 * cur / tgt));
    b.innerHTML = '📋 ' + ctShort(c) + ' <span' + (c.left < 30 ? ' class="warn"' : '') + '>' + mmss(c.left) + '</span><i style="width:' + pct.toFixed(0) + '%"></i>';
  }
  function showContract() {
    const c = s.contract; if (!c) return;
    modalKind = 'contract';
    let h = '<p class="p">A buyer wants a rush job. Finish in time and they pay a bonus. Miss it and nothing is lost.</p>';
    h += '<div class="item"><div class="t"><b>' + ctText(c) + '</b><span>' + (c.accepted ? 'Progress ' + ctShort(c) + ' · ' + mmss(c.left) + ' left' : 'Time once accepted: ' + mmss(c.time)) + '</span></div>' +
      (c.kind === 'level' ? '<button data-go="sh' + c.i + '">Go</button>' : (c.kind === 'stage' ? '<button data-go="' + c.i + '">Go</button>' : '')) + '</div>';
    h += '<p class="p">Reward: <b>◆' + DM.fmt(c.reward) + '</b></p>';
    if (!c.accepted) h += '<div class="ctBtns"><button id="ctYes" class="cta">Accept</button><button id="ctNo" class="ghost">Skip</button></div>';
    else h += '<div class="ctBtns"><button id="ctNo" class="ghost">Abandon contract</button></div>';
    h += '<p class="p" style="opacity:.7">Contracts done: ' + (s.stats.contracts || 0) + '. Buyers only call while you are watching the mine.</p>';
    openModal('Contract', h);
    const y = $('ctYes'); if (y) y.onclick = () => { const cc = s.contract; DM.acceptContract(s); if (cc) cc.startLv = DM.contractProgress(s, cc)[0]; sfx.buy(); closeModal(); contractUI(); };
    $('ctNo').onclick = () => { DM.skipContract(s); closeModal(); contractUI(); };
  }
  function onContract(r) {
    if (r.offer) { sfx.kick(); toast('📋 <b>A buyer has a contract for you.</b> Tap the 📋 card to see it.'); }
    else if (r.done) {
      sfx.big(); toast('📋 <b>Contract complete!</b> +◆' + DM.fmt(r.reward));
      const p = stageAt('wh'); burst(p.x, p.y, 20, ['#ffd76a', '#fff6c0', '#9be37a'], 300); floatText(p.x - 30, p.y - 10, '📋 +◆' + DM.fmt(r.reward), '#9be37a', true);
      afterBuy();
    } else if (r.failed) { sfx.no(); toast('📋 The contract ran out of time. Another buyer will call soon.'); }
  }
  $('contract').onclick = showContract;

  // ---------- Expeditions ----------
  const expT = sec => { sec = Math.max(0, Math.ceil(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60, p = n => String(n).padStart(2, '0'); return h ? h + ':' + p(m) + ':' + p(x) : m + ':' + p(x); };
  let expPick = null; // biome chosen in the camp window
  function setStats(b) { const set = DM.relicSet(s.site)[b]; return { found: set.filter(r => s.relics[r.id]).length, tiers: set.reduce((a, r) => a + (s.relics[r.id] || 0), 0) }; }
  function expDefault() { // least complete relic set among reached biomes
    let best = -1, bk = Infinity;
    for (let b = 0; b < 7; b++) { if (!DM.expReachable(s, b)) continue; const q = setStats(b), k = (q.tiers >= 15 ? 1e4 : 0) + q.found * 100 + q.tiers; if (k < bk) { bk = k; best = b; } }
    return best;
  }
  function expUI() {
    const b = $('expChip');
    const show = DM.expOpen(s) && !paused;
    b.classList.toggle('on', show);
    if (!show) return;
    if (!s.stats.campSeen) { s.stats.campSeen = 1; toast('🧭 <b>Expedition camp open!</b> Tap the 🧭 card to send a crew after relics.'); }
    // lowest free slot in the bottom-left stack (contract card at 16px, event finder at 66px)
    const used = [$('contract').classList.contains('on') ? 16 : -1, $('evNav') ? 66 : -1];
    const slot = [16, 66, 116].find(y => used.indexOf(y) < 0);
    b.style.bottom = 'calc(' + slot + 'px + env(safe-area-inset-bottom))';
    const e = s.exp;
    if (e) { b.classList.remove('ready'); b.innerHTML = '🧭 ' + DM.SITES[e.site].biomes[e.b].name + ' <span>' + expT(e.t) + '</span><i style="width:' + (100 * (1 - e.t / DM.EXPS[e.kind].secs)).toFixed(0) + '%"></i>'; }
    else { const ok = s.cash >= DM.expCost(s, 'scout'); b.classList.toggle('ready', ok); b.innerHTML = '🧭 <b>Camp</b> <span>' + (ok ? 'send a crew' : 'saving up') + '</span>'; }
  }
  function showExp() {
    modalKind = 'exp';
    const e = s.exp;
    let h = '<p class="p">Pay a crew to explore a biome you have reached this run. They come back with relics from it, and time away counts. One expedition at a time.</p>';
    if (e) {
      const B = DM.SITES[e.site].biomes[e.b], X = DM.EXPS[e.kind];
      h += '<div class="item"><div class="t"><b style="color:' + B.accent + '">' + X.name + ' · ' + B.name + (e.site !== s.site ? ' (' + DM.SITES[e.site].name + ')' : '') + '</b><span>Back in ' + expT(e.t) + ' with ' + X.finds + ' relic' + (X.finds > 1 ? 's' : '') + '.</span></div></div>';
    } else {
      if (expPick == null || !DM.expReachable(s, expPick)) expPick = expDefault();
      const PB = DM.BIOMES[expPick];
      h += '<h3 class="mh">Send a crew to <span style="color:' + PB.accent + '">' + PB.name + '</span></h3><div class="shop">';
      for (const kind of ['scout', 'deep']) {
        const X = DM.EXPS[kind], c = DM.expCost(s, kind), floor = DM.potentialIncome(s) * 60 * X.mins * DM.BAL.EXPC < c;
        h += '<div class="item"><div class="t"><b>' + X.name + '</b><span>' + DM.fmtTime(X.secs) + ' · ' + X.finds + ' relic' + (X.finds > 1 ? 's' : '') + ' · ' + (floor ? 'minimum price' : 'about ' + X.mins + ' minutes of income') + '</span></div><button data-expgo="' + kind + '"' + (s.cash >= c ? '' : ' class="no"') + '>◆' + DM.fmt(c) + '</button></div>';
      }
      h += '</div><h3 class="mh">Destination</h3><div class="shop">';
      for (let b = 0; b < 7; b++) {
        if (!DM.expReachable(s, b)) continue;
        const B = DM.BIOMES[b], q = setStats(b), on = b === expPick;
        h += '<div class="item"><div class="t"><b style="color:' + B.accent + '">' + B.name + '</b><span>' + q.found + '/3 relics found · ' + q.tiers + '/15 tiers' + (q.tiers >= 15 ? ' · all at tier 5: pays 1.5× the price per relic instead' : DM.wingReady(s, b) || DM.wingOpen(s, b) ? '' : q.found === 2 ? ' · one more opens its wing' : '') + '</span></div><button data-expb="' + b + '"' + (on ? ' class="owned"' : '') + '>' + (on ? 'Chosen ✓' : 'Choose') + '</button></div>';
      }
      h += '</div>';
    }
    openModal('Expedition Camp', h);
  }
  function expText(r) {
    const B = DM.SITES[r.exp.site].biomes[r.exp.b], n = new Map();
    for (const g of r.relics) n.set(g.relic.name, (n.get(g.relic.name) || 0) + 1);
    return 'Expedition back from ' + B.name + '!</b>' + (n.size ? ' Found ' + [...n].map(([k, c]) => c > 1 ? k + ' ×' + c : k).join(', ') + '.' : '') + (r.cash ? ' +◆' + DM.fmt(r.cash) : '');
  }
  function expBack(r) {
    sfx.big();
    toast('🧭 <b>' + expText(r));
    r.relics.forEach(relicFound);
    afterBuy(); save();
  }
  $('expChip').onclick = showExp;

  // Bottleneck explainer: tap the Limit chip.
  function showLimit() {
    modalKind = 'limit';
    const m = DM.totalMineRate(s), l = DM.liftRateS(s), w = DM.whRateS(s), b = DM.bottleneck(s);
    const row = (key, name, v, what) => '<div class="item"><div class="t"><b' + (b === key ? ' class="warn"' : '') + '>' + (b === key ? '⚠ ' : '') + name + '</b><span>' + what + ' ◆' + DM.fmt(v) + ' of ore per second</span></div><button data-go="' + key + '">Go</button></div>';
    let h = '<p class="p">Ore moves in a chain: miners fill each shaft\'s crate, the elevator carries it up, the warehouse sells it. The whole mine only earns as fast as its <b>slowest stage</b>.</p>';
    h += row('mine', 'Shafts (all together)', m, 'Dig') + row('lift', 'Elevator', l, 'Carries') + row('wh', 'Warehouse', w, 'Sells');
    const tip = b === 'mine' ? 'Upgrade shafts or open a deeper one. Deeper ore is worth far more.' : b === 'lift' ? 'Upgrade the elevator. Ore is piling up in the shaft crates.' : 'Upgrade the warehouse. Ore is piling up on the surface.';
    if (frost()) h += '<p class="p">❄ <b>Frostpeak:</b> shafts dig ×1.2 here, but the cold slows the elevator and warehouse to ×0.6, so they need more upgrades than at Home Valley.</p>';
    h += '<p class="p"><b>Do this:</b> ' + tip + '</p><p class="p" style="opacity:.75">Piles in the crates or on the surface are a sign of a slow stage further up the chain.</p>';
    openModal('Bottleneck', h);
  }
  $('limit').onclick = showLimit;
  $('mBody').addEventListener('click', e => {
    const b = e.target.closest('button[data-go]'); if (!b) return;
    closeModal();
    let y = 0;
    if (b.dataset.go === 'mine') {
      let best = 0, bv = Infinity;
      s.shafts.forEach((x, i) => { const c = DM.upgradeCost(s, 'shaft', i); if (c < bv) { bv = c; best = i; } });
      y = s.shafts.length ? rowY(best) - 120 : digY() - 120;
    } else if (b.dataset.go.startsWith('sh')) y = rowY(+b.dataset.go.slice(2)) - 120;
    toTop(y);
  });

  $('bBuy').onclick = () => { buyMode = buyMode === 1 ? 10 : buyMode === 10 ? 'max' : 1; s.settings.buy = buyMode; refreshUI(true); };
  $('bMute').onclick = () => { s.settings.muted = !s.settings.muted; if (s.settings.muted && actx) actx.suspend(); save(); refreshUI(true); };
  function setPause(p) {
    paused = p;
    $('paused').classList.toggle('hidden', !p);
    $('bPause').textContent = p ? '▶' : '⏸';
    if (!p) { s.lastSeen = Date.now(); last = performance.now(); }
    save();
  }
  $('bPause').onclick = () => setPause(!paused);
  $('paused').onclick = () => setPause(false);
  addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (!$('modal').classList.contains('hidden')) closeModal(); else setPause(!paused); }
    if (e.key === 'm' || e.key === 'M') $('bMute').click();
  });

  // ---------- Offline & visibility ----------
  function showOffline(info) {
    if (!info) return;
    const modalComing = info.noAuto || info.earned > 0;
    if (info.exp && !modalComing) setTimeout(() => expBack(info.exp), 900);
    const expLine = info.exp ? '<p class="p">🧭 <b>' + expText(info.exp) + '</p>' : '';
    if (info.noAuto) { openModal('Welcome back!', '<p class="p">The mine sat still for <b>' + DM.fmtTime(info.away) + '</b>. Offline earnings need a foreman on the elevator, the warehouse and at least one shaft.</p>' + expLine + '<button id="okOff" class="cta">Back to work</button>'); return; }
    if (info.earned <= 0) return;
    let h = '<p class="p">Your foremen kept the mine running for <b>' + DM.fmtTime(info.seconds) + '</b>' + (info.capped ? ' (the cap is ' + DM.offlineCapHours(s) + 'h)' : '') + '.</p>';
    h += '<div class="big">+◆ ' + DM.fmt(info.earned) + '</div>';
    if (info.relics && info.relics.length) h += '<p class="p">💎 Your foremen also dug up: <b>' + info.relics.map(g => g.relic.name + (g.tier > 1 ? ' (tier ' + g.tier + ')' : '')).join(', ') + '</b></p>';
    h += expLine + '<button id="okOff" class="cta">Collect</button>';
    openModal('Welcome back!', h);
    afterBuy();
  }
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); save(); }
    else if (hiddenAt && !paused) {
      const info = DM.applyOffline(s, Date.now());
      last = performance.now();
      showOffline(info);
    }
  });
  addEventListener('pagehide', save);
  addEventListener('resize', resize);

  // ---------- Boot ----------
  resize();
  requestAnimationFrame(frame);
  showOffline(offlineInfo);

  // Test hook
  window.__dm = { get s() { return s; }, DM, save, setPause, showSell, showShop, showAch, step: dt => DM.step(s, dt), rebuild: () => buildRows(true), perf, spawnEvent, toast, showExp, get ev() { return ev; } };
})();
