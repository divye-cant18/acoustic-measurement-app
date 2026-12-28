/* Step 5 · Measurement Processing — is the recorded decay trustworthy, which calculation is valid, then RT60.
   AM.services.processing validates the latest take (js/stages/processing.js runs it and stores the outcome). Invalid data
   never becomes an RT60. Until at least two positions are measured the step leads to the next one. */
import type { ReactNode } from 'react';
import { am, D, DEMO, fmt, PROC, RA, stageModel, ui } from '../lib';
import type { Ctx, PrimaryAction, Project, Result } from '../am';
import { Btn, Card, Details, Icon, Note, NoteActions, NotReliable, Pill, Spin, TableWrap, TechH } from '../ui/kit';
import { AverageSummary } from '../ui/blocks';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface ProcessingModel { outcome(p: Project, rec: any): Result | null; job(): { i: number } | null }
const M = () => stageModel<ProcessingModel>('processing');
const PROC_CURVATURE = (): number => (am as any).analysis.CRITERIA.decay.curvature;

/* The reported value is T20 (ISO 3382-2's preferred range); where 45 dB of decay is usable, T30 is worked out as well,
   as a check that the decay is one straight line (curvature C = T30/T20 − 1). */
function Cascade({ band }: { band: any }) {
  // Ranges are counted from the start of the room's decay (below the device's direct sound, when that is strong).
  if (band.decayRangeDb == null) return <ol className="cascade"><li className="cq is-fail"><span className="cq-q">No usable decay</span><span className="cq-need">{band.reason || 'Not measured'}</span><span className="cq-a">Stop</span></li></ol>;
  // Sounds during the take (voices, knocks) count as background: the usable decay is what lies above them as well.
  const dist = band.disturbanceDb || 0, has = band.decayRangeDb - dist;
  // Rounded against the level it had to reach (processing.js short), so 34.6 dB never reads "has 35 dB … No".
  const hasText = (need: number) => (dist ? `has ${PROC.short(has, need)} dB (${Math.round(band.decayRangeDb)} dB less ${Math.round(dist)} dB of sounds during the take)` : `has ${PROC.short(has, need)} dB`);
  const yes = band.path === 'T20', enough = yes || band.t20 != null, C = band.curvature, lim = PROC_CURVATURE();
  const checkText = band.t30 == null ? 'Not available: the confidence stays medium'
    : `T30 ${fmt.s(band.t30)}, ${C == null ? '' : `${C > 0 ? '+' : C < 0 ? '−' : ''}${Math.abs(C)} % from T20: `}${C != null && Math.abs(C) <= lim ? 'the decay is one straight line' : 'the decay is curved (see the notes)'}`;
  return (
    <ol className="cascade">
      <li className={`cq ${enough ? 'is-yes' : 'is-no'}`}>
        <span className="cq-q">Enough decay for T20?</span><span className="cq-need">{`Needs ${PROC.REQUIRED.T20} dB, ${hasText(PROC.REQUIRED.T20)}`}</span><span className="cq-a">{enough ? 'Yes' : 'No'}</span>
        {yes ? <span className="cq-calc">{`RT60 = T20, fitted from 5 to 25 dB below the start of the room's decay, extrapolated to 60 dB: ${fmt.s(band.rt60)}${band.r2 != null ? ` (r² ${band.r2.toFixed(4)})` : ''}`}</span> : null}
      </li>
      {yes ? (
        <li className={`cq ${band.t30 != null ? 'is-yes' : 'is-skipped'}`}>
          <span className="cq-q">Enough decay for the T30 check?</span><span className="cq-need">{`Needs ${PROC.REQUIRED.T30} dB, ${hasText(PROC.REQUIRED.T30)}`}</span><span className="cq-a">{band.t30 != null ? 'Yes' : 'No'}</span>
          <span className="cq-calc">{checkText}</span>
        </li>
      ) : <li className="cq is-fail"><span className="cq-q">Measurement insufficient</span><span className="cq-need">{band.reason || 'Repeat or adjust the measurement'}</span><span className="cq-a">Stop</span></li>}
    </ol>
  );
}

const STATUS: Record<string, [string, string, string]> = { valid: ['good', 'Valid result', 'seal'], warning: ['warn', 'Valid, with warnings', 'alert'], invalid: ['critical', 'Not valid', 'x'] };

export function ProcessingScreen({ ctx }: { ctx: Ctx }) {
  const p = ctx.project, rec = p.measurement.recording as any, cur = D.measured(p) as any;
  if (!rec || rec.status !== 'captured') return <Note tone="warn">There is no recording to process. Go back to Acoustic Measurement.</Note>;
  const res = M().outcome(p, rec) as any, finished = !!res, job = M().job();
  const preview = res || PROC.evaluate(rec, { noise: p.setup.noise, over: D.policy(p).primary });
  const det: string[] = PROC.details(rec, preview);
  const [tone, text, ic] = finished ? STATUS[res.status] : ['acoustic', 'Processing', 'decay'];

  const steps = (PROC.STEPS as { id: string; label: string }[]).map((st, i) => {
    let state = finished ? 'done' : job ? (i < job.i ? 'done' : i === job.i ? 'running' : 'pending') : 'pending';
    if (finished && !res.valid) {
      if (st.id === 'path' || st.id === 'validate') state = 'failed';
      if (st.id === 'rt60') state = 'skipped';
    }
    const mark = state === 'done' ? <Icon name="check" size={13} sw={2.6} /> : state === 'running' ? <Spin /> : state === 'failed' ? <Icon name="x" size={13} sw={2.6} /> : state === 'skipped' ? '–' : null;
    const showDetail = state === 'done' || state === 'failed' || state === 'skipped';
    return <li className={`ps is-${state}`} key={st.id}><span className="ps-mark">{mark}</span><span className="ps-t">{st.label}</span>{showDetail ? <span className="ps-d">{det[i]}</span> : null}</li>;
  });

  // Where this take stands in the session: positions measured, and where to measure next.
  const s = D.positions(p), here = D.positionOf(rec), nx = s.next ? s.rows.find(r => r.id === s.next) : null;
  const noun = DEMO.DEVICE.noun;
  let session: ReactNode = null;
  if (finished) {
    if (res.valid && s.complete) {
      session = <Note tone="good" icon="seal"><b>{`${here} measured. The room is now measured at ${s.count} positions`}</b>{` (at least ${s.required} are needed). Its RT60 is the average over them.${nx ? ` You can add ${nx.id}, ${nx.name.toLowerCase()}, for a fuller picture: optional.` : ''}`}</Note>;
    } else if (res.valid && nx) {
      session = (
        <Note tone="info" icon="pin">
          <b>{`${here} measured: ${s.count} of ${s.required} positions.`}</b>{` Next: move the ${noun} to ${nx.id}, ${nx.name.toLowerCase()} (${nx.detail.toLowerCase()}), check the background there and measure.`}
          <NoteActions><Btn action="nextPosition" variant="primary" size="sm" icon="pin">{`Measure position ${nx.id}`}</Btn><Btn action="continue" size="sm">View results so far</Btn></NoteActions>
        </Note>
      );
    } else if (!res.valid) {
      const row = s.rows.find(r => r.id === here);
      session = <Note tone="warn"><b>{`Position ${here}: this take is not used.`}</b>{` ${row && row.result ? `The earlier valid take at ${here} is kept. ` : ''}Measure ${here} again, or move on to another position; a position without a valid take is not part of the room's values.`}</Note>;
    }
  }

  let after: ReactNode = null;
  if (finished) {
    const ref = res.bands.find((b: any) => b.f === res.referenceBand) || { f: res.referenceBand };
    const cell = (v: number | null) => (v != null ? fmt.s(v) : <span className="muted">—</span>);
    const notes: string[] = [...res.warnings, ...res.bands.flatMap((b: any) => (b.notes || []).map((n: string) => `${fmt.hz(b.f)}: ${n}`))];
    const curAvg = D.summaryRT60(p), own = RA.ofBands(res, D.policy(p).primary), good = res.bands.filter((b: any) => b.rt60 != null).length;
    const kept = cur && cur.recordingId !== rec.id ? ` The current measurement from ${fmt.when(cur.takenAt)} (average RT60 ${curAvg.available ? fmt.s(curAvg.value) : 'not available'}) stays in force.` : '';
    const reasons = res.bands.filter((b: any) => b.rt60 == null && b.reason);
    after = <>
      {!res.valid ? (
        res.meta.tooShort ? <Note tone="warn"><b>This room needs a longer take.</b>{` ${res.reason} The app has set it: press Measure again.${kept}`}
          <NoteActions><Btn action="repeat" variant="primary" size="sm" icon="refresh">Measure again</Btn></NoteActions></Note>
        : <Note tone="critical"><b>Unable to obtain a reliable RT60 measurement.</b>{` ${res.reason || ''} RT60 is not calculated from data that cannot support it.${kept}`}
          <NoteActions><Btn action="repeat" variant="primary" size="sm" icon="refresh">Measure again</Btn></NoteActions></Note>
      ) : null}
      {notes.length ? <Note tone="warn"><b>Warnings.</b><ul className="bullets">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul></Note> : null}
      <Card icon="sliders" title="Calculation method" right={<span className={ref.path ? 'method-pill' : 'method-pill is-none'}>{ref.path || 'None'}</span>}
        sub={ref.path ? `Used to work out RT60 for this take (at ${fmt.hz(ref.f)}, the reference band).` : `No RT60 at ${fmt.hz(ref.f)}: ${ref.reason || 'there was not enough sound above the background noise.'}${res.valid ? ' The other bands give the result.' : ''}`} />
      <Card icon="bars" title="RT60 of this take" sub={`One number: the average of the pitches that were measured well. At least ${RA.MIN_BANDS} are needed.`}>
        <RingSummary res={res} avg={own} good={good} />
        <Details id="proc-bands-tech" summary="Show the technical details: each pitch and how it was calculated">
        <TechH title="How long each pitch rings" note="This take, from low sounds to high. Only their average is used for the result." />
        <RingRows res={res} />
        <TechH title={`Calculation path at ${fmt.hz(ref.f)}`} note={`The reference band. The measurement is valid when at least ${RA.MIN_BANDS} of the ${res.bands.length} bands have a value.`} />
        <Cascade band={ref} />
        <TableWrap>
          <table className="tbl">
            <thead><tr><th>Band</th><th className="r">Direct sound</th><th className="r">Usable decay</th><th>Path</th><th className="r">T20</th><th className="r">T30</th><th className="r">RT60</th><th className="r">r²</th><th>Quality</th></tr></thead>
            <tbody>
              {res.bands.map((b: any) => (
                <tr className={b.f === res.referenceBand ? 'is-ref' : undefined} key={b.f}>
                  <td>{fmt.hz(b.f)}</td><td className="r">{b.headDb != null ? `${b.headDb.toFixed(1)} dB` : '—'}</td><td className="r">{b.decayRangeDb != null ? `${Math.round(b.decayRangeDb)} dB` : '—'}</td>
                  <td>{b.path || '—'}</td><td className="r">{cell(b.t20)}</td><td className="r">{cell(b.t30)}</td>
                  <td className="r">{b.rt60 != null ? <b>{fmt.s(b.rt60)}</b> : <NotReliable reason={b.reason} />}</td>
                  <td className="r">{b.r2 != null ? b.r2.toFixed(4) : '—'}</td>
                  <td><Pill tone={ui.tone[b.quality] || 'neutral'} text={b.quality} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
        <AverageSummary avg={own} />
        <p className="small muted">{`Direct sound: how far the device's direct sound and earliest reflections lie above the start of the room's decay in that band. Above ${am.analysis.CRITERIA.decay.directAllowanceDb} dB the evaluation moves below them, so it measures the room, not the device.`}</p>
        {reasons.length ? <ul className="bullets small">{reasons.map((b: any) => <li key={b.f}><b>{`${fmt.hz(b.f)}:`}</b>{` ${b.reason}`}</li>)}</ul> : null}
        </Details>
      </Card>
    </>;
  }

  return (
    <>
      {session}
      <Card icon="gauge" title="Processing steps" sub={`Take recorded ${fmt.when(rec.takenAt)}`} right={<Pill tone={tone} text={text} icon={ic} />}><ol className="psteps">{steps}</ol></Card>
      {after}
    </>
  );
}

/* ---------- the take's bands in plain words: how long each pitch rings ----------
   The same values as the technical table below them, said for someone who does not know sound: each band named by the
   sounds it carries (AM.derive.SOUND_GROUPS), a bar as long as its RT60, and whether it was measured clearly. A band
   without a value says why in everyday words; its exact reason stays in the technical details. */
const groupOf = (f: number) => (((D as any).SOUND_GROUPS || []) as any[]).find(g => g.bands.includes(f)) || null;
function plainWhy(reason: string | null | undefined): string {
  const r = String(reason || '');
  if (/background/i.test(r)) return 'Too little sound above the room’s background noise to measure it.';
  if (/straight|curv|linear|bend/i.test(r)) return 'The sound did not fade evenly enough to measure it.';
  return 'It could not be measured reliably in this take.';
}
function RingRows({ res }: { res: any }) {
  const vals: number[] = res.bands.map((b: any) => b.rt60).filter((v: any) => typeof v === 'number'), top = Math.max(1, ...vals) * 1.15;
  return (
    <ul className="ring-list">
      {res.bands.map((b: any) => {
        const g = groupOf(b.f), ok = b.rt60 != null, tone = !ok ? 'none' : b.quality === 'Good' ? 'good' : 'fair';
        return (
          <li className={`ring-row is-${tone}`} key={b.f}>
            <span className="ring-k"><b>{g ? g.label : fmt.hz(b.f)}</b><span className="small muted">{`${fmt.hz(b.f)}${g ? ` · ${g.example}` : ''}`}</span></span>
            <span className="ring-track" aria-hidden="true">{ok ? <i style={{ width: `${Math.min(100, (b.rt60 / top) * 100).toFixed(1)}%` }} /> : null}</span>
            <span className="ring-v">{ok ? fmt.s(b.rt60) : '—'}</span>
            <span className={`ring-q is-${tone}`}>{!ok ? 'Not measured' : tone === 'good' ? 'Measured clearly' : 'Measured'}</span>
            {!ok ? <span className="ring-why small">{plainWhy(b.reason)}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
// The 3-band rule in one line: how many pitches were measured well, and the average they give (AM.services.rt60Average).
function RingSummary({ res, avg, good }: { res: any; avg: any; good: number }) {
  const total = res.bands.length, low = res.bands.some((b: any) => b.rt60 == null && b.f <= 250);
  return (
    <div className="ring-sum">
      <div className="ring-avg"><span className="ring-big-k">Average RT60, this take</span><span className="ring-big">{avg.available && avg.value != null ? <>{avg.value.toFixed(2)}<small>s</small></> : '—'}</span></div>
      <div className="ring-say">
        <p className="small">{avg.available && avg.value != null
          ? `RT60 is how long sound takes to fade away in the room. ${good} of ${total} pitches were measured well (${RA.MIN_BANDS} are enough). This is the average of ${avg.n === good ? 'them' : `the ${avg.n} the room's target is for`}.`
          : res.meta.tooShort ? `This room echoes longer than the ${res.meta.tooShort.length} s take could record. Please measure again with the ${res.meta.tooShort.next} s take.`
          : `Only ${good} of ${total} pitches were measured well, and at least ${RA.MIN_BANDS} are needed. Please measure again.`}</p>
        {low && !avg.available && !res.meta.tooShort ? <p className="small muted">Deep sounds are often too quiet from a laptop speaker to measure. A quieter room or a louder test sound can help.</p> : null}
      </div>
    </div>
  );
}

export function processingPrimary(ctx: Ctx): PrimaryAction | null {
  const p = ctx.project, rec = p.measurement.recording as any;
  if (!rec || rec.status !== 'captured') return null;
  const res = M().outcome(p, rec) as any;
  if (!res) return null;
  if (!res.valid) return D.measured(p) ? { label: 'Continue with the current measurement', action: 'continue' } : { label: 'Measure again', action: 'repeat' };
  const s = D.positions(p);
  return s.complete ? null : { label: `Measure position ${s.next}`, action: 'nextPosition' };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
