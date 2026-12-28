/* The class and NRC shown when a product is chosen: every product of the NRC Master File (js/data/products.generated.js), and the
   figures the online catalogue also states (catalog.univicoustic.com, read 28 December 2026). Development only. Results on
   tests/product-rating.html and in window.RATING_TEST (window.RATING_DONE resolves). */
window.RATING_DONE = (async () => {
  'use strict';
  await window.HARNESS_READY;
  const CAT = AM.services.catalog, SOL = AM.services.solutions, esc = AM.util.esc, out = document.getElementById('pr-out'), results = window.RATING_TEST = [];
  const check = (name, ok, got = '') => { results.push({ name, ok: !!ok, got }); out.insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}">${ok ? '' : 'FAIL '}<b>${ok ? 'pass' : ''}</b> ${esc(name)} <small>${esc(String(got))}</small></li>`); };
  const all = CAT.getProducts(), raw = AM.productData.configurations, of = id => raw.filter(c => c.productId === id), letter = c => (c.ratings.nrcClass.raw.match(/^Class-([A-D])/) || [])[1];
  check('Every product of the file has an NRC and a class A to D', all.length === 90 && all.every(p => { const r = SOL.rating(p.id).main; return r && r.nrc > 0 && 'ABCD'.includes(r.grade) && r.meaning; }), `${all.length} products`);
  const wrong = all.filter(p => { const { main, best } = SOL.rating(p.id), cs = of(p.id), top = Math.max(...cs.map(c => c.ratings.nrc)); const has = r => cs.some(c => c.ratings.nrc === r.nrc && letter(c) === r.grade); return !has(main) || (best ? !has(best) || best.nrc !== top || best.nrc <= main.nrc : main.nrc !== top); });
  check('What is shown is one of the product\'s own tests, and "up to" is its best one', !wrong.length, wrong.map(p => p.id).join(', '));
  const direct = all.filter(p => of(p.id).some(c => c.condition.mounting === 'Direct fix' && !c.condition.backing));
  check('Where the product was tested with direct fix, that comes first', direct.length > 60 && direct.every(p => SOL.rating(p.id).main.how === 'with direct fix'), `${direct.length} products`);
  const each = all.flatMap(p => of(p.id).map(c => ({ c, r: SOL.rating(p.id, c.id).main })));
  check('With a mounting chosen, its own test is shown, for all 152', each.length === 152 && each.every(({ c, r }) => r.nrc === c.ratings.nrc && r.grade === letter(c)));
  check('An unknown product gives nothing, never a made-up value', SOL.rating('no-such-product').main === null && SOL.rating('no-such-product').best === null);
  const at = (name, mm) => { const p = all.find(x => x.sourceName.trim().toLowerCase() === name && x.thickness.mm === mm); return SOL.rating(p.id); };
  check('As in the online catalogue, with direct fix: PET panel 12 mm 0.45 and 25 mm 0.70; PET wool panel 20 mm 0.70 and 40 mm 0.90; Uni-VicStrip 12 mm 0.50 and 25 mm 0.75',
    at('hd vmt printed panel', 12).main.nrc === 0.45 && at('hd vmt printed panel', 25).main.nrc === 0.7 && at('flat panel vmt', 20).main.nrc === 0.7 && at('flat panel vmt', 40).main.nrc === 0.9 && at('uni-vicstrip', 12).main.nrc === 0.5 && at('uni-vicstrip', 25).main.nrc === 0.75);
  const homes = new Set(SOL.CATEGORIES.map(c => c.id));
  check('Every product belongs to one category, and every category\'s classes are named', SOL.all().every(s => homes.has(s.category) && /^Class [A-D]( to [A-D])?$/.test(SOL.classText(s))), SOL.all().map(s => `${s.name}: ${SOL.classText(s)}`).slice(0, 4).join('; '));
  const bad = results.filter(r => !r.ok).length;
  document.title = `${results.length - bad}/${results.length} passed`; document.getElementById('pr-status').textContent = document.title;
  return results;
})().catch(e => { document.title = `0/1 passed: ${e.message}`; document.getElementById('pr-status').textContent = `FAIL ${e.stack}`; });
