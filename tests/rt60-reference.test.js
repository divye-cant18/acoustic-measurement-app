/* Tests of the targets that come from "RT60 Reference Database.xlsx" (js/data/rt60-reference.generated.js, made by
   `npm run rt60`) in the whole application (tests/rt60-reference.html). Development only. Results on the page and in
   window.RT60_REFERENCE_TEST (window.RT60_REFERENCE_DONE resolves). The expected values are worked out by hand in the
   comments from what the sources say, not from the code under test.

    1 every room and activity the app offers has a usable target from 25 to 300 m³, with a source, a trust level and a way to judge it
    2 the targets where the app's own criteria stop, by hand; which are guide values
    3 the app's own criteria still come first
    4 how each kind is judged, by hand
    5 what others say, the usual sizes, the notes and the links
    6 a studio saved with the old activity "Recording"
    7 the screens: a published value, a guide value, the size note */
(function () {
  'use strict';
  const results = window.RT60_REFERENCE_TEST = [];
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const status = t => { if ($('rr-status')) $('rr-status').textContent = t; };
  function check(name, ok, detail = '') {
    results.push({ name, ok: !!ok, detail: String(detail) });
    if ($('rr-out')) $('rr-out').innerHTML = results.map(t => `<li class="${t.ok ? 'ok' : 'bad'}"><b>${t.ok ? 'PASS' : 'FAIL'}</b> ${esc(t.name)}<br><small>${esc(t.detail)}</small></li>`).join('');
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms)), json = o => JSON.stringify(o);
  const CORP = 'Corporate offices and meeting rooms', EDU = 'Education and training facilities', STUDIO = 'Recording and music studios', HEALTH = 'Healthcare facilities', RES = 'Residential spaces';

  // A studio saved before "Recording" became three activities, with the project's own target.
  (function seed() {
    const P = 'rt60-reference-test:', IKEY = 'acoustic-measurement-prototype', now = new Date().toISOString(), id = 'old-recording';
    Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k.slice(P.length)));
    const p = { id, kind: 'new', createdAt: now, updatedAt: now, lastStage: 'target', room: { name: id, industry: STUDIO, type: 'Recording studio', use: 'Recording', L: 6, W: 5, H: 3, occupancy: null, furnishing: 'Furnished', floor: '', walls: '', ceiling: '', existing: 'None' },
      target: { preferred: 0.4, min: 0.3, max: 0.5, form: 'range', source: 'custom', basis: 'Set for the project: no verified criterion applies to this room', note: 'Client specification 2.1' },
      setup: { deviceKind: null, deviceId: 'default', deviceLabel: '', permission: 'not-requested', input: null, position: 'P1', signal: 'sweep', sweepLevelDb: 0, noise: null, noiseAttempt: null, prep: {} },
      measurement: { recording: null, failed: null, retry: null }, processing: { result: null, attempt: null, history: [] }, treatment: { items: [], active: null }, completed: ['home', 'room', 'target'], review: [] };
    localStorage.setItem(`${IKEY}:p:${id}`, json(p));
    localStorage.setItem(IKEY, json({ v: 2, activeId: null, ids: [id] }));
  })();

  async function run() {
    await window.APP_READY;
    for (let i = 0; i < 100 && !(window.AM && window.AM.app && document.getElementById('app').children.length); i++) await sleep(50);
    const AM = window.AM, TS = AM.services.target, EV = AM.services.evaluation, REF = AM.services.reference, D = AM.demo, S = AM.store, X = AM.rt60Reference, W = AM.workflow;
    const room = (industry, type, use, L, Wd, H) => ({ industry, type, use, L, W: Wd, H });
    const tri = t => (t ? [t.preferred, t.min, t.max] : null);

    status('Every room…');
    {
      const none = [], odd = []; let n = 0;
      D.INDUSTRIES.forEach(i => D.roomTypesFor(i.name).filter(t => t !== D.OTHER_TYPE).forEach(type => TS.knownUses(type).forEach(use => {
        for (const V of [25, 26, 29.9, 30, 31, 45, 60, 85, 99, 100, 102, 140, 143, 180, 220, 250, 252, 280, 300]) for (const H of [2.4, 3, 4]) {
          const f = V / H, r = room(i.name, type, use, Math.sqrt(f * 1.3), f / Math.sqrt(f * 1.3), H), rec = TS.recommend(r); n++;
          if (!rec) { none.push(`${type} · ${use} · ${V}`); continue; }
          const src = REF.source(rec), ok = TS.complete(rec) && (rec.form === 'max' || (rec.min > 0 && rec.min <= rec.preferred && rec.preferred <= rec.max)) && rec.max <= 1 && rec.trust && ['High', 'Medium', 'Low'].includes(rec.trust.level) && rec.trust.why && src.url && src.full && EV.policyFor(r, rec).id !== 'default';
          if (!ok) odd.push(`${type} · ${use} · ${V}: ${json(tri(rec))} ${json(rec.trust)} ${json(src)}`);
        }
      })));
      check('Every room and activity the app offers has a target from 25 to 300 m³', !none.length, none.slice(0, 6).join('; ') || `${n} rooms`);
      check('Each of them is usable (its numbers in order, at most 1 s), names a source with a link and a trust level, and the app knows how to judge it', !odd.length, odd.slice(0, 4).join('; ') || `${n} rooms`);
    }

    status('By hand…');
    {
      // [room, expected [best, from, to], rule, guide, trust]
      const M = 'Meetings and presentations', T = 'Teaching', MIX = 'Mixing and critical listening', F = 'Film and TV viewing';
      const CASES = [
        // Gothenburg RA-1897: rows 7d (below 25 m³) 0.4, 7c (25–200 m³) 0.5, 7e (video, below 50 m³) 0.4; schools 6d 0.4, 6c 0.5.
        [room(CORP, 'Meeting room', M, 3, 3, 2.5), [null, null, 0.4], 'gbg-speech-7d', false, 'Medium'],        // 22.5 m³
        [room(CORP, 'Meeting room', 'Video calls and hybrid meetings', 3, 3, 2.5), [null, null, 0.4], 'gbg-video-7e', false, 'Medium'],
        [room(EDU, 'Classroom', T, 3, 3, 2.5), [null, null, 0.4], 'gbg-school-6d', false, 'Medium'],
        [room(CORP, 'Boardroom', 'Inclusive meetings', 3, 3, 2.5), [null, null, 0.4], 'bb93-hearing', false, 'Low'],
        // From 25 to 30 m³ the target slides from the rule just below 25 m³ to DIN 18041 at 30 m³ (target.js joinFor). At 28 m³: 3/5 = 0.6
        // of the way. DIN A3 at 30 m³: 0.32 × 1.47712 − 0.17 = 0.30268. Best 0.40 − 0.6 × 0.09732 = 0.3416 → 0.34; to 0.40 + 0.6 × (1.2 ×
        // 0.30268 − 0.40) = 0.3779 → 0.38; from 0.24 + 0.6 × (0.77 × 0.30268 − 0.24) = 0.2358 → 0.24 (0.77: the mean of DIN's lower limits,
        // four bands at 0.8 and 4 kHz at 0.65).
        [room(CORP, 'Meeting room', M, 4, 2.8, 2.5), [0.34, 0.24, 0.38], 'gbg-speech-7c', true, 'Medium'],
        [room(CORP, 'Private office', M, 4, 2.8, 2.5), [0.34, 0.24, 0.38], 'gbg-speech-7c', true, 'Medium'],
        [room(EDU, 'Training room', T, 4, 2.8, 2.5), [0.34, 0.24, 0.38], 'gbg-school-6c', true, 'Medium'],       // a training room takes its own industry's rows
        [room(CORP, 'Training room', T, 4, 2.8, 2.5), [0.34, 0.24, 0.38], 'gbg-speech-7c', true, 'Medium'],
        [room(HEALTH, 'Therapy room', 'Therapy and group sessions', 4, 2.8, 2.5), [0.34, 0.24, 0.38], 'pts-talk-8b', true, 'Medium'],
        // DIN A4 at 30 m³: 0.26 × 1.47712 − 0.14 = 0.24405. Best 0.40 − 0.6 × 0.15595 = 0.3064 → 0.31; to 0.40 + 0.6 × (0.29286 − 0.40) = 0.3357 → 0.34;
        // from 0.20 + 0.6 × (0.77 × 0.24405 − 0.20) = 0.1928 → 0.19. Inclusive, the average of all six bands: ends at 1.24167 × 0.24405 = 0.30303:
        // 0.3418 → 0.34, and 0.75 × 0.24405 = 0.18304: 0.1898 → 0.19.
        [room(CORP, 'Meeting room', 'Video calls and hybrid meetings', 4, 2.8, 2.5), [0.31, 0.19, 0.34], 'gbg-video-7e', true, 'Medium'],
        [room(CORP, 'Boardroom', 'Inclusive meetings', 4, 2.8, 2.5), [0.31, 0.19, 0.34], 'bb93-hearing', true, 'Low'],
        // ITU-R BS.1116-3: 5 × 5 × 3 = 75 m³, floor 25 m²: 0.25 × 0.75^⅓ = 0.25 × 0.90856 = 0.22714 → 0.23, ± 0.05: 0.177 → 0.18, 0.277 → 0.28.
        [room(STUDIO, 'Control room', MIX, 5, 5, 3), [0.23, 0.18, 0.28], 'itu-listening', false, 'High'],
        [room(STUDIO, 'Control room', MIX, 4, 4, 3), [null, null, 0.5], 'bb93-control', false, 'Medium'],        // floor 16 m²
        [room(STUDIO, 'Home studio', MIX, 4, 4, 3), [null, null, 0.5], 'bb93-control-home', true, 'Low'],
        [room(RES, 'Home studio', MIX, 4, 4, 3), [null, null, 0.5], 'bb93-control-home', true, 'Low'],            // offered for homes too
        // BBC 1966 curve (a), between 62.3 m³ (0.312 s) and 101.9 m³ (0.354 s): 75 m³: 0.312 + 0.042 × 12.7 / 39.6 = 0.32547
        // → 0.33; ± 20 %: 0.26038 → 0.26, 0.39056 → 0.39. 12.5 m³ holds 0.29 (0.232 → 0.23, 0.348 → 0.35); 180 m³ holds 0.412 (0.33–0.49).
        [room(STUDIO, 'Recording studio', 'Recording voice', 5, 5, 3), [0.33, 0.26, 0.39], 'bbc-speech', false, 'Low'],
        [room(STUDIO, 'Recording studio', 'Recording voice', 2.5, 2, 2.5), [0.29, 0.23, 0.35], 'bbc-speech-small', true, 'Low'],
        [room(STUDIO, 'Recording studio', 'Recording voice', 10, 6, 3), [0.41, 0.33, 0.49], 'bbc-speech-large', true, 'Low'],
        // University of Queensland 2021: 0.5–1.0 s; the middle is the app's own aim.
        [room(STUDIO, 'Recording studio', 'Recording music', 8, 6, 3), [0.75, 0.5, 1], 'uq-music-live', false, 'Medium'],
        // Curve (c): 204 m³ 0.307 and 283.2 m³ 0.353: 240 m³: 0.307 + 0.046 × 36 / 79.2 = 0.32791 → 0.33; 0.26233 → 0.26; 0.39349 → 0.39. 75 m³ holds 0.212 (0.1696 → 0.17, 0.2544 → 0.25).
        [room(STUDIO, 'Recording studio', 'Recording voice and music', 10, 8, 3), [0.33, 0.26, 0.39], 'bbc-mixed', false, 'Low'],
        [room(STUDIO, 'Recording studio', 'Recording voice and music', 5, 5, 3), [0.21, 0.17, 0.25], 'bbc-mixed-small', true, 'Low'],
        [room(STUDIO, 'Home studio', 'Recording music', 4, 4, 2.5), [0.4, 0.3, 0.5], 'uq-music-home', true, 'Low'],
        [room(STUDIO, 'Home studio', 'Recording voice', 5, 5, 3), [0.33, 0.26, 0.39], 'bbc-speech-home', true, 'Low'],
        [room(STUDIO, 'Home studio', 'Recording voice and music', 5, 5, 3), [0.21, 0.17, 0.25], 'bbc-mixed-home', true, 'Low'],
        // LEED apartments, below 0.6 s: at most 0.59 s.
        [room(RES, 'Living room', 'Living and relaxing', 8, 6, 3), [null, null, 0.59], 'leed-homes', false, 'Low'],
        [room(RES, 'Bedroom', 'Sleeping and relaxing', 8, 6, 3), [null, null, 0.59], 'leed-homes', false, 'Low'],
        [room(RES, 'Home theatre', F, 10, 9, 3), [0.41, 0.2, 0.5], 'rp22-large', true, 'Low'],
        [room(RES, 'Home theatre', F, 4, 2.4, 2.5), [0.19, 0.19, 0.29], 'rp22-small', true, 'Low'],
      ];
      const bad = CASES.filter(([r, want, rule, guide, trust]) => { const q = TS.recommend(r); return !q || json(tri(q)) !== json(want) || q.criterionId !== rule || q.guide !== guide || q.trust.level !== trust; });
      check('Small and big rooms, recording rooms and small studios: each target as its source gives it, worked out by hand, with its rule, its trust and whether it is a guide value', !bad.length,
        bad.map(([r, want, rule]) => { const q = TS.recommend(r); return `${r.type} · ${r.use}: ${q ? `${json(tri(q))} ${q.criterionId} ${q.guide} ${q.trust.level}` : 'none'}, want ${json(want)} ${rule}`; }).join('; ') || `${CASES.length} rooms`);
      const guides = CASES.filter(c => c[3]).map(c => TS.recommend(c[0])), others = CASES.filter(c => !c[3]).map(c => TS.recommend(c[0]));
      check('A guide value always says so: in the recommendation, in what the project keeps and in the verdict; a published value never does',
        guides.every(q => (q.record.joined ? /^Guide value: this size is between two published rules/ : /^Guide value, not from a standard\. Ask an engineer\./).test(q.about) && q.record.guide === true && /guide value/.test(TS.verdictNote({ source: 'recommended', record: q.record }))) && others.every(q => !/Guide value/.test(q.about) && !q.record.guide && TS.verdictNote({ source: 'recommended', record: q.record }) === null), `${guides.length} guide values, ${others.length} published`);
      const far = TS.availability(room(STUDIO, 'Recording studio', 'Recording voice', 12, 10, 4)), hall = TS.availability(room(CORP, 'Conference room', M, 20, 20, 3)), tiny = TS.availability(room(CORP, 'Meeting room', M, 1.5, 1.5, 2));
      // A small change of size, a small change of target: 24 to 31 m³ in steps of 0.05 m³ (2 cm of height at 2.5 m): the
      // upper limit may not move by more than 0.01 s from one step to the next.
      const jumps = []; let steps = 0;
      [[CORP, 'Meeting room', M], [CORP, 'Meeting room', 'Video calls and hybrid meetings'], [CORP, 'Boardroom', 'Inclusive meetings'], [CORP, 'Private office', M], [CORP, 'Training room', T], [EDU, 'Classroom', T], [EDU, 'Classroom', 'Inclusive teaching'], [EDU, 'Training room', T], [HEALTH, 'Therapy room', 'Therapy and group sessions']].forEach(([i, t, u]) => {
        let was = null;
        for (let k = 0; k <= 140; k++) {
          const H = (24 + k * 0.05) / 10, r = room(i, t, u, 4, 2.5, H), q = TS.recommend(r), now = q.max; steps++;
          if (was != null && Math.abs(now - was) > 0.0101) jumps.push(`${t} · ${u} at ${(H * 10).toFixed(2)} m³: ${json(was)} → ${json(now)}`);
          was = now;
        }
      });
      check('From 24 to 31 m³ no target jumps: 2 cm of ceiling height moves no upper limit by more than a rounding step (it used to jump from 0.50 to 0.36 s at 30 m³)', !jumps.length, jumps.slice(0, 3).join('; ') || `${steps} rooms`);
      check('Above 300 m³, where no source goes, there is still no target, with the reason (voice at 480 m³, a conference room of 1200 m³); nor for a 4.5 m³ box', [far, hall, tiny].every(a => a.status === 'outside' && !a.target && a.message), [far, hall, tiny].map(a => a.status).join(', '));
    }

    status('Own criteria first…');
    {
      // Inside their range the app's own criteria decide, as before: DIN A3 at 30 m³ 0.30 (0.24–0.36) and 60 m³ 0.32 × 1.77815 − 0.17 = 0.39901 → 0.40; EBU at 90 m³, floor 30 m²: 0.25 × 0.96549 = 0.24137 → 0.24.
      const own = [[room(CORP, 'Meeting room', 'Meetings and presentations', 5, 3, 2), [0.3, 0.24, 0.36], 'din18041-A3'], [room(CORP, 'Meeting room', 'Meetings and presentations', 6, 4, 2.5), [0.4, 0.32, 0.48], 'din18041-A3'],
        [room(STUDIO, 'Control room', 'Mixing and critical listening', 6, 5, 3), [0.24, 0.2, 0.4], 'ebu3276-control-room'], [room(RES, 'Living room', 'Living and relaxing', 6, 4, 2.5), [0.47, 0.3, 0.6], 'home-furnished-room'],
        [room(CORP, 'Private office', 'Focused desk work', 3, 3, 2.5), [null, null, 0.75], 'nbc2016-small-office']];
      const bad = own.filter(([r, w, id]) => { const q = TS.recommend(r); return json(tri(q)) !== json(w) || q.criterionId !== id || q.guide; });
      check('Where the app\'s own criteria cover the room they still decide, unchanged; the workbook only fills what they leave out', !bad.length, bad.map(([r]) => json(tri(TS.recommend(r)))).join('; ') || `${own.length} rooms`);
      const office = TS.recommend(own[4][0]);
      check('The office limits from the 2016 Indian code say that a new edition has replaced it', /new edition \(SP 7:2026\)/.test(office.trust.why), office.trust.why);
    }

    status('Judging…');
    {
      const judge = (r, v) => {
        const t = TS.recommend(r), pol = EV.policyFor(r, t), res = { valid: true, bands: D.BANDS.map((f, i) => ({ f, rt60: v[i], path: 'T20', quality: 'Good' })) };
        const x = EV.verdict(AM.services.rt60Average.ofBands(res, pol.primary), t, pol);
        return { t, pol, x, say: EV.explain(x, t, pol) };
      };
      const small = room(CORP, 'Meeting room', 'Meetings and presentations', 4, 2.24, 2.5); // 22.4 m³: at most 0.40 s on average, 250 Hz–4 kHz
      // 0.45, 0.40, 0.35, 0.35, 0.35: average 0.38.
      const a = judge(small, [0.58, 0.45, 0.4, 0.35, 0.35, 0.35]);
      check('A small meeting room (Gothenburg): the average of 250 Hz–4 kHz at most 0.40 s: 0.38 s meets it, and the answer says the average and the limit',
        a.x.status === 'within' && Math.abs(a.x.value - 0.38) < 1e-9 && a.say.headline === 'Meets the target' && /0\.38 s/.test(a.say.lines[0]) && /0\.40 s limit/.test(a.say.lines[0]), `${a.x.status}: ${a.say.lines.join(' ')}`);
      // 0.60 at 250 Hz, the rest 0.30: average 0.36, under the limit, though the source allows one band at most 0.50: the app judges the average only.
      // Then 0.45 everywhere: the average is over.
      const b = judge(small, [0.9, 0.6, 0.3, 0.3, 0.3, 0.3]), c = judge(small, [0.5, 0.45, 0.45, 0.45, 0.45, 0.45]);
      check('Only the average decides: one long band with a good average meets the target, and nothing is said about the band; a long average does not meet it', b.x.status === 'within' && !/250 Hz/.test(b.say.lines.join(' ').replace(/from 250 Hz to 4 kHz/g, '')) && c.x.status === 'above' && /at most 0\.40 s/.test(c.say.lines[0]), `${b.say.lines.join(' ')} | ${c.say.lines.join(' ')}`);
      // Too dry. An upper limit alone would pass any dead room: the app warns under DIN A3's lower limit at 30 m³, 0.8 × 0.30268 = 0.24 s; 0.2 s in a
      // private office (NBC, no lower limit of its own in any standard here); 0.24 and 0.2 themselves are not too dry.
      const office = room(CORP, 'Private office', 'Focused desk work', 4, 3, 2.7), flat = x => [x, x, x, x, x, x];
      const d1 = judge(small, flat(0.23)), d2 = judge(small, flat(0.24)), d3 = judge(office, flat(0.12)), d4 = judge(office, flat(0.2)), d5 = judge(office, [0.1, 0.4, 0.1, 0.1, 0.1, 0.1]); // average 0.175
      check('A dead room no longer passes: a small meeting room at 0.23 s and an office at 0.12 s are “Too dry”, with the level; at 0.24 s and 0.20 s they meet the target; one longer band does not hide it',
        d1.x.status === 'below' && d1.say.headline === 'Too dry' && d1.x.dry.level === 0.24 && d2.x.status === 'within' && d3.x.status === 'below' && d3.x.dry.level === 0.2 && /0\.20 s/.test(d3.say.lines.join(' ')) && d4.x.status === 'within' && d5.x.status === 'below', `${d1.say.lines.join(' ')} | ${d3.say.lines.join(' ')}`);
      // 28 m³, between the two rules: the average 0.24–0.38, worked out above (CASES).
      const mid = room(CORP, 'Meeting room', 'Meetings and presentations', 4, 2.8, 2.5), j1 = judge(mid, [0.9, 0.5, 0.36, 0.34, 0.34, 0.32]), j2 = judge(mid, flat(0.39)), j5 = judge(mid, flat(0.22));
      check('A 28 m³ meeting room, between two rules: the average has to be 0.24–0.38 s; 0.37 s with 250 Hz at 0.50 s meets it, 0.39 s and 0.22 s do not',
        j1.x.status === 'within' && j2.x.status === 'above' && j5.x.status === 'below', [j1, j2, j5].map(z => `${z.x.status}: ${z.say.lines.join(' ')}`).join(' | '));
      // ITU: 0.23 (0.18–0.28), the average of its bands from 250 Hz up.
      const it = room(STUDIO, 'Control room', 'Mixing and critical listening', 5, 5, 3), f = judge(it, [0.5, 0.3, 0.23, 0.2, 0.2, 0.17]), g = judge(it, flat(0.29));
      check('A small control room (ITU): the average within 0.18–0.28 s', f.x.status === 'within' && g.x.status === 'above', `${f.x.status}; ${g.say.lines.join(' ')}`);
      // BB93: the average of 500 Hz–2 kHz only: 0.6, 0.5, 0.4 → 0.50 meets it; 250 Hz at 0.9 is not in it.
      const h = judge(room(STUDIO, 'Control room', 'Mixing and critical listening', 4, 4, 3), [1, 0.9, 0.6, 0.5, 0.4, 0.4]);
      check('A control room with a small floor (BB93): the average of 500 Hz–2 kHz, at most 0.50 s', h.x.status === 'within' && json(h.pol.primary) === '[500,1000,2000]' && Math.abs(h.x.value - 0.5) < 1e-9, h.say.lines.join(' '));
      // BB93 for people who need clear speech: the average of all six at most 0.4.
      const k = room(CORP, 'Boardroom', 'Inclusive meetings', 4, 2.24, 2.5), m = judge(k, [0.6, 0.4, 0.35, 0.35, 0.35, 0.35]), q = judge(k, [0.7, 0.5, 0.4, 0.35, 0.35, 0.35]);
      check('Inclusive meetings in a small room (BB93): the average of 125 Hz–4 kHz at most 0.40 s: 2.40 ÷ 6 = 0.40 s meets it, 2.65 ÷ 6 = 0.44 s does not', json(m.pol.primary) === json(D.BANDS) && m.x.status === 'within' && q.x.status === 'above', `${m.x.status}, ${q.x.status}`);
      // Voice recording 0.33 (0.26–0.39) on average, 500 Hz–2 kHz; music 0.5–1.0; big homes at most 0.59.
      const v1 = judge(room(STUDIO, 'Recording studio', 'Recording voice', 5, 5, 3), [0.9, 0.9, 0.39, 0.33, 0.26, 0.1]), v2 = judge(room(STUDIO, 'Recording studio', 'Recording voice', 5, 5, 3), [0.3, 0.3, 0.45, 0.4, 0.38, 0.3]);
      const mu = judge(room(STUDIO, 'Recording studio', 'Recording music', 8, 6, 3), [1.4, 1.3, 1.1, 0.9, 0.8, 0.5]), dry = judge(room(STUDIO, 'Recording studio', 'Recording music', 8, 6, 3), [0.4, 0.4, 0.4, 0.4, 0.4, 0.4]), lv = judge(room(RES, 'Living room', 'Living and relaxing', 8, 6, 3), [0.9, 0.8, 0.7, 0.6, 0.5, 0.4]);
      check('Voice recording: the average of 500 Hz–2 kHz within 0.26–0.39 s (0.33 meets it, 0.41 does not); music 0.5–1.0 s (0.93 meets it, 0.40 is too dry); a big living room at most 0.59 s (0.60 does not meet it)',
        v1.x.status === 'within' && v2.x.status === 'above' && mu.x.status === 'within' && dry.x.status === 'below' && lv.x.status === 'above', [v1, v2, mu, dry, lv].map(z => z.x.status).join(', '));
      check('The rules say what is the app\'s own: the range around the BBC curve, and a guide value', /range around it is the app's own/.test(v1.pol.basis) && /guide value/.test(judge(room(STUDIO, 'Home studio', 'Mixing and critical listening', 4, 4, 3), [0.3, 0.3, 0.3, 0.3, 0.3, 0.3]).pol.basis) && !/undefined|NaN|null/.test(Object.values(EV.POLICIES).map(z => [z.basis, z.brief, z.label, z.short, z.span].join(' ')).join(' ')), v1.pol.basis);
    }

    status('Reference…');
    {
      const all = D.INDUSTRIES.flatMap(i => D.roomTypesFor(i.name).filter(t => t !== D.OTHER_TYPE).map(t => ({ industry: i.name, type: t })));
      const lacking = all.filter(r => { const x = REF.room(r), o = REF.others(r, null); return !x || !(x.vMin < x.vMax) || REF.tips(r).length !== 4 || (r.type === 'Home studio' ? o.length > 0 : !o.length) || o.some(q => !/\d\.\d\d s/.test(q.value) || !q.from || !/^https?:/.test(q.url)); });
      check('Every room the app offers has its usual size, four notes, and what other sources say, each with a number and a link (a home studio has none: no source names one)', !lacking.length, lacking.map(r => r.type).join(', ') || `${all.length} rooms`);
      const mr = room(CORP, 'Meeting room', 'Meetings and presentations', 4, 2.8, 2.5), o = REF.others(mr, TS.recommend(mr));
      check('What others say leaves out the source the target itself comes from, and never changes the target', o.length > 2 && !o.some(q => /Gothenburg/.test(q.short)) && REF.others(mr, null).some(q => /Gothenburg/.test(q.short)), o.map(q => `${q.from} ${q.value}`).join('; '));
      check('The size check: a meeting room is usually 15–120 m³: nothing at 28 m³, a sentence at 180 m³', REF.sizeNote(mr, 28) === null && /15 to 120 m³/.test(REF.sizeNote(mr, 180) || ''), REF.sizeNote(mr, 180));
    }

    status('Saved…');
    {
      const p = S.state.projects.find(x => x.id === 'old-recording');
      check('A studio saved with “Recording” opens, keeps its activity and its own target, can go on, and is told the three new activities; new rooms are not offered the old one',
        p && p.room.use === 'Recording' && json(tri(p.target)) === json([0.4, 0.3, 0.5]) && W.get('room').canContinue(p).ok !== false && /Recording voice.*Recording music/.test(TS.availability(p.room).message) && !TS.knownUses('Recording studio').includes('Recording'), p ? `${json(W.get('room').canContinue(p))} ${TS.availability(p.room).message}` : 'not loaded');
      p.room.use = 'Recording voice'; W.get('target').sync(p);
      check('Choosing one of them keeps the project\'s own target and offers the recommendation', p.target.source === 'custom' && TS.recommend(p.room).criterionId === 'bbc-speech', TS.fullText(TS.recommend(p.room)));
    }

    status('Screens…');
    {
      const app = $('app'), p = S.state.projects.find(x => x.id === 'old-recording');
      const show = async (r, stage) => { Object.assign(p.room, r); p.target = Object.assign(D.newTarget()); W.get('target').sync(p); S.openProject(p.id); S.go(stage); await sleep(200); return app.textContent; };
      const t1 = await show({ industry: CORP, type: 'Meeting room', use: 'Meetings and presentations', L: 4, W: 2.8, H: 2.5 }, 'target'), card = app.querySelector('.card-rec');
      check('Target step, a 28 m³ meeting room: the number, why, where it comes from with a link, how far to trust it, what others say and the notes; that it lies between two published rules',
        /0\.34/.test(card.textContent) && /0\.24–0\.38/.test(card.textContent) && /between two published rules/.test(card.textContent) && /Why this number\?/.test(card.textContent) && /City of Gothenburg/.test(card.textContent) && /How far to trust it/.test(card.textContent) && /Medium/.test(card.textContent) && !!card.querySelector('a[href^="https://"][rel~="noopener"]') && /What others say/.test(t1) && /Good to know about this room/.test(t1) && !/Ask an engineer/.test(card.textContent), card.textContent.slice(0, 300));
      const t2 = await show({ industry: RES, type: 'Home studio', use: 'Mixing and critical listening', L: 4, W: 4, H: 3 }, 'target');
      check('Target step, a small home studio: marked “Guide value, not from a standard. Ask an engineer.” and trust Low', /Guide value, not from a standard\. Ask an engineer\./.test(t2) && /Low/.test(app.querySelector('.card-rec').textContent), app.querySelector('.card-rec').textContent.slice(0, 200));
      const t3 = await show({ industry: CORP, type: 'Meeting room', use: 'Meetings and presentations', L: 9, W: 7, H: 3 }, 'room');
      check('Room Setup, a 189 m³ meeting room: the usual size is said; the target is still there', /usual size of this room type is 15 to 120 m³/.test(t3) && /0\.56 s/.test(app.querySelector('.card-summary').textContent), 'note shown');
    }
    status('Done');
    document.title = `${results.filter(t => t.ok).length}/${results.length} passed`;
    return results;
  }
  window.RT60_REFERENCE_DONE = run().catch(e => { check('The test ran to the end', false, `${e.message}\n${e.stack || ''}`); status('Error'); document.title = 'error'; return results; });
})();
