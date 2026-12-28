/* The RT60 predicted after treatment and the panels recommended (services/prediction.js, core/derive.js). Development
   only. Results on tests/panel-prediction.html and in window.PANEL_TEST (window.PANEL_DONE resolves).

   Part 1 uses rooms measured before and after treatment by others. The numbers are read from the papers' figures and
   tables (docs/PANEL-PREDICTION.md says which); figures are read to about 0.02 s. Part 2 compares with calculations
   written out here, without the service. Part 3 runs whole projects through the app. */
window.PANEL_DONE = (async () => {
  'use strict';
  await window.HARNESS_READY;
  const S = AM.store, D = AM.derive, P = AM.services.prediction, CAT = AM.services.catalog, SOL = AM.services.solutions, B = AM.demo.BANDS, esc = AM.util.esc;
  const out = document.getElementById('pp-out'), results = window.PANEL_TEST = [];
  const check = (name, ok, got = '') => { results.push({ name, ok: !!ok, got }); out.insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}">${ok ? '' : 'FAIL '}<b>${ok ? 'pass' : ''}</b> ${esc(name)} <small>${esc(String(got))}</small></li>`); };
  const M4 = [250, 500, 1000, 2000], mean = v => v.reduce((s, x) => s + x, 0) / v.length, all = (v, fs = M4) => Object.fromEntries(fs.map(f => [f, v])), close = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
  const obj = (v, fs = M4) => Object.fromEntries(fs.map((f, i) => [f, v[i]]));
  const run = ({ V, S: Sm = null, before, items, ceiling, fs = M4 }) => P.predict({ V, S: Sm, bands: fs.map((f, i) => ({ f, rt60: before[i] })), treatment: { items }, referenceBand: 1000, ceiling });
  const avg = pr => mean(pr.bands.map(b => b.predicted));

  /* ---------- 1. rooms measured before and after ---------- */
  const COAT = [0.46, 0.89, 0.96, 0.92];
  const ROOMS = [
    { name: 'Meeting room 64 m³, the whole ceiling (Finland)', V: 64, S: 85.5, up: 18.3, wall: 0, ceil: 18.3, a: COAT, cov: 0.02, before: [1.0, 0.975, 0.96, 0.94], after: [0.50, 0.41, 0.45, 0.49] },
    { name: 'Office 176 m³, 94 % of the ceiling (Finland)', V: 176, S: 199.3, up: 43.6, wall: 0, ceil: 46.35, a: COAT, cov: 0.02, before: [1.48, 1.28, 1.16, 1.04], after: [0.90, 0.69, 0.64, 0.61] },
    { name: 'Classroom 150 m³ with an acoustic ceiling, 8.6 m² on two walls (Sweden)', V: 149.6, S: 191, up: 0, wall: 8.64, ceil: 55.4, a: [0.7, 1, 1, 1], cov: 0.03, before: [0.883, 0.78, 0.79, 0.885], after: [0.83, 0.605, 0.515, 0.49] },
    { name: 'Bare classroom 150 m³, the whole ceiling (Sweden)', V: 149.6, S: 191, up: 51.8, wall: 0, ceil: 55.4, a: [0.95, 1, 1, 1], cov: 0.02, before: [2.313, 2.83, 2.62, 1.889], after: [0.94, 1.48, 1.40, 1.18] },
  ];
  const errs = { now: [], sabine: [], eyring: [] };
  ROOMS.forEach(r => {
    const item = (m2, on) => ({ areaM2: m2, alpha: obj(r.a), coveredAlpha: all(r.cov), onCeiling: on }), items = [r.up ? item(r.up, 1) : null, r.wall ? item(r.wall, 0) : null].filter(Boolean);
    const now = avg(run({ V: r.V, S: r.S, before: r.before, items, ceiling: { areaM2: r.ceil } })), plain = run({ V: r.V, S: r.S, before: r.before, items }), real = mean(r.after);
    const sab = avg(plain), ey = mean(plain.bands.map(b => b.eyring != null ? b.eyring : 0));
    errs.now.push(now / real - 1); errs.sabine.push(sab / real - 1); errs.eyring.push(ey / real - 1);
    r.got = `real ${real.toFixed(2)} s · app ${now.toFixed(2)} s (${(100 * (now / real - 1)).toFixed(0)} %) · plain Sabine ${sab.toFixed(2)} s · Eyring ${ey.toFixed(2)} s`;
  });
  const size = v => mean(v.map(Math.abs));
  check('Real rooms: the app is nearer the measured result than plain Sabine, and Sabine nearer than Eyring', size(errs.now) < size(errs.sabine) && size(errs.sabine) < size(errs.eyring), `mean error ${(100 * size(errs.now)).toFixed(0)} %, Sabine ${(100 * size(errs.sabine)).toFixed(0)} %, Eyring ${(100 * size(errs.eyring)).toFixed(0)} %`);
  ROOMS.slice(0, 3).forEach((r, i) => check(`${r.name}: within 25 % of the measured result`, Math.abs(errs.now[i]) < 0.25, r.got));
  check(`${ROOMS[3].name}: a known limit. Unfurnished, with bare parallel walls, it rings longer than any formula says; the correction only narrows the gap`, errs.now[3] < 0 && errs.now[3] > errs.sabine[3] + 0.1, ROOMS[3].got);
  {
    // Three more classrooms with the whole ceiling lined, which that study's authors used to check their value (Table 3): V, α,
    // Sabine's time with the tested and with the corrected α, and the measured time, at 500, 1000, 2000 Hz. The ceiling's area
    // and the rest of the room's absorption follow from the two calculated times.
    const F3 = [500, 1000, 2000], ok = [['165 m³', 165, [.69, .62, .37], [.59, .63, .89], [.88, .90, 1.04], [.82, .84, .95]], ['120 m³', 120, [.85, .70, .55], [.34, .38, .44], [.53, .53, .55], [.51, .57, .56]], ['210 m³', 210, [.85, .80, .70], [.39, .40, .42], [.60, .59, .57], [.59, .63, .58]]].map(([name, V, a, t1, t2, m]) => {
      const L = x => (x <= 0.2 ? x : -0.338 * x * x + 0.734 * x + 0.0651), s = a.map((x, i) => (0.161 * V / t1[i] - 0.161 * V / t2[i]) / (x - L(x))), t0 = a.map((x, i) => 0.161 * V / (0.161 * V / t1[i] - s[i] * x));
      const got = mean(F3.map((f, i) => P.predict({ V, bands: [{ f, rt60: t0[i] }], treatment: { items: [{ areaM2: s[i], alpha: { [f]: a[i] }, coveredAlpha: { [f]: 0 }, onCeiling: 1 }] }, referenceBand: f, ceiling: { areaM2: s[i] } }).bands[0].predicted));
      return { name, real: mean(m), got, sab: mean(t1), e: got / mean(m) - 1 };
    });
    check('Three more real classrooms with the whole ceiling lined: within 10 % of the measured time (Sabine: 19 to 33 % short)', ok.every(x => Math.abs(x.e) < 0.1 && x.sab / x.real < 0.82), ok.map(x => `${x.name}: real ${x.real.toFixed(2)} s, app ${x.got.toFixed(2)} s, Sabine ${x.sab.toFixed(2)} s`).join(' · '));
  }
  {
    // Sixteen rooms with one surface lined (Acta Acustica 2023, 7, 31, Table 1): measured T20 and Sabine's, 500, 1000, 2000 Hz.
    const T = [[.51, .53, .38, .33, .52, .34], [2.33, 1.48, 1.85, 1.14, 1.49, .78], [.61, .59, .44, .36, .43, .36], [.59, .62, .66, .39, .66, .39], [.75, .59, .72, .36, .65, .36], [1.12, .77, .98, .59, .87, .54], [.56, .60, .57, .37, .62, .38], [.61, .53, .50, .33, .51, .34], [.66, .38, .77, .44, .78, .45], [1.20, .65, 1.21, .63, 1.14, .65], [.52, .40, .81, .46, .69, .48], [.73, .44, .79, .48, .82, .50], [.62, .40, .64, .46, .69, .48], [.86, .50, .80, .47, .73, .48], [.68, .43, .83, .49, .87, .51], [.57, .38, .56, .44, .55, .45]];
    const q = T.map(x => (x[0] + x[2] + x[4]) / (x[1] + x[3] + x[5]));
    check('Sixteen real rooms with one lined surface: every one rang longer than Sabine said, 1.5 times on average (why Eyring, always shorter, is not used)', q.every(x => x > 1) && Math.abs(mean(q) - 1.5) < 0.02, `measured ÷ Sabine ${Math.min(...q).toFixed(2)} to ${Math.max(...q).toFixed(2)}, mean ${mean(q).toFixed(2)}`);
    // Their classroom 5, for which the paper gives the time before and after and α: the area follows from its own adjusted α.
    const V = 158, b = [2.13, 1.51, 1.51], a = [.75, .72, .65], ad = [.44, .38, .35], F3 = [500, 1000, 2000], area = mean(b.map((t, i) => (0.161 * V / a[i] - 0.161 * V / t) / ad[i]));
    const pr = run({ V, before: b, fs: F3, ceiling: { areaM2: area }, items: [{ areaM2: area, alpha: obj([.85, .68, .55], F3), coveredAlpha: all(0, F3), onCeiling: 1 }] });
    check('Classroom of 158 m³ from the same study, one surface lined: within 20 %, on the short side (its area is worked out from the study\'s own figures, so this checks the curve, not a new room)', Math.abs(avg(pr) / mean(a) - 1) < 0.2, `real ${mean(a).toFixed(2)} s, app ${avg(pr).toFixed(2)} s`);
  }

  /* ---------- 2. by hand ---------- */
  const LINED = a => (a <= 0.2 ? a : a >= 1 ? 0.46 : -0.338 * a * a + 0.734 * a + 0.0651);
  {
    // 90 m³, 1.2 s: A0 = 12.075. Walls: 10 m² of α 0.9 over α 0.02 adds 8.8 → 14.49 ÷ 20.875.
    const base = { V: 90, before: [1.2, 1.2, 1.2, 1.2], ceiling: { areaM2: 30 } }, it = (m2, on, a = 0.9) => ({ areaM2: m2, alpha: all(a), coveredAlpha: all(0.02), onCeiling: on });
    const w = run(Object.assign({ items: [it(10, 0)] }, base));
    check('Panels on the walls count at their tested α: 14.49 ÷ (12.075 + 8.8) s', close(w.headline.predicted, 14.49 / 20.875, 1e-12) && !w.bands.some(b => b.items[0].reduced), w.headline.predicted);
    const c15 = run(Object.assign({ items: [it(15, 1)] }, base)); // half the ceiling: 0.45, under the study's 0.452
    check('Half the ceiling with α 0.9: the tested α as well', close(c15.headline.predicted, 14.49 / (12.075 + 15 * 0.88), 1e-9) && !c15.checks.length, c15.headline.predicted);
    const full = run(Object.assign({ items: [it(30, 1)] }, base)), eff = LINED(0.9); // per m² of ceiling
    check('The whole ceiling with α 0.9: it works at the study\'s value for a lined surface, 0.4519, and the page says so', close(eff, 0.45192, 1e-9) && close(full.headline.predicted, 14.49 / (12.075 + 30 * (eff - 0.02)), 1e-9) && full.checks.some(c => c.id === 'ceiling-mostly-covered' && /100 % covered/.test(c.text) && /Panels on the walls would do more/.test(c.text)), `${full.headline.predicted.toFixed(4)} s · ${full.checks.map(c => c.text).join(' ')}`);
    const weak = run(Object.assign({ items: [it(30, 1, 0.15)] }, base));
    check('A weak absorber (α up to 0.2) is not reduced', !weak.bands.some(b => b.items[0].reduced) && !weak.checks.length);
    const half = run(Object.assign({ items: [it(30, 1, 0.5)] }, base));
    check('A middling absorber over the whole ceiling reaches the study\'s value: α 0.5 works at 0.3476', close(half.headline.items[0].workingAlpha, LINED(0.5), 1e-9) && close(LINED(0.5), 0.3476, 1e-9), half.headline.items[0].workingAlpha);
    const at = m2 => run(Object.assign({ items: [Object.assign(it(m2, 1), { coveredAlpha: all(0) })] }, base)).headline.predicted, xs = Array.from({ length: 31 }, (_, i) => at(i));
    check('More on the ceiling never makes the prediction worse, and there is no jump', xs.every((v, i) => !i || (v <= xs[i - 1] + 1e-12 && xs[i - 1] - v < 0.09)), xs.filter((_, i) => i % 6 === 0).map(x => x.toFixed(3)).join(' '));
    const two = run(Object.assign({ items: [it(15, 1, 0.9), it(15, 1, 0.9)] }, base));
    check('Two products sharing the ceiling count as one lined ceiling', close(two.headline.predicted, full.headline.predicted, 1e-9));
    const had = run({ V: 90, before: [1.2, 1.2, 1.2, 1.2], ceiling: { areaM2: 30, treatedM2: 15 }, items: [it(9, 1)] });
    check('A ceiling half fitted with an absorber already: 9 m² more on it adds next to nothing', had.headline.items[0].reduced && had.ceilingShare === 0.8 && had.headline.items[0].workingAlpha < 0.01, had.headline.items[0].workingAlpha);
    const no = run({ V: 90, before: [1.2, null, 1.2, 1.2], items: [{ areaM2: 5, alpha: obj([0.5, 0.5, null, 0.5]) }], ceiling: { areaM2: 30 } });
    check('No measured value, or no tested α, in a band: no prediction there, nothing made up', no.bands[1].predicted === null && no.bands[2].predicted === null && no.bands[0].predicted != null);
    const zero = run(Object.assign({ items: [it(0, 1)] }, base));
    check('No panels: the prediction equals the measurement', close(zero.headline.predicted, 1.2, 1e-12) && !zero.checks.length);
    const need = P.areaForAverage({ V: 90, bands: M4.map(f => ({ f, rt60: 1.2 })), item: it(0, 0), targetRT: 0.6, over: M4, ceiling: base.ceiling });
    check('The area for a target, by hand: (14.49 ÷ 0.6 − 12.075) ÷ 0.88 m²', close(need, (14.49 / 0.6 - 12.075) / 0.88, 1e-3), need);
    const cannot = P.areaForAverage({ V: 90, bands: M4.map(f => ({ f, rt60: 1.2 })), item: it(0, 1), targetRT: 0.45, over: M4, ceiling: base.ceiling });
    check('A target the ceiling alone cannot reach any more is said to be out of reach, not given an amount', cannot === null, cannot);
  }

  /* ---------- 3. through the app ---------- */
  const project = (room, rt, target) => {
    S.startProject('new'); S.autofillTo('target');
    const p = S.state.project;
    S.set('room', Object.assign(JSON.parse(JSON.stringify(p.room)), room));
    p.processing.result = { valid: true, status: 'valid', recordingId: `pp-${Math.random()}`, takenAt: '2026-12-28T09:00:00.000Z', referenceBand: 1000, warnings: [], issues: [], meta: { position: 'P1' },
      bands: B.map((f, i) => ({ f, rt60: rt[i], path: 'T20', quality: 'Good', confidence: 'High', notes: [] })), headline: { f: 1000, rt60: rt[3], method: 'T20', quality: 'Good', confidence: 'High' } };
    p.processing.positions = {}; p.target = Object.assign({ source: 'custom', basis: 'Test' }, target); S.emit();
    return p;
  };
  const put = (p, items) => S.update(q => { q.treatment = { items, active: items[items.length - 1].id }; });
  const itemOf = (p, product, cfg, placement, extra) => Object.assign(AM.demo.newTreatmentItem(p.treatment.items), D.startItem(p, product), { placement, configurationId: cfg }, extra);
  const okCfg = product => (CAT.getAcousticConfigurations(product.id).find(c => !CAT.getOctaveAbsorption(c.id, B).missing.length) || {}).id;
  const products = CAT.getProducts().filter(okCfg), wallOnes = products.filter(x => x.application.surfaces.includes('Wall') && x.size.options.some(o => o.areaM2 > 0)), ceilOnes = products.filter(x => x.application.surfaces.includes('Ceiling'));
  const cloud = products.find(x => (SOL.ofProduct(x.id) || {}).category === 'clouds'), RT = [1.5, 1.4, 1.3, 1.2, 1.1, 1.0], TG = { preferred: 0.6, min: 0.48, max: 0.72 };
  {
    const p = project({ L: 6, W: 5, H: 3 }, RT, TG), wall = wallOnes[0], a = okCfg(wall);
    put(p, [itemOf(p, wall, a, 'Walls', { amountBy: 'user', quantity: 4 })]);
    const pr = D.prediction(p), it = D.treatmentItems(p)[0], cov = D.coveredBy(p, it), f = 1000, A0 = 0.161 * 90 / 1.2, S0 = 126, cover = cov ? cov.alpha[f] : A0 / S0;
    check('Wall panels in the app, by hand at 1000 Hz: panels × size × (α − what they cover)', close(pr.headline.predicted, 0.161 * 90 / (A0 + 4 * it.size.areaM2 * (it.alpha[f] - cover)), 1e-9), `${pr.headline.predicted.toFixed(4)} s, ${it.areaM2.toFixed(2)} m²`);
    check('Measured and predicted are kept apart: the measured values do not change when panels are added', pr.measured === D.summaryRT60(p).value && D.measured(p).bands.every((b, i) => b.rt60 === RT[i]) && pr.predicted < pr.measured);
    const wide = project({ L: 9, W: 5, H: 3 }, RT, TG); put(wide, [itemOf(wide, wall, a, 'Walls', { amountBy: 'app' })]);
    const small = project({ L: 6, W: 5, H: 3 }, RT, TG); put(small, [itemOf(small, wall, a, 'Walls', { amountBy: 'app' })]);
    const need = q => { const x = D.autoAmount(q, D.treatmentItems(q)[0]); return x.areaM2; };
    check('A larger room with the same echo needs more panels', need(wide) > need(small), `${need(small).toFixed(1)} m², ${need(wide).toFixed(1)} m²`);
  }
  if (cloud) {
    const p = project({ L: 6, W: 5, H: 3 }, RT, TG);
    put(p, [itemOf(p, cloud, okCfg(cloud), 'Ceiling', { amountBy: 'user', size: 'area', areaM2: 10 })]);
    const pr = D.prediction(p), it = D.treatmentItems(p)[0], A0 = 0.161 * 90 / 1.2;
    check('A hanging cloud covers nothing: all its tested absorption counts', pr && pr.headline.items[0].hung && close(pr.headline.addedA, 10 * it.alpha[pr.headline.f], 1e-9) && close(pr.headline.predicted, 0.161 * 90 / (A0 + 10 * it.alpha[1000]), 1e-9), pr && `${pr.headline.predicted.toFixed(3)} s`);
  }
  {
    // Every product with a full test, on the surface it is made for, small and large amounts: never worse than the bare room's
    // physics allows, never a value for a plan that does not fit, and the amount the app gives does what it says.
    let n = 0, bad = [], met = 0, tried = 0;
    const rooms = [[{ L: 6, W: 5, H: 3 }, RT], [{ L: 9, W: 7, H: 3.2 }, [2.4, 2.3, 2.2, 2.0, 1.7, 1.4]], [{ L: 4, W: 3, H: 2.7 }, [0.9, 0.8, 0.75, 0.7, 0.65, 0.6]], [{ L: 12, W: 8, H: 3 }, [1.1, 1.0, 0.9, 0.8, 0.75, 0.7]]];
    for (const [room, rt] of rooms) {
      const p = project(room, rt, TG);
      for (const [list, where] of [[wallOnes, 'Walls'], [ceilOnes, 'Ceiling']]) for (const x of list.filter((_, i) => i % 6 === 0)) {
        const free = AM.services.surfaces.coveredBy(p.room, where).freeM2;
        let last = Infinity;
        for (const share of [0, 0.2, 0.5, 0.8, 1]) {
          put(p, [itemOf(p, x, okCfg(x), where, { amountBy: 'user', size: 'area', areaM2: free * share })]);
          const pr = D.prediction(p); n++;
          if (!pr) { bad.push(`${x.name} ${share}: ${D.planProblem(p)}`); continue; }
          if (!(pr.predicted > 0) || pr.predicted > pr.measured + 0.15 || pr.bands.some(b => b.items[0].workingAlpha > b.items[0].alpha + 1e-12)) bad.push(`${x.name} ${where} ${share}: ${pr.predicted}`);
          last = pr.predicted;
        }
        put(p, [itemOf(p, x, okCfg(x), where, { amountBy: 'app' })]);
        const amt = D.autoAmount(p, D.treatmentItems(p)[0]);
        if (amt && amt.meets && amt.needed) {
          tried++;
          const raw = p.treatment.items[0]; put(p, [Object.assign({}, raw, amt.mode === 'units' ? { quantity: amt.quantity } : { size: 'area', areaM2: amt.areaM2 }, { amountBy: 'user' })]);
          const pr = D.prediction(p); if (pr && pr.predictedStatus === 'within') met++; else bad.push(`${x.name} ${where}: amount ${amt.areaM2} gives ${pr && pr.predicted}`);
        }
      }
    }
    check('Products, sizes and rooms: every plan that fits has a sound prediction', !bad.length, `${n} plans · ${bad.slice(0, 3).join('; ')}`);
    check('Every amount the app says reaches the target does, in the prediction shown', tried > 20 && met === tried, `${met} of ${tried}`);
  }
  {
    // The amount and its explanation agree across the app: the plan, the screen, the report.
    const p = project({ L: 6, W: 5, H: 3 }, [2.0, 2.0, 1.9, 1.8, 1.6, 1.4], TG), x = ceilOnes.find(q => { const v = CAT.getOctaveAbsorption(okCfg(q), B).values; return v[1000] > 0.75 && (SOL.ofProduct(q.id) || {}).category !== 'clouds'; }) || ceilOnes[0];
    const free = AM.services.surfaces.coveredBy(p.room, 'Ceiling').freeM2;
    put(p, [itemOf(p, x, okCfg(x), 'Ceiling', { amountBy: 'user', size: 'area', areaM2: Math.floor(free * 9.5) / 10 })]);
    const pr = D.prediction(p), h = pr.headline, k = h.items[0], W = AM.workflow;
    check('A mostly covered ceiling in the app: reduced, with the reason', k.reduced && pr.checks.some(c => c.id === 'ceiling-mostly-covered'), `α ${k.alpha} works at ${k.workingAlpha.toFixed(3)}`);
    const text = v => { const d = document.createElement('div'); d.innerHTML = v; return d.textContent.replace(/\s+/g, ' '); }, body = text(W.get('prediction').view({ project: p, state: S.state }).body);
    check('Predicted Result writes the working α and the same result', /Working α/.test(body) && body.includes(k.workingAlpha.toFixed(3).replace(/0+$/, '')) && body.includes(`${pr.predicted.toFixed(2)}`), body.slice(body.indexOf('Working α'), body.indexOf('Working α') + 170));
    const adds = k.areaM2 * (k.workingAlpha - (k.coveredAlpha || 0));
    check('… and the line adds up: area × (working α − what it covers), then 0.161 × V ÷ A', close(k.addedA, adds, 1e-9) && close(h.predicted, 0.161 * 90 / (h.existingA + adds), 1e-9));
  }
  const bad = results.filter(r => !r.ok).length;
  document.title = `${results.length - bad}/${results.length} passed`; document.getElementById('pp-status').textContent = document.title;
  return results;
})().catch(e => { document.title = `0/1 passed: ${e.message}`; document.getElementById('pp-status').textContent = `FAIL ${e.stack}`; document.getElementById('pp-out').insertAdjacentHTML('beforeend', `<li>FAIL ${String(e.stack).slice(0, 600)}</li>`); });
