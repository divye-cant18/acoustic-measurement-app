/* What is shown of a product when it is chosen: the catalogue's own figures for the 12 products the online catalogue has
   (js/data/catalogue.js; catalog.univicoustic.com, read 28 December 2026), the NRC Master File for the other 78. Development only. Results on
   tests/product-rating.html and in window.RATING_TEST (window.RATING_DONE resolves). */
window.RATING_DONE = (async () => {
  'use strict';
  await window.HARNESS_READY;
  const CAT = AM.services.catalog, SOL = AM.services.solutions, esc = AM.util.esc, out = document.getElementById('pr-out'), results = window.RATING_TEST = [];
  const check = (name, ok, got = '') => { results.push({ name, ok: !!ok, got }); out.insertAdjacentHTML('beforeend', `<li class="${ok ? 'ok' : 'bad'}">${ok ? '' : 'FAIL '}<b>${ok ? 'pass' : ''}</b> ${esc(name)} <small>${esc(String(got))}</small></li>`); };
  const WEB = AM.catalogueData.products, every = CAT.getProducts(), all = every.filter(p => !WEB[p.id]), raw = AM.productData.configurations, of = id => raw.filter(c => c.productId === id), letter = c => (c.ratings.nrcClass.raw.match(/^Class-([A-D])/) || [])[1];
  check('Every product the catalogue does not have shows an NRC and a class A to D from the file', every.length === 90 && all.length === 78 && all.every(p => { const r = SOL.rating(p.id).main; return r && r.nrc > 0 && 'ABCD'.includes(r.grade) && r.meaning; }), `${all.length} products`);
  const wrong = all.filter(p => { const { main, best } = SOL.rating(p.id), cs = of(p.id), top = Math.max(...cs.map(c => c.ratings.nrc)); const has = r => cs.some(c => c.ratings.nrc === r.nrc && letter(c) === r.grade); return !has(main) || (best ? !has(best) || best.nrc !== top || best.nrc <= main.nrc : main.nrc !== top); });
  check('What is shown is one of the product\'s own tests, and "up to" is its best one', !wrong.length, wrong.map(p => p.id).join(', '));
  const direct = all.filter(p => of(p.id).some(c => c.condition.mounting === 'Direct fix' && !c.condition.backing));
  check('Where the product was tested with direct fix, that comes first', direct.length > 50 && direct.every(p => SOL.rating(p.id).main.how === 'with direct fix'), `${direct.length} products`);
  const each = all.flatMap(p => of(p.id).map(c => ({ c, r: SOL.rating(p.id, c.id).main })));
  check('With a mounting chosen, its own test is shown', each.length === 152 - Object.keys(WEB).reduce((s, id) => s + of(id).length, 0) && each.every(({ c, r }) => r.nrc === c.ratings.nrc && r.grade === letter(c)));
  check('An unknown product gives nothing, never a made-up value', SOL.rating('no-such-product').main === null && SOL.rating('no-such-product').best === null);
  // Typed from the catalogue's data sheets, apart from js/data/catalogue.js: thickness, GSM, NRC, "up to", and the name there.
  const SHEET = { 'hd-vmt-printed-panel-2400-gsm-12-mm': [12, '2400', 0.45, 0.9, 'Flat Panel VMT (PET)'], 'hd-vmt-printed-panel-3600-gsm-25-mm': [25, '3600', 0.7, 0.9, 'Flat Panel VMT (PET)'],
    'flat-panel-vmt-2600-gsm-20-mm': [20, undefined, 0.7, undefined, 'Flat Panel VMT (PET Wool)'], 'flat-panel-vmt-4000-gsm-40-mm': [40, undefined, 0.9, undefined, 'Flat Panel VMT (PET Wool)'], 'flat-panel-vmt-4500-gsm-40-mm': [40, undefined, 0.9, undefined, 'Flat Panel VMT (PET Wool)'],
    'uni-vicstrip-2400-laminate-gsm-12-mm': [12, '3400', 0.5, 0.8, 'Uni-VicStrip'], 'uni-vicstrip-3600-laminate-gsm-25-mm': [25, '4600', 0.75, undefined, 'Uni-VicStrip'], 'uni-vicstrip-3400-gsm-12-mm': [12, '3400', 0.8, undefined, 'Uni-VicStrip'], 'uni-vicstrip-4600-gsm-25-mm': [25, '4600', 0.9, undefined, 'Uni-VicStrip'],
    'flat-round-cloud-2000-gsm-40-mm': [30], 'flat-square-cloud-2000-gsm-40-mm': [30], 'flat-hexagon-cloud-2000-gsm-40-mm': [30] };
  const ids = Object.keys(SHEET), nrcOf = r => (r ? r.nrc : undefined);
  check('The 12 products of the app the catalogue has, each with the catalogue\'s figures', Object.keys(WEB).length === 12 && ids.every(id => every.some(p => p.id === id) && WEB[id] && WEB[id].mm === SHEET[id][0] && WEB[id].gsm === SHEET[id][1] && nrcOf(SOL.rating(id).main) === SHEET[id][2] && nrcOf(SOL.rating(id).best) === SHEET[id][3] && (!SHEET[id][4] || SOL.rating(id).catalogue === SHEET[id][4])));
  check('No class is shown for them, whichever mounting is in use', ids.every(id => [undefined, ...of(id).map(c => c.id)].every(c => { const { main, best } = SOL.rating(id, c); return (!main || main.grade === null) && (!best || best.grade === null); })));
  check('With an air gap in use, they show what the catalogue says it can reach', ids.filter(id => SHEET[id][3]).every(id => of(id).filter(c => c.condition.mounting === 'Air gap' || c.condition.backing).every(c => { const r = SOL.rating(id, c.id).main; return r.nrc === SHEET[id][3] && r.upTo; })));
  check('A cloud shows the core material only, never as an NRC of the cloud', ids.slice(9).every(id => { const r = SOL.rating(id); return r.main === null && r.core === 1; }));
  const label = id => SOL.versionLabel(SOL.ofProduct(id), every.find(p => p.id === id)), labels = SOL.all().flatMap(s => s.products.map(p => `${s.key}|${SOL.versionLabel(s, p)}`));
  check('Versions carry the catalogue\'s weight, and no two versions of a product read the same', label(ids[5]).startsWith('12 mm · 3400 GSM') && label(ids[2]) === '20 mm' && label(ids[3]) === '40 mm · 4000 GSM' && new Set(labels).size === new Set(SOL.all().flatMap(s => s.products.map(p => `${s.key}|${SOL.variantLabel(s, p)}`))).size, ids.map(label).join('; '));
  check('The calculations still use the tested absorption of the file', ids.every(id => every.find(p => p.id === id).thickness.mm && of(id).every(c => CAT.getAcousticConfigurations(id).some(x => x.id === c.id && x.ratings.nrc === c.ratings.nrc))));
  const homes = new Set(SOL.CATEGORIES.map(c => c.id));
  check('Every product belongs to one category, and a class is named only where no version is in the catalogue', SOL.all().every(s => homes.has(s.category) && (s.products.some(p => WEB[p.id]) ? SOL.classText(s) === null : /^Class [A-D]( to [A-D])?$/.test(SOL.classText(s)))), SOL.all().map(s => `${s.name}: ${SOL.classText(s)}`).slice(0, 4).join('; '));
  const bad = results.filter(r => !r.ok).length;
  document.title = `${results.length - bad}/${results.length} passed`; document.getElementById('pr-status').textContent = document.title;
  return results;
})().catch(e => { document.title = `0/1 passed: ${e.message}`; document.getElementById('pr-status').textContent = `FAIL ${e.stack}`; });
