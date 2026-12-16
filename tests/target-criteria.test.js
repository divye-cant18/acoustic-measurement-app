/* Tests of the standards-based RT60 targets in the whole application (tests/target-criteria.html). Development only.
   Results on the page and in window.TARGET_CRITERIA_TEST (window.TARGET_CRITERIA_DONE resolves).

   The rule under test (js/data/targets.js, js/services/target.js, docs/TARGET-CRITERIA.md): a target RT60 is generated
   only for a room category whose criterion is verified and applies to the room use, with the inputs the criterion needs,
   by the documented method and within its stated conditions; otherwise none, with the reason. Expected values are worked
   out by hand in the comments, from the formulas and values of the references, not from the code under test.

    1 the register: every reference, criterion and category complete and traceable; ids stable and unique
    2 supported categories: the target of each kind of criterion, by hand; the six checks; the record kept with it
    3 incomplete and unsupported categories: no target, the reason, never another category's value
    4 required inputs and documented conditions: a missing input is asked for; at and beyond each volume limit
    5 what Room Setup offers: only categories with a verified criterion (and "Other"); saved ones kept
    6 the Target step: follows the criterion, stays empty without one, the project's own target needs its source
    7 saved projects: room data unchanged, an unverified saved target kept apart and not used, review flagged
    8 the screens: Target with and without a criterion, Room Setup's lists and status */
(function () {
  'use strict';
  const results = window.TARGET_CRITERIA_TEST = [];
  const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: detail == null ? '' : String(detail) }); show(); };
  const status = t => { const el = document.getElementById('tc-status'); if (el) el.textContent = t; };
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  function show() {
    const el = document.getElementById('tc-out');
    if (el) el.innerHTML = results.map(t => `<li class="${t.ok ? 'ok' : 'bad'}"><b>${t.ok ? 'PASS' : 'FAIL'}</b> ${esc(t.name)}<br><small>${esc(t.detail)}</small></li>`).join('');
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const json = o => JSON.stringify(o);

  const CORP = 'Corporate offices and meeting rooms', EDU = 'Education and training facilities', STUDIO = 'Recording and music studios',
    HOSP = 'Hospitality and restaurants', HEALTH = 'Healthcare facilities', AUD = 'Auditoriums and performance spaces', IND = 'Industrial and commercial facilities', RES = 'Residential spaces';

  /* ---------- before the app loads: a clean store, and projects saved by an earlier version ---------- */
  const IKEY = 'acoustic-measurement-prototype', PKEY = id => `${IKEY}:p:${id}`;
  const saved = (id, room, target) => {
    const now = new Date().toISOString();
    return { id, kind: 'new', createdAt: now, updatedAt: now, lastStage: 'target',
      room: Object.assign({ name: id, occupancy: null, furnishing: 'Furnished', floor: '', walls: '', ceiling: '', existing: 'None' }, room), target,
      setup: { deviceKind: null, deviceId: 'default', deviceLabel: '', permission: 'not-requested', input: null, position: 'P1', signal: 'sweep', sweepLevelDb: 0, noise: null, noiseAttempt: null, prep: {} },
      measurement: { recording: null, failed: null, retry: null }, processing: { result: null, attempt: null, history: [] },
      treatment: { items: [], active: null }, completed: ['home', 'room', 'target'], review: [] };
  };
  const SEEDS = [
    // Earlier: DIN 18041 group B3 turned into an RT60 by Sabine, with an invented design value.
    saved('old-restaurant', { industry: HOSP, type: 'Restaurant', use: 'Dining and socialising', L: 15, W: 10, H: 3 }, { preferred: 0.65, min: 0.52, max: 0.82, source: 'recommended', basis: 'DIN 18041:2016, Group B3, longer stays' }),
    // Earlier: A3 narrowed by the ANSI/ASA S12.60-2010 limit to 0.60 s.
    saved('old-classroom', { industry: EDU, type: 'Classroom', use: 'Teaching', L: 9, W: 7, H: 3 }, { preferred: 0.56, min: 0.45, max: 0.6, source: 'recommended', basis: 'DIN 18041:2016, Group A3, teaching and communication + ANSI/ASA S12.60-2010' }),
    // Earlier: a retail store offered every activity; this one was saved with "Meetings and presentations".
    saved('old-retail', { industry: IND, type: 'Retail store', use: 'Meetings and presentations', L: 12, W: 8, H: 3.5 }, { preferred: 0.58, min: 0.46, max: 0.69, source: 'recommended', basis: 'DIN 18041:2016, Group A3, teaching and communication' }),
    // A target the user set: kept as theirs.
    saved('old-office-custom', { industry: CORP, type: 'Private office', use: 'Focused desk work', L: 5, W: 4, H: 3 }, { preferred: 0.6, min: 0.48, max: 0.72, source: 'custom', basis: 'Adjusted from DIN 18041:2016, Group B4, workrooms' }),
    saved('old-worship-custom', { industry: AUD, type: 'Place of worship', use: 'Spoken services', L: 12, W: 8, H: 5 }, { preferred: 0.5, min: 0.4, max: 0.6, source: 'custom', basis: 'Adjusted from an earlier recommendation' }),
    // The project's own target, entered while the app had no criterion for homes and hotel rooms (before December 2026).
    saved('own-home', { industry: RES, type: 'Living room', use: 'Living and relaxing', L: 5, W: 4, H: 2.7 }, { preferred: 0.5, min: 0.4, max: 0.6, form: 'range', source: 'custom', basis: 'Set for the project: no verified criterion applies to this room', note: 'Client specification 4.2' }),
    saved('own-hotel', { industry: HOSP, type: 'Hotel guest room', use: 'Sleeping and relaxing', L: 5, W: 4, H: 2.7 }, { preferred: 0.5, min: 0.4, max: 0.55, form: 'range', source: 'custom', basis: 'Set for the project: no verified criterion applies to this room', note: 'Client specification 4.2' }),
    // Earlier: EBU Tech 3276 for a home studio with 24 m² of floor (the criterion's rooms have at least 30 m²).
    saved('old-small-studio', { industry: STUDIO, type: 'Home studio', use: 'Mixing and critical listening', L: 6, W: 4, H: 2.7 }, { preferred: 0.22, min: 0.2, max: 0.4, source: 'recommended', basis: 'EBU Tech 3276, Reference listening room or sound control room' }),
  ];
  (function seed() {
    const P = 'target-criteria-test:';
    [localStorage, sessionStorage].forEach(st => {
      const keys = [];
      for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k && k.startsWith(P)) keys.push(k.slice(P.length)); }
      keys.forEach(k => st.removeItem(k));
    });
    SEEDS.forEach(p => localStorage.setItem(PKEY(p.id), JSON.stringify(p)));
    localStorage.setItem(IKEY, JSON.stringify({ v: 2, activeId: null, ids: SEEDS.map(p => p.id) }));
  })();

  async function run() {
    await window.APP_READY;
    await sleep(200);
    const A = window.AM, S = A.store, W = A.workflow, D = A.demo, TS = A.services.target, TD = A.targetData, EV = A.services.evaluation;
    const room = (industry, type, use, L, W2, H, extra) => Object.assign({ industry, type, use, L, W: W2, H }, extra || {});
    const tri = t => (t ? [t.preferred, t.min, t.max] : null);

    /* ===== 1. the register ===== */
    status('Register…');
    {
      const refs = Object.values(TD.REFERENCES), crits = Object.values(TD.CRITERIA);
      const refBad = refs.filter(r => !(r.id && r.number && r.edition && r.title && r.issuer && r.short && ['primary', 'secondary'].includes(r.evidence) && r.checkedIn && r.checkedIn.length));
      check('Every reference has its number, edition, title, issuer and how its values were checked', !refBad.length, refBad.length ? refBad.map(r => r.id).join(', ') : refs.map(r => `${r.short} (${r.evidence})`).join(' · '));
      const critBad = crits.filter(c => !(c.id && TD.REFERENCES[c.reference] && c.status === 'verified' && c.clause && c.condition && c.units && Array.isArray(c.inputs) && c.checked && c.bands && EV.POLICIES[c.bands] && ['range', 'max'].includes(c.form)));
      check('Every criterion names its reference, clause, condition, units, inputs, band rule, form and what it was checked in', !critBad.length, critBad.length ? critBad.map(c => c.id).join(', ') : `${crits.length} criteria`);
      const types = [...new Set(D.INDUSTRIES.flatMap(i => i.types))].filter(t => t !== D.OTHER_TYPE);
      const cats = types.flatMap(t => TS.knownUses(t).map(u => TS.category(t, u)));
      const catBad = cats.filter(c => !c || !c.id || !c.industryIds.length || !c.typeId || !c.useId || !['verified', 'incomplete', 'unsupported'].includes(c.status)
        || (c.status === 'verified' ? !(c.criterion && c.reference && c.why && ['example', 'definition'].includes(c.basis)) : !(c.reason && !c.criterion)));
      const ids = cats.map(c => c.id);
      check('Every room category has a stable id, its industries, room type and subtype (main activity), and a status: a verified criterion with why it applies, or the reason it has none',
        !catBad.length && new Set(ids).size === ids.length && cats.every(c => /^rt\.[a-z0-9-]+\/[a-z0-9-]+$/.test(c.id)),
        catBad.length ? catBad.map(c => (c ? c.id : 'missing')).join(', ') : `${cats.length} categories: ${cats.filter(c => c.status === 'verified').length} verified, ${cats.filter(c => c.status === 'incomplete').length} incomplete, ${cats.filter(c => c.status === 'unsupported').length} unsupported`);
      const meet = TS.category('Meeting room', 'Meetings and presentations');
      check('A category\'s id and parents are fixed: Meeting room · Meetings and presentations is rt.meeting-room/meetings, in the corporate industry, on DIN 18041 A3',
        meet.id === 'rt.meeting-room/meetings' && json(meet.industryIds) === json(['ind.corporate']) && meet.criterion.id === 'din18041-A3', `${meet.id} · ${meet.industryIds} · ${meet.criterion.id}`);
      check('References checked and not used for targets are listed with the reason (IS 2526, BB93, ANSI/ASA S12.60, ISO 23591, ISO 22955, HTM 08-01, FGI, WHO 1999, ISO 16283-1)',
        ['is2526', 'bb93', 'ansiS1260', 'iso23591', 'iso22955', 'htm0801', 'fgi2010', 'who1999', 'iso16283'].every(k => TD.NOT_USED[k] && TD.NOT_USED[k].reason), Object.keys(TD.NOT_USED).join(', '));
    }

    /* ===== 2. supported categories ===== */
    status('Supported…');
    {
      // DIN 18041 A3, 10 × 6 × 3 = 180 m³: 0.32 × lg 180 − 0.17 = 0.32 × 2.25527 − 0.17 = 0.55169 s → 0.55; × 0.8 = 0.44135 → 0.44; × 1.2 = 0.66202 → 0.66
      const a3 = TS.recommend(room(CORP, 'Meeting room', 'Meetings and presentations', 10, 6, 3));
      check('Meeting room, 180 m³: DIN 18041 A3, T_soll = 0.32·lg V − 0.17 = 0.55 s, range 0.44–0.66 s', json(tri(a3)) === json([0.55, 0.44, 0.66]) && a3.form === 'range' && a3.criterionId === 'din18041-A3', json(tri(a3)));
      // A4, 180 m³: 0.26 × 2.25527 − 0.14 = 0.44637 → 0.45; 0.35710 → 0.36; 0.53565 → 0.54
      const a4 = TS.recommend(room(CORP, 'Conference room', 'Video calls and hybrid meetings', 10, 6, 3));
      check('Conference room for video calls, 180 m³: DIN 18041 A4 (its example: the video-conference room), 0.45 s (0.36–0.54 s)', json(tri(a4)) === json([0.45, 0.36, 0.54]) && a4.category.basis === 'example', json(tri(a4)));
      // "Speech/presentation, inclusive", 12 × 10 × 5 = 600 m³, by the A3 formula: 0.32 × 2.77815 − 0.17 = 0.71901 → 0.72; 0.57521 → 0.58; 0.86281 → 0.86
      const a2i = TS.recommend(room(EDU, 'Lecture hall', 'Lectures and presentations, inclusive', 12, 10, 5));
      check('Lecture hall, inclusive lectures, 600 m³: DIN 18041 "speech/presentation, inclusive" by the A3 formula, 0.72 s (0.58–0.86 s)', json(tri(a2i)) === json([0.72, 0.58, 0.86]) && a2i.criterionId === 'din18041-A2i', json(tri(a2i)));
      // A5, 25 × 20 × 10 = 5000 m³: 0.75 × 3.69897 − 1.00 = 1.77423 → 1.77; 1.41938 → 1.42; 2.12907 → 2.13
      const a5 = TS.recommend(room(EDU, 'Sports hall', 'Sport and exercise', 25, 20, 10));
      check('Sports hall, 5000 m³: DIN 18041 A5, 1.77 s (1.42–2.13 s), averaged over 250 Hz–2 kHz', json(tri(a5)) === json([1.77, 1.42, 2.13]) && EV.policyFor(room(EDU, 'Sports hall', 'Sport and exercise', 25, 20, 10), a5).short === '250 Hz–2 kHz', json(tri(a5)));
      // NBC 2016 clause 8.3.2.1: small private offices 0.75 s; general (incl. open-plan) offices 1.0 s; canteens 1.0 s; all at 500 Hz.
      const off = TS.recommend(room(CORP, 'Private office', 'Focused desk work', 4, 3, 2.7)), open = TS.recommend(room(CORP, 'Open-plan office', 'Focused desk work', 20, 15, 3)), cant = TS.recommend(room(CORP, 'Staff canteen', 'Dining and socialising', 12, 10, 3));
      check('Offices and canteens (NBC 2016, clause 8.3.2.1, at 500 Hz): small private office at most 0.75 s; open-plan office and staff canteen at most 1.00 s; no preferred value or lower limit',
        [off, open, cant].every(r => r.form === 'max' && r.preferred === null && r.min === null) && off.max === 0.75 && open.max === 1 && cant.max === 1 && /8\.3\.2\.1/.test(off.clause) && /500 Hz/.test(off.clause),
        [off, open, cant].map(r => TS.fullText(r)).join(' · '));
      // EBU Tech 3276, 7 × 5 × 3 = 105 m³: guide Tm = 0.25 × 1.05^(1/3) = 0.25 × 1.01640 = 0.25410 → 0.25; §2.3: the room's
      // measured Tm has to lie between 0.2 and 0.4 s, and each band within ±0.05 s of it (judged in AM.services.evaluation).
      const ebu = TS.recommend(room(STUDIO, 'Control room', 'Mixing and critical listening', 7, 5, 3));
      check('Control room, 105 m³: EBU Tech 3276, guide Tm = 0.25·(V/100 m³)^⅓ = 0.25 s; the measured Tm between 0.20 and 0.40 s', json(tri(ebu)) === json([0.25, 0.2, 0.4]) && ebu.reference.id === 'ebu3276', json(tri(ebu)));
      const av = TS.availability(room(CORP, 'Meeting room', 'Meetings and presentations', 10, 6, 3));
      check('The six checks are made in order and all pass: category, verified criteria, applies to the use, inputs, documented method, record',
        json(av.checks.map(c => c.id)) === json(['category', 'criteria', 'applies', 'inputs', 'method', 'record']) && av.checks.every(c => c.ok === true && c.detail), av.checks.map(c => `${c.id}: ${c.ok}`).join(', '));
      const rec = a3.record;
      check('The target carries its record: the category, criterion, reference with issuer, clause, condition (room in use, 80 % occupied), units, the volume used and the method written out',
        rec.category === 'rt.meeting-room/meetings' && rec.criterion === 'din18041-A3' && /DIN 18041:2016-03/.test(rec.reference) && /DIN/.test(rec.reference) && /Unterricht\/Kommunikation/.test(rec.clause) && /80 %/.test(rec.condition)
          && rec.inputs.volumeM3 === 180 && /T_soll = 0\.32 × lg 180 − 0\.17 = 0\.55 s/.test(rec.method) && rec.evidence === 'secondary', json(rec).slice(0, 400));
      check('A target checked only in published sources says so (DIN 18041: the standard itself was not available), with the publications named',
        a3.reference.evidence === 'secondary' && a3.notes.some(n => /was not available/.test(n)) && a3.workings.some(([k, v]) => k === 'Verification' && /BNB 3\.1\.4/.test(v)), a3.workings.find(([k]) => k === 'Verification')[1]);
      // The room's surfaces, furnishing and occupancy never change the target.
      const plain = TS.recommend(room(CORP, 'Meeting room', 'Meetings and presentations', 10, 6, 3)), busy = TS.recommend(room(CORP, 'Meeting room', 'Meetings and presentations', 10, 6, 3, { occupancy: 40, furnishing: 'Empty', furnishings: ['upholstered', 'curtains'] }));
      check('Occupancy, furnishing and what is in the room never change the target (no conversion by people or furniture)', json(tri(plain)) === json(tri(busy)), `${json(tri(plain))} = ${json(tri(busy))}`);
      // Every verified category gives its own criterion's target at 10 × 8 × 3 = 240 m³ (inside every range used).
      const types = [...new Set(D.INDUSTRIES.flatMap(i => i.types))].filter(t => t !== D.OTHER_TYPE);
      const wrong = types.flatMap(t => TS.usesFor(t).map(u => { const c = TS.category(t, u), size = c.criterion.id === 'home-furnished-room' ? [5, 4, 2.7] : [10, 8, 3], r = TS.recommend(room(D.industryFor(t), t, u, ...size)); return c.criterion.sheet ? (r && r.criterion.sheet && r.category.id === c.id ? null : `${t} · ${u}`) : !r || r.criterionId !== c.criterion.id || r.category.id !== c.id ? `${t} · ${u}` : null; })).filter(Boolean);
      check('Every verified category gives a target from its own criterion, a recording room from the workbook (240 m³; living rooms and bedrooms at 54 m³)', !wrong.length, wrong.join(', ') || `${types.reduce((n, t) => n + TS.usesFor(t).length, 0)} categories`);
    }

    /* ===== 3. incomplete and unsupported ===== */
    status('No criteria…');
    {
      // Every room type the app knows, those no longer offered too (16 December 2026: every offered activity has a target).
      const types = [...new Set(D.ALL_INDUSTRIES.flatMap(i => [...i.types, ...i.retired]))].filter(t => t !== D.OTHER_TYPE);
      const none = types.flatMap(t => TS.knownUses(t).filter(u => TS.category(t, u).status !== 'verified').map(u => [t, u]));
      const leaked = none.filter(([t, u]) => { const r = room(D.industryFor(t), t, u, 10, 8, 3), a = TS.availability(r); return TS.recommend(r) || a.target || !['incomplete', 'unsupported'].includes(a.status) || !/No verified target criteria/.test(a.message); });
      check('No category without a verified criterion gets a target: each says "No verified target criteria" and why (none substituted)', !leaked.length && none.length > 0, leaked.length ? leaked.map(x => x.join(' · ')).join(', ') : `${none.length} categories`);
      const rest = TS.availability(room(HOSP, 'Restaurant', 'Dining and socialising', 12, 10, 3)), cant = TS.recommend(room(CORP, 'Staff canteen', 'Dining and socialising', 12, 10, 3));
      check('A restaurant is incomplete (DIN 18041 B3 gives only A/V ≥ 0.20 m²/m³); it never takes the canteen\'s NBC limit, though both are for dining',
        rest.status === 'incomplete' && /group B3/.test(rest.message) && /A\/V ≥ 0\.20/.test(rest.message) && !rest.target && cant && cant.max === 1, rest.message);
      const checks = rest.checks.map(c => c.ok);
      check('The checks stop where the category fails: recognised (passed), verified criteria (failed), the rest not reached', json(checks) === json([true, false, null, null, null, null]), json(checks));
      const wor = TS.availability(room(AUD, 'Place of worship', 'Spoken services', 20, 12, 8)), recd = TS.availability(room(STUDIO, 'Recording studio', 'Recording', 6, 5, 3));
      check('Unsupported, with the reason: a place of worship (DIN 18041 excludes them), a recording room',
        wor.status === 'unsupported' && /excludes churches/.test(wor.message) && recd.status === 'unsupported', [wor, recd].map(a => a.status).join(', '));
      const other = TS.availability(room(CORP, 'Other', '', 5, 4, 3, { typeOther: 'Podcast booth' })), otherUse = TS.availability(room(CORP, 'Other', 'Teaching', 9, 7, 3, { typeOther: 'Seminar room' }));
      check('A room type the user names ("Other") is unsupported even with a main activity that has a criterion elsewhere (never another room type\'s target)',
        other.status === 'unsupported' && /Podcast booth/.test(other.message) && otherUse.status === 'unsupported' && !TS.recommend(room(CORP, 'Other', 'Teaching', 9, 7, 3, { typeOther: 'Seminar room' })), `${other.status}; ${otherUse.status}`);
      const custInd = TS.availability(room(D.OTHER_INDUSTRY, 'Other', '', 5, 4, 3, { industryOther: 'Transport', typeOther: 'Ticket hall' })), mismatch = TS.availability(room(HOSP, 'Retail store', 'Meetings and presentations', 12, 8, 3.5));
      check('A custom industry is unsupported; a saved activity that is not one of the room type\'s categories is unsupported, not matched to another', custInd.status === 'unsupported' && mismatch.status === 'unsupported', `${custInd.status}; ${mismatch.status}: ${mismatch.message}`);
    }

    /* ===== 4. required inputs and documented conditions ===== */
    status('Inputs and conditions…');
    {
      const need = TS.availability(room(EDU, 'Classroom', 'Teaching', null, 7, 3));
      check('A criterion that needs the volume asks for the room size before any target: needs-input, the input named, no target', need.status === 'needs-input' && json(need.missing) === json(['volume']) && /length, width and height/.test(need.message) && !need.target && need.checks.find(c => c.id === 'inputs').ok === false, need.message);
      const nbc = TS.availability(room(CORP, 'Private office', 'Focused desk work', null, null, null));
      check('A criterion with no inputs (NBC 2016\'s fixed maximum) does not ask for the size', nbc.status === 'ok' && nbc.target.max === 0.75, nbc.status);
      const st = (type, use, ind, L, W2, H) => { const a = TS.availability(room(ind, type, use, L, W2, H)); return a.status === 'ok' ? a.target.preferred : a.status; };
      // A3: 5 × 3 × 2 = 30 m³ (the lower limit, included): 0.32 × lg 30 − 0.17 = 0.32 × 1.47712 − 0.17 = 0.30268 → 0.30;
      //     3 × 3.332 × 3 = 29.988 m³: outside; 9.99 × 10 × 10 = 999 m³: 0.32 × 2.99957 − 0.17 = 0.78986 → 0.79; 1000 m³: outside
      const a3 = [st('Classroom', 'Teaching', EDU, 5, 3, 2), st('Classroom', 'Teaching', EDU, 3, 3.332, 3), st('Classroom', 'Teaching', EDU, 9.99, 10, 10), st('Classroom', 'Teaching', EDU, 10, 10, 10)];
      const gbg = TS.recommend(room(EDU, 'Classroom', 'Teaching', 3, 3.332, 3)); // changed 16 December 2026: outside the formula a published value for the size, when there is one
      check('A3 range 30 m³ ≤ V < 1000 m³: 30 m³ → 0.30 s; 999 m³ → 0.79 s; 1000 m³ → none (no value extrapolated or clamped); 29.99 m³ → a guide value that has slid from the City of Gothenburg\'s limit for schools to DIN\'s own at 30 m³, 0.30 s (0.23–0.36 s)', json(a3) === json([0.3, 0.3, 0.79, 'outside']) && gbg && gbg.criterionId === 'gbg-school-6c' && gbg.guide === true && json(tri(gbg)) === json([0.3, 0.23, 0.36]), `${json(a3)} ${json(tri(gbg))}`);
      // A4: 9.98 × 10 × 5 = 499 m³: 0.26 × 2.69810 − 0.14 = 0.56151 → 0.56; 500 m³: outside (not for rooms over 500 m³)
      const a4 = [st('Classroom', 'Inclusive teaching', EDU, 9.98, 10, 5), st('Classroom', 'Inclusive teaching', EDU, 10, 10, 5)];
      check('A4 range up to 500 m³: 499 m³ → 0.56 s; 500 m³ → none', json(a4) === json([0.56, 'outside']), json(a4));
      // A5: 199 m³ outside; 25 × 20 × 20 = 10 000 m³ by the formula: 0.75 × 4 − 1 = 2.00; 50 × 30 × 20 = 30 000 m³: 2.0 s; 30 000.6 m³: outside
      const a5 = [st('Sports hall', 'Sport and exercise', EDU, 9.95, 10, 2), st('Sports hall', 'Sport and exercise', EDU, 25, 20, 20), st('Sports hall', 'Sport and exercise', EDU, 50, 30, 20), st('Sports hall', 'Sport and exercise', EDU, 50.001, 30, 20)];
      check('A5: 199 m³ → none; 10 000 m³ → 2.00 s (the formula); 30 000 m³ → 2.0 s; beyond 30 000 m³ → none', json(a5) === json(['outside', 2, 2, 'outside']), json(a5));
      // EBU Tech 3276 is written for rooms with at least 30 m² of floor and at most 300 m³ (Appendix 2); outside that its
      // formula is not used. Since 16 December 2026: floor 20–30 m², ITU-R BS.1116-3: 6 × 4 × 2.7 = 64.8 m³: 0.25 × 0.86535 =
      // 0.21634 → 0.22 ± 0.05; any other size, BB93's control room, at most 0.50 s: 12 × 9 × 3.6 m = 388.8 m³. Inside it: 10 × 10 × 3 = 300 m³: Tm = 0.25 ×
      // 3^(1/3) = 0.36056 → 0.36; 6 × 5 × 2 = 60 m³: 0.25 × 0.84343 = 0.21086 → 0.21; 6 × 5 × 1.8 = 54 m³: 0.25 × 0.81433 =
      // 0.20358, shown inside the range the room's Tm has to lie in (above 0.2 s): 0.21, never the excluded 0.20.
      const ebuSt = (L, W2, H) => st('Control room', 'Mixing and critical listening', STUDIO, L, W2, H);
      const e = [ebuSt(6, 4, 2.7), ebuSt(12, 9, 3.6), ebuSt(10, 10, 3), ebuSt(6, 5, 2), ebuSt(6, 5, 1.8)];
      const smallStudio = TS.availability(room(STUDIO, 'Home studio', 'Mixing and critical listening', 6, 4, 2.7));
      const bigCtl = TS.recommend(room(STUDIO, 'Control room', 'Mixing and critical listening', 12, 9, 3.6));
      check('EBU Tech 3276 only for rooms of at least 30 m² of floor and at most 300 m³: 24 m² of floor → ITU-R BS.1116-3, 0.22 s (0.17–0.27); 388.8 m³ → BB93, at most 0.50 s; 300 m³ → 0.36 s; 60 m³ → 0.21 s; 54 m³ (Tm 0.2036 s) → 0.21 s, never the excluded 0.20',
        json(e) === json([0.22, null, 0.36, 0.21, 0.21]) && smallStudio.status === 'ok' && smallStudio.criterion.id === 'itu-listening' && json(tri(smallStudio.target)) === json([0.22, 0.17, 0.27]) && bigCtl.criterionId === 'bb93-control' && json(tri(bigCtl)) === json([null, null, 0.5]), `${json(e)} · ${json(tri(smallStudio.target))}`);
      const out = TS.availability(room(EDU, 'Classroom', 'Teaching', 10, 10, 10));
      check('Outside the conditions the user is told why and offered another category or the project\'s own target; the checks stop at the method',
        /from 30 m³ up to 1000 m³/.test(out.message) && /Choose another main activity/.test(out.message) && json(out.checks.map(c => c.ok)) === json([true, true, true, true, false, null]), out.message);
    }

    /* ===== 5. what Room Setup offers ===== */
    // Changed 2026-10-20: every room type is offered so any room can be described and measured; those with a verified
    // criterion come first, the others are grouped and marked as having no verified RT60 target (none is generated).
    status('Offered…');
    {
      const inds = TS.offeredIndustries();
      // The app's scope (14 December 2026): six industries offered, every room of them with a criterion.
      check('Industries with a verified category among those offered: all six (hospitality by the café, DIN 18041 group B3); industries no longer offered are not listed',
        json(inds) === json(['Corporate offices and meeting rooms', 'Education and training facilities', 'Recording and music studios', 'Hospitality and restaurants', 'Healthcare facilities', 'Residential spaces'])
          && !inds.includes(IND) && !inds.includes('Transport') && !inds.includes(D.OTHER_INDUSTRY), inds.join(' · '));
      const g = i => TS.typeGroups(i);
      check('Every room of hospitality and homes is offered with a target: café and hotel guest room; living room, bedroom, home theatre, home studio and home office; an industry no longer offered lists nothing; no "Other"',
        json(g(HOSP).target) === json(['Café', 'Hotel guest room']) && !g(HOSP).none.length && json(g(RES).target) === json(['Living room', 'Bedroom', 'Home theatre', 'Home studio', 'Home office']) && !g(RES).none.length
          && !g(IND).target.length && !g(IND).none.length,
        [HOSP, RES, IND].map(i => `${g(i).target.join(', ')} | ${g(i).none.join(', ')}`).join(' ‖ '));
      check('Main activities offered are only the verified ones: a banquet hall offers events, not dining; a recording studio offers mixing and recording voice, music or both, not the old “Recording”, which had no target',
        json(TS.usesFor('Banquet hall')) === json(['Events and assemblies']) && json(TS.usesFor('Recording studio')) === json(['Mixing and critical listening', 'Recording voice', 'Recording music', 'Recording voice and music']) && json(TS.knownUses('Recording studio')) === json(TS.usesFor('Recording studio')) && json(TS.knownUses('Banquet hall')) === json(['Events and assemblies', 'Dining and socialising']),
        `${TS.usesFor('Banquet hall')} · ${TS.usesFor('Recording studio')}`);
    }

    /* ===== 5b. labels that say no more than the sources ===== */
    status('Labels…');
    {
      const cat = (t, u) => TS.category(t, u);
      const named = [['Control room', 'Mixing and critical listening'], ['Meeting room', 'Meetings and presentations'], ['Sports hall', 'Sport and exercise'], ['Lecture hall', 'Lectures and presentations'], ['Classroom', 'Teaching']];
      const described = [['Lecture hall', 'Teaching'], ['Lecture hall', 'Inclusive teaching'], ['Recording studio', 'Mixing and critical listening'], ['Home studio', 'Mixing and critical listening'], ['Gymnasium', 'Sport and exercise'], ['Boardroom', 'Meetings and presentations'], ['Therapy room', 'Therapy and group sessions'], ['Banquet hall', 'Events and assemblies']];
      check('"Named in the reference" only where the reference names the room: lecture-hall teaching, studio and home-studio mixing and the gymnasium are applied by their use (as the boardroom, therapy groups and banquet events already were)',
        named.every(([t, u]) => cat(t, u).basis === 'example') && described.every(([t, u]) => cat(t, u).basis === 'definition'), described.map(([t, u]) => `${t}: ${cat(t, u).basis}`).join(' · '));
      const gym = TS.recommend(room(EDU, 'Gymnasium', 'Sport and exercise', 20, 12, 7)), hall = TS.recommend(room(EDU, 'Sports hall', 'Sport and exercise', 20, 12, 7));
      check('A room the reference does not name says so with its target; one it names does not; the values are the same',
        gym && /does not name this room type/.test(gym.fit || '') && gym.notes.includes(gym.fit) && hall && hall.fit === null && json(tri(gym)) === json(tri(hall)), gym ? gym.fit : 'no target');
      const a2iL = TS.recommend(room(EDU, 'Lecture hall', 'Lectures and presentations, inclusive', 12, 10, 5));
      check('"Speech/presentation, inclusive" is shown as part of use type A3, its values unchanged', /^Use type A3 /.test(a2iL.criterion.name) && /use type A3/.test(a2iL.clause) && json(tri(a2iL)) === json([0.72, 0.58, 0.86]), a2iL.criterion.name);
      const ebuRef = A.targetData.REFERENCES.ebu3276;
      check('ITU-R BS.1116-3 is said to confirm the Tm formula only, not the 0.2–0.4 s range or the floor areas', ebuRef.checkedIn.some(x => /BS\.1116-3/.test(x) && /formula only/.test(x)) && !ebuRef.checkedIn.some(x => /same limits/.test(x)), ebuRef.checkedIn.join(' | '));
      const bigOffice = TS.recommend(room(CORP, 'Private office', 'Focused desk work', 8, 6, 3));
      check('Private office: NBC does not say how small "small" is, and its 1.0 s for general offices is named for a large office; the value stays 0.75 s', bigOffice.max === 0.75 && /does not say how small/.test(bigOffice.reason) && /1\.0 s for general offices/.test(bigOffice.reason), bigOffice.reason);
      const ctlR = room(STUDIO, 'Control room', 'Mixing and critical listening', 7, 5, 3), ctl = TS.recommend(ctlR), meet = TS.recommend(room(CORP, 'Meeting room', 'Meetings and presentations', 10, 6, 3)), offT = TS.recommend(room(CORP, 'Private office', 'Focused desk work', 5, 4, 3));
      check('What a verdict does not establish is said with it: DIN (the room in use), EBU (only the average is checked, not its limits for every band); nothing for NBC or the project\'s own target',
        /not an official DIN check/.test(TS.verdictNote(meet)) && /Only the average is checked/.test(TS.verdictNote(ctl)) && TS.verdictNote(offT) === null && TS.verdictNote(Object.assign({}, meet, { source: 'custom' })) === null && /none of those is checked here/.test(EV.policyFor(ctlR, ctl).basis),
        TS.verdictNote(ctl));
    }

    /* ===== 5c. the rooms added from the Vicoustic room list (26 October 2026) ===== */
    status('Added rooms…');
    {
      const CIV = 'Government and civic', SPO = 'Sports and recreation', TRA = 'Transport';
      // DIN 18041 A2, 12 × 10 × 5 = 600 m³: 0.37 × lg 600 − 0.14 = 0.37 × 2.77815 − 0.14 = 0.88792 → 0.89; × 0.8 = 0.71033 → 0.71; × 1.2 = 1.06550 → 1.07
      const council = TS.recommend(room(CIV, 'Council chamber / courtroom', 'Formal proceedings and debate', 12, 10, 5)), councilI = TS.recommend(room(CIV, 'Council chamber / courtroom', 'Formal proceedings, inclusive', 12, 10, 5));
      check('Council chamber / courtroom, 600 m³: DIN 18041 A2, which names court rooms and council chambers, 0.89 s (0.71–1.07 s); inclusive use by the A3 formula',
        json(tri(council)) === json([0.89, 0.71, 1.07]) && council.criterionId === 'din18041-A2' && council.category.basis === 'example' && /Gerichts- und Ratssaal/.test(council.category.why) && councilI.criterionId === 'din18041-A2i',
        `${json(tri(council))} · ${councilI && json(tri(councilI))}`);
      // DIN 18041 A5, 25 × 15 × 7 = 2625 m³: 0.75 × lg 2625 − 1.00 = 0.75 × 3.41913 − 1 = 1.56435 → 1.56; × 0.8 = 1.25148 → 1.25; × 1.2 = 1.87722 → 1.88
      const pool = TS.recommend(room(SPO, 'Swimming pool hall', 'Sport and exercise', 25, 15, 7)), gym = TS.availability(room(SPO, 'Gym / fitness studio', 'Sport and exercise', 6, 5, 5));
      check('Swimming pool hall, 2625 m³: DIN 18041 A5, which names swimming halls, 1.56 s (1.25–1.88 s); a 150 m³ fitness studio is below A5\'s 200 m³: no target',
        json(tri(pool)) === json([1.56, 1.25, 1.88]) && pool.category.basis === 'example' && gym.status === 'outside' && TS.category('Gym / fitness studio', 'Sport and exercise').basis === 'definition', `${json(tri(pool))} · gym ${gym.status}`);
      // DIN 18041 A2, school hall 20 × 12 × 6 = 1440 m³: 0.37 × 3.15836 − 0.14 = 1.02859 → 1.03 (0.82–1.23); A3, computer lab 9 × 7 × 3 = 189 m³: 0.32 × 2.27646 − 0.17 = 0.55847 → 0.56 (0.45–0.67)
      const hall = TS.recommend(room(EDU, 'School hall', 'Events and assemblies', 20, 12, 6)), lab = TS.recommend(room(EDU, 'Computer lab', 'Teaching', 9, 7, 3));
      check('School hall, 1440 m³: A2 (DIN 18041 names school halls), 1.03 s (0.82–1.23 s); computer lab, 189 m³: A3 by its teaching use, 0.56 s (0.45–0.67 s), with a note to check the room is used for teaching',
        json(tri(hall)) === json([1.03, 0.82, 1.23]) && hall.category.basis === 'example' && json(tri(lab)) === json([0.56, 0.45, 0.67]) && lab.category.basis === 'definition' && /laboratories/.test(lab.category.why) && !!lab.fit,
        `${json(tri(hall))} · ${json(tri(lab))}`);
      const none = [['Corridor', 'Circulation and waiting', HEALTH, /group B3/], ['Nurse station', 'Staff work and coordination', HEALTH, /nurse stations/],
        ['Airport / railway waiting hall', 'Waiting and announcements', TRA, /group B2/], ['Monitoring / control centre', 'Monitoring and control work', IND, /group B5/], ['Shopping mall common area', 'Circulation and shopping', IND, /group B2/],
        ['Drama theatre', 'Spoken drama and performance', AUD, /excludes theatres/], ['Black box theatre', 'Flexible performance and rehearsal', AUD, /excludes theatres/], ['Concert hall', 'Music rehearsal and performance', AUD, /concert halls/],
        ['Phone booth / focus pod', 'Calls and focused work', CORP, /phone booths/]];
      const wrongNone = none.filter(([t, u, i, re]) => { const a = TS.availability(room(i, t, u, 10, 8, 3)); return a.status === 'ok' || !!TS.recommend(room(i, t, u, 10, 8, 3)) || !re.test(a.message); });
      check('The added rooms without a reference that sets an RT60 get no target and say why (DIN 18041 group B, theatres excluded, no reference found)', !wrongNone.length,
        wrongNone.length ? wrongNone.map(x => x[0]).join(', ') : `${none.length} rooms`);
      // DIN 18041 group B3 as an RT60 limit (14 December 2026): doctors' rooms and cafés. A/V ≥ 0.20 up to 2.5 m, above it
      // 1 / (3.13 + 4.69 lg h); RT60 ≤ 0.163 / (A/V). Worked by hand: 2.4 m 0.815 → 0.82; 2.8 m 0.852 → 0.85; 3.0 m
      // 0.875 → 0.87; 3.5 m 0.926 → 0.93.
      const b3 = [[2.4, 0.82], [2.8, 0.85], [3.0, 0.87], [3.5, 0.93]].flatMap(([h, want]) => [['Consultation room', HEALTH], ['Examination room', HEALTH], ['Café', HOSP]].map(([t, i]) => {
        const rr = TS.recommend(room(i, t, TS.usesFor(t)[0], 5, 4, h)); return [t, h, want, rr];
      }));
      const b3bad = b3.filter(([, , want, rr]) => !rr || rr.criterionId !== 'din18041-B3-rt' || rr.form !== 'max' || rr.max !== want || rr.preferred != null || rr.min != null);
      const b3pol = AM.services.evaluation.policyFor(room(HEALTH, 'Consultation room', 'Consultation and treatment', 5, 4, 2.8), null);
      check('Doctors\' rooms and cafés: DIN 18041 group B3 turned into an upper RT60 limit with Sabine (0.82 s up to 2.5 m high, 0.85 s at 2.8 m, 0.87 s at 3 m, 0.93 s at 3.5 m), judged in every band 250 Hz–2 kHz; the café by its use, the doctors\' rooms as named',
        !b3bad.length && json(b3pol.primary) === json([250, 500, 1000, 2000]) && TS.category('Café', 'Dining and socialising').basis === 'definition' && TS.category('Consultation room', 'Consultation and treatment').basis === 'example',
        b3bad.length ? b3bad.map(([t, h, w, rr]) => `${t} ${h} m: ${rr ? rr.max : 'none'} (want ${w})`).join('; ') : `${b3.length} rooms`);
      // Homes (14 December 2026): the preferred value is the study's 0.255 + 0.0048·V − 0.00002·V² (Díaz and Pedrero), the
      // range IEC TR 60268-13's 0.3–0.6 s for the average. Worked by hand: 25 m³ 0.3625 → 0.36; 40 m³ 0.415 → 0.42;
      // 60 m³ 0.471 → 0.47; 80 m³ 0.511 → 0.51; 100 m³ 0.535 → 0.54. Not below 10 m³ or above 100 m³.
      const at = (ind, t, u, [l, w2, h]) => { const a = TS.availability(room(ind, t, u, l, w2, h)); return a.status === 'ok' ? tri(a.target) : a.status; };
      const homeAt = s => at(RES, 'Living room', 'Living and relaxing', s), bedAt = s => at(RES, 'Bedroom', 'Sleeping and relaxing', s);
      const homes = [[5, 2, 2.5], [5, 4, 2], [6, 4, 2.5], [8, 4, 2.5], [8, 5, 2.5]].map(homeAt), homeOut = [homeAt([2, 2, 2.4]), homeAt([8, 5.04, 2.5])];
      check('Living room and bedroom: 25 m³ → 0.36 s, 40 → 0.42, 60 → 0.47, 80 → 0.51, 100 → 0.54, always 0.30–0.60 s; 9.6 m³ and 100.8 m³, outside the study → LEED for apartments, below 0.6 s, so at most 0.59 s',
        json(homes) === json([0.36, 0.42, 0.47, 0.51, 0.54].map(x => [x, 0.3, 0.6])) && json(homeOut) === json([[null, null, 0.59], [null, null, 0.59]]) && json(bedAt([6, 4, 2.5])) === json([0.47, 0.3, 0.6]) && json(at(RES, 'Living room', 'Film and TV viewing', [6, 4, 2.5])) === json([0.47, 0.3, 0.6]),
        `${json(homes)} · ${json(homeOut)}`);
      // Home theatre, CEDIA/CTA-RP22 §9.1.1: Tm = 0.3·(V/100)^⅓, between 0.2 and 0.5 s. 25 m³: 0.3 × 0.62996 = 0.18899 → 0.19
      // (the range starts there); 50 m³: 0.3 × 0.79370 = 0.23811 → 0.24; 100 m³: 0.30; 200 m³: 0.3 × 1.25992 = 0.37798 → 0.38;
      // 250 m³: 0.3 × 1.35721 = 0.40716 → 0.41, its upper limit 0.51 held at the guideline's 0.50. Its Fig. 9-1 ends there.
      const htAt = s => at(RES, 'Home theatre', 'Film and TV viewing', s);
      const ht = [[5, 2, 2.5], [5, 4, 2.5], [8, 5, 2.5], [10, 8, 2.5], [10, 10, 2.5]].map(htAt), htOut = [htAt([4, 2.4, 2.5]), htAt([10, 10.08, 2.5])];
      check('Home theatre, CEDIA/CTA-RP22: 25 m³ → 0.19 s (0.19–0.29), 50 → 0.24 (0.20–0.34), 100 → 0.30 (0.20–0.40), 200 → 0.38 (0.20–0.48), 250 → 0.41 (0.20–0.50); 24 m³ and 252 m³, outside the guideline → its value at 25 and 250 m³, marked as a guide value',
        json(ht) === json([[0.19, 0.19, 0.29], [0.24, 0.2, 0.34], [0.3, 0.2, 0.4], [0.38, 0.2, 0.48], [0.41, 0.2, 0.5]]) && json(htOut) === json([[0.19, 0.19, 0.29], [0.41, 0.2, 0.5]]) && [[4, 2.4, 2.5], [10, 10.08, 2.5]].every(s => { const q = TS.recommend(room(RES, 'Home theatre', 'Film and TV viewing', ...s)); return q.guide === true && q.trust.level === 'Low'; }), `${json(ht)} · ${json(htOut)}`);
      const hotel = TS.recommend(room(HOSP, 'Hotel guest room', 'Sleeping and relaxing', 5, 4, 2.7)), desk = TS.recommend(room(RES, 'Home office', 'Remote work and calls', 4, 3, 2.7));
      check('Hotel guest room: LEED, below 0.6 s, so at most 0.59 s on average over 500 Hz, 1 kHz and 2 kHz; home office: NBC 2016\'s small office, at most 0.75 s at 500 Hz, said to be applied by its use',
        json(tri(hotel)) === json([null, null, 0.59]) && json(EV.policyFor(room(HOSP, 'Hotel guest room', 'Sleeping and relaxing', 5, 4, 2.7), hotel).primary) === json([500, 1000, 2000]) && json(tri(desk)) === json([null, null, 0.75]) && desk.criterionId === 'nbc2016-small-office' && !!desk.fit,
        `${TS.fullText(hotel)} · ${TS.fullText(desk)}`);
      check('A source that is not a standard says so, and how it was checked: homes a study and a range read in later papers, the hotel room a building rating; the home theatre a guideline read itself',
        [homes && TS.recommend(room(RES, 'Bedroom', 'Sleeping and relaxing', 6, 4, 2.5)), hotel].every(x => x.reference.evidence === 'secondary' && x.about && x.record.about) && TS.recommend(room(RES, 'Home theatre', 'Film and TV viewing', 8, 5, 2.5)).reference.evidence === 'primary' && hotel.reference.kind === 'rating', hotel.about);
      // How they are judged. [125, 250, 500, 1000, 2000, 4000 Hz], their average against the target worked out here.
      const judge = (rm, v) => {
        const t = TS.recommend(rm), pl = EV.policyFor(rm, t), sm = A.services.rt60Average.ofBands({ valid: true, bands: [125, 250, 500, 1000, 2000, 4000].map((f, i) => ({ f, rt60: v[i], path: 'T20', quality: v[i] == null ? 'Insufficient' : 'Good' })) }, pl.primary);
        return { v: EV.verdict(sm, t, pl) };
      };
      const liv = room(RES, 'Living room', 'Living and relaxing', 6, 4, 2.5), th = room(RES, 'Home theatre', 'Film and TV viewing', 8, 5, 2.5);
      // (0.70 + 0.60 + 0.55 + 0.50 + 0.45) / 5 = 0.56; (0.70 + 0.65 + 0.60 + 0.58 + 0.50) / 5 = 0.606 → 0.61; (0.30 + 0.30 + 0.28 + 0.25 + 0.22) / 5 = 0.27
      const jh = [judge(liv, [0.9, 0.7, 0.6, 0.55, 0.5, 0.45]), judge(liv, [0.6, 0.7, 0.65, 0.6, 0.58, 0.5]), judge(liv, [0.6, 0.6, 0.6, 0.6, 0.6, 0.6]), judge(liv, [0.6, 0.3, 0.3, 0.28, 0.25, 0.22])];
      check('Homes are judged on the average from 250 Hz to 4 kHz: 0.56 s meets 0.30–0.60 s though 250 Hz is 0.70 s; 0.606 s is above; exactly 0.60 s meets it; 0.27 s is below',
        json(jh.map(x => x.v.status)) === json(['within', 'above', 'within', 'below']), json(jh.map(x => x.v.status)));
      const gap = judge(liv, [0.5, null, 0.5, 0.5, 0.4, 0.4]), noLow = judge(liv, [null, 0.5, 0.5, 0.5, 0.4, 0.4]);
      check('A home with 250 Hz not measured: the average of the other four, with 250 Hz named as left out; 125 Hz, which is not in the average, is not missed', gap.v.available && Math.abs(gap.v.value - 0.45) < 1e-9 && json(gap.v.leftOut) === json([250]) && !noLow.v.leftOut.length, `${json(gap.v.leftOut)} · ${json(noLow.v.leftOut)}`);
      // At 100 m³ the target is 0.20–0.40 s. (0.45 + 0.38 + 0.36 + 0.33 + 0.30) / 5 = 0.364; (0.60 + 0.38 + 0.36 + 0.33 + 0.30) / 5 = 0.394;
      // (0.45 + 4 × 0.40) / 5 = 0.41; (0.20 + 0.19 + 0.18 + 0.16 + 0.15) / 5 = 0.176.
      const jt = [judge(th, [0.5, 0.45, 0.38, 0.36, 0.33, 0.3]), judge(th, [0.9, 0.6, 0.38, 0.36, 0.33, 0.3]), judge(th, [0.5, 0.45, 0.4, 0.4, 0.4, 0.4]), judge(th, [0.3, 0.2, 0.19, 0.18, 0.16, 0.15])];
      check('A home theatre is judged on the average from 250 Hz to 4 kHz (100 m³: 0.20–0.40 s): 0.36 and 0.39 s meet it, the second with 250 Hz at 0.60 s; 0.41 s is above; 0.18 s is below',
        json(jt.map(x => x.v.status)) === json(['within', 'within', 'above', 'below']), json(jt.map(x => [x.v.status, x.v.value])));
      // No longer offered (14 December 2026): their rooms are not listed, but a project saved with one keeps its target.
      const savedCouncil = TS.recommend(room(CIV, 'Council chamber / courtroom', 'Formal proceedings and debate', 10, 8, 3)), savedHall = TS.recommend(room(SPO, 'Sports hall', 'Sport and exercise', 30, 20, 8));
      check('Industries no longer offered (transport, government and civic, sports): none of their rooms is listed, and a saved council chamber or sports hall keeps its DIN 18041 target',
        [TRA, CIV, SPO].every(i => !TS.typeGroups(i).target.length && !TS.typeGroups(i).none.length) && savedCouncil && savedCouncil.criterionId === 'din18041-A2' && savedHall && savedHall.criterionId === 'din18041-A5',
        `council ${savedCouncil ? savedCouncil.criterionId : 'none'}, sports hall ${savedHall ? savedHall.criterionId : 'none'}`);
    }

    /* ===== 6. the Target step ===== */
    status('Target step…');
    const stg = W.get('target'), act = stg.actions, ctx = () => ({ project: S.state.project, state: S.state, render() {} });
    {
      S.startProject('new');
      S.autofillTo('target');
      const p = () => S.state.project;
      S.set('room', Object.assign({}, p().room, { industry: CORP, type: 'Meeting room', use: 'Meetings and presentations', L: 10, W: 6, H: 3 }));
      check('The project target follows the verified criterion, with its record', json(tri(p().target)) === json([0.55, 0.44, 0.66]) && p().target.source === 'recommended' && p().target.record && p().target.record.criterion === 'din18041-A3', json(p().target).slice(0, 200));
      const recT = json(p().target);
      act.nudge(ctx(), 'preferred|1');
      const up = p().target;
      act.nudge(ctx(), 'preferred|-1');
      const back = p().target;
      act.typeTarget(ctx(), '0.60', { id: 'tgt-preferred-in', dataset: { key: 'preferred' } });
      act.typeTarget(ctx(), '0.55', { id: 'tgt-preferred-in', dataset: { key: 'preferred' } });
      check('+ then − (or typing a value and then the recommended one again) returns to the recommendation itself: "Recommended", with its record, not "Adjusted" with the same values',
        up.source === 'custom' && back.source === 'recommended' && json(back) === recT && json(p().target) === recT, `${up.source} ${up.preferred} → ${back.source} ${back.preferred} → ${p().target.source}`);
      act.nudge(ctx(), 'preferred|1');
      const adj = p().target;
      S.set('room', Object.assign({}, p().room, { L: 12 }));
      const moved = p().target;
      check('A target adjusted from DIN 18041 A3 keeps its values when the room changes, and its basis then says it was adjusted earlier, for the room as it was',
        adj.source === 'custom' && /^Adjusted from DIN 18041:2016-03, Use type A3/.test(adj.basis) && !!adj.adjustedFrom && moved.source === 'custom' && moved.preferred === adj.preferred
          && /adjusted earlier from DIN 18041:2016-03, Use type A3 .* for the room as it was then/.test(moved.basis) && !moved.adjustedFrom,
        `${adj.basis} → ${moved.basis}`);
      act.useRecommended(ctx());
      S.set('room', Object.assign({}, p().room, { L: 10 }));
      S.set('room', Object.assign({}, p().room, { industry: HOSP, type: 'Restaurant', use: 'Dining and socialising' }));
      const cc = stg.canContinue(p());
      check('Changed to a restaurant: the target is emptied (no value kept from the meeting room) and the step cannot be confirmed, with the reason',
        json(tri(p().target)) === json([null, null, null]) && !cc.ok && /No verified target criteria/.test(cc.reason), cc.reason);
      const before = json(p().target);
      act.nudge(ctx(), 'preferred|1');
      check('− / + on an empty target does not make up a starting value', json(p().target) === before, json(p().target));
      act.ownTarget(ctx());
      check('"Set the project\'s own target": marked as the project\'s own, with no value filled in', p().target.source === 'custom' && json(tri(p().target)) === json([null, null, null]) && p().target.note === '' && /no verified criterion/i.test(p().target.basis), json(p().target));
      S.set('target', Object.assign({}, p().target, { preferred: 0.7, min: 0.6, max: 0.8 }));
      const noSrc = stg.canContinue(p());
      S.set('target.note', 'Client specification 4.2');
      const withSrc = stg.canContinue(p());
      check('The project\'s own target needs where it comes from: refused without it, accepted with it', !noSrc.ok && /where this target comes from/i.test(noSrc.reason) && withSrc.ok, `${noSrc.reason} → ${json(withSrc)}`);
      act.dropOwnTarget(ctx());
      check('Removing it returns to following the criteria: empty again for the restaurant', p().target.source === 'recommended' && json(tri(p().target)) === json([null, null, null]), json(p().target));
      S.set('room', Object.assign({}, p().room, { industry: CORP, type: 'Private office', use: 'Focused desk work', L: 5, W: 4, H: 3 }));
      const t = p().target;
      check('A private office: the target is NBC 2016\'s upper limit (form "max", no preferred value or lower limit) and can be confirmed',
        t.form === 'max' && t.max === 0.75 && t.preferred === null && t.min === null && stg.canContinue(p()).ok && TS.complete(t) && A.derive.target(p()) === t, json(t).slice(0, 160));

      // A room size Room Setup refuses gives no volume anywhere (AM.derive.geometry), so no target from it either.
      S.set('room', Object.assign({}, p().room, { industry: CORP, type: 'Meeting room', use: 'Meetings and presentations', L: 10, W: 6, H: 1 }));
      const badSize = stg.canContinue(p()), avBad = TS.availability(p().room);
      check('A room height Room Setup refuses (1 m, from 1.8 m): no target, the step cannot be confirmed, and the reason names the height and its limits',
        json(tri(p().target)) === json([null, null, null]) && !A.derive.target(p()) && !TS.recommend(p().room) && avBad.status === 'needs-input' && !badSize.ok && /room height must be 1\.8–30 m/.test(badSize.reason),
        `${avBad.status}: ${badSize.reason}`);
      S.set('room', Object.assign({}, p().room, { L: 409 }));
      check('A room length Room Setup refuses (409 m, up to 100 m): no target either', json(tri(p().target)) === json([null, null, null]) && /room length must be 1–100 m/.test(stg.canContinue(p()).reason), stg.canContinue(p()).reason);
      S.set('room', Object.assign({}, p().room, { L: 10, H: 3 }));
      check('Corrected to 10 × 6 × 3 m: the target follows the criterion again (DIN 18041 A3, 180 m³)', json(tri(p().target)) === json([0.55, 0.44, 0.66]) && stg.canContinue(p()).ok, json(tri(p().target)));

      // Developer tools from their panel (safe) never fill in a project of the user's: they open a new sample project.
      const mine = p(), mineBefore = json({ room: mine.room, target: mine.target, completed: mine.completed, review: mine.review });
      S.set('room.L', null);
      const halfEntered = json({ room: mine.room, target: mine.target, completed: mine.completed, review: mine.review });
      S.autofillTo('target', { safe: true });
      const now = p();
      check('Developer tools (their panel): a project of the user\'s with a half-entered room is left as it is; a new sample project is opened and filled to the step',
        now.id !== mine.id && now.kind === 'demo' && mine.room.L === null && json({ room: mine.room, target: mine.target, completed: mine.completed, review: mine.review }) === halfEntered
          && halfEntered !== mineBefore && W.isDone(now, 'room') && S.state.current === 'target' && /new sample project/.test(S.state.ui.toast || ''),
        `${now.kind} ${now.id === mine.id ? '(same project)' : '(new)'}; mine L ${mine.room.L}; at ${S.state.current}; toast: ${S.state.ui.toast}`);
      S.update(q => { q.review = ['room']; });
      S.autofillTo('measure', { safe: true });
      check('Developer tools stop at a step marked for review instead of marking it complete', S.state.current === 'room' && p().review.includes('room') && /marked for review/.test(S.state.ui.toast || ''), `${S.state.current}; review ${p().review.join(', ')}; ${S.state.ui.toast}`);
      S.update(q => { q.review = []; });
    }

    /* ===== 7. saved projects ===== */
    status('Saved projects…');
    {
      const get = id => S.state.projects.find(x => x.id === id);
      const r = get('old-restaurant'), seedR = SEEDS[0];
      check('A restaurant saved with a target from DIN 18041 B3: the room is unchanged, the target emptied, its earlier values kept apart (never used), a note says why, and the finished target step is marked for review',
        r && json(r.room.type) === json(seedR.room.type) && r.room.use === seedR.room.use && r.room.industry === seedR.room.industry && json(tri(r.target)) === json([null, null, null])
          && json(tri(r.target.earlier)) === json([0.65, 0.52, 0.82]) && /not verified/.test(r.targetNote) && r.review.includes('target') && !A.derive.target(r) && W.get('room').canContinue(r).ok,
        r ? `${json(r.target).slice(0, 220)} · ${r.targetNote}` : 'not loaded');
      const c = get('old-classroom');
      check('A classroom saved with the ANSI-narrowed target (0.56, 0.45–0.60): updated to DIN 18041 A3\'s own 0.56 s (0.45–0.67 s), with a note, and marked for review',
        c && json(tri(c.target)) === json([0.56, 0.45, 0.67]) && /updated/.test(c.targetNote) && c.review.includes('target'), c ? `${json(tri(c.target))} · ${c.targetNote}` : 'not loaded');
      const rt = get('old-retail');
      check('A retail store saved with "Meetings and presentations": the industry, room type and activity are kept as saved; no target; the room step still checks out',
        rt && rt.room.industry === IND && rt.room.type === 'Retail store' && rt.room.use === 'Meetings and presentations' && !A.derive.target(rt) && W.get('room').canContinue(rt).ok, rt ? `${rt.room.use}; ${json(W.get('room').canContinue(rt))}` : 'not loaded');
      const ss = get('old-small-studio');
      check('A home studio saved with an EBU target and now smaller than the criterion\'s rooms: the target becomes the one ITU-R BS.1116-3 gives for its size, 0.22 s (0.17–0.27), the note names it and what the target was',
        ss && json(tri(ss.target)) === json([0.22, 0.17, 0.27]) && /ITU-R BS\.1116-3.*it was 0\.22 s \(0\.20–0\.40 s\)/.test(ss.targetNote || '') && !/not verified/.test(ss.targetNote || '') && ss.review.includes('target'),
        ss ? ss.targetNote : 'not loaded');
      const oc = get('old-office-custom'), hc = get('old-worship-custom'), ow = get('own-home'), oh = get('own-hotel');
      check('A home or hotel room saved with the project\'s own target, entered while the app had none for it: the values and their source are kept, a note names the published target and how it is judged, and the finished steps are marked for review',
        [ow, oh].every(q => q && q.target.source === 'custom' && q.target.note === 'Client specification 4.2' && q.review.includes('target') && !/no verified criterion/i.test(q.target.basis)) && json(tri(ow.target)) === json([0.5, 0.4, 0.6]) && json(tri(oh.target)) === json([0.5, 0.4, 0.55])
          && /own target is kept/.test(ow.targetNote || '') && /average over 250 Hz–4 kHz/.test(ow.targetNote) && /500 Hz–2 kHz/.test(oh.targetNote || ''), `${ow && ow.targetNote} · ${oh && oh.targetNote}`);
      check('Targets the user set are kept as theirs; where no criterion applies any more, the earlier basis is kept as the source',
        oc && json(tri(oc.target)) === json([0.6, 0.48, 0.72]) && oc.target.source === 'custom' && !oc.targetNote && hc && json(tri(hc.target)) === json([0.5, 0.4, 0.6]) && /earlier version/.test(hc.target.note) && !W.get('target').model.problem(hc.target, true),
        `${oc && json(oc.target)} · ${hc && hc.target.note}`);
    }

    /* ===== 8. the screens ===== */
    status('Screens…');
    {
      const app = document.getElementById('app');
      S.openProject('old-classroom');
      S.go('target');
      await sleep(150);
      const tx = app.querySelector('.card-rec').textContent; // the recommendation itself; what other sources say has its own card below it
      check('Target step, classroom: the recommendation names the reference and use type and shows the value and its range; how it was worked out (condition, notes, source, checks) is left to Developer tools; no other standard is added',
        /DIN 18041:2016-03/.test(tx) && /Use type A3/.test(tx) && /Recommended RT60/.test(tx) && /Acceptable 0\.\d\d–0\.\d\d s/.test(tx)
          && !/Condition:/.test(tx) && !/Source and how it was worked out/.test(tx) && !/checks made before/.test(tx) && !/Annex A|DIN Media/.test(tx) && !/ANSI/.test(tx), 'recommendation card');
      S.ui({ sheet: { kind: 'tools' } });
      await sleep(150);
      const dev = document.body.textContent;
      // Hidden unless turned on with ?dev=1 (remembered on the device): the rail then offers the project's own options.
      const devOn = /[?&]dev=1(&|$)/.test(location.search) || (() => { try { return localStorage.getItem('am.devtools') === '1'; } catch (e) { return false; } })();
      const railTools = [...document.querySelectorAll('.rail-tools')].map(b => b.textContent.trim()), jumps = document.querySelectorAll('[data-action="autofill"]').length;
      check('Developer tools are hidden unless turned on (?dev=1): the rail offers "Project options" (reset, close, how the target was worked out) and no step shortcuts',
        S.devTools === devOn && (devOn ? railTools.includes('Developer tools') && jumps > 0 : !railTools.includes('Developer tools') && railTools.includes('Project options') && jumps === 0 && /Reset project/.test(dev) && /Close project/.test(dev)),
        `turned on: ${S.devTools}; rail: ${railTools.join(', ')}; step shortcuts: ${jumps}`);
      check('Developer tools: how this room\'s target was worked out, with its condition, the notes, the method, the references and the checks',
        /How this room's target was worked out/.test(dev) && /Condition:/.test(dev) && /Annex A/.test(dev) && /T_soll/.test(dev) && /BNB/.test(dev) && /The checks made before this target was generated/.test(dev), 'Developer tools panel');
      S.ui({ sheet: null });
      S.openProject('old-restaurant');
      S.go('target');
      await sleep(150);
      const tr = app.textContent;
      check('Target step, restaurant: "No verified target criteria" with the reason, a way back to Room Setup, the project\'s own target offered, and no recommended value shown',
        /No verified target criteria/.test(tr) && /group B3/.test(tr) && !!app.querySelector('[data-action="go"][data-value="room"]') && !!app.querySelector('[data-action="ownTarget"]') && !/Recommended RT60/.test(tr) && /not verified for this room/.test(tr),
        'message, buttons, note');
      S.go('room');
      await sleep(150);
      const types = [...app.querySelector('#room-type').options].filter(o => o.value).map(o => o.textContent);
      const groups = [...app.querySelector('#room-type').querySelectorAll('optgroup')].map(o => o.label);
      check('Room Setup, the saved restaurant (no longer offered): the café and hotel guest room listed with a target, the restaurant kept and selected as saved with this project, said to be outside the app\'s rooms, with the reason shown',
        json(types) === json(['Café', 'Hotel guest room', 'Restaurant']) && app.querySelector('#room-type').value === 'Restaurant' && json(groups) === json(['RT60 target available', 'Saved with this project (no longer offered)'])
          && /No verified target criteria/.test(app.textContent) && /no longer one of the rooms this app is made for/.test(app.textContent), `${types.join(' · ')} | ${groups.join(' / ')}`);
      S.openProject('old-classroom');
      S.go('room');
      await sleep(150);
      check('Room Setup, the classroom: the verified criterion is named beside the room\'s description, and the summary shows the recommended RT60 with its reference',
        /Verified criterion: DIN 18041:2016-03, Use type A3 "Teaching\/communication" \(values cross-checked in published summaries/.test(app.textContent) && /0\.56 s/.test(app.querySelector('.card-summary').textContent) && /DIN 18041:2016-03/.test(app.querySelector('.card-summary').textContent), 'status and summary');
    }

    status('Done');
    document.title = `${results.filter(t => t.ok).length}/${results.length} passed`;
    return results;
  }

  window.TARGET_CRITERIA_DONE = run().catch(e => { check('The test ran to the end', false, `${e.message}\n${e.stack || ''}`); status('Error'); document.title = 'error'; return results; });
})();
