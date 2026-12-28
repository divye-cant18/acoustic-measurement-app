/* PredictionEngine — RT60 AFTER TREATMENT, from the measured room (simplified Sabine). The only RT60 the app predicts:
   the room's own RT60 is never estimated, it is measured.

   Contract the real implementation must keep:
     predict({ V, S, bands, treatment, referenceBand, ceiling }) -> Prediction
         V: room volume (m³); S: the room's total surface (m², optional; used only for the checks below)
         bands: the MEASURED RT60 per octave band ({ f, rt60 | null })
         treatment = { items: [{ areaM2, alpha: { [f]: α | null }, coveredAlpha?, onCeiling?, hung? }] }   one entry per treatment item
                     (a single { areaM2, alpha } is still accepted and treated as one item)
         coveredAlpha: { [f]: α | null } of the finish the item covers (AM.services.surfaces.coveredBy), when the
                       room's surfaces say what that is; absent or null for a band: not known
         onCeiling: the share of the item that goes on the ceiling (0 to 1, default 0); ceiling: { areaM2, treatedM2 }, the
                       ceiling and what of it already carries a strong absorber. Without them no ceiling correction is made
         hung: the item hangs below the ceiling and covers nothing (coveredAlpha 0)
         Each band row reports every item's own contribution (items[k].addedA) and the combined total; the result
         carries `checks`: the model's assumptions that this room and plan put in doubt.
     absorptionNeeded(V, measuredRT, targetRT)                     -> m² Sabine
     areaFor({ V, bands, alpha, referenceBand, targetRT, addedA, coveredAlpha }) -> m² of one product | null
         at one band only: addedA is the absorption already added at that band by the other items of the plan
         (default 0). The app's treatment amount uses areaForAverage.
     areaForAverage({ V, S, bands, item, others, targetRT, over, ceiling }) -> m² of one product | null
         the amount at which the predicted AVERAGE RT60 (AM.services.rt60Average.ofPrediction) over the bands `over`
         (the bands the measured average used; default all six) reaches targetRT; item and others as in treatment.items
     The prediction's headline row is the reference band's (1000 Hz; the first predicted band when a product has no
     tested α there); the room-wide predicted value is the average of
     the predicted bands, AM.services.rt60Average.ofPrediction(prediction.bands) (AM.derive.prediction).

   Model. The measured RT60 gives the room's equivalent absorption area, A0 = 0.161·V / RT (the relation ISO 354 uses to
   define it from a measured reverberation time): everything in the room as measured, furniture, people and air
   included. The products' α come from the same kind of measurement (ISO 354 / ASTM C423 in a reverberation room), so
   the two add consistently. Each item adds ΔA = area × (α − α_covered): its own absorption less that of the finish it
   covers, which is already part of A0. Where the surfaces do not say what that finish is, it is taken to absorb as much
   as the room does on average at that band, α_covered = A0 / S (the room's own measured mean coefficient), and the row
   says so (coveredEstimated); counting it as absorbing nothing would overstate the treatment's effect. Without the
   room's surface S, ΔA = area × α and the row says the covered finish is not known. RT after = 0.161·V / (A0 + ΣΔA).
   A band without a measured value, or where any item has no tested α, gets no prediction; nothing is assumed. Nor does
   a band where the covered finishes' absorption (library α × area) exceeds the measured A0: the subtraction would leave
   a negative or near-zero absorption, so the library values do not fit the room there (a check says so).

   A ceiling that is mostly absorber (28 December 2026, docs/PANEL-PREDICTION.md). Sabine and Eyring both assume sound spread evenly.
   With strong absorption on one large surface it is not: sound goes on travelling between the bare walls, and the room
   rings longer than either says. In 16 rooms with one surface lined, measured before and after, the real time was 1.5 times
   Sabine's on average (Acta Acustica 2023, 7, 31). So the ceiling's products count at their tested α until together they
   give what that study found for a surface lined all over (LINED); more of them on the ceiling adds nothing. For a strong absorber (α 0.9) that
   is at half the ceiling, for a middling one (0.5) at 70 %. No number here is the app's own. Products on the walls keep
   their tested α: there Sabine matched the measured and simulated rooms.
   Why not Eyring: it always gives a shorter time than Sabine for the same room, and in the rooms measured before and after the
   real time was never shorter than Sabine's by more than a few per cent. α from ISO 354 is itself worked out with Sabine.

   Assumptions, and when they are in doubt (checks):
     - a diffuse sound field, apart from the ceiling above. Above an average coefficient of about 0.3 (A / S) formulas differ
       more from each other, so the prediction is less certain;
     - the measured RT60 represents the room (one position, the conditions at the time of the take);
     - A0 cannot exceed the room's surface (A0 / S > 1): if it does, the dimensions or the measurement are wrong;
     - laboratory α on the installed product (mounting as tested; edge effects and placement are not modelled);
     - air absorption is part of the measured A0 and does not change with treatment. */
(function (AM) {
  'use strict';
  const A = AM.acoustics;

  const SABINE_LIMIT = 0.3;
  // α a strong absorber works at when it lines one whole surface of a room: Acta Acustica 2023, 7, 31, equation 3.
  const LINED = a => (a <= 0.2 ? a : a >= 1 ? 0.46 : -0.338 * a * a + 0.734 * a + 0.0651);
  // Absorption per m² of the whole ceiling with a share c of it covered by α: in full, up to what a ceiling lined all over gives.
  const ceilingAbsorption = (a, c) => Math.min(Math.max(0, Math.min(1, c)) * a, LINED(a));

  function predict({ V, S = null, bands, treatment, referenceBand, ceiling = null }) {
    const items = (treatment.items || [treatment]).map(t => ({ areaM2: Math.max(0, t.areaM2 || 0), alpha: t.alpha || {}, covered: t.coveredAlpha || null, up: Math.max(0, Math.min(1, t.onCeiling || 0)), hung: !!t.hung }));
    // The share of the ceiling the products cover, and what carried a strong absorber before them.
    const room = ceiling && ceiling.areaM2 > 0 ? ceiling.areaM2 : null, upM2 = items.reduce((s, t) => s + t.areaM2 * t.up, 0);
    const had = room ? Math.min(1, (ceiling.treatedM2 || 0) / room) : 0, share = room ? upM2 / room : 0;
    // How much of its tested value a ceiling product works at in band f (1: in full).
    const worksAt = f => {
      if (!(share > 0)) return 1;
      const a = items.reduce((s, t) => s + t.areaM2 * t.up * (typeof t.alpha[f] === 'number' ? t.alpha[f] : 0), 0) / upM2;
      return a > 0 ? Math.min(1, Math.max(0, ceilingAbsorption(a, had + share) - ceilingAbsorption(a, had)) / (share * a)) : 1;
    };
    const area = items.reduce((s, t) => s + t.areaM2, 0);
    const rows = bands.map(b => {
      // An unknown covered finish absorbs as the room does on average at this band (its measured A0 / S), at most 1.
      const mean = b.rt60 != null && S > 0 ? Math.min(1, A.absorptionFromRT(V, b.rt60) / S) : null;
      const w = worksAt(b.f);
      const parts = items.map(t => {
        const a = t.alpha[b.f], has = typeof a === 'number', c = t.covered ? t.covered[b.f] : null, known = typeof c === 'number';
        const estimated = !known && mean != null, used = known ? c : estimated ? mean : 0;
        const working = has ? a * (1 - t.up + t.up * w) : null; // the α it works at in this room: the tested one, less where the ceiling is mostly absorber
        return { areaM2: t.areaM2, alpha: has ? a : null, workingAlpha: working, reduced: has && working < a - 5e-4, hung: t.hung, coveredAlpha: known || estimated ? used : null, coveredKnown: known, coveredEstimated: estimated, addedA: has ? t.areaM2 * (working - used) : null };
      });
      const missingAlpha = parts.some(x => x.alpha == null);
      const alpha = parts.length === 1 ? parts[0].alpha : null; // kept for single-item readers
      if (b.rt60 == null || missingAlpha) {
        return { f: b.f, measured: b.rt60 == null ? null : b.rt60, alpha, items: parts, existingA: null, addedA: null, totalA: null, predicted: null, missingAlpha };
      }
      const existingA = A.absorptionFromRT(V, b.rt60);
      const addedA = parts.reduce((s, x) => s + x.addedA, 0);
      const totalA = existingA + addedA;
      const meanBefore = S > 0 ? existingA / S : null, meanAfter = S > 0 ? totalA / S : null;
      // Eyring's relation, calibrated to the same measured RT60 (for the check below): the room's mean coefficient from
      // the measured RT60, ᾱ0 = 1 − e^(−A0/S), plus the treatment's ΔA/S, then RT60 = 0.161·V / (−S·ln(1 − ᾱ)).
      const a0 = S > 0 ? 1 - Math.exp(-existingA / S) : null, a1 = a0 != null ? a0 + addedA / S : null;
      const eyring = a1 != null && a1 > 0 && a1 < 1 ? (A.SABINE * V) / (-S * Math.log(1 - a1)) : null;
      // The absorption the covered finishes take away (their library α × the area covered) is part of the measured A0,
      // so it cannot be more than A0. If it is, their library values do not fit this room at this band, and the
      // subtraction would leave a negative or near-zero absorption (an RT60 of minutes, or below zero): no prediction.
      const removedA = parts.reduce((s, x) => s + (x.coveredKnown ? x.areaM2 * x.coveredAlpha : 0), 0);
      const contradicts = removedA > existingA || !(totalA > 0);
      return { f: b.f, measured: b.rt60, alpha, items: parts, existingA, addedA, totalA, removedA, coveredExceedsMeasured: contradicts,
        predicted: contradicts ? null : A.rtFromAbsorption(V, totalA), eyring: contradicts ? null : eyring, missingAlpha: false, meanAlphaBefore: meanBefore, meanAlphaAfter: meanAfter };
    });
    // The band the calculation is written out at: the reference band, or, where a product has no tested α there (a
    // target judged at other bands can still be predicted), the first band that has a prediction.
    const headline = rows.find(r => r.f === referenceBand && r.predicted != null) || rows.find(r => r.predicted != null) || rows.find(r => r.f === referenceBand) || null;
    return { model: 'Simplified Sabine', areaM2: area, bands: rows, headline, ceilingShare: had + share, checks: checks(rows, headline, had + share, share > 0 ? worksAt : null) };
  }

  /* The assumptions this room and plan put in doubt, as { id, band, text }. They are shown with the result; they do not
     change it. */
  function checks(rows, headline, share, worksAt) {
    const out = [], fmtA = x => x.toFixed(2);
    const less = worksAt ? rows.filter(r => r.predicted != null && worksAt(r.f) < 0.985) : [];
    if (less.length) {
      const r = less.find(x => headline && x.f === headline.f) || less[0];
      out.push({ id: 'ceiling-mostly-covered', bands: less.map(x => x.f),
        text: `The ceiling is ${Math.round(100 * Math.min(1, share))} % covered. With most of the absorption on one surface, sound keeps travelling between the walls, so at ${r.f} Hz the ceiling panels count for ${Math.round(100 * worksAt(r.f))} % of their tested value and more of them there adds nothing. Panels on the walls would do more.` });
    }
    const exceeds = rows.filter(r => r.coveredExceedsMeasured);
    if (exceeds.length) out.push({ id: 'covered-exceeds-measured', bands: exceeds.map(r => r.f),
      text: `At ${exceeds.map(r => `${r.f} Hz`).join(', ')} the finishes the products cover would, by their library values, absorb more (${exceeds.map(r => `${r.removedA.toFixed(1)} m²`).join(', ')}) than the whole room measured (${exceeds.map(r => `${r.existingA.toFixed(1)} m²`).join(', ')}). Those values do not fit this room there, so no prediction is made at ${exceeds.length > 1 ? 'those bands' : 'that band'}. Check the room's surfaces.` });
    const impossible = rows.filter(r => r.meanAlphaBefore != null && r.meanAlphaBefore > 1);
    if (impossible.length) out.push({ id: 'absorption-exceeds-surface', bands: impossible.map(r => r.f),
      text: `The measured RT60 implies more absorption than the room has surface at ${impossible.map(r => `${r.f} Hz`).join(', ')} (equivalent absorption area larger than the total surface). Check the room's dimensions; the prediction there cannot be relied on.` });
    const high = rows.filter(r => r.meanAlphaAfter != null && r.meanAlphaAfter > SABINE_LIMIT && r.meanAlphaBefore <= 1);
    if (high.length) {
      const h = high.find(r => headline && r.f === headline.f) || high[0];
      out.push({ id: 'high-absorption', bands: high.map(r => r.f),
        text: `With the treatment the room's average absorption coefficient reaches ${fmtA(h.meanAlphaAfter)} at ${h.f} Hz. Above about ${SABINE_LIMIT} the prediction is less certain, because the formulas differ more${h.eyring != null && h.predicted != null ? `: at ${h.f} Hz Sabine gives ${h.predicted.toFixed(2)} s and Eyring's relation, calibrated to the same measurement, ${h.eyring.toFixed(2)} s (${Math.round(100 * (1 - h.eyring / h.predicted))} % shorter)` : ''}${high.length > 1 ? ` (also above ${SABINE_LIMIT} at ${high.filter(r => r !== h).map(r => `${r.f} Hz`).join(', ')})` : ''}. The app uses Sabine's value: in rooms measured before and after treatment the real time was close to it or longer. Measure again after installation.` });
    }
    return out;
  }

  const absorptionNeeded = (V, rt, targetRT) => Math.max(0, A.absorptionFromRT(V, targetRT) - A.absorptionFromRT(V, rt));

  // Per m², the item adds its α less what the finish it covers already absorbed (when that is known).
  function areaFor({ V, bands, alpha, referenceBand, targetRT, addedA = 0, coveredAlpha = null }) {
    const b = bands.find(x => x.f === referenceBand), c = coveredAlpha ? coveredAlpha[referenceBand] : null;
    const a = typeof alpha[referenceBand] === 'number' ? alpha[referenceBand] - (typeof c === 'number' ? c : 0) : null;
    if (!b || b.rt60 == null || a == null || a <= 0) return null;
    return Math.max(0, absorptionNeeded(V, b.rt60, targetRT) - addedA) / a;
  }

  /* Area of one product (m²) at which the predicted average RT60 (AM.services.rt60Average.ofPrediction, over the bands
     the measured average used)
     reaches targetRT, with the other items of the plan as they are. The same model as predict(), so the amount and the
     prediction always agree.
     Each band's RT60 is 0.161·V ÷ (A + d·x) in the area x, with d = α − α of the covered finish: it falls with x where
     the product absorbs more than the finish it covers and rises where it absorbs less. Each is convex, so their mean is
     convex: it falls to one lowest point and may rise after it. The amounts that keep every band defined are one
     interval from 0 (a band stops being defined once the covered finish would absorb more than the room measured, and
     stays so). So: the end of that interval (doubling), its lowest point (ternary search; an amount outside the interval
     counts as infinitely long), then the smallest amount at or below the target (bisection), to 0.0001 m².
     0 when the average is already at or below the target; null when there is no predicted average (a band not
     measured, a product without tested α there, finishes that do not fit the room) or when even the lowest point stays
     above the target (no amount of this product reaches it). */
  function areaForAverage({ V, S = null, bands, item, others = [], targetRT, over, ceiling = null }) {
    const avgAt = x => AM.services.rt60Average.ofPrediction(predict({ V, S, bands, ceiling, treatment: { items: [...others, Object.assign({}, item, { areaM2: x })] } }).bands, over);
    const val = x => { const a = avgAt(x); return a.available ? a.value : Infinity; };
    const start = val(0);
    if (start === Infinity || !(targetRT > 0)) return null;
    if (start <= targetRT) return 0;
    let end = 1;
    while (end < 1e6 && val(end) !== Infinity) end *= 2;
    let lo = 0, hi = end;
    while (hi - lo > 1e-4) {
      const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
      if (val(m1) <= val(m2)) hi = m2; else lo = m1;
    }
    const lowest = (lo + hi) / 2;
    if (!(val(lowest) <= targetRT)) return null;
    let a = 0, b = lowest;
    while (b - a > 1e-4) {
      const mid = (a + b) / 2;
      if (val(mid) <= targetRT) b = mid; else a = mid;
    }
    return b;
  }

  AM.services.prediction = { kind: 'simplified-sabine', SABINE_LIMIT, LINED, ceilingAbsorption, predict, absorptionNeeded, areaFor, areaForAverage };
})(window.AM);
