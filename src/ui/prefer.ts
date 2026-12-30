/* What the client wants (a few questions in the treatment pop-up, all optional) and the treatments recommended with it.
   In this order, always: 1. the measured RT60 against the target decides how much absorption the room needs and which
   sounds need it most; 2. Room Setup decides what fits and where; 3. the answers only choose among what works. Nothing
   is calculated here: amounts, mountings, coverage and predictions come from AM.derive (src/ui/choose.ts), and what is
   said of a product comes from its own test data. The weights below only rank plans that already reach the target: they
   never change a verdict, an amount or a prediction. */
import { am, CAT, D, DEMO, fmt, isNum, S, SURF, TGT } from '../lib';
import type { Project } from '../am';
import { addTo, amountOf, freeOn, nearest, PLACE, readyMade, setAmountOf, sideOf, type Side, withPlan } from './choose';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Look = 'plain' | 'textured' | 'printed';
// share: how much of a side with limited space can be used (0.5 or 0.25); not given: not known. problems: also kept in Room Setup.
export interface Wishes { place?: Side | 'both'; avoid?: ('hanging' | Side)[]; share?: Partial<Record<Side, number>>; look?: Look | 'any'; first?: 'fewest' | 'best' | 'balance'; fire?: 'B' | 'rated' | 'none'; problems?: string[]; free?: boolean; asked?: boolean }
export interface Question { id: 'place' | 'avoid' | 'look' | 'first' | 'problems' | 'fire'; title: string; hint: string; many?: boolean; options: { id: string; label: string }[] }
export const QUESTIONS: Question[] = [
  { id: 'place', title: 'Where can we install?', hint: 'Only products made for that place are used.', options: [{ id: 'wall', label: 'Walls' }, { id: 'ceiling', label: 'Ceiling' }, { id: 'both', label: 'Walls and ceiling' }] },
  { id: 'avoid', title: 'Is there anything to avoid?', hint: 'Choose all that apply.', many: true, options: [{ id: 'hanging', label: 'Nothing hanging from the ceiling' }, { id: 'wall', label: 'Limited wall space' }, { id: 'ceiling', label: 'Limited ceiling space' }, { id: 'none', label: 'No restrictions' }] },
  { id: 'look', title: 'What look does the client want?', hint: 'Used to choose among products that work.', options: [{ id: 'plain', label: 'Plain and simple' }, { id: 'textured', label: 'Textured or 3D' }, { id: 'printed', label: 'Printed design' }, { id: 'any', label: 'No preference' }] },
  { id: 'first', title: 'What matters most?', hint: 'Decides which option is shown first.', options: [{ id: 'fewest', label: 'Fewest panels' }, { id: 'best', label: 'Best sound result' }, { id: 'balance', label: 'A balance of both' }] },
  { id: 'problems', title: 'What bothers people most here?', hint: 'Choose all that apply. Kept in Room Setup too.', many: true, options: [{ id: 'echo', label: 'Echo' }, { id: 'speech', label: 'Speech is hard to understand' }, { id: 'calls', label: 'Poor sound on calls' }, { id: 'boomy', label: 'Boomy low sounds' }] },
  { id: 'fire', title: 'Is a fire rating required?', hint: 'European class (EN 13501-1), from the product list.', options: [{ id: 'B', label: 'Class B or better' }, { id: 'rated', label: 'Any fire-rated product' }, { id: 'none', label: 'Not required' }] },
];
const ASKED_HERE = ['echo', 'speech', 'calls', 'boomy'];   // the problems this step asks about; Room Setup has more
/** What the step starts from: the answers kept, and the problems as Room Setup has them now. */
export const startFrom = (p: Project, w: Wishes | null): Wishes => Object.assign({}, w || {}, { problems: (((p.room as any).problems || []) as string[]).filter(x => ASKED_HERE.includes(x)) });
export const wishesOf = (p: Project): Wishes | null => (p as any).prefs || null;
export const answered = (w: Wishes | null): boolean => !!w && !!(w.place || (w.avoid && w.avoid.length) || w.free || w.look || w.first || w.fire || (w.problems && w.problems.length));
// Kept with the project. It changes no result, so nothing is marked for review.
export const keepWishes = (w: Wishes) => S.update((q: any) => {
  q.prefs = Object.assign({}, w, { asked: true });
  if (w.problems) q.room.problems = [...(q.room.problems || []).filter((x: string) => !ASKED_HERE.includes(x)), ...w.problems];
});
/** The answers in a few words: "Walls only · nothing hanging · textured or 3D · fewest panels first". */
export function wishesText(w: Wishes): string {
  const say: (string | false | undefined)[] = [
    w.place === 'both' ? 'walls and ceiling' : w.place === 'wall' ? 'walls only' : w.place === 'ceiling' ? 'ceiling only' : false,
    ...(w.avoid || []).map(x => (x === 'hanging' ? 'nothing hanging' : w.share && w.share[x] ? `about ${w.share[x] === 0.5 ? 'half' : 'a quarter'} of the ${x === 'wall' ? 'walls' : 'ceiling'}` : `limited ${x} space`)), w.free && 'no restrictions',
    w.look === 'any' ? 'any look' : w.look === 'textured' ? 'textured or 3D' : w.look && `${w.look} look`,
    w.first === 'fewest' ? 'fewest panels first' : w.first === 'best' ? 'best sound first' : w.first === 'balance' && 'a balance of both',
    w.fire === 'B' ? 'fire class B or better' : w.fire === 'rated' && 'fire-rated',
  ];
  const t = say.filter(Boolean).join(' · ');
  return t && t[0].toUpperCase() + t.slice(1);
}

/* ---------- what the products are ---------- */
const X = D as any, SOL = () => (am.services as any).solutions;
const solOf = (id: string) => SOL().ofProduct(id) || {};
const hangs = (id: string) => solOf(id).category === 'clouds';
const soft = (id: string) => solOf(id).category === 'wool';
/** How a product looks, from what the product list calls it: printed; pressed, fluted or 3D; or plain. */
export function lookOf(id: string): Look | null {
  const k = String(solOf(id).kind || '');
  if (k === 'wool' || !k) return null; // soft boards, no finished look
  if (k === 'printed') return 'printed';
  return /-3d$|cloud-rect|fluted|rain|penray|relief|strips|tiles|roll/.test(k) ? 'textured' : 'plain';
}
/** The European fire class (EN 13501-1) the product list gives: "B,s1,d0"; null when it is not fire rated or not stated. */
export function fireOf(id: string): string | null {
  const f = ((CAT.getProduct(id) || {}).fire || []).find((x: any) => x.key === 'en-13501-1'), v = f ? String(f.value) : '';
  return /^[A-F]\d?[ ,]/.test(v) ? v : null;
}
const fireOk = (id: string, w: Wishes) => { if (!w.fire || w.fire === 'none') return true; const c = fireOf(id); return !!c && (w.fire === 'rated' || /^[AB]/.test(c)); };
const LOOKS: Record<Look, string> = { plain: 'Plain and simple', textured: 'Textured or 3D', printed: 'Printed design' };

/* ---------- what the room needs ---------- */
type Group = { id: 'low' | 'voices' | 'high'; label: string; bands: number[] };
export interface Needs { measured: number; aim: number; gapM2: number; most: Group | null; more: { group: Group; why: string } | null }
/* Which sounds are furthest from the target, from the measured RT60 in each band; and the one that counts double in the
   ranking because of what Room Setup says (video calls, speech hard to understand, boomy low sounds). */
export function needsOf(p: Project): Needs | null {
  const a = D.assessment(p) as any, r = D.room(p) as any;
  if (!a || !a.available || !r) return null;
  const aim = TGT.aim(a.target) as number, groups = X.SOUND_GROUPS as Group[];
  const over = groups.map(g => { const v = r.bands.filter((b: any) => g.bands.includes(b.f) && isNum(b.rt60)).map((b: any) => b.rt60 / aim); return { g, x: v.length ? v.reduce((s: number, n: number) => s + n, 0) / v.length : 0 }; });
  const top = over.slice().sort((x, y) => y.x - x.x)[0], q = p.room as any, has = (k: string, v: string) => (q[k] || []).includes(v), calls = (q.context || {}).calls === 'Often';
  const why = calls ? 'video calls are frequent here' : has('problems', 'speech') || has('outcomes', 'clarity') ? 'speech has to be clearer here' : has('problems', 'calls') || has('outcomes', 'calls') ? 'calls and recordings have to sound better here' : '';
  const by = (id: string) => groups.find(g => g.id === id)!;
  return {
    measured: a.rt, aim, gapM2: D.absorptionGap(p) || 0, most: top && top.x > 1 ? top.g : null,
    more: why ? { group: by('voices'), why } : has('problems', 'boomy') ? { group: by('low'), why: 'low sounds are boomy here' } : null,
  };
}
/* What Room Setup does not say yet and the prediction could use: walls and ceilings with nothing chosen. A panel there replaces
   a finish that is not known, so an average is taken for it. */
export function missingOf(p: Project): string[] {
  const q = p.room as any, keys: string[] = [...SURF.wallKeysOf(q), ...(SURF.ceilingKeysOf(q) || [])];
  return keys.filter(k => { const s = q.surfaces[k] || {}; return !s.type && !s.material; }).map(k => { const n = SURF.surfaceDef(k, q).name; return k === 'ceiling' ? 'the ceiling' : n; });
}
/* What Room Setup says that the salesperson should keep in mind; nothing of it is guessed. */
export function roomNotes(p: Project): string[] {
  const q = p.room as any, c = q.context || {}, out: string[] = [], n = needsOf(p), has = (k: string, v: string) => (q[k] || []).includes(v);
  if (n && n.more) out.push(`${n.more.group.label} count more in choosing the best acoustic match: ${n.more.why}.`);
  const busy = SURF.wallKeysOf(q).filter((k: string) => ((SURF.surfaceModel(q, k) || {}).equipment || []).length).map((k: string) => SURF.surfaceDef(k, q).name);
  if (busy.length) out.push(`${busy.join(', ')} ${busy.length > 1 ? 'have' : 'has'} equipment on ${busy.length > 1 ? 'them' : 'it'}. The free space does not leave it out, so check that the panels clear it.`);
  if (c.hygiene === 'Yes') out.push('Surfaces here must be washable. The product data does not say which products are: confirm it before ordering.');
  if (c.privacy === 'Yes' || has('problems', 'privacy') || has('problems', 'outside') || has('outcomes', 'privacy')) out.push('Panels reduce the echo inside the room. They do not stop sound passing through walls or doors.');
  const acoustic = (kind: string, id: string) => { const t = id ? SURF.typeOf(kind, id) : null; return !!t && (t.construction === 'acoustic-system' || /acoustic|ceiling-tiles|perforated/.test(t.finish || '')); };
  const fitted = [...SURF.wallKeysOf(q).map((k: string) => ['wall', k]), ...(SURF.ceilingKeysOf(q) || []).map((k: string) => ['ceiling', k])].some(([kind, k]: string[]) => {
    const s = q.surfaces[k]; return !!s && (acoustic(kind, s.type) || (s.sections || []).some((x: any) => acoustic(kind, x.type)) || !!(s.cover && (s.cover.type || s.cover.material)));
  });
  if (has('furnishings', 'absorbers') && !fitted) out.push('Room Setup says there are acoustic panels already, but not on which wall or ceiling. Add them there, so their space is not used twice.');
  return out;
}

/* ---------- the plans tried, and the ones shown ---------- */
type Role = 'acoustic' | 'look' | 'fewest' | 'balance' | 'closest';
export interface Option { id: string; title: string; roles: Role[]; items: any[]; pred: any; meets: boolean; best: boolean; why: string[]; absorbs: { label: string; share: number }[] }
export interface Advice { options: Option[]; notes: string[] }
interface Plan { items: any[]; pred: any; meets: boolean; score: number; m2: number; mix: boolean; looks: boolean }
const TITLE: Record<Role, string> = { acoustic: 'Best acoustic match', look: 'Best match for the look', fewest: 'Fewest panels', balance: 'Balanced choice', closest: 'Closest possible' };
const sig = (items: any[]) => JSON.stringify(items.map(x => [x.productId, x.configurationId, x.quantity, x.areaM2, x.placement]));

/* How closely a plan follows the target over the pitches, 0 being on it everywhere: the average alone (which decides
   whether it passes) can hide one pitch far too long behind others far too short. Bands outside the target's own count half,
   the sounds Room Setup points at double. */
function evenness(p: Project, pred: any, n: Needs): number {
  const t = D.target(p) as any, own: number[] = D.summaryBands(p), max = t.preferred == null;
  let sum = 0, all = 0;
  (pred.allBands && pred.allBands.length ? pred.allBands : pred.bands).forEach((b: any) => {
    if (!isNum(b.predicted) || !(b.predicted > 0)) return;
    const w = (own.includes(b.f) ? 1 : 0.5) * (n.more && n.more.group.bands.includes(b.f) ? 2 : 1), off = Math.log(b.predicted / n.aim);
    sum += w * (max ? Math.max(0, off) : Math.abs(off)); all += w;
  });
  return all ? sum / all : Infinity;
}

// How much of a side may be covered: all that is free, or the share the client gave.
const capOf = (p: Project, side: Side, w: Wishes) => freeOn(p, side) * ((w.avoid || []).includes(side) ? (w.share || {})[side] || 1 : 1);
const NEAR = 1.25; // where space is limited: products needing up to a quarter more than the one that needs least
/* The products to try on a side: one version of each (the one needing the least area) that reaches the target there on its
   own; where none does, the few that get closest. Joined with the other side (both), a product of the look asked for is
   tried too even if it is not enough by itself. */
function tryOn(p: Project, side: Side, w: Wishes, both: boolean, want: Look | null): string[] {
  const ok = (id: string) => !(side === 'ceiling' && hangs(id) && (w.avoid || []).includes('hanging')) && fireOk(id, w), cap = capOf(p, side, w);
  if (!(freeOn(p, side) > 0)) return [];
  let list: any[] = (X.scanProducts(p, PLACE[side]) as any[]).filter(x => ok(x.productId));
  if (list.some(x => !soft(x.productId))) list = list.filter(x => !soft(x.productId));
  // Limited space: those that reach the target within the share given (none: the least demanding ones, cut to it); share not known: those needing least.
  if (list.some(x => x.areaM2 <= cap + 1e-9)) list = list.filter(x => x.areaM2 <= cap + 1e-9);
  if ((w.avoid || []).includes(side) && !(w.share || {})[side] && list.length) list = list.filter(x => x.areaM2 <= list[0].areaM2 * NEAR + 1e-9);
  const seen = new Set<string>(), out: string[] = [];
  list.forEach(x => { const k = solOf(x.productId).key; if (!seen.has(k)) { seen.add(k); out.push(x.productId); } });
  const lacksLook = !!want && !out.some(id => lookOf(id) === want);
  if (out.length && !(both && lacksLook)) return out;
  const near = nearest(p, side).filter(x => ok(x.id) && !seen.has(solOf(x.id).key));
  const one = (l: { id: string }[], most: number) => l.forEach(x => { const k = solOf(x.id).key; if (most > 0 && !seen.has(k)) { seen.add(k); out.push(x.id); most--; } });
  if (!out.length) one(near, 4);
  if (want && !out.some(id => lookOf(id) === want)) one(near.filter(x => lookOf(x.id) === want), 1);
  return out;
}

/* The treatments for these answers, up to three. It pauses between plans so the screen stays alive; alive() false: no longer wanted. */
export async function recommend(p: Project, w: Wishes, alive: () => boolean): Promise<Advice | null> {
  const n = needsOf(p);
  if (!n) return { options: [], notes: [] };
  let last = performance.now();
  const rest = async () => { if (performance.now() - last > 24) { await new Promise(r => setTimeout(r, 0)); last = performance.now(); } return alive(); };
  const sides: Side[] = w.place === 'wall' || w.place === 'ceiling' ? [w.place] : ['wall', 'ceiling'];
  const want: Look | null = w.look && w.look !== 'any' ? w.look : null, both = sides.length > 1;
  const tried: Record<Side, string[]> = { wall: sides.includes('wall') ? tryOn(p, 'wall', w, both, want) : [], ceiling: sides.includes('ceiling') ? tryOn(p, 'ceiling', w, both, want) : [] };
  const offers = (s: Side) => !!want && tried[s].some(id => lookOf(id) === want);
  const plans: Plan[] = [];
  function add(items: any[]): Plan | null {
    const q = withPlan(p, items), its = X.treatmentItems(q) as any[], pred = X.prediction(q);
    if (!pred || !isNum(pred.predicted) || X.overfill(q) || (['wall', 'ceiling'] as Side[]).some(s => over(items, s)) || its.some(i => !(i.areaM2 > 0))) return null;
    // The look counts where a product of that look can go: no ceiling product is printed, so a printed wall is enough.
    const seen = its.filter(i => offers(sideOf(i.placement)));
    const x: Plan = {
      items, pred, meets: pred.predictedStatus === 'within', score: evenness(p, pred, n!), m2: its.reduce((s, i) => s + i.areaM2, 0), mix: its.length > 1,
      looks: seen.length > 0 && seen.every(i => lookOf(i.product.id) === want),
    };
    plans.push(x);
    return x;
  }
  /* No more on a side than the share the client gave: the product there cut to it, and the other side makes up the rest. */
  const onSide = (items: any[], s: Side) => items.filter(x => sideOf(x.placement) === s).reduce((m, x) => m + amountOf(p, items, x.id), 0), over = (items: any[], s: Side) => onSide(items, s) > capOf(p, s, w) + 0.05;
  const cut = (items: any[], s: Side): any[] => items.reduce((l: any[], x) => {
    if (sideOf(x.placement) !== s || !over(l, s)) return l;
    const it = (X.treatmentItems(withPlan(p, l)) as any[]).find(q => q.id === x.id), cap = capOf(p, s, w);
    return it ? setAmountOf(p, l, x.id, it.mode === 'units' ? Math.floor(cap / it.size.areaM2 + 1e-9) : Math.floor(cap * 10) / 10) : l;
  }, items);
  const one = (id: string, s: Side) => cut(addTo(p, [], id, s), s);
  const pair = (a: string, b: string) => {
    let m = addTo(p, one(a, 'wall'), b, 'ceiling');
    if (over(m, 'wall')) m = addTo(p, cut(m.filter(x => sideOf(x.placement) === 'wall').map(x => Object.assign({}, x, { amountBy: 'user', split: undefined })), 'wall'), b, 'ceiling');
    if (over(m, 'ceiling')) { const c = cut(m.filter(x => sideOf(x.placement) === 'ceiling').map(x => Object.assign({}, x, { amountBy: 'user', split: undefined })), 'ceiling'); if (c.length) m = addTo(p, c, a, 'wall'); }
    return m;
  };
  const alone: { side: Side; id: string; plan: Plan }[] = [];
  for (const side of ['wall', 'ceiling'] as Side[]) for (const id of tried[side]) {
    const plan = add(one(id, side));
    if (plan) alone.push({ side, id, plan });
    if (!(await rest())) return null;
  }
  // Walls and ceiling together: the best few of each, by sound, by look and by area.
  if (both) {
    const pick = (side: Side, most: number) => {
      const l = alone.filter(x => x.side === side), by = (f: (x: Plan) => number) => l.slice().sort((a, b) => f(a.plan) - f(b.plan)), out = [...by(x => x.score).slice(0, 2), ...by(x => x.score).filter(x => x.plan.looks).slice(0, 1), ...by(x => x.m2).slice(0, 1)];
      return [...new Set(out.map(x => x.id))].slice(0, most);
    };
    for (const a of pick('wall', 4)) for (const b of pick('ceiling', 3)) {
      add(pair(a, b));
      if (!(await rest())) return null;
    }
  }
  const notes: string[] = [], good = plans.filter(x => x.meets), least = (l: Plan[], f: (x: Plan) => number) => l.slice().sort((a, b) => f(a) - f(b))[0];
  const picked: { x: Plan; roles: Role[] }[] = [], take = (x: Plan | undefined, role: Role) => { if (!x) return; const same = picked.find(q => sig(q.x.items) === sig(x.items)); if (same) same.roles.push(role); else picked.push({ x, roles: [role] }); };
  if (good.length) {
    // Limited on one side only: a plan on that side alone is shown only when nothing else works.
    const tight = (['wall', 'ceiling'] as Side[]).filter(s => (w.avoid || []).includes(s)), roomy = tight.length === 1 ? good.filter(x => !x.items.every(i => sideOf(i.placement) === tight[0])) : good, pool = roomy.length ? roomy : good;
    // Sound absorbed on more than one side is a little better for the same evenness.
    const sound = (x: Plan) => x.score * (x.mix ? 0.95 : 1), few = (x: Plan) => x.m2 - (x.looks ? 1e-4 : 0); // by area: pieces differ in size, and some products are sold by the metre
    const s0 = Math.max(1e-6, sound(least(pool, sound))), f0 = Math.max(0.1, few(least(pool, few))), mid = (x: Plan) => sound(x) / s0 + few(x) / f0, styled = pool.filter(x => x.looks);
    const role: Record<string, () => void> = {
      acoustic: () => take(least(pool, sound), 'acoustic'), fewest: () => take(least(pool, few), 'fewest'),
      look: () => { if (want) take(least(styled, w.first === 'balance' ? mid : w.first === 'fewest' ? few : sound), 'look'); }, balance: () => take(least(pool, mid), 'balance'),
    };
    const order = w.first === 'fewest' ? ['fewest', 'look', 'acoustic'] : w.first === 'best' ? ['acoustic', 'look', 'fewest'] : w.first === 'balance' ? (want ? ['look', 'acoustic', 'fewest'] : ['balance', 'acoustic', 'fewest']) : want ? ['look', 'acoustic', 'fewest'] : ['acoustic', 'fewest'];
    order.forEach(k => role[k]());
    if (want && !styled.length) notes.push(`No ${want === 'textured' ? 'textured or 3D' : want} product reaches the target ${both ? 'in this room' : sides[0] === 'wall' ? 'on the walls of this room' : 'on the ceiling of this room'}, so products that do are shown.`);
  } else if (plans.length) {
    take(least(plans, x => Math.abs(x.pred.predicted - n.aim)), 'closest');
    if (!(await rest())) return null;
    const limits = sides.length < 2 || (w.avoid || []).length > 0 || w.fire === 'B' || w.fire === 'rated', free = limits && readyMade(p).some(r => r.meets);
    notes.push(`${limits ? 'With these answers no' : 'No'} product reaches ${fmt.s(n.aim)} in this room. The closest gets to ${fmt.s(picked[0].x.pred.predicted)}. ${free ? 'Without these limits the target can be reached: change the answers to see how.' : 'Tell the client before going on.'}`);
  } else notes.push(`${answered(w) ? 'With these answers no' : 'No'} product can be worked out for this room. ${answered(w) ? 'Change the answers, or choose' : 'Choose'} a product under Ceiling or Wall treatment.`);
  const options = picked.slice(0, 3).map(({ x, roles }, i): Option => {
    const its = X.treatmentItems(withPlan(p, x.items)) as any[];
    const share = (g: Group) => { let s = 0, m = 0; its.forEach(it => { const o = CAT.getOctaveAbsorption(it.configuration.id, DEMO.BANDS).values; g.bands.forEach(f => { if (isNum(o[f])) { s += Math.min(1, o[f]) * it.areaM2; m += it.areaM2; } }); }); return m ? s / m : NaN; };
    const absorbs = (X.SOUND_GROUPS as Group[]).map(g => ({ label: g.label, share: share(g) })).filter(q => isNum(q.share)), why: string[] = [];
    if (n.most) { const q = absorbs.find(z => z.label === n.most!.label); if (q) why.push(`${n.most.label} ${/s$/.test(n.most.label) ? 'are' : 'is'} furthest from the target here; it absorbs ${Math.round(q.share * 100)} % of them.`); }
    const takes = (['wall', 'ceiling'] as Side[]).map(s => ({ s, m: its.filter(it => sideOf(it.placement) === s).reduce((q, it) => q + it.areaM2, 0) })).filter(q => q.m > 0);
    why.push(`It fits: ${takes.map(q => `${fmt.m2(q.m)} of the ${fmt.m2(freeOn(p, q.s))} free on the ${q.s === 'wall' ? 'walls' : 'ceiling'}`).join(', and ')}.`);
    if (w.fire === 'B' || w.fire === 'rated') why.push(`Fire class (EN 13501-1): ${[...new Set(its.map(it => fireOf(it.product.id)))].join(' and ')}. Confirm the certificate before ordering.`);
    if (want) why.push(x.looks ? `${LOOKS[want]}, as asked.` : 'Not the look asked for.');
    if (roles.includes('acoustic')) why.push('Closest to the target across all the pitches.');
    if (roles.includes('fewest')) why.push(`Covers the least area of those that reach the target: ${fmt.m2(x.m2)}.`);
    if (roles.includes('balance')) why.push('The best mix of an even result and a small area.');
    return { id: sig(x.items), title: roles.map(r => TITLE[r]).map((t, k) => (k ? t[0].toLowerCase() + t.slice(1) : t)).join(' and '), roles, items: x.items, pred: x.pred, meets: x.meets, best: i === 0, why, absorbs };
  });
  return { options, notes };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
