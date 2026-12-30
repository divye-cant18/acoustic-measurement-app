/* Larger pieces shared by several screens: how the average is worked out, saved projects (Home, Measurement History), the
   background-noise result and live level meter. Every figure comes from the project or AM.live; nothing here makes one up. */
import type { ReactNode } from 'react';
import { am, cx, D, fmt, S, ui } from '../lib';
import type { Average, Summary, Project } from '../am';
import { Btn, Icon, Kv, KvNote, More, Note, NoteActions, Pill, Spin, TableWrap, type KvRow } from './kit';
import { failure } from './failure';

/* ---------- a reading that failed: what went wrong and what to do, in plain words (src/ui/failure.ts) ---------- */
export function FailureNote({ reason, tone = 'critical', lead, after, children }: { reason: string | null | undefined; tone?: 'warn' | 'critical'; lead?: string; after?: string; children?: ReactNode }) {
  const f = failure(reason);
  return (
    <Note tone={tone}>
      {lead ? `${lead} ` : null}<b>{f.title}</b>{[f.fix, after].filter(Boolean).map(t => ` ${t}`).join('')}
      {children}
      {f.known ? <More summary="Technical reason" cls="fail-why"><p className="small muted">{reason}</p></More> : null}
    </Note>
  );
}

/* ---------- how the average under a band table is worked out (AM.services.rt60Average) ---------- */
export function AverageSummary({ avg }: { avg: Average }) {
  const RA = am.services.rt60Average, inc = avg.included;
  return (
    <div className="avg-sum" data-watch="avg-summary">
      <div className="avg-h">
        <span className="label">Average RT60</span>
        {avg.available && avg.value != null
          ? <><span className="avg-v">{avg.value.toFixed(2)}<small>s</small></span><span className="small muted">{`mean of ${inc.map(b => fmt.hz(b.f)).join(', ')}`}</span></>
          : <span className="avg-v is-empty">Unavailable</span>}
      </div>
      {avg.available && avg.value != null
        ? <p className="small avg-calc">{`(${inc.map(b => b.rt60.toFixed(3)).join(' + ')}) ÷ ${avg.n} = ${avg.value.toFixed(3)} s${avg.missing.length ? ` · left out, not measured reliably: ${avg.missing.map(m => fmt.hz(m.f)).join(', ')}` : ''}`}</p>
        : <p className="small">{avg.reason || ''}</p>}
      <p className="small muted">{RA.METHOD}</p>
    </div>
  );
}

/* ---------- the room size was changed after measuring (AM.derive.sizeChange) ---------- */
export function SizeChangeNote({ p }: { p: Project }) {
  const c = D.sizeChange(p);
  if (!c) return null;
  const pos = c.positions;
  return (
    <Note tone="warn" icon="alert">
      <b>The room size was changed after measuring.</b>{` ${fmt.list(pos)} ${pos.length > 1 ? 'were' : 'was'} measured with ${fmt.dims(c.was)}; the size is now ${fmt.dims(c.now)}. If this is a different room, measure it again: the result here belongs to the old size. If it is the same room and you only corrected its size, keep the measurement.`}
      <NoteActions><Btn action="measureForSize" variant="primary" size="sm" icon="refresh">Measure again</Btn><Btn action="keepForSize" size="sm">Same room, keep it</Btn></NoteActions>
    </Note>
  );
}

/* ---------- saved projects ---------- */
// at: "pc" on a Home card, "hl" in Measurement History; the ids let focus stay on the same project's controls.
export function DeleteConfirm({ s, at }: { s: Summary; at: string }) {
  return (
    <div className="del-confirm" role="group" aria-label={`Delete ${s.name}`}>
      <span>{`Delete “${s.name}”? Its room, measurement and treatment plan are removed from this device. This cannot be undone.`}</span>
      <span className="hstack"><Btn action="doDelete" value={s.id} variant="danger" size="sm" id={`${at}-delyes-${s.id}`}>Delete project</Btn><Btn action="cancelDelete" value={s.id} variant="ghost" size="sm">Cancel</Btn></span>
    </div>
  );
}
export const DeleteButton = ({ s, at }: { s: Summary; at: string }) => (
  <button type="button" className="iconbtn del-btn" id={`${at}-del-${s.id}`} data-action="askDelete" data-value={s.id} aria-label={`Delete ${s.name}`} title="Delete project"><Icon name="trash" size={17} sw={1.9} /></button>
);

const RESULT: Record<string, [string, string]> = { above: ['critical', 'Above target'], within: ['good', 'Within target'], below: ['warn', 'Below target'] };
/** A saved project on Home (Pinned and Recent). s = AM.derive.summary(project). */
export function ProjectCard({ s, activeId }: { s: Summary; activeId?: string | null }) {
  const open = s.id === activeId, t = s.treatment;
  const room = [[s.industry, s.type].filter(Boolean).join(' · ') || 'Room not described yet', s.geometry ? fmt.m3(s.geometry.V) : ''].filter(Boolean).join(' · ');
  const stat = (k: string, v: string, c = '') => <div className={cx('pc-stat', c)} key={k}><span className="pc-k">{k}</span><span className="pc-v">{v}</span></div>;
  // The status is the verdict and the figure what it is about: the room's average against the target.
  // A room measured at fewer positions than it needs has no verdict yet (Assessment calls it provisional).
  const result = s.status ? <Pill tone={s.near ? 'fair' : RESULT[s.status][0]} text={s.near ? 'Acceptable' : RESULT[s.status][1]} />
    : s.unconfirmed ? <Pill tone="warn" text="Not confirmed · low sounds missing" icon="alert" />
: s.sizeChanged ? <Pill tone="warn" text="Room size changed · measure again" icon="alert" />
    : s.provisional ? <Pill tone="neutral" text={s.positions < s.positionsRequired ? `Provisional · ${s.positions} of ${s.positionsRequired} positions` : 'Provisional'} icon="pin" />
      : s.measured != null ? <Pill tone="warn" text="Not assessed" icon="alert" /> : <Pill tone="neutral" text="Not measured yet" />;
  const treatment = !s.status ? ''
    : t.items ? `Treatment: ${t.items} product${t.items === 1 ? '' : 's'}${t.predictedStatus ? ` · predicted ${t.near ? 'acceptable' : RESULT[t.predictedStatus][1].toLowerCase()}` : ''}`
      : t.required ? 'No treatment chosen yet' : 'No treatment needed';
  const progress = s.review ? `${s.review} step${s.review > 1 ? 's' : ''} to review · next: ${s.reviewNext}` : s.next ? `${s.done} of ${s.total} steps · next: ${s.next}` : 'Complete';
  return (
    <article className={cx('pcard', s.pinned && 'is-pinned', open && 'is-open')} aria-label={s.name}>
      <header className="pc-h">
        <div className="pc-title"><button type="button" className="pc-name" data-action="openProject" data-value={s.id}>{s.name}</button>{s.kind === 'demo' ? <Pill tone="warn" text="Sample" /> : null}{open ? <Pill tone="neutral" text="Open now" /> : null}</div>
        <span className="pc-tools">
          <DeleteButton s={s} at="pc" />
          <button type="button" className="pin-btn" id={`pc-pin-${s.id}`} data-action="togglePin" data-value={s.id} aria-pressed={s.pinned} aria-label={`Pin ${s.name}`} title={s.pinned ? 'Unpin project' : 'Pin project'}><Icon name="pushpin" size={17} sw={2} /></button>
        </span>
      </header>
      <div className="pc-room">{room}</div>
      <div className="pc-stats">
        {stat('Measured', s.summary != null ? fmt.s(s.summary) : '—')}
        {stat('Target', s.targetText || '—')}
        {t.predicted != null ? stat('Predicted', fmt.s(t.predicted), 'is-pred') : null}
      </div>
      <div className="pc-status">{result}{treatment ? <span className="pc-treat">{treatment}</span> : null}</div>
      {ui.confirmingDelete(s.id) ? <DeleteConfirm s={s} at="pc" /> : (
        <footer className="pc-f">
          <span className="pc-when">{`Updated ${fmt.ago(s.updatedAt)}${s.measuredAt ? ` · measured ${fmt.ago(s.measuredAt)}` : ''}`}<br />{progress}</span>
          <Btn action="openProject" value={s.id} size="sm" iconAfter="arrowR">Open project</Btn>
        </footer>
      )}
    </article>
  );
}

// Short names for the industries offered, so that room and industry fit on one line; any other is shown as saved.
const INDUSTRY_SHORT: Record<string, string> = {
  'Corporate offices and meeting rooms': 'Corporate offices', 'Education and training facilities': 'Education', 'Recording and music studios': 'Music studios',
  'Hospitality and restaurants': 'Hospitality', 'Healthcare facilities': 'Healthcare', 'Residential spaces': 'Residential',
};
// One short result per project. A figure that cannot be relied on as it stands says so instead of a verdict.
function historyResult(s: Summary): [string, string, string] {
  if (s.measured == null) return ['neutral', 'Not measured', 'Not measured yet'];
  if (s.sizeChanged) return ['warn', 'Measure again', 'The room size was changed after measuring'];
  if (s.unconfirmed) return ['warn', 'Not confirmed', 'The low sounds could not be measured reliably'];
  if (s.provisional) return ['neutral', s.positions < s.positionsRequired ? `${s.positions} of ${s.positionsRequired} positions` : 'Provisional', 'Not enough positions measured for a result yet'];
  if (!s.status) return ['warn', 'Not assessed', 'No result against a target yet'];
  if (s.near) return ['fair', 'Acceptable', 'Just outside the target'];
  return s.status === 'within' ? ['good', 'On target', 'Within the target'] : s.status === 'above' ? ['critical', 'Too long', 'Above the target'] : ['warn', 'Too short', 'Below the target'];
}
/** Measurement History list: name, room and industry, RT60 and its result. Each card reopens its project; the bin deletes it
    (after asking). Size and date are in the tooltip, to tell apart two projects with the same name. */
export function HistoryList({ items, activeId }: { items: Summary[]; activeId?: string | null }) {
  if (!items.length) return <div className="hist-empty"><Icon name="history" size={28} sw={1.6} /><span>No measurements yet. Start a new measurement and it will be kept here.</span></div>;
  return (
    <ul className="hist-list">
      {items.map(s => {
        const open = s.id === activeId, [tone, text, why] = historyResult(s);
        if (ui.confirmingDelete(s.id)) return <li className="hist-item is-asking" key={s.id}><DeleteConfirm s={s} at="hl" /></li>;
        return (
          <li className={cx('hist-item', open && 'is-open')} key={s.id}>
            <button type="button" className="hist-row" data-action="openProject" data-value={s.id} title={[s.geometry ? fmt.dims(s.geometry) : '', `Last updated ${fmt.when(s.updatedAt)}`].filter(Boolean).join(' · ')}>
              <span className="hist-main">
                <span className="hist-name">{s.pinned ? <span className="hist-pin" title="Pinned"><Icon name="pushpin" size={14} sw={2} /></span> : null}<span>{s.name}</span>{open ? <Pill tone="neutral" text="Open now" /> : null}</span>
                <span className="hist-meta">{[s.type, s.industry && (INDUSTRY_SHORT[s.industry] || s.industry)].filter(Boolean).join(' · ') || 'Room type not set'}</span>
              </span>
              <span className="hist-side">
                {s.summary != null ? <span className="hist-rt"><span className="sr-only">RT60 </span>{s.summary.toFixed(2)}<small> s</small></span> : null}
                <span title={why}><Pill tone={tone} text={text} /></span>
              </span>
            </button>
            <DeleteButton s={s} at="hl" />
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- live measurement pieces ---------- */
/** Live input level: the bar and value are filled in by ui.updateLevel (js/ui/live-ui.js) from real level reports. */
export function LevelMeter({ id }: { id: string }) {
  return <div className="level" id={id}><div className="meter is-live live-meter"><i className="lm-bar" /><b className="lm-peak" /></div><span className="lm-val" dangerouslySetInnerHTML={{ __html: '—' }} /></div>;
}

const ACCESS: Record<string, [string, string]> = {
  'not-requested': ['neutral', 'Not requested yet'], granted: ['good', 'Allowed'], denied: ['critical', 'Blocked'], embedded: ['critical', 'Not available in this view'],
  'no-device': ['critical', 'No microphone found'], busy: ['critical', 'Could not start'], unsupported: ['critical', 'Not supported here'], 'laptop-only': ['critical', 'Needs a laptop or computer'], insecure: ['critical', 'Needs a secure page'], error: ['critical', 'Failed'],
};
export function AccessPill({ permission }: { permission: string }) {
  const [tone, text] = ACCESS[permission] || ACCESS.error;
  return <Pill tone={tone} text={text} icon={tone === 'good' ? 'seal' : tone === 'critical' ? 'alert' : null} />;
}
/** One line: is a microphone stream open and are samples arriving right now? */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function MicLine({ mic, setup }: { mic: any; setup?: Project['setup'] }) {
  const L = am.live as unknown as { receiving(): boolean }, SILENT = (am.analysis.CRITERIA as any).noise.silenceDbfs as number; // eslint-disable-line @typescript-eslint/no-explicit-any
  const dot = (c: string, text: ReactNode) => <><span className={cx('dot', c)} /><span>{text}</span></>;
  switch (mic.status) {
    case 'live':
      if (!L.receiving()) return dot('busy', 'Connected, but no audio is arriving yet');
      if (mic.level.rmsDbfs < SILENT) return dot('busy', 'Live, but the input is silent: the microphone may be muted');
      return dot('live', `Live · ${mic.label}${mic.sampleRate ? ` · ${mic.sampleRate / 1000} kHz` : ''}`);
    case 'starting': return <><Spin /><span>Starting the microphone…</span></>;
    case 'suspended': return dot('busy', 'Audio is paused by the browser');
    case 'muted': return dot('busy', 'The microphone is muted by the system or the device');
    case 'stopped': return dot('bad', 'The microphone stopped delivering audio');
    case 'error': return dot('bad', (ACCESS[mic.code] || ACCESS.error)[1]);
    default: return setup && setup.permission === 'granted'
      ? dot('', `Access allowed · not in use${setup.deviceLabel ? ` · ${setup.deviceLabel}` : ''}`)
      : dot('', 'Not connected');
  }
}

/* Background noise: the current valid measurement, the latest attempt if it was not accepted, and the run in progress. */
const NOISE: Record<string, [string, string, string]> = { valid: ['good', 'Suitable for measuring', 'seal'], warning: ['warn', 'Measure with care', 'alert'], unassessed: ['neutral', 'Unable to assess', 'info'], invalid: ['critical', 'Measure the background again', 'x'], failed: ['critical', 'Failed', 'x'] };
export function NoisePill({ status, level }: { status: string; level?: string }) { const [tone, text, ic] = (level === 'loud' && status === 'warning' ? TOO_NOISY : null) || NOISE[status] || NOISE.invalid; return <Pill tone={tone} text={text} icon={ic} />; }
const TOO_NOISY: [string, string, string] = ['critical', 'Too noisy', 'alert'];
const NOISE_SAYS: Record<string, string> = {
  valid: 'The room is quiet enough. Go ahead.',
  warning: 'A little noisy, but you can measure. Each take checks itself and says if the noise affected it.',
  loud: 'Too noisy: a take will probably fail here. Switch off fans, AC and music, close doors and windows, or turn the speaker volume up, then check again. You can still try.',
  high: 'Some background noise: a take may lose some pitches. Make the room quieter or turn the speaker volume up if you can.',
  unassessed: 'You can still measure: each take checks its own recording.',
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function NoiseBody({ p, bands = true }: { p: any; bands?: boolean }) {
  const s = p.setup, n = s.noise, a = s.noiseAttempt, L = am.live.state as any, run = L.noise && L.noise.pid === p.id; // eslint-disable-line @typescript-eslint/no-explicit-any
  const C = (am.analysis.CRITERIA as any).noise; // eslint-disable-line @typescript-eslint/no-explicit-any
  const total = C.seconds + C.settle;
  if (run) {
    return (
      <div className="noise-run">
        <div className="status-line"><Spin />Measuring the background: keep the room quiet</div>
        <div className="prog-row"><span id="nz-time" dangerouslySetInnerHTML={{ __html: `${(L.noise.sec || 0).toFixed(1)} s` }} /><div className="meter is-live"><i id="nz-prog" style={{ width: `${((L.noise.frac || 0) * 100).toFixed(1)}%` }} /></div><span>{`${total.toFixed(1)} s`}</span></div>
        <LevelMeter id="nz-level" />
        <div><Btn action="cancelNoise" variant="ghost" size="sm" icon="x">Cancel</Btn></div>
      </div>
    );
  }
  const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(1)} dB`;
  const ib = n && n.inBand;
  const cautions: string[] = n && n.warnings ? n.warnings.filter((w: string) => !/does not report whether/.test(w)) : [];
  const time = ui.timeOf;
  const rows: KvRow[] = n ? [
    ...(ib ? [
      ['Recording noise level in the measured bands (125–4000 Hz)', <>{ui.dbfs(ib.leqDbfs)}<KvNote>{`usual level (median) ${ui.dbfs(ib.l50)}; a caution when louder than ${ui.dbfs(C.highDbfs, 0)}, too noisy above ${ui.dbfs(C.loudDbfs, 0)}`}</KvNote></>],
      ['Loudest moment above the usual level', <>{`${ib.soundDb.toFixed(1)} dB`}<KvNote>{`in the ${fmt.hz(ib.soundBand)} band; a caution above ${C.soundDb} dB`}</KvNote></>],
      ['Change across the window', <>{signed(ib.driftDb)}<KvNote>{`in the measured bands; a caution beyond ±${C.changeDb} dB`}</KvNote></>],
      ['Steadiness (L10 − L90)', <>{`${ib.spreadDb.toFixed(1)} dB`}<KvNote>in the measured bands; information only</KvNote></>],
    ] as KvRow[] : [['Steadiness (L10 − L90)', `${n.spreadDb.toFixed(1)} dB`], ['Loudest moment above L90', `${n.jumpDb.toFixed(1)} dB`], ['Change across the window', signed(n.driftDb)]] as KvRow[]),
    ['Unweighted, all frequencies', <>{`Leq ${ui.dbfs(n.leqDbfs)} · L10 − L90 ${n.spreadDb.toFixed(1)} dB · change ${signed(n.driftDb)}`}<KvNote>{`${n.dcDbfs !== undefined ? 'DC offset removed; ' : ''}including rumble below 88 Hz, which no RT60 band hears`}</KvNote></>],
    n.dcDbfs !== undefined ? ['DC offset of the input', <>{ui.dbfs(n.dcDbfs)}<KvNote>a constant offset from the microphone or converter; not sound, and not counted in any level</KvNote></>] : null,
  ] : [];
  const allowed = s.permission === 'granted' || ['live', 'suspended'].includes(L.mic.status), busy = !!(L.noise || L.take);
  return (
    <>
      {n ? <>
        <div className="vol"><NoisePill status={n.status} level={n.level} /></div>
        {(n.status === 'warning' || n.status === 'unassessed') && cautions.length ? <ul className="bullets">{cautions.map((w, i) => <li key={i}>{w}</li>)}</ul> : null}
        <p className="small">{NOISE_SAYS[(n.status === 'warning' && n.level) || n.status] || ''}</p>
        <p className="small muted">{`Checked at ${time(n.takenAt)}.`}</p>
        <More summary="Details">
          <p className="small muted">{`Recording noise level ${ui.dbfs(ib ? ib.leqDbfs : n.leqDbfs)}${ib ? ' in the RT60 bands' : ''}: how far below the loudest level the microphone can record (max). It is not the room's real loudness, because the microphone is not calibrated. It cannot tell the room's noise from the microphone's own noise or from what the device's processing did to it. RT60 does not depend on it; it only limits how much decay a take can use.`}</p>
          <Kv rows={rows} />
          {bands ? <>
            <TableWrap><table className="tbl tbl-mini"><thead><tr>{n.bands.map((b: { f: number }) => <th className="r" key={b.f}>{fmt.hzShort(b.f)}</th>)}</tr></thead>
              <tbody><tr>{n.bands.map((b: { f: number; leqDbfs: number | null }) => <td className="r" key={b.f}>{b.leqDbfs == null ? '—' : b.leqDbfs.toFixed(0)}</td>)}</tr></tbody></table></TableWrap>
            <p className="small muted">{`Recording noise level per octave band, in dB relative to max (0 dB is the loudest level the microphone can record), averaged over ${n.seconds} s.`}</p>
          </> : null}
        </More>
      </> : <div className="vol"><span className="stat-v">—</span><span className="muted">Not measured</span></div>}
      {a ? <Note tone="critical" icon="alert"><b>{`Latest attempt ${time(a.takenAt)}: ${a.status === 'failed' ? 'failed' : 'not usable'}.`}</b>{` ${a.reasons.join(' ')}${n ? ` The measurement from ${time(n.takenAt)} is kept.` : ''}`}</Note> : null}
      <div className="hstack">
        <Btn action="measureNoise" variant={n ? 'secondary' : 'primary'} size="sm" icon={n ? 'refresh' : 'gauge'} disabled={busy || !allowed}>{n ? 'Measure again' : 'Measure background noise'}</Btn>
        <span className="small muted">{!allowed ? 'Allow microphone access first.' : busy ? 'Wait for the measurement in progress.' : `Takes ${total.toFixed(0)} s. Keep the room as it will be during the measurement.`}</span>
      </div>
    </>
  );
}

/** S.history() summaries (for Home and the history sheet). */
export const summaries = (): Summary[] => S.history().map(p => am.derive.summary(p));
