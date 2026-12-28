/* "Choose acoustic treatment": the pop-up of the Treatment step, laid out as in the Estimate app (Lighter RT60): three
   ways to choose (recommended, ceiling, walls), the products with how many of each, and what the choice does to the
   room along the bottom. It works on a draft (src/ui/choose.ts); nothing in the project changes until "Apply to room".
   The shell shows it as a panel (ui.sheet { kind: 'treat' }), so Escape, the cross and a click beside it close it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { am, cx, D, fmt, isNum, S, TGT } from '../lib';
import type { Project } from '../am';
import { addTo, type Ready, readyMade, removeFrom, setAmountOf, sideOf, type Side, swapTo, testedHere, withPlan } from './choose';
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
function ProductCard({ p, sol, side, items, tooMuch, marked, onItems }: { p: Project; sol: any; side: Side; items: any[]; tooMuch: boolean; marked: Set<string>; onItems: (next: any[]) => void }) {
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

export function TreatmentDialog({ p }: { p: Project }) {
  const a = D.assessment(p) as any, t = D.target(p) as any;
  const had = p.treatment.items.length > 0;
  const [tab, setTab] = useState<Tab>('recommended'), [query, setQuery] = useState('');
  const [items, setItems] = useState<any[]>(() => p.treatment.items.map(x => Object.assign({}, x)));
  const [ready, setReady] = useState<Ready[] | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const needed = !!a && a.available && a.status === 'above';
  // Worked out once the pop-up is on screen: it tries every product of the list in this room.
  useEffect(() => {
    const go = window.setTimeout(() => {
      const list = needed ? readyMade(p) : [];
      setReady(list);
      const best = list.find(r => r.best);
      if (!had && best) setItems(best.items);
    }, 30);
    return () => window.clearTimeout(go);
  }, []);
  const plan = withPlan(p, items), its = D.treatmentItems(plan) as any[], pred = useMemo(() => D.prediction(plan) as any, [items]);
  const cov = D.coverage(plan) as any[], over = (side: Side) => cov.some(c => c.over && (side === 'ceiling' ? /ceiling/i : /wall/i).test(c.placement));
  const marked = useMemo(() => new Set((ready || []).flatMap(r => r.items.map(x => `${sideOf(x.placement)}|${x.productId}`))), [ready]);
  const sig = (l: any[]) => JSON.stringify(l.map(x => [x.productId, x.quantity, x.areaM2, x.size, x.placement]));
  const now = sig(items), problem = items.length && !cov.some(c => c.over) ? D.planProblem(plan) : null;
  const pickTab = (x: Tab) => { setTab(x); setQuery(''); if (body.current) body.current.scrollTop = 0; };
  const apply = () => {
    const keep = items.some(x => x.id === p.treatment.active) ? p.treatment.active : items.length ? items[items.length - 1].id : null;
    S.state.ui.removed = null;
    S.set('treatment', { items, active: keep });
    S.ui({ sheet: null, catalog: Object.assign({}, S.state.ui.catalog, { view: 'home', query: '', browsing: false }) });
    S.toast(items.length ? 'Treatment applied. Drag any piece in the room to move it.' : 'Treatment removed from the room.');
  };
  const card = (sol: any, side: Side) => <ProductCard key={`${side}|${sol.key}`} p={p} sol={sol} side={side} items={items} tooMuch={over(side)} marked={marked} onItems={setItems} />;
  const word = (side: Side) => (side === 'wall' ? 'Wall' : 'Ceiling');

  let content;
  if (!a || !a.available || !t) content = <Note tone="warn">Treatment needs a room, a target and a valid measurement.</Note>;
  else if (tab === 'recommended') {
    const mine = (['ceiling', 'wall'] as Side[]).map(side => ({ side, sols: SOL().all().filter((s: any) => items.some(x => sideOf(x.placement) === side && s.products.some((q: any) => q.id === x.productId))) })).filter(g => g.sols.length);
    content = <>
      {!needed ? <Note tone={a.status === 'below' ? 'warn' : 'good'}>{a.status === 'below' ? 'This room is already below its target. More sound absorption would make it drier still, so no treatment is recommended.' : 'This room already meets its target, so no treatment is needed. You can still add products from Ceiling or Wall treatment.'}</Note>
        : !ready ? <p className="td-wait muted" role="status">Working out the best treatment for this room…</p>
          : !ready.length ? <Note tone="warn">No product of the list can be worked out for this room. Choose one under Ceiling or Wall treatment.</Note> : (
            <ul className="td-ready">
              {ready.map(r => {
                const on = sig(r.items) === now;
                return (
                  <li key={r.id}>
                    <button type="button" className={cx('td-choice', on && 'is-on')} aria-pressed={on} onClick={() => setItems(r.items)}>
                      <span className="td-choice-h"><b>{r.title}</b>{r.best ? <span className="td-rec"><Icon name="seal" size={12} sw={2.2} />Best for this room</span> : null}{on ? <Icon name="check" size={15} sw={2.4} /> : null}</span>
                      <span className="td-choice-v">{fmt.s(r.pred.predicted)}<small>{piecesText(D.treatmentItems(withPlan(p, r.items)) as any[])}</small></span>
                      {r.meets ? null : <span className="td-short"><Icon name="alert" size={13} sw={2.1} />Does not reach the target on its own</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      {mine.length ? <div className="td-two">{mine.map(g => <section key={g.side}><h3 className="td-group">{g.side === 'ceiling' ? 'On the ceiling' : 'On the walls'}</h3><ul className="td-list">{g.sols.map((s: any) => card(s, g.side))}</ul></section>)}</div> : null}
    </>;
  } else {
    const side = tab, fits = (s: any) => s.surfaces.includes(word(side)), found: any[] = (query.trim() ? SOL().search(query) : SOL().all()).filter(fits);
    const groups: any[] = SOL().CATEGORIES.map((c: any) => ({ c, sols: found.filter(s => s.category === c.id) })).filter((g: any) => g.sols.length);
    content = <>
      <label className="search td-search" htmlFor="td-q"><Icon name="search" size={16} sw={2} /><input id="td-q" type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by name, range, thickness or weight" autoComplete="off" aria-label={`Search ${side} products`} /></label>
      {groups.length ? groups.map(g => <section key={g.c.id}><h3 className="td-group">{g.c.name}</h3><ul className="td-list is-three">{g.sols.map((s: any) => card(s, side))}</ul></section>)
        : <div className="cat-empty">No products match. Try fewer words.</div>}
    </>;
  }
  const v = pred && pred.verdict;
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
