/* Checks of the application's acoustic calculations against values worked out by hand (tests/calculations.html).
   Results are listed on the page and in window.TEST_RESULTS. Every expected value below is written out with its
   arithmetic, so it does not come from the code under test. */
(function () {
  'use strict';
  const A = AM.acoustics, P = AM.services.prediction, CAT = AM.services.catalog, TGT = AM.services.target, B = AM.demo.BANDS;
  const results = window.TEST_RESULTS = [];
  const check = (name, ok, detail) => results.push({ name, ok: !!ok, detail });
  const close = (a, b, tol) => a != null && Math.abs(a - b) <= tol;

  // ---------- room geometry and units ----------
  {
    const g = A.geometry({ L: 9, W: 7, H: 3 });
    // V = 9 × 7 × 3 = 189 m³; floor = ceiling = 9 × 7 = 63 m²; walls = 2 × 3 × (9 + 7) = 96 m²; total 222 m²
    check('Geometry 9 × 7 × 3 m: V 189 m³, floor and ceiling 63 m², walls 96 m², total 222 m²', g && g.V === 189 && g.floor === 63 && g.ceiling === 63 && g.walls === 96 && g.total === 222, JSON.stringify(g));
    check('Geometry needs three positive dimensions', A.geometry({ L: 9, W: 0, H: 3 }) === null && A.geometry({ L: 9, W: 7 }) === null, 'zero or missing dimension → null');
  }

  // ---------- Sabine: RT60 = 0.161 · V / A ----------
  {
    // 0.161 × 189 = 30.429 m³·s/m; A = 30.429 / 0.7 = 43.47 m² Sabine; back: 30.429 / 43.47 = 0.7 s
    const a = A.absorptionFromRT(189, 0.7), t = A.rtFromAbsorption(189, 43.47);
    check('Sabine constant 0.161 s/m (metric)', A.SABINE === 0.161, A.SABINE);
    check('Absorption from RT60: 0.161 × 189 m³ ÷ 0.70 s = 43.47 m²', close(a, 43.47, 1e-9), a);
    check('RT60 from absorption: 0.161 × 189 m³ ÷ 43.47 m² = 0.700 s', close(t, 0.7, 1e-9), t);
  }

  // ---------- treatment prediction (simplified Sabine) ----------
  {
    const bands = [{ f: 500, rt60: 0.8 }, { f: 1000, rt60: 0.7 }, { f: 2000, rt60: null }];
    // one item, 14.88 m² with α(1 kHz) 0.37: ΔA = 14.88 × 0.37 = 5.5056 m²; A = 43.47 + 5.5056 = 48.9756 m²;
    // RT60 = 30.429 / 48.9756 = 0.62130 s
    const one = P.predict({ V: 189, bands, treatment: { items: [{ areaM2: 14.88, alpha: { 500: 0.6, 1000: 0.37, 2000: 0.9 } }] }, referenceBand: 1000 });
    const h = one.headline;
    check('Prediction, one product: A0 43.47 m², ΔA 5.5056 m², A 48.9756 m², RT60 0.6213 s at 1 kHz', close(h.existingA, 43.47, 1e-9) && close(h.addedA, 5.5056, 1e-9) && close(h.totalA, 48.9756, 1e-9) && close(h.predicted, 0.621309, 1e-5),
      `A0 ${h.existingA}, ΔA ${h.addedA}, A ${h.totalA}, RT60 ${h.predicted}`);
    // two items at 1 kHz: 10 m² × 0.5 + 5 m² × 0.8 = 5 + 4 = 9 m²; A = 52.47 m²; RT60 = 30.429 / 52.47 = 0.579931 s
    const two = P.predict({ V: 189, bands, treatment: { items: [{ areaM2: 10, alpha: { 1000: 0.5 } }, { areaM2: 5, alpha: { 1000: 0.8 } }] }, referenceBand: 1000 });
    check('Prediction, two products add their own area × α: ΔA 5 + 4 = 9 m², RT60 0.5799 s', close(two.headline.addedA, 9, 1e-12) && close(two.headline.items[0].addedA, 5, 1e-12) && close(two.headline.items[1].addedA, 4, 1e-12) && close(two.headline.predicted, 0.579931, 1e-5),
      `${two.headline.items.map(x => x.addedA).join(' + ')} = ${two.headline.addedA} m², RT60 ${two.headline.predicted}`);
    const r500 = two.bands.find(b => b.f === 500), r2k = one.bands.find(b => b.f === 2000);
    check('No prediction without a tested α (any product) or without a measured value in that band', r500.predicted === null && r500.missingAlpha === true && r2k.predicted === null && r2k.missingAlpha === false,
      `500 Hz: missing α → ${r500.predicted}; 2000 Hz: not measured → ${r2k.predicted}`);
    // A target of 0.56 s needs 30.429 / 0.56 − 43.47 = 54.3375 − 43.47 = 10.8675 m² more; with α 0.75: 14.49 m²
    const need = P.absorptionNeeded(189, 0.7, 0.56), area = P.areaFor({ V: 189, bands, alpha: { 1000: 0.75 }, referenceBand: 1000, targetRT: 0.56 });
    check('Absorption needed 0.70 → 0.56 s in 189 m³: 10.8675 m²; with α 0.75: 14.49 m²', close(need, 10.8675, 1e-9) && close(area, 14.49, 1e-9), `${need} m², ${area} m²`);
    check('No absorption needed when the room is already at or below the target', P.absorptionNeeded(189, 0.5, 0.56) === 0, P.absorptionNeeded(189, 0.5, 0.56));

    // The amount for the AVERAGE (all six bands). Every band 0.70 s and α 0.75 in every band: each band, and so the
    // average, reaches 0.56 s at the same 14.49 m² as above.
    const all = v => Object.fromEntries(AM.demo.BANDS.map(f => [f, v]));
    const flat = AM.demo.BANDS.map(f => ({ f, rt60: 0.7 }));
    const even = P.areaForAverage({ V: 189, bands: flat, item: { alpha: all(0.75) }, targetRT: 0.56 });
    check('Amount for the average target, every band 0.70 s and α 0.75 everywhere: 30.429 / 0.56 − 43.47 = 10.8675 m² of absorption = 14.49 m² of product (to 0.0001 m²)', close(even, 14.49, 1e-4), `${even} m²`);
    // Bands 0.9 / 0.8 / 0.75 / 0.7 / 0.65 / 0.6 s (average 0.7333 s), α 0.75 everywhere, target 0.56 s. At the area found,
    // the six predicted values, each 30.429 / (30.429 / RT + 0.75 × area), average 0.56 s.
    const rts = [0.9, 0.8, 0.75, 0.7, 0.65, 0.6], uneven = AM.demo.BANDS.map((f, i) => ({ f, rt60: rts[i] }));
    const x = P.areaForAverage({ V: 189, bands: uneven, item: { alpha: all(0.75) }, targetRT: 0.56 });
    const byHand = rts.map(rt => 30.429 / (30.429 / rt + 0.75 * x)).reduce((s, v) => s + v, 0) / 6;
    const lessHand = rts.map(rt => 30.429 / (30.429 / rt + 0.75 * (x - 0.01))).reduce((s, v) => s + v, 0) / 6;
    check('Amount for the average target, bands 0.90 … 0.60 s: at the area found the six predicted values (worked out here) average 0.56 s, and 0.01 m² less stays above', close(byHand, 0.56, 1e-4) && lessHand > 0.56,
      `${x.toFixed(4)} m² → ${byHand.toFixed(5)} s; 0.01 m² less → ${lessHand.toFixed(5)} s`);
    const none = P.areaForAverage({ V: 189, bands: uneven, item: { alpha: all(0.75) }, targetRT: 0.8 });
    const gap = P.areaForAverage({ V: 189, bands: uneven, item: { alpha: Object.assign(all(0.75), { 125: null }) }, targetRT: 0.56 });
    check('Amount for the average: 0 when the average is already at or below the target; none (null) when a band has no tested α, so no average can be predicted',
      none === 0 && gap === null, `target above the average: ${none}; α missing at 125 Hz: ${gap}`);
    // A product that absorbs LESS than the finish it covers at 125 Hz (α 0.05 over 0.30) and more elsewhere (0.90 over
    // 0.10): 125 Hz rings longer as area is added, so the average falls to a lowest point and rises again. Every band
    // 0.70 s, A0 = 43.47 m²: average(x) = (30.429 / (43.47 − 0.25 x) + 5 × 30.429 / (43.47 + 0.8 x)) ÷ 6, defined while
    // 0.30 x ≤ 43.47. Scanned here every 0.001 m²: the first area at or below 0.50 s, and the lowest average (0.45 s).
    const cov = Object.assign(all(0.10), { 125: 0.30 }), item = { alpha: Object.assign(all(0.90), { 125: 0.05 }), coveredAlpha: cov };
    const avgX = x => (0.30 * x > 43.47 ? Infinity : (30.429 / (43.47 - 0.25 * x) + 5 * 30.429 / (43.47 + 0.8 * x)) / 6);
    let first = null, lowest = Infinity;
    for (let i = 0; i <= 144900; i++) { const v = avgX(i / 1000); if (first === null && v <= 0.5) first = i / 1000; if (v < lowest) lowest = v; }
    const dip = P.areaForAverage({ V: 189, bands: flat, item, targetRT: 0.5 }), never = P.areaForAverage({ V: 189, bands: flat, item, targetRT: 0.4 });
    check(`Amount for the average when one band rises with area: the first area reaching 0.50 s (${first} m² by a scan here); none for 0.40 s, below the lowest average there is (${lowest.toFixed(3)} s)`,
      dip != null && Math.abs(dip - first) < 0.002 && avgX(dip) <= 0.5 + 1e-9 && avgX(dip - 0.01) > 0.5 && never === null && lowest > 0.4,
      `${dip} m² (scan ${first} m²); for 0.40 s: ${never}`);
  }

  // ---------- octave-band absorption from one-third-octave product data ----------
  {
    const configs = CAT.getProducts().flatMap(p => CAT.getAcousticConfigurations(p.id));
    const c = configs.find(x => CAT.getOctaveAbsorption(x.id, B).missing.length === 0);
    const fr = Object.fromEntries(CAT.getFrequencyResponse(c.id).map(x => [x.f, x.alpha]));
    const o = CAT.getOctaveAbsorption(c.id, B);
    const expect = f => { const [a, b, d] = o.thirds[f].map(x => fr[x]); return Math.min(1, Math.round(((a + b + d) / 3) * 100 + 1e-9) / 100); };
    check('Octave bands from the source\'s one-third-octave bands: 1 kHz = 800 + 1000 + 1250 Hz, 125 Hz = 100 + 125 + 160 Hz, 4 kHz = 3150 + 4000 + 5000 Hz',
      o.thirds[1000].join() === '800,1000,1250' && o.thirds[125].join() === '100,125,160' && o.thirds[4000].join() === '3150,4000,5000', JSON.stringify(o.thirds));
    check('Octave α = mean of its three one-third-octave values (to 0.01)', B.every(f => o.values[f] === expect(f)),
      `${c.label}: ${B.map(f => `${f}: (${o.thirds[f].map(x => fr[x]).join(' + ')}) / 3 → ${o.values[f]}`).join(' · ')}`);
    // e.g. thirds 1.04, 1.12, 1.08 → mean 1.08 → used as 1.00
    const over = configs.find(x => B.some(f => { const t = CAT.getOctaveAbsorption(x.id, [f]); return t.capped.length; }));
    const allMax = Math.max(...configs.flatMap(x => Object.values(CAT.getOctaveAbsorption(x.id, B).values).filter(v => v != null)));
    const ov = over && CAT.getOctaveAbsorption(over.id, B), fo = over && Object.fromEntries(CAT.getFrequencyResponse(over.id).map(x => [x.f, x.alpha]));
    check('Octave α is never above 1.00, also where the tested one-third-octave values are', allMax <= 1 && !!over && ov.capped.every(f => ov.values[f] === 1),
      over ? `largest octave α over all ${configs.length} configurations: ${allMax}; e.g. ${over.label}: ${ov.capped.map(f => `${f} Hz (${ov.thirds[f].map(x => fo[x]).join(', ')}) → ${ov.values[f]}`).join(' · ')}` : 'no configuration above 1.00 found');
    const gap = configs.find(x => { const t = CAT.getOctaveAbsorption(x.id, B); return t.missing.length; });
    check('An octave without all three one-third-octave values gets no α (nothing is assumed)', !gap || CAT.getOctaveAbsorption(gap.id, B).missing.every(f => CAT.getOctaveAbsorption(gap.id, B).values[f] === null && o.thirds[f].some(x => CAT.getFrequencyResponse(gap.id).find(y => y.f === x).alpha == null)),
      gap ? `${gap.label}: missing ${CAT.getOctaveAbsorption(gap.id, B).missing.join(', ')} Hz` : 'every configuration complete');
  }

  // ---------- the prediction in the app uses the octave-band α ----------
  {
    const product = CAT.getProducts().find(p => p.size.options.some(o => o.areaM2 > 0) && CAT.getAcousticConfigurations(p.id).some(c => !CAT.getOctaveAbsorption(c.id, B).missing.length));
    const cfg = CAT.getAcousticConfigurations(product.id).find(c => !CAT.getOctaveAbsorption(c.id, B).missing.length);
    const sizeIndex = product.size.options.findIndex(o => o.areaM2 > 0), size = product.size.options[sizeIndex];
    const rts = { 125: 0.9, 250: 0.8, 500: 0.75, 1000: 0.7, 2000: 0.65, 4000: 0.6 };
    const p = {
      id: 'calc', room: { L: 9, W: 7, H: 3 }, completed: [], review: [],
      processing: { result: { valid: true, referenceBand: 1000, headline: { f: 1000, rt60: 0.7 }, bands: B.map(f => ({ f, rt60: rts[f], path: 'T30', quality: 'Good' })) } }, // as a processed band (path, quality)
      treatment: { items: [{ id: 'i1', productId: product.id, configurationId: cfg.id, size: String(sizeIndex), quantity: 5, placement: 'Walls' }], active: 'i1' },
    };
    const pred = AM.derive.prediction(p), alpha = CAT.getOctaveAbsorption(cfg.id, [1000]).values[1000], area = 5 * size.areaM2;
    // RT60 = 0.161 × 189 / (0.161 × 189 / 0.7 + 5 panels × panel area × (octave α at 1 kHz − the room's mean α)). The
    // room's surfaces are not described, so the finish the panels cover absorbs as the room does on average: A0 / S,
    // with S = 222 m² (9 × 7 × 3 m).
    const expected = 30.429 / (43.47 + area * (alpha - 43.47 / 222));
    check('App prediction: 5 panels × panel area × (octave-band α(1 kHz) − the room\'s mean α A0/S, the covered finish not being described), then 0.161 · V / (A0 + ΔA)', pred && close(pred.headline.predicted, expected, 1e-9) && pred.items[0].alpha[1000] === alpha,
      pred ? `${product.name}, ${cfg.label}: 5 × ${size.areaM2} m² × (${alpha} − ${(43.47 / 222).toFixed(4)}) = ${(area * (alpha - 43.47 / 222)).toFixed(4)} m² → ${pred.headline.predicted.toFixed(4)} s (expected ${expected.toFixed(4)} s)` : 'no prediction');
    // The room-wide values. This room has no type yet, so it is judged in the middle bands, 500 Hz–2 kHz (the default
    // policy, AM.services.evaluation): measured (0.75 + 0.7 + 0.65) ÷ 3 = 0.7 s; predicted, the mean of those three bands,
    // each 30.429 / (30.429 / RT + area × α at that band), with the configuration's own α per band. Over all six bands
    // (the figure the report form stores): measured 4.4 ÷ 6 = 0.73333 s, predicted the mean of the six.
    const al = CAT.getOctaveAbsorption(cfg.id, B).values, one = f => 30.429 / (30.429 / rts[f] + area * (al[f] - 30.429 / rts[f] / 222));
    const predHand = [500, 1000, 2000].map(one).reduce((s, v) => s + v, 0) / 3, predAll = B.map(one).reduce((s, v) => s + v, 0) / 6;
    check('App prediction, room-wide: in the bands the room is judged in (500 Hz–2 kHz, no room type yet), measured 2.1 ÷ 3 = 0.7 s and the predicted average the mean of the three bands worked out here; over all six bands 4.4 ÷ 6 = 0.7333 s measured and the mean of the six predicted',
      pred && pred.policy.id === 'default' && close(pred.measured, 2.1 / 3, 1e-12) && close(pred.predicted, predHand, 1e-9) && pred.average.n === 3
        && close(AM.derive.averageRT60(p).value, 4.4 / 6, 1e-12) && pred.allBands && close(pred.allBands.value, predAll, 1e-9),
      pred ? `measured ${pred.measured.toFixed(5)} s; predicted ${pred.predicted.toFixed(5)} s (by hand ${predHand.toFixed(5)} s); all bands ${pred.allBands && pred.allBands.value.toFixed(5)} s (by hand ${predAll.toFixed(5)} s)` : 'no prediction');
  }

  // ---------- RT60 targets: only from verified criteria (js/data/targets.js, docs/TARGET-CRITERIA.md) ----------
  // Changed 2026-10-19 (standards-based targets): the ANSI/ASA S12.60-2010 classroom limit is no longer applied (that
  // edition is superseded and the current one could not be read), occupancy no longer converts the target to an empty
  // room (the absorption per person was not verified), and DIN 18041 group B gives only an absorption, so a private office
  // follows NBC 2016's upper limit instead of an RT60 derived from A/V with an invented design value.
  {
    const IND = { 'Music room': 'Education and training facilities', 'Lecture hall': 'Education and training facilities', Classroom: 'Education and training facilities',
      'Sports hall': 'Education and training facilities', 'Conference room': 'Corporate offices and meeting rooms', 'Private office': 'Corporate offices and meeting rooms',
      'Control room': 'Recording and music studios', Restaurant: 'Hospitality and restaurants', 'Living room': 'Residential spaces', 'Place of worship': 'Auditoriums and performance spaces' };
    const room = (type, use, L, W, H, extra) => Object.assign({ industry: IND[type], type, use, L, W, H }, extra || {});
    const rec = r => TGT.recommend(r);
    // A1 music, 200 m³: 0.45 × lg 200 + 0.07 = 0.45 × 2.30103 + 0.07 = 1.10546 s; 0.8–1.2 × → 0.88–1.33
    const a1 = rec(room('Music room', 'Music rehearsal and performance', 10, 5, 4));
    check('DIN 18041 A1 (music), 200 m³: 0.45·lg V + 0.07 = 1.11 s, range 0.88–1.33 s', a1.preferred === 1.11 && a1.min === 0.88 && a1.max === 1.33, `${a1.preferred} (${a1.min}–${a1.max})`);
    // A2 speech, 600 m³: 0.37 × lg 600 − 0.14 = 0.37 × 2.77815 − 0.14 = 0.88792 s
    const a2 = rec(room('Lecture hall', 'Lectures and presentations', 12, 10, 5));
    check('DIN 18041 A2 (speech), 600 m³: 0.37·lg V − 0.14 = 0.89 s', a2.preferred === 0.89 && a2.min === 0.71 && a2.max === 1.07, `${a2.preferred} (${a2.min}–${a2.max})`);
    // A3 teaching, 189 m³: 0.32 × lg 189 − 0.17 = 0.32 × 2.27646 − 0.17 = 0.55847 s; 0.8 × = 0.44678 → 0.45; 1.2 × = 0.67016 → 0.67
    const a3 = rec(room('Classroom', 'Teaching', 9, 7, 3));
    check('DIN 18041 A3 (teaching), 189 m³: 0.32·lg V − 0.17 = 0.56 s, range 0.45–0.67 s (no limit from another standard narrows it)', a3.preferred === 0.56 && a3.min === 0.45 && a3.max === 0.67 && a3.sources.length === 1, `${a3.preferred} (${a3.min}–${a3.max}); ${a3.sources.map(x => x.short).join(', ')}`);
    // A4 inclusive / video conference, 180 m³: 0.26 × lg 180 − 0.14 = 0.26 × 2.25527 − 0.14 = 0.44637 s → 0.45 (0.36–0.54).
    // The occupancy is recorded but does not change it: the target is the standard's own, for the room in use.
    const a4 = rec(room('Conference room', 'Video calls and hybrid meetings', 10, 6, 3, { occupancy: 12 })), a4b = rec(room('Conference room', 'Video calls and hybrid meetings', 10, 6, 3));
    check('DIN 18041 A4, 180 m³: 0.26·lg V − 0.14 = 0.45 s (0.36–0.54 s), the same with 12 people entered: occupancy is never converted', a4.preferred === 0.45 && a4.min === 0.36 && a4.max === 0.54 && JSON.stringify([a4.preferred, a4.min, a4.max]) === JSON.stringify([a4b.preferred, a4b.min, a4b.max]) && /80 %/.test(a4.condition),
      `${a4.preferred} (${a4.min}–${a4.max}); without people ${a4b.preferred}; condition: ${a4.condition}`);
    // A5 sport, 5000 m³: 0.75 × lg 5000 − 1.00 = 0.75 × 3.69897 − 1 = 1.77423 s; 18 000 m³ (above 10 000): 2.0 s; 40 000 m³: outside
    const a5 = rec(room('Sports hall', 'Sport and exercise', 25, 20, 10)), a5b = rec(room('Sports hall', 'Sport and exercise', 50, 30, 12)), a5c = TGT.availability(room('Sports hall', 'Sport and exercise', 100, 40, 10));
    check('DIN 18041 A5 (sport): 5000 m³ → 1.77 s; 18 000 m³ → 2.0 s; 40 000 m³ → no target (beyond the standard\'s sports halls)', a5.preferred === 1.77 && a5b.preferred === 2 && a5c.status === 'outside', `${a5.preferred} s, ${a5b.preferred} s, ${a5c.status}`);
    // NBC 2016 clause 8.3.2.1: small private offices ≤ 0.75 s at 500 Hz: an upper limit only (no preferred value, no lower limit)
    const off = rec(room('Private office', 'Focused desk work', 5, 4, 3));
    check('Private office, desk work: NBC 2016 8.3.2.1, at most 0.75 s at 500 Hz, an upper limit only', off.form === 'max' && off.max === 0.75 && off.preferred === null && off.min === null && off.criterionId === 'nbc2016-small-office', `${off.form} ${off.max} s; preferred ${off.preferred}`);
    // EBU Tech 3276: Tm = 0.25 × (105 / 100)^(1/3) = 0.25 × 1.01640 = 0.25410 s → 0.25 (0.20–0.30); 22.5 m³: 0.152 s < 0.2 s → not from this formula
    const ebu = rec(room('Control room', 'Mixing and critical listening', 7, 5, 3)), ebuSmall = TGT.availability(room('Control room', 'Mixing and critical listening', 3, 3, 2.5));
    // Changed 2026-10-20: §2.3 requires the room's MEASURED Tm between 0.2 and 0.4 s; the formula is only the guide.
    check('EBU Tech 3276, 105 m³: guide Tm = 0.25·(V/100)^⅓ = 0.25 s; the measured Tm has to lie between 0.20 and 0.40 s; 22.5 m³ gives a guide of 0.152 s, outside 0.2–0.4 s: nothing clamped, BB93 instead, at most 0.50 s', ebu.preferred === 0.25 && ebu.min === 0.2 && ebu.max === 0.4 && ebuSmall.status === 'ok' && ebuSmall.criterion.id === 'bb93-control' && ebuSmall.target.form === 'max' && ebuSmall.target.max === 0.5,
      `${ebu.preferred} (${ebu.min}–${ebu.max}); small room ${ebuSmall.status}`);
    // Outside a formula's volume range: never the value at the nearest limit. A3: 3 × 3 × 2.7 = 24.3 m³ < 30 m³: since
    // 16 December 2026 the City of Gothenburg's limit for school rooms below 25 m³ (RA-1897, row 6d), at most 0.40 s.
    const tiny = TGT.availability(room('Classroom', 'Teaching', 3, 3, 2.7)), big4 = TGT.availability(room('Classroom', 'Inclusive teaching', 12, 10, 4.5));
    check('Outside the formula\'s volume range the formula gives nothing: A3 at 24.3 m³ → Gothenburg\'s 0.40 s limit; A4 at 540 m³ → no target (A4 is not for rooms over 500 m³)', tiny.status === 'ok' && tiny.criterion.id === 'gbg-school-6d' && tiny.target.max === 0.4 && tiny.target.preferred === null && big4.status === 'outside' && !big4.target, `${tiny.status}; ${big4.status}`);
    // No verified criterion: no target at all.
    const rest = TGT.availability(room('Restaurant', 'Dining and socialising', 15, 10, 3)), worship = TGT.availability(room('Place of worship', 'Spoken services', 15, 10, 5));
    check('No verified criterion, no target: a restaurant (DIN 18041 B3 gives only A/V) is incomplete, a place of worship unsupported', rest.status === 'incomplete' && worship.status === 'unsupported' && !TGT.recommend(room('Restaurant', 'Dining and socialising', 15, 10, 3)) && !TGT.recommend(room('Place of worship', 'Spoken services', 15, 10, 5)),
      `${rest.status}; ${worship.status}`);
    // Homes (14 December 2026), 5 × 4 × 2.7 = 54 m³: 0.255 + 0.0048 × 54 − 0.00002 × 2916 = 0.255 + 0.2592 − 0.05832 = 0.45588 s → 0.46.
    const home = TGT.recommend(room('Living room', 'Living and relaxing', 5, 4, 2.7));
    check('Living room, 54 m³: 0.255 + 0.0048·V − 0.00002·V² = 0.46 s, the average between 0.30 and 0.60 s', home && home.preferred === 0.46 && home.min === 0.3 && home.max === 0.6, home ? `${home.preferred} (${home.min}–${home.max})` : 'no target');
  }

  // ---------- measured against the target: compared at the displayed precision ----------
  {
    const t = { min: 0.6, max: 0.7 };
    check('Classification at 0.01 s: 0.704 s is within 0.60–0.70 s, 0.706 s is above, 0.594 s is below', A.classify(0.704, t) === 'within' && A.classify(0.706, t) === 'above' && A.classify(0.594, t) === 'below',
      `${A.classify(0.704, t)}, ${A.classify(0.706, t)}, ${A.classify(0.594, t)}`);
    // The verdict follows the digits shown (toFixed(2)), never x·100 rounded on its own: 0.245 s is shown "0.24 s", so it
    // is within 0.20–0.24 s; 0.105 s is shown "0.10 s", so it is below 0.11–0.20 s (x·100 rounding read 25 and 11).
    const w = A.classify(0.245, { min: 0.2, max: 0.24 }), b = A.classify(0.105, { min: 0.11, max: 0.2 });
    check('Classification uses the digits shown: 0.245 s ("0.24 s") is within 0.20–0.24 s; 0.105 s ("0.10 s") is below 0.11–0.20 s', w === 'within' && b === 'below' && (0.245).toFixed(2) === '0.24' && (0.105).toFixed(2) === '0.10', `${w}, ${b}`);
  }

  // ---------- a covered finish whose library absorption exceeds what the room measured ----------
  {
    // 6 × 5 × 3 m: V = 90 m³; measured 1.00 s at 125 Hz → A0 = 0.161 × 90 ÷ 1.00 = 14.49 m². The product (α 0.05) covers
    // walls whose library α is 0.29. 50 m²: covered absorption 50 × 0.29 = 14.5 m² > 14.49 m² → no prediction (before
    // the fix: A = 14.49 + 50 × (0.05 − 0.29) = 2.49 m² → 5.82 s; 66 m²: −1.35 m² → −10.7 s). 40 m²: 11.6 m² ≤ 14.49 m²,
    // A = 14.49 − 40 × 0.24 = 4.89 m² → 0.161 × 90 ÷ 4.89 = 2.9632 s, kept (the model's own answer).
    const run = area => P.predict({ V: 90, bands: [{ f: 125, rt60: 1.0 }, { f: 1000, rt60: 0.6 }], treatment: { items: [{ areaM2: area, alpha: { 125: 0.05, 1000: 0.9 }, coveredAlpha: { 125: 0.29, 1000: 0.05 } }] }, referenceBand: 1000 });
    const r50 = run(50), r66 = run(66), r40 = run(40), b = r => r.bands.find(x => x.f === 125);
    check('Prediction: where the covered finishes would absorb more than the room measured (50 or 66 m² at 0.29 against 14.49 m²), no value (never 5.82 s or −10.7 s), and a check says why',
      b(r50).predicted === null && b(r66).predicted === null && b(r50).coveredExceedsMeasured && r50.checks.some(c => c.id === 'covered-exceeds-measured' && /125 Hz/.test(c.text)) && r50.headline.predicted > 0,
      `50 m²: ${b(r50).predicted}; 66 m²: ${b(r66).predicted}; ${(r50.checks.find(c => c.id === 'covered-exceeds-measured') || {}).text}`);
    check('Prediction: 40 m² (11.6 m² covered of 14.49 m²) keeps its value, 0.161 × 90 ÷ 4.89 = 2.9632 s', close(b(r40).predicted, 2.963190, 1e-5) && !b(r40).coveredExceedsMeasured, b(r40).predicted);
  }

  // ---------- how a level relative to digital full scale (dBFS) is shown ----------
  {
    // −62.37 dBFS is 62.37 dB below full scale ("max"), shown to one decimal: 62.4.
    const f = AM.util.fmt.dbfs;
    check('A dBFS level is shown as dB below max, with the same value to one decimal',
      f(-62.37) === '62.4 dB below max' && f(-3.1) === '3.1 dB below max' && f(-110, 0) === '110 dB below max' && f(0) === '0.0 dB below max'
        && f(-0.04) === '0.0 dB below max' && f(0.5) === '0.5 dB above max' && f(null) === '—' && f(NaN) === '—',
      [f(-62.37), f(-3.1), f(-110, 0), f(0), f(-0.04), f(0.5), f(null)].join(' | '));
    check('A level is never shown as dBFS or as sound pressure (SPL)', !/dBFS|SPL/.test(f(-62.37) + f(-3.1)), f(-62.37));
  }

  // ---------- calculation audit, 20 October 2026 ----------
  {
    const EV = AM.services.evaluation, RA = AM.services.rt60Average, r2 = x => Math.round(x * 100) / 100;
    const proc = vals => ({ valid: true, bands: B.map((f, i) => ({ f, rt60: vals[i], t30: vals[i], path: vals[i] == null ? null : 'T30', quality: vals[i] == null ? 'Insufficient' : 'Good' })) });
    const judge = (t, pol, vals) => ({ v: EV.verdict(RA.ofBands(proc(vals), pol.primary), t, pol) });

    // 1. EBU Tech 3276 §2.3: Tm is the room's own measured mean (here 250 Hz–4 kHz), 0.2 s < Tm < 0.4 s. Only that mean is
    //    judged (16 December 2026): the standard's mask for each band around Tm is not checked.
    const ctl = { industry: 'Recording and music studios', type: 'Control room', use: 'Mixing and critical listening', L: 7, W: 5, H: 3 };
    const er = TGT.recommend(ctl), et = { preferred: er.preferred, min: er.min, max: er.max, form: er.form, source: 'recommended' }, ep = EV.policyFor(ctl, et);
    const flat = x => B.map(() => x);
    const f33 = judge(et, ep, flat(0.33));
    // 250 Hz 0.40, the rest 0.33: Tm = (0.40 + 4 × 0.33) ÷ 5 = 0.344 s, inside 0.2–0.4 s: the one long band does not decide.
    const b250 = judge(et, ep, [0.33, 0.40, 0.33, 0.33, 0.33, 0.33]), f45 = judge(et, ep, flat(0.45)), f20 = judge(et, ep, flat(0.20)), f39 = judge(et, ep, flat(0.39)), f40 = judge(et, ep, flat(0.40));
    check('EBU judged on the room\'s own average, 250 Hz–4 kHz: flat 0.33 s in a 105 m³ room (guide 0.25 s) meets it; so does 250 Hz at 0.40 s with an average of 0.344 s (one band alone never fails a room)',
      f33.v.status === 'within' && Math.abs(f33.v.value - 0.33) < 1e-12 && b250.v.status === 'within' && Math.abs(b250.v.value - 0.344) < 1e-12, `${f33.v.status}; ${b250.v.status} at ${b250.v.value}`);
    check('EBU: the average has to lie inside 0.2–0.4 s, not on the limits: 0.45 s, 0.40 s and 0.20 s do not meet it, 0.39 s does',
      f45.v.status === 'above' && f40.v.status === 'above' && f20.v.status === 'below' && f39.v.status === 'within', `0.45: ${f45.v.status}; 0.40: ${f40.v.status}; 0.20: ${f20.v.status}; 0.39: ${f39.v.status}`);

    // 2. No band limits anywhere: no rule and no band row carries one, so nothing but the average can decide.
    const carries = Object.values(EV.POLICIES).filter(q => ['edge', 'caps', 'floors', 'mask', 'judged', 'relative', 'capped', 'secondary'].some(k => k in q)).map(q => q.id);
    check('No rule carries a limit for a single band, and no band row has a limit or a status: only the average is judged',
      !carries.length && !EV.limits && EV.bandRows(Object.fromEntries(B.map(f => [f, 0.5])), ep).every(r => !('max' in r) && !('min' in r) && !('status' in r)), carries.join(', ') || `${Object.keys(EV.POLICIES).length} rules`);

    // 3. Eyring next to Sabine when the treated room is very absorbent. V 180 m³, S 216 m², measured 0.9 s:
    //    A0 = 0.161 × 180 ÷ 0.9 = 32.2 m²; 40 m² of α 0.9 adds 36 m² → Sabine 28.98 ÷ 68.2 = 0.42493 s.
    //    Eyring, calibrated to the same measurement: ᾱ0 = 1 − e^(−32.2/216) = 0.138495; ᾱ = 0.138495 + 36/216 = 0.305161;
    //    RT60 = 28.98 ÷ (−216 × ln(1 − 0.305161)) = 28.98 ÷ (216 × 0.364076) = 28.98 ÷ 78.6404 = 0.368513 s.
    //    (The covered finish is given as α 0, so ΔA is the product's own 36 m²; an unknown finish would take the room's mean.)
    const ey = P.predict({ V: 180, S: 216, bands: [{ f: 1000, rt60: 0.9 }], treatment: { items: [{ areaM2: 40, alpha: { 1000: 0.9 }, coveredAlpha: { 1000: 0 } }] }, referenceBand: 1000 });
    const eyc = ey.checks.find(x => x.id === 'high-absorption');
    check('Very absorbent after treatment (mean α 0.316): Sabine 0.4249 s is kept, and the check gives Eyring\'s value calibrated to the same measurement, 0.3685 s (13 % shorter)',
      close(ey.headline.predicted, 0.424927, 1e-5) && close(ey.headline.eyring, 0.368513, 1e-5) && eyc && /0\.42 s/.test(eyc.text) && /0\.37 s/.test(eyc.text) && /13 % shorter/.test(eyc.text), eyc ? eyc.text : 'no check');

    // 4. The amount for the target meets the target as the verdict judges it: the average of 250 Hz–2 kHz. Meeting room
    //    9 × 7 × 3 m (189 m³, DIN 18041 A3): T_soll = 0.32 × lg 189 − 0.17 = 0.558474 s, range 0.45–0.67 s. Each band at area
    //    x is 30.429 ÷ (A0 + x × (α − A0 ÷ 222)), A0 = 30.429 ÷ RT, with the product's octave α: the room's surfaces are not
    //    described, so the finish covered absorbs as the room does on average.
    const prod = CAT.getProducts().find(q => q.size.options.some(o => o.areaM2 > 0) && CAT.getAcousticConfigurations(q.id).some(c => !CAT.getOctaveAbsorption(c.id, B).missing.length && B.every(f => CAT.getOctaveAbsorption(c.id, B).values[f] > 0.2)));
    const cfg = CAT.getAcousticConfigurations(prod.id).find(c => !CAT.getOctaveAbsorption(c.id, B).missing.length && B.every(f => CAT.getOctaveAbsorption(c.id, B).values[f] > 0.2));
    const al = CAT.getOctaveAbsorption(cfg.id, B).values, si = prod.size.options.findIndex(o => o.areaM2 > 0);
    const meet = { industry: 'Corporate offices and meeting rooms', type: 'Meeting room', use: 'Meetings and presentations', L: 9, W: 7, H: 3 };
    const mr = TGT.recommend(meet), mt = { preferred: mr.preferred, min: mr.min, max: mr.max, form: mr.form, source: 'recommended', basis: '', tsoll: mr.tsoll };
    const proj = rts => ({ id: 'amount', room: meet, target: mt, completed: [], review: [],
      processing: { result: { valid: true, referenceBand: 1000, headline: { f: 1000, rt60: rts[3] }, bands: B.map((f, i) => ({ f, rt60: rts[i], path: 'T30', quality: 'Good' })) } },
      treatment: { items: [{ id: 'i1', productId: prod.id, configurationId: cfg.id, size: String(si), quantity: 1, placement: 'Walls', mode: 'area', areaM2: 1 }], active: 'i1' } });
    const bandAt = (rt, a, x) => { const a0 = 30.429 / rt; return 30.429 / (a0 + x * (a - a0 / 222)); };
    const avgOf = (rts, x) => [250, 500, 1000, 2000].reduce((t, f) => t + bandAt(rts[B.indexOf(f)], al[f], x), 0) / 4;
    const within = (rts, x) => { const v = r2(avgOf(rts, x)); return v >= 0.45 && v <= 0.67; };
    const even = [0.95, 0.95, 0.95, 0.95, 0.9, 0.85], g1 = AM.derive.treatmentForTarget(proj(even));
    // The amount is the one that brings the 250 Hz–2 kHz average to the preferred 0.56 s (the aim). The product is sold in
    // panels, so it is the least whole number of panels that does: the average at that many is 0.56 s or less, at one
    // fewer above it.
    const avgAt = x => avgOf(even, x);
    const panel = prod.size.options[si].areaM2;
    check('Amount for the target: the least whole number of panels that brings the 250 Hz–2 kHz average to the preferred 0.56 s (one fewer leaves it above, worked out here)',
      mr.min === 0.45 && mr.max === 0.67 && g1 && g1.meets && close(g1.areaM2, g1.units * panel, 1e-9) && within(even, g1.areaM2) && avgAt(g1.areaM2) <= 0.56 + 1e-9 && avgAt((g1.units - 1) * panel) > 0.56,
      g1 ? `${g1.units} panels, ${g1.areaM2.toFixed(2)} m² of ${prod.name}, ${cfg.label}: ${B.map((f, i) => bandAt(even[i], al[f], g1.areaM2).toFixed(3)).join(', ')} s; average ${avgAt(g1.areaM2).toFixed(4)} s, at ${g1.units - 1} panels ${avgAt((g1.units - 1) * panel).toFixed(4)} s` : 'none');
    // Automatic treatment (20 October 2026). The app sets the amounts of its products (amountBy 'app') together
    // (AM.derive.autoPlan): the average within the target, then the least material; never more than the free
    // surface (here the walls, 2 × (9 + 7) × 3 = 96 m², no openings recorded). Worked out here by trying every amount.
    {
      const app = rts => { const q = proj(rts); q.treatment.items[0].amountBy = 'app'; return q; };
      const pe = app(even), it = AM.derive.treatmentItems(pe)[0], per = it.size.areaM2, amt = AM.derive.autoAmount(pe, it);
      // With the safety margin: the least that keeps the average 5 % under its upper limit, when that costs at most a quarter
      // more panels (or one); else 2.5 %; else the least that meets the target at all.
      const spare = (q, m) => within(even, q * per) && (!m || avgAt(q * per) <= 0.67 * (1 - m) + 1e-9); // the margin is on the unrounded average; none asked: the target as shown
      const first = m => Array.from({ length: Math.floor(96 / per) + 1 }, (_, q) => q).find(q => spare(q, m)), bare = first(0), ok = q => q != null && q * per <= Math.max(1.25 * bare * per, bare * per + Math.max(1, per)) + 1e-9;
      const least = ok(first(0.05)) ? first(0.05) : ok(first(0.025)) ? first(0.025) : bare;
      check('Automatic amount, one product: the least whole number of panels that brings the average inside the target with a safety margin (tried here panel by panel), as the app\'s',
        amt && amt.needed && amt.mode === 'units' && amt.quantity === least && amt.quantity >= bare && !amt.capped && AM.derive.isAutoAmount(pe, it) && !AM.derive.isAutoAmount(proj(even), AM.derive.treatmentItems(proj(even))[0]),
        amt ? `${amt.quantity} panels (${amt.areaM2.toFixed(2)} m²); tried here: ${least} (${bare} at the very least)` : 'none');
      // A very reverberant room (4 s) and only Wall 1 (9 × 3 = 27 m²) to put it on: more is better all the way, so the app
      // fills the wall (whole panels) and says so.
      const loud = app([4, 4, 4, 4, 4, 4]); loud.treatment.items[0].placement = 'Wall 1';
      const al2 = AM.derive.autoAmount(loud, AM.derive.treatmentItems(loud)[0]);
      check('Automatic amount when the room needs more than fits where it goes: all of Wall 1 (27 m²) in whole panels, and said so (capped)',
        al2 && al2.capped && al2.availableM2 === 27 && al2.quantity === Math.floor(27 / per + 1e-9), al2 ? `${al2.quantity} panels, ${al2.areaM2.toFixed(2)} of ${al2.availableM2} m²` : 'none');
      // What the screens may promise for the app's amount (meets): the even room's average is within the target at the app's amount
      // (worked out here); the 4 s room capped on Wall 1 is not, so the app's amount there is never said to reach the target.
      check('The app\'s amount says whether it meets the target: yes for the even room (average within, worked out here), no for the 4 s room capped on Wall 1 (average still above, worked out here)',
        amt.meets === true && within(even, amt.areaM2) && al2.meets === false && !within([4, 4, 4, 4, 4, 4], al2.areaM2), `even: meets ${amt.meets}; capped: meets ${al2.meets}`);
      // Two products set by the app together are never worse than either one alone at its own best amount.
      const second = CAT.getProducts().find(q => q.id !== prod.id && q.size.options.some(o => o.areaM2 > 0) && CAT.getAcousticConfigurations(q.id).some(c => !CAT.getOctaveAbsorption(c.id, B).missing.length));
      const cfg2 = CAT.getAcousticConfigurations(second.id).find(c => !CAT.getOctaveAbsorption(c.id, B).missing.length);
      const boom = [1.6, 1.0, 0.85, 0.8, 0.75, 0.7];
      const two = (by1, by2) => { const q = proj(boom); q.treatment.items = [Object.assign({}, q.treatment.items[0], { amountBy: by1, quantity: 0 }), { id: 'i2', productId: second.id, configurationId: cfg2.id, size: String(second.size.options.findIndex(o => o.areaM2 > 0)), quantity: 0, placement: 'Ceiling', amountBy: by2 }]; return q; };
      const better = (x, y) => (x[0] !== y[0] ? x[0] < y[0] : x[0] === 0 ? x[2] <= y[2] + 1e-9 : x[1] <= y[1] + 1e-6);
      const joint = AM.derive.autoPlan(two('app', 'app')).best, onlyA = AM.derive.autoPlan(two('app', 'user')).best, onlyB = AM.derive.autoPlan(two('user', 'app')).best;
      check('Two products set together (walls and ceiling): the mix is at least as good as either product alone at its best amount (the target met with less material, or closer to the aim)',
        joint && onlyA && onlyB && better(joint, onlyA) && better(joint, onlyB), `together ${JSON.stringify(joint)} · ${prod.name} alone ${JSON.stringify(onlyA)} · ${second.name} alone ${JSON.stringify(onlyB)}`);
      // The recommended mounting: when any of the product's tested mountings meets the target at the app's amount, the
      // recommended one does (each tried here with its own suggested amount).
      const multi = CAT.getProducts().find(q => q.size.options.some(o => o.areaM2 > 0) && CAT.getAcousticConfigurations(q.id).filter(c => !CAT.getOctaveAbsorption(c.id, B).missing.length).length >= 3);
      const base = proj(even);
      base.treatment = { items: [{ id: 'i1', productId: multi.id, configurationId: null, size: String(multi.size.options.findIndex(o => o.areaM2 > 0)), quantity: 0, placement: 'Walls', amountBy: 'app' }], active: 'i1' };
      const recId = AM.derive.recommendConfig(base, AM.derive.treatmentItems(base)[0]);
      const tried = CAT.getAcousticConfigurations(multi.id).filter(c => !CAT.getOctaveAbsorption(c.id, B).missing.length).map(c => {
        const q = JSON.parse(JSON.stringify(base)); q.treatment.items[0].configurationId = c.id;
        const a = AM.derive.autoAmount(q, AM.derive.treatmentItems(q)[0]); q.treatment.items[0].quantity = a.quantity;
        const pr = AM.derive.prediction(q);
        return { id: c.id, label: c.label, area: a.areaM2, meets: pr && pr.predictedStatus === 'within' };
      });
      check('Recommended mounting: when any of the product\'s tested mountings meets the target at the app\'s amount, the recommended one does',
        tried.some(x => x.id === recId) && (!tried.some(x => x.meets) || tried.find(x => x.id === recId).meets),
        `${multi.name}: ${tried.map(x => `${x.label} ${x.area.toFixed(1)} m² ${x.meets ? 'meets' : 'no'}${x.id === recId ? ' ← recommended' : ''}`).join(' · ')}`);
    }
    // Safety margin and a better product (16 December 2026), over every product of the list in two rooms:
    // a private office of 40 m³ (NBC 2016, 250 Hz–2 kHz at most 0.75 s) and a meeting room of 60 m³ (DIN A3, 0.40 s). Each amount is tried
    // again here, panel by panel, with the app's own prediction.
    {
      const DV = AM.derive, CORP = 'Corporate offices and meeting rooms', rooms = [[{ industry: CORP, type: 'Private office', use: 'Focused desk work', L: 4, W: 4, H: 2.5 }, [1.6, 1.3, 0.9, 0.8, 0.8, 0.7]], [{ industry: CORP, type: 'Meeting room', use: 'Meetings and presentations', L: 6, W: 4, H: 2.5 }, [1.0, 0.95, 0.9, 0.85, 0.8, 0.7]]];
      const make = (rm, rts, id, place) => { const q = proj(rts), r = TGT.recommend(rm); q.room = rm; q.completed = ['treatment']; q.target = { preferred: r.preferred, min: r.min, max: r.max, form: r.form, source: 'recommended', basis: '', tsoll: r.tsoll };
        const it = Object.assign({ id: 'i1' }, DV.startItem(q, CAT.getProduct(id))); it.placement = place || it.placement || 'Walls'; q.treatment.items = [it]; it.configurationId = DV.recommendConfig(q, DV.treatmentItems(q)[0]) || it.configurationId; return q; };
      const fill = q => { const a = DV.autoAmount(q, DV.treatmentItems(q)[0]); if (a) Object.assign(q.treatment.items[0], a.mode === 'units' ? { quantity: a.quantity } : { areaM2: a.areaM2 }); return a; };
      const at = (q, k) => { const z = JSON.parse(JSON.stringify(q)); Object.assign(z.treatment.items[0], { quantity: k, amountBy: 'user' }); return { pr: DV.prediction(z), room: DV.headroom(z) }; };
      let n = 0, tight = 0, hints = 0; const wrongM = [], wrongB = [];
      rooms.forEach(([rm, rts]) => CAT.getProducts().forEach(pr => {
        const q = make(rm, rts, pr.id), a = fill(q), it = DV.treatmentItems(q)[0]; if (!a || a.mode !== 'units') return;
        const name = `${rm.type} · ${pr.id}`, hr = DV.headroom(q); n++;
        if (a.meets) {
          let least = 0; while (least < a.quantity && at(q, least).pr.predictedStatus !== 'within') least++;
          if (hr.tight) tight++;
          if (a.quantity * it.size.areaM2 > Math.max(1.25 * least * it.size.areaM2, least * it.size.areaM2 + Math.max(1, it.size.areaM2)) + 1e-6 || hr.tight !== (a.margin === 0)) wrongM.push(`${name}: ${a.quantity}, least ${least}, spare ${hr.share.toFixed(3)}, margin ${a.margin}`);
        }
        const b = DV.betterProduct(q);
        if (b && b.kind !== 'none') { hints++; const z = make(rm, rts, b.productId, b.where), za = fill(z); if (!za || !za.meets || DV.prediction(z).predictedStatus !== 'within' || Math.abs(za.areaM2 - b.areaM2) > 1e-6 || (b.kind === 'less' ? !(a.meets && b.areaM2 <= 0.6 * a.areaM2 + 1e-9) : a.meets)) wrongB.push(`${name} → ${b.name}`); }
      }));
      check('Safety margin: no amount of the app is more than a quarter (or one panel) above the least that meets the target, and one that only just passes is always said so', !wrongM.length && n > 100, wrongM.slice(0, 4).join('; ') || `${n} plans, ${tight} only just pass`);
      check('A better product: every product suggested meets the target on its own at the amount named, where the one in the plan cannot or needs far more', !wrongB.length && hints > 20, wrongB.slice(0, 4).join('; ') || `${hints} suggestions`);
    }
    // 125 Hz rings far longer than the rest (3.0 s), and is not part of the average (250 Hz–2 kHz): the amount is the one
    // that brings the average to the aim, whatever 125 Hz still does.
    const lowBoom = [3.0, 0.8, 0.7, 0.7, 0.7, 0.7], g2 = AM.derive.treatmentForTarget(proj(lowBoom));
    check('Amount for the target with 125 Hz at 3.0 s: worked out from the average alone, which meets the target; 125 Hz, still long, does not change it',
      g2 && g2.meets && within(lowBoom, g2.areaM2) && avgOf(lowBoom, g2.areaM2) <= 0.56 + 1e-9 && avgOf(lowBoom, g2.areaM2 - panel) > 0.56 && bandAt(3.0, al[125], g2.areaM2) > 0.81, g2 ? `${g2.units} panels; average ${avgOf(lowBoom, g2.areaM2).toFixed(3)} s, 125 Hz ${bandAt(3.0, al[125], g2.areaM2).toFixed(2)} s` : 'none');
    // Sold in whole panels (29 October 2026): the amount for the target agrees with the app's own prediction tried at every
    // whole number of panels, also for a target so narrow that one count, or none, meets it.
    {
      const make = (rts, t) => { const q = proj(rts); if (t) q.target = { preferred: t[0], min: t[1], max: t[2], source: 'custom', basis: 'Test' }; return q; };
      const at = (rts, t, k) => { const q = make(rts, t); Object.assign(q.treatment.items[0], { quantity: k, mode: 'units' }); q.completed = ['treatment']; const pr = AM.derive.prediction(q); return !!(pr && pr.verdict && pr.verdict.status === 'within'); };
      const boom = [1.2, 1.05, 0.9, 0.9, 0.86, 0.82], rooms = [[even], [[0.85, 0.78, 0.7, 0.7, 0.55, 0.4]], [[1.15, 1.03, 0.9, 0.9, 0.79, 0.68]], [boom], ...[0.5, 0.55, 0.6, 0.65, 0.7, 0.72, 0.75, 0.78, 0.8, 0.82, 0.84].map(x => [boom, [x, x, x]])];
      const rows = rooms.map(([rts, t]) => { const g = AM.derive.treatmentForTarget(make(rts, t)), works = Array.from({ length: 150 }, (_, k) => k + 1).filter(k => at(rts, t, k)); return { rts, t, g, works }; });
      const agree = r => (r.g && r.g.meets ? r.works.includes(r.g.units) : !r.works.length);
      check('Whole panels: the amount for the target agrees with the app\'s prediction at every whole number of panels (1–150), finds the count where only one or two do, and says so when no whole number brings the average inside',
        rows.every(agree) && rows.some(r => r.g && r.g.meets && r.works.length <= 2) && rows.some(r => !r.g || !r.g.meets),
        rows.map(r => `${r.rts.join('/')}${r.t ? ` to ${r.t[0]}` : ''}: ${r.g && r.g.meets ? `${r.g.units} panels meet` : 'no whole number'}; prediction meets at ${r.works.slice(0, 4).join(', ') || 'none'}`).join(' · '));
    }

    // Where the plan's products go in the 3D room (AM.services.placement, 29 October 2026): whole pieces at their real
    // size, never an amount. A 12.6 m wall, 3 m high: 1220 mm panels in one row, 150 mm from each corner, 10 mm apart:
    // (12.6 − 0.3 + 0.01) ÷ 1.23 = 10.0 → 10 fit.
    {
      const PL = AM.services.placement, room = { L: 12.6, W: 7, H: 3, walls: [{ key: 'wall1', len: 12.6, blocks: [] }, { key: 'wall2', len: 7, blocks: [[1.0, 3.04], [3.96, 6.05]] }, { key: 'wall3', len: 12.6, blocks: [[6.3, 11.09]] }, { key: 'wall4', len: 7, blocks: [[0.74, 1.85]] }] };
      const U = (id, n, keys) => ({ id, keys, w: 1.22, h: 2.44, n }), P = (id, n, keys) => ({ id, keys, w: 0.705, h: 0.6, n });
      const clean = r => { let bad = 0; const by = {}; r.pieces.filter(q => q.u0 != null && !q.ghost).forEach(q => (by[q.key] = by[q.key] || []).push(q));
        Object.entries(by).forEach(([k, ps]) => { const w = room.walls.find(x => x.key === k); ps.forEach((a, i) => { if (a.u0 < 0.15 - 1e-9 || a.u1 > w.len - 0.15 + 1e-9 || a.z0 < 0 || a.z1 > room.H) bad++; w.blocks.forEach(([b0, b1]) => { if (a.u1 > b0 + 1e-9 && a.u0 < b1 - 1e-9) bad++; }); ps.slice(i + 1).forEach(b => { if (a.u0 < b.u1 - 1e-9 && b.u0 < a.u1 - 1e-9 && a.z0 < b.z1 - 1e-9 && b.z0 < a.z1 - 1e-9) bad++; }); }); });
        return bad; };
      const one = PL.layout(room, [U('u', 12, ['wall1'])]);
      check('Placement: on a 12.6 m wall 10 whole 1220 × 2440 mm panels fit (worked out here); asked for 12, 10 are placed and 2 are over, each inside the wall, none overlapping',
        one.items.u.fits === 10 && one.items.u.placed === 10 && one.items.u.over === 2 && one.pieces.length === 10 && clean(one) === 0, JSON.stringify(one.items.u));
      // Two products on one wall: the Penray panels (705 × 600 mm, 4 rows, 2 columns = 1.42 m) keep their place; the UNIZEN
      // panels asking for 12 get what is left: (12.3 − 1.42 − 0.3 + 0.01) ÷ 1.23 = 8.6 → 8.
      const two = PL.layout(room, [U('u', 12, ['wall1']), P('p', 8, ['wall1'])]);
      check('Placement: two products share a wall: the one that fits (8 Penray panels) keeps its place, the one asking for more than is left gets the rest (8 of 12 UNIZEN, worked out here), no overlaps',
        two.items.p.placed === 8 && two.items.u.placed === 8 && two.items.u.over === 4 && clean(two) === 0, JSON.stringify(two.items));
      // Doors, windows and glass: nothing on them; "Walls" shares the pieces over the walls in proportion to what fits.
      const spread = PL.layout(room, [U('u', 14, ['wall1', 'wall2', 'wall3', 'wall4'])]), on = spread.items.u.on;
      check('Placement: spread over the walls, 14 panels go where they fit (none on the windows of Wall 2, the glass of Wall 3 or the door of Wall 4), every one placed, none overlapping',
        spread.items.u.placed === 14 && Object.values(on).reduce((s, n) => s + n, 0) === 14 && on.wall2 === 0 && clean(spread) === 0, JSON.stringify(on));
      // The ceiling: clouds of two sizes share one grid from the centre; the free spots of the one being edited are ghosts.
      const before = JSON.stringify([room, [{ id: 'r', keys: ['ceiling'], w: 1.2, h: 1.2, n: 4, hung: true }]]);
      const cl = PL.layout(room, [{ id: 'r', keys: ['ceiling'], w: 1.2, h: 1.2, n: 4, hung: true }, { id: 'x', keys: ['ceiling'], w: 0.9, h: 0.9, n: 6, hung: true }], { ghostsFor: 'x' });
      const inside = cl.pieces.every(q => Math.abs(q.x) + q.w / 2 <= room.L / 2 - 0.5 + 1e-9 && Math.abs(q.z) + q.h / 2 <= room.W / 2 - 0.5 + 1e-9);
      check('Placement: two kinds of cloud share the ceiling (4 + 6 placed), the free spots shown are only for the one being edited, every one 0.5 m clear of the walls; the inputs are not changed',
        cl.items.r.placed === 4 && cl.items.x.placed === 6 && cl.pieces.filter(q => q.ghost).every(q => q.item === 'x') && cl.pieces.some(q => q.ghost) && inside
          && JSON.stringify([room, [{ id: 'r', keys: ['ceiling'], w: 1.2, h: 1.2, n: 4, hung: true }]]) === before, JSON.stringify(cl.items));
      // A piece taller than the wall allows (2.8 m on a 2.7 m wall) does not fit at all: nothing is drawn, all of it is over.
      const tall = PL.layout(Object.assign({}, room, { H: 2.7 }), [{ id: 't', keys: ['wall1'], w: 1.22, h: 2.8, n: 3 }]);
      check('Placement: a panel taller than the wall (2800 mm on a 2.7 m wall) does not fit: none placed, all 3 over', tall.items.t.placed === 0 && tall.items.t.over === 3 && !tall.pieces.length, JSON.stringify(tall.items.t));
    }

    // 5. A band measured at only one of the two positions (ISO 3382-2's survey method: two source-microphone combinations)
    //    is named. The result stays firm while three bands of the average rest on both (the 3-band rule); with fewer it is
    //    provisional. A band outside the average (125 Hz) changes nothing.
    const res = (pos, lost) => ({ valid: true, referenceBand: 1000, headline: { f: 1000, rt60: 0.7 }, meta: { position: pos },
      bands: B.map(f => (lost.includes(f) ? { f, rt60: null, path: null, quality: 'Insufficient' } : { f, rt60: 0.7, t30: 0.7, path: 'T30', quality: 'Good' })) });
    const twoPos = lost => AM.derive.assessment({ id: 'thin', room: meet, target: mt, completed: [], review: [], processing: { positions: { P1: res('P1', []), P2: res('P2', lost) }, result: res('P2', lost) }, treatment: { items: [], active: null } });
    const t1 = twoPos([125]), t2 = twoPos([250]), t3 = twoPos([250, 500]);
    check('Two positions: 250 Hz measured at only one is named and the result stays firm (three bands of the average rest on both); with 250 and 500 Hz it is provisional; 125 Hz, not in the average, changes nothing',
      [t1, t2, t3].every(x => x && x.positions.complete) && !t1.provisional && !t1.thinBands.length && !t2.provisional && JSON.stringify(t2.thinBands) === '[250]' && t3.provisional && JSON.stringify(t3.thinBands) === '[250,500]',
      [t1, t2, t3].map(x => `provisional ${x.provisional}; thin ${x.thinBands}`).join(' · '));
  }

  /* ---------- Whole-application walkthrough, 20 October 2026 (docs/QA-WALKTHROUGH-2026-10-20.md) ---------- */
  {
    const U = AM.util, TS = AM.services.target, W = AM.workflow, P = AM.services.prediction;
    // Number fields: the whole entry has to be a number (items 4–5).
    const nums = ['12abc', '2 x 3', '1,250', '2,5', ' 4.5 ', '-3', '1e2', '', '.5', '1,2.5'].map(v => U.num(v));
    check('A typed number is the whole entry: "12abc", "2 x 3", "1,250" (ambiguous) and "1,2.5" are not numbers; "2,5" is 2.5',
      JSON.stringify(nums) === JSON.stringify([null, null, null, 2.5, 4.5, -3, 100, null, 0.5, null]), JSON.stringify(nums));
    // Lists in sentences end with "and" (item 38).
    check('Band lists read "125 Hz and 250 Hz" and "125 Hz, 250 Hz and 500 Hz"',
      U.fmt.hzList([125, 250]) === '125 Hz and 250 Hz' && U.fmt.hzList([125, 250, 500]) === '125 Hz, 250 Hz and 500 Hz' && U.fmt.hzList([500]) === '500 Hz',
      `${U.fmt.hzList([125, 250])} | ${U.fmt.hzList([125, 250, 500])}`);
    // No room type list before an industry is chosen (item 1).
    const none = TS.typeGroups(''), some = TS.typeGroups(AM.demo.INDUSTRIES[0].name);
    check('Before an industry is chosen the room type list is empty; after, the industry\'s room types are listed and "Other" is no longer offered (the app\'s scope, 14 December 2026)',
      none.target.length === 0 && none.none.length === 0 && some.target.length > 0 && ![...some.target, ...some.none].includes(AM.demo.OTHER_TYPE), JSON.stringify(none));
    // What a change puts up for review (items 2 and 9): descriptive details nothing, a wall added the predictions only.
    const aff = ['room.purpose', 'room.occupancy', 'room.context.seats', 'room.problems', 'setup.prep.doors', 'room.wallKeys', 'room.ceilingKeys', 'room.H', 'room.use'].map(k => [k, W.affects(k)]);
    check('Review flags: purpose, occupancy, questions, problems and the checklist flag nothing; adding a wall or ceiling section flags Treatment, Predicted and Final only; size and use flag every later step',
      aff.slice(0, 5).every(([, v]) => Array.isArray(v) && !v.length) && aff.slice(5, 7).every(([, v]) => JSON.stringify(v) === '["treatment","prediction","final"]') && aff.slice(7).every(([, v]) => v === null),
      JSON.stringify(aff));
    // A product with no tested α at 1000 Hz: the calculation is written out at a band that has a prediction (item 39).
    const bands = [125, 250, 500, 1000, 2000, 4000].map(f => ({ f, rt60: 0.8 })), alpha = { 125: 0.2, 250: 0.4, 500: 0.7, 2000: 0.8, 4000: 0.8 };
    const pr = P.predict({ V: 100, S: 130, bands, treatment: { items: [{ areaM2: 10, alpha }] }, referenceBand: 1000 });
    check('No tested α at 1000 Hz: the written-out calculation moves to the first band with a prediction (125 Hz), and 1000 Hz has no value',
      pr.headline && pr.headline.f === 125 && pr.headline.predicted != null && pr.bands.find(b => b.f === 1000).predicted === null,
      pr.headline ? `headline ${pr.headline.f} Hz, ${pr.headline.predicted && pr.headline.predicted.toFixed(3)} s` : 'none');
    // The 3-band rule: one good band is no average, and nothing is made up for it.
    const one = AM.services.rt60Average.ofBands({ valid: true, bands: [{ f: 500, rt60: 0.8, path: 'T30', quality: 'Good', n: 2, of: 2 }] }, [500]);
    check('One band measured is not an average: no RT60, with the reason', !one.available && one.value === null && !!one.reason && AM.services.rt60Average.describe(one) === 'not available', one.reason || '');
  }

  /* ---------- Acoustic solutions: the catalogue grouped for choosing (js/services/solutions.js) ---------- */
  {
    const SO = AM.services.solutions, CAT = AM.services.catalog, products = CAT.getProducts(), sols = SO.all();
    const ids = sols.flatMap(s => s.products.map(p => p.id));
    check('Every product of the catalogue is in exactly one solution, and every solution in one of the categories (no product added or left out)',
      ids.length === products.length && new Set(ids).size === products.length && products.every(p => ids.includes(p.id)) && sols.every(s => SO.CATEGORIES.some(c => c.id === s.category)),
      `${products.length} products in ${sols.length} solutions: ${SO.CATEGORIES.map(c => `${c.name} ${SO.byCategory(c.id).length}`).join(', ')}`);
    check('Every category has products, and there is no floor category (the source has no floor products)',
      SO.CATEGORIES.every(c => SO.byCategory(c.id).length > 0) && !SO.CATEGORIES.some(c => /floor/i.test(c.name)) && !products.some(p => (p.application.surfaces || []).includes('Floor')),
      SO.CATEGORIES.map(c => c.id).join(', '));
    const clash = sols.filter(s => new Set(s.products.map(p => SO.variantLabel(s, p))).size !== s.products.length).map(s => s.name);
    check('The versions of a solution all have different labels (what tells them apart: thickness, weight, finish or size)', !clash.length, clash.join(', ') || `${sols.filter(s => s.products.length > 1).length} solutions with versions`);
    const u = SO.get('UNIZEN|UNIZEN ACOUSTIC PANEL');
    check('The description of a solution comes from its own data (UNIZEN panel: range, finish, thickness 9–25 mm, 4 versions; for walls and ceilings)',
      u && SO.summary(u) === 'UNIZEN range · PET Solid · 9–25 mm thick · 4 versions' && SO.whereText(u) === 'For walls and ceilings' && SO.search('unizen 25 mm').some(s => s.key === u.key),
      u ? `${SO.summary(u)} · ${SO.whereText(u)}` : 'missing');
    // Names as shown: title case, acronyms and range names as written, no internal prefix; the source name is kept.
    const nm = src => (products.find(p => p.sourceName === src) || {}).name;
    check('Product names are shown cleaned: "GEN_PENRAY 01 CLOUD" as "Penray 01 Cloud", "FLAT ROUND CLOUD" as "Flat Round Cloud", "UNIZEN ACOUSTIC PANEL" as "UNIZEN Acoustic Panel", "PET WOOL" as "PET Wool"; every source name kept',
      nm('GEN_PENRAY 01 CLOUD') === 'Penray 01 Cloud' && nm('FLAT ROUND CLOUD') === 'Flat Round Cloud' && nm('UNIZEN ACOUSTIC PANEL') === 'UNIZEN Acoustic Panel' && nm('PET WOOL') === 'PET Wool'
        && products.every(p => p.sourceName && !/^GEN[_\s]/i.test(p.name) && !/_/.test(p.name)),
      ['GEN_PENRAY 01 CLOUD', 'FLAT ROUND CLOUD', 'UNIZEN ACOUSTIC PANEL', 'PET WOOL'].map(x => `${x} → ${nm(x)}`).join(' · '));
    // The numbered types of one name ("3D Embossed Panel-90", "-75", "-50") are one product, its types told apart.
    const typed = products.filter(p => /^3D Embossed Panel-\d+$/.test(p.sourceName)), emb = typed.length ? SO.ofProduct(typed[0].id) : null, plain = products.find(p => p.sourceName === '3D Embossed Panel');
    check('The types 90, 75 and 50 of "3D Embossed Panel" are one product with its types as versions ("Type 90 · 12 mm · 2000 GSM"); the plain 3D Embossed Panel stays its own product',
      emb && emb.name === '3D Embossed Panel, types 90, 75 and 50' && typed.every(p => SO.ofProduct(p.id) === emb) && emb.products.length === typed.length && JSON.stringify(emb.types) === '["90","75","50"]'
        && /^Type \d+ · /.test(SO.variantLabel(emb, emb.products[0])) && !/Type/.test(SO.variantLabel(emb, emb.products[0], { type: false })) && plain && SO.ofProduct(plain.id) !== emb,
      emb ? `${emb.name}: ${emb.products.map(p => SO.variantLabel(emb, p)).join(' | ')}` : 'missing');
  }

  const el = document.getElementById('out');
  if (el) el.innerHTML = results.map(t => `<li class="${t.ok ? 'ok' : 'bad'}"><b>${t.ok ? 'PASS' : 'FAIL'}</b> ${t.name}<br><small>${t.detail == null ? '' : t.detail}</small></li>`).join('');
  document.title = `${results.filter(t => t.ok).length}/${results.length} passed`;
  window.TEST_DONE = Promise.resolve(results);
})();
