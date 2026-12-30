/* The plain messages shown when a reading fails (src/ui/failure.ts, FailureNote in src/ui/blocks.tsx).
   1. Every reason in the code of js/measurement/analysis.js and js/services/processing.js has simple words: the reasons are
      read from those files, so a new one without words fails here.
   2. The words are plain and short, and a reason that is not known is shown as it is.
   3. The screens show the simple words, with the exact reason under "Technical reason". */
(async () => {
  'use strict';
  const out = document.getElementById('st-out'), status = document.getElementById('st-status'), R = [];
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const check = (name, ok, detail = '') => { R.push({ name, ok: !!ok, detail }); out.insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}"><b>${ok ? 'PASS' : 'FAIL'}</b> ${esc(name)}${detail ? `<br><small>${esc(detail)}</small>` : ''}</li>`); };
  let finish; window.FAILURE_DONE = new Promise(r => { finish = r; });
  try {
    await window.HARNESS_READY;
    const F = AM.ui.failure, S = AM.store, W = AM.workflow;
    const code = async f => (await fetch(f, { cache: 'no-store' })).text();
    const [an, pr] = [await code('js/measurement/analysis.js'), await code('js/services/processing.js')];
    // The opening words of each reason, as written in the code; ${…} stands for a number.
    const opening = s => s.replace(/\$\{[^}]*\}/g, '7').replace(/\\'/g, "'");
    const grab = (src, re) => [...src.matchAll(re)].map(m => opening(m[2]));
    const reasons = [
      ...grab(an, /return fail\(([`'])(.{12,90})/g),
      ...grab(an, /ok: false, reason: ([`'])(.{12,90})/g),
      ...grab(an, /what: ([`'])(.{12,90})/g), ...grab(an, /const what = ([`'])(The test signal.{12,90})/g),
      ...grab(an, /reason: ([`'])(Outside the test signal.{12,60})/g), ...grab(an, /\? ([`'])(The decay is too short.{12,60})/g),
      ...grab(pr, /out\.reason = ([`'])(.{12,90})/g), ...grab(pr, /[?:] ([`'])((?:Sounds during|Only \$|The room\\'s decay).{12,90})/g),
      ...grab(pr, /const why = ([`'])(.{12,90})/g), ...grab(pr, /RINGS_ON = ([`'])(.{12,90})/g), ...grab(pr, /const plain = ([`'])(.{12,90})/g),
      ...grab(pr, /tooShort \? ([`'])(.{12,60})/g), ...grab(pr, /const longerText = [^`]*([`'])(.{12,60})/g),
      AM.audioIO.MESSAGES ? AM.audioIO.MESSAGES.interrupted : 'The measurement was interrupted, so nothing from it is used.', 'The microphone stopped delivering audio.',
      'The selected sound output could not be used (device not found).',
    ].filter(r => !/^7|^Only 7 of the 7 bands/.test(r)); // these begin with another reason, or wrap one: read above
    const without = reasons.filter(r => !F(r).known);
    check('Every reason the measurement can give has simple words (read from the code itself)', reasons.length >= 30 && !without.length, without.length ? `without: ${without.join(' | ')}` : `${reasons.length} reasons`);
    const wrapped = reasons.filter(r => F(`Only 1 of the 6 bands could be measured (at least 3 are needed). 1000 Hz: ${r}`).title !== F(r).title);
    check('Inside "Only 1 of the 6 bands could be measured … 1000 Hz: …" the words are the same', !wrapped.length, wrapped.join(' | '));
    const words = [...new Map(reasons.map(r => [F(r).title, F(r)])).values()], hard = /\bdB|\bT[236]0\b|\bHz\b|band|decay|sweep|linear|‰|noise floor|curv/i;
    check('No technical terms, and each message is short', words.every(w => !hard.test(`${w.title} ${w.fix}`) && w.title.length <= 65 && w.fix.length <= 190 && w.fix), words.map(w => `${w.title} ${w.fix}`).join(' · '));
    const len = 'Only 0 of the 6 bands could be measured (at least 3 are needed). 1000 Hz: Only 31 dB of the room\'s own decay above the recording background noise. T20 needs 35 dB. This was a 5 s take: at 500 Hz the room\'s decay stood too little above the background.';
    check('Where a longer take could help, the message says so', /longer take can also help/.test(F(len).fix) && !/longer take/.test(F(len.split(' This was')[0]).fix), F(len).fix);
    const own = 'Something nobody has seen before.';
    check('A reason that is not known is shown as it is', F(own).title === own && !F(own).known);
    const is = (r, re) => re.test(F(r).title);
    check('The right words for the common causes', is('The test signal was only 4.2 dB above the background at the microphone.', /too quiet/) && is('The microphone input was overloaded (12 samples at full scale).', /too loud/)
      && is('Only 0 of the 6 bands could be measured (at least 3 are needed). 1000 Hz: Only 29 dB of the room\'s own decay above the recording background noise.', /too noisy/)
      && is('Only 2 of the 6 bands could be measured (at least 3 are needed). A click in the recording 4.20 s into the test signal (20 dB above the background around it). Close other apps', /skip or a click/)
      && is('Only 0 of the 6 bands could be measured (at least 3 are needed). 1000 Hz: Sounds during the take, such as voices, knocks or movement, rose 20 dB above the background', /noise during the test/));

    // The screens.
    S.startProject('new'); S.autofillTo('measure');
    const p = S.state.project, ctx = () => ({ project: p, state: S.state, store: S, render: () => S.emit() });
    const page = id => { const d = document.createElement('div'); d.innerHTML = W.get(id).view(ctx()).body; const all = d.textContent; d.querySelectorAll('.fail-why').forEach(x => x.remove()); return { all, seen: d.textContent, why: all !== d.textContent }; };
    const raw = 'The test signal was only 4.2 dB above the background at the microphone.';
    S.update(q => { q.measurement.recording = null; q.measurement.retry = null; q.measurement.failed = { reason: raw, takenAt: new Date().toISOString(), position: q.setup.position }; });
    const a = page('measure');
    check('Measure: a take that could not be used says it simply; the exact reason is under "Technical reason"', /The test sound was too quiet\. ?Turn the volume up/.test(a.seen) && !a.seen.includes(raw) && a.all.includes(raw) && a.why, a.seen.slice(0, 200));

    // A real take in a room that is too noisy, through the production analysis and processing.
    const fs = 48000, plan = AM.analysis.sweepPlan(fs, 5), sweep = AM.analysis.makeSweep(plan);
    const ir = FIX.roomIR({ fs, seconds: 0.8, rt: 0.6, seed: 3, directDb: 15 });
    const x = FIX.recordSweep({ plan, sweep, ir, noiseDbfs: -36 }), an1 = AM.analysis.analyseTake(x, plan, sweep);
    const take = { id: 'fm-1', takenAt: new Date().toISOString(), status: an1.status, reason: an1.reason, deviceLabel: 'Test', outputLabel: null, deviceKind: 'computer', position: p.setup.position, sampleRate: fs, settings: {}, plan: Object.assign({ levelDb: 0 }, plan), levels: an1.levels, waveform: an1.waveform, analysis: an1, warnings: [] };
    S.update(q => { q.measurement.failed = null; q.measurement.recording = take; });
    await W.get('processing').model.process(p);
    const why = p.processing.attempt && p.processing.attempt.reason, b = page('processing'), m = page('measure');
    check('A real take in a noisy room: Processing and Measure say it simply, and the project keeps the exact reason', !!why && /dB/.test(why) && b.seen.includes(F(why).title) && !b.seen.includes(why) && b.all.includes(why) && m.seen.includes(F(why).title) && !m.seen.includes(why), `${why} → ${F(why).title} ${F(why).fix}`);
    check('Processing still offers "Measure again"', /Measure again/.test(b.seen));
  } catch (e) { check('The test ran to its end', false, String(e && e.stack || e)); }
  const bad = R.filter(r => !r.ok).length;
  status.textContent = `${R.length - bad} of ${R.length} passed${bad ? `, ${bad} FAILED` : ''}`;
  window.FAILURE_TEST = R; finish(R);
})();
