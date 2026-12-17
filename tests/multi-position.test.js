/* Tests of the measuring positions and the verdict policy (tests/multi-position.html). Development only.

   Part A (on load)
     A1 the room per band is the arithmetic mean of the positions with a reliable value there, worked out by hand for every
        band; n of N, spread, path and quality per band
     A2 a band missing at one position is averaged over the others and says so; missing everywhere: no value, with each
        position's reason; nothing is put in its place
     A3 one position: the room's values are exactly the take's (the signal processing is not touched), and averaging
        changes nothing it reads
     A4 through the Processing step: valid takes at P1 and P2 are both kept; a new take at P1 replaces only P1 (kept as
        superseded); an invalid take at P2 is kept as the latest attempt with its reason, never as a value, and the earlier
        valid P2 stays; the session needs two valid positions before Results continues; the next position is offered
     A5 the verdict policy by room category (js/data/targets.js): meeting room (DIN 18041 A1–A4: 250 Hz–2 kHz against the
        target range, 125 Hz and 4 kHz against the standard's own limits, all judged), office (NBC 2016: an upper limit at
        500 Hz only), listening room (EBU Tech 3276: 250 Hz–4 kHz and its mask at 125 Hz), a dwelling and a room without a
        criterion (no recommendation: the app's default bands, for the project's own target only), a classroom (DIN 18041
        A3 alone), a custom target
     A6 an average inside the range does not pass the room when a judged band is outside it; the edge bands decide the
        verdict against their own limits; a judged band not measured leaves the verdict incomplete; an upper-limit target
        is never "below"; too few bands: not assessed
     A7 the PDF and the report form's record agree with the room: positions, each position's band values, the room's band
        values, the verdict and its summary; the record's 1000 Hz value is the room's, not the latest take's
     A8 the report stays locked unless the server confirms this project's receipt, on every download; a receipt stored in
        the browser alone unlocks nothing
     A9 a project measured before positions were kept is migrated: its take becomes P1, nothing measured is lost, the
        steps that show the result are marked for review and the reason is given
   Part B (one click; virtual device, tests/virtual-room.js)
     B1 the guided workflow: P1 measured; Processing and Results lead to P2; Results does not continue with one position
     B2 the background has to be measured again at P2 before its take
     B3 an invalid take at P2 is rejected with its reason and can be retried; P1 is untouched
     B4 the retry at P2 completes the session; the room is the mean of P1 and P2 band by band (worked out here)
     B5 an optional third position is added and averaged in; leaving and reopening the project keeps every position */
(function () {
  'use strict';
  const results = window.MULTI_POSITION_TEST = [];
  const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: detail == null ? '' : String(detail) }); show(); };
  const status = t => { const el = document.getElementById('mp-status'); if (el) el.textContent = t; };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function show() {
    const el = document.getElementById('mp-out');
    if (el) el.innerHTML = results.map(t => `<li class="${t.ok ? 'ok' : 'bad'}"><b>${t.ok ? 'PASS' : 'FAIL'}</b> ${esc(t.name)}<br><small>${esc(t.detail)}</small></li>`).join('');
    document.title = `${results.filter(t => t.ok).length}/${results.length} passed`;
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function until(fn, what, ms = 60000) {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) { const v = fn(); if (v) return v; await sleep(50); }
    throw new Error(`Timed out waiting for ${what}`);
  }
  const close = (a, b, tol = 1e-12) => typeof a === 'number' && Math.abs(a - b) <= tol;
  const json = o => JSON.stringify(o);
  const copy = o => JSON.parse(JSON.stringify(o));
  const textOf = h => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.replace(/\s+/g, ' '); };
  const bad = s => /NaN|Infinity|undefined/.test(s);
  const pdfText = bytes => [...Array.from(bytes, c => String.fromCharCode(c)).join('').matchAll(/<([0-9A-F]+)> Tj/g)].map(m => m[1].replace(/../g, h => String.fromCharCode(parseInt(h, 16)))).join(' ').replace(/\x96/g, '–').replace(/\s+/g, ' ');
  const NR = 'Only 21 dB of the room\'s own decay above the recording background noise. T20 needs 35 dB.';

  let A = null; // shared with part B: the app's modules

  async function partA() {
    await window.HARNESS_READY;
    await until(() => AM.store && AM.store.state && AM.app && AM.services.spatial && AM.services.evaluation, 'the app');
    const S = AM.store, W = AM.workflow, D = AM.derive, SP = AM.services.spatial, EV = AM.services.evaluation, RA = AM.services.rt60Average, AC = AM.acoustics, fmt = AM.util.fmt;
    const B = AM.demo.BANDS;
    A = { S, W, D, SP, EV, RA, AC, fmt, B };
    const band = (f, rt60, extra) => Object.assign({ f, rt60, t20: null, t30: rt60, path: rt60 == null ? null : 'T30', quality: rt60 == null ? 'Insufficient' : 'Good', confidence: rt60 == null ? 'None' : 'High', reason: rt60 == null ? NR : null }, extra);
    const result = (id, pos, vals, extra) => Object.assign({ valid: true, status: 'valid', referenceBand: 1000, recordingId: id, takenAt: `2026-10-16T09:0${id.slice(-1)}:00.000Z`, headline: { f: 1000, rt60: vals[3], method: 'T30', quality: 'Good', confidence: 'High' }, meta: { position: pos }, warnings: [],
      bands: B.map((f, i) => (vals[i] && typeof vals[i] === 'object' ? vals[i] : band(f, vals[i]))) }, extra);

    /* ===== A1 aggregation, every band, by hand ===== */
    status('Aggregation…');
    {
      // P1 0.62 0.58 0.60 0.45 0.56 0.40; P2 0.70 0.62 0.54 0.49 0.50 0.44; P3 0.66 0.55 0.57 0.47 0.53 0.42.
      // 125 Hz: (0.62 + 0.70 + 0.66) ÷ 3 = 1.98 ÷ 3 = 0.66; 250: 1.75 ÷ 3; 500: 1.71 ÷ 3 = 0.57; 1000: 1.41 ÷ 3 = 0.47;
      // 2000: 1.59 ÷ 3 = 0.53; 4000: 1.26 ÷ 3 = 0.42. Spread 125 Hz: 0.70 − 0.62 = 0.08.
      const p1 = result('r1', 'P1', [0.62, 0.58, 0.60, 0.45, 0.56, 0.40]), p2 = result('r2', 'P2', [0.70, 0.62, 0.54, 0.49, 0.50, 0.44]), p3 = result('r3', 'P3', [0.66, 0.55, 0.57, 0.47, 0.53, 0.42]);
      const want = [1.98, 1.75, 1.71, 1.41, 1.59, 1.26].map(x => x / 3), spread = [0.08, 0.07, 0.06, 0.04, 0.06, 0.04];
      const r = SP.aggregate([{ id: 'P1', result: p1 }, { id: 'P2', result: p2 }, { id: 'P3', result: p3 }]);
      check('A1 Every band is the arithmetic mean of the three positions (worked out here: 0.660, 0.583, 0.570, 0.470, 0.530, 0.420 s), with 3 of 3 positions and the spread (longest − shortest)',
        r && r.count === 3 && r.complete && r.bands.every((b, i) => close(b.rt60, want[i], 1e-12) && b.n === 3 && b.of === 3 && close(b.spread, spread[i], 1e-9) && b.path === 'T30' && b.quality === 'Good'),
        r ? r.bands.map(b => `${b.f}: ${b.rt60.toFixed(4)} (n ${b.n}/${b.of}, spread ${b.spread.toFixed(2)})`).join(' · ') : 'none');
      check('A1 The room keeps each position\'s own value per band, the 1000 Hz band as its headline (0.47 s), and the positions it rests on',
        json(r.bands.find(b => b.f === 125).values.map(v => v.rt60)) === json([0.62, 0.70, 0.66]) && close(r.headline.rt60, 1.41 / 3) && json(r.positions.map(x => x.id)) === json(['P1', 'P2', 'P3']) && r.positions[1].rt60[4000] === 0.44,
        `headline ${r.headline.rt60}; positions ${r.positions.map(x => x.id).join(', ')}`);
      // Mixed paths and qualities: a band with T20 at one position is "T30/T20" and Fair; Good only when every position is.
      const p2b = result('r2', 'P2', [0.70, band(250, 0.62, { path: 'T20', quality: 'Fair', confidence: 'Medium' }), 0.54, 0.49, 0.50, 0.44]);
      const r2 = SP.aggregate([{ id: 'P1', result: p1 }, { id: 'P2', result: p2b }]), b250 = r2.bands.find(b => b.f === 250);
      check('A1 A band measured with T30 at one position and T20 at the other reads "T30/T20", quality Fair (Good only when every position is Good)',
        b250.path === 'T30/T20' && b250.quality === 'Fair' && b250.confidence === 'Medium' && close(b250.rt60, (0.58 + 0.62) / 2) && r2.bands.find(b => b.f === 500).quality === 'Good', `${b250.path} ${b250.quality}`);
      // Two positions: the minimum. One: not complete.
      check('A1 The session is complete with two valid positions (the minimum, ISO 3382-2 survey method), not with one', SP.MIN_POSITIONS === 2 && r2.complete && !SP.aggregate([{ id: 'P1', result: p1 }]).complete, `minimum ${SP.MIN_POSITIONS}`);
    }

    /* ===== A2 missing bands ===== */
    {
      // 125 Hz not reliable at P2: (0.62 + 0.66) ÷ 2 = 0.64, "2 of 3"; 4000 Hz at no position: no value, each reason named.
      const p1 = result('r1', 'P1', [0.62, 0.58, 0.60, 0.45, 0.56, null]), p2 = result('r2', 'P2', [null, 0.62, 0.54, 0.49, 0.50, null]), p3 = result('r3', 'P3', [0.66, 0.55, 0.57, 0.47, 0.53, null]);
      const r = SP.aggregate([{ id: 'P1', result: p1 }, { id: 'P2', result: p2 }, { id: 'P3', result: p3 }]);
      const b125 = r.bands.find(b => b.f === 125), b4k = r.bands.find(b => b.f === 4000);
      check('A2 125 Hz not reliable at P2: the mean of P1 and P3, 1.28 ÷ 2 = 0.64 s, "measured at 2 of 3 positions", P2 named; quality Fair',
        close(b125.rt60, 0.64, 1e-12) && b125.n === 2 && b125.of === 3 && /Measured at 2 of 3 positions; P2 has no reliable value/.test(b125.notes[0]) && b125.quality === 'Fair', b125.notes[0]);
      check('A2 4000 Hz at no position: no value (null, never 0), each position\'s reason given, and the all-band average leaves it out',
        b4k.rt60 === null && b4k.n === 0 && b4k.quality === 'Insufficient' && /P1: Only 21 dB/.test(b4k.reason) && /P3: Only 21 dB/.test(b4k.reason) && RA.of(r).n === 5 && json(RA.of(r).missing.map(x => x.f)) === json([4000]), b4k.reason.slice(0, 120));
      const invalid = Object.assign(result('r4', 'P2', [0.9, 0.9, 0.9, 0.9, 0.9, 0.9]), { valid: false, status: 'invalid' });
      const r2 = SP.aggregate([{ id: 'P1', result: p1 }, { id: 'P2', result: invalid }]);
      check('A2 A result that is not valid is never part of the room (here only P1 counts, so the room is not complete)', r2.count === 1 && !r2.complete && r2.bands.every(b => b.values.length === 1), `count ${r2.count}`);
    }

    /* ===== A3 one position: exactly the take ===== */
    status('One position…');
    const AN = AM.analysis, PROC = AM.services.processing, FIX = window.FIX;
    const plan = AN.sweepPlan(48000), sweep = AN.makeSweep(plan);
    function take(id, takenAt, rt, seed, pos, extra = {}) {
      const ir = FIX.roomIR({ fs: 48000, seconds: 3, rt, seed, directDb: 28 });
      const rec = FIX.recordSweep({ plan, sweep, ir, peakDbfs: -12, noiseDbfs: -70, noiseKind: 'pink', latency: 0.07, seed });
      const an = AN.analyseTake(rec, plan, sweep);
      return Object.assign({ id, takenAt, status: 'captured', reason: an.reason || null, deviceLabel: 'Test fixture recording', outputLabel: '', deviceKind: 'computer', position: pos,
        sampleRate: plan.fs, settings: {}, plan: Object.assign({}, plan, { levelDb: 0 }), levels: an.levels, waveform: [], analysis: an, warnings: [] }, extra);
    }
    // Two spots of one meeting room: P1 and P2 differ by a few per cent, as positions do.
    const roomP1 = [0.62, 0.58, 0.60, 0.45, 0.56, 0.40], roomP2 = [0.66, 0.61, 0.57, 0.48, 0.52, 0.42], roomP1b = [0.64, 0.59, 0.61, 0.46, 0.55, 0.41];
    const t1 = take('mp-p1', '2026-10-16T09:00:00.000Z', roomP1, 31, 'P1'), r1 = PROC.evaluate(t1, {});
    {
      const before = json(r1), one = SP.aggregate([{ id: 'P1', result: r1 }]);
      check('A3 One position: every band of the room is the take\'s own RT60, path and quality, and the 1000 Hz headline is the take\'s (the signal processing is not touched)',
        r1.valid && one.bands.every((b, i) => b.rt60 === (RA.eligible(r1.bands[i]) ? r1.bands[i].rt60 : null) && b.path === (RA.eligible(r1.bands[i]) ? r1.bands[i].path : null) && b.quality === r1.bands[i].quality) && one.headline.rt60 === r1.headline.rt60 && json(r1) === before,
        r1.bands.map(b => `${b.f}: ${b.rt60} ${b.path}`).join(', '));
    }

    /* ===== A4 through the Processing step ===== */
    status('Processing positions (about 10 s)…');
    S.startProject('new');
    S.autofillTo('target');
    const p = S.state.project;
    S.set('room', Object.assign(copy(p.room), { name: 'Multi-position test room', type: 'Meeting room', use: 'Meetings and presentations', L: 9, W: 7, H: 3 }));
    p.setup.noise = { status: 'valid', takenAt: '2026-10-16T08:59:00.000Z', leqDbfs: -70, position: 'P1' };
    p.completed = W.STAGES.slice(0, W.idx('measure') + 1).map(s => s.id);
    p.review = [];
    S.emit();
    const ctx = () => ({ project: S.state.project, state: S.state });
    async function process(t) {
      p.measurement.recording = copy(t);
      S.emit();
      S.go('processing');
      await until(() => (p.processing.result && p.processing.result.recordingId === t.id) || (p.processing.attempt && p.processing.attempt.recordingId === t.id), `processing of ${t.id}`);
      await sleep(150);
    }
    await process(t1);
    {
      const s = D.positions(p), pv = W.get('processing').view(ctx()), rc = W.get('results').canContinue(p);
      check('A4 P1 valid: the room is measured at 1 of 2 positions; Processing leads to the next position ("Measure position P2") and Results does not continue, saying why',
        s.count === 1 && !s.complete && s.next === 'P2' && pv.primary && pv.primary.action === 'nextPosition' && /Measure position P2/.test(pv.primary.label) && /1 of 2 positions/.test(textOf(pv.body))
          && !rc.ok && /Measure at least 2 positions: 1 is measured\. Next: P2/.test(rc.reason),
        `${pv.primary && pv.primary.label} · ${rc.reason}`);
      const rv = textOf(W.get('results').view(ctx()).body);
      check('A4 Results says the room is not complete yet (1 of 2 positions) and offers the next position', /Measured at 1 of 2 positions/.test(rv) && /Measure position P2/.test(rv) && !bad(rv), rv.slice(rv.indexOf('Measured at 1 of 2'), rv.indexOf('Measured at 1 of 2') + 120));
      W.get('processing').actions.nextPosition(ctx());
      check('A4 "Measure position P2" selects P2 for the next take and opens Acoustic Measurement; nothing finished is put up for review', p.setup.position === 'P2' && S.state.current === 'measure' && !p.review.length, `position ${p.setup.position}; step ${S.state.current}; review ${p.review.join(', ') || 'none'}`);
    }
    const t2 = take('mp-p2', '2026-10-16T09:10:00.000Z', roomP2, 32, 'P2'), r2check = PROC.evaluate(t2, {});
    p.setup.noise = { status: 'valid', takenAt: '2026-10-16T09:09:00.000Z', leqDbfs: -70, position: 'P2' };
    await process(t2);
    const hand = (rs, f) => rs.map(r => r.bands.find(b => b.f === f)).filter(b => RA.eligible(b)).map(b => b.rt60);
    {
      const s = D.positions(p), room = D.room(p), rA = p.processing.positions.P1, rB = p.processing.positions.P2;
      const want = B.map(f => { const v = hand([rA, rB], f); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; });
      check('A4 P2 valid: both takes are kept, one per position; the room is complete and every band is the mean of P1 and P2 (worked out here); Results continues',
        s.count === 2 && s.complete && rA.recordingId === 'mp-p1' && rB.recordingId === 'mp-p2' && !(p.processing.history || []).length && room.bands.every((b, i) => (want[i] == null ? b.rt60 === null : close(b.rt60, want[i], 1e-12))) && W.get('results').canContinue(p).ok,
        room.bands.map(b => `${b.f}: ${b.rt60 && b.rt60.toFixed(3)}`).join(', '));
      check('A4 Processing then says the session is complete (P3 optional) and continues to Results', /measured at 2 positions/.test(textOf(W.get('processing').view(ctx()).body)) && !W.get('processing').view(ctx()).primary, 'complete');
    }
    // A new take at P1 replaces P1 only.
    const t1b = take('mp-p1b', '2026-10-16T09:20:00.000Z', roomP1b, 33, 'P1');
    p.setup.position = 'P1'; p.setup.noise = { status: 'valid', takenAt: '2026-10-16T09:19:00.000Z', leqDbfs: -70, position: 'P1' };
    await process(t1b);
    {
      const h = p.processing.history || [];
      check('A4 A new valid take at P1 replaces P1 only: the earlier P1 take is kept as superseded (with its position), P2 stays, the room is the mean of the new P1 and P2',
        p.processing.positions.P1.recordingId === 'mp-p1b' && p.processing.positions.P2.recordingId === 'mp-p2' && h.length === 1 && h[0].recordingId === 'mp-p1' && h[0].position === 'P1'
          && close(D.room(p).headline.rt60, (p.processing.positions.P1.headline.rt60 + p.processing.positions.P2.headline.rt60) / 2, 1e-12),
        `history ${h.map(x => `${x.recordingId} at ${x.position}`).join(', ')}`);
    }
    // An invalid take at P2 (the browser kept noise suppression on): kept as the latest attempt, never as a value.
    const t2bad = take('mp-p2-bad', '2026-10-16T09:30:00.000Z', roomP2, 34, 'P2', { settings: { noiseSuppression: true } });
    p.setup.position = 'P2';
    const roomBefore = json(D.room(p).bands.map(b => b.rt60));
    await process(t2bad);
    {
      const s = D.positions(p), row = s.rows.find(r => r.id === 'P2');
      check('A4 An invalid take at P2 is not used: the latest attempt keeps its reason and position, the earlier valid P2 take stays, the room\'s values do not change, and P2 is shown as measured with the failed retry noted',
        p.processing.attempt && p.processing.attempt.recordingId === 'mp-p2-bad' && p.processing.attempt.position === 'P2' && p.processing.positions.P2.recordingId === 'mp-p2' && json(D.room(p).bands.map(b => b.rt60)) === roomBefore
          && row.status === 'valid' && row.issue && row.issue.kind === 'invalid' && /noise suppression/.test(row.issue.reason) && s.count === 2,
        `P2 ${row.status}, latest retry ${row.issue && row.issue.kind}: ${row.issue && row.issue.reason.slice(0, 80)}`);
      const pv = textOf(W.get('processing').view(ctx()).body);
      check('A4 Processing says the take at P2 is not used, that the earlier valid take there is kept, and offers measuring again', /Position P2: this take is not used/.test(pv) && /earlier valid take at P2 is kept/.test(pv) && /Measure again/.test(pv), pv.slice(0, 160));
    }
    // A failed (unusable) take at P3 with no valid one there: P3 is "failed" with its reason, not part of the room.
    p.measurement.failed = { reason: 'The recording stopped early.', takenAt: '2026-10-16T09:40:00.000Z', position: 'P3' };
    S.emit();
    {
      const s = D.positions(p), row = s.rows.find(r => r.id === 'P3'), mv = textOf(W.get('measure').view(ctx()).body);
      check('A4 A take at P3 that could not be used: P3 is "Not used" with its reason and is no part of the room (2 positions)', row.status === 'failed' && row.issue.reason === 'The recording stopped early.' && D.room(p).count === 2 && /Take not used: The recording stopped early\./.test(mv) && /Retry here/.test(mv),
        `${row.status}: ${row.issue && row.issue.reason}`);
      p.measurement.failed = null;
      S.emit();
    }

    /* ===== A5 the verdict policy by room category ===== */
    // Changed 16 December 2026: every room is judged on its average RT60 over the bands its target is set for, and on nothing
    // else. No rule has a limit for a single band (docs/TARGET-CRITERIA.md).
    status('Policies…');
    {
      const IND = { 'Meeting room': 'Corporate offices and meeting rooms', 'Conference room': 'Corporate offices and meeting rooms', 'Private office': 'Corporate offices and meeting rooms',
        'Control room': 'Recording and music studios', 'Living room': 'Residential spaces', Classroom: 'Education and training facilities' };
      const room = (type, use, extra) => Object.assign({ industry: IND[type], type, use, L: 8, W: 6, H: 3 }, extra || {});
      const pol = (r, t) => EV.policyFor(r, t || null);
      const meet = pol(room('Meeting room', 'Meetings and presentations')), hyb = pol(room('Conference room', 'Video calls and hybrid meetings'));
      const office = pol(room('Private office', 'Focused desk work')), listen = pol(room('Control room', 'Mixing and critical listening'));
      const home = pol(room('Living room', 'Living and relaxing', { L: 6, W: 4, H: 2.5 })), none = pol({}), cls = pol(room('Classroom', 'Teaching'));
      check('A5 Meeting and conference rooms (DIN 18041 A3, and A4 for video calls) are judged on their average from 250 Hz to 2 kHz, and the rule says that the bands are not checked one by one',
        meet.id === 'din-a' && json(meet.primary) === json([250, 500, 1000, 2000]) && hyb.id === 'din-a' && meet.label === 'Speech range, 250 Hz–2 kHz' && /not each band on its own/.test(meet.basis) && /DIN 18041 names meeting/.test(AM.services.target.category('Meeting room', 'Meetings and presentations').why),
        `${meet.label}; hybrid ${hyb.criterion}`);
      check('A5 Offices (NBC 2016, a limit given at 500 Hz): the average from 250 Hz to 2 kHz; listening rooms (EBU Tech 3276) and homes: from 250 Hz to 4 kHz; a room without a criterion has no recommendation (the app\'s default bands, said to be its convention); a classroom DIN 18041 A',
        office.id === 'nbc-office' && json(office.primary) === json([250, 500, 1000, 2000]) && /500 Hz/.test(office.basis) && listen.id === 'ebu' && json(listen.primary) === json([250, 500, 1000, 2000, 4000])
          && home.id === 'home' && json(home.primary) === json([250, 500, 1000, 2000, 4000]) && none.id === 'default' && !none.criterion && none.interpretation && json(none.primary) === json([500, 1000, 2000]) && cls.id === 'din-a',
        [office, listen, home, none, cls].map(x => `${x.id}: ${x.short}`).join(' · '));
      // 9 × 7 × 3.2 = 201.6 m³: 0.32 × lg 201.6 − 0.17 = 0.32 × 2.30449 − 0.17 = 0.56744 s → 0.57 (0.45–0.68); nothing narrows it.
      const rec = AM.services.target.recommend(room('Classroom', 'Teaching', { L: 9, W: 7, H: 3.2 }));
      check('A5 A classroom\'s target is DIN 18041 A3\'s own, 0.57 s (0.45–0.68 s) for 201.6 m³: no other standard\'s limit is added (ANSI/ASA S12.60-2010 is superseded)',
        rec.preferred === 0.57 && rec.min === 0.45 && rec.max === 0.68 && rec.sources.length === 1 && rec.reference.id === 'din18041', `${rec.preferred} (${rec.min}–${rec.max}); ${rec.basisLabel}`);
      const custom = pol(room('Meeting room', 'Meetings and presentations'), { preferred: 0.7, min: 0.6, max: 0.8, source: 'custom' });
      check('A5 A custom target keeps the bands of the room\'s criterion and says it was set by hand', custom.id === 'din-a' && custom.custom, custom.label);
    }

    /* ===== A6 the verdict: only the average, the 3-band rule, upper limits ===== */
    status('Verdict…');
    {
      const t = { preferred: 0.6, min: 0.48, max: 0.72 }, pol = EV.policyFor({ industry: 'Corporate offices and meeting rooms', type: 'Meeting room', use: 'Meetings and presentations', L: 8, W: 6, H: 3 }, t);
      const judgeWith = (tt, pp) => vals => { const sm = RA.ofBands({ valid: true, bands: B.map((f, i) => band(f, vals[i])) }, pp.primary), v = EV.verdict(sm, tt, pp); return { v, ex: EV.explain(v, tt, pp), sm }; };
      const judge = judgeWith(t, pol);
      // 250 Hz 0.80 s, longer than the range's 0.72; the average (0.80 + 0.58 + 0.56 + 0.62) ÷ 4 = 0.64 s is inside it.
      const m = judge([0.65, 0.80, 0.58, 0.56, 0.62, 0.55]);
      check('A6 The average decides: 2.56 ÷ 4 = 0.64 s is inside 0.48–0.72 s, so the room passes although 250 Hz is 0.80 s ("Acceptable": above the preferred 0.60 s); nothing is said about that band',
        close(m.sm.value, 2.56 / 4, 1e-12) && m.v.status === 'within' && m.v.near && m.ex.headline === 'Acceptable' && !/0\.80 s/.test(m.ex.lines.join(' ')), `${m.ex.headline}: ${m.ex.lines.join(' ')}`);
      // Up to the preferred value the room meets the target; above it, up to the limit, it is acceptable (17 December 2026).
      // The room that raised it: 61 m³, DIN A3 0.40 s (0.32–0.48 s), (0.714 + 0.435 + 0.362 + 0.270) ÷ 4 = 0.445 s.
      {
        const tt = { preferred: 0.40, min: 0.32, max: 0.48 }, flat = x => judgeWith(tt, pol)([null, x, x, x, x, null]), word = x => flat(x).ex.headline;
        const real = judgeWith(tt, pol)([null, 0.714, 0.435, 0.362, 0.270, 0.240]), cap = judgeWith({ preferred: null, min: null, max: 0.60 }, pol)([null, 0.59, 0.59, 0.59, 0.59, null]);
        const TG = AM.services.target;
        check('A6 0.32–0.40 s meets the target, 0.41–0.48 s is "Acceptable" (a pass still), above 0.48 s does not meet it; compared at the digits shown; an upper limit alone has no such step',
          real.v.status === 'within' && real.v.near && real.ex.headline === 'Acceptable' && real.ex.tone === 'good' && /above the 0\.40 s target, but inside the allowed range \(0\.32–0\.48 s\)/.test(real.ex.lines[0])
            && json([0.32, 0.36, 0.40, 0.404, 0.41, 0.48, 0.49, 0.31].map(word)) === json(['Meets the target', 'Meets the target', 'Meets the target', 'Meets the target', 'Acceptable', 'Acceptable', 'Does not meet the target', 'Drier than the target'])
            && !cap.v.near && cap.ex.headline === 'Meets the target' && TG.meetsText(tt) === '0.32–0.40 s' && TG.meetsText({ form: 'max', preferred: null, min: null, max: 0.6 }) === '≤ 0.60 s',
          `${real.ex.headline}: ${real.ex.lines.join(' ')}`);
      }
      // Three bands well inside the range and one very long: (1.20 + 0.60 + 0.58 + 0.62) ÷ 4 = 0.75 s, above.
      const m2 = judge([0.65, 1.20, 0.60, 0.58, 0.62, 0.55]);
      check('A6 The average decides the other way too: 3.00 ÷ 4 = 0.75 s is above 0.72 s, so the room does not meet the target although three of its four bands are inside the range',
        close(m2.sm.value, 0.75, 1e-12) && m2.v.status === 'above' && m2.ex.headline === 'Does not meet the target' && /0\.75 s/.test(m2.ex.lines[0]), m2.ex.lines.join(' '));
      // 125 Hz and 4 kHz are not in this room's average: 3.0 s or 0.1 s there changes nothing.
      const e = judge([3.0, 0.62, 0.58, 0.56, 0.62, 0.55]), e2 = judge([0.65, 0.62, 0.58, 0.56, 0.62, 0.1]);
      check('A6 A band outside the average (125 Hz at 3.0 s, 4 kHz at 0.1 s) changes neither the RT60 nor the verdict', close(e.sm.value, 0.595, 1e-12) && e2.sm.value === e.sm.value && e.v.status === 'within' && e2.v.status === 'within', `${e.sm.value}; ${e2.sm.value}`);
      // The 3-band rule. 250 Hz not measured: (0.58 + 0.56 + 0.62) ÷ 3 = 0.5867 s. 250 and 500 Hz not measured: two of the
      // target's bands are left, so every band with a value counts: (0.65 + 0.56 + 0.62 + 0.55) ÷ 4 = 0.595 s.
      const g = judge([0.65, null, 0.58, 0.56, 0.62, 0.55]), g2 = judge([0.65, null, null, 0.56, 0.62, 0.55]), g3 = judge([null, null, null, 0.56, 0.62, 0.55]);
      check('A6 The 3-band rule: three good bands give the RT60 and a plain answer, "Meets the target", naming the band left out; where fewer than three of the target\'s own are good, the others count as well (125 Hz and 4 kHz here)',
        g.v.status === 'within' && json(g.v.leftOut) === json([250]) && g.ex.headline === 'Meets the target' && /250 Hz could not be measured/.test(g.ex.lines.join(' ')) && close(g.sm.value, 1.76 / 3, 1e-12)
          && g2.v.status === 'within' && close(g2.sm.value, 2.38 / 4, 1e-12) && json(g2.sm.added) === json([125, 4000]) && g2.ex.headline === 'Meets the target' && close(g3.sm.value, 1.73 / 3, 1e-12) && g3.v.available,
        `${g.ex.lines.join(' ')} · ${g2.ex.lines.join(' ')} · ${g3.ex.lines.join(' ')}`);
      const f = judge([0.6, null, null, 0.56, null, null]);
      check('A6 Two good bands are not enough: not assessed (no RT60, no status), with the reason', !f.v.available && f.v.status === null && f.v.value === null && f.ex.headline === 'Not assessed' && /at least 3 of the/.test(f.v.reason), f.v.reason);
      // (0.46 + 0.46 + 0.47 + 0.45) ÷ 4 = 0.46 s, under 0.48.
      const d = judge([0.55, 0.46, 0.46, 0.47, 0.45, 0.50]);
      check('A6 An average below the range: "Drier than the target"', d.v.status === 'below' && d.ex.headline === 'Drier than the target' && close(d.sm.value, 0.46, 1e-12), d.ex.lines.join(' '));
      // NBC 2016 upper limit (0.75 s) for the average from 250 Hz to 2 kHz; an average under 0.2 s is too dry.
      const tn = { form: 'max', preferred: null, min: null, max: 0.75 }, pn = EV.policyFor({ industry: 'Corporate offices and meeting rooms', type: 'Private office', use: 'Focused desk work', L: 5, W: 4, H: 3 }, tn);
      const nb = judgeWith(tn, pn), n1 = nb([1.2, 0.74, 0.70, 0.75, 0.6, 0.8]), n2 = nb([0.5, 0.5, 0.80, 0.5, 0.5, 0.5]), n3 = nb([0.3, 0.2, 0.15, 0.2, 0.2, 0.2]), n4 = nb([1.6, 1.3, 0.70, 0.7, 0.7, 0.7]), n5 = nb([1.6, 0.9, 0.70, 0.7, 0.7, 0.7]);
      check('A6 An upper-limit target (NBC 2016, 0.75 s): an average of 0.70, 0.575 or exactly 0.75 s meets it, whatever one band does; 0.85 s does not; an average of 0.1875 s is too dry',
        n1.v.status === 'within' && n2.v.status === 'within' && n5.v.status === 'within' && close(n5.sm.value, 0.75, 1e-12) && n4.v.status === 'above' && close(n4.sm.value, 0.85, 1e-12) && n3.v.status === 'below' && n3.ex.headline === 'Too dry',
        `${n1.ex.lines.join(' ')} · ${n2.ex.headline} · ${n4.ex.lines.join(' ')} · ${n3.ex.headline}`);
    }
    // The same rule in the app, on the project: Assessment shows the verdict on the average.
    {
      p.target = { source: 'custom', basis: 'Test', preferred: 0.55, min: 0.45, max: 0.62 };
      p.completed = W.STAGES.map(s => s.id);
      S.emit();
      const a = D.assessment(p), at = textOf(W.get('assessment').view(ctx()).body);
      const byHand = a.policy.primary.reduce((x, f2) => x + D.room(p).bands.find(b => b.f === f2).rt60, 0) / a.policy.primary.length, shown = Math.round(byHand * 100);
      check('A6 On the project (two positions): the RT60 is the average of the target\'s bands, each averaged over the positions, and the verdict is that average against 0.45–0.62 s; Assessment shows it',
        a.available && a.positions.valid === 2 && !a.provisional && close(a.rt, byHand, 1e-12) && a.status === (shown > 62 ? 'above' : shown < 45 ? 'below' : 'within')
          && /RT60 of the room/.test(at) && at.includes(`${a.rt.toFixed(2)}s`) && !bad(at), `${a.policy.id}: ${a.rt.toFixed(3)} s → ${a.status}`);
    }

    /* ===== A6b reliability, the difference from the target, and a pitch that could not be measured ===== */
    status('Reliability…');
    {
      const keep = { processing: copy(p.processing), target: copy(p.target), room: copy(p.room), treatment: copy(p.treatment) };
      const dom = h => { const d = document.createElement('div'); d.innerHTML = h; return d; };
      const set = (v1, v2) => { p.processing.positions = Object.assign({ P1: result('r1', 'P1', v1) }, v2 ? { P2: result('r2', 'P2', v2) } : {}); p.processing.result = p.processing.positions[v2 ? 'P2' : 'P1']; S.emit(); return D.assessment(p); };
      // Target 0.55 s (0.45–0.62 s); 500 Hz is in the average of every criterion, so the cases below change only 500 Hz.
      const base = [0.58, 0.56, 0.55, 0.54, 0.52, 0.50], with500 = (v, x) => v.map((y, i) => (i === 2 ? x : y));
      const good = set(base, base.map(x => x * 1.05)), one = set(base), gone = set(with500(base, null), with500(base, null)), thin = set(base, with500(base, null));
      // 500 Hz: 0.55 and 0.70 s, mean 0.625 s, apart 0.15 s = 24 % of it (more than 20 %); 0.55 and 0.62 s: 12 %.
      const wide = set(base, with500(base, 0.70)), near = set(base, with500(base, 0.62)), fair = set(base, with500(base, band(500, 0.55, { quality: 'Fair', confidence: 'Medium' })));
      const same = set(base, base);
      check('A6b Reliability, in one word and one reason: Good when every band of the average is measured cleanly at two positions that agree; Limited at one position; Fair with a band left out (naming it) or measured at one position, positions 24 % apart (more than 20 %), or a band without the T30 check; 12 % apart is Good',
        good.reliability.level === 'good' && /measured cleanly at 2 positions/.test(good.reliability.reason)
          && one.reliability.level === 'limited' && /Measured at 1 position only/.test(one.reliability.reason)
          && gone.reliability.level === 'fair' && /500 Hz could not be measured, so the average is over the other 3 pitches/.test(gone.reliability.reason)
          && thin.reliability.level === 'fair' && /500 Hz has no value at P2\. Measure P2 again/.test(thin.reliability.reason)
          && wide.reliability.level === 'fair' && /differ by 24 % at 500 Hz/.test(wide.reliability.reason) && near.reliability.level === 'good'
          && fair.reliability.level === 'fair' && /At 500 Hz/.test(fair.reliability.reason),
        [good, one, gone, thin, wide, near, fair].map(a => `${a.reliability.word}: ${a.reliability.reason}`).join(' · '));
      check('A6b Reliability changes no value: the same RT60 and verdict whether a band is Good or Fair', fair.rt === same.rt && fair.status === same.status && same.reliability.level === 'good', `${fair.rt} / ${same.rt}`);

      // On the screen: the room's RT60, the target, the difference worked out here from the figures as shown, and reliability.
      const aw = set(base, with500(base, 0.70)), ad = dom(W.get('assessment').view(ctx()).body);
      const d = Math.round(Number(aw.rt.toFixed(2)) * 100) - 55, want = `${d > 0 ? '+' : d < 0 ? '−' : ''}${(Math.abs(d) / 100).toFixed(2)}s`;
      const diffEl = ad.querySelector('[data-watch="assessment-diff"]'), relEl = ad.querySelector('[data-watch="assessment-reliability"]');
      check('A6b Assessment shows the difference from the target (worked out here from the values as shown) with where the average lies, and the reliability word with its reason',
        diffEl && diffEl.querySelector('.av-n').textContent === want && /from the target · (within the range|inside the allowed range|0\.\d\d s (above|below) the range)/.test(diffEl.textContent)
          && relEl && relEl.querySelector('.av-n').textContent === 'Fair' && relEl.textContent.includes(aw.reliability.reason),
        `${diffEl && diffEl.textContent} · ${relEl && relEl.textContent}`);

      // A band of the average not measured, the rest fine: a plain answer on every screen that gives the verdict.
      const prod = AM.services.catalog.getProducts().find(q => q.size.options.some(o => o.areaM2 > 0) && AM.services.catalog.getAcousticConfigurations(q.id).some(c => !AM.services.catalog.getOctaveAbsorption(c.id, B).missing.length));
      const cfg = AM.services.catalog.getAcousticConfigurations(prod.id).find(c => !AM.services.catalog.getOctaveAbsorption(c.id, B).missing.length);
      p.treatment = { items: [{ id: 'w1', productId: prod.id, configurationId: cfg.id, size: String(prod.size.options.findIndex(o => o.areaM2 > 0)), quantity: 1, placement: 'Walls', amountBy: 'user' }], active: 'w1' };
      const wm = set(with500(base, null), with500(base, null)), pr = D.prediction(p);
      const views = ['assessment', 'treatment', 'prediction', 'final'].map(id => [id, textOf(W.get(id).view(ctx()).body)]);
      const av3 = [250, 1000, 2000].reduce((x, f2) => x + base[B.indexOf(f2)], 0) / 3;
      check('A6b 500 Hz not measured: the RT60 is the average of the other three, and Assessment, Treatment, Predicted Result and the final page give a plain answer, never "where measured" or "not confirmed"',
        wm.status === 'within' && close(wm.rt, av3, 1e-12) && !wm.provisional && pr && close(pr.measured, av3, 1e-12) && pr.average.n === 3 && pr.predictedStatus === pr.verdict.status
          && views.every(([, t]) => !/where measured|not confirmed/i.test(t)) && /Meets the target/.test(views[0][1]) && !bad(views.map(v => v[1]).join(' ')),
        `${wm.rt.toFixed(3)} s → ${wm.status}; predicted ${pr && pr.predictedStatus}`);

      // Inside the range, above the preferred value: "Acceptable" on every screen, on the project card and in the report.
      {
        const kept = p.treatment, item = amountBy => ({ items: [Object.assign({}, kept.items[0], { quantity: 0, amountBy })], active: 'w1' });
        p.treatment = { items: [], active: null };
        const near = set(base, with500(base, 0.70)), sumN = D.summary(p), t0 = ['assessment', 'treatment', 'prediction', 'final'].map(id => textOf(W.get(id).view(ctx()).body)), pdf = pdfText((await AM.report.build(p)).bytes);
        p.treatment = item('app'); S.emit();
        const none = textOf(W.get('treatment').view(ctx()).body);
        p.treatment = kept; S.emit();
        check('A6b Above the preferred value, inside the range: every screen and the report say "Acceptable", none says "Meets the target" or that it fails; no treatment is asked for; a product the room does not need says "None needed"',
          near.status === 'within' && near.verdict.near && sumN.near && sumN.status === 'within' && !D.treatmentRequired(p) && t0.every(t => /acceptable/i.test(t) && !/Meets the target|does not meet/i.test(t) && !bad(t))
            && pdf.includes('Acceptable') && !/Meets the target/.test(pdf) && /None needed, so the room stays at/.test(none),
          `${near.rt.toFixed(3)} s; ${t0.map(t => /acceptable/i.test(t) && !/Meets the target/.test(t)).join(', ')}; pdf ${pdf.includes('Acceptable')}`);
      }

      // No low pitch measured at all (a weak laptop speaker, 17 December 2026): the RT60 is still given, but a pass is not
      // confirmed on any screen, in the report or on the project's card. "Does not meet" stays firm.
      {
        const noLow = v => v.map((y, i) => (i < 3 ? null : y)), low = set(noLow(base), noLow(base)), prL = D.prediction(p), sumL = D.summary(p);
        const seen = ['assessment', 'treatment', 'prediction', 'final'].map(id => textOf(W.get(id).view(ctx()).body)), rep = AM.report.model(p), pdf = pdfText((await AM.report.build(p)).bytes);
        check('A6c No low pitch measured (125, 250 and 500 Hz missing): the RT60 of the other three is given, but "within" is not confirmed: Assessment, Treatment, Predicted Result, the final page, the report and the project card all say so',
          close(low.rt, (0.54 + 0.52 + 0.50) / 3, 1e-12) && low.status === 'within' && !low.verdict.confirmed && low.verdict.open.kind === 'low' && low.explanation.headline === 'Not confirmed yet' && low.reliability.level === 'limited'
            && sumL.status === null && sumL.unconfirmed && !prL.verdict.confirmed && seen.every(t => /not confirmed/i.test(t) && !bad(t)) && !/Meets the target/.test(seen[0]) && rep.assessment.verdict.open && pdf.includes('Not confirmed') && !/Meets the target|\d s\)? ?within range/.test(pdf),
          `${low.rt.toFixed(3)} s; ${low.explanation.lines.join(' ')} · ${seen.map(t => /not confirmed/i.test(t)).join(', ')}`);
        const long = noLow(base).map(v => (v == null ? v : v * 2)), ab = set(long, long);
        check('A6c No low pitch measured and the average already over the limit: "Does not meet the target" stays firm', ab.status === 'above' && ab.verdict.confirmed && ab.explanation.headline === 'Does not meet the target', ab.explanation.headline);
      }

      // The room size changed after measuring: every verdict waits; the same size or an older take without one is fine.
      {
        const size = { L: p.room.L, W: p.room.W, H: p.room.H }, at = r => { r.meta.room = Object.assign({}, size); return r; };
        set(base, base);
        const before = D.sizeChange(p);
        Object.values(p.processing.positions).forEach(at); S.emit();
        const same2 = D.sizeChange(p), okay = D.assessment(p).verdict.confirmed;
        S.set('room.L', size.L * 2);
        const ch = D.sizeChange(p), big = D.assessment(p), sumS = D.summary(p), seen = ['room', 'results', 'assessment', 'treatment', 'prediction', 'final'].map(id => textOf(W.get(id).view(ctx()).body)), pdf = pdfText((await AM.report.build(p)).bytes);
        check('A6d The room made twice as long after measuring: every step from Room Setup on says so and offers to measure again or keep the measurement, no verdict is confirmed, the report and the project card say it too',
          before === null && same2 === null && okay && ch && json(ch.positions) === json(['P1', 'P2']) && ch.was.L === size.L && ch.now.L === size.L * 2 && !big.verdict.confirmed && big.provisional && sumS.sizeChanged && sumS.status === null
            && seen.every(t => /room size was changed after measuring/i.test(t) && /Measure again/.test(t) && /Same room, keep it/.test(t)) && !/Meets the target/.test(seen[2]) && /room size was changed after measuring/.test(pdf),
          `${seen.map(t => /room size was changed/i.test(t)).join(', ')}; ${big.explanation.lines.join(' ')}`);
        const rts = json(D.room(p).bands.map(b => b.rt60));
        S.keepForSize();
        check('A6d "Same room, keep it": the warning goes, the verdict counts again, no measured value changes', D.sizeChange(p) === null && D.assessment(p).verdict.confirmed && json(D.room(p).bands.map(b => b.rt60)) === rts, 'kept');
        S.set('room.L', size.L); Object.values(p.processing.positions).forEach(at);
      }

      // A big bedroom (LEED: the average of 500 Hz–2 kHz) with low sounds ringing for 1.30 s: they are not in its average, so
      // they change nothing and nothing is said about them; the pitches table shows them as not in the average.
      p.room = Object.assign(copy(p.room), { industry: 'Residential spaces', type: 'Bedroom', use: 'Sleeping and relaxing', L: 8, W: 6, H: 3 });
      p.target = { form: 'max', preferred: null, min: null, max: 0.59, source: 'custom', basis: 'Test' };
      const boomy = [1.3, 1.3, 0.55, 0.54, 0.52, 0.5], av = set(boomy, boomy), vb = dom(W.get('assessment').view(ctx()).body), text = vb.textContent.replace(/\s+/g, ' ');
      const row = [...vb.querySelectorAll('details.tech table.tbl tbody tr')].map(r => [...r.children].map(x => x.textContent.trim())).find(r => /^125 Hz/.test(r[0]));
      check('A6b Low sounds that ring long and are not in the average: the verdict is the average\'s, no warning about them, and the table says they are not in it', av.status === 'within' && close(av.rt, (0.55 + 0.54 + 0.52) / 3, 1e-12) && row && row[1] === '1.30 s' && row[2] === 'No' && !/Rings long|Low sounds/i.test(text), row ? row.join(' · ') : 'no row');

      Object.assign(p, keep);
      S.emit();
    }

    /* ===== A7 the PDF and the record agree with the room ===== */
    status('Report…');
    {
      const room = D.room(p), M = AM.report.model(p), built = await AM.report.build(p), txt = pdfText(built.bytes), rec = AM.reportGate.projectSummary(p), a = D.assessment(p);
      const P1 = p.processing.positions.P1, P2 = p.processing.positions.P2;
      check('A7 The report model is the room: the same band values as AM.derive.room, both positions, the latest take for the device details',
        json(M.measurement.bands.map(b => b.rt60)) === json(room.bands.map(b => b.rt60)) && json(M.measurement.room.positions.map(x => x.id)) === json(['P1', 'P2']) && M.measurement.id === p.processing.result.recordingId && M.measurement.summary.value === a.rt,
        `positions ${M.measurement.room.positions.map(x => x.id).join(', ')}; latest take ${M.measurement.id}`);
      const posVals = [P1, P2].flatMap(r => r.bands.filter(b => RA.eligible(b)).map(b => fmt.s(b.rt60)));
      check('A7 The PDF lists the positions (P1, P2) with each position\'s band values and the room\'s band values, the verdict on the average, and the key figure with the room\'s average',
        built.doc.pages.length <= 2 && txt.includes('Positions') && txt.includes('P1, P2') && posVals.every(v => txt.includes(v)) && room.bands.filter(b => b.rt60 != null).every(b => txt.includes(fmt.s(b.rt60)))
          && txt.includes('VERDICT · ON THE AVERAGE') && txt.includes(`MEASURED RT60 · ${a.policy.short}`) && txt.includes(fmt.s(a.rt)) && txt.includes('Average of 2 positions') && !bad(txt),
        `${built.doc.pages.length} page(s)`);
      check('A7 The PDF separates measured, target, estimated and recommended content and states its limits: no conformity with ISO 3382-2 and no uncertainty claimed',
        txt.includes('MEASURED') && txt.includes('TARGET') && txt.includes('RECOMMENDATION') && /no conformity with ISO 3382-2 and no measurement uncertainty are claimed/.test(txt), 'labels and limitations present');
      check('A7 The report form\'s record holds the room\'s 1000 Hz value (the mean of P1 and P2, not the latest take\'s) and the room\'s all-band average; no column changes or is added',
        rec.measuredRt60 === Number(room.headline.rt60.toFixed(2)) && rec.measuredRt60Avg === Number(RA.of(room).value.toFixed(2)) && json(Object.keys(rec)) === json(AM.reportForm.project.map(f => f.key)),
        `measuredRt60 ${rec.measuredRt60} (room ${room.headline.rt60.toFixed(3)}, latest take ${p.processing.result.headline.rt60}); measuredRt60Avg ${rec.measuredRt60Avg}`);
    }

    /* ===== A8 the report lock ===== */
    status('Report lock…');
    {
      const realFetch = window.fetch, calls = [];
      let answer = { verified: false, reason: 'invalid_receipt' };
      window.fetch = async (url, opt) => { calls.push(String(url)); return new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
      try {
        const none = await AM.report.download(p);
        check('A8 Without a received report form the PDF is locked, and nothing is asked of the server', !none.ok && /Send the report form/.test(none.message) && !calls.some(u => /verify/.test(u)), none.message);
        // A receipt written into this browser's storage by hand: the server does not confirm it, so the report stays locked,
        // and the browser forgets it (a second download asks for the form again).
        const KEY = 'acoustic-measurement-prototype:report-submissions', put = () => { const all = JSON.parse(localStorage.getItem(KEY) || '{}'); all[p.id] = { createdAt: p.createdAt, status: 'success', submissionId: 'forged', projectId: p.id, submittedAt: '2026-10-16T10:00:00.000Z', receipt: 'f'.repeat(64) }; localStorage.setItem(KEY, JSON.stringify(all)); };
        put();
        const forged = await AM.report.download(p), asked = calls.filter(u => /verify/.test(u)).length, kept = JSON.parse(localStorage.getItem(KEY) || '{}')[p.id];
        const again = await AM.report.download(p);
        check('A8 A receipt stored in the browser alone unlocks nothing: the server is asked, does not confirm it, the PDF stays locked and the browser forgets the receipt (the next download asks for the form)',
          !forged.ok && asked === 1 && !kept && !AM.reportGate.isUnlocked(p) && !again.ok && /Send the report form/.test(again.message), `${forged.message} · then: ${again.message}`);
        // A receipt the server does confirm: it is asked again before EVERY download (AM.reportGate.check, which
        // AM.report.download calls first), and the moment it stops confirming, the report locks.
        put();
        answer = { verified: true, submittedAt: '2026-10-16T10:00:00.000Z' };
        const c1 = await AM.reportGate.check(p), c2 = await AM.reportGate.check(p), n2 = calls.filter(u => /verify/.test(u)).length;
        answer = { verified: false, reason: 'not_found' };
        const c3 = await AM.reportGate.check(p);
        check('A8 With a receipt the server confirms, the server is asked before every download (twice for two), and once it stops confirming the report is locked again',
          c1.ok && c2.ok && n2 === asked + 2 && !c3.ok && !AM.reportGate.isUnlocked(p), `asked ${n2 - asked} times for two checks; then ${c3.message}`);
        const all = JSON.parse(localStorage.getItem(KEY) || '{}'); delete all[p.id]; localStorage.setItem(KEY, JSON.stringify(all));
      } finally { window.fetch = realFetch; }
    }

    /* ===== A9 a project measured before positions were kept ===== */
    status('Migration…');
    {
      const old = copy(p);
      Object.assign(old, { id: window.LEGACY_ID, createdAt: '2026-10-10T09:00:00.000Z', updatedAt: '2026-10-10T09:00:00.000Z' });
      old.room.name = 'Measured before positions';
      old.processing = { result: copy(p.processing.positions.P1), attempt: null, history: [] }; // no positions map
      old.completed = W.STAGES.map(s => s.id);
      old.review = [];
      delete old.legacyNote;
      const KEY = 'acoustic-measurement-prototype', idx = JSON.parse(localStorage.getItem(KEY) || '{"v":2,"ids":[]}');
      localStorage.setItem(`${KEY}:p:${old.id}`, JSON.stringify(old));
      idx.ids = (idx.ids || []).concat([old.id]);
      localStorage.setItem(KEY, JSON.stringify(idx));
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
      const m = S.state.projects.find(x => x.id === old.id);
      check('A9 A project measured before positions were kept: its take becomes P1 (nothing measured is lost), Results and Assessment are marked for review, and the reason is given; its room is provisional (1 of 2)',
        m && m.processing.positions && m.processing.positions.P1 && m.processing.positions.P1.recordingId === old.processing.result.recordingId && m.review.includes('results') && m.review.includes('assessment')
          && /measured at one position/.test(m.legacyNote || '') && D.positions(m).count === 1 && D.assessment(m).provisional
          && m.processing.positions.P1.meta.room && m.processing.positions.P1.meta.room.L === m.room.L && D.sizeChange(m) === null,
        m ? `positions ${Object.keys(m.processing.positions).join(', ')}; review ${m.review.join(', ')}` : 'not loaded');
    }
    // A project processed before RT60 was reported from T20 (20 October 2026): its bands used T30 where 45 dB was usable.
    // Each band is brought over to the T20 its take kept, never re-estimated, so positions are never averaged across methods.
    {
      const old = copy(p), t20s = [0.60, 0.55, 0.57, 0.48, 0.45, 0.41];
      Object.assign(old, { id: `${window.LEGACY_ID}-t30`, createdAt: '2026-10-11T09:00:00.000Z', updatedAt: '2026-10-11T09:00:00.000Z' });
      old.room.name = 'Measured with T30 first';
      Object.keys(old.processing.positions).forEach(pos => { const r = old.processing.positions[pos]; delete r.rtMethod; r.bands.forEach((b, i) => { if (b.rt60 != null) Object.assign(b, { path: 'T30', t30: b.rt60, t20: t20s[i] }); }); r.headline.method = 'T30'; });
      old.processing.result = copy(old.processing.positions.P2);
      old.completed = W.STAGES.map(s => s.id);
      old.review = [];
      const KEY = 'acoustic-measurement-prototype', idx = JSON.parse(localStorage.getItem(KEY) || '{"v":2,"ids":[]}');
      localStorage.setItem(`${KEY}:p:${old.id}`, JSON.stringify(old));
      idx.ids = (idx.ids || []).concat([old.id]);
      localStorage.setItem(KEY, JSON.stringify(idx));
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
      const m = S.state.projects.find(x => x.id === old.id), r1 = m && m.processing.positions.P1, room = m && D.room(m);
      check('A10 A project processed with T30 first: every band is brought over to the T20 its take kept (at every position), the headline follows, the room average is over T20 only, and Results and the steps after it are marked for review',
        m && r1.bands.every((b, i) => b.rt60 == null || (b.path === 'T20' && b.rt60 === t20s[i] && b.converted)) && r1.headline.method === 'T20' && r1.rtMethod === 'T20'
          && room.bands.every((b, i) => b.rt60 == null || Math.abs(b.rt60 - t20s[i]) < 1e-12) && ['results', 'assessment', 'final'].every(id => m.review.includes(id)),
        m ? `${r1.bands.map(b => `${b.f}: ${b.rt60} ${b.path}`).join(' · ')}; review ${m.review.join(', ')}` : 'not loaded');
    }
    status('Part A done.');
  }

  /* ================================= Part B: the guided workflow, virtual device ================================= */
  async function partB() {
    const { S, W, D, RA, B } = A, VR = window.VR;
    const ctx = () => ({ project: S.state.project, state: S.state });
    // Room at P1 and P2: a few per cent apart, as two spots in one room are.
    const atP1 = [0.62, 0.58, 0.60, 0.50, 0.48, 0.44], atP2 = [0.68, 0.61, 0.56, 0.53, 0.46, 0.42], atP3 = [0.65, 0.57, 0.58, 0.52, 0.47, 0.43];
    Object.assign(VR, { rt: atP1, directDb: 28, noiseDbfs: -66, speakerDbfs: -24 });
    if (VR.room) VR.rebuild();
    S.startProject('new');
    S.autofillTo('setup');
    const p = S.state.project;
    S.set('room', Object.assign(JSON.parse(JSON.stringify(p.room)), { name: 'Guided positions', type: 'Meeting room', use: 'Meetings and presentations', L: 9, W: 7, H: 3 }));
    W.get('setup').demoFill(p);
    // "Yes, the room is ready" ticks the whole room preparation checklist at once.
    S.update(pp => { Object.keys(pp.setup.prep).forEach(k => { pp.setup.prep[k] = false; }); });
    W.get('setup').actions.prepAll(ctx());
    check('B0 "Yes, the room is ready" ticks every item of the room preparation checklist at once', Object.keys(p.setup.prep).length === 6 && Object.values(p.setup.prep).every(Boolean), JSON.stringify(p.setup.prep));
    status('Microphone…');
    await AM.live.requestAccess(p);
    await until(() => p.setup.permission === 'granted', 'microphone access');
    async function noise(label) {
      status(`${label}: background (5 s)…`);
      const before = p.setup.noise && p.setup.noise.takenAt;
      AM.live.measureNoise(p);
      await until(() => p.setup.noise && p.setup.noise.takenAt !== before && !AM.live.state.noise, `the background at ${label}`);
    }
    async function takeAt(label) {
      const before = p.measurement.recording && p.measurement.recording.id, failedBefore = p.measurement.failed && p.measurement.failed.takenAt;
      S.go('measure'); await sleep(250);
      AM.live.measureRT60(p);
      status(`${label}: recording (10 s)…`);
      await until(() => !AM.live.state.take && ((p.measurement.recording && p.measurement.recording.id !== before) || (p.measurement.failed && p.measurement.failed.takenAt !== failedBefore)), `the take at ${label}`);
      const rec = p.measurement.recording && p.measurement.recording.id !== before ? p.measurement.recording : null;
      if (!rec) return { rec: null };
      status(`${label}: processing…`);
      S.go('measure'); await sleep(100);
      S.advance();
      await until(() => (p.processing.positions && Object.values(p.processing.positions).some(r => r.recordingId === rec.id)) || (p.processing.attempt && p.processing.attempt.recordingId === rec.id), `processing at ${label}`);
      await sleep(200);
      return { rec, valid: Object.values(p.processing.positions || {}).some(r => r.recordingId === rec.id) };
    }
    await noise('P1');
    S.autofillTo('measure');
    // B1
    const o1 = await takeAt('P1');
    const pv1 = W.get('processing').view(ctx());
    check('B1 P1 measured through the whole app: the take is valid, kept at P1; Processing leads to "Measure position P2"; Results does not continue with one position',
      o1.valid && p.processing.positions.P1 && pv1.primary && pv1.primary.label === 'Measure position P2' && !W.get('results').canContinue(p).ok, `${o1.rec && o1.rec.id}; ${pv1.primary && pv1.primary.label}`);
    W.get('processing').actions.nextPosition(ctx());
    await sleep(300);
    // B2
    const mv = textOf(W.get('measure').view(ctx()).body);
    check('B2 At P2 the take cannot start until the background is measured there: the Measure step says Start measurement checks it there first (the check at P1 does not count)',
      p.setup.position === 'P2' && /checks the background noise there first/.test(mv) && /Not measured at P2 yet/.test(mv) && W.get('measure').model.startBlocker(p) === 'Check the background noise here at P2 first.' && W.get('measure').model.needsNoise(p),
      mv.slice(mv.indexOf('Next: P2'), mv.indexOf('Next: P2') + 140));
    // Pressing it at P2 starts the background check there, not the take; stopped here, the steps below measure by hand.
    W.get('measure').actions.startTake(ctx());
    const autoNoise = !!(AM.live.state.noise && AM.live.state.noise.auto) && !AM.live.state.take;
    AM.live.cancelNoise();
    await until(() => !AM.live.state.noise, 'the background check to stop');
    await sleep(100);
    check('B2 Start measurement at P2 checks the background there first, before any take; stopped, no take follows',
      autoNoise && !AM.live.state.take && p.setup.noise.position === 'P1', `background check started: ${autoNoise}; take: ${!!AM.live.state.take}; background still from ${p.setup.noise.position}`);
    // B3: a take at P2 with a loud background (too little decay at 1 kHz): not valid.
    VR.rt = atP2; VR.rebuild();
    VR.setNoise(-48);
    await noise('P2');
    const p1Before = JSON.stringify(p.processing.positions.P1);
    const o2 = await takeAt('P2 (loud background)');
    VR.setNoise(-66);
    // Back on the Measure step (the microphone runs only there), which offers the retry.
    S.go('measure');
    await until(() => AM.live.state.mic.status === 'live' && AM.live.receiving(), 'the microphone on the Measure step');
    const row2 = D.positions(p).rows.find(r => r.id === 'P2');
    check('B3 The take at P2 with a loud background is rejected with its reason and is not part of the room; P1 is untouched; Results still does not continue; P2 can be retried',
      o2.rec && !o2.valid && row2.status === 'invalid' && !!row2.issue.reason && JSON.stringify(p.processing.positions.P1) === p1Before && D.room(p).count === 1 && !W.get('results').canContinue(p).ok
        && /Retry P2/.test((W.get('measure').view(ctx()).primary || {}).label || ''),
      `P2 ${row2.status}: ${row2.issue && row2.issue.reason}`);
    // B4: retry at P2 in a quiet moment.
    await noise('P2 again');
    const o3 = await takeAt('P2 (retry)');
    const rA = p.processing.positions.P1, rB = p.processing.positions.P2, room = D.room(p);
    const want = B.map(f => { const v = [rA, rB].map(r => r.bands.find(b => b.f === f)).filter(b => RA.eligible(b)).map(b => b.rt60); return v.length ? v.reduce((x, y) => x + y, 0) / v.length : null; });
    check('B4 The retry at P2 is valid: the session is complete (2 positions), every band of the room is the mean of P1 and P2 (worked out here), and Results continues',
      o3.valid && D.positions(p).complete && room.bands.every((b, i) => (want[i] == null ? b.rt60 === null : Math.abs(b.rt60 - want[i]) < 1e-12)) && W.get('results').canContinue(p).ok,
      room.bands.map(b => `${b.f}: ${b.rt60 && b.rt60.toFixed(3)} (${b.n}/${b.of})`).join(', '));
    // B5: an optional third position, then leaving and reopening the project.
    VR.rt = atP3; VR.rebuild();
    A.S.update(pp => { pp.setup.position = 'P3'; });
    await noise('P3');
    const o4 = await takeAt('P3');
    check('B5 An optional third position is averaged in: 3 positions, each band the mean of the three', o4.valid && D.room(p).count === 3 && D.room(p).bands.every(b => b.rt60 == null || b.n <= 3), `count ${D.room(p).count}`);
    const id = p.id, before = JSON.stringify(D.room(p).bands.map(b => b.rt60));
    S.go('setup'); await sleep(100); S.go('results'); await sleep(100);
    S.closeProject(); await sleep(100); S.openProject(id); await sleep(200);
    const q = S.state.project;
    check('B5 Moving between steps and closing and reopening the project keeps every position and the room\'s values', q && q.id === id && Object.keys(q.processing.positions).sort().join(',') === 'P1,P2,P3' && JSON.stringify(D.room(q).bands.map(b => b.rt60)) === before, Object.keys(q.processing.positions).join(','));
    status('Part B done.');
  }

  window.MULTI_POSITION_A_DONE = partA().catch(e => { check('Part A ran to the end', false, `${e.message}\n${e.stack || ''}`); status('Part A error'); });
  window.MULTI_POSITION_B_DONE = new Promise(resolve => {
    const btn = document.getElementById('mp-run');
    btn.addEventListener('click', () => { window.MULTI_POSITION_A_DONE.then(() => partB()).then(resolve, e => { check('Part B ran to the end', false, `${e.message}\n${e.stack || ''}`); status('Part B error'); resolve(); }); }, { once: true });
  });
})();
