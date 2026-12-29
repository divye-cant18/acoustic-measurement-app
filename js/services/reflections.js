/* Reflections — where sound from a speaker bounces off the room on its way to a listener, for the drawing of the room on
   the Treatment step (src/ui/sound.ts, src/ui/room3d.ts), how strong each bounce is and which to treat first. It is handed
   the surfaces' absorption, knows no material itself and changes no result.

   The room is the box as it is drawn: x from Wall 4 along the length L, z from Wall 1 along the width W, y up from the
   floor to H, all in m. A surface sends sound on at the angle it came in at, so the sound that reaches the listener over
   one surface comes as if from the speaker's mirror image behind it: the point is where the straight line from that image
   to the listener crosses the surface. Over two surfaces the image is mirrored once more, in the second one.

   Contract:
     first(room, speaker, listener)  -> the 6 first reflections, one per surface: [{ order: 1, on: [key], hits: [hit], length }]
     second(room, speaker, listener) -> the 18 second ones: [{ order: 2, on: [key, key], hits: [hit, hit], length }]
       room { L, W, H }; speaker, listener { x, y, z } inside it; hit { key, x, y, z }, in the order the sound meets them;
       length: from speaker to listener that way, in m. `key` is 'wall1' … 'wall4', 'floor' or 'ceiling'.
       18: over two walls that meet (or a wall and the floor or ceiling) only one order is possible, 12 such pairs; between
       two that face each other both are, 3 pairs. A pair met exactly in its corner is counted once.
     onWall(room, hit) -> { u, z } on a wall: u from its left end as seen from inside, z above the floor (as in placement.js)
   A speaker or listener outside the box, or one on top of the other, gives no reflections.

   How strong a bounce is: its energy at the listener as a share of the direct sound's. Sound thins out with the square of the
   distance, and every surface on the way keeps its absorption coefficient α of it:
       (direct / length)² × (1 − α) of each surface, averaged over 500, 1000 and 2000 Hz (where speech is understood)
   It takes the speaker as equally loud in all directions and the surface as flat, so it is an estimate: a real speaker is
   louder in front.
     strength(direct, length, surfaces) -> 0 … 1, or null where a surface's α is not known at one of those bands (never guessed)
       direct, length in m; surfaces [{ [band]: α } | null] in the order they are met; an α above 1 counts as 1
     rank(points) -> { [id]: { n, priority } } for the first reflections: points [{ id, order, key, covered, strength, length }]
       priority 1 and 2: the two strongest on a wall or the ceiling that nothing covers yet and that are not weak already. The
       floor has none, since no panel goes there. n numbers them: the two first, then the others from strong to weak, then those
       without a strength
     WEAK: 0.1. A bounce 10 dB or more under the direct sound needs nothing: the limit EBU Tech 3276 sets for early
       reflections (the first 15 ms) in listening rooms */
(function (AM) {
  'use strict';
  const EPS = 1e-9;
  // Each surface: the axis it is square to, and where on it.
  const PLANES = {
    wall1: { a: 'z', at: () => 0 }, wall2: { a: 'x', at: r => r.L }, wall3: { a: 'z', at: r => r.W }, wall4: { a: 'x', at: () => 0 },
    floor: { a: 'y', at: () => 0 }, ceiling: { a: 'y', at: r => r.H },
  };
  const KEYS = Object.keys(PLANES), SIZE = { x: 'L', y: 'H', z: 'W' };
  const num = v => typeof v === 'number' && isFinite(v);
  const inside = (r, p) => !!p && ['x', 'y', 'z'].every(a => num(p[a]) && p[a] >= -EPS && p[a] <= r[SIZE[a]] + EPS);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const usable = (r, s, l) => !!r && [r.L, r.W, r.H].every(v => num(v) && v > 0) && inside(r, s) && inside(r, l) && dist(s, l) > 1e-6;
  const mirror = (r, k, p) => { const q = PLANES[k]; return Object.assign({}, p, { [q.a]: 2 * q.at(r) - p[q.a] }); };
  // Where the line from a to b crosses surface k between them, if that is on the surface itself.
  function cross(r, k, a, b) {
    const q = PLANES[k], d = b[q.a] - a[q.a];
    if (Math.abs(d) < EPS) return null;
    const t = (q.at(r) - a[q.a]) / d;
    if (t < -EPS || t > 1 + EPS) return null;
    const p = { key: k, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
    p[q.a] = q.at(r);
    return inside(r, p) ? p : null;
  }
  function first(r, s, l) {
    if (!usable(r, s, l)) return [];
    return KEYS.map(k => {
      const image = mirror(r, k, s), hit = cross(r, k, image, l);
      return hit && { order: 1, on: [k], hits: [hit], length: dist(image, l) };
    }).filter(Boolean);
  }
  function second(r, s, l) {
    if (!usable(r, s, l)) return [];
    const out = [], corners = new Set();
    KEYS.forEach(a => KEYS.forEach(b => {
      if (a === b) return;
      const one = mirror(r, a, s), two = mirror(r, b, one), h2 = cross(r, b, two, l), h1 = h2 && cross(r, a, one, h2);
      if (!h1) return;
      const meet = PLANES[a].a !== PLANES[b].a, pair = [a, b].sort().join();
      if (meet && corners.has(pair)) return; // met in the corner itself, where both orders are the same path
      if (meet) corners.add(pair);
      out.push({ order: 2, on: [a, b], hits: [h1, h2], length: dist(two, l) });
    }));
    return out;
  }
  function onWall(r, h) {
    return { u: h.key === 'wall1' ? h.x : h.key === 'wall2' ? h.z : h.key === 'wall3' ? r.L - h.x : r.W - h.z, z: h.y };
  }
  const BANDS = [500, 1000, 2000], WEAK = 0.1;
  function strength(direct, length, surfaces) {
    if (!num(direct) || !num(length) || direct <= 0 || length < direct - 1e-6) return null;
    let sum = 0;
    for (const f of BANDS) {
      let left = 1;
      for (const s of surfaces) { const a = s && s[f]; if (!num(a) || a < 0) return null; left *= 1 - Math.min(1, a); }
      sum += left;
    }
    return (direct / length) ** 2 * sum / BANDS.length;
  }
  function rank(points) {
    const ones = points.filter(q => q.order === 1), known = q => num(q.strength);
    // The strongest first; of two as strong, the shorter way, then the order they came in.
    const sorted = ones.map((q, i) => ({ q, i })).sort((a, b) => known(b.q) - known(a.q) || (known(a.q) && Math.abs(b.q.strength - a.q.strength) > 1e-9 ? b.q.strength - a.q.strength : 0) || a.q.length - b.q.length || a.i - b.i).map(x => x.q);
    const top = sorted.filter(q => q.key !== 'floor' && !q.covered && known(q) && q.strength >= WEAK).slice(0, 2);
    return Object.fromEntries([...top, ...sorted.filter(q => !top.includes(q))].map((q, i) => [q.id, { n: i + 1, priority: top.indexOf(q) + 1 }]));
  }
  AM.services.reflections = { first, second, onWall, strength, rank, BANDS, WEAK };
})(window.AM);
