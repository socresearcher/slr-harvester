/**
 * Reading reference files (.bib, .ris) and writing Zotero items.
 *   await load('ui-import.js'); await checkImport();        // nothing is sent
 *   await checkImport({ zotero: true });                     // also reads Zotero's public sample library and item schema
 * Returns the failures; an empty list means everything passed.
 */
(function () {
  'use strict';
  const read = (t, name) => SLRViews.parseImportFile(t, name).records.map(SLRViews.toImportedArticle);
  const TITLES = [
    [String.raw`{\"o}ffentlich`, 'öffentlich'], [String.raw`Andr\'{e} \'e`, 'André é'], [String.raw`Fran\c{c}ois \c c`, 'François ç'],
    [String.raw`\v{S}i\v{z}ek`, 'Šižek'], [String.raw`Stra{\ss}e`, 'Straße'], [String.raw`Stra\ss e`, 'Straße'], [String.raw`S{\o}ren`, 'Søren'],
    [String.raw`{\L}{\'o}d{\'z}`, 'Łódź'], [String.raw`Zotero {\textbar} Home`, 'Zotero | Home'], [String.raw`1990{\textendash}2000`, '1990–2000'],
    [String.raw`na{\"\i}ve`, 'naïve'], [String.raw`A \& B 50\%`, 'A & B 50%'], [String.raw`$\alpha$-diversity`, String.raw`$\alpha$-diversity`], ['{Social} space', 'Social space'],
  ];
  window.checkImport = async function ({ zotero = false } = {}) {
    const failures = []; let checks = 0; const yes = (ok, what) => { checks++; if (!ok) failures.push(what); };
    for (const [tex, plain] of TITLES) { const t = read(`@article{k,\n title = {${tex}},\n year = {1681}\n}`, 'x.bib')[0].title; yes(t === plain, `${tex} is read as ${t}`); }
    yes(read('@book{k,\n title = {Old},\n year = {1681}\n}', 'x.bib')[0].date === '1681', 'years before 1900');
    yes(read('TY  - JOUR\nTI  - X\nDA  - 2000///\nER  - \n', 'x.ris')[0].date === '2000', 'padded RIS date');
    yes(read('TY  - JOUR\nTI  - X\nDA  - 2017/08/22/\nER  - \n', 'x.ris')[0].date === '2017/08/22', 'full RIS date');
    if (!zotero) return { checks, failures };

    const get = async p => (await fetch('https://api.zotero.org' + p)).text(), lib = '/users/475425/items/top?limit=100&format=';
    const [ris, bib, json, schemaText] = [await get(lib + 'ris'), await get(lib + 'bibtex'), JSON.parse(await get(lib + 'json')), await get('/schema')];
    const norm = s => String(s || '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    const sets = { ris: read(ris, 'x.ris'), bib: read(bib, 'x.bib') };
    for (const [k, list] of Object.entries(sets)) {
      const have = new Set(list.map(a => norm(a.title))), dois = new Set(list.map(a => a.doi.toLowerCase()));
      const own = json.map(j => j.data).filter(d => d.itemType !== 'attachment' && d.itemType !== 'note' && norm(d.title));
      const lost = own.filter(d => !have.has(norm(d.title))).map(d => d.title);
      yes(own.length > 50 && !lost.length, `${k}: titles not found: ${lost.slice(0, 3).join(' / ')}`);
      yes(own.every(d => !d.DOI || dois.has(d.DOI.toLowerCase())), `${k}: every DOI is read`);
      yes(!list.some(a => /\/$/.test(a.date) || /\\[A-Za-z"'`^~]/.test(a.title + a.authors)), `${k}: no codes left`);
    }
    // Zotero refuses an item with a field its type does not have
    const types = new Map(JSON.parse(schemaText).itemTypes.map(t => [t.itemType, t]));
    const TYPES = ['article', 'review', 'chapter', 'book', 'dissertation', 'report', 'dataset', 'inproceedings', 'preprint', 'misc', 'webpage', 'patent', 'letter', 'editorial', ''];
    const sample = SLRApp.state.articles.concat(sets.ris, sets.bib, TYPES.map(docType => ({ eid: 'x:' + docType, title: 'T', authors: 'Doe, J.; Roe', publicationName: 'Container', date: '2020-01-02', doi: '10.1000/x', abstract: 'A', tag: 'Theory', corpus: true, comment: 'C', docType })));
    for (const type of SLRLitKern.TYPEN) sample.push({ eid: 'lit:' + type, title: 'T', authors: 'Doe, J.; Roe', publicationName: 'Container', date: '2020-01-02', doi: '10.1000/x', abstract: 'A', docType: '', _lit: { meta: { type, editors: 'Poe, A.', volume: '1', issue: '2', pages: '3–4', publisher: 'P', place: 'V', edition: '2', isbn: '1', issn: '2', language: 'en' }, kw: ['k'] } });
    const wrong = new Set();
    for (const a of sample) {
      const it = SLRViews.zoteroEintrag(a, 'ABCD2345'), t = types.get(it.itemType);
      if (!t) { wrong.add('type ' + it.itemType); continue; }
      const fields = new Set(t.fields.map(f => f.field).concat(['itemType', 'creators', 'tags', 'collections', 'relations']));
      for (const f of Object.keys(it)) if (!fields.has(f)) wrong.add(it.itemType + '.' + f);
      for (const c of it.creators || []) if (!t.creatorTypes.some(x => x.creatorType === c.creatorType)) wrong.add(it.itemType + ': creator ' + c.creatorType);
    }
    yes(!wrong.size, 'not in Zotero\'s schema: ' + [...wrong].join(', '));
    return { checks, failures, items: sample.length };
  };
})();
