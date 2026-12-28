/* Derived values shared across stages, so every screen reads the same numbers the same way.
   Measured values come only from a valid processing result. Predicted values come only from the prediction engine.
   Product data comes only from the catalog; the project stores ids and amounts, never product data. */
(function (AM) {
  'use strict';
  const W = AM.workflow, A = AM.acoustics;
  const { isNum } = AM.util;

  // The room's geometry, once every dimension is entered and within Room Setup's limits (its dimError); null before, so
  // no screen shows a volume Room Setup does not accept.
  const geometry = p => {
    if (!p) return null;
    const m = (W.get('room') || {}).model;
    return m && ['L', 'W', 'H'].some(k => m.dimError(k, p.room[k])) ? null : A.geometry(p.room);
  };
  // The project's target when it is complete: a range (preferred, min, max) or an upper limit only (form 'max').
  const target = p => {
    const t = p && p.target;
    return t && AM.services.target.complete(t) ? t : null;
  };
  // The value a treatment aims at: the preferred value, or the upper limit of an upper-limit target.
  const aim = t => AM.services.target.aim(t);
  // The latest valid take: what Processing, the take list, the decay curves and the diagnostics show. Not the room's
  // values, which come from every measured position (room).
  const measured = p => {
    const r = p && p.processing.result;
    return r && r.valid ? r : null;
  };

  /* ---------- measuring positions ---------- */
  // Where a take was made (recorded with it); takes from before positions were recorded count as P1.
  const posOf = r => (r && r.meta && r.meta.position) || (r && r.position) || 'P1';
  /* The latest VALID result at each position, in position order: [{ id, name, result }]. Processing keeps them in
     processing.positions; the current take always counts at its own position (projects measured before positions were
     kept have only that). An invalid take is never one of them. */
  function positionResults(p) {
    if (!p || !p.processing) return [];
    const map = Object.assign({}, p.processing.positions || {}), cur = p.processing.result;
    if (cur && cur.valid) map[posOf(cur)] = cur;
    return AM.demo.POSITIONS.filter(x => map[x.id] && map[x.id].valid).map(x => ({ id: x.id, name: x.name, result: map[x.id] }));
  }
  /* The room size was changed after measuring: the size in Room Setup is not the one a take in use was made with
     (meta.room, stored with each take since 17 December 2026; earlier takes have none and are never flagged). The target
     and the treatment follow the new size while the RT60 is still the old one's, so the verdict waits until the room is
     measured again or the user says it is the same room with its size corrected (store action keepForSize). Returns
     { was, now, positions } or null. */
  const SIZE_STEP = 0.015; // m: a change of 2 cm or more in one size
  function sizeChange(p) {
    const now = p && p.room ? geometry(p) : null;
    if (!now) return null;
    const off = positionResults(p).filter(e => { const r = e.result.meta && e.result.meta.room; return r && ['L', 'W', 'H'].some(k => Math.abs(r[k] - now[k]) > SIZE_STEP); });
    if (!off.length) return null;
    const was = off[0].result.meta.room;
    return { was: { L: was.L, W: was.W, H: was.H }, now: { L: now.L, W: now.W, H: now.H }, positions: off.map(e => e.id) };
  }
  /* The room as measured: per band, the arithmetic mean over the positions with a reliable value there
     (AM.services.spatial). Every room-wide value reads it: the averages, the assessment, the treatment amount, the
     prediction, the summaries and the report. null without a valid take. */
  const room = p => AM.services.spatial.aggregate(positionResults(p));
  /* Every position with what happened there: valid (its result is part of the room), waiting (recorded, not processed),
     invalid or failed (the latest take there gave no value, with the reason; an earlier valid one there is kept), or
     not measured. next: where the next take is needed; required: valid positions still needed (at least
     AM.services.spatial.MIN_POSITIONS). */
  function positions(p) {
    const valid = new Map(positionResults(p).map(e => [e.id, e.result]));
    const att = p.processing.attempt, fail = p.measurement.failed, rec = p.measurement.recording;
    const done = new Set([...valid.values()].map(r => r.recordingId));
    const waiting = rec && rec.status === 'captured' && !done.has(rec.id) && !(att && att.recordingId === rec.id) ? posOf(rec) : null;
    const rows = AM.demo.POSITIONS.map((x, i) => {
      const r = valid.get(x.id) || null, after = at => !r || String(at) > String(r.takenAt);
      const issues = [
        att && posOf(att.result || att) === x.id && after(att.takenAt) ? { kind: 'invalid', takenAt: att.takenAt, reason: att.reason || null } : null,
        fail && (fail.position || null) === x.id && after(fail.takenAt) ? { kind: 'failed', takenAt: fail.takenAt, reason: fail.reason || null } : null,
      ].filter(Boolean).sort((a, b) => (String(a.takenAt) < String(b.takenAt) ? 1 : -1));
      return { id: x.id, name: x.name, detail: x.detail, no: i + 1, result: r, issue: issues[0] || null, waiting: waiting === x.id,
        status: r ? 'valid' : waiting === x.id ? 'waiting' : issues[0] ? issues[0].kind : 'not-measured', current: p.setup.position === x.id };
    });
    const count = valid.size, need = Math.max(0, AM.services.spatial.MIN_POSITIONS - count);
    const next = rows.find(x => x.status !== 'valid') || null;
    return { rows, count, required: AM.services.spatial.MIN_POSITIONS, need, complete: need === 0, next: next ? next.id : null };
  }

  // The reference band's own RT60 (1000 Hz; null when no position has a value there), over the positions: band data, not the
  // room's overall RT60.
  const headlineMeasured = p => { const r = room(p); return r ? r.headline.rt60 : null; };
  /* Averages over the room's bands (AM.services.rt60Average). summaryRT60 is the RT60 of the room, the one number the app
     shows and judges: the average over the bands the room's target is set for (evaluation.js), when at least three bands
     have a value. averageRT60 (all bands, 125–4000 Hz) and midAverageRT60 (500–2000 Hz) are kept with the record only. */
  const averageRT60 = p => AM.services.rt60Average.of(room(p));
  const midAverageRT60 = p => AM.services.rt60Average.mid(room(p));
  // The bands the room's average is taken over, and why (AM.services.evaluation.policyFor).
  const policy = p => AM.services.evaluation.policyFor(p ? p.room : null, target(p));
  // The average over those bands: what the verdict, the treatment amount and the prediction are about.
  const summaryRT60 = p => AM.services.rt60Average.ofBands(room(p), policy(p).primary);
  // The bands the average is taken over (the policy's bands when it has none: what a plan is checked against).
  const summaryBands = p => { const a = summaryRT60(p); return a.available ? a.included.map(b => b.f) : policy(p).primary.slice(); };
  const bandList = fs => (fs.length < 2 ? fs.join('') : `${fs.slice(0, -1).join(', ')} and ${fs[fs.length - 1]}`);

  /* The background noise has changed since the current measurement was taken: a newer valid noise measurement differs
     from the one in force at the time by more than 6 dB. Returns the difference in dB, or null. */
  function noiseChange(p) {
    const m = measured(p), n = p && p.setup.noise, ref = m && m.meta && m.meta.noiseCheck;
    if (!m || !n || !ref || ref.takenAt === n.takenAt) return null;
    // The background at another position is no change at this one (each position is checked on its own).
    if (n.position && n.position !== posOf(m)) return null;
    // In the RT60 bands where both measurements have that level (a DC offset or rumble is no change in the room);
    // otherwise the unfiltered levels, as measurements from before the in-band level were compared.
    const both = ref.bandLeqDbfs != null && n.inBand && n.inBand.leqDbfs != null;
    const now = both ? n.inBand.leqDbfs : n.leqDbfs, then = both ? ref.bandLeqDbfs : ref.leqDbfs;
    if (now == null || then == null) return null;
    const d = now - then;
    return Math.abs(d) > 6 ? Math.round(d * 10) / 10 : null;
  }

  /* One treatment item resolved against the catalog:
       product + tested configuration (from the database)
       size, quantity or area, placement (from the project)
       α at the measurement's octave bands, from that configuration's one-third-octave data: the mean of the three
       values in each octave, at most 1.00 (catalog.getOctaveAbsorption), because the RT60 it is combined with is an
       octave-band value
     Every item keeps its own data. Items are only combined in the prediction. */
  function resolveItem(t, index) {
    const cat = AM.services.catalog;
    const product = t && t.productId ? cat.getProduct(t.productId) : null;
    if (!product) return null;
    const found = t.configurationId ? cat.getAcousticConfiguration(t.configurationId) : null;
    const configuration = found && found.productId === product.id ? found : null;
    const sizes = product.size.options.map((o, i) => Object.assign({ index: i }, o)).filter(o => isNum(o.areaM2) && o.areaM2 > 0);
    const mode = t.size === 'area' || !sizes.length ? 'area' : 'units';
    const size = mode === 'units' ? (sizes.find(o => String(o.index) === String(t.size)) || sizes[0]) : null;
    const qty = Math.max(0, t.quantity || 0);
    const areaM2 = mode === 'units' ? qty * size.areaM2 : Math.max(0, isNum(t.areaM2) ? t.areaM2 : 0);
    const bandsAlpha = configuration ? cat.getOctaveAbsorption(configuration.id, AM.demo.BANDS) : { values: {}, missing: AM.demo.BANDS.slice(), thirds: {}, capped: [] };
    return {
      id: t.id, index, no: index + 1, path: `treatment.items.${index}`, placement: t.placement || 'Walls', rawAreaM2: t.areaM2,
      product, configuration, complete: !!configuration, mode, sizes, size, quantity: qty, areaM2, alpha: bandsAlpha.values, missingBands: bandsAlpha.missing,
      amountBy: t.amountBy === 'app' ? 'app' : 'user', // who set the amount: the app (autoPlan) or the user
      recommendedConfig: t.recommendedConfig || null, // the mounting the app recommended when the product was chosen
      alphaThirds: bandsAlpha.thirds, alphaCapped: bandsAlpha.capped,
    };
  }
  const treatmentItems = p => ((p && p.treatment && p.treatment.items) || []).map(resolveItem).filter(Boolean);

  // The item being edited on the Treatment step: the active one, else the last one added.
  function treatmentSelection(p) {
    const items = treatmentItems(p);
    return items.find(i => i.id === p.treatment.active) || items[items.length - 1] || null;
  }

  // The whole plan. Only items with a tested configuration take part in the prediction.
  function treatmentPlan(p) {
    const items = treatmentItems(p), complete = items.filter(i => i.complete);
    return { items, complete, incomplete: items.filter(i => !i.complete), areaM2: complete.reduce((s, i) => s + i.areaM2, 0) };
  }

  /* The first thing that keeps the plan from being used, as a sentence for the user; null when every product has a
     tested configuration, an amount, and α in every band the prediction is judged in (the bands of the room's summary,
     summaryBands). Checked on Treatment, Predicted Result and Final Result. */
  function planProblem(p) {
    const plan = treatmentPlan(p);
    const open = plan.incomplete[0];
    if (open) return `Choose a tested configuration for #${open.no} ${open.product.name}, or remove it.`;
    // A product tested without a value in a band the room is judged in cannot be predicted: said before its amount.
    const used = summaryBands(p);
    const gap = plan.items.find(i => used.some(f => i.missingBands.includes(f)));
    if (gap) return `#${gap.no} ${gap.product.name}: this version's test has no absorption value at ${bandList(used.filter(f => gap.missingBands.includes(f)))} Hz, which this room is judged on (${policy(p).short}), so its effect cannot be predicted. Choose another version or mounting, or another product.`;
    // An amount of none is a problem only when the user set it: the app may find that the others are enough (autoPlan).
    const empty = plan.complete.find(i => !(i.areaM2 > 0)) && plan.complete.every(i => !(i.areaM2 > 0)) ? plan.complete[0] : plan.complete.find(i => !(i.areaM2 > 0) && i.amountBy === 'user');
    if (empty) return `Set ${empty.mode === 'units' ? 'how many panels of' : 'the area of'} #${empty.no} ${empty.product.name}, or remove it.`;
    // More treatment than the surface it goes on (overfill): the panels do not fit, so there is nothing to predict.
    const over = overfill(p);
    if (over) return over;
    // The covered finishes' library absorption does not fit the measured room in a band the average needs (prediction.js).
    const raw = predictionRaw(p), clash = raw && raw.checks.find(c => c.id === 'covered-exceeds-measured' && c.bands.some(f => used.includes(f)));
    return clash ? clash.text : null;
  }
  // More treatment than a surface holds, as a sentence for the user (null when everything fits). A product on Wall 1 also
  // takes room on the walls, and one on the walls on the walls and ceiling (coverage).
  function overfill(p) {
    const over = coverage(p).find(c => c.over);
    return over ? `The treatment on ${/^Wall \d+$/.test(over.label) ? over.label : `the ${over.label.toLowerCase()}`} (${AM.util.fmt.m2(over.areaM2)}${over.count > 1 ? `, ${over.count} products` : ''}) is more than its free surface (${AM.util.fmt.m2(over.surfaceM2)}), so it cannot be predicted. Reduce the amount or change the placement.` : null;
  }

  /* The RT60 after treatment: the MEASURED room with the complete treatment plan (the room's own RT60 is never
     predicted; it is measured). Also each item on its own, so the plan can show what each product contributes and what
     they achieve together. */
  // What an item covers, from the room's surfaces: the finish's α per band where the surfaces say what it is (no surface
  // counted twice), else null (the prediction then says the covered finish is not known).
  const covered = (p, item) => { const c = AM.services.surfaces.coveredBy(p.room, item.placement); return c.known ? c : null; };

  // What the prediction needs to know of one item: its area and tested α, what it covers (a cloud hangs below the ceiling and
  // covers nothing), and how much of it goes on the ceiling. The one place it is put together, so every amount, ranking and
  // prediction in the app is worked out alike.
  const NOTHING = Object.fromEntries(AM.demo.BANDS.map(f => [f, 0]));
  const hangs = item => (AM.services.solutions.ofProduct(item.product.id) || {}).category === 'clouds';
  function predictionInput(p, item, areaM2 = item.areaM2) {
    const SF = AM.services.surfaces, hung = hangs(item), c = hung ? null : covered(p, item), keys = SF.placementKeys(item.placement, p.room), up = keys.filter(k => /^ceiling/.test(k));
    const free = ks => ks.reduce((s, k) => s + (SF.surfaceModel(p.room, k).availableM2 || 0), 0), all = up.length && up.length < keys.length ? free(keys) : 0;
    return { areaM2, alpha: item.alpha, coveredAlpha: hung ? NOTHING : c ? c.alpha : null, hung, onCeiling: !up.length ? 0 : up.length === keys.length ? 1 : all > 0 ? free(up) / all : 0 };
  }
  // The ceiling, and what of it already carries a strong absorber that the products do not cover (tested α of 0.4 or more in the middle).
  function ceilingOf(p) {
    const SF = AM.services.surfaces, ss = SF.ceilingKeysOf(p.room).map(k => SF.surfaceModel(p.room, k));
    const strong = x => !x.free && x.alpha && isNum(x.alpha.values[500]) && isNum(x.alpha.values[1000]) && (x.alpha.values[500] + x.alpha.values[1000]) / 2 >= 0.4;
    return { areaM2: ss.reduce((s, x) => s + (x.grossM2 || 0), 0), treatedM2: ss.reduce((s, x) => s + x.parts.filter(strong).reduce((n, y) => n + y.areaM2, 0), 0) };
  }
  const runPrediction = (p, m, g, list) => AM.services.prediction.predict({ V: g.V, S: g.total, bands: m.bands, treatment: { items: list.map(i => predictionInput(p, i)) }, referenceBand: m.referenceBand, ceiling: ceilingOf(p) });
  // The prediction as computed, even when it gives no predicted average (planProblem says why).
  function predictionRaw(p) {
    const r = room(p), g = geometry(p), plan = treatmentPlan(p);
    return r && g && plan.complete.length ? runPrediction(p, r, g, plan.complete) : null;
  }
  /* The prediction, from the room as measured at every position (room), with its room-wide values: measured, the
     room's summary (summaryRT60: the average over the bands its criterion sets); predicted, the predicted average over
     exactly those bands (AM.services.rt60Average.ofPrediction), so the two compare like with like. null without both:
     a band without a value never gives a partial predicted average, and the 1000 Hz row (headline, kept as that band's
     own data) never stands in for it. verdict: the predicted average judged by the same rule as the measured room
     (AM.services.evaluation), predictedStatus its status. allBands: the predicted average over the bands the measured
     all-band average used (stored with the report form), or null. Each item: its added absorption at the reference
     band, and alonePredicted, the predicted summary with that item alone. null too while the products do not fit on
     their surfaces (overfill): a result for panels that cannot be put up would mislead. */
  function prediction(p) {
    const r = room(p), g = geometry(p), plan = treatmentPlan(p), RA = AM.services.rt60Average, EV = AM.services.evaluation;
    if (!r || !g || !plan.complete.length || overfill(p)) return null;
    const pol = policy(p), measuredAverage = RA.ofBands(r, pol.primary);
    if (!measuredAverage.available) return null;
    const run = list => runPrediction(p, r, g, list);
    const out = run(plan.complete), used = measuredAverage.included.map(b => b.f);
    out.average = RA.ofPrediction(out.bands, used);
    if (!out.average.available) return null;
    const all = RA.of(r), allBands = all.available ? RA.ofPrediction(out.bands, all.included.map(b => b.f)) : null;
    Object.assign(out, { policy: pol, measuredAverage, measured: measuredAverage.value, predicted: out.average.value, plan, allBands: allBands && allBands.available ? allBands : null });
    const t = target(p);
    if (t) {
      out.verdict = EV.sized(EV.verdict(out.average, t, pol), sizeChange(p));
      out.predictedStatus = out.verdict.status;
    }
    out.items = plan.complete.map((it, k) => {
      const alone = RA.ofPrediction(run([it]).bands, used);
      return Object.assign({}, it, { addedA: out.headline ? out.headline.items[k].addedA : null, alonePredicted: alone.available ? alone.value : null });
    });
    return out;
  }
  // Why there is no prediction, as a sentence for the user (null when there is one, or when none is needed).
  function predictionMissing(p) {
    if (prediction(p) || noTreatment(p)) return null;
    if (!room(p)) return 'The prediction needs a valid measurement. Measure the room in Acoustic Measurement.';
    if (!target(p)) return 'The prediction needs a target. Set it in Target / Ideal RT60.';
    if (!geometry(p)) return 'The prediction needs the room size. Check the length, width and height in Room Setup.';
    if (!treatmentItems(p).length) return 'Choose a product in Treatment: the room needs treatment, and the prediction is made from the products chosen there.';
    return planProblem(p) || 'The prediction needs a complete treatment plan. Check it in Treatment.';
  }
  // A prediction exists once the user has reached Treatment.
  const predictionStarted = (p, current) => !!p && (W.isDone(p, 'treatment') || current === 'treatment');

  /* The room against its target (AM.services.evaluation), from the room as measured at every position (room):
       policy     the bands the average is taken over, and where that comes from (e.g. 250–2000 Hz for DIN 18041 group A)
       summary    the average over those bands: the RT60 of the room (rt, diff)
       verdict    that average within the target or not: status above | within | below. Nothing else decides
       bands      the value of every band, whether it is part of the average, and how many positions it rests on
       explanation  the verdict in plain words
       average    the all-band average (125–4000 Hz) and mid (500–2000 Hz): kept for the record, not shown or judged
       positions  how many valid positions the room rests on; provisional while fewer than the session needs
       ref        the reference band's own result over the positions (1000 Hz; rt null when no position has a value there)
     Without the average (fewer than three bands measured): available false, no status, and the reason. null without a valid
     measurement or a target. */
  function assessment(p) {
    const r = room(p), t = target(p);
    if (!r || !t) return null;
    const EV = AM.services.evaluation, RA = AM.services.rt60Average, pol = policy(p);
    const summary = RA.ofBands(r, pol.primary), avg = RA.of(r), mid = RA.mid(r);
    const used = summary.included.map(b => b.f), bands = EV.bandRows(Object.fromEntries(r.bands.map(b => [b.f, RA.eligible(b) ? b.rt60 : null])), pol, used)
      .map(row => { const b = r.bands.find(x => x.f === row.f); return Object.assign(row, { n: b ? b.n : 0, of: b ? b.of : r.count }); });
    const changed = sizeChange(p), verdict = EV.sized(EV.verdict(summary, t, pol), changed);
    const out = {
      target: t, policy: pol, summary, average: avg, available: summary.available, reason: summary.available ? null : summary.reason, bands,
      verdict, explanation: EV.explain(verdict, t, pol), mid,
      ref: { f: r.referenceBand, rt: r.headline.rt60, method: r.headline.method, confidence: r.headline.confidence },
      positions: { valid: r.count, required: r.minimum, complete: r.complete },
      // Bands of the average that rest on fewer positions than the session needs (ISO 3382-2's survey method needs two
      // source-microphone combinations for every result).
      thinBands: bands.filter(b => b.inMean && b.rt != null && b.n < r.minimum).map(b => b.f),
    };
    // Provisional while fewer positions than the session needs were measured, or while fewer than three bands of the
    // average were measured at enough of them (the 3-band rule).
    // So is one whose room size was changed after measuring.
    out.sizeChange = changed;
    out.provisional = !!out.sizeChange || !r.complete || (summary.available && summary.n - out.thinBands.length < RA.MIN_BANDS);
    // blocked: a short sentence for the step's action bar.
    if (!summary.available) return Object.assign(out, { rt: null, diff: null, status: null, reliability: null, blocked: `No RT60 for this room: fewer than ${RA.MIN_BANDS} pitches were measured reliably. Measure again.` });
    return Object.assign(out, { rt: summary.value, diff: summary.value - aim(t), status: verdict.status, reliability: reliability(r, out) });
  }

  /* How far the result can be relied on, in one word and its first reason, from what the room's values rest on. It
     changes no value. Over the bands of the average:
       limited  fewer positions than the session needs; or the low pitches missing from an average that is not above the
                target (evaluation.js: the verdict is then not confirmed)
       fair     a band of the average with no value (left out: the 3-band rule); one at fewer positions than needed; positions
                that differ by more than SPREAD in a band (ISO 3382-2 expects the survey method to be within about 10 % in
                octave bands, so two positions within that of the room's value differ by up to 20 %); a band whose decay
                carries a note or could not be checked over 30 dB (quality Fair)
       good     none of these */
  const SPREAD = 0.2;
  function reliability(r, a) {
    if (a.sizeChange) return { level: 'limited', word: 'Limited', reason: 'The room size was changed after measuring.' };
    const fmt = AM.util.fmt, hz = fmt.hzList;
    const judged = a.verdict.used.map(f => r.bands.find(x => x.f === f)).filter(Boolean), missing = a.verdict.leftOut;
    if (!r.complete) return { level: 'limited', word: 'Limited', reason: `Measured at ${r.count} position${r.count > 1 ? 's' : ''} only. Measure at least ${r.minimum} for a firm result.` };
    if (!a.verdict.confirmed) return { level: 'limited', word: 'Limited', reason: `${a.verdict.open.text}, so the average is over the other ${judged.length} pitches.` };
    if (missing.length) return { level: 'fair', word: 'Fair', reason: `${hz(missing)} could not be measured, so the average is over the other ${judged.length} pitches.` };
    if (a.thinBands.length) {
      const at = fmt.list([...new Set(r.bands.filter(b => a.thinBands.includes(b.f)).flatMap(b => b.values.filter(v => v.rt60 == null).map(v => v.position)))]);
      return { level: 'fair', word: 'Fair', reason: `${hz(a.thinBands)} ${a.thinBands.length > 1 ? 'have' : 'has'} no value at ${at}. Measure ${at} again.` };
    }
    const wide = judged.filter(b => b.spread != null && b.rt60 > 0 && b.spread / b.rt60 > SPREAD).sort((x, y) => y.spread / y.rt60 - x.spread / x.rt60)[0];
    if (wide) return { level: 'fair', word: 'Fair', reason: `The positions differ by ${Math.round(100 * wide.spread / wide.rt60)} % at ${fmt.hz(wide.f)}. Measuring another position makes the average firmer.` };
    const fair = judged.filter(b => b.quality !== 'Good').map(b => b.f);
    if (fair.length) return { level: 'fair', word: 'Fair', reason: `At ${hz(fair)} the decay carries a note or could not be double-checked. Results shows why.` };
    return { level: 'good', word: 'Good', reason: `Every pitch of the average was measured cleanly at ${r.count} positions, and the positions agree.` };
  }

  /* The six bands in three groups anyone recognises, to name a pitch in plain words (Processing) and to show how well a
     product absorbs low, middle and high sounds (Treatment). The room's result is never given per group: it is one
     average. */
  const GROUPS = [
    { id: 'low', label: 'Low sounds', example: 'Footsteps, AC hum', icon: 'wave', bands: [125, 250] },
    { id: 'voices', label: 'Voices', example: 'People talking', icon: 'users', bands: [500, 1000, 2000] },
    { id: 'high', label: 'High sounds', example: 'Keyboard clicks, clinking cups', icon: 'sparkles', bands: [4000] },
  ];
  // Sabine's equivalent absorption that would bring the room's average RT60 to the target's aim (the preferred value, or
  // the upper limit of an upper-limit target). null without it.
  function absorptionGap(p) {
    const a = assessment(p), g = geometry(p);
    return a && a.available && g ? AM.services.prediction.absorptionNeeded(g.V, a.rt, aim(a.target)) : null;
  }

  /* Amount of one item (default: the one being edited) at which the room meets its target, with the other items of the plan
     as they are: the amount that brings the predicted average to the target's aim (the preferred value, or the upper limit;
     prediction.areaForAverage: the same model and bands as the prediction), or, where that amount does not pass (the limit
     itself is not inside an open range), the smallest that does (a scan up to twice the room's surface, then bisection to
     0.01 m²). null when there is no average or no amount reaches the target. meets false: no whole number of panels does it
     (one more takes the average below the range, one fewer leaves it above): { areaM2, units, meets, itemId, withOthers }. */
  function treatmentForTarget(p, item) {
    const sel = item || treatmentSelection(p);
    if (!sel || !sel.complete) return null;
    return cached('goal', p, [sel.id, sel.configuration.id, sel.placement, sel.mode, sel.size && sel.size.index], () => goalFor(p, sel));
  }
  function goalFor(p, sel) {
    const r = room(p), t = target(p), g = geometry(p);
    if (!r || !t || !g) return null;
    const input = i => predictionInput(p, i), ceiling = ceilingOf(p);
    const others = treatmentPlan(p).complete.filter(i => i.id !== sel.id);
    if (!summaryRT60(p).available) return null;
    const P = AM.services.prediction, EV = AM.services.evaluation, RA = AM.services.rt60Average, pol = policy(p), over = summaryBands(p);
    const othersIn = others.map(input), mineIn = input(sel);
    const verdictAt = x => {
      const pr = P.predict({ V: g.V, S: g.total, bands: r.bands, treatment: { items: [...othersIn, Object.assign({}, mineIn, { areaM2: x })] }, referenceBand: AM.demo.REFERENCE_BAND, ceiling });
      return EV.verdict(RA.ofPrediction(pr.bands, over), t, pol);
    };
    const ok = x => { const v = verdictAt(x); return v.available && v.status === 'within'; };
    const avgArea = P.areaForAverage({ V: g.V, S: g.total, bands: r.bands, item: mineIn, others: othersIn, targetRT: aim(t), over, ceiling });
    let area = avgArea != null && ok(avgArea) ? avgArea : null;
    if (area == null && !ok(0)) {
      const top = Math.max(1, 2 * g.total), n = 400;
      let prev = 0;
      for (let k = 1; k <= n && area == null; k++) { const x = top * k / n; if (ok(x)) area = x; else prev = x; }
      if (area != null) { let a = prev; while (area - a > 0.01) { const m = (a + area) / 2; if (ok(m)) area = m; else a = m; } }
      // Sold in whole panels: the areas that meet the target can lie between two steps above and still hold a whole
      // number of panels, so every count is tried.
      else if (sel.size) for (let k = 1, a = sel.size.areaM2; k * a <= top && area == null; k++) if (ok(k * a)) area = k * a;
    }
    const units = x => (sel.size ? Math.ceil(x / sel.size.areaM2 - 1e-9) : null), base = { itemId: sel.id, withOthers: others.some(i => i.areaM2 > 0) };
    if (area != null && sel.size) {
      // Sold in whole panels: the whole number at or next to that area that meets the target, if one does.
      const a = sel.size.areaM2, c = units(area), n = [c, c - 1, c + 1].find(k => k >= 1 && ok(k * a));
      return Object.assign({ areaM2: (n || c) * a, units: n || c, meets: n != null }, base);
    }
    return area != null ? Object.assign({ areaM2: area, units: units(area), meets: true }, base) : null;
  }

  /* ---------- automatic treatment: the mounting and the amount the app suggests ----------
     The user chooses a product; the app chooses the tested mounting that does best in this room and the amount needed,
     and both can be changed. Everything uses the same prediction and verdict as above: the average decides. */
  /* The amounts the app suggests, for every product in the plan at once (so a mix of products is worked out together).
     Products whose amount the user set stay as set; `also` (an item id) is included as the app's even when the user set it
     (the suggestion shown beside the user's amount).
     The best amounts are, in this order: the average within the target; then the least material; otherwise the average
     closest to the aim.
     Safety margin: the least amount that passes can pass by a thousandth of a second, less than any room is known to.
     So where the target is met, the search is made again with the upper limit 5 % lower (MARGINS), then 2.5 %, and
     that amount is taken when it costs little more: at most a quarter more material, or one panel (or 1 m²) more.
     Otherwise the least amount stays, and the screens say that it only just passes (headroom). Each product stays within the
     free surface where it goes, shared with the others placed there. Search: a grid over the amounts (every pair of
     the app's products together when there are two or fewer, else one product at a time, a few rounds), then a finer
     step around the best: whole panels, or 0.1 m².
     Returns { [itemId]: { areaM2, quantity, capM2, capped } } for the app's products, best: the score reached, and margin:
     the safety margin kept (0.05, 0.025 or 0). */
  const MARGINS = [0.05, 0.025], EXTRA = 1.25;
  // The average against the target's upper limit: { value, max, by (s), share (of the limit) } or null.
  const underLimit = (avg, t) => (isNum(avg) && isNum(t.max) ? { value: avg, max: t.max, by: t.max - avg, share: (t.max - avg) / t.max } : null);
  // How closely the plan as it is now passes: the room left under the limit after treatment, tight under half the margin
  // aimed at.
  function headroom(p) {
    const pr = prediction(p);
    if (!pr || !pr.verdict || pr.predictedStatus !== 'within') return null;
    const x = underLimit(pr.predicted, target(p));
    return x ? Object.assign(x, { tight: x.share < MARGINS[MARGINS.length - 1] - 1e-9 }) : null;
  }
  // Results are kept for the same inputs (room, target, measured values, plan), so a screen drawn again is instant.
  const planCache = new Map();
  function cached(kind, p, extra, fn) {
    // The measured room enters by its values, band by band (not by take ids, which a test or an import may lack).
    // Where a door, a window or a piece was dragged to (at, spots) changes no result, so it does not count here.
    const r = room(p), key = JSON.stringify([kind, extra, p.room, p.target, r ? r.bands.map(b => [b.f, b.rt60, b.n]) : null, p.treatment.items], (k, v) => (k === 'at' || k === 'spots' || k === 'equipmentAt' ? undefined : v));
    if (planCache.has(key)) return planCache.get(key);
    const v = fn();
    planCache.set(key, v);
    if (planCache.size > 80) planCache.delete(planCache.keys().next().value);
    return v;
  }
  function autoPlan(p, also, quick) {
    // A product without a tested value in a band the room is judged in cannot be predicted: it is left out of the search
    // (planProblem says so), so the others are still worked out.
    const used = summaryBands(p), predictable = it => !used.some(f => it.missingBands.includes(f));
    const items = treatmentPlan(p).complete.filter(predictable), mine = also ? items.find(it => it.id === also) : null;
    // The app's amount for one product the user set (shown beside theirs): that product alone, the others as they are.
    const auto = mine && mine.amountBy === 'user' ? [mine] : items.filter(it => it.amountBy === 'app');
    const key = auto.map(it => it.id).join(',');
    return cached(quick ? 'plan-quick' : 'plan', p, key, () => searchPlan(p, items, auto, quick));
  }
  function searchPlan(p, items, auto, quick) {
    const a = assessment(p), t = target(p), r = room(p), g = geometry(p);
    if (!auto.length || !a || !a.available || !t || !r || !g) return {};
    const P = AM.services.prediction, EV = AM.services.evaluation, RA = AM.services.rt60Average, pol = policy(p), over = summaryBands(p);
    const SF = AM.services.surfaces, freeOf = pl => { const f = SF.coveredBy(p.room, pl).freeM2; return isNum(f) ? f : null; };
    const am = Object.fromEntries(items.map(it => [it.id, auto.includes(it) ? 0 : it.areaM2]));
    const fixed = items.map(i => predictionInput(p, i)), ceiling = ceilingOf(p), inputs = () => fixed.map((x, k) => Object.assign({}, x, { areaM2: am[items[k].id] }));
    let margin = 0, close = null; // the safety margin searched for, and the room left under the limit by the last plan scored
    const score = () => {
      const pr = P.predict({ V: g.V, S: g.total, bands: r.bands, treatment: { items: inputs() }, referenceBand: AM.demo.REFERENCE_BAND, ceiling });
      const avg = RA.ofPrediction(pr.bands, over), total = Object.values(am).reduce((s, x) => s + x, 0);
      if (!avg.available) return [99, 9, total];
      const v = EV.verdict(avg, t, pol);
      if (v.status !== 'within') return [1, Math.abs(avg.value - aim(t)), total];
      close = underLimit(avg.value, t);
      const short = close && margin ? margin - close.share : 0;
      return short > 1e-9 ? [0.5, short, total] : [0, 0, total];
    };
    const better = (x, y) => (x[0] !== y[0] ? x[0] < y[0] : x[0] === 0 ? x[2] < y[2] - 1e-9 : Math.abs(x[1] - y[1]) > 1e-6 ? x[1] < y[1] : x[2] < y[2] - 1e-9);
    // The most an item can take: the free surface where it goes, less what the other products there take now; and the
    // same for every larger placement it is part of (Wall 1 is part of the walls, the walls of the walls and ceiling).
    const pls = SF.placementsFor(p.room), freeAt = new Map(pls.map(q => [q.value, freeOf(q.value)]));
    const keysOf = new Map(items.map(o => [o.id, SF.placementKeys(o.placement, p.room)]));
    const capOf = it => {
      if (freeOf(it.placement) == null) return Math.max(4 * g.total, 1);
      const mine = keysOf.get(it.id), caps = pls.filter(q => inside(mine, q.keys)).map(q => (freeAt.get(q.value) || 0) - items.filter(o => o.id !== it.id && inside(keysOf.get(o.id), q.keys)).reduce((s, o) => s + am[o.id], 0));
      return Math.max(0, caps.length ? Math.min(...caps) : freeOf(it.placement));
    };
    const unit = it => (it.mode === 'units' ? it.size.areaM2 : 0.1);
    const snap = (it, x) => { const u = unit(it), cap = capOf(it); const n = Math.floor(Math.min(x, cap) / u + 1e-9); return Math.max(0, n * u); };
    const steps = (it, n) => { const cap = capOf(it), u = unit(it), k = Math.max(1, Math.ceil(cap / u / n)); const out = []; for (let x = 0; x <= cap + 1e-9; x += k * u) out.push(snap(it, x)); out.push(snap(it, cap)); return [...new Set(out)]; };
    let best;
    const tryAt = (it, x) => { const was = am[it.id]; am[it.id] = x; const s = score(); if (better(s, best)) { best = s; return true; } am[it.id] = was; return false; };
    const search = () => {
      auto.forEach(it => { am[it.id] = 0; });
      best = score();
      if (auto.length <= 2) {
        // Every pair of amounts on a coarse grid, then each amount finely around the best.
        const [A, B] = auto, n = quick ? 12 : B ? 20 : 40, gridA = steps(A, n), gridB = B ? steps(B, n) : [0];
        let top = null;
        for (const xa of gridA) for (const xb of gridB) {
          am[A.id] = xa; if (B) am[B.id] = xb;
          if (B && (am[B.id] > capOf(B) + 1e-9 || am[A.id] > capOf(A) + 1e-9)) continue;
          const s = score();
          if (!top || better(s, top.s)) top = { s, xa, xb };
        }
        am[A.id] = top.xa; if (B) am[B.id] = top.xb; best = top.s;
      } else {
        for (let round = 0; round < 4; round++) {
          let moved = false;
          for (const it of auto) for (const x of steps(it, quick ? 12 : 30)) moved = tryAt(it, x) || moved;
          if (!moved) break;
        }
      }
      for (let round = 0; round < (quick ? 0 : 3); round++) {
        let moved = false;
        for (const it of auto) {
          const u = unit(it), coarse = Math.max(u, capOf(it) / (auto.length === 2 ? 20 : 40) + u);
          for (let x = Math.max(0, am[it.id] - coarse); x <= am[it.id] + coarse + 1e-9; x += u) moved = tryAt(it, snap(it, x)) || moved;
        }
        if (!moved) break;
      }
      score(); // so `close` is the best plan's
      return Object.assign({}, am);
    };
    const put = plan => auto.forEach(it => { am[it.id] = plan[it.id]; }), used = plan => auto.reduce((s, it) => s + plan[it.id], 0);
    let plan = search(), kept = close && best[0] === 0 && close.share >= MARGINS[0] - 1e-9 ? MARGINS[0] : 0;
    const base = best, least = used(plan), most = Math.max(EXTRA * least, least + Math.max(1, ...auto.filter(it => it.mode === 'units').map(it => it.size.areaM2)));
    if (base[0] === 0 && least > 0 && !kept) {
      const near = close ? close.share : 0;
      for (const m of MARGINS) {
        if (near >= m - 1e-9) { kept = m; break; } // the least amount has this much already
        if (quick) continue; // a coarse pass only ranks the mountings
        margin = m;
        const safer = search();
        if (best[0] === 0 && used(safer) <= most + 1e-9) { plan = safer; kept = m; break; }
      }
      margin = 0; put(plan); best = score();
    }
    const out = { best, margin: kept };
    auto.forEach(it => { const cap = capOf(it); out[it.id] = { areaM2: am[it.id], quantity: it.mode === 'units' ? Math.round(am[it.id] / it.size.areaM2) : null, capM2: cap, capped: best[0] > 0 && am[it.id] >= cap - unit(it) + 1e-9 }; });
    return out;
  }
  /* The amount the app suggests for one item (autoPlan, with this item as the app's), for the screens:
     { mode, quantity, areaM2, capped, availableM2, needed, meets, goal } | null for an item without a tested
     configuration. meets: with the app's amounts the plan meets the target;
     what the screens may promise for "the app's amount". margin: the safety margin kept under the limit (autoPlan).
     goal: the least of this product alone that meets the target
     (treatmentForTarget), for the written-out calculation: it can be more than the free surface allows. */
  function autoAmount(p, item) {
    if (!item || !item.complete) return null;
    const a = assessment(p), plan = autoPlan(p, item.amountBy === 'app' ? null : item.id), mine = plan[item.id];
    if (!mine) return null;
    return { mode: item.mode, quantity: mine.quantity, areaM2: mine.areaM2, capped: mine.capped, availableM2: mine.capM2,
      needed: !!(a && a.available && a.status === 'above'), meets: !!(plan.best && plan.best[0] === 0), margin: plan.margin || 0,
      goal: a && a.available ? treatmentForTarget(p, item) : null };
  }
  /* What a product starts with when it is chosen: its panel size and, for a product made only for ceilings or only for
     walls, where it goes. The size is the first listed one that stands upright on the room's walls, as the drawing of the
     room places it (AM.services.placement: at most the wall height less 0.1 m): a 1200 × 2800 mm panel listed first is not
     chosen for a 2.8 m high room when a 1200 × 2400 mm one is listed too. Without a room height, for a ceiling-only
     product, or when no size fits, the first listed size stays (null). */
  function startItem(p, product) {
    const opts = product.size.options, ok = o => isNum(o.areaM2) && o.areaM2 > 0, hasSizes = opts.some(ok), cfgs = AM.services.catalog.getAcousticConfigurations(product.id);
    const fresh = { productId: product.id, configurationId: cfgs.length === 1 ? cfgs[0].id : null, size: hasSizes ? null : 'area', areaM2: null, quantity: 0, amountBy: 'app' };
    const where = (product.application && product.application.surfaces) || [];
    if (where.length && where.every(x => x === 'Ceiling')) fresh.placement = 'Ceiling';
    else if (where.length && where.every(x => x === 'Wall')) fresh.placement = 'Walls';
    const H = p.room && p.room.H;
    if (hasSizes && fresh.placement !== 'Ceiling' && isNum(H) && H > 0) {
      const first = opts.findIndex(ok), stands = o => ok(o) && isNum(o.lengthMm) && o.lengthMm / 1000 <= H - 0.1, fit = opts.findIndex(stands);
      if (fit >= 0 && fit !== first && !stands(opts[first])) fresh.size = String(fit);
    }
    return fresh;
  }
  /* Every product of the list that can meet the target on its own in this room, with the safety margin (5 %, else 2.5 %) and
     within the free surface, where the plan's product goes now: [{ productId, areaM2 }], least material first. One product, its best
     tested mounting, the least whole number of panels (or 0.1 m²): more of one product only shortens every band's RT60, so
     the least amount is found by halving. Kept for the same room, target, measurement and place. */
  const scanCache = new Map();
  function scanProducts(p, placement) {
    const r = room(p), t = target(p), g = geometry(p), CAT = AM.services.catalog, P = AM.services.prediction, EV = AM.services.evaluation, RA = AM.services.rt60Average, SF = AM.services.surfaces;
    if (!r || !t || !g) return [];
    const key = JSON.stringify([placement, p.room, t, r.bands.map(b => [b.f, b.rt60])]);
    if (scanCache.has(key)) return scanCache.get(key);
    const pol = policy(p), over = summaryBands(p), keys = SF.placementKeys(placement, p.room), under = SF.coveredBy(p.room, placement), ceiling = ceilingOf(p);
    const needs = [keys.some(k => /^wall/.test(k)) ? 'Wall' : null, keys.some(k => /^ceiling/.test(k)) ? 'Ceiling' : null].filter(Boolean), out = [];
    if (isNum(under.freeM2) && needs.length) CAT.getProducts().forEach(product => {
      const where = (product.application && product.application.surfaces) || [];
      if (!needs.every(x => where.includes(x))) return;
      const fresh = startItem(p, product);
      let best = null;
      CAT.getAcousticConfigurations(product.id).forEach(c => {
        const it = resolveItem(Object.assign({}, fresh, { configurationId: c.id, placement }), 0);
        if (!it || !it.complete || over.some(f => it.missingBands.includes(f))) return;
        const one = predictionInput(p, it), u = it.mode === 'units' ? it.size.areaM2 : 0.1, most = Math.floor(under.freeM2 / u + 1e-9);
        const at = n => {
          const pr = P.predict({ V: g.V, S: g.total, bands: r.bands, treatment: { items: [Object.assign({}, one, { areaM2: n * u })] }, referenceBand: AM.demo.REFERENCE_BAND, ceiling }), avg = RA.ofPrediction(pr.bands, over);
          if (!avg.available) return null;
          const v = EV.verdict(avg, t, pol), x = underLimit(avg.value, t);
          return { share: x ? x.share : -1, meets: v.status === 'within' };
        };
        const full = at(most), want = MARGINS.find(m => full && full.share >= m - 1e-9);
        if (want == null) return;
        let lo = 0, n = most;
        while (n - lo > 1) { const m = Math.floor((lo + n) / 2), x = at(m); if (x && x.share >= want - 1e-9) n = m; else lo = m; }
        const x = at(n);
        if (x && x.meets && (!best || n * u < best.areaM2 - 1e-9)) best = { productId: product.id, areaM2: n * u };
      });
      if (best) out.push(best);
    });
    out.sort((x, y) => x.areaM2 - y.areaM2);
    scanCache.set(key, out);
    if (scanCache.size > 12) scanCache.delete(scanCache.keys().next().value);
    return out;
  }
  /* A better product for this room than the one chosen, when the plan is that one product: one that meets the target where
     it cannot, or that meets it with at most 60 % of its area (and at least 2 m² less). One of the same family (another
     thickness or version) goes first when it needs at most a quarter more than the best; then any other finished product
     there, then one for the other surface (walls or ceiling); polyester wool and infill, which are soft boards and no
     finished panels, only after those (or for a plan that already is one). The amount is what the app would
     set after the change. { kind: 'meets' | 'less', productId, name, version, soft, where, mode, quantity, areaM2,
     insteadOf: { quantity, areaM2 } }, { kind: 'none' } when the product cannot and no product of the list can on its
     own, or null. */
  function betterProduct(p) {
    const plan = treatmentPlan(p), it = plan.items.length === 1 ? plan.complete[0] : null, a = assessment(p);
    if (!it || !a || !a.available || a.status !== 'above') return null;
    const amt = autoAmount(p, it);
    if (!amt) return null;
    return cached('better', p, [it.id, it.placement], () => {
      const SOL = AM.services.solutions, CAT = AM.services.catalog, solOf = id => SOL.ofProduct(id) || {}, mine = solOf(it.product.id), soft = id => solOf(id).category === 'wool';
      const fits = x => x.productId !== it.product.id && (!amt.meets || (x.areaM2 <= 0.6 * amt.areaM2 + 1e-9 && amt.areaM2 - x.areaM2 >= 2));
      // Where the product goes now, then (only when it cannot meet the target there) the other surface.
      const here = scanProducts(p, it.placement), other = amt.meets ? null : it.placement === 'Ceiling' ? 'Walls' : 'Ceiling';
      const there = other ? scanProducts(p, other) : [];
      const pickOf = (list, want) => {
        const xs = list.filter(x => fits(x) && (soft(it.product.id) || soft(x.productId) === want));
        return xs.find(x => x.areaM2 <= 1.25 * xs[0].areaM2 && solOf(x.productId).key === mine.key) || xs[0] || null;
      };
      const pick = pickOf(here, false) || pickOf(there, false) || pickOf(here, true) || pickOf(there, true);
      if (!pick) return amt.meets || here.length ? null : { kind: 'none' };
      const product = CAT.getProduct(pick.productId), where = here.includes(pick) ? it.placement : other, raw = Object.assign({}, p.treatment.items[it.index], startItem(p, product), { placement: where }), with1 = x => Object.assign({}, p, { treatment: Object.assign({}, p.treatment, { items: [x] }) });
      raw.configurationId = rankConfigs(with1(raw), resolveItem(raw, 0)) || raw.configurationId;
      const q = with1(raw), now = autoAmount(q, resolveItem(raw, 0));
      if (!now || !now.meets || (amt.meets && now.areaM2 > 0.6 * amt.areaM2 + 1e-9)) return null;
      return { kind: amt.meets ? 'less' : 'meets', productId: product.id, name: product.name, version: solOf(product.id).products.length > 1 ? SOL.variantLabel(solOf(product.id), product, { type: false }) : '', soft: soft(product.id), where, mode: now.mode, quantity: now.quantity, areaM2: now.areaM2, insteadOf: { quantity: amt.quantity, areaM2: amt.areaM2 } };
    });
  }
  // Whether an item's amount is the app's (it changes with the plan) rather than one the user set.
  const isAutoAmount = (p, item) => !!item && item.amountBy === 'app';

  /* The tested configuration (mounting) of an item's product that does best in this room, at the amount the app would
     suggest for it: one that meets the target with the least material first; else the average closest to the aim. A room
     that does not need treatment: the configuration that absorbs most over the bands of the average. Only configurations
     with α in every one of those bands are considered. */
  function recommendConfig(p, item) {
    return cached('config', p, item.id, () => rankConfigs(p, item));
  }
  function rankConfigs(p, item) {
    const cfgs = AM.services.catalog.getAcousticConfigurations(item.product.id), used = summaryBands(p);
    const raw = (p.treatment.items || [])[item.index] || {};
    const cands = cfgs.map(c => resolveItem(Object.assign({}, raw, { configurationId: c.id }), item.index))
      .filter(c => c && c.complete && !used.some(f => c.missingBands.includes(f)));
    if (!cands.length) return null;
    const meanA = c => used.reduce((s, f) => s + (c.alpha[f] || 0), 0) / used.length;
    const a = assessment(p), t = target(p);
    if (cands.length === 1 || !a || !a.available || a.status !== 'above' || !t) return cands.slice().sort((x, y) => meanA(y) - meanA(x))[0].configuration.id;
    // Each mounting with the amounts the app would then suggest for the whole plan (autoPlan): the plan with that mounting.
    const scored = cands.map(c => {
      const q = Object.assign({}, p, { treatment: Object.assign({}, p.treatment, { items: p.treatment.items.map((x, k) => (k === item.index ? Object.assign({}, x, { configurationId: c.configuration.id, amountBy: 'app' }) : x)) }) });
      const plan = autoPlan(q, null, true), b = plan.best || [99, 9, Infinity]; // a coarse pass is enough to rank them
      return { c, b, margin: plan.margin || 0, mean: meanA(c) };
    });
    scored.sort((x, y) => (x.b[0] !== y.b[0] ? x.b[0] - y.b[0] : x.b[0] === 0 ? x.b[2] - y.b[2] || y.margin - x.margin || y.mean - x.mean : x.b[1] - y.b[1] || y.mean - x.mean));
    return scored[0].c.configuration.id;
  }

  // Treatment is needed when the verdict is "above": the room's average is longer than the target allows
  // (product flow: "room meets target"). Without an assessment, or without its summary, it is not known to be unnecessary.
  const treatmentRequired = p => { const a = assessment(p); return !a || !a.available || a.status === 'above'; };
  // The room does not need treatment and none was chosen: Predicted Result and Final Result show the measured room.
  const noTreatment = p => !treatmentRequired(p) && !treatmentItems(p).length;

  /* Treatment area against the surface it is placed on, per placement, summed over every item placed there.
     placement: only that group. The surface is its free finish (AM.services.surfaces.coveredBy): the area less doors,
     windows, an existing covering and the equipment on the walls, so the plan never covers the same m² twice. Returns
     [{ placement, label, surfaceM2, areaM2, fraction, count }]. */
  function coverage(p, placement) {
    const g = geometry(p);
    if (!g) return [];
    const items = treatmentItems(p), SF = AM.services.surfaces;
    // A placement holds the products put on it and on the placements inside it: the walls hold what is on each wall too.
    return SF.placementsFor(p.room).filter(pl => !placement || pl.value === placement).map(pl => {
      if (!items.some(i => i.placement === pl.value)) return null;
      const here = items.filter(i => inside(SF.placementKeys(i.placement, p.room), pl.keys));
      const surfaceM2 = SF.coveredBy(p.room, pl.value).freeM2, areaM2 = here.reduce((s, i) => s + (i.areaM2 || 0), 0);
      // over: more than the free surface (also any amount on a surface with none free).
      return { placement: pl.value, label: pl.value, surfaceM2, areaM2, fraction: surfaceM2 ? areaM2 / surfaceM2 : 0, count: here.length, over: areaM2 > surfaceM2 * (1 + 1e-9) + 1e-9 };
    }).filter(Boolean);
  }
  // Surfaces `a` all lie within `b` (surface keys).
  const inside = (a, b) => a.length > 0 && a.every(k => b.includes(k));

  /* Takes newer than the current measurement that it does not include, newest kinds first: [{ kind, takenAt, reason }],
     kind 'unprocessed' (recorded, not processed yet), 'invalid' (processed, no valid result) or 'failed' (could not be
     analysed). The current measurement stays what Results, the top bar and the report show; these say why a newer
     take is not it. Empty without a current measurement (the screens then say what is missing instead). */
  function laterTakes(p) {
    const m = measured(p), out = [];
    if (!m) return out;
    const att = p.processing.attempt, fail = p.measurement.failed, rec = p.measurement.recording;
    if (rec && rec.status === 'captured' && rec.id !== m.recordingId && rec.takenAt > m.takenAt && !(att && att.recordingId === rec.id)) out.push({ kind: 'unprocessed', takenAt: rec.takenAt, reason: null });
    if (att && att.takenAt > m.takenAt) out.push({ kind: 'invalid', takenAt: att.takenAt, reason: att.reason || null });
    if (fail && fail.takenAt > m.takenAt) out.push({ kind: 'failed', takenAt: fail.takenAt, reason: fail.reason || null });
    return out.sort((a, b) => (a.takenAt < b.takenAt ? 1 : a.takenAt > b.takenAt ? -1 : 0));
  }

  /* The current measurement's technical record, to send when a device measures oddly: how the browser and device were
     configured and what each check found, band by band. No audio, and nothing that names a person, a place or a
     device: no project or room name, no position, no microphone or output label or id. null without a measurement. */
  function diagnostics(p) {
    const m = measured(p);
    if (!m) return null;
    const meta = m.meta || {}, cfg = meta.config || {}, plan = meta.plan || {}, out = cfg.output || {}, nc = p.setup && p.setup.noise;
    const pick = (o, keys) => (o ? Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]])) : null);
    return {
      kind: 'acoustic-measurement-diagnostics', version: 3, app: (AM.reportForm && AM.reportForm.appVersion) || null,
      takenAt: m.takenAt, processedAt: m.processedAt, status: m.status, valid: m.valid,
      device: {
        kind: meta.deviceKind || null,
        browser: cfg.browser || null, sampleRate: meta.sampleRate || cfg.sampleRate || null, channelCount: cfg.channelCount != null ? cfg.channelCount : null, tap: cfg.tap || meta.tap || null,
        processing: (cfg.processing || []).map(s => ({ feature: s.key, requested: s.requested, reported: s.reported, state: s.state, capable: s.capable })),
        settingsReported: pick(meta.settings, ['echoCancellation', 'noiseSuppression', 'autoGainControl', 'channelCount', 'sampleRate', 'latency']),
        supported: cfg.supported || null,
        output: { selectable: out.selectable != null ? out.selectable : null, systemDefault: out.requested ? out.requested === 'default' : null, confirmed: out.verified != null ? out.verified : null, error: out.error ? 'the selected output could not be used' : null },
      },
      signal: pick(plan, ['f1', 'f2', 'seconds', 'preRoll', 'tail', 'levelDb', 'playedPeakDbfs']),
      recording: {
        levels: meta.levels || null, latencySec: meta.latencySec != null ? meta.latencySec : null, arrivalClarityDb: meta.arrivalClarityDb != null ? meta.arrivalClarityDb : null,
        irSeconds: meta.irSeconds != null ? meta.irSeconds : null, distortion: meta.distortion || null,
        timing: meta.timing || null, clicks: meta.clicks || null, inputLevelDuringSweepDb: meta.sweepGainDb != null ? meta.sweepGainDb : null,
        backgroundChangeAfterSweepDb: meta.levelChangeDb != null ? meta.levelChangeDb : null, browserCounts: meta.integrity || null,
      },
      backgroundCheck: nc ? { status: nc.status, takenAt: nc.takenAt, leqDbfs: nc.leqDbfs, inBandLeqDbfs: nc.inBand ? nc.inBand.leqDbfs : null, dcDbfs: nc.dcDbfs != null ? nc.dcDbfs : null, driftDb: nc.inBand ? nc.inBand.driftDb : null } : null,
      bands: m.bands.map(b => ({ f: b.f, rt60: b.rt60, path: b.path, t20: b.t20, t30: b.t30, decayRangeDb: b.decayRangeDb, headDb: b.headDb, xi: b.xi, curvature: b.curvature, quality: b.quality, confidence: b.confidence, reason: b.reason || null })),
      averageRT60: (a => ({ bands: a.included.map(b => b.f), leftOut: a.missing.map(b => b.f), available: a.available, value: a.available ? a.value : null, reason: a.available ? null : a.reason }))(averageRT60(p)),
      midAverageRT60: (a => ({ bands: a.included.map(b => b.f), leftOut: a.missing.map(b => b.f), available: a.available, value: a.available ? a.value : null, reason: a.available ? null : a.reason }))(midAverageRT60(p)),
      // The room over its valid takes, one per measuring spot (counted, never named): how many, and each band per take
      // and averaged.
      spatial: (r => (r ? { method: 'arithmetic mean per band over the valid takes', takes: r.count, required: r.minimum,
        bands: r.bands.map(b => ({ f: b.f, rt60: b.rt60, n: b.n, of: b.of, perTake: b.values.map(v => v.rt60), spread: b.spread })) } : null))(room(p)),
      warnings: m.warnings || [],
    };
  }

  /* One processed take in brief, for comparing takes made at different sweep levels: its level; at the reference band
     the usable decay, T20, T30, r² and quality; how many bands have a value; the distortion products. */
  function takeSummary(r, pol) {
    const ref = r.bands.find(b => b.f === r.referenceBand) || {}, meta = r.meta || {}, plan = meta.plan || {};
    return {
      position: posOf(r),
      levelDb: plan.levelDb == null ? 0 : plan.levelDb, decayDb: ref.decayRangeDb == null ? null : ref.decayRangeDb,
      t20: ref.t20 == null ? null : ref.t20, t30: ref.t30 == null ? null : ref.t30, r2: ref.r2 == null ? null : ref.r2,
      quality: ref.rt60 != null ? ref.quality : null, bandsValid: r.bands.filter(b => b.rt60 != null).length, bandsTotal: r.bands.length,
      distortion: meta.distortion || null,
      // The RT60 of this take: its average over the bands the room's target is set for (pol: AM.derive.policy), by the
      // same rule as the room's, and the bands it is over. Kept with superseded takes, whose bands are not stored; one
      // stored before 16 December 2026 carries the average over all bands, 125–4000 Hz, and says so (averageBands).
      average: (a => (a.available ? a.value : null))(pol ? AM.services.rt60Average.ofBands(r, pol.primary) : AM.services.rt60Average.of(r)),
      averageBands: pol ? pol.short : AM.services.rt60Average.SHORT,
    };
  }

  /* The project's takes that can be compared, newest first: the current measurement (the latest valid take), the
     latest valid take at each other position (in use: part of the room), those they replaced, the latest take processed
     but not valid, the latest take that could not be used; each with its position. Nothing is overwritten to build it.
     spread: how far RT60 at the reference band differs between valid takes made at the SAME position at different
     levels (a fraction; the largest over the positions), else null: positions differ for real, so they are not compared
     here. Takes from before the sweep level existed were made at the default level. */
  function takeComparison(p) {
    const rows = [], pol = policy(p), cur = measured(p), att = p.processing.attempt, fail = p.measurement.failed;
    positionResults(p).forEach(e => rows.push(Object.assign({ status: cur && e.result.recordingId === cur.recordingId ? 'current' : 'in-use', takenAt: e.result.takenAt, rt60: e.result.headline.rt60, method: e.result.headline.method }, takeSummary(e.result, pol))));
    (p.processing.history || []).forEach(h => rows.push(Object.assign({ levelDb: 0, position: 'P1' }, h, { status: 'superseded' })));
    if (att && att.result) rows.push(Object.assign({ status: 'invalid', takenAt: att.takenAt, rt60: null, method: null, reason: att.reason }, takeSummary(att.result, pol)));
    if (fail && !rows.some(r => r.takenAt === fail.takenAt)) rows.push({ status: 'failed', takenAt: fail.takenAt, position: fail.position || null, levelDb: fail.levelDb == null ? 0 : fail.levelDb, rt60: null, method: null, reason: fail.reason });
    rows.sort((a, b) => (a.takenAt < b.takenAt ? 1 : a.takenAt > b.takenAt ? -1 : 0));
    const spreads = AM.demo.POSITIONS.map(x => {
      const valid = rows.filter(r => r.rt60 != null && r.position === x.id);
      return valid.length > 1 && new Set(valid.map(r => r.levelDb)).size > 1 ? Math.max(...valid.map(r => r.rt60)) / Math.min(...valid.map(r => r.rt60)) - 1 : null;
    }).filter(s => s != null);
    return { rows, spread: spreads.length ? Math.max(...spreads) : null };
  }

  // One saved project in brief, for Measurement History and the Home page. Everything comes from the project itself.
  function summary(p) {
    const m = measured(p), next = W.STAGES.find(s => s.id !== 'home' && !p.completed.includes(s.id));
    const rev = W.STAGES.find(s => p.review.includes(s.id)); // first finished step flagged after an earlier change
    const t = target(p), a = assessment(p), plan = treatmentPlan(p), pred = prediction(p), avg = averageRT60(p), r = room(p), sm = summaryRT60(p), pol = policy(p);
    const shownTarget = W.isDone(p, 'target') || p.lastStage === 'target', shownPred = predictionStarted(p, p.lastStage);
    return {
      id: p.id, kind: p.kind, name: p.room.name || 'Untitled room', industry: p.room.industry, type: p.room.type,
      geometry: geometry(p), measured: r ? r.headline.rt60 : null, band: r ? r.referenceBand : null,
      average: avg.available ? avg.value : null, averageBands: avg.n, bandsTotal: avg.total,
      // The figure the room is judged by (its criterion's bands) and how many positions it rests on.
      summary: sm.available ? sm.value : null, summaryLabel: pol.label, summaryName: pol.name, summaryShort: pol.short, positions: r ? r.count : 0, positionsRequired: AM.services.spatial.MIN_POSITIONS,
      measuredAt: m ? m.takenAt : null,
      // As the top bar shows them: the target once it is confirmed (step 2 finished), the prediction once Treatment is
      // reached, and a verdict only when the room rests on enough positions (a provisional result is not a verdict).
      target: t && shownTarget ? aim(t) : null, targetText: t && shownTarget ? AM.services.target.valueText(t) : null, targetForm: t ? AM.services.target.form(t) : null,
      status: a && !a.provisional && a.verdict.confirmed ? a.status : null, near: !!(a && a.verdict.near), unconfirmed: !!(a && a.available && !a.provisional && !a.verdict.confirmed), sizeChanged: !!(a && a.sizeChange), provisional: !!(a && a.provisional), // the verdict: above, within or below
      treatment: { items: plan.items.length, predicted: pred && shownPred ? pred.predicted : null, predictedStatus: pred && t && shownPred && pred.verdict && pred.verdict.confirmed ? pred.predictedStatus : null, near: !!(pred && pred.verdict && pred.verdict.near), required: treatmentRequired(p) },
      done: p.completed.filter(id => id !== 'home').length, total: W.NUMBERED, next: next ? next.title : null,
      review: p.review.length, reviewNext: rev ? rev.title : null,
      pinned: !!p.pinned, updatedAt: p.updatedAt, createdAt: p.createdAt,
    };
  }

  /* The take length (s) for the next take: the one chosen on the Measure step (setup.takeLength: 5, 7 or 10), or, when
     none is chosen (null), the one suggested for the room's volume (AM.analysis.suggestedLength). Projects from before
     lengths existed were given 10 s, the take they were measured with (store.js). A room that rang longer than a take
     could record (setup.takeLengthNeeded, set by Processing) is suggested the length it needs, whatever its volume. */
  function takeLength(p) {
    const AN = AM.analysis, g = geometry(p), V = g ? g.V : null, needed = p.setup.takeLengthNeeded ? AN.takeLength(p.setup.takeLengthNeeded) : 0, suggested = Math.max(AN.suggestedLength(V), needed);
    const chosen = p.setup.takeLength == null ? null : AN.takeLength(p.setup.takeLength);
    return { value: chosen == null ? suggested : chosen, chosen, suggested, volume: V, echoey: needed > AN.suggestedLength(V) };
  }

  AM.derive = { sizeChange, takeLength, geometry, target, aim, measured, room, positions, positionResults, positionOf: posOf, policy, summaryRT60, summaryBands, headlineMeasured, averageRT60, midAverageRT60, noiseChange, treatmentItems, treatmentSelection, treatmentPlan, planProblem, overfill, prediction, predictionMissing, predictionStarted, assessment, SOUND_GROUPS: GROUPS, absorptionGap, treatmentForTarget, autoPlan, autoAmount, headroom, scanProducts, betterProduct, startItem, isAutoAmount, recommendConfig, treatmentRequired, noTreatment, coverage, summary, takeSummary, takeComparison, coveredBy: covered, laterTakes, diagnostics };
})(window.AM);
