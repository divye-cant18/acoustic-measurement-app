/* Rooms that ring longer than a take can record (services/processing.js, meta.tooShort; stages/processing.js apply;
   core/derive.js takeLength). Development only. Results on tests/short-take.html and in window.SHORT_TAKE_TEST
   (window.SHORT_TAKE_DONE resolves).

   The case it was made for (28 December 2026): a small echoey room of 38 m³ was given a 5 s take, which lost 250, 500 and
   1000 Hz because they were still ringing when the recording ended. The other three pitches gave 1.22 s; the room has
   1.60 s. Expected values are the room's own decay times put into the synthetic impulse response (tests/fixtures.js). */
window.SHORT_TAKE_DONE = (async () => {
  'use strict';
  await window.HARNESS_READY;
  const S = AM.store, D = AM.derive, AN = AM.analysis, PROC = AM.services.processing, RA = AM.services.rt60Average, FIX = window.FIX;
  const out = document.getElementById('st-out'), results = window.SHORT_TAKE_TEST = [], esc = AM.util.esc;
  const check = (name, ok, got = '') => { results.push({ name, ok: !!ok, got }); out.insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}">${ok ? '' : 'FAIL '}<b>${ok ? 'pass' : ''}</b> ${esc(name)} <small>${esc(String(got))}</small></li>`); };
  const J = [250, 500, 1000, 2000], mean = rt => (rt[1] + rt[2] + rt[3] + rt[4]) / 4;
  let n = 0;
  function take(length, rt, { noise = -70, settings = {}, pos = 'P1' } = {}) {
    n += 1;
    const plan = AN.sweepPlan(48000, length), sweep = AN.makeSweep(plan);
    const ir = FIX.roomIR({ fs: 48000, seconds: Math.max(2, Math.max(...rt) * 1.6), rt, seed: 40 + n, directDb: 18 });
    const rec = FIX.recordSweep({ plan, sweep, ir, peakDbfs: -12, noiseDbfs: noise, noiseKind: 'pink', latency: 0.07, seed: 40 + n });
    const an = AN.analyseTake(rec, plan, sweep);
    return { id: `st-${n}`, takenAt: new Date(Date.UTC(2026, 11, 28, 9, n)).toISOString(), status: 'captured', reason: an.reason || null, deviceLabel: 'Test fixture', outputLabel: '', deviceKind: 'computer', position: pos,
      sampleRate: plan.fs, settings, plan: Object.assign({}, plan, { levelDb: 0 }), levels: an.levels, waveform: [], analysis: an, warnings: [] };
  }
  const say = r => `${r.valid ? 'valid' : 'not valid'} · ${r.bands.map(b => `${b.f}: ${b.rt60 == null ? '–' : b.rt60}`).join(', ')}${r.meta.tooShort ? ` · too short at ${r.meta.tooShort.bands.join(', ')}` : ''}`;
  const ECHOEY = [0.956, 1.637, 1.831, 1.642, 1.299, 1.119], NORMAL = [0.6, 0.55, 0.5, 0.45, 0.42, 0.4], BOOMY = [2.2, 0.8, 0.6, 0.5, 0.45, 0.4], HUGE = [6.5, 6.5, 6.5, 6.0, 2.0, 1.2];

  { // the case itself
    const t = take(5, ECHOEY), r = PROC.evaluate(t, { over: J }), kept = r.bands.filter(b => b.rt60 != null), low = kept.reduce((s, b) => s + b.rt60, 0) / kept.length;
    check('A small echoey room, 5 s take: still ringing at judged pitches when the recording ended, so the take is not used and the 10 s take is asked for',
      !r.valid && r.meta.tooShort && r.meta.tooShort.next === 10 && r.meta.tooShort.length === 5 && r.meta.tooShort.bands.every(f => J.includes(f)) && !RA.ofBands(r, J).available, say(r));
    check('… although three or more pitches had a value, whose average alone would have been more than 10 % too low', kept.length >= 3 && low < 0.9 * mean(ECHOEY), `${kept.length} pitches, ${low.toFixed(2)} s against ${mean(ECHOEY).toFixed(2)} s`);
    check('… and the reason is plain, without decibels', /echoes longer than a 5 s take can record/.test(r.reason) && /A 10 s take is needed/.test(r.reason) && !/dB/.test(r.reason), r.reason);
    const L = PROC.evaluate(take(10, ECHOEY), { over: J }), a = RA.ofBands(L, J);
    check('The same room, 10 s take: valid, every judged pitch, and the average within 5 % of the room', L.valid && a.n === 4 && Math.abs(a.value / mean(ECHOEY) - 1) < 0.05, `${a.value && a.value.toFixed(3)} s against ${mean(ECHOEY).toFixed(3)} s · ${say(L)}`);
  }
  { // what must not change
    const r = PROC.evaluate(take(5, NORMAL), { over: J });
    check('A normal small room, 5 s take: valid as before', r.valid && !r.meta.tooShort && Math.abs(RA.ofBands(r, J).value / mean(NORMAL) - 1) < 0.05, say(r));
    // The normal room with the 125 Hz band of a boomy one (a synthetic 125 Hz decay this long would leak into 250 Hz).
    const boomy = take(5, NORMAL); boomy.analysis.bands[0] = take(5, BOOMY).analysis.bands[0];
    const b = PROC.evaluate(boomy, { over: J });
    check('Only 125 Hz rings on, and the room is not judged on it: valid', b.valid && !b.meta.tooShort && b.bands[0].rt60 == null, say(b));
    const b2 = PROC.evaluate(boomy, { over: [125, 250, 500, 1000, 2000, 4000] });
    check('The same take in a room judged on 125 Hz too: a longer take is asked for', !b2.valid && b2.meta.tooShort && b2.meta.tooShort.bands.join() === '125', say(b2));
    const noisy = PROC.evaluate(take(10, NORMAL, { noise: -40 }), { over: J });
    check('Pitches lost to a noisy room: never blamed on the length of the take', !noisy.meta.tooShort, say(noisy));
    const aec = PROC.evaluate(take(5, ECHOEY, { settings: { echoCancellation: true } }), { over: J });
    check('Echo cancellation left on: that stays the reason, not the length', !aec.valid && !aec.meta.tooShort && !/take is needed/.test(aec.reason || ''), (aec.reason || '').slice(0, 110));
    const h = PROC.evaluate(take(10, HUGE), { over: J });
    check('A room that rings on past the longest take: nothing longer to ask for, so no loop; if it gives a result, that says the real average is longer', !h.meta.tooShort && (!h.valid || h.warnings.some(w => /real average is longer/.test(w))), `${say(h)} · ${h.warnings.join(' ').slice(0, 160)}`);
  }
  { // through the app: the length is set by itself, and it stays for the other positions
    S.startProject('new'); S.autofillTo('target');
    const p = S.state.project;
    S.set('room', Object.assign(JSON.parse(JSON.stringify(p.room)), { L: 4, W: 3.5, H: 2.7 }));
    S.update(q => { q.setup.takeLength = null; q.setup.takeLengthNeeded = null; });
    const first = D.takeLength(p);
    check('A 38 m³ room is still offered the 5 s take first', first.value === 5 && first.suggested === 5 && !first.echoey, JSON.stringify(first));
    const go = async t => { S.update(q => { q.measurement.recording = t; }); await AM.workflow.get('processing').model.process(p); };
    await go(take(5, ECHOEY));
    const next = D.takeLength(p);
    check('After that take the app has set 10 s itself, no result is kept, and the step knows why', next.value === 10 && next.chosen === null && next.echoey && !D.measured(p) && p.measurement.retry && p.measurement.retry.tooShort && p.measurement.retry.tooShort.next === 10, JSON.stringify(next));
    await go(take(D.takeLength(p).value, ECHOEY));
    const a = D.summaryRT60(p);
    check('Measured again: the room has its right value and the message is gone', a.available && Math.abs(a.value / mean(ECHOEY) - 1) < 0.05 && !p.measurement.retry, `${a.value && a.value.toFixed(3)} s against ${mean(ECHOEY).toFixed(3)} s`);
    check('The next positions use 10 s as well, without another failed take', D.takeLength(p).value === 10);
    S.update(q => { q.setup.takeLength = 5; });
    const own = D.takeLength(p); await go(take(5, ECHOEY, { pos: 'P2' }));
    check('The user can still choose 5 s; if it fails for the same reason the app goes back to 10 s, and the good position stays', own.value === 5 && D.takeLength(p).value === 10 && D.positionResults(p).length === 1 && D.positionResults(p)[0].id === 'P1', `${own.value} s, then ${D.takeLength(p).value} s`);
  }
  const bad = results.filter(r => !r.ok).length;
  document.title = `${results.length - bad}/${results.length} passed`; document.getElementById('st-status').textContent = document.title;
  return results;
})().catch(e => { document.title = `0/1 passed: ${e.message}`; document.getElementById('st-status').textContent = `FAIL ${e.stack}`; throw e; });
