// The portable project file (js/project-format.js), without a browser:  node tests/project-format.test.mjs
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';

const js = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const win = { TextEncoder, localStorage: { getItem: () => null, setItem() {} } }; win.window = win;
vm.createContext(win);
for (const f of ['data.js', 'project-format.js']) vm.runInContext(fs.readFileSync(path.join(js, f), 'utf8'), win);
const P = win.SLRProjectFormat, D = win.SLRData;

let ok = 0, failed = 0;
const same = (is, should, what) => { if (JSON.stringify(is) === JSON.stringify(should)) ok++; else { failed++; console.log(`FAILED ${what}\n  is     : ${JSON.stringify(is)}\n  should : ${JSON.stringify(should)}`); } };
const yes = (v, what) => same(!!v, true, what);
const copy = x => JSON.parse(JSON.stringify(x));

const A = { eid: '2-s2.0-1', doi: '10.1/a', title: 'Social space', authors: 'Muster, A.', abstract: 'Invented abstract', date: '1989', citedby: '5', source: 'scopus', comment: 'old log note' };
const B = { eid: '2-s2.0-2', doi: '10.1/b', title: 'Second', authors: 'Beispiel, B.', date: '2001', source: 'scopus', _pruned: '2026-01-01', _secret: 'x' };
const C = { eid: 'openalex:W3', doi: 'https://doi.org/10.1/A', title: 'Social space', source: 'openalex', referencedWorks: ['W1'] };
const N = { title: 'No identifier' };
const data = {
  searchLog: [
    { timestamp: '2026-11-21 10:00:00', query: 'title_and_abstract.search:("social space" OR habitus)', view: 'openalex', count: 1, results: [C], params: { typed: 'x', scope: 'filter', yearFrom: '1990' } },
    { timestamp: '2026-11-20 10:00:00', query: 'TITLE-ABS-KEY(Bourdieu AND "social space") AND NOT music', view: 'scopus', count: 3, results: [A, B, N] },
    { timestamp: '2026-11-19 10:00:00', query: 'Imported from Jane Doe list.ris (.ris, 1 record)', view: 'import', count: 1, status: 'imported', results: [A], imported: { filename: 'Jane Doe list.ris', format: 'ris', at: '2026-11-19T10:00:00Z' } },
    { timestamp: '2026-11-18 10:00:00', query: 'old', view: 'pubmed', count: 0, status: 'trashed', results: [] },
  ],
  globalTags: {
    '2-s2.0-1': { selected: true, corpus: true, color: 'Red', tag: 'Theory', comment: 'read again', last_modified: '2026-11-22' },
    '2-s2.0-2': { selected: false, corpus: false, color: 'None', tag: 'None', excluded: true },
  },
  tagsConfig: { None: '', Red: '#ef4444' }, tagAliases: { Red: 'Theory' }, queryHistory: { terms: ['Bourdieu', 'habitus'] },
  library: { v: 1, items: { '2-s2.0-1': { meta: { volume: '7', abstract: 'own abstract' }, kw: ['space'], coll: ['c1'], notes: [{ id: 'n1', text: 'private' }], annots: [{ id: 'a1', fid: 'f1', quote: 'q', text: '', page: '3' }], files: [{ id: 'f1', name: 'secret name.pdf', chunks: 1 }] } }, collections: [{ id: 'c1', name: 'Core' }], merged: {}, ignoreDup: ['x|y'] },
};
const project = { name: 'Space', description: 'Invented', created: '2026-11-18', workspace_folder: '20261118_100000', icon: { type: 'emoji', value: '📚', color: '#22a05b' } };
const strategy = { framework: 'pico', groups: [{ name: 'Concept', field: 'tak', exclude: false, terms: ['social space', 'habitus'] }], dbs: ['scopus'] };
const input = { project, data, strategy, app: 'test', now: 0 };
const before = JSON.stringify(data);
const all = { abstracts: true, screening: true, tags: true, notes: true, library: true };

// ── Round trip
{
  const doc = P.build(input, all), r = P.parse(JSON.stringify(doc)), p = r.project;
  same(JSON.stringify(data), before, 'build does not change its input');
  same(r.errors, [], 'round trip without errors');
  same(r.warnings, [], 'round trip without warnings');
  same(p.runs.map(x => [x.timestamp, x.query, x.view, x.status, x.results.length]), data.searchLog.map(x => [x.timestamp, x.query, x.view, x.status, x.results.length]), 'queries keep text, database, date, state and number of hits');
  same(p.runs[0].params, data.searchLog[0].params, 'filters');
  same(p.runs[0].results[0].referencedWorks, ['W1'], 'lists inside a record');
  same(p.runs[1].results[1]._pruned, '2026-01-01', 'mark of a thinned-out record');
  yes(!('_secret' in p.runs[1].results[1]), 'internal fields stay out');
  yes(!p.runs[1].results[2].eid && p.runs[1].results[2].title === 'No identifier', 'record without identifier');
  same([p.tagsConfig, p.tagAliases, p.terms, p.strategy, p.icon], [data.tagsConfig, data.tagAliases, data.queryHistory.terms, strategy, project.icon], 'tags, terms, strategy, icon');
  const art = pd => D.getArticles({ searchLog: copy(pd.runs || pd.searchLog), globalTags: copy(pd.annotations || pd.globalTags), tagAliases: copy(pd.tagAliases) }).map(a => [a._id, a.title, a.selected, a.corpus, a.color, a.tag, a.comment, a.citedby, a._runs]);
  same(art(p), art(data), 'the app shows the same list before and after');
  same(p.annotations['2-s2.0-2'], { excluded: true }, 'screened out');
  same([p.library.items['2-s2.0-1'].files, p.library.items['2-s2.0-1'].annots[0].fid], [[], ''], 'attachments stay out');
  same(P.parse(JSON.stringify(P.build({ project, data: { searchLog: p.runs, globalTags: p.annotations, tagsConfig: p.tagsConfig, tagAliases: p.tagAliases, queryHistory: { terms: p.terms }, library: p.library }, strategy: p.strategy, app: 'test', now: 0 }, all))).project, p, 'second round trip is identical');
}

// ── What stays out
{
  const text = JSON.stringify(P.build(input));
  for (const s of ['read again', 'old log note', 'private', 'Jane Doe', 'secret name', '20261118_100000', 'last_modified']) yes(!text.includes(s), `without notes the file does not contain "${s}"`);
  const small = P.build(input, { abstracts: false, screening: false, tags: false, notes: false, library: false });
  const t2 = JSON.stringify(small);
  for (const s of ['Invented abstract', 'own abstract', 'Theory', '"selected"', '"library":{', 'kw']) yes(!t2.includes(s), `reduced file does not contain "${s}"`);
  yes(!JSON.stringify(P.build(input, { abstracts: false })).includes('own abstract'), 'a corrected abstract is an abstract too');
  same(small.queries.length, 4, 'queries are always part of it');
  same(P.inventory(data), { queries: 4, records: 3, abstracts: 1, screening: 2, tags: 1, notes: 3, library: 2, files: 1 }, 'inventory');
}

// ── Files that cannot be read
for (const [text, re] of [['', /empty/], ['{"a":', /valid JSON/], ['[]', /not a project file/], ['{"format":"x"}', /not a project file/], ['{"format":"slr-harvester-project"}', /version/], ['{"format":"slr-harvester-project","version":2}', /newer/], ['{"format":"slr-harvester-project","version":1}', /missing/]]) {
  const r = P.parse(text); yes(r.project === null && re.test(r.errors.join(' ')), `refused: ${text || '(empty)'}`);
}

// ── Damaged and hostile content
{
  const doc = { format: P.FORMAT, version: 1, project: { name: '  \u0000Name ', icon: { type: 'svg', value: 'x', color: 'red;background:url(x)' } },
    records: [{ id: 'a', title: 5, doi: '10.1/x', url: ' javascript:alert(1)', affiliations: 'no list' }, { id: 'a', abstract: 'second copy' }, { id: 'b', doi: 'https://doi.org/10.1/X' }, { id: 'unused', title: 'u' }, { title: 'none' }, null],
    queries: [{ query: 'q', database: 'scopus', runAt: '1', records: ['a', 'b', 'gone'], status: 'odd' }, { query: 'q', database: 'scopus', runAt: '1', records: ['a'] }, { records: [] }, { query: 'z', database: 'wos', runAt: '2', records: [] }],
    tags: [{ key: 'K', color: 'expression(1)', name: 'N' }, { key: '__proto__', color: '#ffffff' }], annotations: { a: { tagKey: 'Free', selected: 'yes', corpus: true } } };
  const text = JSON.stringify(doc).replace('"annotations":{', '"annotations":{"__proto__":{"selected":true},');
  const r = P.parse(text), p = r.project;
  same(r.errors, [], 'damaged file is still readable');
  same(r.warnings.length, 7, 'every loss is named');
  same(p.name, 'Name', 'control characters');
  const a = p.runs[0].results[0];
  same([a.title, a.url, a.affiliations, a.abstract], ['5', '', undefined, 'second copy'], 'types, script addresses, merged copies');
  same(p.runs[0].results.length, 3, 'a hit without its record still counts');
  same(p.runs[0].status, undefined, 'unknown state');
  same(p.tagsConfig, { None: '', K: '#64a8ff', Free: '#64a8ff' }, 'colours are checked');
  same(p.icon, { type: 'svg', value: 'x' }, 'icon colour is checked');
  same(p.annotations, { a: { corpus: true, color: 'Free', tag: 'Free' } }, 'annotations are checked');
  same(({}).selected, undefined, 'no prototype pollution');
  same(r.summary.sameDoi, 1, 'same DOI under two identifiers');
}

// ── Adding to an existing project
{
  const file = P.parse(JSON.stringify(P.build(input, all))).project;
  const again = P.merge(data, file);
  same([again.report.queriesNew, again.report.queriesKnown, again.report.recordsNew, again.report.tagsNew, again.runs.length], [0, 4, 0, 0, 4], 'the same file twice adds nothing');
  same(again.annotations, {}, 'and changes no annotation');
  same(P.similar(data, file), 4, 'similar');

  const target = { searchLog: [{ timestamp: '2026-12-01 09:00:00', query: 'own', view: 'crossref', results: [{ eid: 'crossref:10.1/a', doi: '10.1/A', title: 'Social space' }, { eid: '2-s2.0-2', title: 'Second' }] }],
    globalTags: { 'crossref:10.1/a': { comment: 'mine' }, '2-s2.0-2': { selected: true } }, tagsConfig: { None: '', Red: '#111111', Blue: '#222222' }, tagAliases: { Red: 'Law', Blue: 'theory' }, queryHistory: { terms: ['habitus'] },
    library: { v: 1, items: { 'crossref:10.1/a': { meta: { volume: '9' }, kw: ['Space'], coll: [], notes: [], annots: [], files: [{ id: 'z' }] } }, collections: [{ id: 'k9', name: 'core' }], merged: {}, ignoreDup: [] } };
  const t0 = JSON.stringify(target), m = P.merge(target, file);
  same(JSON.stringify(target), t0, 'merge does not change the target');
  same([again.report.recordsKnown, m.report.queriesNew, m.report.recordsNew, m.report.recordsKnown, m.report.decisionsKept, m.report.tagsNew], [3, 4, 0, 3, 1, 0], 'report');
  same(m.annotations['crossref:10.1/a'], { selected: true, corpus: true, color: 'Blue', tag: 'theory', comment: 'mine\nread again' }, 'found by DOI; tag matched by name; both notes kept');
  same(m.annotations['2-s2.0-2'], undefined, 'own decision stays');
  same(m.tagsConfig, target.tagsConfig, 'key Red keeps its meaning');
  same(m.terms, ['Bourdieu'], 'only new terms');
  same(m.runs.map(r => r.timestamp.slice(0, 10)), ['2026-12-01', '2026-11-21', '2026-11-20', '2026-11-19', '2026-11-18'], 'newest query first');
  const it = m.library.items['crossref:10.1/a'];
  same([it.meta.volume, it.kw, it.coll, it.notes.length, it.files.length, m.library.collections.length], ['9', ['Space'], ['k9'], 1, 1, 1], 'library: own values win, lists are joined, own files stay');

  const other = P.merge({ searchLog: [], globalTags: {}, tagsConfig: { None: '', Red: '#111111' }, tagAliases: { Red: 'Law' } }, file);
  same([other.tagsConfig['Red 2'], other.tagAliases['Red 2'], other.annotations['2-s2.0-1'].color], ['#ef4444', 'Theory', 'Red 2'], 'key in use with another meaning gets a new key');
}

// ── Older logs: "source" instead of "view", tag label without an alias
{
  const old = { searchLog: [{ timestamp: '2026-11-20 10:00:00', query: 'old', source: 'openalex', results: [C] }], globalTags: { 'openalex:W3': { color: '#4f8cff', tag: 'Theory' } }, tagsConfig: { None: '' } };
  const file = P.parse(JSON.stringify(P.build({ project, data: old, now: 0 }))).project;
  same(P.merge(old, file).report.queriesKnown, 1, 'an old run is recognised');
  same(P.merge({}, file).annotations, { 'openalex:W3': { color: '#4f8cff', tag: 'Theory' } }, 'the label of a tag survives');
}

console.log(`${ok} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
