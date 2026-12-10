/* Take-length study: the 5, 7 and 10 s takes the Measure step offers (CRITERIA.take.lengths: background + sweep + decay
   recorded after it), on identical synthetic rooms, through the application's own analysis (AM.analysis) and decision
   (AM.services.processing). Development only. Results on tests/take-length.html and in window.TAKE_LENGTH
   (window.TAKE_LENGTH_DONE resolves).

   The model is tests/sweep-study.html's (the app's own situation): one device on a desk, its direct sound 28 dB above the
   room's reverberation, desk and room reflections, the sweep played at the same digital level for every length, pink
   background noise, 70 ms playback delay. Expected = the room's own decay in the band, from its noise-free impulse
   response, over the same ISO 3382-2 range. The 10 s take is the take the app made before lengths existed. */
(function () {
  'use strict';
  const DSP = AM.dsp, AN = AM.analysis, PROC = AM.services.processing, FIX = window.FIX;
  const D = AN.CRITERIA.decay, esc = AM.util.esc;

  /* ---------- Acceptance criteria ----------
     Fixed on 10 December 2026 BEFORE any 5 or 7 s take was run, and not to be changed after seeing results.
     "Range" is what the Measure step says each length suits: decays up to 1.0 s (5 s), 1.5 s (7 s) and 3.0 s (10 s). */
  const ACCEPT = {
    lengths: [5, 7, 10],
    range: { 5: 1.0, 7: 1.5, 10: 3.0 },
    rts: [0.3, 0.5, 0.7, 1.0, 1.5, 2.0, 3.0],
    repeats: 3,
    // The sweep study's backgrounds: about 50, 40 and 32 dB of signal above the background during a 5 s sweep.
    conditions: [{ id: 'quiet', noiseDbfs: -71 }, { id: 'typical', noiseDbfs: -61 }, { id: 'noisy', noiseDbfs: -53 }],
    tol: { T30: 0.05, T20: 0.08 },
    L1: { bands: [500, 1000, 2000, 4000], text: 'Never a wrong value: every value given at 500–4000 Hz, in every room (in or out of range) and background, within 5 % (T30) or 8 % (T20) of the room\'s own decay.' },
    L2: { below10: 0.10, text: 'In range, 1000 Hz: a value in 100 % of quiet cases; in typical cases no more than 10 percentage points fewer than the 10 s take.' },
    L3: { sd: 0.02, text: 'In range, 1000 Hz: standard deviation over the repeats ≤ 2 % of the mean, quiet and typical.' },
    L4: { margin: 0.02, text: '250 Hz: largest error no more than 2 percentage points above the 10 s take\'s (the room model reads 250 Hz poorly at every sweep length; sweep study section 8).' },
    L5: { latencies: [0, 0.15, 0.3], text: 'Playback delays 0, 0.15 and 0.3 s (Bluetooth adds 0.2–0.3 s), RT 0.5 s, typical: 1000 Hz within tolerance.' },
    L6: { harmonicDb: [-25, -18], text: 'Speaker distortion (3rd harmonic −25 and −18 dB), RT 0.5 s, quiet: 1000 Hz within tolerance or no value.' },
  };
  // Development only: ?len7=0.5,5,1.5 (or ?len5=…) tries another split of that take (background, sweep, decay) on this
  // page; ?only=7,10 runs only those lengths. The application's own lengths are not changed by either.
  {
    const q = new URLSearchParams(location.search), only = q.get('only');
    [5, 7].forEach(n => {
      const alt = q.get(`len${n}`);
      if (alt) { const [preRoll, sweepSeconds, tail] = alt.split(',').map(Number); AN.CRITERIA.take.lengths[n] = { preRoll, sweepSeconds, tail }; ACCEPT[`alt${n}`] = alt; }
    });
    if (only) ACCEPT.lengths = only.split(',').map(Number).filter(n => AN.CRITERIA.take.lengths[n]);
    if (!ACCEPT.lengths.includes(10)) ACCEPT.lengths.push(10);
  }
  const DESK = [[0.0006, -3, 1], [0.0011, -7, -1], [0.0016, -10, 1], [0.0065, -31, 1], [0.0098, -35, -1], [0.0135, -37, 1], [0.019, -40, -1], [0.026, -43, 1]];
  const FS = 48000;
  const lvl = id => ACCEPT.conditions.find(c => c.id === id).noiseDbfs;
  const S = window.TAKE_LENGTH = { accept: ACCEPT, plans: {}, cases: [], groups: [], timing: [], distortion: [], verdicts: [] };
  const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });

  const setups = new Map();
  function setup(len) {
    if (!setups.has(len)) { const plan = AN.sweepPlan(FS, len); setups.set(len, { plan, sweep: AN.makeSweep(plan) }); S.plans[len] = plan; }
    return setups.get(len);
  }
  const rooms = new Map();
  function room(rt, seed) {
    const key = `${rt}/${seed}`;
    if (!rooms.has(key)) {
      const sec = rt * 3 + 0.5;
      const own = FIX.roomIR({ fs: FS, seconds: sec, rt, seed }), dev = FIX.roomIR({ fs: FS, seconds: sec, rt, seed, directDb: 28, reflections: DESK });
      // One playback level for every length: the gain that brings the 10 s take's (5 s sweep's) response to a −12 dBFS peak.
      const r = DSP.convolve(setup(10).sweep.signal, dev); let pk = 0; for (const v of r) pk = Math.max(pk, Math.abs(v));
      rooms.set(key, { rt, own, dev, gain: Math.pow(10, -12 / 20) / pk, refs: new Map() });
    }
    return rooms.get(key);
  }
  function expected(rm, f, path) {
    const k = `${f}/${path}`;
    if (!rm.refs.has(k)) {
      const [top, bottom] = D.ranges[path], b = DSP.octaveBand(f, FS), y = DSP.filterReversed(rm.own, b.sections), n = y.length;
      const edc = new Float64Array(n); let acc = 0;
      for (let i = n - 1; i >= 0; i--) { acc += y[i] * y[i]; edc[i] = acc; }
      const db = i => 10 * Math.log10(edc[i] / edc[0]);
      let i1 = -1, i2 = -1;
      for (let i = 0; i < n; i++) { if (i1 < 0 && db(i) <= -top) i1 = i; if (db(i) <= -bottom) { i2 = i; break; } }
      rm.refs.set(k, i1 < 0 || i2 <= i1 ? null : -60 / AN.regress(i => i / FS, db, i1, i2, 10).slope);
    }
    return rm.refs.get(k);
  }
  function record(s, rm, { noiseDbfs = -61, seed = 1, latency = 0.07, distort = null } = {}) {
    const { plan, sweep } = s, total = Math.round(plan.total * FS);
    const sig = distort ? Float32Array.from(sweep.signal, distort) : sweep.signal;
    const resp = DSP.convolve(sig, rm.dev);
    const x = FIX.background(total, noiseDbfs, seed, 'pink'), start = Math.round((plan.preRoll + latency) * FS);
    for (let i = 0; i < resp.length && start + i < total; i++) x[start + i] += resp[i] * rm.gain;
    return Float32Array.from(x);
  }
  const cubic = db => { const k = 4 * Math.pow(10, db / 20) / (0.7 * 0.7); return v => v - k * v * v * v; };
  function scored(s, rm, opts) {
    const a = AN.analyseTake(record(s, rm, opts), s.plan, s.sweep);
    const r = PROC.evaluate({ id: 's', takenAt: '', status: a.status, reason: a.reason, levels: a.levels, plan: s.plan, sampleRate: FS, analysis: a, warnings: [] }, {});
    const bands = r.bands.map(b => {
      const ref = expected(rm, b.f, b.rt60 != null ? b.path : 'T30'), tol = ACCEPT.tol[b.path] || 0.05;
      const err = b.rt60 != null && ref ? b.rt60 / ref - 1 : null;
      return { f: b.f, rt60: b.rt60, path: b.path, usable: b.decayRangeDb, quality: b.quality, ref, err, ok: b.rt60 == null || (ref != null && Math.abs(err) <= tol), reason: b.rt60 == null ? b.reason : null };
    });
    return { status: a.status, reason: a.reason, snr: a.levels && a.levels.snrDb, valid: r.valid, warnings: r.warnings || [], bands, b1k: bands.find(b => b.f === 1000), b250: bands.find(b => b.f === 250) };
  }

  async function run() {
    const status = document.getElementById('status');
    const step = t => { if (status) status.textContent = t; };
    const total = ACCEPT.rts.length * ACCEPT.conditions.length * ACCEPT.repeats * ACCEPT.lengths.length;
    let n = 0;
    for (const rt of ACCEPT.rts) {
      const rm = room(rt, 300 + Math.round(rt * 100));
      for (const c of ACCEPT.conditions) for (let rep = 0; rep < ACCEPT.repeats; rep++) for (const len of ACCEPT.lengths) {
        const x = scored(setup(len), rm, { noiseDbfs: c.noiseDbfs, seed: 1000 + rep * 17 + Math.round(rt * 100) });
        S.cases.push(Object.assign({ len, rt, cond: c.id, rep, inRange: rt <= ACCEPT.range[len] }, x));
        if (++n % 3 === 0) { step(`Rooms: ${n} of ${total} takes`); await tick(); }
      }
    }
    { const rm = room(0.5, 600); for (const lat of ACCEPT.L5.latencies) for (const len of ACCEPT.lengths) { S.timing.push(Object.assign({ len, lat }, scored(setup(len), rm, { noiseDbfs: lvl('typical'), seed: 4000, latency: lat }))); await tick(); } }
    { const rm = room(0.5, 500); for (const h of ACCEPT.L6.harmonicDb) for (const len of ACCEPT.lengths) { S.distortion.push(Object.assign({ len, h }, scored(setup(len), rm, { noiseDbfs: lvl('quiet'), seed: 3000, distort: cubic(h) }))); await tick(); } }
    step('Judging');
    judge();
    render();
    step('Done');
    return S;
  }

  const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
  const sd = xs => Math.sqrt(mean(xs.map(x => (x - mean(xs)) ** 2)));
  const within = b => b && b.rt60 != null && b.ref != null && Math.abs(b.err) <= (ACCEPT.tol[b.path] || 0.05);
  const avail = (cs) => (cs.length ? cs.filter(x => x.b1k.rt60 != null).length / cs.length : null);
  function judge() {
    for (const len of ACCEPT.lengths) for (const rt of ACCEPT.rts) for (const c of ACCEPT.conditions) {
      const cs = S.cases.filter(x => x.len === len && x.rt === rt && x.cond === c.id), vals = cs.map(x => x.b1k).filter(b => b.rt60 != null);
      S.groups.push({
        len, rt, cond: c.id, inRange: rt <= ACCEPT.range[len], n: cs.length, have: vals.length, ref: cs[0].b1k.ref,
        meas: vals.length ? mean(vals.map(b => b.rt60)) : null, pct: vals.length ? mean(vals.map(b => b.err)) : null,
        sd: vals.length >= 2 ? sd(vals.map(b => b.rt60)) / mean(vals.map(b => b.rt60)) : null,
        usable: mean(cs.map(x => x.b1k.usable).filter(u => u != null)), snr: mean(cs.map(x => x.snr).filter(v => v != null)),
        reasons: [...new Set(cs.filter(x => x.b1k.rt60 == null).map(x => (x.status !== 'captured' ? x.reason : x.b1k.reason) || ''))].map(t => t.slice(0, 140)),
      });
    }
    const worst250 = len => Math.max(0, ...S.cases.filter(x => x.len === len && x.b250.err != null).map(x => Math.abs(x.b250.err)));
    for (const len of ACCEPT.lengths) {
      const cs = S.cases.filter(x => x.len === len);
      const bad = cs.flatMap(x => x.bands.filter(b => ACCEPT.L1.bands.includes(b.f) && !b.ok).map(b => `${x.rt} s ${x.cond} #${x.rep + 1} ${b.f} Hz ${(b.err * 100).toFixed(1)} % ${b.path}`));
      const L1 = { ok: !bad.length, detail: bad.length ? `outside tolerance: ${bad.slice(0, 6).join('; ')}${bad.length > 6 ? ` … (${bad.length})` : ''}` : `every value within tolerance (${cs.reduce((s, x) => s + x.bands.filter(b => ACCEPT.L1.bands.includes(b.f) && b.rt60 != null).length, 0)} values)` };
      const inR = cond => cs.filter(x => x.inRange && x.cond === cond), inR10 = cond => S.cases.filter(x => x.len === 10 && x.cond === cond && x.rt <= ACCEPT.range[len]);
      const aq = avail(inR('quiet')), at = avail(inR('typical')), at10 = avail(inR10('typical'));
      const L2 = { ok: aq >= 1 && at >= at10 - ACCEPT.L2.below10 - 1e-9, detail: `quiet ${(aq * 100).toFixed(0)} %, typical ${(at * 100).toFixed(0)} % (10 s take in the same rooms: ${(at10 * 100).toFixed(0)} %)` };
      const gs = S.groups.filter(g => g.len === len && g.inRange && g.cond !== 'noisy');
      const L3bad = gs.filter(g => g.sd == null || g.sd > ACCEPT.L3.sd);
      const L3 = { ok: !L3bad.length, detail: `largest ${(Math.max(0, ...gs.map(g => g.sd || 0)) * 100).toFixed(2)} %${L3bad.length ? `; failing: ${L3bad.map(g => `${g.rt} s ${g.cond} ${g.sd == null ? 'too few values' : (g.sd * 100).toFixed(2) + ' %'}`).join(', ')}` : ''}` };
      const w = worst250(len), w10 = worst250(10);
      const L4 = { ok: w <= w10 + ACCEPT.L4.margin + 1e-9, detail: `largest 250 Hz error ${(w * 100).toFixed(1)} % (10 s take: ${(w10 * 100).toFixed(1)} %)` };
      const tm = S.timing.filter(x => x.len === len), L5 = { ok: tm.every(x => within(x.b1k)), detail: tm.map(x => `${x.lat} s: ${x.b1k.rt60 == null ? `no value (${(x.status !== 'captured' ? x.reason : x.b1k.reason || '').slice(0, 80)})` : `${(x.b1k.err * 100).toFixed(1)} %`}`).join(' · ') };
      const ds = S.distortion.filter(x => x.len === len), L6 = { ok: ds.every(x => x.b1k.rt60 == null || within(x.b1k)), detail: ds.map(x => `${x.h} dB: ${x.b1k.rt60 == null ? 'no value' : `${(x.b1k.err * 100).toFixed(1)} %`}`).join(' · ') };
      const an = avail(cs.filter(x => x.inRange && x.cond === 'noisy')), an10 = avail(S.cases.filter(x => x.len === 10 && x.cond === 'noisy' && x.rt <= ACCEPT.range[len]));
      const out = cs.filter(x => !x.inRange && x.cond !== 'noisy');
      S.verdicts.push({ len, plan: S.plans[len], L1, L2, L3, L4, L5, L6, pass: [L1, L2, L3, L4, L5, L6].every(v => v.ok),
        info: { noisy: `in range, noisy: ${an == null ? '—' : (an * 100).toFixed(0) + ' %'} (10 s: ${an10 == null ? '—' : (an10 * 100).toFixed(0) + ' %'})`, outOfRange: out.length ? `out of range, quiet + typical: a value at 1 kHz in ${(avail(out) * 100).toFixed(0)} % of ${out.length} takes, every one within tolerance: ${out.every(x => x.b1k.rt60 == null || within(x.b1k)) ? 'yes' : 'NO'}` : 'none' } });
    }
  }

  const f3 = x => (x == null ? '—' : x.toFixed(3));
  const pc = (x, d = 1) => (x == null ? '—' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x * 100).toFixed(d)} %`);
  const tag = ok => `<span class="${ok ? 'ok' : 'bad'}">${ok ? 'PASS' : 'FAIL'}</span>`;
  const KEYS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6'];
  function render() {
    const el = document.getElementById('out');
    const crit = `<h2>Acceptance criteria (fixed before the run)</h2><ol>${KEYS.map(k => `<li><b>${k}.</b> ${esc(ACCEPT[k].text)}</li>`).join('')}</ol>`;
    const verdict = `<h2>Result per take length</h2><div class="wrap"><table><thead><tr><th>Take</th><th>Background + sweep + decay</th>${KEYS.map(k => `<th>${k}</th>`).join('')}<th>All</th></tr></thead><tbody>${S.verdicts.map(v => `<tr><td><b>${v.len} s</b></td><td>${v.plan.preRoll} + ${v.plan.seconds} + ${v.plan.tail} s</td>${KEYS.map(k => `<td>${tag(v[k].ok)}<br><small>${esc(v[k].detail)}</small></td>`).join('')}<td id="verdict-${v.len}">${tag(v.pass)}<br><small>${esc(v.info.noisy)}<br>${esc(v.info.outOfRange)}</small></td></tr>`).join('')}</tbody></table></div>`;
    const groups = ACCEPT.lengths.map(len => `<h2>${len} s take: known RT60 at 1000 Hz (${ACCEPT.repeats} repeats per row)</h2><div class="wrap"><table><thead><tr><th class="r">RT</th><th>Background</th><th>In range</th><th class="r">Signal above background</th><th class="r">Expected (s)</th><th class="r">Calculated (s)</th><th class="r">Error</th><th class="r">SD</th><th class="r">Usable decay</th><th class="r">Values</th><th>Why no value</th></tr></thead><tbody>
      ${S.groups.filter(g => g.len === len).map(g => `<tr><td class="r">${g.rt.toFixed(2)}</td><td>${g.cond}</td><td>${g.inRange ? 'yes' : 'no'}</td><td class="r">${g.snr == null ? '—' : g.snr.toFixed(1) + ' dB'}</td><td class="r">${f3(g.ref)}</td><td class="r"><b>${f3(g.meas)}</b></td><td class="r">${pc(g.pct)}</td><td class="r">${g.sd == null ? '—' : (g.sd * 100).toFixed(2) + ' %'}</td><td class="r">${g.usable == null ? '—' : g.usable.toFixed(1) + ' dB'}</td><td class="r">${g.have}/${g.n}</td><td><small>${esc(g.reasons.join(' | '))}</small></td></tr>`).join('')}</tbody></table></div>`).join('');
    el.innerHTML = crit + verdict + groups;
    document.title = `Take length study: ${S.verdicts.map(v => `${v.len} s ${v.pass ? 'pass' : 'fail'}`).join(', ')}`;
  }

  window.TAKE_LENGTH_DONE = run().catch(e => { const s = document.getElementById('status'); if (s) s.textContent = 'Error: ' + e.message; document.title = 'error'; throw e; });
})();
