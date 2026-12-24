/* The room as the 3D drawing shows it (src/ui/room3d.ts), from Room Setup's description: one source for Room Setup and
   the Treatment step, so both draw the same room. */
import { am, fmt, isNum, stageModel, SURF } from '../lib';
import type { Patch3D, Snapshot, Thing3D, Wall3D } from './room3d';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const BOX = ['wall1', 'wall2', 'wall3', 'wall4'];
export const surfOf = (r: any, k: string) => (r.surfaces || {})[k] || SURF.blankSurface();
export const typeIdOf = (r: any, k: string, kind: string) => { const x = SURF.typeOfSurface(surfOf(r, k), kind); return x ? x.type.id : ''; };
export const typeLabel = (kind: string, id: string) => { const t = id ? SURF.typeOf(kind, id) : null; return t ? t.name : 'Not chosen yet'; };
const dimError = (k: string, v: unknown): string | null => stageModel<{ dimError(k: string, v: unknown): string | null }>('room').dimError(k, v);

// The free place nearest to u for a door or window w wide on a wall L long, 5 cm clear of the others (they never overlap);
// gap 0: a part of a wall or ceiling, which may touch the next.
export function slideTo(L: number, w: number, others: { u0: number; u1: number }[], u: number, gap = 0.05): number | null {
  const at = (am.services as any).placement.land({ u0: 0, u1: L, z0: 0, z1: 1 }, { w, h: 1 }, others.map(o => ({ u0: o.u0, u1: o.u1, z0: 0, z1: 1, gap })), { u, z: 0 });
  return at ? at.u : null;
}

/* A wall laid out from its left end, in m: its sections, then its own type in the width they leave. Doors are placed
   where they were dragged to (the opening's `at`: the left end of each of its doors or windows, in m; src/ui/arrange.ts),
   else from the right end and windows from the left (sill 0.9 m), where they usually are.
   Without the wall's size, a 4 × 2.7 m outline. Drawn face-on on its card and in the 3D room. */
export interface Part { id?: string; type: string; u0: number; w: number }
/* Parts side by side along a length L: from the left end in order, or where they were dragged to (at); if those no longer
   fit so (the wall or a part was changed since), in order again. Never more than L in all. */
function strips(L: number, list: { id: string; type: string; w: unknown; at?: unknown }[]): Part[] {
  let used = 0;
  const row = list.map(x => { const w = isNum(x.w) && x.w > 0 ? Math.min(x.w, Math.max(0, L - used)) : 0, p: Part = { id: x.id, type: x.type, u0: used, w }; used += w; return p; });
  if (!list.some(x => isNum(x.at))) return row;
  const done: { u0: number; u1: number }[] = [], out = row.map(p => ({ ...p }));
  for (const byHand of [true, false]) for (let i = 0; i < list.length; i++) {
    const at = list[i].at, w = out[i].w;
    if (isNum(at) !== byHand || w <= 0) continue;
    const u = slideTo(L, w, done, byHand ? at as number : row[i].u0, 0);
    if (u == null) return row;
    out[i].u0 = u; done.push({ u0: u, u1: u + w });
  }
  return out;
}
export interface Op { kind: string; u0: number; u1: number; z0: number; z1: number; id: string; n: number; glass?: boolean }
export function wallLayout(model: any, s: any) {
  const known = isNum(model.lengthM) && isNum(model.heightM), L: number = known ? model.lengthM : 4, H: number = known ? model.heightM : 2.7;
  const own = SURF.typeOfSurface(s, 'wall'), ownId: string = own ? own.type.id : '';
  let parts: Part[] = strips(L, SURF.sectionsOf(s).map((x: any) => ({ id: x.id, type: x.type || '', w: x.widthM, at: x.at })));
  // the wall's own type in the width the sections leave: to their right, or on both sides of one that was dragged
  let end = 0;
  parts.slice().sort((a, b) => a.u0 - b.u0).forEach(x => { if (x.u0 - end > 0.004) parts = [...parts, { type: ownId, u0: end, w: x.u0 - end }]; end = Math.max(end, x.u0 + x.w); });
  parts.push({ type: ownId, u0: end, w: Math.max(0, L - end) });
  const ops: Op[] = [], placed: Op[] = [];
  // The dragged ones first, each kept inside the wall and clear of the others if the wall has changed since.
  (s.openings || []).forEach((o: any) => (Array.isArray(o.at) ? o.at : []).slice(0, isNum(o.count) && o.count >= 1 ? Math.floor(o.count) : 1).forEach((u: any, n: number) => {
    if (!isNum(u) || !(isNum(o.widthM) && isNum(o.heightM) && o.widthM > 0 && o.heightM > 0)) return;
    const w = Math.min(o.widthM, L), h = Math.min(o.heightM, H), z0 = o.kind === 'window' ? Math.max(0, Math.min(0.9, H - h)) : 0;
    const to = slideTo(L, w, placed, u) ?? Math.max(0, Math.min(L - w, u));
    placed.push({ kind: o.kind, u0: to, u1: to + w, z0, z1: z0 + h, id: o.id, n });
  }));
  // One not dragged steps past those that were.
  const past = (u0: number, u1: number) => placed.find(q => u0 < q.u1 && u1 > q.u0);
  let right = L - 0.3, left = 0.4;
  (s.openings || []).forEach((o: any) => {
    if (!(isNum(o.widthM) && isNum(o.heightM) && o.widthM > 0 && o.heightM > 0)) return;
    const h = Math.min(o.heightM, H);
    for (let i = 0; i < (isNum(o.count) && o.count >= 1 ? Math.floor(o.count) : 1); i++) {
      const own = placed.find(q => q.id === o.id && q.n === i);
      if (own) { ops.push(own); continue; }
      for (let q = o.kind === 'window' ? past(left, left + o.widthM) : past(right - o.widthM, right); q; q = o.kind === 'window' ? past(left, left + o.widthM) : past(right - o.widthM, right)) { if (o.kind === 'window') left = q.u1 + 0.4; else right = q.u0 - 0.3; }
      if (o.kind === 'window') { const z0 = Math.max(0, Math.min(0.9, H - h)); ops.push({ kind: o.kind, u0: left, u1: Math.min(L, left + o.widthM), z0, z1: z0 + h, id: o.id, n: i }); left += o.widthM + 0.4; }
      else { ops.push({ kind: o.kind, u0: Math.max(0, right - o.widthM), u1: Math.max(0, right), z0: 0, z1: h, id: o.id, n: i }); right -= o.widthM + 0.3; }
    }
  });
  ops.forEach(q => { const o = (s.openings || []).find((x: any) => x.id === q.id), t = o && SURF.openingTypeOf(o); if (t && t.id === 'glass-door') q.glass = true; });
  return { known, L, H, parts: parts.filter(x => x.w > 0), ops: ops.filter(o => o.u1 > o.u0) };
}

/* What is on a wall besides its doors and windows, in m from its left end and the floor: what covers part of it (its
   percentage of the wall's length, full height, as its area is counted) and the equipment ticked. No size is asked for
   equipment, so it is drawn at a typical one, and it is where it was dragged to, else where it usually is. */
export interface OnWall { id: string; what: Thing3D['what']; type: string; label: string; u0: number; u1: number; z0: number; z1: number }
const EQUIPMENT: Record<string, { w: number; h: number; u: number; top?: number; z?: number }> = { // u: along the wall, 0 to 1; top: below the ceiling
  ac: { w: 0.9, h: 0.3, u: 0.5, top: 0.15 }, speaker: { w: 0.25, h: 0.4, u: 0.12, top: 0.45 }, display: { w: 1.25, h: 0.72, u: 0.5, z: 1 },
  electrical: { w: 0.26, h: 0.13, u: 0.85, z: 0.3 }, services: { w: 0, h: 0.12, u: 0, top: 0.02 }, other: { w: 0.4, h: 0.4, u: 0.72, z: 1.3 }, // w 0: the whole wall
};
export function onWall(s: any, lay: { L: number; H: number; ops: Op[] }): OnWall[] {
  const { L, H } = lay, out: OnWall[] = [], c = s.cover, pct = c && isNum(c.pct) ? Math.max(0, Math.min(100, c.pct)) : 0;
  if (pct > 0) {
    const t = SURF.coverTypeOf(c, 'wall'), w = L * pct / 100, u0 = Math.max(0, Math.min(L - w, isNum(c.at) ? c.at : (L - w) / 2));
    out.push({ id: 'cover', what: 'cover', type: t ? t.id : '', label: `${t && t.id !== 'other' ? t.name : String(c.name || '').trim() || 'Covering'} on ${+pct.toFixed(1)} % of it`, u0, u1: u0 + w, z0: 0, z1: H });
  }
  const at = s.equipmentAt || {}, solids: any[] = lay.ops.map(o => ({ u0: o.u0, u1: o.u1, z0: o.z0, z1: o.z1, gap: 0.05 }));
  const kinds = SURF.equipmentOf(s).filter((e: any) => EQUIPMENT[e.type]).sort((a: any, b: any) => Number(!at[a.type]) - Number(!at[b.type])); // the dragged ones first
  kinds.forEach((e: any) => {
    const q = EQUIPMENT[e.type], w = q.w ? Math.min(q.w, L) : L, h = Math.min(q.h, H), p = at[e.type];
    const want = p && isNum(p.u) && isNum(p.z) ? p : { u: (L - w) * q.u, z: q.top != null ? H - q.top - h : q.z };
    const to = (am.services as any).placement.land({ u0: 0, u1: L, z0: 0, z1: H }, { w, h }, solids, want) || { u: Math.max(0, Math.min(L - w, want.u)), z: Math.max(0, Math.min(H - h, want.z)) };
    const r = { u0: to.u, u1: to.u + w, z0: to.z, z1: to.z + h };
    solids.push({ ...r, gap: 0.05 });
    out.push({ id: `eq:${e.type}`, what: 'equipment', type: e.type, label: `${e.label} (typical size)`, ...r });
  });
  return out;
}
/* What is on the floor and the ceiling, in m from the room's centre: what covers part of it (its share of the area, in the
   room's own shape) and the ceiling's further sections (their area across the width). */
function patchesOf(r: any, L: number, W: number, walls: boolean): Patch3D[] {
  const cover = (key: 'floor' | 'ceiling'): Patch3D[] => {
    const c = surfOf(r, key).cover, pct = c && isNum(c.pct) ? Math.max(0, Math.min(100, c.pct)) : 0;
    if (!pct) return [];
    const t = SURF.coverTypeOf(c, key), f = Math.sqrt(pct / 100), w = L * f, h = W * f, at = c.at && isNum(c.at.x) && isNum(c.at.z) ? c.at : { x: 0, z: 0 };
    const x = Math.max((w - L) / 2, Math.min((L - w) / 2, at.x)), z = Math.max((h - W) / 2, Math.min((W - h) / 2, at.z));
    return [{ id: 'cover', key, type: t ? t.id : '', info: `${t && t.id !== 'other' ? t.name : String(c.name || '').trim() || 'Covering'} on ${+pct.toFixed(1)} % of it`, x, z, w, h }];
  };
  if (!walls) return cover('floor');
  const more = SURF.ceilingKeysOf(r).slice(1).map((k: string) => ({ id: k, type: typeIdOf(r, k, 'ceiling'), w: isNum(surfOf(r, k).areaM2) ? surfOf(r, k).areaM2 / W : 0, at: surfOf(r, k).at }));
  return [...cover('floor'), ...strips(L, more).filter(p => p.w > 0).map((p): Patch3D => ({ id: p.id!, key: 'ceiling', type: p.type, info: `${SURF.surfaceDef(p.id!, r).name}, ${typeLabel('ceiling', p.type)}`, x: p.u0 + p.w / 2 - L / 2, z: 0, w: p.w, h: W })), ...cover('ceiling')];
}

// What the 3D room draws: the box as far as its size is entered, walls 1–4 laid out as on their cards with all that is on them, floor and
// ceiling.
export function snapshotOf(r: any): Snapshot {
  const ok = (k: string) => isNum(r[k]) && !dimError(k, r[k]), floorOk = ok('L') && ok('W'), wallsOk = floorOk && ok('H');
  const L: number = floorOk ? r.L : 4, W: number = floorOk ? r.W : 3, H: number = wallsOk ? r.H : 2.7;
  const walls = SURF.wallKeysOf(r).filter((k: string) => BOX.includes(k)).map((k: string): Wall3D => {
    const def = SURF.surfaceDef(k, r), s = surfOf(r, k), lay = wallLayout(SURF.surfaceModel(r, k), s);
    return {
      key: k as Wall3D['key'], name: s.label ? `${def.name} (${s.label})` : def.name,
      parts: lay.parts.map(x => ({ id: x.id, type: x.type, f0: x.u0 / lay.L, f1: (x.u0 + x.w) / lay.L, info: `${typeLabel('wall', x.type)}${lay.known ? ` · ${fmt.m(+x.w.toFixed(2))}` : ''}` })),
      ops: lay.ops.map(o => ({ kind: o.kind, f0: o.u0 / lay.L, f1: o.u1 / lay.L, z0: o.z0, z1: o.z1, id: o.id, n: o.n, glass: o.glass })),
      things: onWall(s, lay).map(x => ({ id: x.id, what: x.what, type: x.type, info: x.label, f0: x.u0 / lay.L, f1: x.u1 / lay.L, z0: x.z0, z1: x.z1 })),
    };
  });
  const fl = typeIdOf(r, 'floor', 'floor'), ce = typeIdOf(r, 'ceiling', 'ceiling');
  return {
    L, W, H, floorOk, wallsOk, walls, patches: floorOk ? patchesOf(r, L, W, wallsOk) : [],
    size: wallsOk ? `${fmt.m(L)} × ${fmt.m(W)} × ${fmt.m(H)} · ${(L * W * H).toFixed(0)} m³` : floorOk ? `${fmt.m(L)} × ${fmt.m(W)}` : '',
    message: !floorOk ? 'Enter the length and width: the floor appears' : !wallsOk ? 'Now the height: the walls go up' : '',
    floor: { type: fl, info: typeLabel('floor', fl) }, ceiling: { type: ce, info: typeLabel('ceiling', ce) },
  };
}

// A surface tapped in the drawing, in words: its name, what it is, how many parts, its area.
export function pickedText(r: any, k: string) {
  const def = SURF.surfaceDef(k, r);
  if (!def) return null;
  const s = surfOf(r, k), m = SURF.surfaceModel(r, k), n = def.kind === 'wall' ? SURF.sectionsOf(s).length : 0;
  return { name: s.label ? `${def.name} (${s.label})` : def.name, text: [SURF.typeText(s, def.kind) || 'Not described yet', n ? `${n + 1} parts` : '', m.grossM2 != null ? fmt.m2(m.grossM2) : ''].filter(Boolean).join(' · ') };
}
