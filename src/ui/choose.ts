/* What the treatment pop-up (src/ui/TreatmentDialog.tsx) offers and changes: a draft of the plan's items, kept apart from
   the project until it is applied. Nothing is calculated here: the amounts, the mountings, the products that reach the
   target and the predicted average all come from AM.derive, on the project with the draft in place of its plan. */
import { CAT, D, DEMO, isNum, SURF, svc, TGT } from '../lib';
import type { Project } from '../am';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Side = 'wall' | 'ceiling';
export const PLACE: Record<Side, string> = { wall: 'Walls', ceiling: 'Ceiling' };
export const sideOf = (placement: string | null | undefined): Side => (placement === 'Ceiling' ? 'ceiling' : 'wall');
const X = D as any;

/** The project with the draft as its plan: what every check and result below is asked of. */
export const withPlan = (p: Project, items: any[]): Project => Object.assign({}, p, { treatment: Object.assign({}, p.treatment, { items, active: items.length ? items[items.length - 1].id : null }) });
export const amountOf = (p: Project, items: any[], id: string): number => { const it = X.treatmentItems(withPlan(p, items)).find((x: any) => x.id === id); return it ? it.areaM2 : 0; };
export const freeOn = (p: Project, side: Side): number => SURF.coveredBy(p.room, PLACE[side]).freeM2 || 0;

/* The amounts of the app's own products worked out around those the user set (the treatment stage's applyAutoPlan does
   the same to the project). */
export function replan(p: Project, items: any[]): any[] {
  const q = withPlan(p, items), plan = X.autoPlan(q), its: any[] = X.treatmentItems(q);
  return items.map(x => {
    const s = plan[x.id], it = its.find(i => i.id === x.id);
    return s && it ? Object.assign({}, x, it.mode === 'units' ? { quantity: s.quantity } : { size: 'area', areaM2: Math.round(s.areaM2 * 10) / 10 }) : x;
  });
}
const sized = (p: Project, raw: any, areaM2: number, up = false) => {
  const it = X.treatmentItems(withPlan(p, [raw]))[0], n = up ? Math.ceil : Math.floor;
  return Object.assign({}, raw, it.mode === 'units' ? { quantity: Math.max(0, n(areaM2 / it.size.areaM2 + (up ? -1e-9 : 1e-9))) } : { size: 'area', areaM2: Math.max(0, n(areaM2 * 10 + (up ? -1e-6 : 1e-6)) / 10) });
};
/* The product mounted as does best in this room, with the plan it joins. */
function mounted(p: Project, others: any[], raw: any): any {
  const items = [...others, raw], q = withPlan(p, items), it = X.treatmentItems(q).find((x: any) => x.id === raw.id);
  const rec = (it && X.recommendConfig(q, it)) || raw.configurationId;
  return Object.assign({}, raw, { configurationId: rec, recommendedConfig: rec, amountBy: 'app' });
}
// Whether a version can be predicted in this room: a tested mounting with a value in every band the room is judged in.
export const testedHere = (p: Project, product: any): boolean => {
  const used: number[] = D.summaryBands(p);
  return CAT.getAcousticConfigurations(product.id).some((c: any) => { const m = CAT.getOctaveAbsorption(c.id, DEMO.BANDS).missing; return !used.some(f => m.includes(f)); });
};

/* The amounts of the products nobody set by hand (the app's own, and those marked `split`), worked out together. One
   alone: the app's amount. Several: the least material is always the best absorber alone, which would leave the others
   out, so each gets its share of what it would need on its own and the first evens out the rest: a product somebody
   adds is really in the room. Shared amounts are then kept as set (amountBy 'user', split), so changing one product
   never changes another; a product set by hand is not touched here at all. */
function balance(p: Project, items: any[]): any[] {
  const own = (x: any) => x.amountBy === 'app' || !!x.split, hand = items.filter(x => !own(x)), mine = items.filter(own);
  if (!mine.length) return items;
  const at = (l: any[], id: string) => amountOf(p, l, id), free = items.map(x => (own(x) ? Object.assign({}, x, { amountBy: 'app', split: undefined }) : x));
  const status = D.assessment(p) as any, wanted = !!status && status.available && status.status === 'above'; // else the room needs none
  const all = replan(p, free);
  const keep = (l: any[]) => (l.length < 2 ? l : l.map(x => (x.amountBy === 'app' ? Object.assign({}, x, { amountBy: 'user', split: true }) : x)));
  if (wanted && mine.every(x => at(all, x.id) > 0)) return keep(all);
  const piece = (raw: any) => { const it = X.treatmentItems(withPlan(p, [raw]))[0]; return it.mode === 'units' ? it.size.areaM2 : 1; };
  const share = (raw: any) => {
    const r = Object.assign({}, raw, { amountBy: 'app', split: undefined }), one = piece(r), side = sideOf(r.placement);
    const need = wanted ? at(replan(p, [...hand, r]), r.id) : 0, taken = hand.filter(x => sideOf(x.placement) === side).reduce((n, x) => n + at(items, x.id), 0);
    // A room that needs none of it: a few pieces to start from.
    const got = sized(p, r, Math.min(Math.max(0, freeOn(p, side) - taken), Math.max(one, need > 0 ? need / mine.length : (hand.length ? 1 : 4) * one)), true);
    return Object.assign(at([got], r.id) > 0 ? got : sized(p, r, one, true), { amountBy: 'user', split: true });
  };
  let next = items.map(x => (own(x) ? share(x) : x));
  if (wanted && mine.length > 1) {
    const first = mine[0].id, even = replan(p, next.map(x => (x.id === first ? Object.assign({}, x, { amountBy: 'app' }) : x)));
    if (at(even, first) > 0) next = keep(even);
  }
  // Rounding up to whole pieces can go just over the free surface: one piece less of the largest until it fits.
  for (let k = 0; k < 12 && X.overfill(withPlan(p, next)); k++) {
    const big = next.filter(own).map(x => ({ x, m2: at(next, x.id), one: piece(x) })).filter(b => b.m2 > b.one * 1.5).sort((x, y) => y.m2 - x.m2)[0];
    if (!big) break;
    next = next.map(x => (x.id === big.x.id ? sized(p, x, big.m2 - big.one) : x));
  }
  return next;
}
export function addTo(p: Project, items: any[], productId: string, side: Side): any[] {
  const product = CAT.getProduct(productId);
  if (!product) return items;
  return balance(p, [...items, mounted(p, [], Object.assign(DEMO.newTreatmentItem(items), X.startItem(p, product), { placement: PLACE[side], spots: undefined }))]);
}
export const removeFrom = (p: Project, items: any[], id: string): any[] => balance(p, items.filter(x => x.id !== id));
/* The amount somebody sets, in pieces or m²; none takes the product out. The others stay as they are. */
export function setAmountOf(p: Project, items: any[], id: string, n: number): any[] {
  if (!(n > 0)) return items.filter(x => x.id !== id);
  const it = X.treatmentItems(withPlan(p, items)).find((x: any) => x.id === id);
  if (!it) return items;
  return items.map(x => (x.id === id ? Object.assign({}, x, it.mode === 'units' ? { quantity: Math.min(500, Math.round(n)) } : { size: 'area', areaM2: Math.round(n * 10) / 10 }, { amountBy: 'user', split: undefined })
    : x.amountBy === 'app' ? Object.assign({}, x, { amountBy: 'user', split: true }) : x));
}
/* Another version of a product already in the draft: the app's amounts again, or about the same area when it was set by hand. */
export function swapTo(p: Project, items: any[], id: string, productId: string): any[] {
  const old = items.find(x => x.id === id), product = CAT.getProduct(productId), area = amountOf(p, items, id);
  if (!old || !product) return items;
  const raw = mounted(p, [], Object.assign({}, X.startItem(p, product), { id, placement: old.placement, spots: undefined }));
  const next = old.amountBy === 'app' || old.split ? raw : Object.assign(sized(p, raw, area, true), { amountBy: 'user' });
  return balance(p, items.map(x => (x.id === id ? next : x)));
}

/* ---------- the recommended treatments ----------
   For the walls and for the ceiling: the finished product that reaches the target in this room with the least of it
   (AM.derive.scanProducts; soft wool boards only when nothing else does). Where none reaches it alone, the one that
   gets closest with all the free surface. Both together are the mix. */
const isSoft = (id: string) => ((svc as any).solutions.ofProduct(id) || {}).category === 'wool';
function bestProduct(p: Project, side: Side): string | null {
  const free = freeOn(p, side);
  if (!(free > 0)) return null;
  const found: any[] = X.scanProducts(p, PLACE[side]), pick = found.find(x => !isSoft(x.productId)) || found[0];
  if (pick) return pick.productId;
  const near = nearest(p, side, 'one')[0];
  return near ? near.id : null;
}
/* The finished products made for a side, with how far from the target each still leaves the room when it covers all the free
   surface there, closest first ('one': only the closest is wanted). */
export function nearest(p: Project, side: Side, how: 'one' | 'all' = 'all'): { id: string; off: number }[] {
  const free = freeOn(p, side), word = side === 'wall' ? 'Wall' : 'Ceiling', t = D.target(p) as any;
  if (!t || !(free > 0)) return [];
  let best: { id: string; off: number } | null = null;
  const all: { id: string; off: number }[] = [];
  for (const product of CAT.getProducts() as any[]) {
    if (!((product.application && product.application.surfaces) || []).includes(word) || isSoft(product.id) || !testedHere(p, product)) continue;
    let mine = Infinity;
    const start = Object.assign(DEMO.newTreatmentItem([]), X.startItem(p, product), { placement: PLACE[side], amountBy: 'user' });
    for (const c of CAT.getAcousticConfigurations(product.id) as any[]) {
      const pred = D.prediction(withPlan(p, [sized(p, Object.assign({}, start, { configurationId: c.id }), free)])) as any;
      if (!pred || !isNum(pred.predicted)) continue;
      const off = Math.abs(pred.predicted - TGT.aim(t));
      if (!best || off < best.off - 1e-9) best = { id: product.id, off };
      mine = Math.min(mine, off);
    }
    if (isFinite(mine)) all.push({ id: product.id, off: mine });
  }
  return how === 'one' ? (best ? [best] : []) : all.sort((x, y) => x.off - y.off);
}
export interface Ready { id: 'mix' | Side; title: string; items: any[]; pred: any; meets: boolean; best: boolean }
export function readyMade(p: Project): Ready[] {
  const wall = bestProduct(p, 'wall'), ceil = bestProduct(p, 'ceiling'), out: Ready[] = [];
  const put = (id: Ready['id'], title: string, items: any[]) => {
    const pred = D.prediction(withPlan(p, items)) as any;
    if (pred) out.push({ id, title, items, pred, meets: pred.predictedStatus === 'within', best: false });
  };
  const w = wall ? addTo(p, [], wall, 'wall') : null, c = ceil ? addTo(p, [], ceil, 'ceiling') : null;
  if (w && ceil) put('mix', 'Walls and ceiling', addTo(p, w, ceil, 'ceiling'));
  if (w) put('wall', 'Walls only', w);
  if (c) put('ceiling', 'Ceiling only', c);
  // The one marked: the mix when it reaches the target (sound absorbed on more than one side), else one that does, else the closest.
  const t = D.target(p) as any, off = (r: Ready) => Math.abs(r.pred.predicted - TGT.aim(t));
  const best = out.find(r => r.meets) || out.slice().sort((x, y) => off(x) - off(y))[0];
  if (best) best.best = true;
  return out;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
