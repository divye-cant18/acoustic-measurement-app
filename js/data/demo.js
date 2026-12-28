/* Project structure and reference lists: octave bands, industries and room types, room options, measuring positions,
   the test signal, and the blank project. The sample room (demoRoom) is only used by Developer tools to fill Room Setup.
   This file holds no measurement data: every measured value comes from the microphone (js/measurement, services/measurement.js).
   RT60 targets come from js/data/targets.js. */
(function (AM) {
  'use strict';

  // Octave bands analysed, by their nominal frequencies (IEC 61260-1; the filters use the exact base-10 midband
  // frequencies, AM.dsp.octaveBand).
  const BANDS = [125, 250, 500, 1000, 2000, 4000];

  // The band at which the measured RT60 is reported and compared with the target. Every band is measured.
  const REFERENCE_BAND = 1000;

  /* Industry → room types. The app is made for everyday rooms of about 25–300 m³ (decided 14 December 2026, after the
     consultant review of 10 December): offices and meeting rooms, classrooms and coaching rooms, homes and home theatres,
     small studios, doctors' and therapy rooms, small cafés and hotel rooms. Room Setup offers only those (types).
     retired: room types the app knew before, no longer offered; a project saved with one keeps it, can still be opened
     and edited, and keeps its target. Industries no longer offered at all are in RETIRED_INDUSTRIES for the same reason.
     The targets of every room type, retired or not, are unchanged (js/data/targets.js).
     legacy: the names an earlier version used for (part of) the industry; saved projects are moved to the new name. */
  const OTHER_TYPE = 'Other';
  const OTHER_INDUSTRY = 'Other / custom industry';
  const INDUSTRIES = [
    { id: 'ind.corporate', name: 'Corporate offices and meeting rooms', legacy: ['Corporate / Office'], types: ['Conference room', 'Meeting room', 'Boardroom', 'Private office', 'Open-plan office', 'Training room'], retired: ['Reception area', 'Staff canteen', 'Phone booth / focus pod', OTHER_TYPE] },
    { id: 'ind.education', name: 'Education and training facilities', legacy: ['Education'], types: ['Classroom', 'Coaching / tuition room', 'Training room'], retired: ['Lecture hall', 'Lecture theatre', 'Computer lab', 'Library', 'Music room', 'Music practice room', 'School hall', 'Sports hall', 'Gymnasium', OTHER_TYPE] },
    { id: 'ind.studios', name: 'Recording and music studios', legacy: ['Media & Entertainment'], types: ['Recording studio', 'Control room', 'Home studio'], retired: ['Rehearsal room', OTHER_TYPE] },
    { id: 'ind.hospitality', name: 'Hospitality and restaurants', legacy: ['Hospitality'], types: ['Café', 'Hotel guest room'], retired: ['Restaurant', 'Bar', 'Banquet hall', 'Event room', 'Hotel lobby', OTHER_TYPE] },
    { id: 'ind.healthcare', name: 'Healthcare facilities', legacy: ['Healthcare'], types: ['Consultation room', 'Examination room', 'Therapy room'], retired: ['Waiting area', 'Patient room', 'Nurse station', 'Corridor', OTHER_TYPE] },
    { id: 'ind.residential', name: 'Residential spaces', legacy: ['Residential'], types: ['Living room', 'Bedroom', 'Home theatre', 'Home studio', 'Home office'], retired: [OTHER_TYPE] },
  ];
  // No longer offered (14 December 2026): kept so that a project saved with one still opens with its room type and target.
  const RETIRED_INDUSTRIES = [
    { id: 'ind.auditoriums', name: 'Auditoriums and performance spaces', legacy: ['Media & Entertainment', 'Public & Worship'], types: [], retired: ['Auditorium', 'Cinema', 'Drama theatre', 'Concert hall', 'Black box theatre', 'Place of worship', 'Community hall', OTHER_TYPE] },
    { id: 'ind.industrial', name: 'Industrial and commercial facilities', legacy: ['Public & Worship'], types: [], retired: ['Exhibition hall', 'Showroom', 'Retail store', 'Shopping mall common area', 'Workshop', 'Monitoring / control centre', 'Warehouse', OTHER_TYPE] },
    { id: 'ind.civic', name: 'Government and civic', legacy: [], types: [], retired: ['Council chamber / courtroom', 'Community hall', OTHER_TYPE] },
    { id: 'ind.transport', name: 'Transport', legacy: [], types: [], retired: ['Airport / railway waiting hall', OTHER_TYPE] },
    { id: 'ind.sports', name: 'Sports and recreation', legacy: [], types: [], retired: ['Sports hall', 'Gymnasium', 'Swimming pool hall', 'Gym / fitness studio', OTHER_TYPE] },
    { id: 'ind.other', name: OTHER_INDUSTRY, legacy: ['Other'], types: [], retired: [OTHER_TYPE] },
  ];
  const ALL_INDUSTRIES = [...INDUSTRIES, ...RETIRED_INDUSTRIES];
  const known = i => [...i.types, ...i.retired];
  // The room types Room Setup offers for an industry (an earlier name gives those of every industry it became).
  const roomTypesFor = industry => {
    const i = INDUSTRIES.find(x => x.name === industry);
    if (i) return i.types;
    const from = INDUSTRIES.filter(x => x.legacy.includes(industry));
    return from.length ? [...new Set(from.flatMap(x => x.types))] : [];
  };
  // Every room type the app knows for an industry, offered or retired: a saved room is checked against these.
  const knownTypesFor = industry => {
    const i = ALL_INDUSTRIES.find(x => x.name === industry);
    if (i) return known(i);
    const from = ALL_INDUSTRIES.filter(x => x.legacy.includes(industry));
    return from.length ? [...new Set(from.flatMap(known))] : [];
  };
  // Whether Room Setup offers this industry and room type (false for a project saved with a retired one).
  const inScope = (industry, type) => roomTypesFor(industry).includes(type);
  const industryFor = type => (type && type !== OTHER_TYPE ? (INDUSTRIES.find(i => i.types.includes(type)) || ALL_INDUSTRIES.find(i => known(i).includes(type)) || { name: '' }).name : '');
  /* The current name for a saved industry: kept when it is one the app knows; an earlier name is moved by the room type
     (Media & Entertainment split into studios and auditoriums); otherwise the industry it most plainly became. */
  function canonicalIndustry(industry, type) {
    if (!industry || ALL_INDUSTRIES.some(i => i.name === industry)) return industry || '';
    const from = ALL_INDUSTRIES.filter(i => i.legacy.includes(industry));
    if (!from.length) return industry;
    return (from.find(i => type && type !== OTHER_TYPE && known(i).includes(type)) || from[0]).name;
  }
  // The room volume the app is made for: outside it the app warns (Room Setup, the report) but does not stop.
  const SCOPE_VOLUME = { min: 25, max: 300 };

  // Room uses depend on the room type: AM.services.target.usesFor(type).
  const OPTIONS = {
    furnishing: ['Empty', 'Lightly furnished', 'Furnished'],
    floor: ['Carpet', 'Carpet tiles', 'Vinyl', 'Hardwood', 'Tile', 'Concrete'],
    walls: ['Plasterboard', 'Plasterboard + glass', 'Concrete', 'Brick', 'Glass', 'Wood panelling'],
    ceiling: ['Plasterboard', 'Concrete', 'Acoustic tile', 'Exposed structure', 'Wood'],
    existing: ['None', 'Some soft furnishings', 'Acoustic panels installed'],
    // Room Setup, the rest of the room (js/data/room-form.js holds the walls' constructions, finishes and equipment).
    shape: [
      { value: 'rectangular', label: 'Rectangular', hint: 'Four walls: their sizes follow from the length, width and height.' },
      { value: 'irregular', label: 'Irregular', hint: 'Angled, curved or more than four walls: enter each wall’s own length. Length and width are the room’s average inside size, for its floor area and volume.' },
      { value: 'connected', label: 'Connected spaces', hint: 'Open to another space (an alcove, an open-plan area): describe the walls of this room, and the opening to the other space as an open doorway or gap.' },
    ],
    furnishings: [
      { value: 'upholstered', label: 'Upholstered seating' }, { value: 'curtains', label: 'Curtains or drapes' },
      { value: 'rugs', label: 'Rugs or carpets on a hard floor' }, { value: 'shelving', label: 'Bookshelves or filled storage' },
      { value: 'plants', label: 'Large plants' }, { value: 'absorbers', label: 'Acoustic panels or sound absorbers' },
    ],
    problems: [
      { value: 'echo', label: 'Echo, sound lingers' }, { value: 'speech', label: 'Speech hard to understand' },
      { value: 'loud', label: 'Too loud when busy' }, { value: 'calls', label: 'Poor sound on calls or recordings' },
      { value: 'flutter', label: 'Ringing or flutter between walls' }, { value: 'boomy', label: 'Boomy low sounds' },
      { value: 'dead', label: 'Sounds too dead or dry' }, { value: 'privacy', label: 'Conversations overheard' },
      { value: 'outside', label: 'Noise from outside or next door' },
    ],
    outcomes: [
      { value: 'clarity', label: 'Clearer speech' }, { value: 'quieter', label: 'A calmer, quieter room' },
      { value: 'calls', label: 'Better calls and recordings' }, { value: 'music', label: 'Better sound for music' },
      { value: 'privacy', label: 'More speech privacy' }, { value: 'standard', label: 'Meet a standard or specification' },
    ],
  };

  /* The project's target. Filled from the recommendation for its room (source 'recommended') until the
     user adjusts it (source 'custom'). basis says where the values came from. */
  const newTarget = () => ({ preferred: null, min: null, max: null, source: 'recommended', basis: '' });

  /* Measuring positions: where the measuring device (one laptop, with its own speaker and microphone) is
     placed for a take. Measuring several positions means moving the same device and taking a separate recording at each.
     x along the room length from the front wall, y across the width (fractions of the room).
     Worded for any room type: a meeting room, a classroom, a hall or a living room. */
  const POSITIONS = [
    { id: 'P1', name: 'Main listening position', detail: 'Centre of the main seating or listening area', x: 0.55, y: 0.5 },
    { id: 'P2', name: 'Front of the room', detail: 'Near where a presenter, teacher or performer would be', x: 0.24, y: 0.42 },
    { id: 'P3', name: 'Rear corner', detail: 'A seat or standing place near a back corner, at least 1 m from both walls', x: 0.84, y: 0.24 },
  ];

  /* The measuring device: the laptop or desktop computer running the app. One device does the whole measurement: its
     own speaker plays the test signal and its own microphone records the room. Nothing else is connected. */
  const DEVICE = {
    name: 'Laptop or computer', noun: 'laptop',
    place: 'Put the laptop here on a table, open as you normally use it.',
    support: 'On a firm table, not on your lap or a cushion.',
    // What to check before measuring (instructions only: the audio request is fixed, audio-io.js REQUESTED).
    checks: [
      'Turn off noise reduction or voice effects in the computer\'s sound settings, if it has them.',
    ],
  };
  /* The name of the device a saved take was made with, from the kind stored with it (null when it stores none). Takes
     saved when the app could also measure on a phone keep saying so: a saved record stays as it was made. New takes are
     always 'computer'. */
  const SAVED_DEVICE_NAMES = { computer: DEVICE.name, mobile: 'Phone or tablet' };
  const deviceName = kind => SAVED_DEVICE_NAMES[kind] || null;
  // Placement (the line about what it stands on is DEVICE.support).
  const PLACEMENT = [
    'Leave it at this spot for the whole take.',
    'At least 1 m from the walls, at about seated ear height.',
    'Do not hold it or touch the table during the take.',
  ];

  // The measurement uses one test signal: an exponential sine sweep (its range and length: AM.analysis.sweepPlan).
  const SIGNALS = [
    { id: 'sweep', name: 'Exponential sine sweep', detail: 'Played through this device\'s own speaker and recorded through its own microphone; the room\'s impulse response is recovered from the recording by deconvolution.' },
  ];

  /* The room's six surfaces (AM.services.surfaces): Wall 1 to Wall 4 going round the room (1 and 3 long, 2 and 4 the
     ends), floor, ceiling. Nothing is chosen until the user chooses it. */
  const SURFACE_KEYS = ['wall1', 'wall2', 'wall3', 'wall4', 'floor', 'ceiling'];
  const blankSurface = () => ({ material: '', cover: { material: '', pct: null }, openings: [], origin: 'user' });
  const blankSurfaces = () => Object.fromEntries(SURFACE_KEYS.map(k => [k, blankSurface()]));

  /* Sample room for Developer tools: a glass-fronted meeting room with plasterboard walls, a window, a door, carpet tiles and a
     plasterboard ceiling, each surface with what it is built from and its finish. Material ids from js/data/materials.js. */
  const surf = (material, openings, built) => Object.assign(blankSurface(), { material, openings: openings || [] }, built ? { construction: built[0], finish: built[1] } : {});
  const demoRoom = () => ({
    name: 'Conference Room A', industry: 'Corporate offices and meeting rooms', type: 'Conference room', use: 'Video calls and hybrid meetings',
    L: 10, W: 6, H: 3, occupancy: 12, furnishing: 'Furnished',
    floor: 'Carpet tiles', walls: 'Plasterboard + glass', ceiling: 'Plasterboard', existing: 'None',
    reference: '', industryOther: '', typeOther: '', purpose: 'Client meetings and hybrid calls', shape: 'rectangular',
    wallKeys: ['wall1', 'wall2', 'wall3', 'wall4'], ceilingKeys: ['ceiling'], furnishings: ['upholstered'], problems: ['echo', 'calls'], outcomes: ['calls', 'clarity'],
    acousticNotes: '', context: { calls: 'Often', seats: 12 },
    surfaces: {
      wall1: surf('aua-2-x-13-mm-plasterboard-on-frame-50-mm-cavity', [], ['plasterboard', 'painted']),
      wall2: surf('as-glass-large-heavy-plate-panes', [], ['glass', 'exposed']),
      wall3: surf('aua-2-x-13-mm-plasterboard-on-frame-50-mm-cavity', [{ id: 'o1', kind: 'window', material: 'pra-double-glazing-2-3-mm-glass-30-mm-gap', widthM: 4, heightM: 1.5, count: 1 }], ['plasterboard', 'painted']),
      wall4: surf('aua-2-x-13-mm-plasterboard-on-frame-50-mm-cavity', [{ id: 'o1', kind: 'door', material: 'pra-solid-wooden-door', widthM: 0.9, heightM: 2.1, count: 1 }], ['plasterboard', 'painted']),
      floor: surf('mfr-carpet-tiles-11-mm-type-a-lab-audit-sample', [], ['concrete', 'carpet-tiles']),
      ceiling: surf('pra-plasterboard-ceiling-on-battens-large-air-sp', [], ['plasterboard', 'painted']),
    },
  });

  /* A new room. Besides the fields above: reference (the client's room number or code), industryOther / typeOther (the
     names typed when "Other" is chosen), purpose (what the room is for, in the user's words; `use` is the main activity
     the target follows), shape, wallKeys and ceilingKeys (the room's walls and ceiling sections, in order; their details
     are in surfaces), furnishings, problems and outcomes (lists of OPTIONS values), acousticNotes, and context (answers to
     the industry's own questions, js/data/room-form.js). A room saved before these simply lacks them. */
  const blankRoom = () => ({
    name: '', reference: '', industry: '', industryOther: '', type: '', typeOther: '', use: '', purpose: '',
    // furnishing starts unset: the user chooses it (a note only, it never changes the target); the report says "Not
    // recorded" until then. existing is an earlier single-text field, kept for saved rooms only.
    L: null, W: null, H: null, shape: 'rectangular', occupancy: null, furnishing: '',
    floor: '', walls: '', ceiling: '', existing: 'None', surfaces: blankSurfaces(),
    wallKeys: ['wall1', 'wall2', 'wall3', 'wall4'], ceilingKeys: ['ceiling'],
    furnishings: [], problems: [], outcomes: [], acousticNotes: '', context: {},
  });

  /* The project's treatment plan: one or more items, each a product in one tested configuration with its own
     amount and placement. Only ids and amounts live here; product data stays in the catalog.
       size: index into the product's size options, or 'area' to enter the treatment area directly
       active: the item being edited on the Treatment step */
  const newTreatment = () => ({ items: [], active: null });
  const newTreatmentItem = items => ({
    id: 't' + (1 + Math.max(0, ...(items || []).map(x => parseInt(String(x.id).slice(1), 10) || 0))),
    productId: null, configurationId: null, size: null, quantity: 10, areaM2: null, placement: 'Walls',
  });

  // Project ids: time plus a few bytes from the browser's cryptographic generator (ids only; never measurement data).
  function newId() {
    const b = new Uint8Array(3);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
    return 'p' + Date.now().toString(36) + Array.from(b, x => x.toString(36).padStart(2, '0')).join('').slice(0, 4);
  }

  /* Measurement data in a project. Nothing is filled in until it has been measured.
       setup.outputId         the sound output where the browser can choose one ('default': the system's)
       setup.permission       last microphone access result: not-requested | granted | denied | embedded | no-device | busy | unsupported | laptop-only | error
       setup.sweepLevelDb     the sweep level for the next take, dB relative to the default (AM.analysis.sweepLevel)
       setup.takeLength       the take length chosen for the next take (5, 7 or 10 s), or null: the one suggested for the
                              room's volume (AM.derive.takeLength)
       setup.takeLengthNeeded the length asked for after a take the room rang on past (services/processing.js), or not set
       setup.noise            the current valid background-noise measurement (status valid or warning), or null
       setup.noiseAttempt     the latest noise attempt that failed or was invalid; the previous valid one stays current
       measurement.recording  the latest captured take (with its analysis); measurement.failed: the latest take that failed
       processing.result      the CURRENT valid measurement; processing.attempt: the latest invalid evaluation;
       processing.history     earlier valid measurements that were replaced (SUPERSEDED) */
  function newProject(kind) {
    const demo = kind === 'demo';
    const now = new Date().toISOString();
    return {
      id: newId(),
      kind,
      createdAt: now,
      updatedAt: now,
      lastStage: 'room', // where the project reopens from Measurement History
      room: demo ? demoRoom() : blankRoom(),
      target: newTarget(),
      setup: {
        deviceId: 'default', deviceLabel: '', outputId: 'default', permission: 'not-requested', input: null, position: 'P1', signal: 'sweep',
        sweepLevelDb: 0, takeLength: null, noise: null, noiseAttempt: null,
        prep: { doors: false, hvac: false, quiet: false, placed: false, uncovered: false, output: false },
      },
      measurement: { recording: null, failed: null, retry: null },
      processing: { result: null, attempt: null, history: [], positions: {} },
      treatment: newTreatment(),
      completed: ['home'],
      review: [],
    };
  }

  AM.demo = { BANDS, REFERENCE_BAND, INDUSTRIES, RETIRED_INDUSTRIES, ALL_INDUSTRIES, OTHER_TYPE, OTHER_INDUSTRY, roomTypesFor, knownTypesFor, inScope, SCOPE_VOLUME, industryFor, canonicalIndustry, OPTIONS, newTarget, POSITIONS, DEVICE, deviceName, PLACEMENT, SIGNALS, SURFACE_KEYS, blankSurface, blankSurfaces, demoRoom, newTreatment, newTreatmentItem, newProject };
})(window.AM);
