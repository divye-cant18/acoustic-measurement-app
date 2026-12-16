/* Runs the app's target code with a workbook import and checks that they fit together (tools/update_rt60.py, `npm run rt60`):
     1 every room and activity the app offers has a target at every size from 25 to 300 m3
     2 every row of "App Gap Targets" belongs to a room and activity the app offers, and is used at some size
     3 every target of the app's own criteria has a trust level, for the same rule, and no trust level is left over
     4 where "App Trust Levels" says the main number is the same as the workbook's, it is
   Usage: node tools/check_rt60.mjs [path of rt60-reference.generated.js]. Exit code 1 and the reasons when something is wrong. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEN = process.argv[2] || path.join(ROOT, 'js/data/rt60-reference.generated.js');
const noop = () => {};
const ctx = { console, Math, Date, JSON, Intl, setTimeout, addEventListener: noop, localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, navigator: { userAgent: '' }, location: { search: '', hash: '' },
  document: { addEventListener: noop, getElementById: () => null, createElement: () => ({ getContext: () => null, style: {} }), documentElement: {} } };
ctx.window = ctx; ctx.self = ctx;
vm.createContext(ctx);
['js/core/util.js', 'js/data/demo.js', 'js/data/targets.js', GEN, 'js/data/materials.js', 'js/data/room-form.js', 'js/services/acoustics.js', 'js/services/target.js', 'js/services/evaluation.js']
  .forEach(f => vm.runInContext(fs.readFileSync(path.isAbsolute(f) ? f : path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
const { demo: D, rt60Reference: X, services: { target: T, evaluation: E }, targetData: TD } = ctx.AM;
const problems = [], said = new Set();
// key: one problem is said once, at the first size it is found.
const bad = (s, key = s) => { if (!said.has(key)) { said.add(key); problems.push(s); } };

// Room sizes: every volume from 5 to 300 m3 (and a few beyond) with low, normal and high ceilings.
const room = (industry, type, use, V, H) => { const f = V / H, L = Math.sqrt(f * 1.4); return { industry, type, use, L, W: f / L, H }; };
const VOLUMES = [5, 8, 10, 15, 20, 24.9, 25, 27, 29.9, 30, 35, 40, 50, 60, 75, 85, 99.9, 100, 101, 120, 141, 142, 150, 180, 200, 220, 249, 250, 251, 275, 299, 300], BIG = [301, 400, 500, 650, 900, 1500, 2500], HEIGHTS = [2.4, 2.7, 3, 3.5, 4.5];
const used = new Set(), trusted = new Set(); let count = 0;
D.INDUSTRIES.forEach(({ name: industry, id }) => D.roomTypesFor(industry).filter(t => t !== D.OTHER_TYPE).forEach(type => {
  const uses = T.knownUses(type);
  if (!uses.length) bad(`${industry}, ${type}: the app has no activity for this room.`);
  uses.forEach(use => {
    const name = `${industry}, ${type}, ${use}`;
    [...VOLUMES, ...BIG].forEach(V => HEIGHTS.forEach(H => {
      const r = room(industry, type, use, V, H), a = T.availability(r), t = a.target;
      count++;
      if (a.status !== 'ok') { if (V >= 25 && V <= 300) bad(`${name}: no target at ${V} m³.`, `${name}|none`); return; }
      const rec = T.recommend(r);
      if (!T.complete(t) || (t.form === 'range' && !(t.min > 0 && t.min <= t.preferred && t.preferred <= t.max))) bad(`${name}: the target at ${V} m³ is not usable (${JSON.stringify([t.min, t.preferred, t.max])}).`);
      if (E.policyFor(r, t).id === 'default') bad(`${name}: the app does not know how to check the target at ${V} m³.`);
      if (!rec.trust) bad(`${name}: no trust level for the rule ${a.criterion.id} (sheet “App Trust Levels”).`);
      const own = rows => { const k = rows.filter(([x]) => x.industry === id); return (k.length ? k : rows)[0]; };
      const at = list => (own(list.map((x, i) => [x, i]).filter(([x]) => x.type === type && x.use === use && x.rule === a.criterion.id)) || [null, -1])[1];
      if (a.criterion.sheet) used.add(`${at(X.gaps)}|${type}|${use}|${a.criterion.id}`);
      else {
        const k = at(X.trust);
        trusted.add(k);
        if (k >= 0 && X.trust[k].same) compare(name, type, X.trust[k].industry, r, t, V, H);
      }
    }));
  });
}));
// The main number of the workbook's own rules ("Calculator Rules", Table 2: the last one that covers the size).
function compare(name, type, industry, r, t, V, H) {
  const floor = r.L * r.W, inside = (x, lo, hi) => (lo == null || x >= lo - 1e-9) && (hi == null || x <= hi + 1e-9);
  const rows = X.lead.filter(q => (q[0] === `${industry}|${type}`) && inside(V, q[1], q[2]) && inside(floor, q[3], q[4]));
  if (!rows.length) return;
  const q = rows[rows.length - 1], [, , , , , k, a, b, c, d, tall, maxF, maxS, prefF, prefS] = q, n = x => x || 0;
  const base = tall ? 0.163 / (H > 2.5 ? 1 / (3.13 + 4.69 * Math.log10(H)) : 0.2) : n(k) + n(a) * Math.log10(V) + n(b) * Math.cbrt(V / 100) + n(c) * V + n(d) * V * V;
  const at = (f, s) => (f == null && s == null ? null : n(f) * base + n(s)), want = t.form === 'max' ? at(maxF, maxS) : at(prefF, prefS), have = t.form === 'max' ? t.max : t.preferred;
  if (want != null && Math.abs(want - have) > 0.0151) bad(`${name}: the app's own rule gives ${have.toFixed(2)} s at ${V} m³, the workbook ${want.toFixed(2)} s. The app's own rules are not changed by this tool: ask a developer to change both, or write “No, on purpose”.`, `${name}|differs`);
}
const first = x => X.gaps.findIndex(y => y.industry === x.industry && y.type === x.type && y.use === x.use && y.rule === x.rule);
X.gaps.forEach(x => { if (!used.has(`${first(x)}|${x.type}|${x.use}|${x.rule}`)) bad(`App Gap Targets, ${x.industry}, ${x.type}, ${x.use}, ${x.v.join('–')} m³: the app never uses this row (a room or activity it does not have, or its own rule already covers the size).`); });
X.trust.forEach((x, i) => { if (!trusted.has(i)) bad(`App Trust Levels, ${x.industry}, ${x.type}, ${x.use}: the app has no such target with the rule ${x.rule}.`); });
Object.keys(X.rooms).forEach(k => { const [i, t] = k.split('|'); if (!D.INDUSTRIES.some(x => x.id === i && D.inScope(x.name, t))) bad(`Master RT60 Database: the app does not offer ${i}, ${t}.`); });
if (problems.length) { console.log(`The app and the workbook do not fit together (${problems.length}):`); problems.slice(0, 40).forEach(p => console.log(`  - ${p}`)); process.exit(1); }
console.log(`Checked ${count} rooms: every room and activity has a target from 25 to 300 m³, and the app agrees with the workbook.`);
