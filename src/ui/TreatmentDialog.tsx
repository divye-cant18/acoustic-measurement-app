/* "Choose acoustic treatment": the pop-up of the Treatment step, laid out as in the Estimate app (Lighter RT60): three
   ways to choose (recommended, ceiling, walls), the products with how many of each, and what the choice does to the
   room along the bottom. The first time it asks a few short questions about what the client wants (src/ui/prefer.ts), which can be
   skipped and changed later. It works on a draft (src/ui/choose.ts); nothing in the project changes until "Apply to room".
   The shell shows it as a panel (ui.sheet { kind: 'treat' }), so Escape, the cross and a click beside it close it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { am, cx, D, fmt, isNum, S, TGT } from '../lib';
import type { Project } from '../am';
import { addTo, freeOn, type Ready, readyMade, removeFrom, setAmountOf, sideOf, type Side, swapTo, testedHere, withPlan } from './choose';
import { answered, fireOf, keepWishes, missingOf, needsOf, type Option, QUESTIONS, recommend, roomNotes, startFrom, type Wishes, wishesOf, wishesText } from './prefer';
import { SolutionArt } from './solutions';
import { CoverageWarning, Icon, Note, Pill, ResultPill } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tab = 'recommended' | Side;
const SOL = () => (am.services as any).solutions;
const TABS: { id: Tab; title: string; sub: string; icon: string }[] = [
  { id: 'recommended', title: 'Recommended treatment', sub: 'Worked out for this room', icon: 'seal' },
  { id: 'ceiling', title: 'Ceiling treatment', sub: 'Clouds, panels and tiles overhead', icon: 'panels' },
  { id: 'wall', title: 'Wall treatment', sub: 'Panels, tiles and wall coverings', icon: 'wall' },
];
const nOf = (n: number) => `${n} versions`;
const sig = (l: any[]) => JSON.stringify(l.map(x => [x.productId, x.quantity, x.areaM2, x.size, x.placement]));
const goalText = (t: any) => (t.preferred != null ? `${fmt.s(t.preferred)} (${TGT.rangeText(t)})` : `up to ${fmt.s(t.max)}`);
/** "24 pieces", "24 pieces and 6.0 m²": products sold without a panel size are counted by area. */
export function piecesText(items: any[]): string {
  const n = items.filter(i => i.mode === 'units').reduce((s, i) => s + i.quantity, 0), m2 = items.filter(i => i.mode !== 'units').reduce((s, i) => s + i.areaM2, 0);
  return [n > 0 ? `${n} piece${n === 1 ? '' : 's'}` : null, m2 > 0 ? fmt.m2(m2) : null].filter(Boolean).join(' and ') || 'None';
}

/* Minus, the amount, plus. The amount can be typed; it is taken when the field is left or Enter is pressed. */
function Amount({ it, name, onSet }: { it: any; name: string; onSet: (n: number) => void }) {
  const units = it.mode === 'units', value: number = units ? it.quantity : it.areaM2, shown = units ? String(value) : value.toFixed(1);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const take = () => { const n = Number(text.replace(',', '.')); if (text.trim() !== '' && isFinite(n) && n >= 0 && n !== value) onSet(n); else setText(shown); };
  return (
    <span className="td-amount">
      <span className="stepper" role="group" aria-label={`Amount of ${name}`}>
        <button type="button" aria-label={units ? 'One piece fewer' : 'One square metre less'} onClick={() => onSet(value - 1)}><Icon name="minus" size={16} sw={2.2} /></button>
        <input className="qty-in" type="text" inputMode={units ? 'numeric' : 'decimal'} value={text} aria-label={units ? `Number of pieces, ${name}` : `Area in m², ${name}`}
          onChange={e => setText(e.target.value)} onBlur={take} onKeyDown={e => { if (e.key === 'Enter') take(); }} />
        <button type="button" aria-label={units ? 'One piece more' : 'One square metre more'} onClick={() => onSet(value + 1)}><Icon name="plus" size={16} sw={2.2} /></button>
      </span>
      {units ? null : <span className="small muted">m²</span>}
    </span>
  );
}

/* Where a product belongs, its sound absorption class and its NRC (AM.services.solutions.rating): of the mounting in use once it
   is added, before that of the simplest one, with the best one named under it. A product the online catalogue has shows what the
   catalogue says of it and nothing else (it gives no class); the others show the NRC Master File. */
const nrcSpan = ({ main, best }: any) => (!main ? 'NRC not stated' : `NRC ${main.nrc.toFixed(2)}${best ? `–${best.nrc.toFixed(2)}` : ''}`);
function Rating({ sol, productId, configId }: { sol: any; productId: string; configId?: string }) {
  const { main, best, catalogue, core } = SOL().rating(productId, configId) as any, home = SOL().CATEGORIES.find((c: any) => c.id === sol.category);
  const more = isNum(core) ? `Core material NRC up to ${core.toFixed(1)}` : !main ? null : [main.how ? catalogue ? `${main.how[0].toUpperCase()}${main.how.slice(1)}.` : `Tested ${main.how}.` : null, best ? `Up to NRC ${best.nrc.toFixed(2)}${best.grade && best.grade !== main.grade ? ` (Class ${best.grade})` : ''} ${best.how || ''}.` : null].filter(Boolean).join(' ');
  return (
    <span className="td-rate">
      <span className="td-tags">
        <span className="td-tag">{home.name}</span>
        {main && main.grade ? <span className="td-tag is-class" title={main.meaning || undefined}>{`Class ${main.grade}`}</span> : null}
        {isNum(core) ? null : <span className="td-tag is-nrc">{main ? <>{main.upTo ? 'NRC up to ' : 'NRC '}<b>{main.nrc.toFixed(2)}</b></> : 'NRC not stated'}</span>}
      </span>
      {main && main.meaning ? <span className="small">{main.meaning}</span> : null}
      {more ? <span className="small muted">{more}</span> : null}
      {catalogue ? <span className="small muted">{`In the catalogue: ${catalogue}`}</span> : null}
    </span>
  );
}

/* One product (all its versions) for the walls or the ceiling. */
function ProductCard({ p, sol, side, items, tooMuch, marked, fire, onItems }: { p: Project; sol: any; side: Side; items: any[]; tooMuch: boolean; marked: Set<string>; fire: boolean; onItems: (next: any[]) => void }) {
  const ids: string[] = sol.products.map((x: any) => x.id), raw = items.find(x => ids.includes(x.productId) && sideOf(x.placement) === side) || null;
  const versions: any[] = sol.products.filter((x: any) => ((x.application && x.application.surfaces) || []).includes(side === 'wall' ? 'Wall' : 'Ceiling') || (raw && x.id === raw.productId));
  const usable = versions.filter(x => testedHere(p, x)), first = versions.find(x => marked.has(`${side}|${x.id}`)) || usable[0] || versions[0];
  const [pick, setPick] = useState<string>(first.id);
  const shown = versions.find(x => x.id === (raw ? raw.productId : pick)) || first, ok = usable.includes(shown);
  const it = raw ? (D.treatmentItems(withPlan(p, items)) as any[]).find(x => x.id === raw.id) : null;
  const id = `td-${side}-${ids[0]}`;
  // The card's tint follows the class shown on it: the better the class, the stronger the colour.
  const grade = (SOL().rating(shown.id, it && it.configuration ? it.configuration.id : undefined).main || {}).grade;
  return (
    <li className={cx('td-card', grade && `class-${grade.toLowerCase()}`, raw && 'is-on')}>
      <span className="td-card-h">
        <span className="sol-mini" aria-hidden="true"><SolutionArt kind={sol.kind} mm={shown.thickness.mm} variant="mini" /></span>
        <span className="td-card-t"><b>{sol.name}</b><span className="small muted">{versions.length > 1 ? `${sol.range} range · ${nOf(versions.length)}` : sol.products.length > 1 ? SOL().versionLabel(sol, shown) : SOL().summary(sol)}</span>
          {marked.has(`${side}|${shown.id}`) ? <span className="td-rec"><Icon name="seal" size={12} sw={2.2} />Recommended</span> : null}</span>
      </span>
      {fire ? <span className="small">{`Fire class (EN 13501-1): ${fireOf(shown.id) || 'not fire rated'}`}</span> : null}
      <Rating sol={sol} productId={shown.id} configId={it && it.configuration ? it.configuration.id : undefined} />
      {versions.length > 1 ? (
        <select className="select td-select" id={id} value={shown.id} aria-label={`Version of ${sol.name}`} onChange={e => (raw ? onItems(swapTo(p, items, raw.id, e.target.value)) : setPick(e.target.value))}>
          {versions.map(x => <option key={x.id} value={x.id} disabled={!usable.includes(x)}>{`${SOL().versionLabel(sol, x)} · ${nrcSpan(SOL().rating(x.id))}${usable.includes(x) ? '' : ' (no test data for this room)'}`}</option>)}
        </select>
      ) : null}
      <span className="td-card-f">
        {it ? <>
          <Amount it={it} name={sol.name} onSet={n => onItems(setAmountOf(p, items, raw.id, n))} />
          {tooMuch ? <Pill tone="warn" text="More than fits" /> : <Pill tone="good" text="Added" icon="check" />}
          <button type="button" className="iconbtn td-out" aria-label={`Remove ${sol.name}`} onClick={() => onItems(removeFrom(p, items, raw.id))}><Icon name="trash" size={15} sw={1.9} /></button>
        </> : ok ? <button type="button" className="btn btn-secondary btn-sm" aria-label={`Add ${sol.name}`} onClick={() => onItems(addTo(p, items, shown.id, side))}><Icon name="plus" size={15} sw={2.1} />Add</button>
          : <span className="small muted">Its test data does not cover the sounds this room is judged on.</span>}
      </span>
    </li>
  );
}

/* The questions, as the pop-up's first step: every one optional. The room's own figures stand above them, since they
   come first in what is recommended. */
function Ask({ p, value, needed, onChange }: { p: Project; value: Wishes; needed: boolean; onChange: (w: Wishes) => void }) {
  const n = needsOf(p), v = value as any, r = p.room as any, missing = missingOf(p), tight = (['wall', 'ceiling'] as Side[]).filter(s => (v.avoid || []).includes(s));
  const isOn = (q: (typeof QUESTIONS)[number], id: string) => (q.many ? (id === 'none' ? !!v.free : (v[q.id] || []).includes(id)) : v[q.id] === id);
  const press = (q: (typeof QUESTIONS)[number], id: string) => {
    const on = isOn(q, id);
    if (!q.many) { onChange(Object.assign({}, value, { [q.id]: on ? undefined : id })); return; } // pressed again: no answer
    if (q.id === 'problems') { onChange(Object.assign({}, value, { problems: on ? v.problems.filter((x: string) => x !== id) : [...(v.problems || []), id] })); return; }
    if (id === 'none') onChange(Object.assign({}, value, { free: !on, avoid: [], share: undefined }));
    else onChange(Object.assign({}, value, { free: false, avoid: on ? (v.avoid || []).filter((x: string) => x !== id) : [...(v.avoid || []), id], share: Object.assign({}, v.share, { [id]: undefined }) }));
  };
  return (
    <>
      {n ? (
        <div className="ask-facts">
          <span><small>Measured</small><b>{fmt.s(n.measured)}</b></span><span><small>Target</small><b>{fmt.s(n.aim)}</b></span>
          <p>{needed ? `${n.most ? `${n.most.label} need the most help in this room. ` : ''}The measurement and the room decide which products work. Your answers choose among those.` : 'This room does not need treatment. Your answers are kept, and used if that changes.'}</p>
          <p className="ask-room">{`${r.L} × ${r.W} × ${r.H} m · free for panels: ${fmt.m2(freeOn(p, 'wall'))} of wall, ${fmt.m2(freeOn(p, 'ceiling'))} of ceiling`}</p>
        </div>
      ) : null}
      {missing.length ? (
        <div className="ask-miss"><Icon name="alert" size={16} sw={2} /><span><b>{`Not described yet: ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0]}.`}</b> The prediction uses an average there. Describe them for a more exact result.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { S.ui({ sheet: null }); S.go('room'); }}>Open Room Setup</button></div>
      ) : null}
      <div className="ask-grid">
        {QUESTIONS.map((q, i) => (
          <div className="ask-q" key={q.id} role="group" aria-labelledby={`ask-${q.id}`}>
            <h3 id={`ask-${q.id}`}><i aria-hidden="true">{i + 1}</i>{q.title}</h3>
            <p className="small muted">{q.hint}</p>
            <div className="ask-opts">{q.options.map(o => <button type="button" key={o.id} className={cx('ask-o', isOn(q, o.id) && 'is-on')} aria-pressed={isOn(q, o.id)} onClick={() => press(q, o.id)}>{isOn(q, o.id) ? <Icon name="check" size={14} sw={2.4} /> : null}{o.label}</button>)}</div>
            {q.id === 'avoid' ? tight.map(s => (
              <div className="ask-more" key={s} role="group" aria-label={`How much of the ${s === 'wall' ? 'walls' : 'ceiling'} can we use?`}>
                <span>{`How much of the ${s === 'wall' ? 'walls' : 'ceiling'}?`}</span>
                {([[0.5, 'About half'], [0.25, 'About a quarter'], [undefined, 'Not sure']] as [number | undefined, string][]).map(([x, label]) => { const on = (v.share || {})[s] === x; return <button type="button" key={label} className={cx('ask-o', on && 'is-on')} aria-pressed={on} onClick={() => onChange(Object.assign({}, value, { share: Object.assign({}, v.share, { [s]: x }) }))}>{label}</button>; })}
              </div>
            )) : null}
          </div>
        ))}
      </div>
    </>
  );
}
// What the plain pop-up shows, as an option of the other kind: without wishes the three ways are as they always were.
const plainOption = (r: Ready): Option => ({ id: r.id, title: r.title, roles: [], items: r.items, pred: r.pred, meets: r.meets, best: r.best, why: [], absorbs: [] });

export function TreatmentDialog({ p }: { p: Project }) {
  const a = D.assessment(p) as any, t = D.target(p) as any;
  const had = p.treatment.items.length > 0;
  const [tab, setTab] = useState<Tab>('recommended'), [query, setQuery] = useState('');
  const [items, setItems] = useState<any[]>(() => p.treatment.items.map(x => Object.assign({}, x)));
  const [ready, setReady] = useState<Option[] | null>(null), [notes, setNotes] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const needed = !!a && a.available && a.status === 'above';
  // direct: opened from the Treatment page's "What the client wants", to fill in or edit it; Cancel then goes back there.
  const [direct] = useState(() => { const s = S.state.ui.sheet; return !!s && s.kind === 'treat' && !!s.ask; });
  // The answers in use, those being given (the first step, while it is open), and the draft the pop-up filled in by itself.
  const [wish, setWish] = useState<Wishes | null>(() => wishesOf(p)), [asking, setAsking] = useState<Wishes | null>(() => (direct || (needed && !wishesOf(p)) ? startFrom(p, wishesOf(p)) : null)), auto = useRef<string | null>(null);
  const wished = answered(wish);
  const finish = (w: Wishes) => { keepWishes(w); setWish(Object.assign({}, w, { asked: true })); setAsking(null); setTab('recommended'); if (body.current) body.current.scrollTop = 0; };
  // Worked out once the pop-up is on screen: it tries every product of the list in this room.
  const first = JSON.stringify(wish);
  useEffect(() => {
    if (asking) return undefined;
    let on = true;
    setReady(null); setNotes([]);
    const show = (list: Option[], say: string[]) => {
      if (!on) return;
      setReady(list); setNotes(say);
      const best = list.find(r => r.best);
      // The first option goes into the draft, unless there is a plan already or somebody has changed the draft by hand.
      if (best) setItems(was => { if (auto.current === null ? had : sig(was) !== auto.current) return was; auto.current = sig(best.items); return best.items; });
    };
    const go = window.setTimeout(() => {
      if (!needed) show([], []);
      else if (!wished) show(readyMade(p).map(plainOption), []);
      else recommend(p, wish!, () => on).then(r => { if (r) show(r.options, r.notes); }).catch(() => show(readyMade(p).map(plainOption), ['Your answers could not be used this time, so the usual options are shown.']));
    }, 30);
    return () => { on = false; window.clearTimeout(go); };
  }, [first, !asking]);
  const plan = withPlan(p, items), its = D.treatmentItems(plan) as any[], pred = useMemo(() => D.prediction(plan) as any, [items]);
  const cov = D.coverage(plan) as any[], over = (side: Side) => cov.some(c => c.over && (side === 'ceiling' ? /ceiling/i : /wall/i).test(c.placement));
  const marked = useMemo(() => new Set((ready || []).flatMap(r => r.items.map(x => `${sideOf(x.placement)}|${x.productId}`))), [ready]);
  const now = sig(items), reminders = useMemo(() => (needed ? roomNotes(p) : []), [first]), problem = items.length && !cov.some(c => c.over) ? D.planProblem(plan) : null;
  const pickTab = (x: Tab) => { setTab(x); setQuery(''); if (body.current) body.current.scrollTop = 0; };
  const apply = () => {
    const keep = items.some(x => x.id === p.treatment.active) ? p.treatment.active : items.length ? items[items.length - 1].id : null;
    S.state.ui.removed = null;
    S.set('treatment', { items, active: keep });
    S.ui({ sheet: null, catalog: Object.assign({}, S.state.ui.catalog, { view: 'home', query: '', browsing: false }) });
    S.toast(items.length ? 'Treatment applied. Drag any piece in the room to move it.' : 'Treatment removed from the room.');
  };
  const card = (sol: any, side: Side) => <ProductCard key={`${side}|${sol.key}`} p={p} sol={sol} side={side} items={items} tooMuch={over(side)} marked={marked} fire={!!wish && (wish.fire === 'B' || wish.fire === 'rated')} onItems={setItems} />;
  const word = (side: Side) => (side === 'wall' ? 'Wall' : 'Ceiling');

  let content;
  if (!a || !a.available || !t) content = <Note tone="warn">Treatment needs a room, a target and a valid measurement.</Note>;
  else if (tab === 'recommended') {
    const mine = (['ceiling', 'wall'] as Side[]).map(side => ({ side, sols: SOL().all().filter((s: any) => items.some(x => sideOf(x.placement) === side && s.products.some((q: any) => q.id === x.productId))) })).filter(g => g.sols.length);
    content = <>
      <div className="td-wish"><Icon name="list" size={16} sw={2} /><span>{wished ? <><b>The client wants:</b>{` ${wishesText(wish!)}`}</> : needed ? 'Tell the app what the client wants, and it chooses among the products that work.' : 'Note what the client wants. It is kept, and used if this room needs treatment later.'}</span>
        <button type="button" className="btn btn-ghost btn-sm" data-td="wishes" onClick={() => setAsking(startFrom(p, wish))}>{wished ? 'Change' : 'Answer a few questions'}</button></div>
      {had && needed && ready && ready.length && !ready.some(r => sig(r.items) === now) ? <Note tone="info"><b>The treatment you have now is still in place.</b> To change to one of these, press it and then Apply to room.</Note> : null}
      {!needed ? <Note tone={a.status === 'below' ? 'warn' : 'good'}>{a.status === 'below' ? 'This room is already below its target. More sound absorption would make it drier still, so no treatment is recommended.' : 'This room already meets its target, so no treatment is needed. You can still add products from Ceiling or Wall treatment.'}</Note>
        : !ready ? <p className="td-wait muted" role="status">Working out the best treatment for this room…</p>
          : !ready.length ? wished ? null : <Note tone="warn">No product of the list can be worked out for this room. Choose one under Ceiling or Wall treatment.</Note> : (
            <ul className="td-ready">
              {ready.map(r => {
                const on = sig(r.items) === now;
                return (
                  <li key={r.id}>
                    <button type="button" className={cx('td-choice', on && 'is-on')} aria-pressed={on} onClick={() => setItems(r.items)}>
                      <span className="td-choice-h"><b>{r.title}</b>{r.best ? <span className="td-rec"><Icon name="seal" size={12} sw={2.2} />{wished ? 'Suggested first' : 'Best for this room'}</span> : null}{on ? <Icon name="check" size={15} sw={2.4} /> : null}</span>
                      <span className="td-choice-v">{fmt.s(r.pred.predicted)}<small>{piecesText(D.treatmentItems(withPlan(p, r.items)) as any[])}</small></span>
                      {wished ? <span className="td-made">{(D.treatmentItems(withPlan(p, r.items)) as any[]).map(it => <span key={it.id}><span className="sol-mini" aria-hidden="true"><SolutionArt kind={(SOL().ofProduct(it.product.id) || {}).kind} mm={it.product.thickness.mm} variant="mini" /></span><span><b>{(SOL().ofProduct(it.product.id) || it.product).name}</b><small>{`${sideOf(it.placement) === 'ceiling' ? 'On the ceiling' : 'On the walls'} · ${piecesText([it])}`}</small></span></span>)}</span> : null}
                      {r.meets ? null : <span className="td-short"><Icon name="alert" size={13} sw={2.1} />Does not reach the target on its own</span>}
                      {r.absorbs.length ? <span className="td-abs"><span className="td-abs-h">Sound it absorbs, from its test data</span>{r.absorbs.map(x => <span key={x.label}><small>{x.label}</small><i aria-hidden="true"><u style={{ width: `${Math.round(x.share * 100)}%` }} /></i><b>{`${Math.round(x.share * 100)} %`}</b></span>)}</span> : null}
                      {r.why.length ? <ul className="td-why">{r.why.map(w => <li key={w}>{w}</li>)}</ul> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      {notes.map(x => <Note key={x} tone="warn">{x}</Note>)}
      {needed && ready && wished && reminders.length ? <Note tone="info"><b>From Room Setup:</b><ul className="td-notes">{reminders.map(x => <li key={x}>{x}</li>)}</ul></Note> : null}
      {mine.length ? <div className="td-two">{mine.map(g => <section key={g.side}><h3 className="td-group">{g.side === 'ceiling' ? 'On the ceiling' : 'On the walls'}</h3><ul className="td-list">{g.sols.map((s: any) => card(s, g.side))}</ul></section>)}</div> : null}
    </>;
  } else {
    const side = tab, fits = (s: any) => s.surfaces.includes(word(side)), found: any[] = (query.trim() ? SOL().search(query) : SOL().all()).filter(fits);
    const groups: any[] = SOL().CATEGORIES.map((c: any) => ({ c, sols: found.filter(s => s.category === c.id) })).filter((g: any) => g.sols.length);
    // Choosing by hand stays free; what goes against an answer is said, never hidden.
    const against = [wish && wish.place && wish.place !== 'both' && wish.place !== side ? `The client wants ${wish.place === 'wall' ? 'walls' : 'the ceiling'} only.` : null, side === 'ceiling' && wish && (wish.avoid || []).includes('hanging') ? 'The client wants nothing hanging: clouds hang below the ceiling.' : null, wish && (wish.fire === 'B' || wish.fire === 'rated') ? `A fire rating is required${wish.fire === 'B' ? ' (class B or better)' : ''}: each product shows its class.` : null].filter(Boolean).join(' ');
    content = <>
      {against ? <Note tone="info">{`${against} You can still choose here.`}</Note> : null}
      <label className="search td-search" htmlFor="td-q"><Icon name="search" size={16} sw={2} /><input id="td-q" type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, range, thickness or weight" autoComplete="off" aria-label={`Search ${side} products`} /></label>
      {groups.length ? groups.map(g => <section key={g.c.id}><h3 className="td-group">{g.c.name}</h3><ul className="td-list is-three">{g.sols.map((s: any) => card(s, side))}</ul></section>)
        : <div className="cat-empty">No products match. Try fewer words.</div>}
    </>;
  }
  const v = pred && pred.verdict;
  if (asking) return (
    <aside className="sheet sheet-pop sheet-treat is-ask" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <header className="sheet-h">
        <div className="td-title"><h2 id="sheet-title">What does the client want?</h2><span className="small muted">A few quick questions. All optional, and you can change them later.</span></div>
        <button type="button" className="iconbtn" id="sheet-close" data-action="closeSheet" aria-label="Close"><Icon name="x" size={18} sw={2} /></button>
      </header>
      <div className="sheet-b"><Ask p={p} value={asking} needed={needed} onChange={setAsking} /></div>
      <footer className="ask-foot">
        {direct ? <button type="button" className="btn btn-ghost" data-action="closeSheet">Cancel</button> : wish ? <button type="button" className="btn btn-ghost" onClick={() => setAsking(null)}>Cancel</button> : <button type="button" className="btn btn-ghost" onClick={() => finish({})}>Skip for now</button>}
        <button type="button" className="btn btn-primary" onClick={() => finish(asking)}>Continue<Icon name="arrowR" size={16} sw={2} /></button>
      </footer>
    </aside>
  );
  return (
    <aside className="sheet sheet-pop sheet-treat" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <header className="sheet-h">
        <div className="td-title"><h2 id="sheet-title">Choose acoustic treatment</h2>{t ? <span className="small muted">{`${(p as any).project?.name || (p.room as any).name || 'This room'} · target ${goalText(t)}`}</span> : null}</div>
        <button type="button" className="iconbtn" id="sheet-close" data-action="closeSheet" aria-label="Close"><Icon name="x" size={18} sw={2} /></button>
      </header>
      <div className="sheet-b" ref={body}>
        <div className="td-tabs" role="group" aria-label="How to choose">
          {TABS.map(x => (
            <button type="button" key={x.id} className={cx('td-tab', tab === x.id && 'is-on')} aria-pressed={tab === x.id} onClick={() => pickTab(x.id)}>
              <span className="td-tab-i"><Icon name={x.icon} size={19} sw={1.9} /></span><span><b>{x.title}</b><span className="small muted">{x.sub}</span></span>
            </button>
          ))}
        </div>
        {content}
        <CoverageWarning cov={cov} />
        {problem ? <Note tone="info">{problem}</Note> : null}
      </div>
      <footer className="td-foot">
        <span className="td-stat"><span>Now</span><b>{a && isNum(a.rt) ? fmt.s(a.rt) : '—'}</b></span>
        <span className="td-stat"><span>After this treatment</span><b data-td="after">{pred ? fmt.s(pred.predicted) : items.length ? '—' : a && isNum(a.rt) ? fmt.s(a.rt) : '—'}</b></span>
        <span className="td-stat"><span>Target</span><b>{t ? (t.preferred != null ? fmt.s(t.preferred) : `≤ ${fmt.s(t.max)}`) : '—'}</b></span>
        <span className="td-stat"><span>Amount</span><b>{piecesText(its)}</b></span>
        {pred ? <ResultPill st={pred.predictedStatus} near={!!(v && v.near)} /> : null}
        <button type="button" className="btn btn-primary td-apply" disabled={!items.length && !had} onClick={apply}>{items.length || !had ? 'Apply to room' : 'Remove treatment'}<Icon name="arrowR" size={16} sw={2} /></button>
      </footer>
    </aside>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */
