/* TargetRecommendation — the RT60 target for a room, only from a verified criterion that applies to it
   (criteria and room categories: js/data/targets.js; docs/TARGET-CRITERIA.md). Where those criteria stop, the targets of
   "RT60 Reference Database.xlsx", sheet "App Gap Targets" (js/data/rt60-reference.generated.js), are used: never in
   place of a criterion that covers the room, and a value no source gives for that room is always marked as a guide value.

   Contract:
     usesFor(type)          -> the main activities offered for a room type: those with a verified criterion (first = default)
     knownUses(type)        -> every main activity the classification has for the room type, verified or not (without the
                               ones no longer offered, which category(type, use) still knows for saved projects)
     offeredTypes(industry) -> the room types Room Setup offers (AM.demo.roomTypesFor) with a verified category
     typeGroups(industry)   -> the room types Room Setup offers for the industry, in two groups: { target: with a verified
                               RT60 criterion, none: without one (they can still be measured; no target is generated) }
     offeredIndustries()    -> offered industries with a room type that has a verified category
     category(type, use)    -> the room category: { id, industryIds, type, typeId, use, useId, status, criterion,
                               reference, basis, why, reason } or null when the type does not have that activity
     availability(room)     -> the six checks made before a target is generated, in order:
                                 1 category  the industry and room type are recognised and the main activity chosen
                                 2 criteria  verified target criteria exist for the category
                                 3 applies   the reference applies to this room use (on its examples or its own definition)
                                 4 inputs    every input the criterion needs is entered
                                 5 method    the documented method gives a value for this room, within its stated conditions
                                 6 record    the source and the conditions are recorded with the target
                               { status: ok | unselected | unsupported | incomplete | needs-input | outside,
                                 checks: [{ id, label, ok (true | false | null: not reached), detail }],
                                 category, criterion, reference, missing: [input], title, message, target (when ok) }
     recommend(room)        -> null unless availability is ok, otherwise
       { preferred, min, max, form ('range' | 'max': an upper limit only, preferred and min null),
         criterionId, criterion, reference, source (= reference), category, basisLabel, clause, condition, reason,
         steps[], workings[[label, value]], notes[], sources[], checks[], record (what the project keeps with the target),
         fit (the reference does not name this room) | null, about (what the source is, when it is not a standard) | null,
         trust ({ level: High | Medium | Low, why } from the workbook) | null, guide (true for a guide value),
         refId (the source's id in the workbook) | null,
         dry (an upper-limit target only: { level, why }, the average under which the app warns that the room is too dry;
         its source gives no lower limit, so the level is the app's own, taken from the closest source that has one) | null }
     gapRows(type, use, industry?) -> the workbook's targets for a room type and activity; GUIDE_NOTE the words for a guide
                               value, guideText(rec) those for this target (a guide value, or one joined between two rules)
     verifiedText(ref)      -> how the reference's values were checked, in a sentence
     Target values: form(t), complete(t), aim(t) (the value a treatment aims at: preferred, or the upper limit),
                    rangeText(t), valueText(t), meetsText(t), fullText(t)

   No target is ever passed off as more than it is: the criteria of js/data/targets.js are never extrapolated or clamped, a
   range without a documented rule is never turned into one value, and one room type's criterion is never used for
   another. A target from the workbook says which source it is from; one that goes beyond its source (a size or a room it
   was not written for) is a guide value, and says so wherever it is shown. The surfaces, furnishing and occupancy never
   change the target. Deterministic: the same room always gives the same answer.

   Joined targets (JOIN_FROM, joinFor; 16 December 2026): the small-room rules of the workbook stop, and DIN 18041 starts,
   at 30 m³, with very different limits, so one centimetre of ceiling could turn a pass into a fail. From 25 to 30 m³ every
   limit therefore slides in a straight line from the small-room rule (as it is just below 25 m³) to DIN 18041's own limits
   at 30 m³. Such a target is never looser than the workbook's rule for that size, and it is marked as a guide value: the
   join is the app's, not a source's. Nothing below 25 m³ and nothing from 30 m³ up is changed by it. */
(function (AM) {
  'use strict';
  const { isNum, round, fmt, trimNum } = AM.util;
  const D = AM.targetData, DEMO = AM.demo, X = AM.rt60Reference || { refs: {}, rooms: {}, gaps: [], trust: [], curves: {} };
  const lg = Math.log10;
  const OTHER = () => DEMO.OTHER_TYPE;
  const slug = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  /* The classification ----------------------------------------------------------------------------------------- */
  const entries = type => D.CATEGORIES[type] || [];
  const knownUses = type => entries(type).filter(([, rule]) => !rule.retired).map(([use]) => use);
  // An activity no longer offered for the room type, as it has to be said more exactly ("Recording"): why, or ''.
  const retiredUse = (type, use) => { const e = entries(type).find(([u, rule]) => u === use && rule.retired); return e ? e[1].reason || '' : ''; };
  const isVerified = rule => !!(rule && rule.criterion && D.CRITERIA[rule.criterion] && D.CRITERIA[rule.criterion].status === 'verified');
  /* The workbook lists each room in one industry; a type the app offers in two (training room, home studio) takes the rows
     of the room's own industry, or those of the other when its own has none. */
  const indId = name => (DEMO.ALL_INDUSTRIES.find(i => i.name === name) || {}).id;
  const ofIndustry = (rows, industry) => { const own = rows.filter(x => x.industry === indId(industry)); return own.length ? own : rows; };
  const gapRows = (type, use, industry) => ofIndustry(X.gaps.filter(x => x.type === type && x.use === use), industry);
  const hasTarget = (type, use, rule) => isVerified(rule) || (!!rule.sheet && gapRows(type, use).length > 0);
  const usesFor = type => entries(type).filter(([use, rule]) => hasTarget(type, use, rule)).map(([use]) => use);
  const offeredTypes = industry => DEMO.roomTypesFor(industry).filter(t => usesFor(t).length);
  const typeGroups = industry => {
    if (!industry) return { target: [], none: [] }; // no list until an industry is chosen
    const all = DEMO.roomTypesFor(industry).filter(t => t !== OTHER());
    return { target: all.filter(t => usesFor(t).length), none: all.filter(t => !usesFor(t).length) };
  };
  // Main activities of a room type in the same two groups: with a verified criterion, and without one.
  const useGroups = type => ({ target: usesFor(type), none: knownUses(type).filter(u => !usesFor(type).includes(u)) });
  const offeredIndustries = () => DEMO.INDUSTRIES.filter(i => i.types.some(t => usesFor(t).length)).map(i => i.name);

  /* The workbook's targets: each row of "App Gap Targets" as a criterion of the same shape as those in targets.js. */
  const GUIDE_NOTE = 'Guide value, not from a standard. Ask an engineer.';
  const TRUST_WHY = { High: 'An official source gives it, and other sources agree.', Medium: 'A published source gives it, but other sources differ or it does not name this room.', Low: 'It rests on one source, an old source, or one written for a similar room.' };
  // The bands of the average each row's target is checked on (its column "Checked On"; the app judges the average only,
  // AM.services.evaluation, also where the source sets a limit for every band: "each-…").
  const JUDGED = { 'avg-250-4000': ['on average, 250 Hz to 4 kHz', '250 Hz–4 kHz'], 'avg-125-4000': ['on average, 125 Hz to 4 kHz', '125 Hz–4 kHz'], 'avg-500-2000': ['on average, 500 Hz to 2 kHz', '500 Hz–2 kHz'],
    'each-500-2000': ['on average, 500 Hz to 2 kHz', '500 Hz–2 kHz'], 'each-250-4000': ['on average, 250 Hz to 4 kHz', '250 Hz–4 kHz'], 'each-125-4000': ['on average, 250 Hz to 4 kHz', '250 Hz–4 kHz'], rp22: ['on average, 250 Hz to 4 kHz', '250 Hz–4 kHz'] };
  // Read in the source itself, or in another publication that quotes it (the workbook's note on access says which).
  const sheetRef = id => {
    const r = X.refs[id];
    return { id, number: r.number || r.title, edition: r.edition, short: r.short, title: r.title, issuer: r.org, kind: 'workbook', scope: '', evidence: 'primary', verified: `How it was read: ${r.access}.`, checkedIn: [r.url], note: '', url: r.url };
  };
  const sheetCriterion = x => ({
    id: x.rule, reference: x.ref, status: 'verified', name: x.where, method: 'sheet', bands: x.rule, form: x.calc === 'fixed' && x.min == null ? 'max' : 'range', sheet: x, guide: x.guide, judged: JUDGED[x.on][0],
    clause: x.where, condition: x.condition, about: x.guide ? `${GUIDE_NOTE} ${x.easy}` : x.easy, units: `s, octave bands ${JUDGED[x.on][1]}`, inputs: ['volume'], checked: '',
  });
  const sheetCategory = (cat, x) => Object.assign({}, cat, { status: 'verified', criterion: sheetCriterion(x), reference: sheetRef(x.ref), basis: x.named || x.guide ? 'example' : 'definition', why: x.easy, reason: null });
  // The row of a room between two rules (joinFor), as a criterion of its own: a range instead of an upper limit, a guide value.
  const JOIN_NOTE = 'Guide value: this size is between two published rules, so the app slides from one to the other.';
  const joined = (cat, j) => Object.assign({}, cat, { criterion: Object.assign({}, cat.criterion, { join: j, form: 'range', guide: true, name: `${cat.criterion.name}, joined to DIN 18041`, judged: JUDGED[j.row.on][0],
    units: 's, octave bands 125 Hz–4 kHz', about: `${JOIN_NOTE} It is never looser than the published rule for this size (at most ${fmt.s(cat.criterion.sheet.max)}).` }) });
  // The words for a guide value: the app's own join, or a source used beyond its room or size. '' for any other target.
  const guideText = rec => (!rec || !rec.guide ? '' : rec.criterion && rec.criterion.join ? JOIN_NOTE : GUIDE_NOTE);
  // The row for this room: the first one whose volume and floor limits it is inside.
  const within = (x, lim) => !lim || ((lim[0] == null || x >= lim[0]) && (lim[1] == null || x < lim[1]));
  const gapFor = (r, g) => gapRows(r.type, r.use, r.industry).find(x => within(g.V, x.v) && within(g.floor, x.f)) || null;
  // A value read from a studio curve, straight between its points; before the first and after the last one, their value.
  function onCurve(pts, V) {
    if (V <= pts[0][0]) return pts[0][1];
    const k = pts.findIndex(p => V <= p[0]);
    if (k < 0) return pts[pts.length - 1][1];
    const [v0, t0] = pts[k - 1], [v1, t1] = pts[k];
    return t0 + (t1 - t0) * (V - v0) / (v1 - v0);
  }

  /* The limits of a room between two rules: own is the room's own criterion (DIN 18041 group A, from 30 m³), x the
     workbook's row for this size and x0 its row just below 25 m³. null when the room is not between them. w goes from 0 at
     25 m³ to 1 at 30 m³; the limits and the best value move with it in a straight line, so at 25 m³ they are x0's and at
     30 m³ DIN's (there: the mean of its band limits over the same bands, set). */
  const JOIN_FROM = 25;
  const dinT = (c, V) => c.k * lg(V) + c.c;
  function joinFor(r, g, own, x) {
    if (!own || own.method !== 'din-formula' || own.vMin <= JOIN_FROM || g.V < JOIN_FROM || g.V >= own.vMin || x.calc !== 'fixed' || x.min != null) return null;
    const x0 = gapRows(r.type, r.use, r.industry).find(y => within(JOIN_FROM - 1e-6, y.v) && within(g.floor, y.f));
    if (!x0 || x0.calc !== 'fixed' || x0.min != null || !/^avg-/.test(x0.on)) return null;
    const w = (g.V - JOIN_FROM) / (own.vMin - JOIN_FROM), slide = (a, b) => a + (b - a) * w, T = dinT(own, own.vMin), tol = own.tolerance;
    const [, lo, hi] = x0.on.split('-').map(Number), set = DEMO.BANDS.filter(f => f >= lo && f <= hi), mean = k => set.reduce((s, f) => s + T * tol[f][k], 0) / set.length;
    return { from: JOIN_FROM, to: own.vMin, w, row: x0, own: own.name, set, preferred: slide(x0.max, T), min: slide(dryOf(own, x0.max).level, mean(0)), max: slide(x0.max, mean(1)), T,
      ends: [round(T, 2), round(T * tol[250][0], 2), round(T * tol[250][1], 2)] };
  }
  /* A target that is only an upper limit says nothing about a room that is too dry. The app warns under a level of its own:
     the lower limit of the room's own criterion at its smallest size (DIN 18041 group A, homes), or else the 0.2 s that is the
     lowest EBU Tech 3276 allows in a studio. None where the limit itself is not above that level. */
  const DRY = 0.2;
  function dryOf(own, max) {
    const din = own && own.method === 'din-formula' && own.tolerance, lo = own && isNum(own.lo) ? own.lo : null;
    const level = din ? round(dinT(own, own.vMin) * own.tolerance[250][0], 2) : lo != null && lo > DRY ? lo : DRY;
    const why = din ? `the lower limit of ${D.REFERENCES[own.reference].short} for this use at ${trimNum(own.vMin)} m³` : lo != null && lo > DRY ? `the lower limit of ${D.REFERENCES[own.reference].short} for this room at a larger size` : 'the lowest EBU Tech 3276 allows, even in a studio';
    return isNum(max) && level < max ? { level, why } : null;
  }

  function category(type, use) {
    const e = entries(type).find(([u]) => u === use);
    if (!e) return null;
    if (e[1].sheet) {
      const id0 = `rt.${slug(type)}`, use0 = (D.USES[use] || { id: slug(use) }).id, rows = gapRows(type, use);
      const cat = { id: `${id0}/${use0}`, industryIds: DEMO.ALL_INDUSTRIES.filter(i => i.types.includes(type) || i.retired.includes(type)).map(i => i.id), type, typeId: id0, use, useId: use0,
        status: 'unsupported', criterion: null, reference: null, basis: null, why: null, reason: 'No source for this room and activity is recorded in the app.' };
      return rows.length ? sheetCategory(cat, rows.find(x => !x.guide) || rows[0]) : cat;
    }
    const rule = e[1], crit = isVerified(rule) ? D.CRITERIA[rule.criterion] : null;
    const typeId = `rt.${slug(type)}`, useId = (D.USES[use] || { id: slug(use) }).id;
    return {
      id: `${typeId}/${useId}`, industryIds: DEMO.ALL_INDUSTRIES.filter(i => i.types.includes(type) || i.retired.includes(type)).map(i => i.id),
      type, typeId, use, useId,
      status: crit ? 'verified' : rule.status || 'unsupported',
      criterion: crit, reference: crit ? D.REFERENCES[crit.reference] : null,
      basis: crit ? rule.basis : null, why: crit ? rule.why : null, reason: crit ? null : rule.reason,
    };
  }

  /* Target values ------------------------------------------------------------------------------------------------ */
  const form = t => (t && t.form === 'max' ? 'max' : 'range');
  const complete = t => !!t && (form(t) === 'max' ? isNum(t.max) && t.max > 0 : [t.preferred, t.min, t.max].every(isNum));
  const aim = t => (t ? (isNum(t.preferred) ? t.preferred : t.max) : null);
  const rangeText = t => (form(t) === 'max' ? `at most ${fmt.s(t.max)}` : `${t.min.toFixed(2)}–${fmt.s(t.max)}`);
  const valueText = t => (form(t) === 'max' ? `≤ ${fmt.s(t.max)}` : fmt.s(t.preferred));
  // The part of a range that meets the target plainly: from its lower limit to its preferred value. Above that, up to the
  // upper limit, a room is "Acceptable" (AM.services.evaluation, near).
  const meetsText = t => { const d = x => x.toFixed(2); return form(t) === 'max' ? valueText(t) : d(t.preferred) === d(t.max) ? rangeText(t) : d(t.min) === d(t.preferred) ? fmt.s(t.preferred) : `${d(t.min)}–${fmt.s(t.preferred)}`; };
  const fullText = t => (form(t) === 'max' ? `at most ${fmt.s(t.max)}` : `${fmt.s(t.preferred)} (${rangeText(t)})`);

  /* Each method, exactly as its reference documents it. Returns { ok, T?, preferred?, min?, max?, steps[], detail }. */
  const METHODS = {
    'din-formula'(c, g) {
      const V = g.V, lgV = lg(V);
      if (c.fixedAbove && V > c.vMax && V <= c.fixedAbove.vMax) {
        return { ok: true, T: c.fixedAbove.value, steps: [`Above ${trimNum(c.vMax)} m³ the standard sets T_soll = ${fmt.s(c.fixedAbove.value)} for this use (up to about ${trimNum(c.fixedAbove.vMax)} m³).`] };
      }
      const inRange = c.fixedAbove ? V >= c.vMin && V <= c.vMax : V >= c.vMin && V < c.vMax;
      const span = c.fixedAbove ? `${trimNum(c.vMin)} m³ to about ${trimNum(c.fixedAbove.vMax)} m³` : `${trimNum(c.vMin)} m³ up to ${trimNum(c.vMax)} m³`;
      if (!inRange) return { ok: false, steps: [], detail: `The standard gives T_soll for this use from ${span}. This room is ${fmt.m3(V)}, outside that range, so it has no target from this criterion. No value is extrapolated.` };
      const T = c.k * lgV + c.c;
      return { ok: true, T, steps: [`T_soll = ${c.k} × lg ${trimNum(round(V, 1))} ${c.c < 0 ? '−' : '+'} ${Math.abs(c.c).toFixed(2)} = ${fmt.s(T)} (valid for ${span}).`] };
    },
    maximum(c) {
      return { ok: true, steps: [`At most ${fmt.s(c.value)}. The code gives this number at ${c.band} Hz; the app uses it for the average from 250 Hz to 2 kHz.`] };
    },
    // DIN 18041 group B: the recommended A/V at the room's mean clear height, turned into an upper RT60 limit (Sabine).
    'din-b-sabine'(c, g) {
      const h = g.V / g.floor, tall = h > c.hRef + 1e-9, av = tall ? 1 / (c.a + c.b * lg(h)) : c.av;
      const T = c.sabine / av;
      const s1 = tall ? `Mean clear height ${trimNum(round(h, 2))} m, above ${c.hRef} m: A/V ≥ 1 / (${c.a} + ${c.b} × lg ${trimNum(round(h, 2))}) = ${av.toFixed(3)} m²/m³.` : `Mean clear height ${trimNum(round(h, 2))} m, up to ${c.hRef} m: A/V ≥ ${c.av.toFixed(2)} m²/m³.`;
      return { ok: true, T, steps: [s1, `RT60 ≤ ${c.sabine} / ${av.toFixed(3)} = ${T.toFixed(3)} s (Sabine).`] };
    },
    'ebu-tm'(c, g) {
      // Appendix 2: the rooms the criterion is written for (floor and volume); outside them, no target.
      const z = c.roomSize;
      if (g.floor < z.floorMin || g.V > z.vMax) return { ok: false, steps: [], detail: `The criterion is written for rooms with at least ${z.floorMin} m² of floor and at most ${z.vMax} m³ (Appendix 2). This room has ${fmt.m2(g.floor)} of floor and ${fmt.m3(g.V)}, so it gives no target for it.` };
      const Tm = c.base * Math.cbrt(g.V / c.v0);
      const step = `Tm = ${c.base} × (${trimNum(round(g.V, 1))} / ${c.v0})^⅓ = ${Tm.toFixed(3)} s.`;
      if (!(Tm > c.lo && Tm < c.hi)) return { ok: false, steps: [step], detail: `${step} The criterion requires ${c.lo} s < Tm < ${c.hi} s, so it gives no target for a room of ${fmt.m3(g.V)}. No value is clamped to the range.` };
      return { ok: true, T: Tm, steps: [step, `Within the required ${c.lo}–${c.hi} s.`] };
    },
    // Homes: the study's quadratic fit at 500 Hz, only for the room sizes it measured.
    'home-fit'(c, g) {
      const V = g.V, v = trimNum(round(V, 1));
      if (V < c.vMin - 1e-6 || V > c.vMax + 1e-6) return { ok: false, steps: [], detail: `The study measured furnished rooms of ${c.vMin} to ${c.vMax} m³. This room is ${fmt.m3(V)}, outside that, so it gives no target for it. No value is extrapolated.` };
      const T = c.c0 + c.c1 * V + c.c2 * V * V;
      return { ok: true, T, steps: [`RT60 at 500 Hz = ${c.c0} + ${c.c1} × ${v} − ${Math.abs(c.c2).toFixed(5)} × ${v}² = ${T.toFixed(3)} s (valid for ${c.vMin}–${c.vMax} m³).`] };
    },
    // Home theatres: the guideline's formula, only for the room sizes its curve is drawn for.
    'rp22-tm'(c, g) {
      if (g.V < c.vMin - 1e-6 || g.V > c.vMax + 1e-6) return { ok: false, steps: [], detail: `The guideline draws its target for rooms of ${c.vMin} to ${c.vMax} m³. This room is ${fmt.m3(g.V)}, outside that, so it gives no target for it. No value is extrapolated.` };
      const Tm = c.base * Math.cbrt(g.V / c.v0);
      return { ok: true, T: Tm, steps: [`Tm = ${c.base} × (${trimNum(round(g.V, 1))} / ${c.v0})^⅓ = ${Tm.toFixed(3)} s.`] };
    },
    // Hotel rooms: the value has to be below the limit, so at the app's two decimals the most it can be is 0.01 s less.
    below(c) {
      return { ok: true, steps: [`Below ${c.below} s at ${c.at}.`] };
    },
    // The workbook's targets: a fixed number, the listening-room formula, or a studio curve.
    sheet(c, g) {
      const x = c.sheet, v = trimNum(round(g.V, 1)), j = c.join;
      if (j) return { ok: true, steps: [`Below ${j.from} m³ the rule is at most ${fmt.s(j.row.max)} (${sheetRef(j.row.ref).short}, ${j.row.where}). From ${trimNum(j.to)} m³ it is ${fmt.s(j.ends[0])}, within ${j.ends[1].toFixed(2)}–${fmt.s(j.ends[2])} (DIN 18041, ${j.own}). In between, the app slides from one to the other.`] };
      if (x.calc === 'fixed') return { ok: true, steps: [x.min == null ? `At most ${fmt.s(x.max)} ${c.judged}.` : `${x.min.toFixed(2)}–${fmt.s(x.max)} ${c.judged}; aim for ${fmt.s(x.best)}.`] };
      if (x.calc === 'grow') { const T = x.k * Math.cbrt(g.V / 100); return { ok: true, T, steps: [`Tm = ${x.k} × (${v} / 100)^⅓ = ${T.toFixed(3)} s.`] }; }
      const pts = X.curves[x.calc], T = onCurve(pts, g.V), a = pts[0], z = pts[pts.length - 1];
      return { ok: true, T, steps: [g.V < a[0] ? `The curve starts at ${trimNum(a[0])} m³: its value there, ${fmt.s(T)}.` : g.V > z[0] ? `The curve stops at ${trimNum(z[0])} m³: its value there, ${fmt.s(T)}.` : `Read from the curve at ${v} m³: ${T.toFixed(3)} s.`] };
    },
  };

  // The target values from the method's result: the documented tolerance only.
  function values(c, res, g) {
    if (c.method === 'maximum') return { form: 'max', preferred: null, min: null, max: c.value, steps: [] };
    // Shown at two decimals (0.815 s → 0.82 s, as the published conversion of A/V 0.20).
    if (c.method === 'din-b-sabine') { const m = round(res.T + 1e-9, 2); return { form: 'max', preferred: null, min: null, max: m, steps: [`The average from 250 Hz to 2 kHz at most ${fmt.s(m)}.`] }; }
    if (c.method === 'ebu-tm') {
      // §2.3: the room's own measured Tm has to lie between 0.2 and 0.4 s; the formula is the guide (the preferred value
      // and the treatment aim).
      // Shown at two decimals inside the open range (0.21, not 0.20, for a Tm just above 0.2 s), so a room that reaches
      // the guide as shown passes.
      return { form: 'range', preferred: Math.min(Math.max(round(res.T, 2), round(c.lo + 0.01, 2)), round(c.hi - 0.01, 2)), min: c.lo, max: c.hi,
        steps: [`The room's measured Tm (the mean from 250 Hz to 4 kHz) has to lie between ${c.lo} and ${c.hi} s; ${fmt.s(res.T)} is the guide for this volume.`] };
    }
    // A value that falls exactly on a half (0.415 s at 40 m³) is rounded up, not at the mercy of its binary digits.
    const half = x => round(x + 1e-9, 2);
    if (c.method === 'home-fit') return { form: 'range', preferred: half(res.T), min: c.lo, max: c.hi,
      steps: [`The average from 250 Hz to 4 kHz has to lie between ${c.lo} and ${c.hi} s; ${fmt.s(half(res.T))} is the guide for this volume.`] };
    if (c.method === 'rp22-tm') {
      // The range for the average: from 0.2 s (or the formula's own value, where that is lower) to 0.10 s above Tm, never
      // above 0.5 s.
      const pref = half(res.T), top = half(res.T + c.over[500]), hi = Math.min(c.hi, top), lo = Math.min(c.lo, pref);
      return { form: 'range', preferred: pref, min: lo, max: hi,
        steps: [`The average from 250 Hz to 4 kHz has to lie between ${fmt.s(lo)} and ${fmt.s(hi)} (${c.over[500].toFixed(2)} s above Tm${top > c.hi ? `, but not above the guideline's ${c.hi} s` : ''}).`] };
    }
    if (c.method === 'below') { const m = round(c.below - 0.01, 2); return { form: 'max', preferred: null, min: null, max: m, steps: [`The app works to 0.01 s, so below ${c.below} s is at most ${fmt.s(m)}. The average of the three bands is checked.`] }; }
    if (c.method === 'sheet') {
      const x = c.sheet, j = c.join;
      if (j) {
        const t = { preferred: half(j.preferred), min: half(j.min), max: half(j.max) };
        return Object.assign({ form: 'range', steps: [`At ${trimNum(round(g.V, 1))} m³ that is ${fmt.s(t.preferred)}, within ${t.min.toFixed(2)}–${fmt.s(t.max)} ${c.judged}.`] }, t);
      }
      if (x.calc === 'fixed') return x.min == null ? { form: 'max', preferred: null, min: null, max: x.max, steps: [] } : { form: 'range', preferred: x.best, min: x.min, max: x.max, steps: [] };
      const lo = half(x.plus != null ? res.T - x.plus : res.T * (1 - x.pct)), hi = half(x.plus != null ? res.T + x.plus : res.T * (1 + x.pct));
      return { form: 'range', preferred: half(res.T), min: lo, max: hi, steps: [`Range ${x.plus != null ? `± ${x.plus.toFixed(2)} s` : `± ${trimNum(round(x.pct * 100, 0))} %`}: ${lo.toFixed(2)}–${fmt.s(hi)} ${c.judged}.`] };
    }
    const [lo, hi] = c.tolerance[250];
    return { form: 'range', preferred: round(res.T, 2), min: round(res.T * lo, 2), max: round(res.T * hi, 2), tsoll: res.T,
      steps: [`Tolerance ${lo}–${hi} × T_soll from 250 Hz to 2 kHz: ${(res.T * lo).toFixed(2)}–${fmt.s(res.T * hi)}. The average over these bands is judged.`] };
  }

  const INPUT_LABEL = { volume: 'the room size (length, width and height)' };
  const CHECK_LABELS = {
    category: 'Industry, room type and main activity recognised',
    criteria: 'Verified target criteria exist for this category',
    applies: 'The reference applies to this room use',
    inputs: 'Every input the criterion needs is entered',
    method: 'The documented method gives a value for this room',
    record: 'Source and conditions recorded with the target',
  };

  /* The room size as Room Setup accepts it (its limits, stages/room.js): the first length, width or height outside them,
     as a sentence, or null. A size outside them gives no volume anywhere (AM.derive.geometry), so no target from it. */
  function sizeError(r) {
    const st = AM.workflow && AM.workflow.get('room'), m = st && st.model;
    if (!m) return null;
    const bad = m.DIMS.find(([k]) => m.dimError(k, r[k]));
    return bad ? `The room ${bad[2]} must be ${m.dimError(bad[0], r[bad[0]]).replace(/^Enter /, '')}.` : null;
  }

  // A target worked out from DIN 18041 (not the project's own): its verdict is a guide, not an official DIN check.
  const isDin = t => !!(t && t.source !== 'custom' && t.record && /^din18041/.test(t.record.criterion));
  const isEbu = t => !!(t && t.source !== 'custom' && t.record && /^ebu3276/.test(t.record.criterion));
  /* What a verdict against this target does not establish, in one line (null for none): DIN 18041 sets its targets for
     the room in use; EBU Tech 3276 has limits for every band that the app does not check. */
  function verdictNote(t) {
    if (t && t.source !== 'custom' && t.record && t.record.joined) return 'The target is a guide value: this size is between two published rules, so the app slides from one to the other.';
    if (t && t.source !== 'custom' && t.record && t.record.guide) return `The target is a guide value, not from a standard. Ask an engineer to confirm it.`;
    if (isDin(t)) return 'Measured as it is, usually empty. This is a guide, not an official DIN check.';
    if (isEbu(t)) return 'Only the average is checked. EBU Tech 3276 also sets limits for every band, which are not checked here.';
    return null;
  }
  // How the reference's values were checked, in a sentence.
  const verifiedText = ref => ref.verified || (ref.evidence === 'primary' ? 'Verified in the document itself.' : 'Cross-checked in published summaries of the standard.');
  // A room the reference does not name: its use type is applied from the use type's own description.
  const fitNote = ref => `${ref.short} does not name this room type: the criterion is applied because the room is used as its description says. Check that the room is really used this way.`;

  function availability(room) {
    const checks = Object.keys(CHECK_LABELS).map(id => ({ id, label: CHECK_LABELS[id], ok: null, detail: '' }));
    const at = id => checks.find(c => c.id === id);
    const out = (status, title, message, extra) => Object.assign({ status, title, message, checks, category: null, criterion: null, reference: null, missing: [] }, extra);
    const fail = (id, detail) => { const c = at(id); c.ok = false; c.detail = detail; };
    const pass = (id, detail) => { const c = at(id); c.ok = true; c.detail = detail; };
    const r = room || {};

    // 1. The category.
    if (!r.industry || !r.type) {
      fail('category', 'The industry and room type are not chosen yet.');
      return out('unselected', 'Room not described yet', 'Choose the industry, room type and main activity in Room Setup.');
    }
    if (r.type === OTHER() || r.industry === DEMO.OTHER_INDUSTRY) {
      const name = r.type === OTHER() ? (r.typeOther || '').trim() : '';
      fail('category', `${name ? `“${name}” is` : 'A room type you name is'} not in the classification.`);
      return out('unsupported', 'No verified target criteria', `No verified target criteria are available for ${name ? `“${name}”` : 'a room type you name'}: only the listed room types are matched to a published source. Choose a listed room type in Room Setup, or set the project's own target from a specification you have.`);
    }
    // A room saved with a room type the app no longer offers keeps its target (DEMO.knownTypesFor).
    if (!DEMO.knownTypesFor(r.industry).includes(r.type) || !entries(r.type).length) {
      fail('category', `“${r.type}” is not a room type of ${r.industry}.`);
      return out('unsupported', 'No verified target criteria', `“${r.type}” is not in the classification for ${r.industry}, so no verified target criteria are available. Choose a listed room type in Room Setup.`);
    }
    if (!r.use) {
      fail('category', 'The main activity is not chosen yet.');
      return out('unselected', 'Main activity not chosen', 'Choose the main activity in Room Setup: it decides which criterion applies.');
    }
    let cat = category(r.type, r.use);
    if (!cat) {
      fail('category', `“${r.use}” is not a main activity of a ${r.type.toLowerCase()} in the classification.`);
      return out('unsupported', 'No verified target criteria', `No verified target criteria are available for a ${r.type.toLowerCase()} used for “${r.use}”: that is not a category in the classification. Choose one of the room type's listed activities in Room Setup.`);
    }
    pass('category', `${r.type} · ${r.use} (${cat.id}).`);

    // 2. Verified criteria for the category.
    if (cat.status !== 'verified') {
      fail('criteria', cat.reason);
      return out(cat.status, 'No verified target criteria', `No verified target criteria are available for a ${r.type.toLowerCase()} used for ${r.use.charAt(0).toLowerCase()}${r.use.slice(1)}. ${cat.reason} The app does not substitute another value.`, { category: cat });
    }
    let c, ref, base;
    const use = k => {
      cat = k; c = k.criterion; ref = k.reference; base = { category: k, criterion: c, reference: ref };
      pass('criteria', c.sheet ? `${ref.short}, ${c.name} (RT60 Reference Database.xlsx)${c.join ? ': a guide value between two published rules' : c.guide ? ': a guide value, no source covers this room at this size' : ''}.` : `${ref.short}, ${c.name}: verified (${ref.evidence === 'primary' ? 'read in the document' : 'checked in published sources'}).`);
      // 3. The reference applies to this use.
      pass('applies', c.join ? `Between the two rules: ${k.why}` : c.guide ? `The closest similar source: ${k.why}` : `${k.basis === 'example' ? 'Named in the reference' : 'By the use type\'s own description'}: ${k.why}`);
    };
    const own = cat.criterion.sheet ? null : cat.criterion; // the room's own criterion, before any row of the workbook
    use(cat);

    // 4. Required inputs: the volume from a room size Room Setup accepts.
    const badSize = c.inputs.includes('volume') ? sizeError(r) : null, g = badSize ? null : AM.acoustics.geometry(r);
    if (badSize) {
      fail('inputs', `Room size: ${badSize}`);
      return out('needs-input', 'Room size to check', `${ref.short} sets this target from the room's volume. ${badSize} Correct it in Room Setup.`, Object.assign({ missing: ['volume'] }, base));
    }
    const missing = c.inputs.filter(k => k === 'volume' && !g);
    if (missing.length) {
      fail('inputs', `Missing: ${missing.map(k => INPUT_LABEL[k]).join(', ')}.`);
      return out('needs-input', 'More information needed', `${ref.short} sets this target from the room's volume. Enter the length, width and height in Room Setup.`, Object.assign({ missing }, base));
    }
    pass('inputs', c.inputs.length ? `Volume ${fmt.m3(g.V)} (${fmt.dims(g)}).` : 'None: the criterion is a fixed value for this room use.');

    // 5. The documented method, within its conditions. Where the criterion does not cover this room, the workbook's target
    //    for it, if there is one (a recording room has only those).
    let res = c.sheet ? { ok: false, detail: `No source the app has covers this activity in a room of ${fmt.m3(g.V)}.` } : METHODS[c.method](c, g);
    if (!res.ok) {
      const x = g ? gapFor(r, g) : null, j = x ? joinFor(r, g, own, x) : null;
      if (x) { use(j ? joined(sheetCategory(cat, x), j) : sheetCategory(cat, x)); res = METHODS.sheet(c, g); }
    }
    if (!res.ok) {
      fail('method', res.detail);
      return out('outside', 'Outside the criterion', `${ref.short}, ${c.name}: ${res.detail} Choose another main activity whose criterion covers this room, or set the project's own target.`, base);
    }
    const v = values(c, res, g);
    pass('method', [...res.steps, ...v.steps].join(' '));

    // 6. The record kept with the target.
    const record = {
      category: cat.id, criterion: c.id, reference: `${ref.short} (${ref.issuer})`, clause: c.clause, condition: c.condition,
      units: c.units, inputs: c.inputs.length ? { volumeM3: round(g.V, 1) } : {}, method: [...res.steps, ...v.steps].join(' '),
      evidence: ref.evidence, ...(c.about ? { about: c.about } : {}), ...(c.guide ? { guide: true } : {}), ...(c.join ? { joined: true } : {}),
    };
    pass('record', `${ref.short}, ${c.clause}`);
    return out('ok', c.guide ? 'Guide value' : 'Target from a verified criterion', '', Object.assign({ target: Object.assign({ form: v.form, preferred: v.preferred, min: v.min, max: v.max }, v.tsoll != null ? { tsoll: v.tsoll } : {}, { record }), steps: [...res.steps, ...v.steps], dry: v.form === 'max' ? dryOf(own, v.max) : null }, base));
  }

  function recommend(room) {
    const a = availability(room);
    if (a.status !== 'ok') return null;
    const r = room, c = a.criterion, ref = a.reference, cat = a.category, t = a.target, g = AM.acoustics.geometry(r);
    const also = (c.also || []).map(id => D.REFERENCES[id]);
    const notes = [];
    if (c.bands === 'din-a' || c.bands === 'din-a5') notes.push('DIN 18041 sets this target for the room in use, with 80 % of its normal occupancy present. The room is measured as it is, usually empty, and an empty room reads longer than the same room in use. The standard\'s Annex A converts between the two with set absorption values per person; those values could not be verified, so the app does not convert. A room that meets the target empty will read somewhat shorter in use.');
    if (c.method === 'din-b-sabine') notes.push(`DIN 18041 recommends a minimum amount of sound absorption for this room (group ${c.group}), not a reverberation time. The app turns it into an upper limit with Sabine's formula, as published summaries of the standard do. There is no preferred value or lower limit: an average from 250 Hz to 2 kHz of at most ${fmt.s(t.max)} meets it. DIN 18041 sets it for the room furnished, without people.`);
    if (c.method === 'maximum') notes.push(`${ref.short} gives only an upper limit, at ${c.band} Hz. One pitch says little about a room, so the app uses the same number for the average from 250 Hz to 2 kHz, the range DIN 18041 uses for offices (group B).`);
    if (c.method === 'ebu-tm') {
      notes.push('EBU Tech 3276 sets this criterion in third-octave bands, measured with the room\'s own loudspeakers. The app measures octave bands with the device\'s speaker and compares their average with the range.');
      if (g.floor < c.roomSize.floorMinListening) notes.push(`This room has ${fmt.m2(g.floor)} of floor: enough for a sound control room (${c.roomSize.floorMin} m²), less than EBU Tech 3276 asks of a reference listening room (${c.roomSize.floorMinListening} m²).`);
      notes.push(verdictNote({ source: 'recommended', record: { criterion: c.id } }));
    }
    if (c.about) notes.push(c.about);
    if (a.dry) notes.push(`${ref.short} gives no lower limit. The app warns when the average is below ${fmt.s(a.dry.level)} (${a.dry.why}): a room that dry feels lifeless and is tiring to talk in. That level is the app's own check, not part of the source.`);
    if (c.method === 'home-fit') notes.push('The range is for the average from 250 Hz to 4 kHz, as its source gives it. The preferred value is the study\'s value at 500 Hz, used as a guide and as the aim for treatment.');
    if (c.method === 'rp22-tm') notes.push('The guideline adds that the decay time may often be slightly longer than its formula gives, and that a room that is too dry sounds dead. It also asks for a smooth curve from 32 Hz to 8 kHz in third-octave bands, which the app does not check: it measures octave bands from 125 Hz to 4 kHz.');
    if (c.method === 'below') notes.push(`${ref.short} gives only an upper limit. There is no preferred value or lower limit: an average over ${c.at} of at most ${fmt.s(t.max)} meets it.`);
    if (ref.evidence === 'secondary') notes.push(`${ref.note}`);
    if (c.sheet) notes.push(`${c.join ? 'The small-room rule' : 'This number'} comes from "RT60 Reference Database.xlsx", sheet "App Gap Targets": the app's own criteria stop before this room.`);
    if (cat.basis === 'definition') notes.push(fitNote(ref));
    // Notes only: the surfaces and furnishing never change the target.
    const fin = AM.services.surfaces && r.surfaces ? AM.services.surfaces.finishes(r) : null;
    if (r.furnishing === 'Empty') notes.push('The room is unfurnished. Furniture and people add absorption, so it will read shorter once furnished and in use. The target does not change.');
    if (fin && fin.described && !fin.soft) notes.push('The finishes are hard and there is no acoustic treatment yet, so a room like this usually measures above its target.');

    const summary = t.form === 'max' ? `For a ${r.type.toLowerCase()} that is at most ${fmt.s(t.max)} ${c.judged ? c.judged : `on average, ${c.at ? '500 Hz to 2 kHz' : '250 Hz to 2 kHz'}`}.` : `For ${fmt.m3(g.V)} that is ${fmt.s(t.preferred)}, within ${t.min.toFixed(2)}–${fmt.s(t.max)}.`;
    const workings = [
      ['Room category', `${r.type} · ${r.use}`],
      ['Reference', [ref, ...also].map(x => `${x.number}, ${x.edition} · ${x.issuer}`).join('; ')],
      ['Clause', c.clause],
      ['Applies because', cat.why],
      ['Inputs used', c.inputs.length ? `Volume ${fmt.m3(g.V)} (${fmt.dims(g)})` : 'None: a fixed value for this use'],
      ['Method', a.steps.join(' ')],
      ['Condition', c.condition],
      ['Units and bands', c.units],
      ['Verification', `${verifiedText(ref)} ${c.checked}`],
    ];
    return Object.assign({}, t, {
      criterionId: c.id, criterion: c, reference: ref, source: ref, category: cat,
      basisLabel: `${ref.short}, ${c.name}`, clause: c.clause, condition: c.condition,
      reason: `${cat.why} ${summary}`, steps: a.steps, workings, notes, sources: [ref, ...also], checks: a.checks, record: t.record,
      fit: cat.basis === 'definition' ? fitNote(ref) : null, about: c.about || null, guide: !!c.guide, trust: trustOf(r, c), refId: refIdOf(r, c), dry: a.dry,
    });
  }
  // How far this target can be trusted (the workbook: "App Trust Levels" for the app's own criteria, each row's own trust
  // for the others), and its source's id there. null for a room the workbook does not have.
  const trustRow = (r, c) => ofIndustry(X.trust.filter(t => t.type === r.type && t.use === r.use && t.rule === c.id), r.industry)[0] || null;
  function trustOf(r, c) {
    if (c.sheet) { const x = gapRows(r.type, r.use, r.industry).find(y => y.rule === c.id) || c.sheet; return { level: x.trust, why: c.join ? 'Published rules cover the sizes on both sides; the join between them is the app\'s own.' : c.guide ? 'No source covers this room at this size, so the app uses the closest similar one.' : TRUST_WHY[x.trust] }; }
    const t = trustRow(r, c);
    return t ? { level: t.trust, why: t.why } : null;
  }
  const refIdOf = (r, c) => (c.sheet ? c.sheet.ref : (trustRow(r, c) || {}).ref || null);

  AM.services.target = {
    kind: 'standards-based', usesFor, knownUses, retiredUse, offeredTypes, typeGroups, useGroups, offeredIndustries, category, availability, recommend,
    form, complete, aim, rangeText, valueText, meetsText, fullText, isDin, verdictNote, verifiedText, gapRows, GUIDE_NOTE, guideText,
  };
})(window.AM);
