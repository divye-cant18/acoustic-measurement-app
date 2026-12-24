/* Placement — where the products of a treatment plan go on the room's walls and ceiling, as whole pieces at their real
   size, for the drawing of the room on the Treatment step (src/ui/room3d.ts). It never changes an amount: the plan's
   amounts come from the acoustic calculation (AM.derive); this only says where those pieces would go and how many of
   them fit there as whole pieces.

   Contract:
     layout(room, items, opts) -> { items: { [id]: { wanted, placed, fits, over, on: { [key]: n } } }, pieces: [...] }
       room   { L, W, H, walls: [{ key, len, blocks: [[u0, u1]] }] }   blocks: doors, windows and glass along the wall
       items  in plan order: { id, keys: [surface keys], hung, w, h, n }
                keys  'wall1' … or 'ceiling'; hung: a cloud, hung below the ceiling (else flat on the surface)
                w × h the piece in m (on a wall its width and height; on the ceiling its footprint); n whole pieces wanted
       opts   { ghostsFor: an item id }: the free spots where more of that item would go are returned too (ghost)
       fits   how many of the item fit there with the other products as they are; over: wanted − placed
     pieces   on a wall: { item, key, ghost, u0, u1, z0, z1 } (u along the wall from its left end, z up from the floor)
              on the ceiling: { item, key: 'ceiling', ghost, hung, x, z, w, h } (x along L, z along W, from the centre)
   Rules (simple: the spacing is not a finished design):
     walls    whole pieces in rows inside a band 0.26 m from the floor and the ceiling (one taller piece sits in the
              middle), 0.15 m clear of the corners, 0.01 m between pieces, 0.3 m between products; a door, a window or
              glass blocks its width over the full height. The products on a wall go side by side in plan order, the
              group centred in the free stretch; a product that fits keeps its place, one asking for more than is left
              gets what remains.
     several  (Walls; Walls and ceiling) the pieces are shared out in proportion to what fits on each surface.
     ceiling  a grid over the room, 0.5 m clear of the walls, spaced by the largest piece (+ 0.6 m when any is hung),
              filled from the centre in plan order.
   Pieces moved by hand (the plan item's spots, kept in piece order: { k: 'wall1', u, z } its left end and its bottom, or
   { k: 'ceiling', x, z } its centre): each stays where it was put for as long as it still fits there; the others, and
   any added since, take the free places nearest to them. With no spots at all the layout is the one above, unchanged.
     item.spots, wall.solids [{ u0, u1, z0, z1 }]   what a hand-placed piece must keep clear of: the openings themselves
                                                    (a panel may hang above a door or under a window), glass, fitted panels
     idx      each real piece's number within its item
     land(box, size, others, want) -> { u, z } | null   the free place nearest to where a piece is held, lined up with its
                                                    neighbours when it is within 7 cm of them; null when there is none */
(function (AM) {
  'use strict';
  const BAND = 0.26, CORNER = 0.15, GAP = 0.01, APART = 0.3, EDGE = 0.5;

  // The rows of a piece of height h on a wall of height H: [z0, z1] from the floor.
  function rowsOf(h, H) {
    const b0 = BAND, b1 = H - BAND, bh = b1 - b0;
    if (!(h > 0) || h > H - 0.1) return [];
    if (h >= bh) { const z0 = Math.max(0.05, (H - h) / 2); return [[z0, z0 + h]]; }
    const n = Math.floor((bh + GAP) / (h + GAP)), used = n * h + (n - 1) * GAP, z0 = (b0 + b1) / 2 - used / 2;
    return Array.from({ length: n }, (_, i) => [z0 + i * (h + GAP), z0 + i * (h + GAP) + h]);
  }
  // The free stretches of a wall: its length less the corners and its blocks.
  function freeOf(len, blocks) {
    let free = [[CORNER, len - CORNER]];
    (blocks || []).forEach(([a, b]) => {
      free = free.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, b), y]].filter(([p, q]) => q - p > 0.05)));
    });
    return free.filter(([x, y]) => y - x > 0.05);
  }
  const colsIn = (room, w) => Math.max(0, Math.floor((room + GAP) / (w + GAP)));
  const blockW = (w, c) => (c > 0 ? c * w + (c - 1) * GAP : 0);

  // One wall: its products side by side. xs: [{ id, w, h, n }] in plan order.
  function wall(len, H, blocks, xs, ghostsFor) {
    const slots = freeOf(len, blocks).map(iv => ({ iv, len: iv[1] - iv[0], used: [], w: 0 }));
    const out = xs.map(x => Object.assign({}, x, { rows: rowsOf(x.h, H), cols: 0, ghost: 0, slot: null }));
    const roomy = () => slots.slice().sort((a, b) => (b.len - b.w) - (a.len - a.w))[0] || null;
    const lead = s => (s.used.length ? APART : 0);
    const put = (x, s, c) => { x.slot = s; x.cols = c; if (c > 0) { s.w += lead(s) + blockW(x.w, c); s.used.push(x); } };
    const later = [];
    out.forEach(x => {
      const need = x.rows.length ? Math.ceil(x.n / x.rows.length) : 0;
      if (need <= 0) { x.slot = roomy(); return; }
      const s = slots.find(q => q.w + lead(q) + blockW(x.w, need) <= q.len + 1e-9);
      if (s) put(x, s, need); else later.push(x);
    });
    later.forEach(x => { const s = roomy(); if (s) put(x, s, colsIn(s.len - s.w - lead(s), x.w)); });
    out.forEach(x => {
      const s = x.slot, room = s ? s.len - s.w - (x.cols ? 0 : lead(s)) : 0;
      x.extra = x.rows.length ? colsIn(room, x.w) : 0;
      x.fits = (x.cols + x.extra) * x.rows.length;
      x.placed = Math.min(x.n, x.cols * x.rows.length);
    });
    const g = out.find(x => x.id === ghostsFor);
    if (g && g.slot && g.extra > 0) { const s = g.slot; if (!g.cols) { s.w += lead(s) - GAP; s.used.push(g); } s.w += g.extra * (g.w + GAP); g.ghost = g.extra; }
    const pieces = [];
    slots.forEach(s => {
      s.used.sort((a, b) => out.indexOf(a) - out.indexOf(b));
      let u = s.iv[0] + (s.len - s.w) / 2;
      s.used.forEach((x, j) => {
        if (j) u += APART;
        const total = x.cols + x.ghost;
        for (let c = 0; c < total; c++) {
          x.rows.forEach((r, ri) => {
            const real = c < x.cols && c * x.rows.length + ri < x.placed;
            if (real || x.id === ghostsFor) pieces.push({ item: x.id, ghost: !real, u0: u, u1: u + x.w, z0: r[0], z1: r[1] });
          });
          u += x.w + (c < total - 1 ? GAP : 0);
        }
      });
    });
    return { out, pieces };
  }

  // The ceiling: one grid over the room, filled from the centre. xs: [{ id, w, h, n, hung }] in plan order.
  function ceiling(L, W, xs, ghostsFor) {
    const big = Math.max(0.3, ...xs.map(x => Math.max(x.w, x.h))), sp = big + (xs.some(x => x.hung) ? 0.6 : GAP);
    const nx = Math.floor((L - 2 * EDGE + sp - big) / sp), nz = Math.floor((W - 2 * EDGE + sp - big) / sp), cells = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) cells.push({ x: (i - (nx - 1) / 2) * sp, z: (j - (nz - 1) / 2) * sp });
    cells.sort((a, b) => Math.hypot(a.x, a.z * (L / W)) - Math.hypot(b.x, b.z * (L / W)) || a.x - b.x || a.z - b.z);
    let at = 0;
    const out = [], pieces = [];
    xs.forEach(x => {
      const n = Math.max(0, Math.min(x.n, cells.length - at));
      out.push(Object.assign({}, x, { placed: n }));
      for (let q = 0; q < n; q++) pieces.push(Object.assign({ item: x.id, ghost: false, hung: !!x.hung, w: x.w, h: x.h }, cells[at + q]));
      at += n;
    });
    out.forEach(x => { x.fits = x.placed + (cells.length - at); });
    const g = xs.find(x => x.id === ghostsFor);
    if (g) for (let q = at; q < cells.length; q++) pieces.push(Object.assign({ item: g.id, ghost: true, hung: !!g.hung, w: g.w, h: g.h }, cells[q]));
    return { out, pieces };
  }

  const isWall = k => /^wall\d+$/.test(k);
  // How many of an item each surface takes: in proportion to what fits there alone, after the items before it.
  function share(n, caps) {
    const total = caps.reduce((s, c) => s + c, 0);
    if (!total) return caps.map(() => 0);
    const want = Math.min(n, total), raw = caps.map(c => (want * c) / total), got = raw.map(Math.floor);
    let left = want - got.reduce((s, c) => s + c, 0);
    raw.map((r, i) => [r - got[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0 && got[i] < caps[i]) { got[i]++; left--; } });
    return got;
  }

  /* ---------- pieces moved by hand ---------- */
  const EPS = 0.004, SNAP = 0.07, MARGIN = 0.02;   // EPS: positions are kept in whole mm
  const clash = (a, b, e = EPS) => a.u0 < b.u1 - e && a.u1 > b.u0 + e && a.z0 < b.z1 - e && a.z1 > b.z0 + e;
  const rectOf = (u, z, w, h) => ({ u0: u, u1: u + w, z0: z, z1: z + h });
  // A surface as a flat box: a wall from its left end and the floor, the ceiling from the room's centre.
  const boxOf = (room, k) => {
    if (k === 'ceiling') return { u0: -room.L / 2 + MARGIN, u1: room.L / 2 - MARGIN, z0: -room.W / 2 + MARGIN, z1: room.W / 2 - MARGIN };
    const w = (room.walls || []).find(x => x.key === k);
    return w ? { u0: MARGIN, u1: w.len - MARGIN, z0: MARGIN, z1: room.H - MARGIN } : null;
  };
  const inside = (b, r) => r.u0 >= b.u0 - EPS && r.u1 <= b.u1 + EPS && r.z0 >= b.z0 - EPS && r.z1 <= b.z1 + EPS;

  function land(box, size, others, want) {
    const { w, h } = size;
    if (!box || w > box.u1 - box.u0 + EPS || h > box.z1 - box.z0 + EPS) return null;
    const lim = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v)), lu = v => lim(v, box.u0, box.u1 - w), lz = v => lim(v, box.z0, box.z1 - h);
    const u = lu(want.u), z = lz(want.z), me = rectOf(u, z, w, h);
    const ok = (a, b) => { const r = rectOf(a, b, w, h); return inside(box, r) && !others.some(o => clash(r, o, EPS / 4)); }; // stricter than when it is read back, so rounding never undoes a drop
    const away = o => Math.hypot(Math.max(0, o.u0 - me.u1, me.u0 - o.u1), Math.max(0, o.z0 - me.z1, me.z0 - o.z1));
    const near = others.slice().sort((a, b) => away(a) - away(b)).slice(0, 14);
    // The lines it can sit on: beside or level with a neighbour, the middle of the surface, its edges.
    const us = [(box.u0 + box.u1 - w) / 2], zs = [];
    near.forEach(o => { const g = o.gap == null ? GAP : o.gap; us.push(o.u1 + g, o.u0 - g - w, o.u0, o.u1 - w); zs.push(o.z1 + g, o.z0 - g - h, o.z0, o.z1 - h); });
    const best = (list, v) => list.filter(x => Math.abs(x - v) <= SNAP).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    const su = best(us, u), sz = best(zs, z);
    for (const [a, b] of [[su, sz], [su, z], [u, sz], [u, z]]) if (a != null && b != null && ok(a, b)) return { u: a, z: b };
    const all = [];
    [u, box.u0, box.u1 - w, ...us].forEach(a => [z, box.z0, box.z1 - h, ...zs].forEach(b => all.push([a, b, Math.hypot(a - u, b - z)])));
    all.sort((a, b) => a[2] - b[2]);
    const hit = all.find(([a, b]) => ok(a, b));
    return hit ? { u: hit[0], z: hit[1] } : null;
  }

  // Every free place for a piece on a surface: in rows as the layout above makes them, left to right between what is there.
  function openings(room, k, it, taken) {
    const out = [], full = boxOf(room, k), c = k === 'ceiling';
    if (!full) return out;
    const e = c ? EDGE : CORNER, u0 = full.u0 - MARGIN + e, u1 = full.u1 + MARGIN - e, step = c ? (it.hung ? 0.6 : GAP) : GAP;
    let rows = c ? [] : rowsOf(it.h, room.H).map(r => r[0]);
    if (c) { const a = full.z0 - MARGIN + e, len = full.z1 + MARGIN - e - a, n = Math.max(0, Math.floor((len + step) / (it.h + step))), used = n * it.h + (n - 1) * step; rows = Array.from({ length: n }, (_, i) => a + (len - used) / 2 + i * (it.h + step)); }
    rows.forEach(z => {
      let u = u0;
      while (u + it.w <= u1 + 1e-9) {
        const r = rectOf(u, z, it.w, it.h), b = taken.filter(o => clash(r, o));
        if (b.length) u = Math.max(u + 0.005, ...b.map(o => o.u1 + (o.gap == null ? GAP : o.gap)));
        else { out.push(r); u += it.w + step; }
      }
    });
    return out;
  }

  function arranged(room, list, ghostsFor) {
    const wallOf = k => (room.walls || []).find(w => w.key === k), taken = {}, at = k => taken[k] || (taken[k] = k === 'ceiling' ? [] : ((wallOf(k) || {}).solids || []).map(s => Object.assign({ gap: 0 }, s)));
    const mid = r => [(r.u0 + r.u1) / 2, (r.z0 + r.z1) / 2];
    const jobs = list.map(it => {
      const keys = [...new Set((it.keys || []).map(k => (isWall(k) ? k : 'ceiling')))].filter(k => k === 'ceiling' || wallOf(k));
      return { it, keys, got: [], ghosts: [] };
    });
    const put = (j, i, k, r) => { j.got.push({ i, k, r }); at(k).push(r); };
    // First every piece where it was put, whichever product it is of, then the rest around them.
    jobs.forEach(j => (j.it.spots || []).slice(0, j.it.n).forEach((s, i) => {
      if (!s || !j.keys.includes(s.k)) return;
      const c = s.k === 'ceiling', r = rectOf(c ? s.x - j.it.w / 2 : s.u, c ? s.z - j.it.h / 2 : s.z, j.it.w, j.it.h);
      if (Number.isFinite(r.u0 + r.z0) && inside(boxOf(room, s.k), r) && !at(s.k).some(o => clash(r, o))) put(j, i, s.k, r);
    }));
    const free = j => j.keys.flatMap(k => openings(room, k, j.it, at(k)).map(r => ({ k, r })));
    jobs.forEach(j => {
      const has = new Set(j.got.map(g => g.i)), left = [];
      for (let i = 0; i < j.it.n; i++) if (!has.has(i)) left.push(i);
      if (!left.length) return;
      const spots = free(j), mine = j.got.slice();
      const far = ({ k, r }) => {
        const [u, z] = mid(r), same = mine.filter(g => g.k === k);
        if (same.length) return Math.min(...same.map(g => { const [a, b] = mid(g.r); return Math.hypot(a - u, b - z); }));
        const b = boxOf(room, k);
        return (mine.length ? 1000 : 0) + Math.hypot(u - (b.u0 + b.u1) / 2, (z - (b.z0 + b.z1) / 2) / 10);
      };
      let pick = spots.map(s => [far(s), s]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      if (!mine.length && j.keys.length > 1) { // a product with nothing placed yet: shared over its surfaces, as above
        const per = j.keys.map(k => pick.filter(s => s.k === k)), n = share(left.length, per.map(x => x.length));
        pick = per.flatMap((x, i) => x.slice(0, n[i]));
      }
      pick.slice(0, left.length).forEach((s, q) => put(j, left[q], s.k, s.r));
    });
    const res = {}, pieces = [];
    const out = (j, k, r, extra) => pieces.push(Object.assign({ key: k, item: j.it.id }, k === 'ceiling' ? { hung: !!j.it.hung, x: (r.u0 + r.u1) / 2, z: (r.z0 + r.z1) / 2, w: j.it.w, h: j.it.h } : r, extra));
    jobs.forEach(j => {
      const on = {}, more = free(j).length;
      j.keys.forEach(k => { on[k] = j.got.filter(g => g.k === k).length; });
      j.got.sort((a, b) => a.i - b.i).forEach((g, idx) => out(j, g.k, g.r, { ghost: false, idx }));
      res[j.it.id] = { wanted: j.it.n, placed: j.got.length, fits: j.got.length + more, over: Math.max(0, j.it.n - j.got.length), on };
    });
    const g = jobs.find(j => j.it.id === ghostsFor);
    if (g) free(g).forEach(s => out(g, s.k, s.r, { ghost: true }));
    return { items: res, pieces };
  }

  function layout(room, items, opts) {
    const ghostsFor = opts && opts.ghostsFor, on = {}, wallOf = k => (room.walls || []).find(w => w.key === k);
    const list = (items || []).filter(it => it && it.w > 0 && it.h > 0 && it.n >= 0);
    if (list.some(it => (it.spots || []).length)) return arranged(room, list, ghostsFor);
    // Each item's pieces shared over its surfaces, in plan order (an item's share is worked out against those before it).
    list.forEach(it => {
      const keys = [...new Set((it.keys || []).map(k => (isWall(k) ? k : 'ceiling')))].filter(k => k === 'ceiling' || wallOf(k));
      const capOn = k => { const before = (on[k] || []).map(x => Object.assign({}, x)); const probe = Object.assign({}, it, { n: 1e6 }); const r = k === 'ceiling' ? ceiling(room.L, room.W, before.concat([probe]), null) : wall(wallOf(k).len, room.H, wallOf(k).blocks, before.concat([probe]), null); return r.out[r.out.length - 1].placed; };
      const caps = keys.map(capOn), n = keys.length > 1 ? share(it.n, caps) : [it.n];
      if (keys.length > 1 && it.n > caps.reduce((s, c) => s + c, 0)) n[n.length - 1] += it.n - n.reduce((s, c) => s + c, 0);
      keys.forEach((k, i) => { (on[k] = on[k] || []).push({ id: it.id, w: it.w, h: it.h, n: n[i] || 0, hung: !!it.hung }); });
    });
    const res = {}, pieces = [];
    list.forEach(it => { res[it.id] = { wanted: it.n, placed: 0, fits: 0, over: 0, on: {} }; });
    Object.keys(on).forEach(k => {
      const r = k === 'ceiling' ? ceiling(room.L, room.W, on[k], ghostsFor) : wall(wallOf(k).len, room.H, wallOf(k).blocks, on[k], ghostsFor);
      r.out.forEach(x => { const s = res[x.id]; s.placed += x.placed; s.fits += x.fits; s.on[k] = x.placed; });
      r.pieces.forEach(p => pieces.push(Object.assign({ key: k }, p)));
    });
    Object.values(res).forEach(s => { s.over = Math.max(0, s.wanted - s.placed); });
    const nth = {};
    pieces.forEach(p => { if (!p.ghost) { p.idx = nth[p.item] || 0; nth[p.item] = p.idx + 1; } });
    return { items: res, pieces };
  }

  AM.services.placement = { layout, land, boxOf, rowsOf, freeOf, BAND, CORNER, GAP, APART };
})(window.AM);
