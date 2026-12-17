# Average RT60: the one number a room is given, and judged by

> **Changed 2026-12-16: only the average decides, and the 3-band rule.** Agreed with the user, for this app and for Estimate.
> - **One number.** The room's RT60 is the average over the bands its target is set for (`AM.derive.summaryRT60`). Within
>   the target, the room passes; outside it, it does not. No band passes or fails a room, and no band is warned about.
>   From 16 October to 16 December 2026 every band had to be within its own limit.
> - **The 3-band rule.** At least 3 bands measured well give the answer, as a plain verdict. With fewer, the app asks to
>   measure again.
> - **Two exceptions (2026-12-17).** The RT60 is still given, but a verdict is "Not confirmed yet" when (1) no low pitch
>   (500 Hz or below) could be measured and the average is not above the target: a weak laptop speaker can miss exactly the
>   pitches that ring longest, and a room that echoes then read 0.36 s instead of 1.30 s and "met" its target. One low pitch
>   in the average is enough for a plain verdict; "does not meet" stays firm. (2) The room size was changed after measuring
>   (`AM.derive.sizeChange`): measure again, or say it is the same room with its size corrected.
> - **"Acceptable" (2026-12-17).** Inside a range, a room up to the preferred value "Meets the target"; above it, up to the
>   upper limit, it is "Acceptable" (`verdict.near`). Only the word differs: the limits, the status and the amounts of
>   treatment are as before. Example: 0.40 s (0.32–0.48 s): 0.40 s meets it, 0.45 s is acceptable, 0.49 s does not meet it.
>   An upper limit alone has no preferred value, so no such step.
> - **What it costs.** A room that booms at one pitch can pass on its average. Some sources also set limits for each band
>   (DIN 18041, EBU Tech 3276, CEDIA/CTA-RP22). Those are no longer checked, and the details on screen and the report say so,
>   so a verdict is a guide, never the source's own check.
> - **Targets did not change**, only how a room is compared with them.
>
> Earlier: 2026-10-19, targets only from verified criteria (docs/TARGET-CRITERIA.md); 2026-10-16, two or more positions, per band
> the mean of the positions (docs/MULTI-POSITION.md); 2026-10-15, all measured bands instead of 500–2000 Hz.

The room's RT60 is the mean RT60 of the octave bands its target is set for, as far as they **were measured reliably**. It is
the one value used wherever the app means the room as a whole. Two other averages are kept with the record and not shown:
all six bands, 125–4000 Hz, and 500–2000 Hz. Every band keeps its own value under the technical details.

## Calculation (`js/services/rt60-average.js`)

    average = (sum of RT60 over the bands with a value) ÷ (how many there are)

`ofBands(result, set)` is the room's RT60: the bands its target is set for (`AM.derive.policy(project).primary`).
`ofPrediction(bands, over)` takes the predicted values over exactly the bands the measured average used (one shared
`combine`). Screens, calculations and the report read them through `AM.derive.summaryRT60(project)` (the CURRENT valid
measurement only) and `AM.derive.prediction(project)` (`measured`, `predicted`). `of(result)` (six bands) and `mid(result)`
(500, 1000, 2000 Hz) are for the record: `AM.derive.averageRT60` / `midAverageRT60`.

| Rule | How |
|---|---|
| Bands | Those the target is set for: 250 Hz–2 kHz (DIN 18041, NBC 2016), 250 Hz–4 kHz (homes, home theatres, control rooms), 500 Hz–2 kHz (hotel rooms, a target the user enters), or the workbook's "Checked On" |
| A band without a value | Left out and named in the details: "3 of 4 bands (250 Hz not measured)" (`describe`); nothing put in its place |
| Fewer than three of the target's own bands, but at least three of all six | Every good band is counted (`added`), and the details name the bands used |
| Too few bands | Fewer than three good bands (`MIN_BANDS`): no average, with the reason and "Measure again"; the room is not assessed, and no single band (1000 Hz included) is used instead |
| A band counts | `rt60` a finite number above 0, with its calculation path (T30 or T20), quality not Insufficient or Not measured. Its own RT60 is used; its T20 or T30 is never taken in its place |
| Predicted | Over the same bands as the measured average, each of which must have a prediction (none where a product has no tested α there, or the covered finishes do not fit the room) |
| Precision | The band values as stored (measured to 1 ms, predicted unrounded); averages kept unrounded and rounded only for display |
| One measurement | Only the result it is given; superseded measurements, later invalid takes and other projects never enter it |
| Traceable | Under Show the technical details: the calculation, e.g. (0.580 + 0.600 + 0.450 + 0.560) ÷ 4 = 0.548 s, and the bands left out |

**History.** Until app version 2026.10.15 the headline was the 500–2000 Hz mean. On 2026-10-15 it became all six bands
with every band required, and then, the same day, after testing a real room where a device lost 125 Hz, the
bands that have a value, with the 500–2000 Hz average shown beside it.

**Trade-off.** An average over the bands that were measured can change with a device's band coverage: a small speaker that
loses a low band (which usually rings longest) can read lower than one that keeps it in the same room. The verdict stays
plain; Reliability then says "Fair" with the band left out, and the details show the bands used.

## What uses it

| Where | What |
|---|---|
| Measure (Current measurement), Results headline, Processing and Results summaries, top bar ("Measured avg"), Home, Measurement History | The measured average |
| Acoustic Assessment (`AM.derive.assessment`) | The average against the target: `rt`, `diff`, `status`, and nothing else decides; without it `available: false` and the reason |
| Treatment needed (`treatmentRequired`, `noTreatment`) | The average's status |
| Absorption needed (`absorptionGap`) | Sabine's equivalent absorption for the average: 0.161·V ÷ target − 0.161·V ÷ average; the plan's share is the same for its predicted average |
| Amount for the target (`treatmentForTarget` → `prediction.areaForAverage`) | The area at which the predicted average reaches the preferred target: the prediction's own model, solved by bisection |
| Prediction (`AM.derive.prediction`) | `predicted` = the mean of the predicted bands, over the same bands as the measured average; `measured` = the measured average; each item's `alonePredicted` |
| Predicted Result, Treatment plan, top bar ("Predicted"), Final Result | Measured, predicted and target as averages |
| PDF report | Key figures (average, target compared with it, assessment of the average, predicted average), the Measurement and Assessment sections, the predicted outcome, the summary |
| Report form database row (kept as before, not the number on screen) | `measured_rt60_avg_s` (the average over all six bands, as far as measured; before 2026.10.15 the 500–2000 Hz mean, told apart by `app_version`), `predicted_rt60_avg_s` (the predicted average, added in 2026.10.15) |

## What stays at 1000 Hz, and why

| Where | Why it is band-specific |
|---|---|
| The Processing "Calculation path at 1000 Hz" | The reference band. A take itself is valid with at least 3 good bands, 1000 Hz or not |
| The headline row of a result and of a prediction (`headline`), `measured_rt60_s`, `predicted_rt60_s`, `measurement_method` | That band's own data, under its own name; never relabelled as the average |
| Quality and confidence "at 1000 Hz" | Given per band; 1000 Hz is the band they are reported at |
| α and added absorption at 1000 Hz in the Treatment plan, the product chart's label, the covered finish's α | Product data at one band, labelled; every band is in the frequency table |
| The Sabine calculation written out at 1000 Hz (Predicted Result, PDF) | An example of the per-band calculation, followed by the average |
| Takes table: RT60, usable decay, T20 / T30 and r² at 1000 Hz, and the spread between sweep levels | A repeatability check of the measurement at its reference band |

## Tests

`tests/rt60-average.html` (67 checks), `tests/calculations.html` (the amount for the average worked out by hand),
`tests/validation.html`, `tests/audio-config.html` A4 and A5, `tests/rt60-responsiveness.html`, and
`tests/report_submission_test.py` for the database columns. See README, Testing.
