/* Moving things in the 3D room (src/ui/room3d.ts), the same on Room Setup and Treatment: all that Room Setup describes, and
   on Treatment the plan's panels and clouds too. The drawing says what is held and where the pointer is; this says where it
   would land (the nearest place it fits, AM.services.placement.land) and keeps it when it is let go.
     A door or window   along its wall, in the opening's `at` (m from the wall's left end, one per door or window of the
                        entry); or to another wall, which is the same change as one less there and one more here
     A part of a wall, what covers part of a wall   along its wall (`at`)
     Equipment          anywhere on its wall or another (equipmentAt { ac: { u, z } }); ticked there instead of here
     What covers part of the floor or ceiling, a ceiling section   over the floor or ceiling (`at`)
     A piece            the item's `spots`, one per piece, on the surfaces the product is set to go on
   A place is never an input to a result: areas, amounts, the prediction and the target are the same wherever a thing is
   dragged (only a door taken to another wall changes the two walls' areas, as the + and − do). */
import { am, fmt, isNum, S, SURF } from '../lib';
import type { Project } from '../am';
import type { Held3D, Moves3D, Piece3D, Snapshot, Spot3D } from './room3d';
import { onWall, slideTo, snapshotOf, surfOf, wallLayout, type Op } from './roomSnapshot';

/* eslint-disable @typescript-eslint/no-explicit-any */
const PL = () => (am.services as any).placement;
const mm = (x: number) => Math.round(x * 1000) / 1000;
const room = (): any => (S.state.project as any).room;
const copy = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const layOf = (r: any, k: string) => wallLayout(SURF.surfaceModel(r, k), surfOf(r, k));
const lengthOf = (r: any, k: string): number => (k === 'wall1' || k === 'wall3' ? r.L : r.W); // as drawn
const touch = () => !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

/* ---------- what Room Setup describes ---------- */
type Own = Exclude<Held3D, { what: 'piece' | 'sound' }>;
type Rect = { u0: number; u1: number; z0: number; z1: number };
interface Move { u: number; z: number; say: string; surfaces: any; wide: boolean } // wide: a door on another wall, which changes both walls
// A wall's openings with the place of every one drawn there written down, so moving one never shifts the others.
function placed(openings: any[], ops: Op[]) {
  return openings.map(o => {
    const n = isNum(o.count) && o.count >= 1 ? Math.floor(o.count) : 1, at = Array.from({ length: n }, (_, i) => { const q = ops.find(x => x.id === o.id && x.n === i); return q ? mm(q.u0) : null; });
    return at.some(x => x != null) ? Object.assign({}, o, { at }) : o;
  });
}
const fromLeft = (r: any, key: string, u: number) => `${SURF.surfaceDef(key, r).name} · ${fmt.m(mm(u))} from its left end`;
// Along its wall or to another. u: in m of the drawn wall, as everywhere here; a wall can have a length of its own.
function moveOpening(h: Extract<Own, { what: 'opening' }>, key: string, u: number): Move | null {
  const r = room(), from = layOf(r, h.key), lay = layOf(r, key), k = lay.L / lengthOf(r, key), mine = from.ops.find(o => o.id === h.id && o.n === h.n);
  if (!mine || !lay.known) return null;
  // The wall must have room for it at its own size, also in height.
  const w = mine.u1 - mine.u0, high = mine.z1 - mine.z0, to = high > lay.H + 1e-9 ? null : slideTo(lay.L, w, lay.ops.filter(o => o !== mine && !(key === h.key && o.id === h.id && o.n === h.n)), u * k);
  if (to == null) return null;
  const surfaces = copy(r.surfaces || {}), s = surfaces[h.key], wide = key !== h.key;
  s.openings = placed(s.openings, from.ops);
  const o = s.openings.find((x: any) => x.id === h.id);
  if (!wide) o.at[h.n] = mm(to);
  else {
    const t = surfaces[key] || (surfaces[key] = SURF.blankSurface()), theirs = placed(t.openings || [], lay.ops);
    const id = `o${1 + Math.max(0, ...theirs.map((x: any) => parseInt(String(x.id).slice(1), 10) || 0))}`;
    t.openings = [...theirs, Object.assign({}, o, { id, count: 1, at: [mm(to)] })];
    if (o.count > 1) { o.at.splice(h.n, 1); o.count = Math.floor(o.count) - 1; } else s.openings = s.openings.filter((x: any) => x !== o);
  }
  return { u: to / k, z: mine.z0, say: fromLeft(r, key, to), surfaces, wide };
}
// taken: the plan's pieces placed by hand, which equipment keeps clear of.
function moveThing(h: Extract<Own, { what: 'thing' }>, key: string, u: number, z: number, taken: (key: string) => Rect[]): Move | null {
  const r = room(), surfaces = copy(r.surfaces || {}), of = (k: string) => surfaces[k] || (surfaces[k] = SURF.blankSurface());
  if (h.key === 'floor' || h.key === 'ceiling') {
    const p = snapshotOf(r).patches.find(q => q.key === h.key && q.id === h.id);
    if (!p) return null;
    if (h.id !== 'cover') { // a ceiling section: along the room's length, beside the others
      const others = snapshotOf(r).patches.filter(q => q.key === 'ceiling' && q.id !== 'cover'), left = (q: { x: number; w: number }) => q.x - q.w / 2 + r.L / 2;
      const to = slideTo(r.L, p.w, others.filter(q => q !== others.find(x => x.id === h.id)).map(q => ({ u0: left(q), u1: left(q) + q.w })), u - p.w / 2 + r.L / 2, 0);
      if (to == null) return null;
      others.forEach(q => { of(q.id).at = mm(q.id === h.id ? to : left(q)); });
      return { u: to + p.w / 2 - r.L / 2, z: 0, say: `${SURF.surfaceDef(h.id, r).name} · ${fmt.m(mm(to))} from Wall 4`, surfaces, wide: false };
    }
    const to = PL().land({ u0: -r.L / 2, u1: r.L / 2, z0: -r.W / 2, z1: r.W / 2 }, { w: p.w, h: p.h }, [], { u: u - p.w / 2, z: z - p.h / 2 });
    if (!to) return null;
    const x = to.u + p.w / 2, y = to.z + p.h / 2;
    of(h.key).cover.at = { x: mm(x), z: mm(y) };
    return { u: x, z: y, say: `${fmt.m(mm(to.u + r.L / 2))} from Wall 4 · ${fmt.m(mm(to.z + r.W / 2))} from Wall 1`, surfaces, wide: false };
  }
  const lay = layOf(r, key), k = lay.L / lengthOf(r, key);
  if (h.id.startsWith('eq:')) {
    const type = h.id.slice(3), there = onWall(surfOf(r, key), lay), me = onWall(surfOf(r, h.key), layOf(r, h.key)).find(q => q.id === h.id);
    if (!me || (key !== h.key && there.some(q => q.id === h.id))) return null; // one of a kind to a wall, as it is ticked
    const w = type === 'services' ? lay.L : me.u1 - me.u0, high = me.z1 - me.z0, rest = there.filter(q => q.what === 'equipment' && q.id !== h.id);
    const to = PL().land({ u0: 0, u1: lay.L, z0: 0, z1: lay.H }, { w, h: high }, [...lay.ops, ...rest].map(q => ({ u0: q.u0, u1: q.u1, z0: q.z0, z1: q.z1, gap: 0.05 })).concat(taken(key).map(q => ({ ...q, u0: q.u0 * k, u1: q.u1 * k, gap: 0.02 }))), { u: u * k, z });
    if (!to) return null;
    const s = of(h.key), t = of(key), spot = (q: Rect) => ({ u: mm(q.u0), z: mm(q.z0) });
    t.equipmentAt = Object.assign({}, ...rest.map(q => ({ [q.type]: spot(q) })), { [type]: { u: mm(to.u), z: mm(to.z) } });
    if (key !== h.key) {
      const ids = (x: any): string[] => (x.equipment || []).map((e: any) => (e && typeof e === 'object' ? e.type : e));
      s.equipment = ids(s).filter(e => e !== type); if (s.equipmentAt) delete s.equipmentAt[type];
      t.equipment = [...ids(t), type];
      if (type === 'other') { if (s.equipmentOther) t.equipmentOther = s.equipmentOther; delete s.equipmentOther; }
    }
    return { u: to.u / k, z: to.z, say: `${fromLeft(r, key, to.u)} · ${fmt.m(mm(to.z))} above the floor`, surfaces, wide: false };
  }
  if (key !== h.key) return null; // a part of a wall and its covering stay on it
  if (h.id === 'cover') {
    const me = onWall(surfOf(r, key), lay).find(q => q.id === 'cover'), to = me ? slideTo(lay.L, me.u1 - me.u0, [], u * k, 0) : null;
    if (to == null) return null;
    of(key).cover.at = mm(to);
    return { u: to / k, z: 0, say: fromLeft(r, key, to), surfaces, wide: false };
  }
  const id = h.id.slice(4), secs = lay.parts.filter(q => q.id), me = secs.find(q => q.id === id);
  const to = me ? slideTo(lay.L, me.w, secs.filter(q => q !== me).map(q => ({ u0: q.u0, u1: q.u0 + q.w })), u * k, 0) : null;
  if (to == null) return null;
  of(key).sections.forEach((x: any) => { const q = secs.find(y => y.id === x.id); if (q) x.at = mm(x.id === id ? to : q.u0); });
  return { u: to / k, z: 0, say: fromLeft(r, key, to), surfaces, wide: false };
}
const NONE = (_key: string): Rect[] => [];
const moveOwn = (h: Own, key: string, u: number, z: number, taken = NONE) => (h.what === 'opening' ? moveOpening(h, key, u) : moveThing(h, key, u, z, taken));
let last: { at: string; room: any; spot: Spot3D | null } | null = null; // the pointer often moves within the same place
function ownTo(h: Own, key: string, u: number, z: number, taken = NONE): Spot3D | null {
  const m = moveOwn(h, key, u, z, taken), r = room();
  if (!m) return null;
  const at = `${JSON.stringify(h)} ${key} ${mm(m.u)} ${mm(m.z)}`;
  if (last && last.at === at && last.room === r.surfaces) return last.spot;
  const snap: Snapshot = snapshotOf(Object.assign({}, r, { surfaces: m.surfaces }));
  last = { at, room: r.surfaces, spot: { key, u: m.u, z: m.z, say: m.say, snap } };
  return last.spot;
}
function dropOwn(h: Own, at: Spot3D, taken = NONE) {
  const m = moveOwn(h, at.key, at.u, at.z, taken), before = copy(room().surfaces || {});
  if (!m) return;
  if (m.wide) S.set('room.surfaces', m.surfaces); else S.update((p: any) => { p.room.surfaces = m.surfaces; }); // only its place: nothing that depends on the room changes
  remember({ what: 'room', before, after: JSON.stringify(room().surfaces), wide: m.wide });
}

/* ---------- a plan's pieces ---------- */
export interface Laid { room: any; pieces: Piece3D[]; keysOf(item: string): string[] }
type Piece = Extract<Held3D, { what: 'piece' }>;
const rect = (q: Piece3D) => (q.key === 'ceiling' ? { u0: q.x! - q.w! / 2, u1: q.x! + q.w! / 2, z0: q.z! - q.h! / 2, z1: q.z! + q.h! / 2 } : { u0: q.u0!, u1: q.u1!, z0: q.z0!, z1: q.z1! });
function pieceTo(l: Laid, h: Piece, key: string, u: number, z: number): Spot3D | null {
  const real = l.pieces.filter(q => !q.ghost), me = real.find(q => q.item === h.item && q.idx === h.idx);
  if (!me || !l.keysOf(h.item).includes(key)) return null;
  const b = rect(me), size = { w: b.u1 - b.u0, h: b.z1 - b.z0 }, flat = key === 'ceiling', dx = flat ? size.w / 2 : 0, dz = flat ? size.h / 2 : 0; // the ceiling's places are centres
  const wall = l.room.walls.find((w: any) => w.key === key), solids = flat || !wall ? [] : wall.solids.map((x: any) => Object.assign({ gap: 0 }, x));
  const at = PL().land(PL().boxOf(l.room, key), size, [...solids, ...real.filter(q => q !== me && q.key === key).map(rect)], { u: u - dx, z: z - dz });
  if (!at) return null;
  const say = flat ? `${fmt.m(mm(at.u + l.room.L / 2))} from Wall 4 · ${fmt.m(mm(at.z + l.room.W / 2))} from Wall 1`
    : `${SURF.surfaceDef(key, room()).name} · ${fmt.m(mm(at.u))} from its left end · ${fmt.m(mm(at.z))} above the floor`;
  return { key, u: at.u + dx, z: at.z + dz, say };
}
const spotsNow = () => (S.state.project!.treatment.items as any[]).map(x => ({ id: x.id, spots: x.spots }));
const setSpots = (list: { id: string; spots?: any[] }[]) => S.update((p: Project) => {
  (p.treatment.items as any[]).forEach(x => { const s = list.find(q => q.id === x.id); if (!s) return; if (s.spots) x.spots = s.spots; else delete x.spots; });
});
// Every piece drawn is written down where it is, so moving one leaves the others alone.
function dropPiece(l: Laid, h: Piece, at: Spot3D) {
  const before = copy(spotsNow()), of = (q: Piece3D) => (q.key === 'ceiling' ? { k: 'ceiling', x: mm(q.x!), z: mm(q.z!) } : { k: q.key, u: mm(q.u0!), z: mm(q.z0!) });
  const held = at.key === 'ceiling' ? { k: 'ceiling', x: mm(at.u), z: mm(at.z) } : { k: at.key, u: mm(at.u), z: mm(at.z) };
  setSpots(before.map(({ id }) => {
    const mine = l.pieces.filter(q => !q.ghost && q.item === id).sort((a, b) => a.idx! - b.idx!);
    return { id, spots: mine.length ? mine.map(q => (id === h.item && q.idx === h.idx ? held : of(q))) : undefined };
  }));
  remember({ what: 'pieces', before });
}
export const movedByHand = (p: Project) => (p.treatment.items as any[]).some(x => (x.spots || []).length > 0);
// Back to the app's own arrangement.
export function arrangeForMe() { const before = copy(spotsNow()); setSpots(before.map(({ id }) => ({ id }))); remember({ what: 'pieces', before }); }

/* ---------- undo and redo: the moves made in this visit of the project, last one first ---------- */
type Step = { what: 'room'; before: any; after: string; wide: boolean } | { what: 'pieces'; before: any[] } | { what: 'sound'; before: unknown }; // sound: speakers and the listener (src/ui/sound.ts)
let steps: Step[] = [], undone: Step[] = [], of = '';
export function remember(s: Step) { const id = S.state.project!.id; if (of !== id) { of = id; steps = []; } steps = [...steps.slice(-29), s]; undone = []; S.ui({}); } // a new move: nothing left to redo
// A move of something in the room is only taken back (or put back) while the walls are as that move left them: a later change to them is never lost.
const can = (list: Step[], what: 'room' | 'any') => {
  const s = list[list.length - 1];
  if (!s || !S.state.project || S.state.project.id !== of) return false;
  return s.what === 'room' ? JSON.stringify(room().surfaces) === s.after : what === 'any';
};
export const canUndo = (what: 'room' | 'any') => can(steps, what);
export const canRedo = (what: 'room' | 'any') => can(undone, what);
// "Undo" for a speaker placed or taken out as well as moved; else "Undo move".
const say = (list: Step[], word: string) => (list.length && list[list.length - 1].what === 'sound' ? word : `${word} move`);
export const undoText = () => say(steps, 'Undo');
export const redoText = () => say(undone, 'Redo');
// The same step the other way round: what is there now, to go back to.
const reversed = (s: Step): Step => (s.what === 'pieces' ? { what: 'pieces', before: copy(spotsNow()) }
  : s.what === 'sound' ? { what: 'sound', before: S.state.project!.sound ? copy(S.state.project!.sound) : undefined }
  : { what: 'room', before: copy(room().surfaces), after: '', wide: s.wide }); // after: once it is applied, below
function apply(s: Step) {
  if (s.what === 'pieces') setSpots(s.before);
  else if (s.what === 'sound') S.update((p: Project) => { const was: any = s.before, now: any = p.sound; p.sound = was && now ? { ...was, first: now.first, second: now.second } : was; }); // which points are shown stays as it is
  else if (s.wide) S.set('room.surfaces', s.before);
  else S.update((p: any) => { p.room.surfaces = s.before; });
}
function flip(s: Step) {
  const r = reversed(s);
  apply(s);
  if (r.what === 'room') r.after = JSON.stringify(room().surfaces);
  return r;
}
export function undoMove() {
  const s = steps[steps.length - 1]; if (!s) return;
  steps = steps.slice(0, -1);
  undone = [...undone, flip(s)]; S.ui({});
}
export function redoMove() {
  const s = undone[undone.length - 1]; if (!s) return;
  undone = undone.slice(0, -1);
  steps = [...steps, flip(s)]; S.ui({});
}

/* ---------- for the drawing ---------- */
const TURN = ' · drag elsewhere to turn';
export const roomMoves = (): Moves3D => ({
  hint: `Drag doors, windows or equipment to move them${touch() ? '' : TURN}`,
  can: h => h.what !== 'piece' && h.what !== 'sound',
  to: (h, key, u, z) => (h.what === 'piece' || h.what === 'sound' ? null : ownTo(h, key, u, z)),
  drop: (h, at) => { if (h.what !== 'piece' && h.what !== 'sound') dropOwn(h, at); },
});
// On Treatment the plan's pieces as well, and the speakers and the listener (sound). now: the plan as it is laid out when
// something is held.
export const planMoves = (now: () => Laid, sound: Pick<Moves3D, 'to' | 'drop'>): Moves3D => {
  const taken = (key: string) => (S.state.project && movedByHand(S.state.project) ? now().pieces.filter(q => !q.ghost && q.key === key).map(rect) : []);
  return {
    hint: `Drag panels, doors or equipment to move them${touch() ? '' : TURN}`,
    can: h => h.what !== 'piece' || now().keysOf(h.item).length > 0,
    to: (h, key, u, z) => (h.what === 'sound' ? sound.to(h, key, u, z) : h.what === 'piece' ? pieceTo(now(), h, key, u, z) : ownTo(h, key, u, z, taken)),
    drop: (h, at) => { if (h.what === 'sound') sound.drop(h, at); else if (h.what === 'piece') dropPiece(now(), h, at); else dropOwn(h, at, taken); },
  };
};
/* eslint-enable @typescript-eslint/no-explicit-any */
