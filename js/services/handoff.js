/* Estimate | Measure: the link with Lighter RT60, the quick sales estimator ("Estimate").

   Lighter hands a room over in the address, after the "#", which browsers never send to a server:
     #handoff=<base64url of JSON>   { v: 1, from: 'estimate', back, room: { name, industry, type, typeOther, use, L, W, H,
                                      occupancy, furnishing, surfaces: { wall1..wall4: { type, other, doors, windows },
                                      floor: { type, other }, ceiling: { type, other } } } }
     #from=estimate                 the switch was pressed with no room open
   The room becomes a new measurement, filled in through Room Setup's own actions (as the voice confirm card fills it),
   so every value is checked the same way. An industry, room type or activity this app does not have is kept as it was
   said (room.handoff) and Room Setup asks the rep to choose; it is never replaced by a guess. The project keeps where it
   came from (room.estimateBack), so the Estimate switch returns to that room in Lighter. Nothing is sent anywhere.

   AM.services.handoff:
     receive()            on start, after the store has loaded: takes a handed-over room, if any, and clears the address
     estimateLink(p)      where the Estimate switch goes: the room this project came from, else Lighter's projects
     canGoBack(p)         whether that is simply the page before this one (the switch then uses the browser's Back)
     ESTIMATE_URL         Lighter's address */
(function (AM) {
  'use strict';

  const ESTIMATE_URL = 'https://univicoustic-product-advisor.vercel.app';
  const S = AM.store, W = AM.workflow, D = AM.demo;
  const WALLS = ['wall1', 'wall2', 'wall3', 'wall4'];
  const LIMITS = { L: [1, 100], W: [1, 100], H: [1.8, 30] }; // as Room Setup checks them (js/stages/room.js)
  const MAX_OPENINGS = 20;
  const FURNISHING = ['Empty', 'Lightly furnished', 'Furnished'];

  const text = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

  function decode(s) {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '==='.slice((b64.length + 3) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  }

  // A link back is only ever to Lighter itself: its address online, or this computer while developing.
  function safeBack(u) {
    try {
      const url = new URL(u);
      if (url.origin === new URL(ESTIMATE_URL).origin || /^(localhost|127\.0\.0\.1)$/.test(url.hostname)) return url.href;
    } catch (e) { /* not an address */ }
    return '';
  }

  function fill(data) {
    const r = (data && data.room) || {};
    S.startProject('new');
    const A = W.get('room').actions, ctx = () => ({ project: S.state.project, state: S.state }), room = () => S.state.project.room;

    // Industry, then room type, then main activity: each only as Room Setup offers it.
    if (D.INDUSTRIES.some(i => i.name === r.industry)) A.setIndustry(ctx(), r.industry);
    if (room().industry && D.roomTypesFor(room().industry).includes(r.type)) A.setType(ctx(), r.type);
    if (room().type === D.OTHER_TYPE && r.typeOther) S.set('room.typeOther', text(r.typeOther, 80));
    if (room().type && AM.services.target.knownUses(room().type).includes(r.use)) S.set('room.use', r.use);
    // What this app does not have is kept as it was said (room.handoff): Room Setup shows it and asks the rep to choose.
    // An activity it does not have is left open, not replaced by the first one of the list: it decides the target.
    const said = {}, type = (r.type === D.OTHER_TYPE && text(r.typeOther, 80)) || text(r.type, 80), use = text(r.use, 80);
    if (text(r.industry, 80) && !room().industry) said.industry = text(r.industry, 80);
    if (type && !room().type) said.type = type;
    if (use && room().use !== use) { said.use = use; if (room().use) S.set('room.use', ''); }
    if (Object.keys(said).length) S.set('room.handoff', said);

    const name = text(r.name, 80);
    if (name) S.set('room.name', name);
    Object.keys(LIMITS).forEach(k => {
      const v = r[k], [lo, hi] = LIMITS[k];
      if (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi) S.set(`room.${k}`, Math.round(v * 100) / 100);
    });
    if (Number.isInteger(r.occupancy) && r.occupancy > 0 && r.occupancy <= 5000) S.set('room.occupancy', r.occupancy);
    if (FURNISHING.includes(r.furnishing)) S.set('room.furnishing', r.furnishing);

    // Walls, floor and ceiling: the same types in both apps. "Something else" keeps the rep's words.
    const surfaces = r.surfaces || {};
    [...WALLS, 'floor', 'ceiling'].forEach(key => {
      const s = surfaces[key];
      if (!s || !s.type) return;
      A.setSurfaceType(ctx(), `${key}|${s.type}`);
      const other = text(s.other, 80);
      if (s.type === 'other' && other) S.set(`room.surfaces.${key}.finishOther`, { name: other, notes: 'From the estimate' });
    });
    // Doors and windows on each wall, at the standard sizes.
    WALLS.forEach(key => {
      const s = surfaces[key] || {};
      ['door', 'window'].forEach(kind => {
        const want = Math.max(0, Math.min(MAX_OPENINGS, Number.isInteger(s[`${kind}s`]) ? s[`${kind}s`] : 0));
        for (let i = 0; i < want; i++) A.stepOpening(ctx(), `${key}|${kind}|1`);
      });
    });

    const back = safeBack(data && data.back);
    if (back) S.set('room.estimateBack', back);
    S.toast(`${room().name || 'The room'} came from the estimate. ${Object.keys(said).length ? 'Room Setup needs a choice from you: see the note there.' : 'Check Room Setup, then measure.'}`);
  }

  // Where this tab came from: Lighter's page just before this one in the browser's history. While nothing else has been
  // opened since, the Estimate switch goes back to it with the browser's Back, which shows it at once, as it was left.
  const ARRIVED = 'am-from-estimate';
  function remember(back) {
    try { sessionStorage.setItem(ARRIVED, JSON.stringify({ len: history.length, back: back || '' })); } catch (e) { /* only a speed-up */ }
  }
  function cameFrom() {
    try { return JSON.parse(sessionStorage.getItem(ARRIVED) || 'null'); } catch (e) { return null; }
  }

  // The UV tile's turn during the switch: one steady turn a second, its angle read off the clock, exactly as Lighter
  // turns it (Lighter's src/lib/spin.ts; keep SPIN_MS equal). So when one app hands over to the other, the tile carries
  // on from the same angle: no jump, no stop. When the app is ready it glides to rest while the cover fades.
  const SPIN_MS = 1000;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const angleNow = () => ((Date.now() % SPIN_MS) / SPIN_MS) * 360;
  function spin(el) {
    if (still()) return;
    el.animate([{ transform: 'rotate(0turn)' }, { transform: 'rotate(1turn)' }], { duration: SPIN_MS, iterations: Infinity, delay: -(Date.now() % SPIN_MS), easing: 'linear' });
  }
  // Slows down evenly from the turning speed (no jolt): this curve starts at twice its average speed, so half as far.
  function settle(el, ms) {
    ms = ms || 650;
    const from = angleNow();
    el.getAnimations().forEach(a => a.cancel());
    el.style.animation = 'none';
    if (still()) return;
    el.animate([{ transform: `rotate(${from}deg)` }, { transform: `rotate(${from + ((360 / SPIN_MS) * ms) / 2}deg)` }], { duration: ms, easing: 'cubic-bezier(.3,.6,.35,1)', fill: 'forwards' });
  }

  // The end of the switch: the UV tile, turning in the middle as Lighter left it, glides to rest as the app fades in
  // around it, and the switch's thumb slides over to Measure. It is the page's own opening tile (#boot in index.html,
  // already showing and turning, logo built in), so nothing pops or waits for a download.
  function arrive() {
    let over = document.getElementById('boot');
    if (over) over.removeAttribute('id'); // taken: the app's start leaves it to this
    else {
      over = document.createElement('div');
      over.className = 'app-switch-spin';
      over.innerHTML = '<div class="app-switch-tile"><img alt=""></div>';
      over.querySelector('img').src = window.UV_ICON || 'assets/brand/univicoustic-icon.png';
      document.body.appendChild(over);
    }
    over.setAttribute('aria-hidden', 'true');
    const tile = over.firstElementChild;
    const ease = 'cubic-bezier(.22,1,.36,1)';
    // Never left covering the app, even if the browser draws no frames for a while (a hidden tab, a busy laptop).
    setTimeout(() => over.remove(), 1500);
    const turning = over.classList.contains('uv-turning');
    requestAnimationFrame(() => {
      if (turning) settle(tile);
      else tile.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }], { duration: 320, easing: ease, fill: 'forwards' });
      over.animate([{ opacity: 1 }, { opacity: 0 }], { duration: turning ? 380 : 320, delay: turning ? 160 : 0, easing: 'ease-out', fill: 'forwards' }).finished.then(() => over.remove(), () => over.remove());
      // The app is drawn by now: the thumb comes across from Estimate, as if the one switch had been flipped.
      const thumb = document.querySelector('.app-switch .as-thumb');
      if (thumb && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        thumb.animate([{ transform: 'translateX(-100%)' }, { transform: 'none' }], { duration: 380, delay: 180, easing: ease, fill: 'backwards' });
    });
  }

  function receive() {
    const h = location.hash || '';
    const m = h.match(/^#handoff=([A-Za-z0-9_-]+)$/);
    if (!m && h !== '#from=estimate') return false;
    // Cleared at once, so a reload never starts the same room twice.
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* address unchanged */ }
    let back = '';
    if (m) {
      try {
        const data = decode(m[1]);
        if (data && data.v === 1 && data.from === 'estimate') {
          fill(data);
          back = safeBack(data.back);
        }
      } catch (e) {
        S.toast('The room from the estimate could not be read. Fill in Room Setup here.');
      }
    }
    remember(back);
    arrive();
    return true;
  }

  /** Whether the Estimate switch can simply go back: the page before this one is the Lighter page the switch means. */
  function canGoBack(p) {
    const c = cameFrom();
    const back = (p && p.room && safeBack(p.room.estimateBack)) || '';
    return !!c && c.len === history.length && history.length > 1 && c.back === back;
  }

  function estimateLink(p) {
    const back = p && p.room && safeBack(p.room.estimateBack);
    return back || `${ESTIMATE_URL}/#/projects`;
  }

  AM.services.handoff = { receive, estimateLink, canGoBack, spin, settle, ESTIMATE_URL };
})(window.AM);
