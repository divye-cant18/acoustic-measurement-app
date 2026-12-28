/* Speakers, the listener and the reflection points in the 3D room on Treatment. What is placed is kept with the project
   (project.sound); where the sound bounces comes from AM.services.reflections, worked out again from the room as it is
   drawn each time something moves. It only shows where: no amount, target or predicted RT60 depends on any of it.
     1st reflection point   where sound bounces once on its way from a speaker to the listener
     2nd reflection point   where it bounces the second time, over two surfaces
     covered                a panel or cloud of the plan, or treatment already fitted, is at that point
   Positions are in m from the room's corner of Walls 4 and 1: x along the length, z along the width, h above the floor. */
import { am, fmt, isNum, S, SURF } from '../lib';
import type { Project } from '../am';
import { type Laid, remember } from './arrange';
import type { Held3D, Piece3D, Point3D, Snapshot, Sound3D, Spot3D, Thing3D } from './room3d';
import { BOX, typeIdOf, typeLabel } from './roomSnapshot';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Place { x: number; z: number; h: number }
export interface SoundState { speakers: (Place & { id: string })[]; listener: Place | null; first: boolean; second: boolean }
type Room = { L: number; W: number; H: number };
type Hit = { key: string; x: number; y: number; z: number };
type Path = { order: 1 | 2; on: string[]; hits: Hit[] };
const RF = () => (am.services as any).reflections as { first(r: Room, s: unknown, l: unknown): Path[]; second(r: Room, s: unknown, l: unknown): Path[]; onWall(r: Room, h: Hit): { u: number; z: number } };
export const MAX_SPEAKERS = 6;
const EAR = 1.2, OFF_WALL = 0.75, CLOUD = 0.45; // a seated listener's ears; a speaker's usual distance from the wall; how far clouds are drawn below the ceiling
const LISTENER = 'listener';
const mm = (x: number) => Math.round(x * 1000) / 1000, clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));
const copy = <T,>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

export function soundOf(p: Project): SoundState {
  const s = (p.sound || {}) as Partial<SoundState>, ok = (q: any) => !!q && isNum(q.x) && isNum(q.z) && isNum(q.h);
  return { speakers: (Array.isArray(s.speakers) ? s.speakers : []).filter(ok).slice(0, MAX_SPEAKERS), listener: ok(s.listener) ? s.listener! : null, first: !!s.first, second: !!s.second };
}
// Inside the room as it is now (its size may have been changed since), clear of the walls it would stand in.
const within = (r: Room, q: Place, gap: number): Place => ({ x: mm(clamp(q.x, gap, r.L - gap)), z: mm(clamp(q.z, gap, r.W - gap)), h: mm(clamp(q.h, 0.3, r.H - 0.2)) });
const GAP = 0.2;
const near = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.z - b.z, a.h - b.h) < 0.35;

/* ---------- where the speakers are ---------- */
interface Source { id: string; name: string; at: Place; wall?: string }
/* The ones placed here, then those ticked "On this wall" in Room Setup, which hang there already. The sound of a speaker on
   a wall leaves from its front (0.2 m), and the wall it hangs on gives it no first bounce of its own. */
function sourcesOf(p: Project, snap: Snapshot): Source[] {
  const own = soundOf(p).speakers.map((q, i) => ({ id: q.id, name: `Speaker ${i + 1}`, at: within(snap, q, GAP) }));
  const hung = snap.walls.flatMap(w => w.things.filter((t: Thing3D) => t.type === 'speaker').map((t): Source => {
    const len = w.key === 'wall1' || w.key === 'wall3' ? snap.L : snap.W, u = (t.f0 + t.f1) / 2 * len, d = 0.2, h = (t.z0 + t.z1) / 2;
    const xz = w.key === 'wall1' ? { x: u, z: d } : w.key === 'wall2' ? { x: snap.L - d, z: u } : w.key === 'wall3' ? { x: snap.L - u, z: snap.W - d } : { x: d, z: snap.W - u };
    return { id: `on-${w.key}`, name: `Speaker on ${w.name}`, at: { ...xz, h }, wall: w.key };
  }));
  return [...own, ...hung];
}
const listenerOf = (p: Project, snap: Snapshot): Place | null => { const l = soundOf(p).listener; return l ? within(snap, l, GAP) : null; };
export const hasSpeaker = (p: Project, snap: Snapshot) => sourcesOf(p, snap).length > 0;

/* ---------- what is at a point ---------- */
// Whether x, z (from a cloud's centre) lies on it: its drawn outline (src/ui/room3d.ts cloudGeo).
function onOutline(q: Piece3D, x: number, z: number) {
  const w = q.w!, h = q.h!, shape = q.hung ? q.shape : 'rect';
  if (shape === 'round') return Math.hypot(x, z) <= w / 2;
  if (shape === 'hex') return [0, 1, 2].every(i => { const a = Math.PI / 6 + i * Math.PI / 3; return Math.abs(x * Math.sin(a) + z * Math.cos(a)) <= w / 2 * Math.cos(Math.PI / 6); });
  if (shape === 'petal') { const a = Math.atan2(-z, x); return Math.hypot(x, z) <= Math.max(w, h) / 2 * (0.8 + 0.2 * Math.cos(3 * a)); }
  return Math.abs(x) <= w / 2 && Math.abs(z) <= h / 2;
}
// A surface's description without its size, and nothing at all while its finish is not chosen.
const named = (t: string) => { const s = t.replace(/ on [\d.]+ % of it$/, '').replace(/ · [\d.]+ m$/, ''); return s === typeLabel('wall', '') ? '' : s; };
// Acoustic treatment that was in the room already (Room Setup): the surface's own type, or what covers part of it.
const fitted = (kind: 'wall' | 'ceiling', id: string | undefined): string | null => { const t = id ? SURF.typeOf(kind, id) : null; return SURF.fittedTreatment(t) ? t.name : null; };
/* The point's surface in words, and what covers it. before, after: the ends of the sound's path to and from it, since a cloud
   hangs in that path rather than on the ceiling itself. null: an open passage, where nothing is bounced back. */
function whatIsAt(p: Project, snap: Snapshot, pieces: Piece3D[], h: Hit, ends: Hit[] | { x: number; y: number; z: number }[]): { on: string; by: string | null } | null {
  const real = pieces.filter(q => !q.ghost), nameOf = (q: Piece3D) => q.info.split(' · ')[0], cx = h.x - snap.L / 2, cz = h.z - snap.W / 2;
  if (h.key === 'floor') { const m = snap.patches.find(q => q.key === 'floor' && Math.abs(cx - q.x) <= q.w / 2 && Math.abs(cz - q.z) <= q.h / 2); return { on: named(m ? m.info : snap.floor.info), by: null }; }
  if (h.key === 'ceiling') {
    const flat = real.find(q => q.key === 'ceiling' && !q.hung && onOutline(q, cx - q.x!, cz - q.z!));
    const y = snap.H - CLOUD, cloud = real.find(q => q.key === 'ceiling' && q.hung && ends.some(e => {
      if (e.y >= y) return false; // it comes from above the cloud
      const t = (y - e.y) / (h.y - e.y); return onOutline(q, e.x + (h.x - e.x) * t - snap.L / 2 - q.x!, e.z + (h.z - e.z) * t - snap.W / 2 - q.z!);
    }));
    const m = snap.patches.filter(q => q.key === 'ceiling' && Math.abs(cx - q.x) <= q.w / 2 && Math.abs(cz - q.z) <= q.h / 2).pop(), hit = cloud || flat; // a covering lies over the ceiling's sections: the last
    return { on: named(m ? m.info : snap.ceiling.info), by: hit ? nameOf(hit) : fitted('ceiling', m ? m.type : snap.ceiling.type) };
  }
  const w = snap.walls.find(q => q.key === h.key)!, len = h.key === 'wall1' || h.key === 'wall3' ? snap.L : snap.W, { u, z } = RF().onWall(snap, h), f = u / len;
  const piece = real.find(q => q.key === h.key && u >= q.u0! && u <= q.u1! && z >= q.z0! && z <= q.z1!);
  const op = w.ops.find(q => f >= q.f0 && f <= q.f1 && z >= q.z0 && z <= q.z1), cover = w.things.find(q => q.what === 'cover' && f >= q.f0 && f <= q.f1 && z <= q.z1);
  const part = w.parts.find(q => f >= q.f0 && f <= q.f1);
  if (op && op.kind === 'opening' && !cover) return null;
  const on = cover ? cover.info : op ? (op.kind === 'window' ? 'the window' : 'the door') : part ? part.info : typeLabel('wall', typeIdOf(p.room, h.key, 'wall'));
  return { on: named(on), by: piece ? nameOf(piece) : cover ? fitted('wall', cover.type) : op ? null : fitted('wall', part && part.type) };
}
// Where a point is, as somebody would measure it in the room.
function whereIs(p: Project, snap: Snapshot, h: Hit): string {
  if (!BOX.includes(h.key)) return `${h.key === 'floor' ? 'Floor' : 'Ceiling'} · ${fmt.m(mm(h.x))} from Wall 4 · ${fmt.m(mm(h.z))} from Wall 1`;
  const { u, z } = RF().onWall(snap, h), len = h.key === 'wall1' || h.key === 'wall3' ? snap.L : snap.W, own = SURF.surfaceModel(p.room, h.key).lengthM;
  return `${SURF.surfaceDef(h.key, p.room).name} · ${fmt.m(mm(u * (isNum(own) ? own / len : 1)))} from its left end · ${fmt.m(mm(z))} above the floor`;
}

/* ---------- the drawing's part of it ---------- */
export interface Sounds { drawing: Sound3D; first: { of: number; covered: number }; second: { of: number; covered: number } }
export function soundsOf(p: Project, snap: Snapshot, pieces: Piece3D[], state = soundOf(p)): Sounds {
  const q: Project = Object.assign({}, p, { sound: state }), src = snap.wallsOk ? sourcesOf(q, snap) : [], l = src.length ? listenerOf(q, snap) : null;
  const cx = snap.L / 2, cz = snap.W / 2, at = (v: { x: number; y: number; z: number }): [number, number, number] => [v.x - cx, v.y, v.z - cz];
  const things: Sound3D['things'] = src.filter(s => !s.wall).map(s => ({ id: s.id, kind: 'speaker', name: s.name, x: s.at.x - cx, y: s.at.h, z: s.at.z - cz }));
  if (l) things.push({ id: LISTENER, kind: 'listener', name: 'Listener', x: l.x - cx, y: l.h, z: l.z - cz });
  const points: Point3D[] = [], count = { 1: { of: 0, covered: 0 }, 2: { of: 0, covered: 0 } };
  if (l) for (const s of src) {
    const from = { x: s.at.x, y: s.at.h, z: s.at.z }, to = { x: l.x, y: l.h, z: l.z };
    const paths = [...(state.first ? RF().first(snap, from, to) : []), ...(state.second ? RF().second(snap, from, to) : [])].filter(w => w.on[0] !== s.wall);
    for (const w of paths) {
      const n = w.hits.length, h = w.hits[n - 1], ends = [w.hits[n - 2] || from, to], what = whatIsAt(q, snap, pieces, h, ends);
      if (!what || (n > 1 && !whatIsAt(q, snap, pieces, w.hits[0], [from, h]))) continue; // out through an open passage
      const c = count[w.order]; c.of++; if (what.by) c.covered++;
      const nth = w.order === 1 ? '1st' : '2nd';
      points.push({ id: `${s.id}|${w.on.join('>')}`, order: w.order, covered: !!what.by, path: [at(from), ...w.hits.map(at), at(to)], x: h.x - cx, y: h.y, z: h.z - cz,
        title: `${nth} reflection point`, info: `${whereIs(q, snap, h)} · from ${s.name}${n > 1 ? `, after ${BOX.includes(w.hits[0].key) ? SURF.surfaceDef(w.hits[0].key, p.room).name : `the ${w.hits[0].key}`}` : ''}`, short: h.key === 'floor' ? 'Floor' : h.key === 'ceiling' ? 'Ceiling' : SURF.surfaceDef(h.key, p.room).name, note: what.by ? `Covered by ${what.by}` : what.on ? `Not covered: ${what.on}` : 'Not covered' });
    }
  }
  return { drawing: { things, points }, first: count[1], second: count[2] };
}

/* ---------- placing them ---------- */
const roomNow = (): Room => { const r = (S.state.project as any).room; return { L: r.L, W: r.W, H: r.H }; };
function keep(next: SoundState, undo = true) {
  const before = copy(S.state.project!.sound);
  S.update((p: Project) => { p.sound = next; });
  if (undo) remember({ what: 'sound', before });
}
// The listener on the room's centre line, two thirds of the way back from Wall 4, facing it.
const seat = (r: Room): Place => within(r, { x: r.L * 0.62, z: r.W / 2, h: EAR }, GAP);
/* Where the next speaker goes: a pair at Wall 4 either side of the middle, then a pair at the other end, then wherever
   there is room along the long walls. */
function nextPlace(r: Room, taken: Place[]): Place {
  const x = Math.min(OFF_WALL, r.L / 4), spots = [[x, 0.25], [x, 0.75], [r.L - x, 0.25], [r.L - x, 0.75], [r.L / 2, 0.12], [r.L / 2, 0.88], [r.L / 3, 0.12], [r.L / 3, 0.88]];
  const all = spots.map(([a, f]) => within(r, { x: a, z: r.W * f, h: EAR }, GAP));
  return all.find(q => !taken.some(t => near(q, t))) || all[0];
}
// The first speaker brings the listener and turns the 1st reflection points on: they are what it is placed for.
export function addSpeaker() {
  const p = S.state.project!, s = soundOf(p), r = roomNow();
  if (s.speakers.length >= MAX_SPEAKERS) { S.toast(`Up to ${MAX_SPEAKERS} speakers can be placed.`); return null; }
  const listener = s.listener || seat(r), id = `s${1 + Math.max(0, ...s.speakers.map(q => parseInt(q.id.slice(1), 10) || 0))}`, at = nextPlace(r, [...s.speakers, listener]);
  keep({ ...s, speakers: [...s.speakers, { id, ...at }], listener, first: s.first || (!s.second && !s.speakers.length) });
  return id;
}
export function removeSpeaker(id: string) { const s = soundOf(S.state.project!); keep({ ...s, speakers: s.speakers.filter(q => q.id !== id) }); }
/* 1st or 2nd points shown or not. With no speaker anywhere yet, showing them places one. */
export function toggle(which: 'first' | 'second', snap: Snapshot) {
  const p = S.state.project!, s = soundOf(p), r = roomNow();
  if (hasSpeaker(p, snap)) { keep({ ...s, listener: s.listener || seat(r), [which]: !s[which] || !s.listener }, false); return; }
  const listener = s.listener || seat(r);
  keep({ ...s, speakers: [{ id: 's1', ...nextPlace(r, [listener]) }], listener, first: which === 'first', second: which === 'second' });
}
// The state with one of them somewhere else, or null where it would stand in another one.
function movedTo(id: string, want: Place): SoundState | null {
  const s = soundOf(S.state.project!), r = roomNow(), to = within(r, want, GAP), others = [...s.speakers.filter(q => q.id !== id), ...(id !== LISTENER && s.listener ? [s.listener] : [])];
  if (others.some(q => near(within(r, q, GAP), to))) return null;
  return id === LISTENER ? { ...s, listener: to } : { ...s, speakers: s.speakers.map(q => (q.id === id ? { id, ...to } : q)) };
}
export const placeOf = (p: Project, id: string): Place | null => { const s = soundOf(p), r = { L: p.room.L, W: p.room.W, H: p.room.H } as Room, q = id === LISTENER ? s.listener : s.speakers.find(x => x.id === id); return q ? within(r, q, GAP) : null; };
export function setPlace(id: string, patch: Partial<Place>): boolean {
  const now = placeOf(S.state.project!, id), next = now && movedTo(id, { ...now, ...patch });
  if (!next) return false;
  keep(next); return true;
}
const say = (q: Place) => `${fmt.m(q.x)} from Wall 4 · ${fmt.m(q.z)} from Wall 1 · ${fmt.m(q.h)} high`;
// Dragged over the floor at its own height, to the nearest 5 cm; the reflection points follow as it goes.
export function soundTo(l: Laid, snap: Snapshot, h: Extract<Held3D, { what: 'sound' }>, u: number, z: number): Spot3D | null {
  const p = S.state.project!, now = placeOf(p, h.id), five = (v: number) => Math.round(v * 20) / 20;
  const next = now && movedTo(h.id, { x: five(u + snap.L / 2), z: five(z + snap.W / 2), h: now.h });
  if (!next) return null;
  const q = (h.id === LISTENER ? next.listener : next.speakers.find(x => x.id === h.id))!;
  return { key: 'floor', u: q.x - snap.L / 2, z: q.z - snap.W / 2, say: say(q), sound: soundsOf(p, snap, l.pieces, next).drawing };
}
export function dropSound(snap: Snapshot, h: Extract<Held3D, { what: 'sound' }>, at: Spot3D) { setPlace(h.id, { x: at.u + snap.L / 2, z: at.z + snap.W / 2 }); }
/* eslint-enable @typescript-eslint/no-explicit-any */
