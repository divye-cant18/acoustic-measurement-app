/* Tests of the speakers and the 1st and 2nd reflection points in the 3D room on Treatment, in the whole application
   (tests/reflections.html). Development only. Results on the page and in window.REFLECTIONS_TEST
   (window.REFLECTIONS_DONE resolves). The expected values are worked out by hand in the comments, or by a second method.

    1 the points of one room, by hand
    2 400 random rooms: 6 first and 18 second reflections, on their surfaces, in at the angle they go out
    3 the same points found by searching for the shortest way over the surface (no mirror images)
    4 places that give none
    5 the step: the buttons, what is kept, what covers a point; no result changes */
(function () {
  'use strict';
  const results = window.REFLECTIONS_TEST = [];
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const status = t => { if ($('rf-status')) $('rf-status').textContent = t; };
  function check(name, ok, detail = '') {
    results.push({ name, ok: !!ok, detail: String(detail) });
    if ($('rf-out')) $('rf-out').innerHTML = results.map(t => `<li class="${t.ok ? 'ok' : 'bad'}"><b>${t.ok ? 'PASS' : 'FAIL'}</b> ${esc(t.name)}<br><small>${esc(t.detail)}</small></li>`).join('');
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms)), json = o => JSON.stringify(o), close = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
  (function clear() { const P = 'reflections-test:'; Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k.slice(P.length))); })();

  async function run() {
    await window.APP_READY;
    const AM = window.AM, R = AM.services.reflections, S = AM.store;

    /* 1. A room 6 × 4 × 3 m. Speaker 1 m from Wall 4, 1 m from Wall 1, 1 m up; listener 5, 3 and 1. The mirror image in Wall 1
       (z = 0) is at z = −1; from there to the listener at z = 3 the wall is a quarter of the way: x = 1 + 4 ÷ 4 = 2, still 1 m
       up. In Wall 3 (z = 4) the image is at z = 7, the wall 3 of the 4 m on: x = 1 + 4 × ¾ = 4. The floor and the ceiling are
       met halfway (x 3, z 2). Wall 2 (x = 6): image at x = 11, the wall 5 of 6 m on: z = 1 + 2 × 5 ÷ 6 = 2.667. Wall 4: image at
       x = −1, 1 of 6 m on: z = 1 + 2 ÷ 6 = 1.333. */
    const room = { L: 6, W: 4, H: 3 }, s = { x: 1, y: 1, z: 1 }, l = { x: 5, y: 1, z: 3 };
    const want = { wall1: [2, 1, 0], wall2: [6, 1, 1 + 10 / 6], wall3: [4, 1, 4], wall4: [0, 1, 1 + 2 / 6], floor: [3, 0, 2], ceiling: [3, 3, 2] };
    const one = R.first(room, s, l);
    check('The six 1st reflection points of a 6 × 4 × 3 m room, by hand', one.length === 6 && one.every(q => ['x', 'y', 'z'].every((a, i) => close(q.hits[0][a], want[q.on[0]][i]))), one.map(q => `${q.on[0]} ${['x', 'y', 'z'].map(a => +q.hits[0][a].toFixed(3)).join(' · ')}`).join('; '));
    /* Over Wall 1, then Wall 3 (z 0, then 4): images at z = −1, then 8 + 1 = 9; to the listener at 3 that is 6 m, Wall 3 after 5 of
       them: x = 1 + 4 × 5 ÷ 6 = 4.333; back to Wall 1, from −1 to 4 it is met after 1 of 5: x = 1 + 3.333 ÷ 5 = 1.667. */
    const two = R.second(room, s, l), w13 = two.find(q => json(q.on) === json(['wall1', 'wall3']));
    check('A 2nd reflection point by hand: over Wall 1, then Wall 3', w13 && close(w13.hits[0].x, 1 + (4 * 5 / 6) / 5) && close(w13.hits[1].x, 1 + 4 * 5 / 6) && close(w13.hits[1].z, 4), w13 && w13.hits.map(h => `${h.key} x ${h.x.toFixed(3)}`).join(', then '));
    const on = k => R.onWall(room, { key: k, x: 2, y: 1.2, z: 1 });
    check('Along a wall from its left end, seen from inside: Wall 1 from Wall 4, Wall 2 from Wall 1, Wall 3 from Wall 2, Wall 4 from Wall 3', json([on('wall1').u, on('wall2').u, on('wall3').u, on('wall4').u]) === json([2, 1, 4, 3]) && on('wall1').z === 1.2, json([on('wall1').u, on('wall2').u, on('wall3').u, on('wall4').u]));

    /* 2 and 3 */
    status('Random rooms…');
    let seed = 20261224; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
    const AX = { wall1: 'z', wall3: 'z', wall2: 'x', wall4: 'x', floor: 'y', ceiling: 'y' }, D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    let n1 = 0, n2 = 0, off = 0, angle = 0, len = 0, far = 0; const N = 400;
    for (let i = 0; i < N; i++) {
      const r = { L: rnd(2.5, 14), W: rnd(2, 10), H: rnd(2.1, 5) }, at = () => ({ x: rnd(0.1, r.L - 0.1), y: rnd(0.1, r.H - 0.1), z: rnd(0.1, r.W - 0.1) }), a = at(), b = at();
      const f = R.first(r, a, b), g = R.second(r, a, b), plane = { wall1: 0, wall4: 0, floor: 0, wall2: r.L, wall3: r.W, ceiling: r.H };
      if (f.length === 6 && new Set(f.map(q => q.on[0])).size === 6) n1++; if (g.length === 18 && new Set(g.map(q => q.on.join())).size === 18) n2++;
      [...f, ...g].forEach(q => {
        const path = [a, ...q.hits, b];
        len = Math.max(len, Math.abs(path.slice(1).reduce((t, v, k) => t + D(path[k], v), 0) - q.length));
        q.hits.forEach((h, k) => {
          const ax = AX[h.key]; if (!close(h[ax], plane[h.key]) || h.x < -1e-9 || h.x > r.L + 1e-9 || h.y < -1e-9 || h.y > r.H + 1e-9 || h.z < -1e-9 || h.z > r.W + 1e-9) off++;
          angle = Math.max(angle, Math.abs(Math.abs(path[k][ax] - h[ax]) / D(path[k], h) - Math.abs(path[k + 2][ax] - h[ax]) / D(h, path[k + 2])));
        });
      });
      if (i % 4 === 0) f.forEach(q => { // the shortest way over the surface, by narrowing in on it: sound takes no longer one
        const ax = AX[q.on[0]], free = ['x', 'y', 'z'].filter(v => v !== ax), size = { x: r.L, y: r.H, z: r.W }, p = { x: r.L / 2, y: r.H / 2, z: r.W / 2, [ax]: plane[q.on[0]] };
        for (let t = 0; t < 80; t++) free.forEach(v => { let lo = 0, hi = size[v]; for (let m = 0; m < 46; m++) { const u = lo + (hi - lo) / 3, w = hi - (hi - lo) / 3, cost = c => { const z = { ...p, [v]: c }; return D(a, z) + D(z, b); }; if (cost(u) < cost(w)) hi = w; else lo = u; } p[v] = (lo + hi) / 2; });
        far = Math.max(far, D(p, q.hits[0]));
      });
      if (i % 50 === 0) await sleep(0);
    }
    check(`${N} random rooms: always 6 first reflections, one per surface, and 18 second ones, none twice`, n1 === N && n2 === N, `${n1} and ${n2} of ${N}`);
    check('Every point lies on its surface, inside the room; the way over it is as long as from the mirror image', off === 0 && len < 1e-9, `${off} off; ${len.toExponential(1)} m`);
    check('At every point the sound leaves at the angle it came in at', angle < 1e-9, `largest difference ${angle.toExponential(1)}`);
    check('The same 1st points by searching for the shortest way over each surface, without mirror images: within 1 mm', far < 1e-3, `${(far * 1000).toFixed(4)} mm at most`);

    /* 4 */
    const none = [[room, s, s], [room, { x: 7, y: 1, z: 1 }, l], [room, s, { x: 1, y: NaN, z: 1 }], [{ L: 0, W: 4, H: 3 }, s, l], [null, s, l]];
    check('Nothing for a listener in the speaker, one outside the room, a missing number or a room without a size', none.every(a => R.first(...a).length === 0 && R.second(...a).length === 0), 'five cases');
    const corner = R.second({ L: 4, W: 4, H: 3 }, { x: 1, y: 1, z: 1 }, { x: 2, y: 1, z: 2 }).filter(q => q.on.includes('wall1') && q.on.includes('wall4'));
    // How strong a bounce is, against figures worked out by hand: (direct / path)² × (1 − α), the mean of 500, 1000 and 2000 Hz.
    const flat = a => ({ 125: 0.9, 250: 0.9, 500: a, 1000: a, 2000: a, 4000: 0.9 });
    check('Strength by hand: 3 m direct, 5 m path, α 0.2 → 9/25 × 0.8 = 28.8 %; over two surfaces 0.2 and 0.5 → 14.4 %; the bands 500 to 2000 Hz only, their mean',
      close(R.strength(3, 5, [flat(0.2)]), 0.288) && close(R.strength(3, 5, [flat(0.2), flat(0.5)]), 0.144) && close(R.strength(3, 5, [{ 500: 0, 1000: 0.3, 2000: 0.6 }]), 0.36 * 0.7), String(R.strength(3, 5, [flat(0.2)])));
    check('A longer path is weaker, a softer surface is weaker, one that takes all the sound (or a tested value above 1) leaves nothing',
      R.strength(3, 6, [flat(0.2)]) < R.strength(3, 5, [flat(0.2)]) && R.strength(3, 5, [flat(0.6)]) < R.strength(3, 5, [flat(0.2)]) && R.strength(3, 5, [flat(1)]) === 0 && R.strength(3, 5, [flat(1.1)]) === 0, '');
    check('Nothing is guessed: no strength for a surface not chosen, a band without a value, or a path shorter than the direct one',
      [[3, 5, [null]], [3, 5, [flat(0.2), null]], [3, 5, [{ 500: 0.1, 1000: null, 2000: 0.1 }]], [5, 3, [flat(0.2)]], [0, 3, [flat(0.2)]]].every(a => R.strength(...a) === null), 'five cases');
    const P = (id, key, strength, more) => Object.assign({ id, order: 1, key, covered: false, strength, length: 5 }, more);
    const rk = R.rank([P('a', 'wall1', 0.3), P('b', 'floor', 0.9), P('c', 'ceiling', 0.5), P('d', 'wall2', 0.7, { covered: true }), P('e', 'wall3', null), P('f', 'wall4', 0.2), P('g', 'wall1', 0.8, { order: 2 })]);
    check('The two strongest on a wall or the ceiling come first: not the floor, not one that is covered, not one that is not known, no 2nd reflection',
      rk.c.priority === 1 && rk.a.priority === 2 && ['b', 'd', 'e', 'f'].every(k => rk[k].priority === 0) && !rk.g && json(['c', 'a', 'b', 'd', 'f', 'e'].map(k => rk[k].n)) === json([1, 2, 3, 4, 5, 6]), json(rk));
    const weak = R.rank([P('a', 'wall1', 0.099), P('b', 'wall2', 0.1)]), tie = R.rank([P('far', 'wall1', 0.4, { length: 6 }), P('near', 'wall2', 0.4, { length: 4 })]);
    check('One 10 dB under the direct sound (below 10 %) needs nothing; of two as strong the shorter path is first', weak.a.priority === 0 && weak.b.priority === 1 && tie.near.priority === 1 && tie.far.priority === 2, '');
    check('Met exactly in a corner, a pair of walls counts once', corner.length === 1, corner.map(q => q.on.join(' then ')).join('; '));

    /* 5 */
    status('The step…');
    S.startProject('new');
    const p = S.state.project;
    S.set('room', Object.assign(JSON.parse(json(p.room)), { name: 'Reflections', industry: 'Corporate offices and meeting rooms', type: 'Meeting room', use: 'Meetings and presentations', L: 6, W: 5, H: 3 }));
    const T = AM.workflow.get('target'); if (T.sync) T.sync(p);
    const now = new Date().toISOString(), rts = { 125: 0.9, 250: 0.85, 500: 0.8, 1000: 0.8, 2000: 0.75, 4000: 0.6 };
    const bands = Object.entries(rts).map(([f, rt60]) => ({ f: +f, rt60, path: 'T20', quality: 'good', confidence: 'high', ok: true }));
    const res = id => ({ recordingId: `t-${id}`, takenAt: now, processedAt: now, status: 'valid', valid: true, bands, meta: { position: id, room: { L: 6, W: 5, H: 3 } }, warnings: [] });
    p.processing.result = res('P2'); p.processing.positions = { P1: res('P1'), P2: res('P2') };
    ['room', 'target', 'setup', 'measure', 'processing', 'results', 'assessment'].forEach(id => S.complete(id));
    S.go('treatment'); await sleep(900); S.ui({ sheet: null }); await sleep(300);
    const bar = () => [...document.querySelectorAll('#app .snd-btn')], btn = t => bar().find(b => b.textContent.includes(t)), snd = () => S.state.project.sound, count = () => (document.querySelector('#app [data-snd="count"]') || { textContent: '' }).textContent;
    check('Under the 3D room: Speaker, 1st Reflection Point and 2nd Reflection Point, and no other reflection option', json(bar().map(b => b.textContent.replace(/^\d/, '').trim())) === json(['Speaker', '1st Reflection Point', '2nd Reflection Point']), bar().map(b => b.textContent).join(' | '));
    btn('Speaker').click(); await sleep(300);
    check('The first speaker brings a listener and shows the 1st reflection points', snd() && snd().speakers.length === 1 && snd().listener && snd().first && !snd().second && /^1st reflection points: 6,/.test(count()), count());
    btn('Speaker').click(); btn('2nd').click(); await sleep(300);
    check('Two speakers: 12 first and 36 second points; each kind is shown by its own button', /^1st reflection points: 12,.*2nd reflection points: 36,/.test(count()) && btn('1st').getAttribute('aria-pressed') === 'true' && btn('2nd').getAttribute('aria-pressed') === 'true', count());
    btn('1st').click(); await sleep(200);
    const only2 = count(); btn('2nd').click(); await sleep(200);
    check('Each can be turned off by itself; with both off nothing is counted', /^2nd reflection points: 36/.test(only2) && count() === '', only2);
    btn('1st').click(); await sleep(200);

    // A wall panel hung over the Wall 1 point of speaker 1 covers it; hung elsewhere it does not.
    const D2 = AM.derive, CAT = AM.services.catalog, panel = CAT.getProducts().find(q => q.application.surfaces.includes('Wall') && q.size.options.some(o => o.widthMm >= 600 && o.lengthMm >= 1200 && o.lengthMm <= 2500) && CAT.getAcousticConfigurations(q.id).some(c => !CAT.getOctaveAbsorption(c.id, AM.demo.BANDS).missing.length));
    const size = panel.size.options.findIndex(o => o.widthMm >= 600 && o.lengthMm >= 1200 && o.lengthMm <= 2500), cfg = CAT.getAcousticConfigurations(panel.id).find(c => !CAT.getOctaveAbsorption(c.id, AM.demo.BANDS).missing.length);
    S.set('treatment', { items: [{ id: 't1', productId: panel.id, configurationId: cfg.id, size: String(size), quantity: 1, areaM2: null, placement: 'Walls', amountBy: 'user' }], active: 't1' });
    S.update(q => { q.sound = Object.assign({}, q.sound, { speakers: [q.sound.speakers[0]] }); });
    const pt = R.first({ L: 6, W: 5, H: 3 }, { x: snd().speakers[0].x, y: snd().speakers[0].h, z: snd().speakers[0].z }, { x: snd().listener.x, y: snd().listener.h, z: snd().listener.z }).find(q => q.on[0] === 'wall1').hits[0], w = panel.size.options[size].widthMm / 1000;
    const hang = u => S.update(q => { q.treatment.items[0].spots = [{ k: 'wall1', u, z: 0.3 }]; });
    const base = D2.prediction(S.state.project).predicted, rt = D2.assessment(S.state.project).rt, flags = S.state.project.review.length;
    hang(pt.x - w / 2); await sleep(300); const over = count(); hang(Math.min(6 - w - 0.05, pt.x + 0.4)); await sleep(300); const beside = count();
    check('A panel hung over a point covers it; hung 0.4 m beside it, it does not', /: 6, 1 covered/.test(over) && /: 6, none covered/.test(beside), `${over.slice(0, 48)} | ${beside.slice(0, 50)}`);
    check('Speakers, points and moves change no result and put nothing up for review', D2.prediction(S.state.project).predicted === base && D2.assessment(S.state.project).rt === rt && S.state.project.review.length === flags, `${base} s`);
    // Treatment the room had already, as described in Room Setup: the wall, part of it, a covering over it, the ceiling.
    const SF = AM.services.surfaces, was = JSON.parse(json(S.state.project.room.surfaces)), had = [];
    S.update(q => { q.treatment.items = []; });
    for (const [name, set, n] of [
      ['a wall of acoustic panels', f => { f.wall1.type = 'acoustic-panels'; }, 1],
      ['felt panels along part of a wall', f => { f.wall1.sections = [{ id: 'x', type: 'felt-panels', material: '', widthM: 5, at: 0.5 }]; }, 1],
      ['acoustic panels over half a wall', f => { f.wall1.cover = { type: 'acoustic-panels', material: '', pct: 50 }; }, 1],
      ['an acoustic ceiling', f => { f.ceiling.type = 'acoustic-ceiling'; }, 1],
      ['an acoustic ceiling over most of it', f => { f.ceiling.cover = { type: 'acoustic-ceiling', material: '', pct: 90 }; }, 1],
      ['a rug', f => { f.floor.cover = { type: 'carpet', material: '', pct: 90 }; }, 0],
    ]) {
      const f = JSON.parse(json(was)); ['wall1', 'wall2', 'wall3', 'wall4', 'floor', 'ceiling'].forEach(k => { f[k] = SF.blankSurface(); }); set(f);
      S.update(q => { q.room.surfaces = f; }); await sleep(120); had.push([name, n ? /: 6, 1 covered/.test(count()) : /: 6, none covered/.test(count())]);
    }
    S.update(q => { q.room.surfaces = was; }); await sleep(120);
    check('Acoustic treatment the room had already covers its point; a rug is not acoustic treatment', had.every(x => x[1]), had.map(x => `${x[0]}: ${x[1] ? 'right' : 'WRONG'}`).join('; '));
    // Which to treat first, on the screen: materials, a panel hung there, a surface not chosen, the listener moved.
    const say = k => (document.querySelector(`#app [data-snd="${k}"]`) || { textContent: '' }).textContent, dress = o => { const f = JSON.parse(json(was)); Object.entries(o).forEach(([k, id]) => { const kind = k.startsWith('wall') ? 'wall' : k, ty = SF.typeOf(kind, id); f[k] = Object.assign(SF.blankSurface(), ty ? { type: id, construction: ty.construction, finish: ty.finish, material: ty.material || '' } : {}); }); S.update(q => { q.room.surfaces = f; }); };
    const base1 = { wall1: 'glass', wall2: 'painted-plaster', wall3: 'curtains', wall4: 'painted-plaster', floor: 'carpet', ceiling: 'gypsum-ceiling' };
    S.set('sound', { speakers: [{ id: 's1', x: 1, z: 1.2, h: 1.2 }], listener: { x: 4.6, z: 2, h: 1.2 }, first: true, second: false });
    dress(base1); await sleep(200); const t1 = say('top');
    check('A glass wall and a plasterboard ceiling: treat Wall 1 first, then the ceiling, with their strengths', /Treat first: Wall 1 \(.*57 % of the direct sound\)\. Then: Ceiling \(.*47 %/.test(t1), t1);
    dress(Object.assign({}, base1, { wall1: 'curtains', wall4: 'glass' })); await sleep(200); const t2 = say('top');
    check('Curtains on that wall instead: it is no longer one of the two, though its path is the shortest of the walls', /Treat first: Ceiling/.test(t2) && /Then: Wall 4/.test(t2), t2);
    dress(Object.assign({}, base1, { wall1: '' })); await sleep(200); const t3 = say('top'), u3 = say('unknown');
    check('Wall 1 not chosen: no strength is guessed for it, it is said to be not ranked, and the others are', /^Not ranked: Wall 1\./.test(u3) && !/Wall 1/.test(t3) && /Treat first: Ceiling/.test(t3), `${t3} | ${u3}`);
    dress(Object.assign({}, base1, { wall1: 'painted-plaster' })); S.set('treatment', { items: [{ id: 't1', productId: panel.id, configurationId: cfg.id, size: String(size), quantity: 1, areaM2: null, placement: 'Walls', amountBy: 'user' }], active: 't1' });
    const p1 = R.first({ L: 6, W: 5, H: 3 }, { x: 1, y: 1.2, z: 1.2 }, { x: 4.6, y: 1.2, z: 2 }).find(q => q.on[0] === 'wall1').hits[0];
    hang(4.7); await sleep(250); const t4 = say('top'); hang(p1.x - w / 2); await sleep(250); const t5 = say('top');
    check('A panel hung on the first point takes it off the list and the next one moves up; hung elsewhere it changes nothing', /Treat first: Wall 1/.test(t4) && /Treat first: Ceiling/.test(t5) && !/Wall 1/.test(t5), `${t4} | ${t5}`);
    S.set('treatment', { items: [], active: null }); dress(base1); S.update(q => { q.sound = Object.assign({}, q.sound, { speakers: [{ id: 's1', x: 1, z: 4.4, h: 1.2 }], listener: { x: 5.4, z: 4.2, h: 1.2 } }); }); await sleep(250); const t6 = say('top');
    check('Speaker and listener moved to the other side: worked out again, and another surface comes first', !/Treat first: Wall 1/.test(t6) && /Treat first/.test(t6), t6);
    S.update(q => { q.room.surfaces = was; }); await sleep(120);
    S.set('room.L', 3); await sleep(300);
    check('A room made smaller afterwards: everything is kept inside it, and the points follow', /1st reflection points: 6/.test(count()), count().slice(0, 60));

    status('Done');
    document.title = `${results.filter(t => t.ok).length}/${results.length} passed`;
    return results;
  }
  window.REFLECTIONS_DONE = run().catch(e => { check('The test ran to the end', false, `${e.message}\n${e.stack || ''}`); status('Error'); document.title = 'error'; return results; });
})();
