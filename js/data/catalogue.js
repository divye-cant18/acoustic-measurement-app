/* What the online catalogue (catalog.univicoustic.com and its technical data sheets, read 28 December 2026) says about the
   products of the app it also has. The product cards show this, and nothing else, for them (AM.services.solutions.rating):
   the catalogue gives no sound absorption class, so none is shown. By hand; the ids are those of products.generated.js.
   Only for choosing: every calculation keeps the absorption per band of the NRC Master File, which the catalogue does not list.
     name  what the catalogue calls it     mm, gsm, finish  as the catalogue states them (left out: it does not state it)
     nrc, how  the NRC and its mounting    upTo             the NRC it can reach "with air gap/infill"
     core  the NRC of the core material: all the catalogue gives for the clouds, not a value of the finished cloud */
window.AM = window.AM || { services: {} };
window.AM.catalogueData = {
  source: 'https://catalog.univicoustic.com/',
  products: {
    'hd-vmt-printed-panel-2400-gsm-12-mm': { name: 'Flat Panel VMT (PET)', mm: 12, gsm: '2400', nrc: 0.45, how: 'with direct fix', upTo: 0.9 },
    'hd-vmt-printed-panel-3600-gsm-25-mm': { name: 'Flat Panel VMT (PET)', mm: 25, gsm: '3600', nrc: 0.7, how: 'with direct fix', upTo: 0.9 },
    'flat-panel-vmt-2600-gsm-20-mm': { name: 'Flat Panel VMT (PET Wool)', mm: 20, nrc: 0.7, how: 'with direct fix' },
    'flat-panel-vmt-4000-gsm-40-mm': { name: 'Flat Panel VMT (PET Wool)', mm: 40, nrc: 0.9, how: 'with direct fix' },
    'flat-panel-vmt-4500-gsm-40-mm': { name: 'Flat Panel VMT (PET Wool)', mm: 40, nrc: 0.9, how: 'with direct fix' },
    'uni-vicstrip-2400-laminate-gsm-12-mm': { name: 'Uni-VicStrip', mm: 12, gsm: '3400', nrc: 0.5, how: 'with direct fix', upTo: 0.8 },
    'uni-vicstrip-3600-laminate-gsm-25-mm': { name: 'Uni-VicStrip', mm: 25, gsm: '4600', nrc: 0.75, how: 'with direct fix' },
    'uni-vicstrip-3400-gsm-12-mm': { name: 'Uni-VicStrip', mm: 12, gsm: '3400', nrc: 0.8, how: 'with modular ceiling grid' },
    'uni-vicstrip-4600-gsm-25-mm': { name: 'Uni-VicStrip', mm: 25, gsm: '4600', nrc: 0.9, how: 'with modular ceiling grid' },
    'flat-round-cloud-2000-gsm-40-mm': { name: 'Geometric Clouds, Round', mm: 30, finish: 'Flat', core: 1 },
    'flat-square-cloud-2000-gsm-40-mm': { name: 'Geometric Clouds, Square', mm: 30, finish: 'Flat', core: 1 },
    'flat-hexagon-cloud-2000-gsm-40-mm': { name: 'Geometric Clouds, Hexagon', mm: 30, finish: 'Flat', core: 1 },
  },
};
