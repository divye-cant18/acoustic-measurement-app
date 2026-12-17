/* Step 7 · Acoustic Assessment — how does the measured room compare with the target? The room's AVERAGE RT60 decides and
   nothing else (AM.derive.assessment, AM.services.evaluation): the average within the target passes the room, whatever a
   single pitch does. The screen gives the verdict in words, the room's RT60 beside its target, the difference, and how
   firm the measurement is. Folded under the technical details: how it is judged, and the measured pitches the average
   is made of, as information only. */
import type { ReactNode } from 'react';
import { D, EVAL, fmt, TGT } from '../lib';
import type { Assessment, Ctx, PrimaryAction } from '../am';
import { SizeChangeNote } from '../ui/blocks';
import { Details, Icon, Note, RtScale, TableWrap, TechH } from '../ui/kit';

const VERDICT: Record<string, [string, string, string]> = { within: ['good', 'Meets the target', 'check'], above: ['critical', 'Does not meet the target', 'arrowUp'], below: ['warn', 'Drier than the target', 'arrowDn'] };

// Inside the range, above its preferred value (AM.services.evaluation, near).
const NEAR: [string, string, string] = ['good', 'Acceptable', 'check'];
const UNCONFIRMED: [string, string, string] = ['warn', 'Not confirmed yet', 'alert'];

// One sentence the sales person can say about the room, from the average's verdict.
function advice(a: Assessment): string {
  // The low pitches are missing from the average: the number stands, a pass does not (AM.services.evaluation).
  if (a.verdict.open) return `${a.verdict.open.text}. ${a.verdict.open.why}`;
  // Under the limit, but under the app's own "too dry" level as well: never a plain pass.
  if (a.verdict.dry && a.status === 'below') return 'The room is so dry that it feels lifeless, and talking in it is tiring. Adding absorption would make it worse.';
  if (a.status === 'above') return 'Sound lingers longer than it should in this kind of room. Sound-absorbing treatment will help.';
  if (a.status === 'below') return 'The room is drier than the goal, so it can sound dull. Adding absorption would make it drier still.';
  if (a.verdict.near) return `The room is fine to use. Its RT60 is ${EVAL.nearText(a.target)}.`;
  return 'Sound fades as it should in this kind of room.';
}

/* The room's RT60 minus the target (its preferred value, or the limit of an upper-limit target). From the values as
   shown, so the three figures add up. */
const shown = (x: number) => Math.round(Number(x.toFixed(2)) * 100);
const diffText = (rt: number, to: number) => { const d = shown(rt) - shown(to); return `${d > 0 ? '+' : d < 0 ? '−' : ''}${(Math.abs(d) / 100).toFixed(2)}`; };
const diffSub = (a: Assessment) => {
  const t = a.target, rt = a.rt as number, by = (x: number, y: number) => fmt.s((shown(x) - shown(y)) / 100);
  if (t.preferred == null) return a.status === 'above' ? 'over the limit' : 'under the limit';
  return `from the target · ${a.status === 'above' ? `${by(rt, t.max) === fmt.s(0) ? 'at the edge of' : `${by(rt, t.max)} above`} the range` : a.status === 'below' && t.min != null ? `${by(t.min, rt) === fmt.s(0) ? 'at the edge of' : `${by(t.min, rt)} below`} the range` : a.verdict.near ? 'inside the allowed range' : 'within the range'}`;
};

export function AssessmentScreen({ ctx }: { ctx: Ctx }) {
  const a = D.assessment(ctx.project);
  if (!a) return <Note tone="warn">Assessment needs a target and a valid measurement.</Note>;
  const t = a.target, pol = a.policy, v = a.verdict, ex = a.explanation, ok = a.available && a.rt != null;
  const open = ok ? v.open : null, vd = open ? UNCONFIRMED : ok && v.near ? NEAR : ok && a.status ? VERDICT[a.status] : null, tooDry = a.status === 'below' && !open ? v.dry : null;
  const verdictWord = tooDry ? 'Too dry' : vd ? vd[1] : 'Not assessed';
  const next: ReactNode = !ok ? null
    : open ? <><b>What to do.</b>{` ${open.fix}`}</>
    : a.status === 'above' ? <><b>Treatment needed.</b>{` The next step works out how much the room needs to reach ${t.preferred != null ? fmt.s(t.preferred) : `the ${fmt.s(t.max)} limit`}.`}</>
      : v.near ? <><b>Treatment is optional.</b>{` A little more absorption would bring it to ${fmt.s(t.preferred)}.`}</>
      : a.status === 'within' ? <><b>Meets the target.</b> Treatment is optional.</>
        : tooDry ? <><b>{`Under the ${fmt.s(t.max)} limit, but below ${fmt.s(tooDry.level)}.`}</b> That level is the app's own check: the target's source gives no lower limit. Treatment is not recommended.</>
          : <><b>Drier than the target.</b> Adding absorption would move it further away, so treatment is not recommended.</>;
  const where = `${a.positions.valid} position${a.positions.valid > 1 ? 's' : ''}`;
  return (
    <>
      <SizeChangeNote p={ctx.project} />
      {a.provisional && (!a.positions.complete || !a.sizeChange) ? <Note tone="warn" icon="pin"><b>{!a.positions.complete ? `Provisional: measured at ${a.positions.valid} of the ${a.positions.required} positions needed.` : `Provisional: fewer than 3 pitches were measured at ${a.positions.required} positions.`}</b> Measure another position in Acoustic Measurement to complete the result.</Note> : null}

      {/* The verdict, in words, with the room's RT60 beside its target. */}
      <section className={`card av-hero is-${vd ? vd[0] : 'warn'}`} aria-label="Verdict">
        <div className="av-main">
          <span className="av-ic" aria-hidden="true"><Icon name={vd ? vd[2] : 'alert'} size={28} sw={2.4} /></span>
          <div className="av-words">
            <span className="av-k">Verdict</span><b className="av-verdict">{verdictWord}</b>
            <p className="av-say">{ok ? advice(a) : `The room cannot be assessed. ${a.reason || ''} Measure again in Acoustic Measurement: a quieter room, or a higher sweep level, can give the missing pitches.`}</p>
            {next ? <p className="av-next">{next}</p> : null}
            {ok && TGT.verdictNote(t) ? <p className="av-din">{TGT.verdictNote(t)}</p> : null}
          </div>
        </div>
        <div className="av-figs">
          <div className="av-fig is-room"><span className="av-k">RT60 of the room</span><span className="av-n">{ok ? <>{(a.rt as number).toFixed(2)}<small>s</small></> : '—'}</span><span className="av-sub">average</span></div>
          <div className="av-fig is-target"><span className="av-k">Target</span><span className="av-n">{t.preferred != null ? <>{t.preferred.toFixed(2)}<small>s</small></> : <>{`≤ ${t.max.toFixed(2)}`}<small>s</small></>}</span><span className="av-sub">{t.preferred != null ? `allowed ${TGT.rangeText(t)}` : 'upper limit'}</span></div>
          {ok ? <div className="av-fig" data-watch="assessment-diff"><span className="av-k">Difference</span><span className="av-n">{diffText(a.rt as number, TGT.aim(t))}<small>s</small></span><span className="av-sub">{diffSub(a)}</span></div> : null}
          {a.reliability ? <div className={`av-fig is-rel is-${a.reliability.level}`} data-watch="assessment-reliability"><span className="av-k">Reliability</span><span className="av-n">{a.reliability.word}</span><span className="av-sub">{a.reliability.reason}</span></div> : null}
          {ok ? <div className="av-scale"><RtScale target={t} measured={a.rt} /></div> : null}
        </div>
      </section>

      <section className="card av-tech" aria-label="Technical details">
        <Details id="assessment-tech" summary="Show the technical details: how it is judged and the measured pitches">
          <TechH title="How it is judged" note={vd ? ex.headline : 'Not assessed'} />
          <p className="small">{ex.lines.join(' ')}</p>
          <p className="small muted">{`${pol.basis}${pol.custom && pol.criterion ? " The target was adjusted by hand; the average is still taken over the same pitches." : ''}`}</p>
          <TechH title="What the average is made of" note={`The measured pitches, over ${where}. Only their average is compared with the target.`} />
          <TableWrap>
            <table className="tbl">
              <thead><tr><th>Band</th><th className="r">Measured</th><th>In the average</th><th className="r">Positions</th></tr></thead>
              <tbody>
                {a.bands.map(b => (
                  <tr className={b.inMean && b.rt != null ? 'is-ref' : undefined} key={b.f}>
                    <td>{fmt.hz(b.f)}</td><td className="r">{b.rt != null ? fmt.s(b.rt) : '—'}</td>
                    <td>{b.rt == null ? <span className="nr">{pol.primary.includes(b.f) ? 'Not measured, left out' : 'Not measured'}</span> : b.inMean ? 'Yes' : <span className="muted">No</span>}</td><td className="r">{`${b.n} of ${b.of}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          {ok ? <p className="small avg-calc">{`(${a.summary.included.map(b => b.rt60.toFixed(3)).join(' + ')}) ÷ ${a.summary.n} = ${(a.rt as number).toFixed(3)} s`}</p> : null}
        </Details>
      </section>
    </>
  );
}

export function assessmentPrimary(ctx: Ctx): PrimaryAction | null {
  const a = D.assessment(ctx.project);
  return a && a.available ? { label: a.status === 'above' ? 'Explore treatment' : 'Continue to Treatment', action: 'continue' } : null;
}
