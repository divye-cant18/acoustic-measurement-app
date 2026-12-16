/* RoomReference — what "RT60 Reference Database.xlsx" knows about a room besides its target (js/data/rt60-reference.generated.js,
   made by `npm run rt60`). Shown on Room Setup, Target and in the report; nothing here changes a target or a measurement.

   Contract:
     room(room)         -> the workbook's entry for the room type { vMin, vMax, tips, others } | null (not one of its rooms)
     sizeNote(room, V)  -> a sentence when the volume is outside the usual size of this room type, else null
     others(room, rec)  -> what other sources say for this kind of room, for comparison only, without the source of the
                           target itself: [{ from (country or body), value ("at most 0.50 s"), note (what or which size), short, url }]
     tips(room)         -> [[label, text]] what to think about besides the number
     source(rec)        -> the target's source { short, full, where, url } (url null when the workbook does not have it) */
(function (AM) {
  'use strict';
  const { fmt, isNum, trimNum } = AM.util;
  const X = AM.rt60Reference || { refs: {}, rooms: {} }, DEMO = AM.demo;

  function room(r) {
    if (!r || !r.type) return null;
    const id = (DEMO.ALL_INDUSTRIES.find(i => i.name === r.industry) || {}).id;
    if (X.rooms[`${id}|${r.type}`]) return X.rooms[`${id}|${r.type}`];
    const k = Object.keys(X.rooms).find(x => x.split('|')[1] === r.type); // offered in a second industry too (home studio)
    return k ? X.rooms[k] : null;
  }
  function sizeNote(r, V) {
    const x = room(r);
    if (!x || !isNum(V) || (V >= x.vMin && V <= x.vMax)) return null;
    return `The usual size of this room type is ${trimNum(x.vMin)} to ${trimNum(x.vMax)} m³. This one is ${fmt.m3(V)}: check the size and the room type. You can still continue.`;
  }
  const valueOf = o => (isNum(o.min) && isNum(o.max) ? (o.min === o.max ? fmt.s(o.max) : `${o.min.toFixed(2)}–${fmt.s(o.max)}`) : isNum(o.max) ? `at most ${fmt.s(o.max)}` : isNum(o.best) ? `about ${fmt.s(o.best)}` : `at least ${fmt.s(o.min)}`);
  function others(r, rec) {
    const x = room(r), own = rec ? rec.refId : null, seen = new Set();
    return (x ? x.others : []).filter(o => o.ref !== own).map(o => {
      const ref = X.refs[o.ref] || {};
      return { from: ref.from || o.ref, value: valueOf(o), note: [o.what, o.size].filter(Boolean).join(' · '), short: ref.short || o.ref, url: ref.url || null };
    }).filter(o => { const k = `${o.from}|${o.value}|${o.note}`; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function tips(r) {
    const t = (room(r) || {}).tips;
    return t ? [['Why it matters', t.why], ['Privacy', t.privacy], ['People', t.people], ['Look out for', t.special]] : [];
  }
  function source(rec) {
    if (!rec) return null;
    const ref = rec.reference, x = rec.refId ? X.refs[rec.refId] : null;
    return { short: ref.short, full: [ref.number, ref.edition].filter(Boolean).join(', '), where: rec.criterion.sheet ? rec.criterion.name : null, url: ref.url || (x ? x.url : null) };
  }
  AM.services.reference = { room, sizeNote, others, tips, source };
})(window.AM);
