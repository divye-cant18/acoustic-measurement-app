/* Evaluation policy — how a room is judged against its target: BY THE AVERAGE, and by nothing else.

   The rule (decided 16 December 2026, for this app and for Estimate): the room's RT60 is one number, the average over
   the octave bands its target is set for (AM.services.rt60Average.ofBands, the 3-band rule). That average within the
   target passes the room; outside it, it does not. No band passes or fails a room on its own, and no band is warned about:
   each band's own value is only part of the average. Some of the sources (DIN 18041, EBU Tech 3276, CEDIA/CTA-RP22) also
   set limits for each band. The app does not check those, and the basis says so, so a verdict is never read as the
   source's own check.

   Contract:
     policyFor(room, target) -> Policy   which bands the average is taken over, and where that comes from
       { id, name, label, short, span, primary: [f] (the bands of the average), open (the average has to be inside the
         limits, not on them: EBU), dry: { level, why } | null, basis, brief, interpretation, criterion, custom }
     verdict(summary, target, policy) -> Verdict
       { available, status (above | within | below), near, value, dry, used: [f], leftOut: [f], reason }
       near: inside the range, but above its preferred value: called "Acceptable", not "Meets the target" (asked for on
         17 December 2026). Only the word changes: the limits, the status and the amounts of treatment are the same
     nearText(target) -> "above the 0.40 s target, but inside the allowed range (0.32–0.48 s)"
       summary: the average (AM.services.rt60Average.ofBands, or .ofPrediction for a prediction)
       dry: the average, when the target is only an upper limit and the average is under the app's own "too dry" level
         (pol.dry, AM.services.target): the status is then below, never a plain pass
       leftOut: bands of the average that could not be measured; the answer is the average of the others
     bandRows(values, policy, used) -> [{ f, rt, inMean }] for the six octave bands: the values themselves, and whether each
       is part of the average (used: the bands the average was taken over; without it, the policy's)
     meanRow(value, target, policy, status, from) -> the average as the row of the range view
     outside(verdict, target, would) -> "the average, 0.72 s, is outside 0.30–0.60 s", or '' when it is not
     explain(verdict, target, policy) -> { headline, tone, lines: [text] } in plain words
     POLICIES

   The bands of the average, by the criterion of the target (js/data/targets.js; sources: docs/TARGET-CRITERIA.md):
     din-a, din-a5  DIN 18041:2016 group A: 250 Hz to 2 kHz, where its range 0.8–1.2 × T_soll applies.
     nbc-office     NBC 2016 offices and canteens: 250 Hz to 2 kHz, the bands DIN 18041 uses for offices (group B).
     din-b          DIN 18041 group B as an RT60 limit: 250 Hz to 2 kHz.
     ebu            EBU Tech 3276 §2.3: Tm, the room's own mean from 250 Hz to 4 kHz, strictly between 0.2 and 0.4 s.
     home           Homes: 250 Hz to 4 kHz (IEC TR 60268-13 gives 0.3–0.6 s for the average from 200 Hz to 4 kHz).
     rp22           CEDIA/CTA-RP22 home theatres: 250 Hz to 4 kHz.
     leed           LEED hotel rooms: 500 Hz to 2 kHz.
     <rule id>      The targets of the workbook's sheet "App Gap Targets" (js/data/rt60-reference.generated.js): the bands of
                    its column "Checked On" (sheetPolicy).
     join           A room between such a rule and DIN 18041 (25–30 m³, AM.services.target joinFor): the bands of that rule.
     default        No verified criterion (the project's own target, entered by the user): 500 Hz to 2 kHz, the app's
                    convention, and said so wherever it is shown. */
(function (AM) {
  'use strict';
  const A = AM.acoustics, BANDS = AM.demo.BANDS;
  const { fmt, isNum } = AM.util;
  const one = f => (f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`);
  const hz = fs => (fs.length === 1 ? one(fs[0]) : `${one(fs[0])}–${one(fs[fs.length - 1])}`);
  const MID4 = [250, 500, 1000, 2000], MID5 = [250, 500, 1000, 2000, 4000];
  const ONLY = fs => `The app judges the average from ${hz(fs)} against it, not each band on its own.`;

  const POLICIES = {
    'din-a': {
      id: 'din-a', name: 'Speech range', primary: MID4,
      basis: `DIN 18041:2016, use types A1–A4: the target range is 0.8–1.2 × T_soll, for the bands from 250 Hz to 2 kHz. ${ONLY(MID4)} The standard itself also sets limits for every band from 125 Hz to 4 kHz; those are not checked here, so the verdict is a guide, not an official DIN 18041 check. T_soll is for the room in use, 80 % occupied; the room was measured as it is, and no conversion is applied. An empty room reads longer than the same room in use.`,
    },
    'din-a5': {
      id: 'din-a5', name: 'Speech range', primary: MID4,
      basis: `DIN 18041:2016, use type A5 (sport): the target range is 0.8–1.2 × T_soll, for the bands from 250 Hz to 2 kHz. ${ONLY(MID4)} The standard itself sets the range for each of those bands; that is not checked here. T_soll is for the room in use, 80 % occupied; the room was measured as it is, and no conversion is applied.`,
    },
    ebu: {
      id: 'ebu', name: 'Listening range', primary: MID5, open: true,
      basis: 'EBU Tech 3276 §2.3: Tm, the room\'s own measured mean reverberation time (here 250 Hz–4 kHz), has to lie between 0.2 and 0.4 s. The app judges that average, not each band on its own. The volume formula gives only a guide value for Tm. The recommendation also sets a tolerance around Tm for every third-octave band, a rule between neighbouring bands and limits at 63 Hz and 8 kHz; none of those is checked here.',
    },
    'nbc-office': {
      id: 'nbc-office', name: 'Speech range', primary: MID4,
      basis: `NBC 2016 Part 8 Section 4, clause 8.3.2.1, gives its maximum at 500 Hz only. One pitch cannot show that a room is fine, so the app uses the same number for the average from 250 Hz to 2 kHz, the bands DIN 18041 uses for offices (group B). ${ONLY(MID4)}`,
    },
    'din-b': {
      id: 'din-b', name: 'Speech range', primary: MID4,
      basis: `DIN 18041:2016, group B: the recommended sound absorption applies in the octave bands from 250 Hz to 2 kHz, and the upper limit is worked out from it. ${ONLY(MID4)}`,
    },
    home: {
      id: 'home', name: 'Listening range', primary: MID5,
      basis: 'IEC TR 60268-13 gives its range for the average reverberation time, from 200 Hz to 4 kHz, so the average of the octave bands from 250 Hz to 4 kHz decides. The preferred value is the study\'s value at 500 Hz for a room of this size, a guide and the aim for treatment.',
    },
    rp22: {
      id: 'rp22', name: 'Listening range', primary: MID5,
      basis: 'CEDIA/CTA-RP22 §9.1.1: the formula and the range are for the average decay time, so the average of the octave bands from 250 Hz to 4 kHz decides. Figure 9-2 also draws an upper limit across the pitches; that is not checked here.',
    },
    leed: {
      id: 'leed', name: 'Middle range', primary: [500, 1000, 2000],
      basis: `LEED v4.1, hospitality, credit "Acoustic performance": the reverberation time of a hotel room has to be below 0.6 s at 500 Hz, 1 kHz and 2 kHz. ${ONLY([500, 1000, 2000])}`,
    },
    default: {
      id: 'default', name: 'Middle range', primary: [500, 1000, 2000], interpretation: true,
      basis: 'No verified criterion applies to this room, so no reference sets the bands. The project\'s own target is checked against the average of the middle octave bands, 500 Hz to 2 kHz: the app\'s convention, not part of any reference.',
    },
  };
  /* The workbook's targets: the bands its column "Checked On" names (avg-250-4000, each-500-2000, rp22), without 125 Hz
     where the source judges every band: it gives that band a limit of its own, outside the range. */
  function sheetPolicy(x) {
    const ref = (AM.rt60Reference.refs[x.ref] || {}).short || 'The source', from = `${ref}, ${x.where}`, up = isNum(x.max) && x.min == null, lim = up ? 'at most the limit' : 'within the range';
    const tail = x.guide ? ' This is a guide value: no source covers this room at this size, so an engineer should confirm it.' : '';
    if (x.on === 'rp22') return Object.assign({}, POLICIES.rp22, { id: x.rule, basis: `${POLICIES.rp22.basis}${tail}` });
    const [kind, a, b] = x.on.split('-'), set = BANDS.filter(f => f >= Number(a) && f <= Number(b) && !(kind === 'each' && f === 125));
    const own = kind === 'each' ? ` The source sets this for every one of those bands. ${ONLY(set)}` : x.one != null || x.low != null ? ' The source also limits how far a single band may be above it; that is not checked here.' : '';
    return { id: x.rule, name: 'Checked range', primary: set,
      basis: `${from}: the average of the octave bands from ${hz(set)} has to be ${lim}.${own}${x.pct != null ? ' The source gives only the best value; the range around it is the app\'s own.' : ''}${tail}` };
  }
  ((AM.rt60Reference || {}).gaps || []).forEach(x => { if (!POLICIES[x.rule]) POLICIES[x.rule] = sheetPolicy(x); });
  // A room between two rules (AM.services.target joinFor): the average over the small-room rule's own bands.
  const joinPolicy = j => describe({ id: 'join', name: 'Checked range', primary: j.set,
    basis: `This room is between two published rules: one for rooms below ${j.from} m³ and DIN 18041 for rooms from ${j.to} m³. The app slides the range in a straight line from the one to the other, so a few centimetres never turn a pass into a fail. ${ONLY(j.set)} The join is the app's own, so this is a guide value.` });
  function describe(p) {
    p.label = `${p.name}, ${hz(p.primary)}`; p.short = hz(p.primary); p.span = p.primary.length === 1 ? one(p.primary[0]) : `${one(p.primary[0])} to ${one(p.primary[p.primary.length - 1])}`;
    p.brief = `the average of ${p.short}`;
    return p;
  }
  Object.values(POLICIES).forEach(describe);

  function policyFor(room, target) {
    const rec = room && AM.services.target ? AM.services.target.recommend(room) : null;
    const base = rec && rec.criterion.join ? joinPolicy(rec.criterion.join) : POLICIES[rec ? rec.criterion.bands : 'default'] || POLICIES.default;
    // "Too dry": only for an upper limit, and only where that limit (which the user can change) is above the level.
    const top = target && isNum(target.max) ? target.max : rec ? rec.max : null, dry = rec && rec.dry && isNum(top) && rec.dry.level < top ? rec.dry : null;
    return Object.assign({}, base, {
      dry, open: !!base.open,
      criterion: rec ? `${rec.reference.short}, ${rec.criterion.name}` : null,
      custom: !!(target && target.source === 'custom'),
      interpretation: !!base.interpretation,
    });
  }

  function bandRows(values, pol, used) {
    const set = used && used.length ? used : pol.primary;
    return BANDS.map(f => ({ f, rt: isNum(values[f]) && values[f] > 0 ? values[f] : null, inMean: set.includes(f) }));
  }

  const shown = x => Math.round(Number(x.toFixed(2)) * 100); // compared at the digits shown
  /* The low pitches (500 Hz and below) the target is set for, when the average holds no low pitch at all. A small laptop
     speaker can be too weak to measure them, and they are often the ones that ring longest: without any of them the
     average reads short, and a room that echoes could pass (17 December 2026: the same virtual room read 1.30 s, "does
     not meet", with a full speaker, and 0.36 s, "meets", with one weak below 700 Hz). So the RT60 is still given (the
     3-band rule), but "within" and "below" are not confirmed. "Above" is: the missing low pitches would hardly bring an
     average down. One low pitch in the average is enough: a room that rings there shows in it. */
  const LOW_TOP = 500;
  const unheardOf = (used, pol) => (used.some(f => f <= LOW_TOP) ? [] : pol.primary.filter(f => f <= LOW_TOP));
  // open: why a verdict is not confirmed, in three plain sentences (what is wrong, what it means, what to do).
  const lowOpen = fs => ({ kind: 'low', text: `The low sounds (${fmt.hzList(fs)}) could not be measured`, why: 'They often ring the longest, so the room may echo more than this number says.',
    fix: 'Turn the speaker volume up or connect a bigger speaker, keep the room quiet, and measure again.', short: 'low sounds not measured' });
  // The room size was changed after measuring (AM.derive.sizeChange): no verdict is confirmed, "above" included.
  const SIZE_OPEN = { kind: 'size', text: 'The room size was changed after measuring', why: 'The measurement belongs to the old size.',
    fix: 'Measure the room again, or press “Same room, keep it” if you only corrected the size.', short: 'room size changed after measuring' };
  const sized = (v, changed) => (changed && v.available ? Object.assign({}, v, { open: SIZE_OPEN, confirmed: false, near: false }) : v);
  function verdict(summary, t, pol) {
    if (!summary || !summary.available) {
      return { available: false, status: null, near: false, value: null, dry: null, used: [], open: null, confirmed: false, leftOut: summary ? summary.missing.map(m => m.f) : [], reason: summary && summary.reason ? summary.reason : `No average over ${pol.short}.` };
    }
    const value = summary.value;
    // Only an upper limit, and the average under the app's own level: too dry, whatever the limit says.
    const dry = pol.dry && !isNum(t.min) && shown(value) < shown(pol.dry.level) ? { level: pol.dry.level, why: pol.dry.why, value } : null;
    // EBU: Tm has to lie strictly between the limits (0.2 s < Tm < 0.4 s).
    const against = pol.open && isNum(t.min) && isNum(t.max)
      ? (shown(value) >= shown(t.max) ? 'above' : shown(value) <= shown(t.min) ? 'below' : 'within')
      : A.classify(value, t);
    const status = dry ? 'below' : against, used = summary.included.map(b => b.f), unheard = unheardOf(used, pol);
    const open = status !== 'above' && unheard.length ? lowOpen(unheard) : null;
    const near = status === 'within' && !open && isNum(t.min) && isNum(t.preferred) && shown(value) > shown(t.preferred);
    return { available: true, status, near, value, dry, used, open, confirmed: !open, leftOut: summary.missing.map(m => m.f), reason: null };
  }
  const rangeOf = t => (isNum(t.min) ? `${t.min.toFixed(2)}–${fmt.s(t.max)}` : `at most ${fmt.s(t.max)}`);
  const nearText = t => `above the ${fmt.s(t.preferred)} target, but inside the allowed range (${rangeOf(t)})`;
  const meanRow = (value, t, pol, status, from) => Object.assign({ f: 0, label: 'Average', sub: pol.short, rt: isNum(value) ? value : null, min: isNum(t.min) ? t.min : null, max: t.max,
    status: isNum(value) ? status : 'insufficient' }, from != null ? { from } : {});
  // would: for a prediction ("would be outside").
  const outside = (v, t, would) => (!v || !v.available || v.status === 'within' ? '' : v.dry ? `the average, ${fmt.s(v.value)}, ${would ? 'would be' : 'is'} under ${fmt.s(v.dry.level)}, so dry that the room ${would ? 'would feel' : 'feels'} lifeless`
    : `the average, ${fmt.s(v.value)}, ${would ? 'would be' : 'is'} ${isNum(t.min) ? `outside ${rangeOf(t)}` : `above the ${fmt.s(t.max)} limit`}`);

  // In plain words, for the person showing the result: what the verdict is and why.
  function explain(v, t, pol) {
    if (!v.available) return { headline: 'Not assessed', tone: 'warn', lines: [v.reason] };
    const extra = v.used.some(f => !pol.primary.includes(f));
    const some = extra || v.leftOut.length > 0, range = isNum(t.min) ? `between ${t.min.toFixed(2)} and ${fmt.s(t.max)}` : `at most ${fmt.s(t.max)}`;
    const avg = `The average ${some ? `over ${fmt.hzList(v.used)}` : `from ${pol.span}`} is ${fmt.s(v.value)}`;
    const lost = v.leftOut.length ? [`${fmt.hzList(v.leftOut)} could not be measured, so ${v.leftOut.length > 1 ? 'they are' : 'it is'} left out.`] : [];
    if (!v.confirmed) {
      return { headline: 'Not confirmed yet', tone: 'warn', lines: [`${avg}. The target is ${range}.`, `${v.open.text}. ${v.open.why} ${v.open.fix}`] };
    }
    if (v.dry) {
      return { headline: 'Too dry', tone: 'warn', lines: [`${avg}. It is within the limit (${range}), but so dry that the room feels lifeless and is tiring to talk in.`,
        `The target's source gives no lower limit. The app warns below ${fmt.s(v.dry.level)}: ${v.dry.why}.`, ...lost] };
    }
    if (v.near) return { headline: 'Acceptable', tone: 'good', lines: [`${avg}: ${nearText(t)}.`, ...lost] };
    if (v.status === 'within') return { headline: 'Meets the target', tone: 'good', lines: [`${avg}, ${isNum(t.min) ? range : `within the ${fmt.s(t.max)} limit`}.`, ...lost] };
    return { headline: v.status === 'above' ? 'Does not meet the target' : 'Drier than the target', tone: 'warn', lines: [`${avg}: it should be ${range}.`, ...lost] };
  }

  AM.services.evaluation = { POLICIES, policyFor, bandRows, verdict, meanRow, outside, nearText, explain, sized };
})(window.AM);
