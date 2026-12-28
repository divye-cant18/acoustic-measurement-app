/* Step 9 · Predicted Result — measured condition + the whole treatment plan = predicted condition, compared with the
   target. Predicted values come only from AM.services.prediction (AM.derive.prediction) and are always styled apart from
   measured ones. The predicted verdict is the measured room's own rule: the average decides, and nothing else. The
   screen leads with that verdict in plain words (now, after treatment, target) and the amount to try. Under the technical
   details: the room's absorption at 1000 Hz as one bar (what is already there and what the products add), the
   calculation written out, the assumptions and limits, and the pitches the average is made of. */
import type { ReactNode } from 'react';
import { acoustics, D, EVAL, fmt, TGT } from '../lib';
import type { Ctx } from '../am';
import { SizeChangeNote } from '../ui/blocks';
import { AmountSlider, Btn, Card, CoverageWarning, Details, Icon, Note, Pill, RtScale, StatusPill, TableWrap, TechH } from '../ui/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
// A stored input as it is used: up to three decimals, no trailing zeros (0.706, 2.977, 180).
const stored = (x: number) => String(+x.toFixed(3));
// What the prediction says in one sentence. measuredStatus: the room's own verdict before treatment.
function sentence(pred: any, t: any, st: string, area: number, measuredStatus: string): string {
  if (!area) return 'No treatment area yet, so the prediction equals the measured value.';
  const gain = `Shortens the average RT60 by ${fmt.s(pred.measured - pred.predicted)}`, v = pred.verdict;
  if (v && v.near) return `${gain}: ${EVAL.nearText(t)}.`;
  if (st === 'within' || !v) return `${gain}, ${st === 'within' ? 'within the target' : 'with no verdict (the target is not complete)'}.`;
  const less = st !== 'below' ? '' : measuredStatus === 'below' ? ' The room was already below the target range before treatment: adding absorption makes it drier still, so no treatment is recommended.' : ' Less treatment would do.';
  return `${gain}, but not yet within the target: ${EVAL.outside(v, t, true)}.${less}`;
}

/* The room's absorption at one band as a single bar: what is already in the room (from its measured RT60) and what the
   products add, with the RT60 before and after. More absorption, shorter RT60. */
function AbsorptionBar({ f, existing, added, total, now, after, what }: { f: number; existing: number; added: number; total: number; now: number; after: number; what: string }) {
  const add = Math.max(0, added), whole = existing + add || 1, pct = (x: number) => `${(x / whole * 100).toFixed(2)}%`;
  return (
    <div className="ab">
      <span className="ab-k">{`Absorption at ${fmt.hz(f)}`}</span>
      <div className="ab-row">
        <div className="ab-bar" role="img" aria-label={`${fmt.m2(existing)} already in the room${add > 0 ? `, ${fmt.m2(add)} added by the ${what}` : ''}, ${fmt.m2(total)} in all`}>
          <span className="ab-base" style={{ width: pct(existing) }}><span>{`Already in the room · ${fmt.m2(existing)}`}</span></span>
          {add > 0 ? <span className="ab-add" style={{ width: `max(8px, ${pct(add)})` }} /> : null}
        </div>
        <b className="ab-tot">{`= ${fmt.m2(total)}`}</b>
      </div>
      <div className="ab-row"><span className="ab-add-k">{add > 0 ? `+${fmt.m2(add)} ${what}` : `The ${what} add no absorption at ${fmt.hz(f)}: they absorb no more than the surface they cover.`}</span><span /></div>
      <p className="ab-rt">{`RT60 at ${fmt.hz(f)}: ${fmt.s(now)} now → ${fmt.s(after)} after`}</p>
    </div>
  );
}

export function PredictionScreen({ ctx }: { ctx: Ctx }) {
  const p = ctx.project, pred = D.prediction(p) as any, a = D.assessment(p) as any, g = D.geometry(p);
  if (a && !a.available) return <Note tone="warn" icon="alert"><b>No prediction without the room's average RT60.</b>{` ${a.reason || ''}`}</Note>;
  if (a && !pred && D.noTreatment(p)) {
    // No treatment chosen because the room does not need it: nothing to model, the measured room stands.
    return (
      <Card icon="target" title="Average RT60 and target" right={a.verdict.near ? <Pill tone="fair" text="Acceptable" icon="check" /> : a.verdict.confirmed ? <StatusPill status={a.status} /> : <Pill tone="warn" text="Not confirmed yet" icon="alert" />}>
        <RtScale target={a.target} measured={a.rt} />
        <p className="lead">{`No treatment was selected, so there is nothing to predict. The room's average RT60 is ${fmt.s(a.rt)}, ${!a.verdict.confirmed ? `but this is not confirmed yet. ${a.verdict.open.text}. ${a.verdict.open.fix.replace(/\.$/, '')}` : a.verdict.near ? EVAL.nearText(a.target) : a.status === 'within' ? 'within the target' : a.verdict.dry ? `under the limit, but below ${fmt.s(a.verdict.dry.level)}, so the room is too dry` : 'below the target range'}.`}</p>
      </Card>
    );
  }
  if (!pred || !a || !g) return <Note tone="warn">{D.predictionMissing(p) || 'Prediction needs a valid measurement and a selected product configuration.'}</Note>;
  const h = pred.headline, t = a.target, items: any[] = pred.items, multi = items.length > 1;
  const st = pred.predictedStatus || acoustics.classify(pred.predicted, t), v = pred.verdict, area = pred.plan.areaM2;
  // The "reach the target" suggestion is for the product being edited, given what the others add.
  const sel = items.find(i => i.id === ((D.treatmentSelection(p) || {}) as any).id) || items[items.length - 1];
  const goal = D.treatmentForTarget(p, sel), appAmt = D.autoAmount(p, sel) as any;
  const k = h.items, V = g.V;
  // Where Room Setup says what finish an item covers, its own absorption is replaced: area × (α − finish α).
  const addedRows: [string, string, ReactNode, string?][] = items.map((it, i) => {
    const label = multi ? `Added by #${it.no} ${it.product.name}` : 'Added absorption', sym = multi ? `ΔA${it.no}` : 'ΔA', x = k[i];
    // Inputs as stored (finish α to 0.001, areas to 0.001 m²), so each line adds up as printed, as in the PDF report.
    // The covered finish: from Room Setup, or (not set there) the room's own mean α at this band.
    // A product on a ceiling that is mostly covered counts at less than its tested α (prediction.js): shown as the α it works at.
    const sub = !x.hung && (x.coveredKnown || x.coveredEstimated), a = x.reduced ? 'working α' : 'α', av = x.reduced ? stored(x.workingAlpha) : x.alpha.toFixed(2), factor = !sub ? a : x.coveredKnown ? `(${a} − finish α)` : `(${a} − room mean α)`, fv = sub ? `(${av} − ${stored(x.coveredAlpha)})` : av;
    return it.mode === 'units'
      ? [label, `${sym} = panels × panel area × ${factor}(${h.f} Hz)`, <>{`${it.quantity} × ${it.size.areaM2.toFixed(3)} × ${fv} = `}<b>{fmt.m2(x.addedA)}</b></>]
      : [label, `${sym} = treatment area × ${factor}(${h.f} Hz)`, <>{`${stored(it.areaM2)} × ${fv} = `}<b>{fmt.m2(x.addedA)}</b></>];
  });
  const calcRows: ([string, string, ReactNode, string?] | null)[] = [
    ['Room volume', 'V', <b>{fmt.m3(V)}</b>],
    ['Existing absorption', 'A₀ = 0.161 × V ÷ measured RT60', <>{`0.161 × ${stored(V)} ÷ ${stored(h.measured)} = `}<b>{fmt.m2(h.existingA)}</b></>],
    ...items.map((it, i): [string, string, ReactNode] | null => (k[i].reduced ? [multi ? `Working α of #${it.no}` : 'Working α', 'tested α × share it counts for on a mostly covered ceiling', <>{`${k[i].alpha.toFixed(2)} × ${(k[i].workingAlpha / k[i].alpha).toFixed(3)} = `}<b>{stored(k[i].workingAlpha)}</b></>] : null)),
    ...addedRows,
    multi ? ['Added, all products', `ΔA = ${items.map(it => `ΔA${it.no}`).join(' + ')}`, <b>{fmt.m2(h.addedA)}</b>] : null,
    ['Total absorption', 'A = A₀ + ΔA', <b>{fmt.m2(h.totalA)}</b>],
    [`Predicted RT60 at ${fmt.hz(h.f)}`, 'RT60 = 0.161 × V ÷ A', <>{`0.161 × ${stored(V)} ÷ ${h.totalA.toFixed(1)} = `}<b>{fmt.s(h.predicted)}</b></>],
    ['Predicted average', 'the same in each band of the average, then their mean', <>{`(${pred.average.included.map((b: any) => b.rt60.toFixed(3)).join(' + ')}) ÷ ${pred.average.n} = `}<b>{fmt.s(pred.predicted)}</b></>, 'is-result'],
  ];
  const inMean: number[] = pred.average.included.map((b: any) => b.f);
  const unknownCover = items.filter((_it, i) => !k[i].coveredKnown);

  // The verdict in plain words: what the plan does, and the one thing to try next.
  // open: within the target but the low pitches were never measured, or the room size was changed after measuring
  // (AM.services.evaluation): not a firm result.
  const open = area && v && v.open && (st === 'within' || v.open.kind === 'size') ? v.open : null;
  const [tone, icon, word] = !area ? ['warn', 'minus', 'No treatment yet']
    : open ? ['warn', 'alert', 'Not confirmed yet']
    : v && v.near ? ['fair', 'check', 'Acceptable']
    : st === 'within' ? ['good', 'check', 'Meets the target']
      : st === 'above' ? ['critical', 'arrowUp', 'Still above the target']
        : ['warn', 'arrowDn', v && v.dry ? 'Too dry' : 'Drier than the target'];
  const plan = fmt.list(items.filter(it => (it.mode === 'units' ? it.quantity > 0 : it.areaM2 > 0)).map(it => (it.mode === 'units' ? `${it.quantity} × ${it.product.name}` : `${fmt.m2(it.areaM2)} of ${it.product.name}`)));
  const say = !area ? 'No treatment area yet, so the estimate equals the measured room.'
    : `With ${plan}, the room's RT60 should go from ${fmt.s(pred.measured)} to about ${fmt.s(pred.predicted)}. ${v && v.near ? `That is ${EVAL.nearText(t)}.` : st === 'within' ? `That is within the target${t.min == null ? '' : ' range'}.`
      : !v ? 'The target is not complete, so there is no verdict yet.' : v.dry ? `That is below ${fmt.s(v.dry.level)}: the room would feel lifeless.` : st === 'above' ? `That is still above the ${fmt.s(t.max)} limit.` : 'That is below the target range.'}`;
  // How closely it passes: a limit met by next to nothing is said, with both numbers (AM.derive.headroom).
  const room = area && st === 'within' ? D.headroom(p) : null, digits = room && Math.abs(room.by) < 0.01 ? 3 : 2;
  const tip: string | null = open ? `${open.text}. ${open.why} ${open.fix}` : room && room.tight ? `It only just passes: the average would be ${room.value.toFixed(digits)} s, and the limit is ${room.max.toFixed(digits)} s. A real room can differ by more than that.`
    : !area || st === 'within' ? null
    : st === 'below' ? (a.status === 'below' ? 'The room was already drier than the target before treatment, so no treatment is recommended.' : 'Less treatment would do: move the bar below to the left.')
      // Promised only when the app's own amount (its plan: within the free surface, whole panels) does meet it.
      : goal && !D.isAutoAmount(p, sel) && appAmt && appAmt.meets ? "The app's amount reaches the target: press “Go back to the app's amount” below."
        : goal && goal.meets === false ? `No whole number of ${sel.product.name} panels lands inside the target range. Choose another panel size or product.`
          : goal && appAmt && !appAmt.meets && appAmt.capped ? `Meeting the target needs more ${sel.product.name} than the free surface where it goes allows. Place it on a larger surface, or add another product.`
            : !goal ? `No amount of ${sel.product.name} alone reaches the target. Combine it with another product, or choose another mounting.`
              : 'Use more of it, add a second product, or choose another mounting.';

  return (
    <>
      <SizeChangeNote p={p} />
      <section className={`card av-hero is-stack is-${tone}`} aria-label="Predicted result">
        <div className="av-main">
          <span className="av-ic" aria-hidden="true"><Icon name={icon} size={28} sw={2.4} /></span>
          <div className="av-words">
            <span className="av-k">After treatment</span><b className="av-verdict">{word}</b>
            <p className="av-say">{say}</p>
            {tip ? <p className="av-next">{tip}</p> : null}
          </div>
        </div>
        <div className="av-figs is-three">
          <div className="av-fig is-room"><span className="av-k">Now</span><span className="av-n">{pred.measured.toFixed(2)}<small>s</small></span><span className="av-sub">measured average</span></div>
          <div className="av-fig is-pred" data-watch="pred-headline"><span className="av-k">After</span><span className="stat-v av-n">{pred.predicted.toFixed(2)}<small>s</small></span><span className="av-sub">estimated average</span></div>
          <div className="av-fig"><span className="av-k">Target</span><span className="av-n">{t.preferred != null ? <>{t.preferred.toFixed(2)}<small>s</small></> : <>{`≤ ${t.max.toFixed(2)}`}<small>s</small></>}</span><span className="av-sub">{t.preferred != null ? `allowed ${TGT.rangeText(t)}` : 'upper limit'}</span></div>
          <div className="av-scale"><RtScale target={t} measured={pred.measured} predicted={pred.predicted} arrow /></div>
        </div>
      </section>

      <Card icon="sliders" title="Try more or less" sub="Move the bar and the result above changes with it, and so does the plan.">
        {items.map(it => (
          <div className="amount-item" key={it.id}>
            <div className="selected-product"><b>{`${multi ? `#${it.no} ` : ''}${it.product.name}`}</b><span>{it.configuration.label}</span></div>
            <AmountSlider p={p} sel={it} keyName="pred" />
            {D.isAutoAmount(p, it) ? null : <div><Btn action="useAutoAmount" value={it.id} size="sm" cls="btn-wrap">Go back to the app's amount</Btn></div>}
          </div>
        ))}
        <CoverageWarning cov={D.coverage(p)} />
      </Card>

      <section className="card pv-tech" aria-label="Technical details">
        <Details id="pred-tech" summary="Show the technical details: the calculation and the pitches">
          <AbsorptionBar f={h.f} existing={h.existingA} added={h.addedA} total={h.totalA} now={h.measured} after={h.predicted} what={multi ? 'products' : items[0] && items[0].mode === 'units' ? 'panels' : 'treatment'} />
          <Details id="pred-calc" summary="Show the calculation">
            <TechH title="How this is calculated" note={`Sabine's formula, starting from the measured room, written out at ${fmt.hz(h.f)}; every band is calculated the same way.`} />
            <div className="calc">
              {calcRows.filter((r): r is [string, string, ReactNode, string?] => !!r).map(([key, f, val, cls], i) => (
                <div className={`calc-r ${cls || ''}`} key={i}><span className="calc-k">{key}</span><span className="calc-f">{f}</span><span className="calc-v">{val}</span></div>
              ))}
            </div>
          </Details>
          <Details id="pred-limits" summary="Assumptions and limits">
            {(pred.checks || []).map((c: any, i: number) => <p className="small muted" key={i}>{c.text}</p>)}
            <p className="small muted">{`A₀ is the room's equivalent absorption from the measured RT60 (the relation ISO 354 uses): furniture, people and air included. α is the octave-band value of ${items.map(it => `${multi ? `#${it.no} ` : ''}${it.configuration.label} (certificate ${it.configuration.test.certificate || '—'})`).join(', ')}: the mean of the three tested one-third-octave values in each octave, at most 1.00. The finish α is that of the surface each product covers, from Room Setup.${unknownCover.length ? ` For ${unknownCover.map(it => `${multi ? `#${it.no} ` : ''}${it.product.name}`).join(', ')} the covered finish is not set, so it is taken to absorb as much as the room does on average (its measured absorption ÷ its surface, at each band).` : ''} The model assumes an even (diffuse) sound field and that the measured RT60 represents the room; of the panels' placement only a mostly covered ceiling is allowed for, and edge effects are not, so treat the result as an estimate.`}</p>
          </Details>
          <Details id="pred-numbers" summary="Show the numbers">
            <p className="small">{`${sentence(pred, t, st, area, a.status)} Only the average is compared with the target.`}</p>
            <TableWrap>
              <table className="tbl">
                <thead><tr><th>Band</th><th className="r">Measured</th><th className="r">Predicted</th><th className="r">Change</th><th>In the average</th></tr></thead>
                <tbody>
                  {pred.bands.map((b: any) => (
                    <tr key={b.f}>
                      <td>{fmt.hz(b.f)}</td><td className="r">{fmt.s(b.measured)}</td><td className="r">{fmt.s(b.predicted)}</td><td className="r">{b.predicted != null ? fmt.signedS(b.predicted - b.measured) : '—'}</td>
                      <td>{inMean.includes(b.f) ? 'Yes' : <span className="small muted">{b.measured == null ? 'Not measured reliably' : b.missingAlpha ? 'No tested α at this band' : b.coveredExceedsMeasured ? 'Finish values do not fit the room here' : 'No'}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </Details>
        </Details>
      </section>
    </>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
