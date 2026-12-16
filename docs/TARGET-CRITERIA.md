# Standards-based RT60 targets

19 October 2026. How the app decides a room's target RT60, which references it uses and why, and what it does when no
reference applies. The rule:

> **No verified, applicable target criteria means no target RT60.** A target is generated only for a room category whose
> criterion is verified and applies to that room use, with every input the criterion needs, by the method the reference
> documents and within the conditions it states. Nothing is extrapolated, clamped to a range, averaged into one value from
> a range the reference gives no rule for, or borrowed from another room type.

Since 14 December 2026 three sources that are **not standards** are used for rooms no standard covers, agreed with the
user: a study with an IEC listening-room range (homes), an industry guideline (home theatres) and a green-building rating
(hotel rooms). The app says so wherever the target is shown (`about` in `js/data/targets.js`).

Since 16 December 2026 **every room and activity the app offers has a target from 25 to 300 m³** (agreed with the user).
The criteria below still decide first, unchanged. Only where they stop, the workbook fills in: see
[Targets from the workbook](#targets-from-the-workbook-16-december-2026). Where this page says "no target" for an offered
room outside a criterion's conditions, the workbook's row for the room is used when it has one.

Since 16 December 2026 **a room is judged only by its average** (agreed with the user, for this app and for Estimate). The
targets on this page did not change. The limits some sources also set for each band are listed below as what the source
says; the app does not check them, and says so: see [How a room is judged](#how-a-room-is-judged-evaluation).

Files: `js/data/targets.js` (the register: references, criteria, room categories; nothing else holds criteria),
`js/services/target.js` (the checks and the method), `js/services/evaluation.js` (how a room is judged: the bands of its average),
`js/stages/target.js` (the project's target), `src/screens/Target.tsx` and `src/screens/Room.tsx` (the screens).
Tests: `tests/target-criteria.html` (77 checks), `tests/rt60-reference.html` (25 checks, the workbook's targets) and the target checks in `tests/calculations.html`,
`tests/multi-position.html`, `tests/rt60-average.html` and `tests/room-form.html`.

## Status of a room category

A room category is an industry's room type and its main activity (the subtype): for example Meeting room · Meetings and
presentations, `rt.meeting-room/meetings`.

| Status | Meaning | Target |
|---|---|---|
| **Verified** | A reference that applies to the room use gives a reverberation time or a documented method for one, and its values were checked | Generated, when the inputs are there and the room is within the criterion's conditions |
| **Incomplete** | A reference covers the room, but gives no reverberation time (e.g. DIN 18041 group B gives only an absorption, A/V), or gives it only in a form that cannot be read (IS 2526's graph) | None. The reason is shown |
| **Unsupported** | No reference found sets a reverberation time for it, or the user named the room type ("Other") | None. The reason is shown |

Room Setup lists every room type of the industry in two groups: those with a verified criterion under "RT60 target
available", and the rest, with "Other", under "No verified RT60 target (can still be measured)" (changed 20 October 2026,
so a restaurant or a workshop could be chosen and measured instead of being hidden). Main activities are
grouped the same way. Choosing one without a verified criterion never generates a target: the Target step says why and
offers the project's own target with its source.

## Targets from the workbook (16 December 2026)

`RT60 Reference Database.xlsx` is the master list of sources. Two of its sheets are for the app: **App Gap Targets** (a
target for each room, activity and size the criteria below leave out) and **App Trust Levels** (High, Medium or Low, with
the reason, for the criteria below). The app never opens the workbook: `npm run rt60` checks it and writes
`js/data/rt60-reference.generated.js`. Never edit that file by hand.

| To do | Command |
|---|---|
| Check the workbook and update the app | `npm run rt60` |
| Check only, change nothing | `npm run rt60:check` |

Save and close the workbook in Excel first. The tool stops, and leaves the app as it was, when a number is missing or out
of range, a room or a source is unknown, a size between 25 and 300 m³ has no target, the words still say an old number,
or the app's own criteria no longer agree with the workbook. It does not change the app's own criteria
(`js/data/targets.js`): a difference there is reported, for a developer to settle in both places.

Each row is one of two kinds, and the app always says which:

- **Published value**: a source gives it for this kind of room and size.
- **Guide value**: no source covers this room at this size, so the nearest published value is used. The app says "Guide
  value, not from a standard. Ask an engineer." on the Target step, in the report and with the verdict.

| Used for | Source | Target |
|---|---|---|
| Meeting, training and coaching rooms, offices used for meetings, below 30 m³ | City of Gothenburg RA-1897, Table 7 | at most 0.50 s (below 25 m³ and for video calls 0.40 s); from 25 m³ joined to DIN, below |
| Classrooms and other teaching rooms below 30 m³ | City of Gothenburg RA-1897, Table 6 | at most 0.50 s (below 25 m³: 0.40 s); from 25 m³ joined to DIN, below |
| Rooms for people who need clear speech, below 30 m³ | BB93 | at most 0.40 s; from 25 m³ joined to DIN, below |
| Therapy rooms, 25–30 m³ | PTS healthcare guideline, Sweden | at most 0.50 s, set for every band (below 25 m³: Gothenburg, 0.40 s); joined to DIN, below |
| Control rooms, floor 20–30 m² | ITU-R BS.1116-3 | Tm = 0.25 · (V / 100)^⅓, ± 0.05 s |
| Control rooms of any other size | BB93 (for home studios a guide value) | at most 0.50 s |
| Recording voice; voice and music | BBC 1966, curve (a) for voice, 28.3–141.6 m³, and (c) for both, from 85 m³; the end of the curve at other sizes and for home studios (guide value) | the curve, ± 20 % |
| Recording music | University of Queensland 2021 | 0.50–1.00 s; home studio 0.30–0.50 s (guide value) |
| Living rooms and bedrooms below 10 and above 100 m³ | LEED v4.1, apartments | at most 0.59 s |
| Home theatres below 25 and above 250 m³ | CEDIA/CTA-RP22 at 25 and 250 m³ (guide value) | 0.19 s; 0.41 s |

The app's own choices, not the sources': ± 20 % around the BBC curves (they give only a best value), and the middle of the
music ranges as the value to aim for. The workbook also gives the Target step "Why this number?", the source with its
link, how far to trust it, what other sources say and what to look at in the room, and Room Setup a note when the size is
unusual for the room type (`js/services/reference.js`). None of these changes the target.

There is still no target below 5 m³, and above 300 m³ where the sources stop.

**Between 25 and 30 m³ the two rules are joined** (`joinFor` in `js/services/target.js`, 16 December 2026). The small-room
rows stop and DIN 18041 starts at 30 m³. Taken as they stand, 1 cm of ceiling height took a meeting room's limit from
0.50 s to 0.36 s, and a pass became a fail. So for the rooms that DIN group A judges from 30 m³, every limit slides in
a straight line with the volume, from the row that holds just below 25 m³ to DIN's own limits at 30 m³. For a meeting room: at most 0.40 s up to 25 m³; 0.34 s (0.24–0.38 s) at 28 m³; 0.30 s (0.24–0.36 s) at 30 m³. The
result is never looser than the published row for that size. It is marked as a guide value, with the words "this size is
between two published rules, so the app slides from one to the other". The workbook keeps the published rows as they are,
and nothing changes below 25 m³ or from 30 m³.

## Too dry (16 December 2026)

An upper limit alone passes any dead room. So a target that is only an upper limit also has a level under which the app
says "Too dry" (`dryOf`, `verdict().dry`): the room does not pass, and treatment is not recommended. The level is the app's own
check, and every screen says so, because the sources give no lower limit:

| Room | Level | Where the number comes from |
|---|---|---|
| Rooms DIN 18041 judges from 30 m³ (A3; A4) | 0.24 s; 0.20 s | DIN's own lower limit for the use at 30 m³, 0.8 × T_soll |
| Homes outside the study's sizes | 0.30 s | The lower end of the range for homes (IEC TR 60268-13) |
| Every other upper limit (offices, doctors' rooms, cafés, hotel rooms, small control rooms) | 0.20 s | The lowest EBU Tech 3276 allows, even in a studio |

It is checked on the room's average, like the target itself.

## The checks before a target is generated

`AM.services.target.availability(room)` makes them in this order and stops at the first that fails; the Target step shows
them.

1. **Category.** The industry, room type and main activity are chosen and form a category in the register. "Other", a
   custom industry, or an activity the room type does not have is unsupported.
2. **Verified criteria.** The category points to a verified criterion. Otherwise: incomplete or unsupported, with the reason.
3. **Applies to the use.** Recorded: the reference names the room among its examples, or the use fits the use type's own
   description (e.g. a boardroom is communication-intensive use, DIN 18041 A3).
4. **Inputs.** Every input the criterion needs is entered. DIN 18041 group A and EBU Tech 3276 need the room volume; NBC
   2016's maximum needs none. Missing: "needs input", and the input is asked for.
5. **Method.** The documented method gives a value for this room, within its conditions: inside the formula's volume range
   (DIN 18041), with the volume formula's guide Tm strictly between 0.2 and 0.4 s (EBU Tech 3276). Outside: no target,
   and the reason.
6. **Record.** The target is saved with its source: category, criterion, reference and issuer, clause, condition, units,
   the inputs used and the method written out (`project.target.record`), and the PDF report states the basis and what it
   applies to.

What happens when there is no target: the Target step says why, links back to Room Setup to choose another category, and
offers the **project's own target**. That target is entered by the user (no value is filled in, and − / + never start from
a made-up value), is marked as the project's own, and cannot be confirmed without saying where it comes from (e.g. the
client's specification). Its bands are the app's default, 500 Hz–2 kHz, which is said to be the app's convention.

## References used

| Reference | Issuer · edition | How its values were checked |
|---|---|---|
| DIN 18041 "Hörsamkeit in Räumen" (Acoustic quality in rooms) | DIN · 2016-03 | **Secondary.** The standard is sold by DIN Media and was not available. Its values were read in: BNB criterion BNB_BN 3.1.4 (German federal building ministry, version 2015, stated to follow DIN 18041:2016-03): formulas A1–A5, 2.0 s above 10,000 m³, the tolerance band per octave; C. Nocke, "Die neue DIN 18041", *Lärmbekämpfung* 11 (2016) No. 2: use types and example rooms, occupied state at 80 %, 125 Hz–4 kHz, group B as A/V only; OWA brochure DS 9558: the volume range of each formula |
| National Building Code of India 2016, Part 8 Section 4 (SP 7:2016) | Bureau of Indian Standards · 2016 | **Primary.** The BIS text (Public.Resource copy), two text layers that agree |
| EBU Tech 3276, listening conditions | EBU · 2nd ed. 1998 (Supplement 1, 2004: no change to reverberation) | **Primary.** The EBU PDF, the tolerance mask read from Fig. 1; ITU-R BS.1116-3 §8.2.3.1 gives the same Tm formula (not the 0.2–0.4 s range, and other floor areas), so it confirms the formula only |
| Díaz and Pedrero, "The reverberation time of furnished rooms in dwellings", *Applied Acoustics* 66 (2005) 945–956 | A study, not a standard | **Secondary.** The paper could not be opened. The formula was read in Morales et al., arXiv 1805.11533, Eq. 9 (500 Hz); the sample (11,457 furnished rooms: 8,246 bedrooms and 3,211 living rooms) and 10–100 m³ in Cabrera, ICAD 2007 |
| IEC TR 60268-13, listening tests on loudspeakers | IEC | **Secondary.** The range 0.3–0.6 s for the average from 200 Hz to 4 kHz was read in a TU Graz / JOANNEUM RESEARCH report (Table 2.2) and in an extract of a Harman white paper |
| CEDIA/CTA-RP22, immersive audio design recommended practice | CEDIA and CTA · v1.2 | **Primary.** The CEDIA PDF, §9.1.1 and §9.1.1.1; the limits of Figure 9-2 measured on the drawing |
| LEED v4.1 Hospitality, credit "Acoustic performance" | U.S. Green Building Council | **Secondary.** LEEDuser's copy of the credit (Table 2). A voluntary rating, not a regulation |

## Criteria

| Criterion | Clause and method | Valid for | Bands and tolerance | Condition | Inputs |
|---|---|---|---|---|---|
| DIN 18041 A1 "Music" | T_soll = (0.45 · lg V + 0.07) s | 30 m³ ≤ V < 1000 m³ | 0.8–1.2 × T_soll 250 Hz–2 kHz; 0.65–1.45 × at 125 Hz; 0.65–1.2 × at 4 kHz | Room in use, 80 % of its normal occupancy | Volume |
| DIN 18041 A2 "Speech/presentation" | T_soll = (0.37 · lg V − 0.14) s | 50 m³ ≤ V < 5000 m³ | as A1 | as A1 | Volume |
| DIN 18041 A3 "Speech/presentation, inclusive" | A3 formula, (0.32 · lg V − 0.17) s | 30 m³ ≤ V < 5000 m³ | as A1 | as A1 | Volume |
| DIN 18041 A3 "Teaching/communication" | T_soll = (0.32 · lg V − 0.17) s | 30 m³ ≤ V < 1000 m³ (this use) | as A1 | as A1 | Volume |
| DIN 18041 A4 "Teaching/communication, inclusive" | T_soll = (0.26 · lg V − 0.14) s | 30 m³ ≤ V < 500 m³ | as A1 | as A1 | Volume |
| DIN 18041 A5 "Sport" | T_soll = (0.75 · lg V − 1.00) s; 2.0 s above 10,000 m³ | 200 m³ ≤ V ≤ 30,000 m³ | 0.8–1.2 × T_soll 250 Hz–2 kHz only | as A1 | Volume |
| NBC 2016, small private offices | cl. 8.3.2.1: not more than 0.75 s | — | given at 500 Hz; the app checks the average of 250 Hz–2 kHz; an upper limit only | Not stated | None |
| NBC 2016, general offices (incl. open plan, 8.3.2.4) | cl. 8.3.2.1: not more than 1.0 s | — | given at 500 Hz; the app checks the average of 250 Hz–2 kHz; an upper limit only | Not stated | None |
| NBC 2016, canteens | cl. 8.3.2.1: recommended maximum 1.0 s | — | given at 500 Hz; the app checks the average of 250 Hz–2 kHz; an upper limit only | Not stated | None |
| EBU Tech 3276, listening and control rooms | §2.3: 0.2 s < Tm < 0.4 s; Tm = 0.25 · (V/100 m³)^⅓ s | At least 30 m² of floor and at most 300 m³ (Appendix 2); Tm within 0.2–0.4 s | Tm ± 0.05 s 250 Hz–4 kHz; at 125 Hz −0.05 to +0.15 s (the mask's line from +0.30 s at 63 Hz to +0.05 s at 200 Hz) | Third-octave bands, the room's own loudspeakers; Appendix 2 also asks ≥ 30 m² floor (40 m² reference listening room) and ≤ 300 m³ (noted, not required) | Volume |
| DIN 18041 group B3, as an RT60 limit (added 14 December 2026) | A/V ≥ 0.20 m²/m³ up to 2.5 m high, A/V ≥ [3.13 + 4.69 · lg(h/1 m)]⁻¹ above (h the mean clear height); RT60 ≤ 0.163 / (A/V) (Sabine) | Doctors' consulting, examination and treatment rooms (named); cafés as dining rooms (by use) | Upper limit in every band 250 Hz–2 kHz; 125 Hz and 4 kHz shown without a limit | Room furnished as intended, without people | Volume and height |
| Furnished rooms in homes (14 December 2026) | Preferred value T = 0.255 + 0.0048 · V − 0.00002 · V² s (Díaz and Pedrero); range 0.30–0.60 s (IEC TR 60268-13) | 10 m³ ≤ V ≤ 100 m³, the sizes the study measured | The **average** of 250 Hz–4 kHz within the range; no band has a limit of its own | Furnished | Volume |
| CEDIA/CTA-RP22, home theatre (14 December 2026) | Tm = 0.3 · (V/100 m³)^⅓ s; RT60 between 0.2 and 0.5 s | 25 m³ ≤ V ≤ 250 m³, the sizes of its Figure 9-1 | The **average** of 250 Hz–4 kHz from 0.20 s (Tm itself, in a room where it is under 0.20 s) to Tm + 0.10 s (at most 0.50 s); every band also at most Tm + 0.10 s from 500 Hz to 4 kHz, 0.05 s more at 250 Hz, 0.10 s more at 125 Hz | Not stated | Volume |
| LEED v4.1 Hospitality, hotel room or suite (14 December 2026) | T60 below 0.6 s, so at most 0.59 s as shown | — | at 500 Hz, 1 kHz and 2 kHz, each band; an upper limit only | Not stated | None |

The recommended DIN range is the tolerance at 250 Hz–2 kHz, rounded to 0.01 s; T_soll itself is kept unrounded with the
target (`tsoll`). The EBU target (changed 20 October
2026, after reading §2.3 again) is the range 0.2–0.4 s for the room's own MEASURED Tm, with the formula's value as the
guide (the preferred value and the treatment aim). EBU's tolerance mask around Tm is not checked. An NBC target is
an **upper limit only** (`form: 'max'`): no preferred value and no lower limit (a room that is too
dry is caught by the app's own level, see "Too dry"); treatment aims at the limit.
The code gives its number at 500 Hz. Judged there alone, an office with 1.3 s at 250 Hz was told that all was well, so since
16 December 2026 the app uses the same number for the average from 250 Hz to 2 kHz, the bands DIN 18041 uses for offices
(group B), and says that this is the app's reading.

**Occupied and empty.** DIN 18041 sets its targets for the room in use, 80 % occupied. The room is measured as it is,
usually empty, and reads longer than in use. The standard's Annex A converts between the two with set absorption values
per person, which could not be verified, so the app does not convert: the comparison is with the standard's own target,
and the Target step and the report say so. Occupancy and furnishing are recorded but never change the target.

## How a room is judged (evaluation)

**By its average, and by nothing else** (16 December 2026, `js/services/evaluation.js`, docs/AVERAGE-RT60.md). The room's RT60 is
the average over the bands its target is set for. Within the target, it passes; above or below, it does not. At least three
bands measured well are needed; a band that could not be measured is left out.

| Criterion | The average is taken over | The source's own limits that are not checked |
|---|---|---|
| DIN 18041 A1–A4 | 250 Hz–2 kHz | Each band from 125 Hz (0.65–1.45 × T_soll) to 4 kHz (0.65–1.2 × T_soll) |
| DIN 18041 A5; group B3 as an RT60 limit | 250 Hz–2 kHz | Each of those bands |
| EBU Tech 3276 | 250 Hz–4 kHz, strictly between 0.2 and 0.4 s | Tm ± 0.05 s in every band, neighbouring bands, 63 Hz and 8 kHz |
| NBC 2016 | 250 Hz–2 kHz, at most the limit | None: the code gives its number at 500 Hz |
| 25–30 m³, joined to DIN 18041 | The bands of the small-room rule | As for the two rules it joins |
| No criterion (the project's own target) | 500 Hz–2 kHz, the app's convention | — |
| Homes | 250 Hz–4 kHz, 0.30–0.60 s | None: the source gives its range for the average |
| CEDIA/CTA-RP22 | 250 Hz–4 kHz | Figure 9-2, an upper limit across the pitches |
| LEED hotel room | 500 Hz–2 kHz, at most the limit | Each of those bands |
| The workbook's rows | Their column "Checked On", without 125 Hz where the source judges every band | Each band, where the source says so |

So a room that booms at one pitch can pass on its average, and a verdict is a guide, not the source's own check. The
details on screen and the report say which limits were not checked.

## Room categories

Generated from `js/data/targets.js` and `js/data/demo.js` (industries shortened to their first word).

**The app's scope (14 December 2026).** After the consultant review of 10 December, Room Setup offers only the everyday
rooms the app is made for, about 25–300 m³:

| Industry | Room types offered |
|---|---|
| Corporate offices and meeting rooms | Conference room, meeting room, boardroom, private office, open-plan office, training room |
| Education and training facilities | Classroom, coaching / tuition room, training room |
| Recording and music studios | Recording studio, control room, home studio |
| Hospitality and restaurants | Café, hotel guest room |
| Healthcare facilities | Consultation room, examination room, therapy room |
| Residential spaces | Living room, bedroom, home theatre, home studio, home office |

Every other room type below, "Other" and the custom industry are no longer offered (`retired` in `js/data/demo.js`). A
project saved with one still opens, its room checks out and it keeps its target; Room Setup says the room type is no
longer one of the rooms the app is made for. No criterion, formula or category changed: the scope only narrows what is
offered. One room type was added: the coaching / tuition room, by its teaching use (DIN 18041 A3 and A4, on the use
types' own description, as DIN 18041 does not name coaching rooms).

Doctors' rooms and cafés (14 December 2026): DIN 18041 sets them only a minimum absorption (group B3). As decided
with the user, it is turned into an upper RT60 limit with Sabine's formula, RT60 ≤ 0.163 / (A/V): 0.82 s up to 2.5 m
high, 0.85 s at 2.8 m, 0.87 s at 3 m, 0.93 s at 3.5 m. The A/V values and the formula above 2.5 m were checked in three
published sources (Nocke, Euronoise 2018, Table 3; OWA DS 9558; the Croatian draft regulation, EU TRIS 2024/26471,
Table 4); the 0.163 conversion is the one OWA publishes (0.20 ≈ 0.82 s). The standard itself gives no reverberation time
for group B, and cafés are not named (dining rooms and canteens are): both are said with the target.

Within the scope, two limits come from the standards themselves and are kept: DIN 18041 group A starts at 30 m³, so a
room of 25–30 m³ gets no DIN target; EBU Tech 3276 needs at least 30 m² of floor, so a smaller studio gets no target.

The rooms of the Vicoustic room list (Vicoustic_Advisor_Room_Materials_and_Types.xlsx) were added on 26 October 2026,
with three industries (government and civic, transport, sports and recreation). Each takes a target only where DIN
18041 names the room or its use (council chambers and court rooms A2, swimming halls A5, school halls A2, a computer lab
by its teaching use A3/A4); the others say why there is none (DIN 18041 group B, theatres excluded, no reference found).

| Industry | Room type | Main activity | Status | Criterion, or why there is none |
|---|---|---|---|---|
| Corporate | Conference room | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Corporate | Conference room | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Conference room | Inclusive meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Meeting room | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Corporate | Meeting room | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Meeting room | Inclusive meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Boardroom | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by its use definition) |
| Corporate | Boardroom | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Boardroom | Inclusive meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Private office | Focused desk work | Verified | NBC 2016 Part 8 Sec. 4, Small private offices (named example) |
| Corporate | Private office | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by its use definition) |
| Corporate | Private office | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (by its use definition) |
| Corporate | Open-plan office | Focused desk work | Verified | NBC 2016 Part 8 Sec. 4, General offices, including open-plan offices (named example) |
| Corporate | Reception area | Reception and service desk | Incomplete | DIN 18041:2016-03 places reception and counter areas with a permanent workplace in group B4 and gives only a recommended absorption for it (A/V ≥ 0.25 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Corporate | Reception area | Waiting and arrival | Incomplete | DIN 18041:2016-03 places entrance halls and circulation areas used for waiting in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Corporate, Education | Training room | Teaching | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Corporate, Education | Training room | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Corporate, Education | Training room | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate, Education | Training room | Inclusive teaching | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Corporate | Staff canteen | Dining and socialising | Verified | NBC 2016 Part 8 Sec. 4, Canteens (named example) |
| Corporate | Phone booth / focus pod | Calls and focused work | Unsupported | No reference found sets a reverberation time for phone booths or focus pods (small enclosures inside a room). |
| Education | Classroom | Teaching | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Education | Classroom | Inclusive teaching | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Education | Coaching / tuition room | Teaching | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by the use type's own description) |
| Education | Coaching / tuition room | Inclusive teaching | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (by the use type's own description) |
| Education | Lecture hall | Lectures and presentations | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Education | Lecture hall | Lectures and presentations, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Education | Lecture hall | Teaching | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by its use definition) |
| Education | Lecture hall | Inclusive teaching | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (by its use definition) |
| Education | Lecture theatre | Lectures and presentations | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Education | Lecture theatre | Lectures and presentations, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Education | Computer lab | Teaching | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by its use definition) |
| Education | Computer lab | Inclusive teaching | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (by its use definition) |
| Education | Library | Reading and study | Incomplete | DIN 18041:2016-03 places libraries (lending areas B4) in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Education | Music room | Music rehearsal and performance | Verified | DIN 18041:2016-03, Use type A1 "Music" (named example) |
| Education | Music practice room | Music rehearsal and performance | Verified | DIN 18041:2016-03, Use type A1 "Music" (named example) |
| Education | School hall | Events and assemblies | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Education | School hall | Lectures and presentations, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Education, Sports | Sports hall | Sport and exercise | Verified | DIN 18041:2016-03, Use type A5 "Sport" (named example) |
| Education, Sports | Gymnasium | Sport and exercise | Verified | DIN 18041:2016-03, Use type A5 "Sport" (by its use definition) |
| Recording | Recording studio | Mixing and critical listening | Verified | EBU Tech 3276, Reference listening room or sound control room (by its use definition) |
| Recording | Recording studio | Recording voice; Recording music; Recording voice and music | From the workbook | BBC 1966; University of Queensland 2021 (the old "Recording" is kept for saved projects, without a target) |
| Recording | Control room | Mixing and critical listening | Verified | EBU Tech 3276, Reference listening room or sound control room (named example) |
| Recording, Residential | Home studio | Mixing and critical listening | Verified | EBU Tech 3276, Reference listening room or sound control room (by its use definition) |
| Recording, Residential | Home studio | Recording voice; Recording music; Recording voice and music | From the workbook, guide values | The recording studio's values; music at the small end of the University of Queensland's range |
| Recording | Rehearsal room | Music rehearsal and performance | Verified | DIN 18041:2016-03, Use type A1 "Music" (by its use definition) |
| Hospitality | Restaurant | Dining and socialising | Incomplete | DIN 18041:2016-03 places dining rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Hospitality | Café | Dining and socialising | Verified | DIN 18041:2016-03, group B3 recommended absorption as an RT60 limit (Sabine); dining rooms, by its use |
| Hospitality | Bar | Dining and socialising | Incomplete | DIN 18041:2016-03 places dining rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Hospitality | Banquet hall | Events and assemblies | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (by its use definition) |
| Hospitality | Banquet hall | Dining and socialising | Incomplete | DIN 18041:2016-03 places dining rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Hospitality | Event room | Meetings and presentations | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (named example) |
| Hospitality | Event room | Events and assemblies | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Hospitality | Event room | Video calls and hybrid meetings | Verified | DIN 18041:2016-03, Use type A4 "Teaching/communication, inclusive" (named example) |
| Hospitality | Hotel lobby | Waiting and arrival | Incomplete | DIN 18041:2016-03 places entrance halls and circulation areas used for waiting in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Hospitality | Hotel guest room | Sleeping and relaxing | Verified | LEED v4.1 Hospitality, Hotel room or suite (named; a rating, not a standard) |
| Healthcare | Consultation room | Consultation and treatment | Verified | DIN 18041:2016-03, group B3 recommended absorption as an RT60 limit (Sabine) (named example) |
| Healthcare | Examination room | Consultation and treatment | Verified | DIN 18041:2016-03, group B3 recommended absorption as an RT60 limit (Sabine) (named example) |
| Healthcare | Waiting area | Waiting and arrival | Incomplete | DIN 18041:2016-03 places patient waiting rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Healthcare | Patient room | Patient care and rest | Incomplete | DIN 18041:2016-03 places patient bedrooms and rest rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Healthcare | Therapy room | Therapy and group sessions | Verified | DIN 18041:2016-03, Use type A3 "Teaching/communication" (by its use definition) |
| Healthcare | Therapy room | Consultation and treatment | Verified | DIN 18041:2016-03, group B3 recommended absorption as an RT60 limit (Sabine) (named example) |
| Healthcare | Nurse station | Staff work and coordination | Unsupported | No reference found sets a reverberation time for nurse stations. |
| Healthcare | Corridor | Circulation and waiting | Incomplete | DIN 18041:2016-03 places circulation areas with places to wait in hospitals and care facilities in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Auditoriums | Auditorium | Lectures and presentations | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Auditoriums | Auditorium | Lectures and presentations, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Auditoriums | Auditorium | Music rehearsal and performance | Incomplete | DIN 18041 excludes concert halls and theatres. |
| Auditoriums | Cinema | Film screening | Incomplete | DIN 18041 excludes cinemas. |
| Auditoriums | Drama theatre | Spoken drama and performance | Unsupported | DIN 18041 excludes theatres, and no other verified reference found sets a reverberation time for them. |
| Auditoriums | Concert hall | Music rehearsal and performance | Incomplete | DIN 18041 excludes concert halls and theatres. |
| Auditoriums | Black box theatre | Flexible performance and rehearsal | Unsupported | DIN 18041 excludes theatres, and no other verified reference found sets a reverberation time for them. |
| Auditoriums | Place of worship | Spoken services | Unsupported | No reference found sets a reverberation time for places of worship. |
| Auditoriums | Place of worship | Services with music and singing | Unsupported | No reference found sets a reverberation time for places of worship. |
| Auditoriums, Government | Community hall | Events and assemblies | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Auditoriums, Government | Community hall | Lectures and presentations, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Auditoriums, Government | Community hall | Dining and socialising | Incomplete | DIN 18041:2016-03 places dining rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Exhibition hall | Exhibitions and circulation | Incomplete | DIN 18041:2016-03 places exhibition rooms (B3 when interactive or noisy) in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Showroom | Exhibitions and circulation | Incomplete | DIN 18041:2016-03 places exhibition rooms (B3 when interactive or noisy) in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Showroom | Reception and service desk | Incomplete | DIN 18041:2016-03 places reception and counter areas with a permanent workplace in group B4 and gives only a recommended absorption for it (A/V ≥ 0.25 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Retail store | Sales and customer service | Incomplete | DIN 18041:2016-03 places sales rooms in group B3 and gives only a recommended absorption for it (A/V ≥ 0.20 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Shopping mall common area | Circulation and shopping | Incomplete | DIN 18041:2016-03 places entrance halls and circulation areas with places to stay in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Workshop | Workshop and manual work | Incomplete | DIN 18041:2016-03 places workshops and other work rooms with a lot of noise in group B5 and gives only a recommended absorption for it (A/V ≥ 0.30 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Monitoring / control centre | Monitoring and control work | Incomplete | DIN 18041:2016-03 places control centres and security centres in group B5 and gives only a recommended absorption for it (A/V ≥ 0.30 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Industrial | Warehouse | Storage and logistics | Unsupported | No reference found sets a reverberation time or an absorption for warehouses. |
| Residential | Living room | Living and relaxing | Verified | Díaz and Pedrero 2005 with IEC TR 60268-13, Furnished rooms in homes (a study, not a standard) |
| Residential | Living room | Film and TV viewing | Verified | Díaz and Pedrero 2005 with IEC TR 60268-13, Furnished rooms in homes (a study, not a standard) |
| Residential | Bedroom | Sleeping and relaxing | Verified | Díaz and Pedrero 2005 with IEC TR 60268-13, Furnished rooms in homes (a study, not a standard) |
| Residential | Home theatre | Film and TV viewing | Verified | CEDIA/CTA-RP22, Home theatre (an industry guideline) |
| Residential | Home office | Remote work and calls | Verified | NBC 2016, small private offices (by its use; NBC does not name home offices) |
| Government | Council chamber / courtroom | Formal proceedings and debate | Verified | DIN 18041:2016-03, Use type A2 "Speech/presentation" (named example) |
| Government | Council chamber / courtroom | Formal proceedings, inclusive | Verified | DIN 18041:2016-03, Use type A3 "Speech/presentation, inclusive" (named example) |
| Transport | Airport / railway waiting hall | Waiting and announcements | Incomplete | DIN 18041:2016-03 places counter halls and entrance halls with waiting areas in group B2 and gives only a recommended absorption for it (A/V ≥ 0.15 m²/m³ for rooms up to 2.5 m high, from 250 Hz to 2 kHz), not a reverberation time. |
| Sports | Swimming pool hall | Sport and exercise | Verified | DIN 18041:2016-03, Use type A5 "Sport" (named example) |
| Sports | Gym / fitness studio | Sport and exercise | Verified | DIN 18041:2016-03, Use type A5 "Sport" (by its use definition) |

92 categories.

## References checked and not used for targets

| Reference | Why not |
|---|---|
| IS 2526:1963 (BIS, reaffirmed) | Optimum reverberation time only as curves in a graph (Fig. 1, 500 Hz), with no table or formula; NBC 2016 refers to it for auditoria |
| BB93 (Department for Education, England, Feb 2015) | Verified, but it applies to school buildings in England and depends on new build or refurbishment; DIN 18041 is used for teaching rooms |
| ANSI/ASA S12.60 Part 1 | The 2010 edition the app used is superseded by ASA/ANSI S12.60-2026/Part 1, whose values could not be read |
| ISO 23591:2021 (rehearsal rooms) | Its criteria tables could not be read from a free source |
| ISO 22955:2021 (open-plan offices) | Its per-space tables could not be read; one value was seen only in a secondary source |
| HTM 08-01 (2013) | A minimum absorption (Class C over at least 80 % of the floor area), not a reverberation time |
| FGI Guidelines (2010) | Room-average absorption coefficients, not reverberation times; the current edition could not be read |
| WHO Guidelines for Community Noise (1999) | About 0.6 s for classrooms and below 1 s for school halls, with no band or room condition |
| ISO 16283-1 | Its 0.5 s is the reference used to normalise sound-insulation results, not a design target |

## What changed from the earlier targets

| Earlier | Now | Why |
|---|---|---|
| Outside a DIN formula's volume range, the value at the nearest limit was used ("indicative") | No target | Nothing extrapolated or clamped |
| The occupancy converted the in-use target to an empty room with 0.5 m² per person | The standard's own target; occupancy recorded only | The per-person absorption was not verified |
| DIN 18041 group B (offices, dining, libraries, waiting, patient and treatment rooms, exhibitions) gave an RT60 from A/V by Sabine, with a design value at max ÷ 1.2 and a lower limit | Group B rooms are incomplete; offices and canteens follow NBC 2016's limits | DIN gives only A/V for them; the design value and lower limit were invented |
| Classrooms narrowed by ANSI/ASA S12.60-2010 (0.6 / 0.7 s) to a midpoint | DIN 18041 A3/A4 alone | The 2010 edition is superseded; the midpoint was invented |
| Homes 0.5 s (ISO 16283-1); cinemas, home cinemas and recording rooms by interpretation (EBU, DIN A1); places of worship DIN A2/A1 | Unsupported or incomplete | Not targets for those rooms; DIN 18041 excludes cinemas, churches, studios and dwellings |
| Living rooms, bedrooms, home theatres, home offices and hotel rooms: no target | A target from a study with IEC TR 60268-13, CEDIA/CTA-RP22, NBC 2016 and LEED (14 December 2026) | The user asked for these rooms and agreed the sources; each is named with the target, and said not to be a standard where it is not |
| DIN 125 Hz and 4 kHz as band warnings at 0.6–1.4 × and 0.6–1.2 × T | Judged at 0.65–1.45 × and 0.65–1.2 × T_soll from 19 October to 16 December 2026; since then no band is judged on its own | The standard's tolerance band (BNB 3.1.4); then the user's decision that only the average counts |
| EBU Tech 3276's room size (at least 30 m² of floor, at most 300 m³) only a note | Outside that size: no target, with the reason; the guide Tm shown inside the 0.2–0.4 s range (0.21, never the excluded 0.20) | Appendix 2 sets the rooms the criterion is for; a guide shown on an excluded limit failed its own verdict |
| A target adjusted from a recommendation kept "Adjusted from …" after the room changed | "Set for the project; adjusted earlier from … for the room as it was then" | The room no longer gives that recommendation |
| − / + (or a typed value) that brought the target back to the recommendation's own values left it "Adjusted", with no "Use the recommended target" button (shown only while the values differ) | It is the recommendation again: "Recommended", with the criterion's record and T_soll | Same values as the recommendation; the report follows the criterion again |
| "Named in the reference" for lecture-hall teaching, studio and home-studio mixing and the gymnasium | Applied by the use type's description, and the target says the reference does not name the room | The references do not name those rooms |
| EBU ±0.05 s around the formula's Tm, clamped into 0.2–0.4 s | The room's measured Tm must lie within 0.2–0.4 s; the formula is the guide | §2.3: Tm is the average of the measured reverberation times; the range is a requirement, not a clamp |

Saved projects: the room is kept exactly as saved (industry, room type and activity, also one no longer offered). A
recommended target follows the verified criterion; when none applies, its values are kept apart (`target.earlier`, never
used), the project has no target until a supported category or the project's own target is chosen, a note says why, and
the finished steps that relied on it are marked for review. A target the user set stays theirs, also in a home or hotel
room saved before the app had a target for it: a note then names the published one and which bands the average is now taken over.

## Open points

- Homes: the study itself and IEC TR 60268-13 were read in later papers, not in the originals. The IEC range is for a
  living room used for listening; using it for bedrooms is the app's choice.
- CEDIA/CTA-RP22 draws its limits for a room of 100 m³. Keeping them the same distance above Tm at other sizes, and taking
  the average over 250 Hz–4 kHz, is the app's reading. Its limits below 125 Hz and above 4 kHz, and between neighbouring
  third-octave bands, are not checked.
- LEED was read in LEEDuser's copy. It does not say whether the three bands are averaged; the app averages them.
- DIN 18041:2016 was checked in published sources, not in the standard. Someone holding it should confirm the volume
  ranges (from the OWA brochure only, except A4 ≤ 500 m³ and A5) and the A5 upper volume (about 30,000 m³).
- NBC 2016 does not define "small" for private offices or "very large" offices; the user chooses the category. The
  private office keeps the stricter 0.75 s and its explanation names NBC's 1.0 s for general offices.
- A verdict against EBU Tech 3276 checks only Tm, the average: its tolerance mask, its rule between neighbouring bands and its
  limits at 63 Hz and 8 kHz are not checked; the details say so.
- Not yet used, pending a decision or a document: NBC 2016 Table 6 (schools, at 500 Hz) for classrooms, and ISO
  23591:2021 for rehearsal rooms (its tables could not be read).
- NBC 2016 has been replaced by SP 7:2026, whose acoustics section has not been read. The office limits stay at the 2016
  values, and the app says so under "How far to trust it", until someone reads the new text.
