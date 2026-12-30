/* Step 8 · Treatment — build a treatment plan: one or more products, each in one of its tested configurations, with its
   own amount and placement. Product data comes only from AM.services.catalog; the project keeps the plan
   (js/stages/treatment.js). The prediction adds every item's own area × α band by band. */
import { useEffect, useRef, useState } from 'react';
import { acoustics, am, CAT, D, DEMO, EVAL, cx, fmt, isNum, RA, S, SURF, TGT, ui } from '../lib';
import type { Ctx, PrimaryAction, Project } from '../am';
import { MountArt, RoomPreview, SolutionArt } from '../ui/solutions';
import { createRoom3D, keepAngle, keptAngle, type Piece3D, type Room3D, type View3D } from '../ui/room3d';
import { ViewerDock } from '../ui/viewerDock';
import { BOX, pickedText, snapshotOf } from '../ui/roomSnapshot';
import { arrangeForMe, canRedo, canUndo, type Laid, movedByHand, planMoves, redoMove, redoText, undoMove, undoText } from '../ui/arrange';
import { lookOf } from '../ui/looks';
import { addSpeaker, dropSound, hasSpeaker, placeOf, type Place, removeSpeaker, setPlace, soundOf, type Sounds, share, soundsOf, soundTo, toggle } from '../ui/sound';
import { SizeChangeNote } from '../ui/blocks';
import { answered, wishesOf, wishesText } from '../ui/prefer';
import { piecesText } from '../ui/TreatmentDialog';
import { AmountSlider, amountWords, Btn, Card, Chart, CoverageWarning, Icon, Kv, KvNote, Legend, More, Note, NoteActions, Pill, QtyStepper, ResultPill, SelectInput, SubH, TableWrap, whereWords } from '../ui/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const variantText = (p: any) => [p.category, p.finish, p.gsm.raw && `${p.gsm.raw} GSM`, p.thickness.raw && `${p.thickness.raw} mm`, p.size.raw].filter(Boolean).join(' · ');
const trimNum = am.util.trimNum;

const FlagList = ({ flags }: { flags: any[] }) => (!flags.length ? null : (
  <ul className="flags">{flags.map((f, i) => <li className={`flag flag-${f.severity}`} key={i}><Icon name={f.severity === 'warning' ? 'alert' : 'info'} size={14} sw={2} /><span>{f.message}</span></li>)}</ul>
));

/* ---------- the solutions explorer: categories → products → one product, the selection kept throughout ----------
   AM.services.solutions groups the catalogue: everyday categories, and each product's versions under one name. Moving
   between the views is screen state (ui.catalog); what is chosen is the plan, so nothing is lost on the way. */
const SOL = () => (am.services as any).solutions;
const nrcText = (s: any): string | null => SOL().nrcText(s);
const solOf = (it: any) => SOL().ofProduct(it.product.id);
const chosenIn = (p: Project, sol: any) => D.treatmentItems(p).filter((it: any) => sol.products.some((x: any) => x.id === it.product.id));
/* The bands a version's tests leave without a value, of those this room is judged in (none: it can be predicted here):
   the fewest over its tested mountings. */
function missingFor(p: Project, product: any): number[] {
  const used: number[] = D.summaryBands(p), cfgs: any[] = CAT.getAcousticConfigurations(product.id);
  if (!cfgs.length) return used;
  return cfgs.map(c => used.filter(f => CAT.getOctaveAbsorption(c.id, DEMO.BANDS).missing.includes(f))).sort((x, y) => x.length - y.length)[0];
}

const mmText = (t: [number, number] | null) => (!t ? null : t[0] === t[1] ? `${t[0]} mm` : `${t[0]}–${t[1]} mm`);
const nOf = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

function SolutionCard({ p, sol }: { p: Project; sol: any }) {
  const mine = chosenIn(p, sol).length, nrc = nrcText(sol), cls = SOL().classText(sol);
  return (
    <li>
      <button type="button" className={mine ? 'sol-card is-chosen' : 'sol-card'} data-action="solOpen" data-value={sol.key}>
        <span className="sol-pic"><SolutionArt kind={sol.kind} mm={sol.thickness ? sol.thickness[1] : null} /></span>
        <span className="sol-body">
          <span className="sol-name">{sol.name}</span>
          <span className="sol-meta">{SOL().summary(sol)}</span>
          <span className="sol-tags"><span className="chip-sm">{SOL().whereText(sol)}</span>{cls ? <span className="chip-sm">{cls}</span> : null}{nrc ? <span className="chip-sm">{nrc}</span> : null}</span>
          <span className="sol-col-foot"><span>{sol.products.length > 1 ? nOf(sol.products.length, 'version') : '1 version'}</span><span className="sol-go">View<Icon name="arrowR" size={14} sw={2.2} /></span></span>
        </span>
        {mine ? <span className="sol-chosen"><Icon name="check" size={13} sw={2.6} />In your selection</span> : null}
      </button>
    </li>
  );
}

/* A category as a catalogue collection: a drawing of a typical product in it, its name, what it is, the finishes of its
   products (from the data), how many there are. */
const CATEGORY_ART: Record<string, string> = { clouds: 'cloud-hex', panels: 'printed', textured: 'fluted', tiles: 'tiles', wallpaper: 'roll', wool: 'wool' };
const WHERE_SHORT: Record<string, string> = { ceiling: 'Ceiling', wall: 'Walls', both: 'Walls and ceilings' };
function CategoryCard({ p, c }: { p: Project; c: any }) {
  const list: any[] = SOL().byCategory(c.id), chosen = list.filter((s: any) => chosenIn(p, s).length).length;
  const finishes = [...new Set(list.flatMap((s: any) => s.finishes))].join(' / ');
  return (
    <li>
      <button type="button" className="sol-col" data-action="solCategory" data-value={c.id}>
        <span className="sol-pic">
          <SolutionArt kind={CATEGORY_ART[c.id] || (list[0] && list[0].kind) || 'panel'} />
          <span className="sol-col-where">{WHERE_SHORT[c.where] || ''}</span>
          {chosen ? <span className="sol-chosen"><Icon name="check" size={13} sw={2.6} />{`${chosen} chosen`}</span> : null}
        </span>
        <span className="sol-col-body">
          <span className="sol-col-name">{c.name}</span>
          <span className="sol-col-sub">{c.purpose}</span>
          {finishes ? <span className="sol-col-fin">{finishes}</span> : null}
          <span className="sol-col-foot"><span>{nOf(list.length, 'product')}</span><span className="sol-go">View products<Icon name="arrowR" size={14} sw={2.2} /></span></span>
        </span>
      </button>
    </li>
  );
}

// The search box writes screen state (data-uibind), not project data.
function SearchBox({ value }: { value: string }) {
  return <input id="cat-q" type="text" data-uibind="catalog.query" defaultValue={value} placeholder="Search by name, range, thickness or weight" autoComplete="off" aria-label="Search all products" />;
}

function ProductPage({ ctx, sol }: { ctx: Ctx; sol: any }) {
  const p = ctx.project, S = SOL(), c = ctx.state.ui.catalog;
  const mine = chosenIn(p, sol), active = mine.find((it: any) => it.id === p.treatment.active) || mine[0] || null;
  const shown = active ? active.product : (sol.products.find((x: any) => x.id === c.variant) || sol.products[0]);
  const nrc = nrcText(sol), gap = missingFor(p, shown);
  // Versions (thickness, weight, size): chips, or a list when there are many.
  const versions = sol.products.length < 2 ? null : sol.products.length > 8
    ? <SelectInput id="sol-version" label="Version" changeAction="solVariant" value={shown.id} options={sol.products.map((x: any) => ({ value: x.id, label: S.versionLabel(sol, x) }))} />
    : (
      <div className="sol-versions" role="group" aria-label="Version">
        <span className="as-k">Version</span>
        <div className="chips">{sol.products.map((x: any) => { const no = missingFor(p, x).length > 0; return <button type="button" key={x.id} className={no ? 'chip is-nodata' : 'chip'} data-action="solVariant" data-value={x.id} aria-pressed={x.id === shown.id} title={no ? 'Its test has no value in a band this room is judged on' : undefined}>{S.versionLabel(sol, x)}{no ? ' · no test data here' : ''}</button>; })}</div>
      </div>
    );
  // The facts row, as in a catalogue: all from the data.
  const cat = S.CATEGORIES.find((x: any) => x.id === sol.category), thick = shown.thickness && isNum(shown.thickness.mm) ? shown.thickness.mm : null;
  // A mounting picked before the product is added (screen state); used when it is added.
  const cfgsShown: any[] = CAT.getAcousticConfigurations(shown.id), picked = !active && c.config && cfgsShown.some((x: any) => x.id === c.config) ? c.config : null;
  const specs: [string, string][] = [
    ['Finish', S.finishText(sol) || 'Not stated'],
    ['Thickness', mmText(S.thicknessOf(sol)) || 'Not stated'],
    ['NRC', nrc ? nrc.replace(/^(Tested )?NRC /, '') : 'Not stated'],
    ['Mounting', nOf(cfgsShown.length, 'tested way')],
  ];
  return (
    <div className="sol-product">
      <div className="sol-hero">
        <figure className="sol-stage">
          <SolutionArt kind={sol.kind} mm={thick} variant="hero" />
          <figcaption>{`Drawing for illustration${sol.products.length > 1 ? `, shown at ${S.versionLabel(sol, shown)}` : ''}. Thicker versions are drawn deeper.`}</figcaption>
        </figure>
        <div className="sol-hero-t">
          <span className="sol-eyebrow">{`${cat ? cat.name : 'Product'} · ${sol.range} range`}{active ? <span className="sol-chosen"><Icon name="check" size={13} sw={2.6} />In your selection</span> : null}</span>
          <h3 className="sol-title is-big">{sol.name}<span className="sol-title-2">{S.whereText(sol)}</span></h3>
          <dl className="sol-specs">{specs.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          {versions}
          {sol.types && sol.types.length > 1 ? <p className="small muted">{`Types ${sol.types.slice(0, -1).join(', ')} and ${sol.types[sol.types.length - 1]} are versions of this product. Pick a type under Version and compare their tested absorption under How it is mounted.`}</p> : null}
          <p className="small muted">{`Sizes: ${shown.size.raw || 'not stated in the source'}`}</p>
          {gap.length ? <Note tone="warn">{`This version's test has no absorption value at ${fmt.hzList(gap)}, which this room is judged on, so its effect cannot be predicted here. Choose another version${sol.products.length > 1 ? '' : ' or another product'}.`}</Note> : null}
        </div>
      </div>
      {gap.length ? null : <MountingPicker p={p} product={shown} active={active} picked={picked} richer={sol.products.filter((x: any) => x.id !== shown.id && CAT.getAcousticConfigurations(x.id).length > cfgsShown.length).map((x: any) => S.versionLabel(sol, x))} />}
      {active ? <>
        <ProductDetails sel={active} refBand={DEMO.REFERENCE_BAND} />
        <div className="sol-actions">
          <Btn action="removeItem" value={active.id} variant="ghost" icon="trash">Remove from my selection</Btn>
          <Btn action="closeDetails" icon="check">Done</Btn>
        </div>
      </> : (
        <div className="sol-add">
          <div className="sol-add-t"><b>Not in your selection yet</b><span className="small muted">{picked ? 'Add it, mounted as you picked above, and the app works out how much your room needs. You can change both afterwards.' : 'Add it, and the app picks the best mounting and works out how much your room needs. You can change both afterwards.'}</span></div>
          <Btn action="solAdd" value={shown.id} variant="primary" icon="plus" reason={gap.length ? 'This version has no test data for a band this room is judged on. Choose another version.' : undefined}>Add to my selection</Btn>
        </div>
      )}
    </div>
  );
}

function Explorer({ ctx }: { ctx: Ctx }) {
  const p = ctx.project, c = ctx.state.ui.catalog, S = SOL();
  const view = c.view || 'home', cat = S.CATEGORIES.find((x: any) => x.id === c.cat) || null, sol = c.group ? S.get(c.group) : null;
  let body;
  if (view === 'product' && sol) body = <ProductPage ctx={ctx} sol={sol} />;
  else if (view === 'category' && cat) {
    body = <>
      <div className="sol-head"><span className="sol-mini is-head" aria-hidden="true"><SolutionArt kind={CATEGORY_ART[cat.id] || 'panel'} variant="mini" /></span><div><span className="sol-eyebrow">{`${WHERE_SHORT[cat.where] || ''} · ${nOf(S.byCategory(cat.id).length, 'product')}`}</span><h3 className="sol-title">{cat.name}</h3><p className="small muted">{cat.purpose}</p></div></div>
      <ul className="sol-grid">{S.byCategory(cat.id).map((s: any) => <SolutionCard key={s.key} p={p} sol={s} />)}</ul>
    </>;
  } else {
    const q = String(c.query || '').trim(), found: any[] | null = q ? S.search(q) : null;
    body = <>
      <label className="search sol-search" htmlFor="cat-q"><Icon name="search" size={16} sw={2} /><SearchBox value={c.query} /></label>
      {found
        ? (found.length ? <><p className="small muted">{`${found.length} product${found.length === 1 ? '' : 's'} found`}</p><ul className="sol-grid">{found.map((s: any) => <SolutionCard key={s.key} p={p} sol={s} />)}</ul></>
          : <div className="cat-empty">No products match. Try fewer words, or choose a category.</div>)
        : <ul className="sol-cats">{S.CATEGORIES.map((x: any) => <CategoryCard key={x.id} p={p} c={x} />)}</ul>}
    </>;
  }
  return (
    <section className="card sol" id="solutions" aria-label="Acoustic solutions">
      <div className="sol-top">
        <div className="sol-where">
          <nav className="sol-crumbs" aria-label="Where you are in the products">
            {view === 'home' ? <span aria-current="page">All solutions</span> : <button type="button" data-action="solHome"><Icon name="chevL" size={15} sw={2.2} />All solutions</button>}
            {cat && view !== 'home' ? <><Icon name="chevR" size={14} sw={2} />{view === 'category' ? <span aria-current="page">{cat.name}</span> : <button type="button" data-action="solCategory" data-value={cat.id}>{cat.name}</button>}</> : null}
            {sol && view === 'product' ? <><Icon name="chevR" size={14} sw={2} /><span aria-current="page">{sol.name}</span></> : null}
          </nav>
          <span className="small muted">{`${S.all().length} products, each with tested sound absorption`}</span>
        </div>
        {/* Official UniVicoustic websites, in a new tab. Links only: nothing from this project is sent to them, and a
            product is used here only when it is chosen in this list (the prediction uses its tested data). */}
        <div className="sol-links" role="group" aria-label="Univicoustic websites">
          <a className="btn btn-secondary sol-link" href={am.brand.links.catalogue} target="_blank" rel="noopener noreferrer"
            title="Opens the Univicoustic product catalogue in a new tab. Nothing from this project is sent to it." aria-label="Product catalogue (opens in a new tab)">
            <Icon name="panels" size={16} sw={2} />Product catalogue<span className="ext-arrow" aria-hidden="true">↗</span>
          </a>
          <a className="btn btn-secondary sol-link is-config" href={am.brand.links.configurator} target="_blank" rel="noopener noreferrer"
            title="Opens the Univicoustic panel and wall configurator in a new tab, where you sign in. It does not receive this room, the products or the results." aria-label="Wall configurator (opens in a new tab)">
            <Icon name="wall" size={16} sw={2} />Wall configurator<span className="ext-arrow" aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
      {body}
    </section>
  );
}

/* ---------- how it is mounted: every tested way for the version shown, side by side ----------
   Each mounting is a tested configuration from the source: a cut-through drawing, its name in plain words, how much
   it absorbs of low sounds, voices and high sounds (its octave-band α, AM.derive.SOUND_GROUPS) and its NRC. In the
   selection a choice changes the item's mounting (pickConfig) and the amounts are worked out again; before the
   product is added it is kept for when it is (solMount). A mounting without a test value in a band this room is
   judged on cannot be predicted, so it cannot be chosen. */
function mountTitle(k: any): string {
  if (k.mounting === 'Direct fix') return k.backing ? 'Fixed flat, on a backing panel' : 'Fixed flat to the surface';
  if (k.mounting === 'Air gap') {
    const fill = k.cavityFill ? `, filled with ${k.cavityFill.material}${isNum(k.cavityFill.thicknessMm) ? ` (${trimNum(k.cavityFill.thicknessMm)} mm)` : ''}` : '';
    return `${isNum(k.airGapMm) ? `${trimNum(k.airGapMm)} mm air gap` : 'Air gap'} behind it${fill}`;
  }
  return k.backing ? 'On a backing panel' : 'How it was tested is not stated';
}
const mountExtras = (k: any): string[] => [
  k.backing ? `Backing: ${k.backing.description}${isNum(k.backing.thicknessMm) ? ` ${trimNum(k.backing.thicknessMm)} mm` : ''}` : null,
  k.sourceFacing ? String(k.sourceFacing).replace(/^./, (ch: string) => ch.toUpperCase()) : null,
].filter(Boolean) as string[];
function absorbsBy(cfgId: string) {
  const oct = CAT.getOctaveAbsorption(cfgId, DEMO.BANDS).values, groups: any[] = (D as any).SOUND_GROUPS || [];
  return groups.map(g => { const v = g.bands.map((f: number) => oct[f]).filter(isNum); return { id: g.id, label: g.label, v: v.length ? v.reduce((s: number, x: number) => s + x, 0) / v.length : null }; });
}
function MountingPicker({ p, product, active, picked, richer }: { p: Project; product: any; active: any; picked: string | null; richer: string[] }) {
  const cfgs: any[] = CAT.getAcousticConfigurations(product.id), used: number[] = D.summaryBands(p);
  if (!cfgs.length) return null;
  const current = active && active.configuration ? active.configuration.id : null, rec = active ? active.recommendedConfig : null, one = cfgs.length === 1;
  const on = (id: string) => one || (active ? current === id : picked === id);
  const sub = one ? `This version was tested one way only.${richer.length ? ` More ways were tested for ${richer.join(', ')}: choose that version above to see them.` : ''}`
    : active ? (current && current === rec ? `${cfgs.length} tested ways for this version. The app picked the best one for your room; choose another if it will be installed differently.` : `${cfgs.length} tested ways for this version. You picked this one; the app's best for your room is marked.`)
      : `${cfgs.length} tested ways for this version. The app picks the best one for your room when you add it, or choose one yourself if you know how it will be installed.`;
  return (
    <Card icon="wall" title="How it is mounted" sub={sub} cls="mt-card" id="mounting"
      right={active && rec && current !== rec ? <Btn action="pickConfig" value={rec} size="sm" cls="btn-wrap">Use the app's choice</Btn> : null}>
      {one ? null : <p className="small muted">An air gap or a filling behind a panel usually helps it absorb lower sounds, and needs more depth on the wall. The bars show how much of the sound each tested way absorbs.</p>}
      <ul className="mt-grid" role="list">
        {!active && !one ? (
          <li>
            <button type="button" className="mt mt-auto" data-action="solMount" data-value="" aria-pressed={!picked}>
              <span className="mt-on" aria-hidden="true"><Icon name="check" size={13} sw={2.6} /></span>
              <span className="mt-pic"><Icon name="seal" size={30} sw={1.6} /></span>
              <span className="mt-body">
                <span className="mt-title">Let the app choose</span>
                <span className="small muted">It tries every tested way in your room and keeps the one that reaches the target with the least material.</span>
              </span>
            </button>
          </li>
        ) : null}
        {cfgs.map(x => {
          const miss = used.filter(f => CAT.getOctaveAbsorption(x.id, DEMO.BANDS).missing.includes(f)), warn = x.flags.filter((f: any) => f.severity === 'warning').length;
          const extras = mountExtras(x.condition);
          return (
            <li key={x.id}>
              <button type="button" className="mt" data-action={active ? 'pickConfig' : 'solMount'} data-value={x.id} aria-pressed={on(x.id)} disabled={miss.length > 0 || (one && !active)}
                title={miss.length ? `Its test has no value at ${fmt.hzList(miss)}, which this room is judged on` : undefined}>
                <span className="mt-on" aria-hidden="true"><Icon name="check" size={13} sw={2.6} /></span>
                <span className="mt-pic"><MountArt cond={x.condition} /></span>
                <span className="mt-body">
                  <span className="mt-title">{mountTitle(x.condition)}</span>
                  {x.id === rec ? <span className="mt-rec"><Icon name="seal" size={12} sw={2.2} />Best for this room</span> : null}
                  {extras.length ? <span className="cfg-chips">{extras.map((t, i) => <span className="chip-sm" key={i}>{t}</span>)}</span> : null}
                  <span className="mt-bars" aria-label="How much of the sound it absorbs">
                    {absorbsBy(x.id).map(g => (
                      <span className="mt-bar" key={g.id}>
                        <span className="mt-bk">{g.label}</span>
                        <span className="mt-track"><i style={{ width: `${g.v != null ? Math.round(Math.min(1, g.v) * 100) : 0}%` }} /></span>
                        <span className="mt-bv">{g.v != null ? `${Math.round(Math.min(1, g.v) * 100)} %` : '—'}</span>
                      </span>
                    ))}
                  </span>
                  <span className="mt-foot">{[`NRC ${x.ratings.nrc != null ? x.ratings.nrc.toFixed(2) : '—'}`, warn ? `${warn} to check in the test data` : null, miss.length ? `no test value at ${fmt.hzList(miss)}` : null].filter(Boolean).join(' · ')}</span>
                  <span className="mt-src">{`As tested: ${x.label}`}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/* ---------- selected product, its configurations, and the chosen configuration's α(f) ---------- */
function ProductDetails({ sel, refBand }: { sel: any; refBand: number }) {
  const p = sel.product, c = sel.configuration, cfgs: any[] = CAT.getAcousticConfigurations(p.id);
  const columns = CAT.getColumns();
  const noteFor = (defs: any[], key: string) => (defs.find(d => d.key === key) || { notes: [] }).notes;
  let detail;
  if (c) {
    const fr: any[] = CAT.getFrequencyResponse(c.id);
    // The prediction works in octave bands: each octave's α is the mean of its three one-third-octave values, ≤ 1.00.
    const oct = CAT.getOctaveAbsorption(c.id, DEMO.BANDS);
    const grouped = DEMO.BANDS.flatMap((f: number) => oct.thirds[f]).join() === fr.map(x => x.f).join();
    const octCell = (f: number) => (oct.values[f] != null ? oct.values[f].toFixed(2) : <span className="cell-missing">—</span>);
    const above1 = fr.some(x => x.alpha != null && x.alpha > 1);
    detail = (
      <div className="cfg-detail">
        <SubH>{`Sound absorption by frequency · ${c.label}`}</SubH>
        <Chart type="bands" spec={{ freqs: fr.map(x => x.f), series: [{ label: 'α', kind: 'material', values: fr.map(x => x.alpha) }], emphasis: fr.map(x => x.f), ticks: DEMO.BANDS, label: refBand, digits: 2, unit: '', step: 0.25, height: 210, yTitle: 'α', missingText: 'no usable value in the source', aria: `Absorption coefficient by one-third-octave band, ${c.label}` }} height={210} />
        <Legend items={[['material', 'α as tested, one-third-octave bands']]} />
        <TableWrap>
          <table className="tbl alpha-tbl">
            <thead><tr><th>Hz</th>{fr.map(x => <th className="r" key={x.f}>{x.f}</th>)}</tr></thead>
            <tbody>
              <tr><td>α</td>{fr.map(x => <td className="r" key={x.f}>{x.alpha != null ? x.alpha.toFixed(2) : <span className="cell-missing" title="Not given in the test data">—</span>}</td>)}</tr>
              {grouped ? <tr className="alpha-oct"><td>Octave α used</td>{DEMO.BANDS.map((f: number) => <td className="is-used" colSpan={3} key={f}><span className="muted">{f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`}</span>{' '}{octCell(f)}</td>)}</tr> : null}
            </tbody>
          </table>
        </TableWrap>
        {grouped ? null : <p className="small">{'Octave-band α used by the prediction: '}{DEMO.BANDS.map((f: number, i: number) => <span key={f}>{i ? ' · ' : ''}{`${fmt.hz(f)} `}{octCell(f)}</span>)}</p>}
        <p className="small muted">{`The prediction uses one α per octave band: the mean of the three one-third-octave values inside it, at most 1.00 (as ISO 11654 forms the practical absorption coefficient).${above1 ? ' Values above 1.00 are as reported by the test, which is common in reverberation-room measurements; no surface absorbs more sound than reaches it.' : ''}`}</p>
        <FlagList flags={[...p.flags, ...c.flags]} />
        <div className="src"><Icon name="doc" size={14} sw={1.9} /><span>{`Certificate ${c.test.certificate || '—'} · ${c.test.method || 'Method not stated'}${c.test.lab ? `, ${c.test.lab}` : ''} · NRC ${c.ratings.nrc != null ? c.ratings.nrc.toFixed(2) : '—'} as per test report`}</span></div>
      </div>
    );
  } else {
    detail = <Note tone="warn">{`This product was tested in ${cfgs.length} ways. Choose how it is mounted above.`}</Note>;
  }
  const noted = (x: any, defs: any[]) => <>{x.value || '—'}{[...x.notes, ...noteFor(defs, x.key)].map((n: string, i: number) => <KvNote key={i}>{n}</KvNote>)}</>;
  // The tested result of the mounting in use (chosen under "How it is mounted"), then the full test data.
  return (
    <Card icon="doc" title="Test results" sub={c ? `As tested: ${c.label}` : variantText(p)} cls="card-product">
      {c ? (
        <Kv rows={[
          ['NRC', c.ratings.nrc != null ? c.ratings.nrc.toFixed(2) : '—', 'is-strong'],
          c.ratings.alphaW != null ? ['αw', `${c.ratings.alphaW.toFixed(2)}${c.ratings.nrcClass.grade && !SOL().rating(p.id).catalogue ? ` · Class ${c.ratings.nrcClass.grade}` : ''}`] : null,
          ['Certificate', c.test.certificate || 'No certificate number'],
        ]} />
      ) : null}
      <More summary="Show the test data">
        <Kv rows={[
          ['Thickness', p.thickness.mm != null ? <>{`${trimNum(p.thickness.mm)} mm`}{p.thicknessTolerance.raw ? <span className="muted">{` (${p.thicknessTolerance.raw} mm)`}</span> : null}</> : p.thickness.raw || '—'],
          ['GSM', p.gsm.raw || '—'],
          ['Sizes', p.size.options.length ? <>{p.size.options.map((o: any, i: number) => <span key={i}>{i ? <br /> : null}{o.label}{isNum(o.areaM2) ? <>{' '}<span className="muted">{ui.panelArea(o.areaM2)}</span></> : null}</span>)}</> : '—'],
          ['Application', p.application.raw || 'Not stated'],
        ]} />
        {detail}
      </More>
      <More summary="More product data from the source">
        <Kv rows={[
          ...p.fire.map((x: any) => [`Fire · ${x.standard}`, noted(x, columns.fire)]),
          ...p.certifications.map((x: any) => [x.label, noted(x, columns.certifications)]),
          p.remarks.length ? ['Remarks', <>{p.remarks.map((r: string, i: number) => <span key={i}>{i ? <br /> : null}{r}</span>)}</>] : null,
        ]} />
        <p className="small muted">As listed in the product data.</p>
      </More>
    </Card>
  );
}

const many = (q: number | null, m2: number) => (q != null ? `${q} panel${q === 1 ? '' : 's'} (${fmt.m2(m2)})` : fmt.m2(m2));
/* Another product that reaches the target where this one cannot, or with far less of it (AM.derive.betterProduct). */
function BetterNote({ p, sel }: { p: Project; sel: any }) {
  const x = D.betterProduct(p) as any;
  if (!x) return null;
  if (x.kind === 'none') return <Note tone="info">No single product in the list reaches this target on its own here. Combine two products.</Note>;
  return (
    <Note tone="info" icon="seal"><b>{x.kind === 'less' ? 'Another product does it with less.' : 'Another product can reach the target.'}</b>{` ${x.name}${x.version ? `, ${x.version}` : ''}: ${many(x.quantity, x.areaM2)} on ${x.where === 'Ceiling' ? 'the ceiling' : x.where === 'Walls' ? 'the walls' : x.where}${x.kind === 'less' ? `, instead of ${many(sel.mode === 'units' ? x.insteadOf.quantity : null, x.insteadOf.areaM2)}` : ''}.${x.soft ? ' It is a soft board, not a finished panel.' : ''}`}
      <NoteActions><Btn action="useBetter" value={`${x.productId}|${x.where}`} size="sm" cls="btn-wrap">Use it instead</Btn></NoteActions></Note>
  );
}

/* ---------- beside the room: the result, and what to install ---------- */
const bump = (id: string, areaM2: number, by: number) => ({ 'data-action': 'setArea', 'data-item': id, 'data-value': String(Math.max(0, Math.round((areaM2 + by) * 10) / 10)) });
function PlanSide({ p, plan, pred, a, sel, note }: { p: Project; plan: any; pred: any; a: any; sel: any; note: string | null }) {
  const items: any[] = plan.items, v = pred && pred.verdict, t = a.target;
  return (
    <Card title="Average RT60" cls="card-plan" id="treat-summary" right={<Btn action="chooseTreatment" size="sm" variant={items.length ? 'secondary' : 'primary'} icon={items.length ? 'refresh' : 'plus'}>{items.length ? 'Change treatment' : 'Choose treatment'}</Btn>}>
      <div className="ts-rt">
        {pred ? <><span className="ts-was">{fmt.s(pred.measured)}</span><Icon name="arrowR" size={18} sw={2} /><b className="ts-now plan-pred" data-watch="plan-pred">{fmt.s(pred.predicted)}</b></> : <b className="ts-now">{fmt.s(a.rt)}</b>}
      </div>
      <div className="ts-goal"><span>{`Target ${t.preferred != null ? `${fmt.s(t.preferred)} (${TGT.rangeText(t)})` : `up to ${fmt.s(t.max)}`}`}</span>
        {!pred ? <Pill tone="neutral" text={items.length ? 'Not complete' : 'No treatment yet'} /> : v && pred.predictedStatus === 'within' && !v.confirmed ? <Pill tone="warn" text="Not confirmed yet" icon="alert" /> : <ResultPill st={pred.predictedStatus} near={!!(v && v.near)} />}</div>
      {pred && !(plan.areaM2 > 0) ? <p className="small muted">{a.status === 'within' && items.every(it => it.amountBy === 'app') ? `None needed, so the room stays at ${fmt.s(pred.measured)}` : `No amount chosen, so the room stays at ${fmt.s(pred.measured)}`}</p> : null}
      {pred || !items.length || D.overfill(p) ? null : <Note tone="info">{D.planProblem(p) || 'Choose a tested configuration for each product to see the combined result.'}</Note>}
      {items.length ? <>
        <h3 className="ts-h">What to install</h3>
        <ul className="plan-list ts-list">
          {items.map(it => (
            <li key={it.id}>
              <span className="ts-row">
                <span className="sol-mini" aria-hidden="true">{solOf(it) ? <SolutionArt kind={solOf(it).kind} mm={it.product.thickness.mm} variant="mini" /> : null}</span>
                <span className="plan-what"><b>{it.product.name}</b><span className="small muted">{[`On ${whereWords(it.placement)}`, solOf(it) && solOf(it).products.length > 1 ? SOL().versionLabel(solOf(it), it.product, { type: false }) : null, it.complete ? null : 'choose how it is mounted'].filter(Boolean).join(' · ')}</span></span>
                <button type="button" className="iconbtn" data-action="removeItem" data-value={it.id} aria-label={`Remove ${it.product.name} from the plan`}><Icon name="x" size={16} sw={2} /></button>
              </span>
              <span className="ts-row">
                {it.mode === 'units' ? <QtyStepper q={it.quantity} max={ui.MAX_PANELS} sel={it} keyName="side" /> : (
                  <span className="stepper ts-area" role="group" aria-label={`Area of ${it.product.name}`}>
                    <button type="button" {...bump(it.id, it.areaM2, -1)} disabled={!(it.areaM2 > 0)} aria-label="One square metre less"><Icon name="minus" size={16} sw={2.2} /></button>
                    <span className="ts-m2">{fmt.m2(it.areaM2)}</span>
                    <button type="button" {...bump(it.id, it.areaM2, 1)} aria-label="One square metre more"><Icon name="plus" size={16} sw={2.2} /></button>
                  </span>
                )}
                <Btn action="editItem" value={it.id} variant="ghost" size="sm">Mounting and size</Btn>
              </span>
            </li>
          ))}
        </ul>
        <div className="ts-total"><span className="muted">In total</span><b>{piecesText(plan.complete)}</b></div>
        <BetterNote p={p} sel={sel} />
        <CoverageWarning cov={D.coverage(p)} />
      </> : <>
        <p className="small muted">{a.status === 'above' ? 'Choose a treatment and it appears in the room, ready to move.' : 'Treatment is optional for this room.'}</p>
        {note ? <More summary="Show the calculation"><p className="small muted">{note}</p></More> : null}
      </>}
    </Card>
  );
}

/* ---------- the treatment plan as a table: every item on its own, then combined ---------- */
function PlanTable({ p, plan, pred, sel, note }: { p: Project; plan: any; pred: any; sel: any; note: string | null }) {
  // α and added absorption are shown at the reference band (product data, one band); every predicted RT60 is the average.
  const f = DEMO.REFERENCE_BAND, h = pred ? pred.headline : null, items: any[] = plan.items, SHORT = D.policy(p).short;
  const r = (id: string) => pred && pred.items.find((i: any) => i.id === id);
  const n = items.length, plural = n === 1 ? '' : 's';
  const eff = h && plan.areaM2 > 0 ? h.addedA / plan.areaM2 : null;
  const counted = plan.complete.length === n ? `All ${n} product${plural}` : `${plan.complete.length} of ${n} products (the rest need a configuration)`;
  return (
    <Card cls="card-calc">
      <More summary="Show the calculation">
      {note ? <p className="small">{note}</p> : null}
      {pred ? <p className="small">{`${ui.planText(plan.complete)} adds ${fmt.m2(h.addedA)} of absorption at ${fmt.hz(h.f)}, and absorption in every band.`}</p> : null}
      <TableWrap>
        <table className="tbl pl-tbl">
          <thead><tr><th /><th>Product · configuration · placement</th><th>Quantity · panel size</th><th className="r">Area</th><th className="r"><span className="nocase">α</span>{` at ${fmt.hz(f)}`}</th><th className="r">{`Added at ${fmt.hz(f)}`}</th><th className="r">Predicted average</th><th /></tr></thead>
          <tbody>
            <tr className="pl-grp"><td colSpan={8}>Individual products</td></tr>
            {items.map(it => {
              const x = r(it.id), al = it.complete ? it.alpha[f] : null;
              return (
                <tr className={it.id === sel.id ? 'is-active' : undefined} key={it.id}>
                  <td className="pl-n">{it.no}</td>
                  <td className="pl-prod" data-label={`#${it.no}`}>
                    <div className="pl-name">{it.product.name}</div>
                    {it.complete ? <div className="pl-cfg">{it.configuration.label}</div> : <div className="pl-cfg is-missing"><Icon name="alert" size={12} sw={2.2} /> Choose a tested configuration</div>}
                    <KvNote>{it.placement}</KvNote>
                  </td>
                  <td className="pl-qty" data-label="Quantity · panel size">{it.mode === 'units'
                    ? <>{`${it.quantity} × ${it.size.label}`}<KvNote>{`${ui.panelArea(it.size.areaM2)} each`}</KvNote></>
                    : <>{fmt.m2(it.areaM2)}<KvNote>{amountWords(p, it)}</KvNote></>}</td>
                  <td className="r" data-label="Area">{fmt.m2(it.areaM2)}</td>
                  <td className="r" data-label={`α at ${fmt.hz(f)}`}>{isNum(al) ? al.toFixed(2) : '—'}</td>
                  <td className="r" data-label={`Added at ${fmt.hz(f)}`}>{x && isNum(x.addedA) ? fmt.m2(x.addedA) : '—'}</td>
                  <td className="r" data-label="Predicted average">{x && x.alonePredicted != null ? fmt.s(x.alonePredicted) : '—'}<KvNote>on its own</KvNote></td>
                  <td className="pl-act">
                    <Btn action="editItem" value={it.id} variant="ghost" size="sm" pressed={it.id === sel.id}>Edit</Btn>
                    <button type="button" className="iconbtn" data-action="removeItem" data-value={it.id} aria-label={`Remove ${it.product.name} from the plan`}><Icon name="x" size={16} sw={2} /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="pl-grp"><td colSpan={8}>Combined treatment</td></tr>
            <tr className="pl-total">
              <td /><td className="pl-prod"><b>{counted}</b></td><td />
              <td className="r" data-label="Area"><b>{fmt.m2(plan.areaM2)}</b></td>
              <td className="r" data-label={`α at ${fmt.hz(f)}`}>{eff != null ? eff.toFixed(2) : '—'}<KvNote>area-weighted</KvNote></td>
              <td className="r" data-label={`Added at ${fmt.hz(f)}`}><b>{h ? fmt.m2(h.addedA) : '—'}</b></td>
              <td className="r" data-label="Predicted average"><b>{pred ? fmt.s(pred.predicted) : '—'}</b><KvNote>together</KvNote></td><td />
            </tr>
          </tfoot>
        </table>
      </TableWrap>
      {pred ? <>
        {/* Frequency-dependent data: each item's α and added absorption, the combined total, and the predicted room. */}
        <SubH>Absorption by frequency · individual and combined</SubH>
        <TableWrap>
          <table className="tbl pl-freq">
            <thead><tr><th />{pred.bands.map((b: any) => <th className="r" key={b.f}>{fmt.hz(b.f)}</th>)}</tr></thead>
            <tbody>
              {pred.items.map((it: any, k: number) => {
                const covered = pred.bands.some((b: any) => b.items[k].coveredKnown && !b.items[k].hung), less = pred.bands.some((b: any) => b.items[k].reduced);
                return [
                  <tr className="pl-item" key={`${it.id}-a`}><td>{`#${it.no} ${it.product.name} · α`}</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{isNum(b.items[k].alpha) ? b.items[k].alpha.toFixed(2) : <span className="cell-missing">—</span>}</td>)}</tr>,
                  less ? <tr className="pl-sub" key={`${it.id}-w`}><td>α it works at, as the ceiling is mostly covered</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{isNum(b.items[k].workingAlpha) ? b.items[k].workingAlpha.toFixed(2) : '—'}</td>)}</tr> : null,
                  covered ? <tr className="pl-sub" key={`${it.id}-c`}><td>{`α of the finish it covers (${it.placement})`}</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{isNum(b.items[k].coveredAlpha) ? b.items[k].coveredAlpha.toFixed(2) : '—'}</td>)}</tr> : null,
                  <tr className="pl-sub" key={`${it.id}-d`}><td>{`Added: ${it.areaM2.toFixed(2)} m² × ${covered ? `(${less ? 'working α' : 'α'} − finish α)` : less ? 'working α' : 'α'}`}</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{isNum(b.items[k].addedA) ? b.items[k].addedA.toFixed(2) : '—'}</td>)}</tr>,
                ];
              })}
              <tr className="pl-sum"><td>Combined added absorption (m²)</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{isNum(b.addedA) ? b.addedA.toFixed(2) : '—'}</td>)}</tr>
              <tr><td>Measured RT60</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{fmt.s(b.measured)}</td>)}</tr>
              <tr className="pl-sum"><td>Predicted RT60, all products</td>{pred.bands.map((b: any) => <td className="r" key={b.f}>{fmt.s(b.predicted)}</td>)}</tr>
            </tbody>
          </table>
        </TableWrap>
        <p className="small">{`Average RT60 over ${RA.describe(pred.measuredAverage)}, ${SHORT}: measured ${fmt.s(pred.measured)}, predicted ${fmt.s(pred.predicted)} with all products. The average is what the verdict compares with the target.`}</p>
        <p className="small muted">Each product adds its own area × its own octave-band α in every band (the mean of its tested one-third-octave values in that octave, at most 1.00). Where Room Setup says what finish it covers, that finish's own absorption on the same area is replaced, not counted twice: area × (α − finish α). The plan adds them up: RT60 = 0.161 × V ÷ (A₀ + ΣΔA). A band where any product has no tested α is not predicted.</p>
      </> : null}
      </More>
    </Card>
  );
}

/* ---------- the amount of the item being edited: set by the app, the result first ---------- */
const whereText = (pl: string) => `on ${whereWords(pl)}`;
/* Where WebGL is not available: the amount in the room as the share of the free surface there that this product covers
   (and the plan's other products there, in grey), drawn on a sketch of a room. It follows the slider as it moves. */
function RoomSketch({ p, sel, cov }: { p: Project; sel: any; cov: any }) {
  const sol = solOf(sel);
  if (!sol || !cov || !(cov.surfaceM2 > 0)) return null;
  const share = Math.min(1, Math.max(0, sel.areaM2 / cov.surfaceM2)), others = Math.max(0, Math.min(1 - share, (cov.areaM2 - sel.areaM2) / cov.surfaceM2));
  const pct = (x: number) => `${x > 0 && x < 0.995 ? 'about ' : ''}${Math.round(x * 100)} %`;
  return (
    <figure className="rp-wrap">
      <RoomPreview kind={sol.kind} placement={sel.placement} share={share} others={others} />
      <figcaption>
        <span className="rp-key" aria-hidden="true" />{`${amountWords(p, sel).replace(/^\w/, ch => ch.toUpperCase())}.`}
        {others > 0.0005 ? <> <span className="rp-key is-other" aria-hidden="true" />{`Your other products there: ${pct(others)}.`}</> : null}
        {' A sketch of how much is covered, not of where each piece goes.'}
      </figcaption>
    </figure>
  );
}

/* ---------- the room in 3D with the plan's products: the same room as Room Setup (src/ui/roomSnapshot.ts) ----------
   Every product of the plan as whole pieces at its real size, where AM.services.placement puts them, and dotted the
   free spots where more of the one being edited would go. It follows the slider and every change at once. The amounts
   are the plan's own (the acoustic calculation); the drawing only says when they do not all fit as whole pieces. */
const PL = () => (am.services as any).placement;
const KIND_LOOK: Record<string, string> = { panel: 'felt', printed: 'print', fluted: 'fluted', relief: 'emboss', rain: 'rain', strips: 'strips', penray: 'tile', tiles: 'tile', grid: 'tile', roll: 'roll', wool: 'wool' };
const UNIT: Record<string, string> = { tile: 'tiles', roll: 'sheets', cloud: 'clouds', cloud3d: 'clouds' };
// One item as pieces: their size in m, how many, how each is drawn. A product sold by area (some clouds) has no piece size
// in the plan: it is drawn in the largest size the product lists, as many as make up its area.
function piecesOf(it: any) {
  const kind: string = solOf(it) ? solOf(it).kind : 'panel', cloud = kind.startsWith('cloud'), mm = (x: any) => (isNum(x) && x > 0 ? x / 1000 : null);
  const shape = !cloud ? 'rect' : kind.includes('round') ? 'round' : kind.includes('hex') ? 'hex' : kind.includes('petal') ? 'petal' : kind === 'cloud-square' ? 'square' : 'rect';
  const look = cloud ? (kind.endsWith('-3d') ? 'cloud3d' : 'cloud') : KIND_LOOK[kind] || 'felt';
  let w: number | null = null, h: number | null = null, n = 0, sized = true, label = '';
  if (it.mode === 'units' && it.size) {
    w = mm(it.size.widthMm); h = mm(it.size.lengthMm);
    if (!(w && h)) w = h = Math.sqrt(it.size.areaM2);
    n = it.quantity; label = it.size.label;
  } else {
    const ds = (it.product.size.options || []).map((o: any) => parseFloat(o.label)).filter((x: number) => x > 0), d = ds.length ? Math.max(...ds) / 1000 : 1.2;
    const one = shape === 'round' ? (Math.PI * d * d) / 4 : shape === 'hex' ? 0.866 * d * d : d * d;
    w = h = d; n = Math.round(it.areaM2 / one); sized = false; label = `${shape === 'round' ? 'Ø ' : ''}${Math.round(d * 1000)} mm`;
  }
  const gap = /(\d+)\s*mm\s*air\s*gap/i.exec((it.configuration && it.configuration.label) || '');
  return { w: w as number, h: h as number, n, sized, label, hung: cloud, look, shape, unit: UNIT[look] || 'panels',
    depth: mm(it.size && it.size.depthMm) || mm(it.product.thickness && it.product.thickness.mm) || 0.012, gap: gap ? +gap[1] / 1000 : 0.003 };
}
function planLayout(p: Project, selId: string) {
  const snap = snapshotOf(p.room), lenOf = (k: string) => (k === 'wall1' || k === 'wall3' ? snap.L : snap.W);
  // doors, windows, glass and treatment already fitted take their width of the wall
  const blocked = (t: string) => { const l = lookOf('wall', t); return (!!l && l.look === 'glass') || SURF.fittedTreatment(SURF.typeOf('wall', t)); };
  // so do what covers part of a wall (its area is not free for treatment) and its equipment, but not sockets and pipes
  const inWay = (w: any) => w.things.filter((x: any) => x.what === 'cover' || !['electrical', 'services'].includes(x.type)).map((x: any) => ({ u0: x.f0 * lenOf(w.key), u1: x.f1 * lenOf(w.key), z0: x.z0, z1: x.z1 }));
  const room = { L: snap.L, W: snap.W, H: snap.H, walls: snap.walls.map(w => ({ key: w.key, len: lenOf(w.key),
    blocks: [...w.ops.map(o => [o.f0 * lenOf(w.key) - 0.05, o.f1 * lenOf(w.key) + 0.05]), ...w.parts.filter(x => blocked(x.type)).map(x => [x.f0 * lenOf(w.key), x.f1 * lenOf(w.key)]), ...inWay(w).map((x: any) => [x.u0, x.u1])],
    // what a piece placed by hand keeps clear of: the openings themselves, so one can hang above a door or under a window
    solids: [...w.ops.map(o => ({ u0: o.f0 * lenOf(w.key) - 0.05, u1: o.f1 * lenOf(w.key) + 0.05, z0: o.z0 - 0.05, z1: o.z1 + 0.05 })), ...w.parts.filter(x => blocked(x.type)).map(x => ({ u0: x.f0 * lenOf(w.key), u1: x.f1 * lenOf(w.key), z0: 0, z1: snap.H })), ...inWay(w)] })) };
  const items = D.treatmentItems(p).filter((it: any) => it.complete).map((it: any) => {
    const pc = piecesOf(it), keys: string[] = SURF.placementKeys(it.placement, p.room);
    return pc.w > 0 && pc.h > 0 ? { it, pc, keys: keys.filter(k => BOX.includes(k) || k.startsWith('ceiling')), hidden: keys.filter(k => k.startsWith('wall') && !BOX.includes(k)) } : null;
  }).filter(Boolean) as any[];
  const lay = snap.wallsOk ? PL().layout(room, items.map(x => ({ id: x.it.id, keys: x.keys, hung: x.pc.hung, w: x.pc.w, h: x.pc.h, n: x.pc.n, spots: (p.treatment.items[x.it.index] as any).spots })), { ghostsFor: selId }) : { items: {}, pieces: [] };
  const byId: Record<string, any> = Object.fromEntries(items.map(x => [x.it.id, x]));
  const pieces: Piece3D[] = lay.pieces.map((q: any) => {
    const x = byId[q.item];
    return Object.assign({}, q, { look: x.pc.look, shape: x.pc.shape, depth: x.pc.depth, gap: x.pc.gap, hung: !!q.hung, info: `${x.it.product.name} · ${x.pc.label}` });
  });
  const laid: Laid = { room, pieces, keysOf: id => (byId[id] ? byId[id].keys.map((k: string) => (BOX.includes(k) ? k : 'ceiling')) : []) };
  return { snap, pieces, lay, byId, laid };
}
/* What is on a surface tapped in the drawing: how many pieces of the plan, their area and how much of the surface. */
function onSurface(p: Project, laid: Laid, k: string) {
  const mine = laid.pieces.filter(q => !q.ghost && q.key === k), m = SURF.surfaceModel(p.room, k);
  if (!mine.length) return 'nothing of the plan on it';
  const area = mine.reduce((s, q) => s + (q.u1 != null ? (q.u1 - q.u0!) * (q.z1! - q.z0!) : q.w! * q.h! * (q.shape === 'round' ? Math.PI / 4 : 1)), 0);
  return `${mine.length} piece${mine.length === 1 ? '' : 's'} of the plan, ${fmt.m2(area)}${m.grossM2 > 0 ? ` (${Math.round(area / m.grossM2 * 100)} % of it)` : ''}`;
}
/* ---------- speakers and reflection points in the room (src/ui/sound.ts) ---------- */
function SoundBar({ p, snap, onAdd }: { p: Project; snap: ReturnType<typeof snapshotOf>; onAdd: (id: string) => void }) {
  const s = soundOf(p), any = hasSpeaker(p, snap);
  const point = (which: 'first' | 'second', n: 1 | 2, label: string, title: string) => (
    <button type="button" className={`snd-btn is-${n}`} aria-pressed={any && s[which]} title={title} onClick={() => toggle(which, snap)}><i aria-hidden="true">{n}</i>{label}</button>
  );
  return (
    <div className="snd-bar" role="group" aria-label="Speakers and reflection points">
      <button type="button" className="snd-btn" title="Places a speaker in the room. Drag it to where it stands." onClick={() => { const id = addSpeaker(); if (id) onAdd(`sound:${id}`); }}><Icon name="plus" size={14} sw={2.3} />Speaker</button>
      {point('first', 1, '1st Reflection Point', 'Where sound bounces once on its way from a speaker to the listener')}
      {point('second', 2, '2nd Reflection Point', 'Where sound bounces the second time, over two surfaces')}
    </div>
  );
}
// One distance in m, taken when the field is left or Enter is pressed; an impossible one goes back to what it was.
function Metres({ id, label, value, onSet }: { id: string; label: string; value: number; onSet: (v: number) => boolean }) {
  const shown = value.toFixed(2), [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const take = () => { const n = Number(text.replace(',', '.')); if (text.trim() === '' || !isFinite(n) || n === value || !onSet(n)) setText(shown); };
  return <label className="snd-m" htmlFor={id}><span>{label}</span><input id={id} type="text" inputMode="decimal" value={text} onChange={e => setText(e.target.value)} onBlur={take} onKeyDown={e => { if (e.key === 'Enter') take(); }} /><span>m</span></label>;
}
// What was tapped: a speaker or the listener with its place to set, or a point with where it is and what is there.
function SoundPick({ p, sounds, picked, onClose }: { p: Project; sounds: Sounds; picked: string; onClose: () => void }) {
  const close = <button type="button" className="v-pick-x" aria-label="Close" onClick={onClose}><Icon name="x" size={14} sw={2.4} /></button>;
  if (picked.startsWith('point:')) {
    const q = sounds.drawing.points.find(x => `point:${x.id}` === picked);
    const fact = (k: string) => (q && (q.facts.find(([n]) => n === k) || [])[1]) || '';
    return q ? (
      <div className="v-pick is-info" role="status">
        <span className={`snd-dot is-${q.order === 2 ? 'dot' : q.state}`} aria-hidden="true">{q.order === 2 ? '' : q.state === 'unknown' ? '?' : q.n}</span>
        <span className="v-pick-t"><b>{q.title}</b><span className="snd-more">{` · ${fact('Surface')}`}</span>{` · ${fact('Estimated strength')}${fact('Priority') ? ` · ${fact('Priority')}` : ''}`}<br /><span className={q.covered ? 'snd-ok' : ''}>{q.why}</span><span className="muted snd-more"><br />{`${fact('Path distance')} path · ${q.info}`}</span></span>{close}
      </div>
    ) : null;
  }
  const id = picked.slice(6), q = sounds.drawing.things.find(x => x.id === id), at = placeOf(p, id);
  if (!q || !at) return null;
  const set = (k: keyof Place) => (v: number) => setPlace(id, { [k]: v });
  return (
    <div className="v-pick is-info snd-pick" role="group" aria-label={`Where ${q.name} is`}>
      <span className="v-pick-dot" aria-hidden="true" /><b>{q.name}</b>
      <Metres id="snd-x" label="From Wall 4" value={at.x} onSet={set('x')} /><Metres id="snd-z" label="From Wall 1" value={at.z} onSet={set('z')} /><Metres id="snd-h" label="Height" value={at.h} onSet={set('h')} />
      {q.kind === 'speaker' ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => { removeSpeaker(id); onClose(); }}>Remove</button> : null}{close}
    </div>
  );
}
/* Which 1st points to treat first, in one line; what could not be ranked, and what the strength leaves out. */
function SoundAdvice({ s }: { s: Sounds }) {
  const one = (q: Sounds['top'][number]) => <><b>{q.place}</b>{` (${q.on}, ${share(q.strength)} of the direct sound)`}</>;
  return <>
    {s.top[0] ? <span data-snd="top"><i className="snd-key is-first" aria-hidden="true" />Treat first: {one(s.top[0])}{s.top[1] ? <>. <i className="snd-key is-second" aria-hidden="true" />Then: {one(s.top[1])}</> : null}.</span>
      : s.unknown.length ? null : <span data-snd="top">No reflection here still needs treatment: each is covered, weak or on the floor.</span>}
    {s.unknown.length ? <span className="snd-warn" data-snd="unknown">{`Not ranked: ${s.unknown.join(', ')}. Choose what ${s.unknown.length > 1 ? 'they are' : 'it is'} in Room Setup; one of ${s.unknown.length > 1 ? 'them' : 'its points'} could be stronger.`}</span> : null}
    <span className="muted">Point at a mark for details. An estimate: it takes a speaker as equally loud in all directions.</span>
  </>;
}
const countText = (nth: string, c: { of: number; covered: number }) => `${nth} reflection points: ${c.of}, ${c.covered ? `${c.covered} covered by treatment` : 'none covered yet'}`;

// sel: the product being edited; null while none is (the whole plan in the room, src TreatmentScreen).
const NO_PIECES: Piece3D[] = [];
function PlanRoom({ p, sel, cov }: { p: Project; sel: any; cov: any }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<Room3D | null>(null), drawn = useRef(''), heard = useRef('');
  const [failed, setFailed] = useState(false), [mode, setMode] = useState<View3D>('overview'), [picked, setPicked] = useState<string | null>(null);
  const selId: string = sel ? sel.id : '', { snap, pieces: all, lay, byId, laid } = planLayout(p, selId), here = byId[selId];
  // Before: the room without the plan's products, to compare; any change to them brings them back.
  const [bare, setBare] = useState(false), has = all.some(q => !q.ghost), sigAll = JSON.stringify(all), wasAll = useRef(sigAll), pieces = bare && has ? NO_PIECES : all;
  useEffect(() => { if (wasAll.current !== sigAll) { wasAll.current = sigAll; setBare(false); } }, [sigAll]);
  // the wall it is on (spread over several: the one with most of it, none outlined)
  const onWalls: string[] = here ? here.keys.filter((k: string) => BOX.includes(k)) : [], got = (k: string) => (lay.items[selId] && lay.items[selId].on[k]) || 0;
  const wallKey: string | null = onWalls.length ? onWalls.slice().sort((x, y) => got(y) - got(x))[0] : null, outline = onWalls.length === 1 ? wallKey : null;
  const byHand = movedByHand(p);
  const onAny = onWalls.filter(k => got(k) > 0);
  const sounds = soundsOf(p, snap, pieces), hears = sounds.drawing.things.some(q => q.kind === 'listener');
  const now = useRef({ snap, pieces, mode, wallKey, outline, laid, onAny, sounds, picked });
  now.current = { snap, pieces, mode, wallKey, outline, laid, onAny, sounds, picked };
  // at eye level the room as a person sees it, without the outline of the wall being edited
  // The whole room is the one on Room Setup, from the side it was left at; that side is kept when a closer view is chosen.
  const shown = useRef<View3D>('overview');
  const show = (v: Room3D) => {
    const c = now.current;
    if (shown.current === 'overview') keepAngle(p.id, v.angle());
    shown.current = c.mode;
    v.mark(c.mode === 'wall' ? c.outline || '' : '');
    // turned only if nothing of the product would be seen from there (its walls are lowered)
    v.view(c.mode, c.wallKey || (c.mode === 'eye' ? 'wall1' : undefined), keptAngle(p.id), c.onAny);
  };
  useEffect(() => {
    const el = host.current;
    if (!el || !el.closest('#app')) return undefined; // not when the screen is drawn as HTML (the step's view)
    const later = window.setTimeout(() => {
      const v = createRoom3D(el, (k, wall) => { // a tap: what it is; on a wall itself (or its number) the room turns to face it
        setPicked(k);
        if (k && wall && /^wall/.test(k) && view.current) { if (now.current.mode === 'overview') view.current.focus(k); else if (now.current.mode === 'eye') view.current.view('eye', k); }
      }, planMoves(() => now.current.laid, {
        to: (h, _key, u, z) => (h.what === 'sound' ? soundTo(now.current.laid, now.current.snap, h, u, z) : null),
        drop: (h, at) => { if (h.what === 'sound') dropSound(now.current.snap, h, at); },
      }), keptAngle(p.id));
      if (!v) { setFailed(true); return; }
      view.current = v; v.update(now.current.snap); v.products(now.current.pieces); drawn.current = JSON.stringify(now.current.pieces);
      v.sound(now.current.sounds.drawing, now.current.picked); heard.current = JSON.stringify([now.current.sounds.drawing, now.current.picked]);
      shown.current = 'eye'; show(v); // nothing seen yet whose side should be kept
    }, 120);
    return () => { window.clearTimeout(later); if (view.current) { if (shown.current === 'overview') keepAngle(p.id, view.current.angle()); view.current.dispose(); view.current = null; } };
  }, []);
  useEffect(() => { // redrawn only where something changed
    const v = view.current; if (!v) return;
    v.update(snap);
    const sig = JSON.stringify(pieces); if (sig !== drawn.current) { drawn.current = sig; v.products(pieces); }
    const snd = JSON.stringify([sounds.drawing, picked]); if (snd !== heard.current) { heard.current = snd; v.sound(sounds.drawing, picked); }
  });
  // The camera moves when the view or the product's place is changed, never because a piece was dragged.
  const aim = `${mode} ${selId} ${sel ? sel.placement : ''} ${byHand || mode === 'overview' ? '' : wallKey}`, aimed = useRef(aim), hand = useRef(byHand);
  useEffect(() => { const same = hand.current !== byHand || aimed.current === aim; hand.current = byHand; aimed.current = aim; if (!same && view.current) show(view.current); }, [aim, byHand]);
  if (failed) return sel ? <RoomSketch p={p} sel={sel} cov={cov} /> : null;
  const r = lay.items[selId], pc = here && here.pc, where = sel ? whereText(sel.placement) : '';
  const say = !snap.wallsOk ? 'The room appears in 3D once its length, width and height are complete in Room Setup.'
    : !r || !pc ? null
      : r.over > 0 ? `As whole ${pc.label} pieces, ${r.placed} of the ${r.wanted} fit ${where}: the other ${r.over} would need cutting or another place. The prediction counts the area as set.`
        : `${r.placed} ${pc.unit} ${where}, drawn at their real size (${pc.label} each). ${r.fits > r.placed ? `Room for ${r.fits - r.placed} more there, shown dotted.` : 'No room for more there.'}`;
  const others = Object.values(byId).filter((x: any) => x.it.id !== selId && lay.items[x.it.id] && lay.items[x.it.id].placed > 0);
  const hidden = here && here.hidden.length ? ` ${here.hidden.map((k: string) => SURF.surfaceDef(k, p.room).name).join(' and ')} ${here.hidden.length > 1 ? 'are' : 'is'} not drawn in 3D.` : '';
  // on several walls: said, since the walls nearest to you are lowered
  const used = onAny.map(k => SURF.surfaceDef(k, p.room).name), spread = used.length > 1 ? ` On ${used.slice(0, -1).join(', ')} and ${used[used.length - 1]}: turn the room to see them all.` : '';
  const rect = ((p.room as any).shape || 'rectangular') === 'rectangular' && SURF.wallKeysOf(p.room).every((k: string) => BOX.includes(k));
  const onSound = !!picked && /^(sound|point):/.test(picked), info = picked && !onSound ? pickedText(p.room, picked) : null;
  return (
    <figure className="plan3d">
      <div className="v-head">
      <div className="plan3d-bar" role="group" aria-label="View of the room">
        {((sel ? ['overview', 'wall', 'eye'] : ['overview', 'eye']) as View3D[]).map(m => (
          <button type="button" key={m} className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'overview' ? 'Whole room' : m === 'wall' ? (wallKey ? 'Close-up' : 'Ceiling') : 'Eye level'}</button>
        ))}
      </div>
        {has ? <div className="plan3d-bar is-ba" role="group" aria-label="Before or after treatment">
          {[true, false].map(b => <button type="button" key={String(b)} className={bare === b ? 'on' : ''} aria-pressed={bare === b} onClick={() => setBare(b)}>{b ? 'Before' : 'After'}</button>)}
        </div> : null}
      </div>
      {snap.wallsOk ? <SoundBar p={p} snap={snap} onAdd={setPicked} /> : null}
      <div className={info || onSound ? 'viewer-wrap has-pick' : 'viewer-wrap'}>
        <div className="viewer plan3d-view" ref={host} />
        {snap.wallsOk ? <ViewerDock room={() => view.current} eye={() => { if (mode === 'eye') { if (view.current) view.current.eye(); } else setMode('eye'); }} reset={() => { if (mode === 'overview') { if (view.current) view.current.reset(); } else setMode('overview'); }} /> : null}
        {canUndo('any') || canRedo('any') || byHand ? <div className="v-move">
          {canUndo('any') ? <button type="button" className="btn btn-secondary btn-sm" onClick={undoMove}>{undoText()}</button> : null}
          {canRedo('any') ? <button type="button" className="btn btn-secondary btn-sm" onClick={redoMove}>{redoText()}</button> : null}
          {byHand ? <button type="button" className="btn btn-secondary btn-sm" title="Puts every panel back where the app would hang it" onClick={arrangeForMe}>Arrange for me</button> : null}
        </div> : null}
        {info && picked ? (
          <div className="v-pick is-info" role="status">
            <span className="v-pick-dot" aria-hidden="true" />
            <span className="v-pick-t"><b>{info.name}</b>{` · ${info.text}${picked === 'floor' ? '' : ` · ${onSurface(p, laid, picked)}`}`}</span>
            <button type="button" className="v-pick-x" aria-label="Close" onClick={() => setPicked(null)}><Icon name="x" size={14} sw={2.4} /></button>
          </div>
        ) : null}
        {onSound && picked ? <SoundPick p={p} sounds={sounds} picked={picked} onClose={() => setPicked(null)} /> : null}
      </div>
      <figcaption>
        {hears && (sounds.first.of || sounds.second.of) ? <span data-snd="count">{`${[sounds.first.of ? countText('1st', sounds.first) : null, sounds.second.of ? countText('2nd', sounds.second) : null].filter(Boolean).join('. ')}.${rect ? '' : ' Worked out for the box drawn here.'}`}</span> : null}
        {hears && sounds.first.of ? <SoundAdvice s={sounds} /> : null}
        {say ? <span>{`${say}${pc && !pc.sized ? ' Sold by area: drawn in its largest size.' : ''}${spread}${hidden}`}</span> : null}
        {others.length ? <span className="muted">{`${sel ? 'Also in the room' : 'In the room'}: ${others.map((x: any) => { const o = lay.items[x.it.id]; return `${o.placed} × ${x.it.product.name}${o.over ? ` (${o.over} more do not fit as whole pieces)` : ''}`; }).join(', ')}.`}</span> : null}
        {byHand ? <span className="muted">Placed by hand. Moving panels changes where they hang, not the predicted RT60.</span> : null}
      </figcaption>
    </figure>
  );
}

/* How safe the amount is: the average after treatment against the target's limit (AM.derive.headroom). */
const fine = (x: any) => (Math.abs(x.by) < 0.01 ? [`${x.value.toFixed(3)} s`, `${x.max.toFixed(3)} s`] : [fmt.s(x.value), fmt.s(x.max)]);
function AmountAdvice({ p, auto }: { p: Project; auto: boolean }) {
  const room = D.headroom(p);
  if (!room) return null;
  return room.tight
    ? <Note tone="warn"><b>It only just passes.</b>{` The average would be ${fine(room)[0]}, and the limit is ${fine(room)[1]}. A real room can differ by more than that. ${auto ? 'Much more of this product would be needed to be safe, so another product or mounting is better.' : 'Use a little more to be safe.'}`}</Note>
    : <p className="small muted">{`Safety margin: the average would be ${fmt.s(room.value)}, and the limit is ${fmt.s(room.max)}.`}</p>;
}

function AmountCard({ p, sel, pred, a }: { p: Project; sel: any; pred: any; a: any }) {
  const title = 'How much to put up', sub = 'The app sets it for this room. Move the bar to see what more or less would do.';
  if (!sel.complete) return <Card title={title} sub={sub}><Note>Choose how it is mounted first.</Note></Card>;
  const amt = D.autoAmount(p, sel) as any, auto = D.isAutoAmount(p, sel), multi = D.treatmentPlan(p).complete.length > 1;
  const x = pred && pred.items.find((i: any) => i.id === sel.id), cov = D.coverage(p, sel.placement)[0], goal = amt ? amt.goal : null;
  const under = SURF.coveredBy(p.room, sel.placement), f0 = pred && pred.headline ? pred.headline.f : DEMO.REFERENCE_BAND;
  const hangs = (SOL().ofProduct(sel.product.id) || {}).category === 'clouds', full = !!pred && pred.checks.some((c: any) => c.id === 'ceiling-mostly-covered');
  const covers = hangs ? 'It hangs below the ceiling, so it covers nothing.' : under.known
    ? `It covers the finish of ${under.names.join(', ')} (α ${under.alpha[DEMO.REFERENCE_BAND].toFixed(2)} at ${fmt.hz(DEMO.REFERENCE_BAND)}, from Room Setup), whose own absorption on this area is replaced, not counted twice.`
    : `The finish there is not complete in Room Setup (${under.why || 'not set'}), so it is taken to absorb as much as the room does on average (the room's measured absorption ÷ its surface, at each band).`;
  const sizeOptions = sel.sizes.map((o: any) => ({ value: String(o.index), label: o.label }));
  const v = pred && pred.verdict, st = pred ? pred.predictedStatus : null;
  // The result in everyday words: meets the target, or what would still be wrong and what would help.
  const verdict = !pred ? null
    : st === 'within' && v && !v.confirmed ? <p className="auto-say">{`Not confirmed: the average would be within the target, but ${v.open.text.replace(/^T/, 't')}. ${v.open.fix}`}</p>
    : v && v.near ? <p className="auto-say is-fair"><Icon name="check" size={16} sw={2.2} />{`Acceptable: the average ${sel.areaM2 > 0 || multi ? 'would be' : 'is'} ${fmt.s(pred.predicted)}, ${EVAL.nearText(a.target)}. Use more to get closer to ${fmt.s(a.target.preferred)}.`}</p>
    : st === 'within' ? <p className="auto-say is-good"><Icon name="seal" size={16} sw={2.2} />{`${multi ? 'With the whole plan the room' : 'The room'} meets the target.`}</p>
      : st === 'below' && a.status === 'below' ? <p className="auto-say">{`The room ${a.verdict.dry ? 'is too dry already' : 'was already below the target'}, so it would become drier still. Treatment is not recommended.`}</p>
        : v && v.dry && st === 'below' ? <p className="auto-say">{`Too much: the average would be ${fmt.s(v.dry.value)}, below ${fmt.s(v.dry.level)}, and the room would feel lifeless. Use less of it.`}</p>
        : v ? <p className="auto-say">{`Not there yet: the average would be ${fmt.s(pred.predicted)}, ${st === 'below' ? 'below the target range. Use less of it.' : `above the ${fmt.s(a.target.max)} limit. ${full ? 'The ceiling is mostly covered already, so more there adds nothing: add panels on the walls.' : 'Use more of it, add a second product, or choose another mounting.'}`}`}</p> : null;
  const amountNote = !amt ? null
    : !amt.needed && amt.areaM2 === 0 ? a.verdict.near ? 'The room is already acceptable, so the app suggests none. Move the bar to see what some would do.' : 'The room already meets the target, so the app suggests none. Move the bar to see what some would do.'
      : amt.areaM2 === 0 && D.treatmentPlan(p).complete.length > 1 ? 'With your other products the room needs none of this one, so the app suggests none. Move the bar to use some anyway, or remove it.'
      : amt.capped ? `The room needs more than fits ${whereText(sel.placement)}, so the app suggests covering all the free space there.`
        : amt.needed && !goal ? 'Even a lot of this product does not reach the target here, so the app suggests covering all the free space.' : null;
  return (
    <Card title={title} sub={`${sel.product.name}. ${sub}`} cls="card-amount" right={<Btn action="closeDetails" size="sm" icon="chevL">Back to the whole plan</Btn>}>
      <div className="auto-amount">
        <AmountSlider p={p} sel={sel} keyName="edit" />
        <div className="auto-use">{auto ? <Pill tone="neutral" text="Set by the app" icon="seal" /> : <><Pill tone="neutral" text={(p.treatment.items[sel.index] as any).split ? 'Shared between your products' : 'Set by you'} /><Btn action="useAutoAmount" value={sel.id} size="sm" cls="btn-wrap">Go back to the app's amount</Btn></>}</div>
        {amountNote ? <p className="small muted">{amountNote}</p> : null}
        {pred ? <div className="auto-result"><span className="small muted">Average RT60</span><span className="auto-rt">{fmt.s(pred.measured)}<Icon name="arrowR" size={16} sw={2} /><b className="plan-pred" data-watch="amount-pred">{fmt.s(pred.predicted)}</b></span><ResultPill st={st} near={!!(v && v.near)} /></div>
          : <Note tone="info">{D.planProblem(p) || 'The result appears once the plan is complete.'}</Note>}
        {verdict}
        <AmountAdvice p={p} auto={auto} />
      </div>
      <More summary="More options: panel size, where it goes">
        <div className="stack-sm">
          {sel.sizes.length > 1
            ? <SelectInput id={`treat-size-${sel.id}`} label="Panel size" changeAction="setSize" data={{ 'data-key': sel.id }} value={sel.mode === 'area' ? '' : String(sel.size.index)} options={sizeOptions} placeholder="Choose a panel size" /> : null}
          <SelectInput id={`place-${sel.id}`} label="Where it goes" changeAction="setPlacement" data={{ "data-key": sel.id }} value={sel.placement} options={SURF.placementsFor(p.room).map((pl: any) => ({ value: pl.value, label: pl.label }))} />
        </div>
      </More>
      <More summary="Show the calculation">
        <Kv rows={[
          ['Treatment area', fmt.m2(sel.areaM2), 'is-strong'],
          cov && [`Free surface on ${/^Wall \d$/.test(cov.label) ? cov.label : cov.label.toLowerCase()}`, fmt.m2(cov.surfaceM2)],
          cov && [`Coverage${cov.count > 1 ? ` (${cov.count} products)` : ''}`, fmt.pct(cov.fraction, 1)],
          [`Added absorption at ${fmt.hz(f0)}`, x && isNum(x.addedA) ? fmt.m2(x.addedA) : '—'],
          // The amount the app sets (its plan, within the free surface, in whole panels) and whether it meets the target;
          // then what meeting it would take of this product alone, which can be more than the surface allows.
          amt ? ['The app’s amount', `${amt.mode === 'units' && amt.quantity != null ? `${amt.quantity} panels, ` : ''}${fmt.m2(amt.areaM2)}: ${amt.meets ? (a.target.min != null ? 'brings the average inside the allowed range' : 'meets the target') : amt.capped ? 'all the free surface it can have here; the target is not reached' : 'the closest to the target the plan gets'}`] : null,
          goal ? [a.target.min != null ? 'The least of this product alone that brings the average inside the allowed range' : 'The least that meets the target with this product alone', goal.meets ? `${goal.units != null ? `${goal.units} panels, ` : ''}${fmt.m2(goal.areaM2)}${amt && isNum(amt.availableM2) && goal.areaM2 > amt.availableM2 + 1e-9 ? `, more than the ${fmt.m2(amt.availableM2)} free where it goes` : ''}`
            : 'no whole number of panels brings the average inside the range'] : null,
        ]} />
        <p className="small muted">{covers}</p>
      </More>
    </Card>
  );
}

/* What the client wants, always in sight on the step whatever the room needs (hidden, it looks missing): filled in, or still to fill in, and one press to do either. */
function WishBar({ p, needed }: { p: Project; needed: boolean }) {
  const w = wishesOf(p), has = answered(w);
  return (
    <section className={cx('wish-bar', !has && needed && 'is-empty')} aria-label="What the client wants">
      <span className="wish-i" aria-hidden="true"><Icon name="list" size={18} sw={2} /></span>
      <span className="wish-t"><b>What the client wants</b><span>{has ? wishesText(w!) : `Not filled in yet. ${needed ? 'A few quick questions help the app choose the right products.' : 'This room does not need treatment, but you can still note what the client wants.'}`}</span></span>
      <Btn action="editWishes" size="sm" variant={has || !needed ? 'secondary' : 'primary'} icon={has ? 'pencil' : 'plus'}>{has ? 'Edit' : 'Fill in'}</Btn>
    </section>
  );
}

/* The pop-up opens by itself on coming to the step with nothing chosen yet (not behind another panel or the tour). */
function usePopUp(show: boolean) {
  const here = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (show && here.current && here.current.closest('#app') && !S.state.ui.sheet && !S.state.ui.tour) S.ui({ sheet: { kind: 'treat' } });
  }, []);
  return here;
}

export function TreatmentScreen({ ctx }: { ctx: Ctx }) {
  const p = ctx.project, g = D.geometry(p), a = D.assessment(p) as any;
  const here = usePopUp(!!a && !!g && a.available && !p.treatment.items.length);
  if (!a || !g) return <Note tone="warn">Treatment needs a room, a target and a valid measurement.</Note>;
  if (!a.available) return <Note tone="warn" icon="alert"><b>Treatment needs the room's average RT60, which this measurement does not have.</b>{` ${a.reason || ''} Measure again in Acoustic Measurement.`}</Note>;
  const plan = D.treatmentPlan(p) as any, sel = D.treatmentSelection(p) as any, pred = D.prediction(p) as any;
  // Sabine's equivalent absorption for the average RT60: what reaching the target needs, and what the plan adds (shown in the calculation).
  const need = D.absorptionGap(p) || 0;
  const added = pred ? acoustics.absorptionFromRT(g.V, pred.predicted) - acoustics.absorptionFromRT(g.V, pred.measured) : 0;
  const note = a.status === 'above' && need > 0.05 ? `Estimate from the average RT60 (Sabine's formula): about ${need.toFixed(1)} m² more absorption brings it from ${fmt.s(a.rt)} to ${fmt.s(TGT.aim(a.target))}${pred ? `; the plan adds the equivalent of ${added.toFixed(1)} m²` : ''}. The app works the plan out in each band and compares the average of them with the target.` : null;
  const c = ctx.state.ui.catalog, sol = c.view === 'product' && c.group ? SOL().get(c.group) : null;
  const first = sol ? chosenIn(p, sol) : [], edited = first.find((it: any) => it.id === p.treatment.active) || first[0], open = !!edited && edited.complete;
  const removed = ctx.state.ui.removed as { no: number; name: string } | null | undefined;
  return (
    <>
      <SizeChangeNote p={p} />
      {a.status === 'above' && need > 0.05 ? null : a.status === 'above'
        // The average is over the limit by next to nothing: there is no amount of absorption to show a goal for.
        ? <Note tone="warn">The average is just over the target. A small amount of treatment brings it inside.</Note>
        : a.verdict.open && !a.sizeChange
          ? <Note tone="warn">{`This room is not confirmed yet. ${a.verdict.open.text}. ${a.verdict.open.why} ${a.verdict.open.fix}`}</Note>
        : a.status === 'below'
          ? <Note tone="warn">{`${a.verdict.dry ? `The room is too dry already: its average is below ${fmt.s(a.verdict.dry.level)}` : 'The room is below the target range'}. Adding absorption would make it drier still, so treatment is not recommended. You can continue without it.`}</Note>
          : a.verdict.near ? <Note tone="good">{`The room is acceptable: its average is ${fmt.s(a.rt)}, ${EVAL.nearText(a.target)}. Treatment is optional: continue without it, or choose a product to bring it closer to ${fmt.s(a.target.preferred as number)}.`}</Note>
          : <Note tone="good">The room already meets the target. Treatment is optional: continue without it, or choose a product to explore.</Note>}
      {removed ? <div className="undo-bar" role="status"><Icon name="trash" size={15} sw={1.9} /><span>{`Removed #${removed.no} ${removed.name} from the plan.`}</span><Btn action="undoRemove" size="sm">Undo</Btn></div> : null}
      <WishBar p={p} needed={a.status === 'above'} />
      {/* The room with the treatment in it, large; beside it the plan, or the amount of the product that is open. */}
      <div className="treat-grid" id="treat-room" ref={here}>
        <Card cls="card-room"><PlanRoom p={p} sel={open ? edited : null} cov={open ? D.coverage(p, edited.placement)[0] : null} /></Card>
        {open ? <AmountCard p={p} sel={edited} pred={pred} a={a} /> : <PlanSide p={p} plan={plan} pred={pred} a={a} sel={sel} note={note} />}
      </div>
      {c.view === 'product' || c.view === 'category' || c.browsing ? <Explorer ctx={ctx} /> : (
        <div className="ts-more"><Btn action="browseAll" variant="ghost" icon="search">See every product with its test data</Btn></div>
      )}
      {plan.items.length ? <PlanTable p={p} plan={plan} pred={pred} sel={sel} note={note} /> : null}
    </>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export function treatmentPrimary(ctx: Ctx): PrimaryAction | null {
  const p = ctx.project, a = D.assessment(p);
  if (!a || !D.geometry(p) || !a.available) return null;
  return !D.treatmentPlan(p).items.length && !D.treatmentRequired(p) ? { label: 'Continue without treatment', action: 'continue' } : null;
}
