# How the panels are worked out, and what they were checked against

28 December 2026. Code: `js/services/prediction.js` (the model), `js/core/derive.js` (`predictionInput`, `ceilingOf`, the amounts).
Tests: `tests/panel-prediction.html`.

## The question

Does Measure ask for too many panels, because it uses Sabine's formula and not Eyring's? **No.** In rooms measured before and
after treatment, the real reverberation time was about as long as Sabine said, or longer. Eyring always gives a shorter time than
Sabine, so it would have recommended too few panels. The real fault was the other way round, and only in one case: a ceiling
that is mostly covered.

## How it works

1. **Measured RT60** per octave band, over the measuring positions. It is never changed by anything below.
2. **What the room absorbs now**: A0 = 0.161 · V ÷ measured RT60. Furniture, walls, floor, ceiling, people and air are all in it,
   because they were in the room when it was measured. They are not added again.
3. **What the panels add**, per band: area × (α that counts − α of the finish they cover).
   - α is the product's own test in the mounting chosen (direct, air gap, infill), octave by octave. NRC is not used.
   - The finish comes from Room Setup; not set there, the room's own mean α is used, and the page says so.
   - A cloud hangs below the ceiling and covers nothing.
   - On the walls the tested α counts in full.
   - On the ceiling it counts in full until the panels together give what a ceiling lined all over gives (below). More on the ceiling adds
     nothing. For α 0.9 that is at half the ceiling, for 0.8 at 55 %, for 0.5 at 70 %; α up to 0.2 is never reduced.
4. **Predicted RT60** = 0.161 · V ÷ (A0 + added), per band; the average over the target's bands is compared with the target.
5. **The amount** is the least whole number of panels whose predicted average meets the target, with a margin of 5 % (or 2.5 %) under the limit
   where that costs little more, within the free surface. Every amount, ranking and prediction uses the same function.

## What was wrong and what changed

| Found | Changed |
|---|---|
| A mostly covered ceiling was predicted far too quiet: up to 45 % short in simulated furnished rooms, 27 % in a real office | The ceiling's added absorption stops at the published value for a lined surface; the page says so and advises wall panels |
| The page said a very absorbent room would end up quieter than predicted. Real rooms show the opposite | Text corrected |
| Hanging clouds had the ceiling's absorption taken off, though they do not cover it | Clouds count in full, as in Estimate |
| What a product covers was put together in four places | One function (`predictionInput`) for all of them |

Not found: furniture counted twice, NRC used in place of α, a wrong amount for the prediction shown.

## Why these numbers

- **The value for a fully lined surface** is published: α ≤ 0.2 as tested; to 1.0: −0.338 α² + 0.734 α + 0.0651 (Acta Acustica 2023, 7,
  31, equation 3; rooms under 300 m³ and 4 m high). It rests on 16 rooms measured before and after, and was checked by its authors on
  eight more. Those rooms rang 1.13 to 1.84 times as long as Sabine said, 1.5 times on average.
- **No number is the app's own.** A first version started the reduction at 60 % of the ceiling, a value fitted to simulations. Checked
  on seven real rooms it was off by 20 % on average, this one by 16 % (Sabine 32 %), so the fitted value was dropped.
- **It never falls**, so more panels never make the prediction worse.
- Applying the published value to any share of the ceiling, however small, fitted these seven rooms a little better still (12 %), but
  they are all lined ones. In the simulated rooms, small shares worked in full and it was 27 % off, so it was not used.

## Checked against rooms measured before and after

Errors of the predicted average, 250 Hz to 2 kHz, starting from the measured "before".

| Room | Real | App now | Sabine | Eyring |
|---|---|---|---|---|
| Meeting room 64 m³, whole ceiling (1) | 0.46 s | +24 % | −8 % | −20 % |
| Office 176 m³, 94 % of ceiling (1) | 0.71 s | −3 % | −27 % | −36 % |
| Classroom 150 m³, acoustic ceiling, 8.6 m² on walls (2) | 0.61 s | +8 % | +8 % | +4 % |
| Bare classroom 150 m³, whole ceiling (2) | 1.25 s | −44 % | −68 % | −73 % |

Three more classrooms with the whole ceiling lined (3, Table 3; 500 Hz to 2 kHz): 165 m³ +8 %, 120 m³ −2 %, 210 m³ −2 %, where Sabine is 19 to
33 % short. The authors used them to check their value; they are not among the 16 it was fitted to.

A classroom with 60 % of its floor covered (3, C1), worked out alike: −25 %, Sabine −38 %.

**Simulated validation** (ray tracing, set on four rooms measured by others): 52 placements in four furnished rooms.

| | Typical error | Mean | Worst |
|---|---|---|---|
| Sabine alone | 15 % | −8 % | −47 % |
| With the ceiling rule | 15 % | +10 % | +42 % |

The recommendation itself, for ten furnished rooms (meeting room to café): the panels the app recommends, with their own tested α, were put
into the simulated rooms. All ten came out inside their target, 4 to 15 % shorter than predicted. Before the change the app also offered
"Ceiling only" as reaching the target where it does not: classroom, 51 m², promised 0.62 s, simulated 0.96 s; meeting room, 24 m²,
promised 0.52 s, simulated 0.66 s. It now says these do not reach the target. The amounts of the marked recommendation (walls and
ceiling) change little: 205 m² for the ten rooms before, 214 m² now.

In the simulated rooms the typical error is the same with and without the rule, but its sign changes: Sabine promised results the room
did not reach (47 % at worst), the rule asks for somewhat too much on a full ceiling, most of all in rooms under 50 m³. Real rooms
decided.

## The Estimate app

Not changed. It uses Arau-Puchades, which already works with each pair of surfaces, and it has no measurement to start from. On the same
simulated placements its typical error was 20 %, and 23 % with this rule added.

## Limits

- An unfurnished room with bare parallel walls and an absorbing ceiling rings far longer than any of these formulas says. Measure rooms with
  their furniture in place.
- In several real cases wall panels opposite bare walls did more than their tested value. The app does not promise that.
- The figures of (1) and (2) were read from published graphs, to about 0.02 s, and the areas of (1) worked out from the percentages given.
- Baffles, screens and panels standing free in the room are not modelled separately. A single wall lined all over keeps its tested α.
- No room of ours has been measured before and after yet. One or two would test the ceiling rule and the whole chain, including the ARAI test values.

## Sources

1. Cucharero, Hänninen, Makkonen, Lokki, *Frontiers in Built Environment* 7:665332, 2021, Table 3, Figures 1 and 4.
2. Arvidsson, Nilsson, Bard Hagberg, Karlsson, *Acoustics* 2020, 2(3), 27, Figures 4, 9 and 11.
3. *Acta Acustica* 2023, 7, 31, https://doi.org/10.1051/aacus/2023025, Tables 1 to 3, equation 3.
