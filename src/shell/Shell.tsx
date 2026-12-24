/* The application shell: the top bar, the five stages, the menu of all steps, stage head, the step's screen, action bar, panels (sheets) and
   the toast. It shows the store's state and the stages' own checks (canContinue); the buttons carry data-action, routed
   by src/events.ts exactly as before. */
import { createPortal } from 'react-dom';
import { Component, useLayoutEffect, useRef, type ReactNode } from 'react';
import { am, cx, D, fmt, S, STAGE_NAME, W } from '../lib';
import type { Stage } from '../am';
import { Btn, Icon, Logo, Pill, Slash, Wordmark } from '../ui/kit';
import { HistoryList, summaries } from '../ui/blocks';
import { screenFor, type ScreenDef } from '../screens/registry';
import { TargetWorkings } from '../screens/Target';
import { TourLayer } from './Tour';
import { VoicePanel } from './VoicePanel';
import { AppSwitch } from './AppSwitch';
import { TreatmentDialog } from '../ui/TreatmentDialog';

/* ---------- workflow rail ---------- */
const STATE_LABEL: Record<string, string> = { current: 'Current', completed: 'Completed', available: 'Upcoming', locked: 'Locked' };
function RailItem({ s }: { s: Stage }) {
  const p = S.state.project, cur = S.state.current;
  // Home is a page, not a step: it is never "completed" and keeps its home icon.
  const home = s.id === 'home', st0 = W.status(p, s.id, cur), st = home && st0 === 'completed' ? 'available' : st0;
  const done = !home && W.isDone(p, s.id), rev = W.needsReview(p, s.id), n = W.stepNo(s.id);
  const mark = home ? <Icon name="home" size={13} sw={2.2} /> : st === 'completed' || (st === 'current' && done) ? <Icon name="check" size={13} sw={2.8} />
    : st === 'locked' ? <Icon name="lock" size={11} sw={2.4} /> : String(n);
  return (
    <button type="button" className={cx('wf-item', `is-${st}`, done && 'is-done', rev && 'is-flagged')} data-action="nav" data-value={s.id}
      aria-current={st === 'current' ? 'step' : undefined} aria-disabled={st === 'locked' ? 'true' : undefined}>
      <span className="wf-mark">{mark}</span>
      <span className="wf-text"><span className="wf-title">{s.nav}</span><span className="wf-state">{home ? (st === 'current' ? 'Current' : 'Projects and history') : st === 'current' && done ? 'Current · completed' : STATE_LABEL[st]}</span></span>
      {st === 'current' ? <Slash /> : null}
      {rev ? <span className="wf-flag" title="An earlier step changed after this one was finished">Review</span> : null}
    </button>
  );
}

function Rail() {
  const p = S.state.project, cur = S.state.current;
  const g = p ? D.geometry(p) : null;
  const done = p ? p.completed.filter(id => id !== 'home').length : 0, review = p ? p.review.length : 0;
  return (
    <>
      <div className="brand">
        {/* The logo and name lead Home, as on most sites. */}
        <button type="button" className="brand-home" data-action="nav" data-value="home" aria-label={`${am.brand.name}, Home`} title="Home">
          <Logo size={34} />
          <span className="brand-txt"><span className="brand-name">{am.brand.name}</span><span className="brand-sub">Acoustic Measurement</span></span>
        </button>
        <button type="button" className="iconbtn rail-close" data-action="closeNav" aria-label="Close workflow"><Icon name="x" size={18} sw={2} /></button>
      </div>
      {p ? (
        <div className="proj">
          <span className="label">Project</span>
          <span className="proj-name">{p.room.name || 'Untitled room'}</span>
          <span className="proj-meta">{g ? `${fmt.dims(g)} · ${fmt.m3(g.V)}` : 'Room not described yet'}</span>
          <span className="proj-saved"><Icon name="check" size={12} sw={2.6} />{`Saved on this device · ${fmt.ago(p.updatedAt)}`}</span>
        </div>
      ) : null}
      <button type="button" className="rail-history" data-action="history"><Icon name="history" size={16} sw={1.9} /><span>Measurement History</span><span className="rail-count">{S.state.projects.length}</span></button>
      <nav className="wf" aria-label="Workflow">
        <RailItem s={W.get('home')} />
        {W.PHASES.map(ph => (
          <div className="wf-group" key={ph}>
            <div className="wf-phase">{STAGE_NAME[ph] || ph}</div>
            {W.STAGES.filter(s => s.phase === ph).map(s => <RailItem s={s} key={s.id} />)}
          </div>
        ))}
      </nav>
      <div className="rail-foot">
        <div className="rail-progress"><span>{`${done} of ${W.NUMBERED} steps complete`}</span>{review ? <span className="is-review">{`${review} to review`}</span> : <span>{`${Math.round((done / W.NUMBERED) * 100)}%`}</span>}</div>
        <div className="seg-meter" role="img" aria-label={`${done} of ${W.NUMBERED} steps complete${review ? `, ${review} to review` : ''}`}>
          {W.STAGES.filter(s => s.id !== 'home').map(s => {
            const c = p && W.needsReview(p, s.id) ? 'is-review' : p && W.isDone(p, s.id) ? 'is-done' : s.id === cur ? 'is-now' : '';
            return <i key={s.id} className={c || undefined} data-step={s.id} title={s.nav} />;
          })}
        </div>
        <div className="legend-states" aria-hidden="true">
          <span className="is-completed"><span className="wf-mark" />Completed</span>
          <span className="is-current"><span className="wf-mark" />Current</span>
          <span className="is-available"><span className="wf-mark" />Upcoming</span>
          <span className="is-locked"><span className="wf-mark" />Locked</span>
        </div>
        {/* Developer tools (step shortcuts) only when turned on (?dev=1); otherwise the open project's own options. */}
        {S.devTools
          ? <button type="button" className="rail-tools" data-action="tools"><Icon name="flask" size={16} sw={1.9} /> Developer tools</button>
          : p ? <button type="button" className="rail-tools" data-action="tools"><Icon name="folder" size={16} sw={1.9} /> Project options</button> : null}
      </div>
    </>
  );
}

/* ---------- context bar: the project's readouts ---------- */
function Fact({ cls, icon, k, v, tip, stale }: { cls: string; icon: string; k: string; v: string | null; tip?: string; stale?: boolean }) {
  return (
    <span className={cx('fact', cls, v == null && 'is-empty', stale && 'is-stale')} data-watch={`fact-${cls}`} title={tip || undefined}>
      <Icon name={icon} size={13} sw={2} /><span className="fact-k">{k}</span><span className="fact-v">{v ?? '—'}</span>{stale ? <span className="sr-only"> (from an earlier take)</span> : null}
    </span>
  );
}
function TopBar({ stage }: { stage: Stage }) {
  const p = S.state.project, size = p ? D.geometry(p) : null;
  let facts: ReactNode = null;
  if (p && stage.id !== 'home') { // Home is the application's page; project values belong to project steps
    // Measured and Predicted: the room's RT60, its average over the bands the target is set for, over the measured positions.
    const t = D.target(p), avg = D.summaryRT60(p), RA = am.services.rt60Average;
    const pol = D.policy(p), pos = D.positions(p);
    const pr = D.predictionStarted(p, S.state.current) ? D.prediction(p) : null;
    const later = D.laterTakes(p)[0];
    const measuredTip = `${avg.available ? `Average RT60, ${pol.short}: the mean of ${RA.describe(avg)}, over ${pos.count} position${pos.count === 1 ? '' : 's'}${pos.complete ? '' : ` (at least ${pos.required} needed)`}` : avg.reason || ''}${later ? ` · From an earlier take: the latest take (${fmt.when(later.takenAt)}) ${later.kind === 'unprocessed' ? 'has not been processed yet' : 'gave no value'}.` : ''}`;
    facts = (
      <div className="facts" aria-label="Project values">
        <Fact cls="target" icon="target" k="Target" v={t && (W.isDone(p, 'target') || stage.id === 'target') ? (am.services.target as any).meetsText(t) : null} tip={t && t.preferred == null ? `Target RT60: an upper limit for the average, ${pol.short}` : `An average RT60 (${pol.short}) in this range meets the target; up to ${fmt.s(t ? t.max : 0)} is acceptable`} />
        <Fact cls="measured" icon="mic" k="Measured" v={avg.available ? fmt.s(avg.value) : null} tip={measuredTip} stale={!!later} />
        <Fact cls="predicted" icon="trend" k="Predicted" v={pr ? fmt.s(pr.predicted) : null} tip={`Predicted average RT60, ${pol.short}, after treatment (model estimate)`} />
      </div>
    );
  }
  return (
    <header className="topbar">
      <button type="button" className="iconbtn" data-action="openNav" aria-label="Menu: all steps, history and options" title="All steps, history and options"><Icon name="menu" size={20} sw={2} /></button>
      <button type="button" className="tb-brand" data-action="nav" data-value="home" aria-label={`${am.brand.name}, Home`} title="Home">{stage.id === 'home' ? <Wordmark height={38} /> : <Logo size={34} />}</button>
      <div className="crumb">
        {stage.id === 'home' ? null : <><span className="crumb-project">{p ? p.room.name || 'Untitled room' : am.brand.name}</span>{size ? <span className="crumb-dims">{`${fmt.dims(size)} · ${fmt.m3(size.V)}`}</span> : null}</>}
      </div>
      {facts}
      <AppSwitch />
      {stage.id === 'home' ? (
        // Home: quick help, the walkthrough of the workflow (the brand is already in the rail and on the page), and the
        // tour of the screen (src/shell/Tour.tsx).
        <div className="topbar-helpers">
          <button type="button" className="topbar-help" data-action="openGuide" data-value="tour" aria-label={`Quick help: ${am.guides.tour.title}, ${am.guides.tour.lengthLabel} video`}>
            <span className="th-play" aria-hidden="true"><Icon name="play" size={12} sw={2.2} /></span>
            <span className="th-txt"><span className="th-k">Quick help</span><span className="th-v">{am.guides.tour.title}</span></span>
            <span className="th-len">{am.guides.tour.lengthLabel}</span>
          </button>
          <button type="button" className="topbar-tour" data-action="startTour" aria-label="Take the tour of this screen">
            <Icon name="tour" size={17} sw={2} /><span className="tt-txt">Take the tour</span>
          </button>
        </div>
      ) : <HelpMenu />}
    </header>
  );
}

/* Help on a step: the tour of the screen, the walkthrough video and the step's own guide, in one menu. */
function HelpMenu() {
  const open = !!S.state.ui.help, menu = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const first = open && menu.current && menu.current.querySelector<HTMLElement>('[role="menuitem"]');
    if (first) first.focus({ preventScroll: true });
  }, [open]);
  const g = am.guides.tour;
  return (
    <div className="help-wrap">
      <button type="button" className="topbar-helpbtn" data-action="toggleHelp" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? 'help-menu' : undefined} aria-label="Help">
        <Icon name="help" size={18} sw={2} /><span className="hb-txt">Help</span>
      </button>
      {open ? (
        <div className="help-menu" id="help-menu" role="menu" aria-label="Help" ref={menu}>
          <button type="button" role="menuitem" className="hm-item" data-action="startTour">
            <span className="hm-ic" aria-hidden="true"><Icon name="tour" size={18} sw={2} /></span>
            <span className="hm-txt"><b>Tour of this screen</b><span>Where everything is, one stop at a time</span></span>
          </button>
          <button type="button" role="menuitem" className="hm-item" data-action="openGuide" data-value="tour">
            <span className="hm-ic is-play" aria-hidden="true"><Icon name="play" size={14} sw={2.2} /></span>
            <span className="hm-txt"><b>{g.title}</b><span>{`${g.lengthLabel} video of the whole workflow`}</span></span>
          </button>
          <button type="button" role="menuitem" className="hm-item" data-action="explain">
            <span className="hm-ic" aria-hidden="true"><Icon name="info" size={18} sw={2} /></span>
            <span className="hm-txt"><b>Explain this step</b><span>With this project’s own numbers</span></span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- the five stages, and the steps of the one you are on ----------
   The ten steps in five plain stages (the workflow's phases). A stage opens its first step that is not finished; the
   line on it fills as its steps are done. Every step at once is in the menu (Rail). */
function StageBar({ stage }: { stage: Stage }) {
  const p = S.state.project;
  if (stage.id === 'home' || !p) return null;
  const steps = W.STAGES.filter(s => s.phase === stage.phase);
  return (
    <nav className="stages" aria-label="Stages of the project">
      <ol className="stg">
        {W.PHASES.map((ph, i) => {
          const list = W.STAGES.filter(s => s.phase === ph), n = list.filter(s => W.isDone(p, s.id)).length, here = ph === stage.phase, all = n === list.length;
          const to = here ? stage : list.find(s => !W.isDone(p, s.id) && W.canEnter(p, s.id)) || list[0], rev = list.some(s => W.needsReview(p, s.id));
          return (
            <li key={ph}>
              <button type="button" className={cx(here && 'is-here', all && 'is-done')} data-action="nav" data-value={to.id} aria-current={here ? 'true' : undefined} aria-disabled={W.canEnter(p, to.id) ? undefined : 'true'}>
                <span className="stg-line" aria-hidden="true"><i style={{ width: `${(n / list.length) * 100}%` }} /></span>
                <span className="stg-n" aria-hidden="true">{all && !here ? <Icon name="check" size={13} sw={2.8} /> : i + 1}</span><span className="stg-t">{STAGE_NAME[ph] || ph}</span>
                {rev ? <span className="stg-flag" title="An earlier step changed: something here needs a look" /> : null}
                <span className="sr-only">{all ? ', finished' : `, ${n} of ${list.length} steps finished`}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {steps.length > 1 ? (
        <div className="substeps" role="group" aria-label={`Steps of ${STAGE_NAME[stage.phase!] || stage.phase}`}>
          {steps.map(s => {
            const open = W.canEnter(p, s.id), rev = W.needsReview(p, s.id);
            return <button type="button" key={s.id} className={rev ? 'is-flagged' : undefined} data-action="nav" data-value={s.id} aria-current={s.id === stage.id ? 'step' : undefined} aria-disabled={open ? undefined : 'true'}>
              {rev ? <Icon name="alert" size={13} sw={2.4} /> : W.isDone(p, s.id) ? <Icon name="check" size={13} sw={2.6} /> : open ? null : <Icon name="lock" size={12} sw={2.2} />}{s.nav}</button>;
          })}
        </div>
      ) : null}
    </nav>
  );
}

/* ---------- stage head and action bar ---------- */
function StageHead({ stage }: { stage: Stage }) {
  const rev = W.needsReview(S.state.project, stage.id);
  return (
    <header className="stage-head">
      <div className="stage-head-text">
        <h1 className="stage-title">{stage.title}</h1>
        <p className="stage-purpose">{stage.purpose}</p>
      </div>
      <div className="stage-tools">
        {rev ? <Pill tone="warn" text="Review: an earlier step changed" icon="alert" /> : null}
        <Btn action="explain" size="sm" variant="ghost" icon="info">Explain this step</Btn>
      </div>
    </header>
  );
}

function ActionBar({ stage, screen }: { stage: Stage; screen: ScreenDef }) {
  if (screen.footer === false) return null;
  const p = S.state.project, prev = W.prev(stage.id), nxt = W.next(stage.id), ctx = { project: p!, state: S.state, store: S, render: () => am.app && am.app.render() };
  const primary = (screen.primary && screen.primary(ctx)) || { label: stage.continueLabel || (nxt ? `Continue to ${nxt.nav}` : 'Finish'), action: 'continue' };
  const chk = primary.action === 'continue' ? S.check(p, stage) : { ok: true };
  return (
    <footer className="actionbar">
      {prev ? <button type="button" className="btn btn-secondary" data-action="back" title={`Back to ${prev.nav}`}><Icon name="chevL" size={16} sw={2.2} />Back</button> : <span />}
      <span className="actionbar-note">{chk.ok ? null : <><Icon name="info" size={15} sw={2} />{chk.reason}</>}</span>
      <button type="button" className={cx('btn btn-primary', primary.rec && 'is-rec')} data-action={primary.action} data-value={primary.value}
        aria-disabled={chk.ok ? undefined : 'true'} data-reason={chk.ok ? undefined : chk.reason}>
        {primary.rec ? <span className="rec"><Icon name="rec" size={16} sw={2} /></span> : null}{primary.label}{primary.rec ? null : <Icon name="arrowR" size={16} sw={2.2} />}
      </button>
    </footer>
  );
}

/* ---------- panels ---------- */
function Sheet() {
  const sh = S.state.ui.sheet;
  if (!sh) return null;
  const p = S.state.project;
  let title = '', badge: ReactNode = null, body: ReactNode = null, cls = '';
  if (sh.kind === 'explain') {
    const e = am.services.explain.forStage(sh.stage, p);
    title = e.title;
    badge = <span className="tag tag-guide">Step guide</span>;
    body = <>{e.paragraphs.map((t, i) => <p key={i}>{t}</p>)}<div className="sheet-foot"><Icon name="info" size={15} sw={1.9} /><span>This guide uses this project's own numbers. It explains the results; it never calculates or changes them.</span></div></>;
  } else if (sh.kind === 'tools') {
    title = S.devTools ? 'Developer tools' : 'Project options';
    body = <>
      {S.devTools ? <>
        <p>Shortcuts for reviewing one step without clicking through the ones before it. They work on a sample project only: from any other project a new sample project is opened, so yours is never changed. Room Setup and Target are filled with a sample room. Measurement steps are never filled in: they need a real background-noise measurement and a real take, so the shortcut stops at the first step that needs one.</p>
        <div className="sub-h">Jump to a step</div>
        <div className="tool-list">{W.STAGES.filter(s => s.id !== 'home').map(s => (
          <button type="button" className="tool-row" data-action="autofill" data-value={s.id} key={s.id}><span className="wf-mark">{W.stepNo(s.id)}</span><span>{s.title}</span><Icon name="chevR" size={14} sw={2} /></button>
        ))}</div>
      </> : null}
      {p ? <>
        <div className="sub-h">This project</div>
        {S.state.ui.confirm === 'reset'
          ? <div className="confirm"><span>Reset clears this project’s data and progress.</span><Btn action="doReset" variant="primary" size="sm">Reset project</Btn><Btn action="cancelReset" variant="ghost" size="sm">Cancel</Btn></div>
          : <div className="hstack"><Btn action="askReset" size="sm" icon="refresh">Reset project</Btn><Btn action="closeProject" variant="ghost" size="sm">Close project</Btn></div>}
        <div className="sub-h">How this room's target was worked out</div>
        <TargetWorkings room={p.room} />
      </> : null}
    </>;
  } else if (sh.kind === 'history') {
    title = 'Measurement History';
    body = <>
      <div><Btn action="startNew" variant="primary" size="sm" icon="plus">New Measurement</Btn></div>
      <HistoryList items={summaries()} activeId={p && p.id} />
      <div className="sheet-foot"><Icon name="info" size={15} sw={1.9} /><span>Measurements are kept in this browser on this device. There is no account. The only thing ever sent is the report form, when you submit it on Final Result.</span></div>
    </>;
  } else if (sh.kind === 'guide') {
    // Instructional video. It only plays a guide; closing it returns to the same step.
    const g = am.guides[sh.id];
    title = g.title;
    badge = <span className="tag tag-sim"><Icon name="play" size={12} sw={2.2} />{`${g.lengthLabel} video`}</span>;
    cls = 'sheet-video';
    body = <>
      <div className="gv-host" dangerouslySetInnerHTML={{ __html: am.guide.html(sh.id) }} />
      <div className="hstack"><Btn action="closeGuide" variant="primary" size="sm">{g.closeLabel || 'Close'}</Btn></div>
      <div className="sheet-foot"><Icon name="info" size={15} sw={1.9} /><span>This video only explains. It does not start or record a measurement.</span></div>
    </>;
  } else if (sh.kind === 'voice') {
    // Voice Room Setup: a pop-up card in the middle of the page (a sheet from the bottom on a phone).
    title = 'Describe the room';
    badge = <span className="tag tag-guide"><Icon name="mic" size={12} sw={2.2} />Voice</span>;
    cls = 'sheet-pop';
    body = <VoicePanel />;
  } else if (sh.kind === 'treat') {
    // Choosing the treatment: a wide pop-up with its own head, body and foot.
    return p ? <><div className="sheet-scrim" data-action="closeSheet" /><TreatmentDialog p={p} key={p.id} /></> : null;
  }
  return (
    <>
      <div className="sheet-scrim" data-action="closeSheet" />
      <aside className={cx('sheet', cls)} role="dialog" aria-modal="true" aria-labelledby="sheet-title" key={`${sh.kind}:${'id' in sh ? sh.id : 'stage' in sh ? sh.stage : ''}`}>
        <header className="sheet-h"><h2 id="sheet-title">{title}</h2>{badge}<button type="button" className="iconbtn" id="sheet-close" data-action="closeSheet" aria-label="Close"><Icon name="x" size={18} sw={2} /></button></header>
        <div className="sheet-b">{body}</div>
      </aside>
    </>
  );
}
function Toast() {
  const t = S.state.ui.toast;
  return t ? <div className="toast"><Icon name="info" size={16} sw={2} /><span>{t}</span></div> : null;
}

/* A screen that fails to draw says so, and the rest of the application (rail, panels, navigation) keeps working. */
class ScreenBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  override componentDidCatch(error: Error) { console.error(error); }
  override render() {
    if (!this.state.error) return this.props.children;
    return <div className="note note-critical"><Icon name="alert" size={16} sw={2} /><div><b>This step could not be shown.</b>{` ${this.state.error.message} Your project is saved; go back a step, or reload the page.`}</div></div>;
  }
}

/* ---------- the whole application ---------- */
export function App({ sameView }: { sameView: boolean }) {
  const st = S.state, stage = W.get(st.current), screen = screenFor(stage.id);
  const ctx = { project: st.project!, state: st, store: S, render: () => am.app && am.app.render() };
  const Body = screen.Body;
  const pid = st.project ? st.project.id : 'none';
  return (
    <>
      <aside className={cx('rail', st.ui.navOpen && 'open')} aria-label="Workflow"><Rail /></aside>
      {st.ui.navOpen ? <div className="scrim" data-action="closeNav" /> : null}
      <main className={cx('main', `is-${stage.id}`)}>
        <TopBar stage={stage} />
        <StageBar stage={stage} />
        <div className="content">
          <div className={cx('content-inner', !sameView && 'is-entering', stage.id === 'home' && 'is-home')} key={`${pid}:${stage.id}`}>
            {screen.header === false ? null : <StageHead stage={stage} />}
            <ScreenBoundary><Body ctx={ctx} /></ScreenBoundary>
          </div>
        </div>
        <ActionBar stage={stage} screen={screen} />
      </main>
      {createPortal(<Sheet />, document.getElementById('sheet-root')!)}
      {createPortal(<Toast />, document.getElementById('toast-root')!)}
      {createPortal(<TourLayer />, document.getElementById('tour-root')!)}
    </>
  );
}
