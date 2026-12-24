/**
 * SLR Harvester Web — the portable project file (*.slr.json).
 *
 * One JSON document holds one search project: the queries with their full text,
 * filters and dates, the records each of them returned, tags, screening
 * decisions and, if wanted, notes and library data. The format is described in
 * docs/PROJECT-FORMAT.md. This file only converts and checks data; it touches
 * neither the page nor the storage and also runs in Node (tests/project-format.test.mjs).
 *
 *   build(input, options)   project data -> document
 *   parse(text)             text of a file -> { errors, warnings, project, summary }
 *   merge(target, project)  what adding the project to an existing one changes
 *   similar(target, project) how many queries both have in common
 *
 * Never written to a file: API keys, the account, the name of the work folder,
 * attached files and their names.
 *
 * Whatever comes in from a file is treated as foreign: unknown types, control
 * characters, script addresses and prototype keys are dropped, texts are capped.
 *
 * Global: window.SLRProjectFormat
 */
(function (root) {
  'use strict';

  const FORMAT = 'slr-harvester-project', VERSION = 1;
  const MAX_BYTES = 200 * 1024 * 1024;
  const LIMIT = { queries: 5000, records: 200000, text: 200000, query: 100000, name: 120, description: 500, list: 5000, depth: 8 };
  const DATABASES = ['scopus', 'pubmed', 'openalex', 'crossref', 'doaj', 'import'];
  const STATUS = ['active', 'archived', 'trashed', 'imported'];
  // Fields of a record that hold the user's own words or marks. They belong to
  // the notes, never to the bibliographic data (old logs carried some of them).
  const OWN_WORDS = ['comment', 'custom_abstract', 'note', 'notes'];
  const OWN_MARKS = ['tag', 'color', 'selected', 'corpus', 'excluded', 'favorite', 'must_cite'];
  const KEEP_INTERNAL = ['_pruned', '_restored'];
  const HEX = /^#[0-9a-f]{6}$/i;

  const D = () => root.SLRData;
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const normDoi = doi => String(doi || '').trim().toLowerCase().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/, '');
  const normQuery = q => String(q || '').replace(/[“”„]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
  const runKey = r => [String(r.view || r.source || '').toLowerCase(), normQuery(r.query), String(r.timestamp || '')].join('\u0001');
  const recordId = r => (r && (r.eid || r.doi)) || '';

  // ── Cleaning foreign values ──────────────────────────────────────────────
  const BAD_KEY = /^(__proto__|prototype|constructor)$/;
  const SCRIPT_URL = /^[\u0000-\u0020]*(javascript|vbscript|data)\s*:/i;

  function cleanText(v, max) {
    const s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    if (SCRIPT_URL.test(s)) return '';
    return s.length > max ? s.slice(0, max) : s;
  }
  /** Text, numbers, booleans, lists and plain objects; everything else is undefined. */
  function clean(v, depth) {
    if (v === null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
    if (typeof v === 'string') return cleanText(v, LIMIT.text);
    if ((depth || 0) >= LIMIT.depth) return undefined;
    if (Array.isArray(v)) return v.slice(0, LIMIT.list).map(x => clean(x, (depth || 0) + 1)).filter(x => x !== undefined);
    if (isObject(v)) {
      const out = {};
      for (const k of Object.keys(v)) {
        if (BAD_KEY.test(k) || k.length > 300) continue;
        const c = clean(v[k], (depth || 0) + 1);
        if (c !== undefined) out[k] = c;
      }
      return out;
    }
    return undefined;
  }
  // Lookup tables are filled with keys from files, so they have no prototype
  // while they are built; the app gets ordinary objects.
  const plain = map => Object.fromEntries(Object.entries(map));

  // ── Project -> document ───────────────────────────────────────────────────
  const DEFAULTS = { abstracts: true, screening: true, tags: true, notes: false, library: true };

  function exportRecord(r, o) {
    const out = {};
    for (const k of Object.keys(r)) {
      if (k[0] === '_' && !KEEP_INTERNAL.includes(k)) continue;
      if (OWN_WORDS.includes(k) && !o.notes) continue;
      if (OWN_MARKS.includes(k) && !o.screening) continue;
      if (k === 'abstract' && !o.abstracts) continue;
      const v = r[k];
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) continue;
      out[k] = v;
    }
    return out;
  }

  function exportLibraryItem(it, o) {
    const meta = Object.assign({}, it.meta || {});
    if (!o.abstracts) delete meta.abstract;
    const out = {};
    if (Object.keys(meta).length) out.meta = meta;
    if ((it.kw || []).length && o.tags) out.kw = it.kw;
    if ((it.coll || []).length) out.coll = it.coll;
    if (it.src && Object.keys(it.src).length) out.src = it.src;
    if (o.notes) {
      if ((it.notes || []).length) out.notes = it.notes;
      // A highlight points to a file that is not part of the document
      if ((it.annots || []).length) out.annots = it.annots.map(a => Object.assign({}, a, { fid: '' }));
    }
    return out;
  }

  /**
   * @param {Object} input    { project, data, strategy, app, now }
   *                          project = entry of projects.json, data = loadProjectData()
   * @param {Object} options  { abstracts, screening, tags, notes, library }
   * @returns {Object} the document, ready for JSON.stringify
   */
  function build(input, options) {
    const o = Object.assign({}, DEFAULTS, options || {});
    const p = input.project || {}, d = input.data || {};
    // The same merging of repeated records the app uses for its own files
    const packed = D().compactSearchLog(Array.isArray(d.searchLog) ? d.searchLog : []);
    const records = [], known = new Set();
    let loose = 0;
    const add = (id, r) => { if (!known.has(id)) { known.add(id); records.push(Object.assign({ id }, exportRecord(r, o))); } return id; };

    const queries = packed.runs.map((run, i) => {
      const ids = (run.results || []).map(x => {
        if (x && typeof x === 'object') return add('noid:' + (++loose), x);    // a record without any identifier
        const w = packed.works[x] || {};
        // compactSearchLog leaves eid out where it equals the key
        return add(String(x), w.eid === undefined && w.doi !== x ? Object.assign({ eid: x }, w) : w);
      });
      const q = { id: 'q' + (i + 1), database: run.view || run.source || 'scopus', query: run.query || '', runAt: run.timestamp || '', status: run.status || 'active', count: ids.length, records: ids };
      if (isObject(run.params)) q.filters = run.params;
      if (isObject(run.imported)) {
        q.imported = Object.assign({}, run.imported);
        // The name of an imported file can name a person
        if (!o.notes) { delete q.imported.filename; q.query = `Imported list (.${run.imported.format || 'file'}, ${ids.length} records)`; }
      }
      return q;
    });

    const screening = {}, tagsUsed = {};
    for (const [id, a] of Object.entries(d.globalTags || {})) {
      if (!isObject(a)) continue;
      const s = {};
      if (o.screening) for (const k of ['selected', 'corpus', 'excluded']) if (a[k]) s[k] = true;
      if (o.tags && a.color && a.color !== 'None') { s.tagKey = a.color; if (a.tag && a.tag !== 'None') s.tag = a.tag; }
      if (o.notes) for (const k of OWN_WORDS) if (a[k]) s[k] = a[k];
      if (Object.keys(s).length) screening[id] = s;
      if (s.tagKey) tagsUsed[s.tagKey] = true;
    }

    const doc = {
      format: FORMAT, version: VERSION,
      exportedAt: new Date(input.now === undefined ? Date.now() : input.now).toISOString(),
      app: input.app || 'SLR Harvester Web',
      contains: { abstracts: !!o.abstracts, screening: !!o.screening, tags: !!o.tags, notes: !!o.notes, library: false },
      project: { name: p.name || 'Untitled project', description: p.description && p.description !== 'No description' ? p.description : '', created: p.created || '' },
      queries, records,
    };
    if (isObject(p.icon)) doc.project.icon = p.icon;
    if (Object.keys(screening).length) doc.annotations = screening;
    if (o.tags) {
      const colors = d.tagsConfig || {}, names = d.tagAliases || {};
      const keys = [...new Set([...Object.keys(colors), ...Object.keys(names), ...Object.keys(tagsUsed)])].filter(k => k && k !== 'None');
      doc.tags = keys.map(key => { const t = { key, name: names[key] || key }; if (colors[key]) t.color = colors[key]; return t; });
    }
    const terms = d.queryHistory && Array.isArray(d.queryHistory.terms) ? d.queryHistory.terms : [];
    if (terms.length) doc.searchTerms = terms;
    if (isObject(input.strategy)) doc.strategy = input.strategy;
    if (o.library && isObject(d.library)) {
      const L = d.library, items = {};
      for (const [id, it] of Object.entries(L.items || {})) { const x = exportLibraryItem(it || {}, o); if (Object.keys(x).length) items[id] = x; }
      const merged = {};
      for (const [id, m] of Object.entries(L.merged || {})) if (m && m.to) { merged[id] = { to: m.to, at: m.at || '' }; if (m.backup) { const b = exportLibraryItem(m.backup, o); if (Object.keys(b).length) merged[id].backup = b; } }
      if (Object.keys(items).length || (L.collections || []).length || Object.keys(merged).length || (L.ignoreDup || []).length) {
        doc.library = { items, collections: L.collections || [], merged, ignoreDup: L.ignoreDup || [] };
        doc.contains.library = true;
      }
    }
    return doc;
  }

  /** What an export would contain, for the dialog: numbers only. */
  function inventory(data) {
    const d = data || {}, ann = Object.values(d.globalTags || {}).filter(isObject), L = d.library || {}, items = Object.values(L.items || {}).filter(isObject);
    const n = f => ann.filter(f).length;
    const works = new Map();
    for (const run of d.searchLog || []) for (const r of (run && run.results) || []) { const id = recordId(r); if (id) works.set(id, works.get(id) || !!r.abstract); }
    return {
      queries: (d.searchLog || []).length,
      records: works.size,
      abstracts: [...works.values()].filter(Boolean).length,
      screening: n(a => a.selected || a.corpus || a.excluded),
      tags: n(a => a.color && a.color !== 'None'),
      notes: n(a => OWN_WORDS.some(k => a[k])) + items.reduce((s, it) => s + (it.notes || []).length + (it.annots || []).length, 0),
      library: items.length + (L.collections || []).length,
      files: items.reduce((s, it) => s + (it.files || []).length, 0),
    };
  }

  // ── Document -> project ───────────────────────────────────────────────────
  const idText = v => (typeof v === 'string' || typeof v === 'number') ? cleanText(v, 500).trim() : '';

  function readAnnotations(src) {
    const out = Object.create(null);
    for (const [id, a] of Object.entries(isObject(src) ? src : {})) {
      if (BAD_KEY.test(id) || !isObject(a)) continue;
      const t = {};
      for (const k of ['selected', 'corpus', 'excluded']) if (a[k] === true) t[k] = true;
      const key = typeof a.tagKey === 'string' ? cleanText(a.tagKey, 120).trim() : '';
      if (key && key !== 'None' && !BAD_KEY.test(key)) { t.color = key; t.tag = typeof a.tag === 'string' && a.tag ? cleanText(a.tag, 120) : key; }
      for (const k of OWN_WORDS) if (typeof a[k] === 'string' && a[k]) t[k] = cleanText(a[k], LIMIT.text);
      if (Object.keys(t).length) out[id] = t;
    }
    return plain(out);
  }

  function readLibrary(src) {
    if (!isObject(src)) return null;
    const list = v => (Array.isArray(v) ? v : []);
    const item = it => {
      const c = clean(isObject(it) ? it : {}, 1);
      const o = { meta: isObject(c.meta) ? c.meta : {}, kw: list(c.kw).filter(x => typeof x === 'string'), coll: list(c.coll).filter(x => typeof x === 'string'),
        notes: list(c.notes).filter(n => isObject(n) && typeof n.text === 'string'), annots: list(c.annots).filter(isObject).map(a => Object.assign(a, { fid: '' })), files: [] };
      if (isObject(c.src)) o.src = c.src;
      return o;
    };
    const items = Object.create(null), merged = Object.create(null);
    for (const [id, it] of Object.entries(isObject(src.items) ? src.items : {})) if (!BAD_KEY.test(id)) items[id] = item(it);
    for (const [id, m] of Object.entries(isObject(src.merged) ? src.merged : {})) {
      if (BAD_KEY.test(id) || !isObject(m) || typeof m.to !== 'string') continue;
      merged[id] = { to: cleanText(m.to, 500), at: typeof m.at === 'string' ? cleanText(m.at, 40) : '' };
      if (isObject(m.backup)) merged[id].backup = item(m.backup);
    }
    const collections = list(src.collections).filter(c => isObject(c) && typeof c.id === 'string' && typeof c.name === 'string')
      .map(c => Object.assign(clean(c, 1), { id: cleanText(c.id, 80), name: cleanText(c.name, 200) })).filter(c => c.id && c.name);
    const lib = { v: 1, items: plain(items), collections, merged: plain(merged), ignoreDup: list(src.ignoreDup).map(x => clean(x, 1)).filter(x => x !== undefined) };
    return Object.keys(lib.items).length || collections.length || Object.keys(lib.merged).length || lib.ignoreDup.length ? lib : null;
  }

  function readIcon(v) {
    if (!isObject(v)) return null;
    const out = {};
    if (['emoji', 'svg', 'text', 'initials'].includes(v.type)) { out.type = v.type; if (typeof v.value === 'string' && v.value) out.value = cleanText(v.value, 24); }
    if (typeof v.color === 'string' && HEX.test(v.color)) { out.color = v.color; if (!out.type) out.type = 'initials'; }
    return out.type ? out : null;
  }

  /**
   * Read a file. errors: the file cannot be used. warnings: it can, but
   * something was left out or looks odd.
   */
  function parse(text) {
    const errors = [], warnings = [], fail = m => ({ errors: [m], warnings, project: null, summary: null });
    if (typeof text !== 'string' || !text.trim()) return fail('The file is empty.');
    if (text.length > MAX_BYTES) return fail('The file is larger than 200 MB.');
    let doc;
    try { doc = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (_) { return fail('This is not valid JSON. The file may be incomplete.'); }
    if (!isObject(doc) || doc.format !== FORMAT) return fail('This is not a project file from SLR Harvester.');
    if (!Number.isInteger(doc.version) || doc.version < 1) return fail('The file has no valid version number.');
    if (doc.version > VERSION) return fail('The file was made by a newer version of SLR Harvester. Reload the app and try again.');
    if (!isObject(doc.project)) errors.push('The section "project" is missing.');
    if (!Array.isArray(doc.queries)) errors.push('The section "queries" is missing.');
    if (!Array.isArray(doc.records)) errors.push('The section "records" is missing.');
    if (errors.length) return { errors, warnings, project: null, summary: null };
    if (doc.queries.length > LIMIT.queries || doc.records.length > LIMIT.records) return fail('The file has more queries or records than the app can hold.');

    // Records
    const works = new Map(), dois = new Map();
    let unusable = 0, repeated = 0, sameDoi = 0;
    for (const r of doc.records) {
      const id = isObject(r) ? idText(r.id) || idText(r.eid) || idText(r.doi) : '';
      if (!id || BAD_KEY.test(id)) { unusable++; continue; }
      const c = clean(r, 1); delete c.id;
      for (const k of ['eid', 'doi', 'title', 'publicationName', 'date', 'abstract', 'docType', 'source']) if (k in c && typeof c[k] !== 'string') { if (typeof c[k] === 'number') c[k] = String(c[k]); else delete c[k]; }
      if (Array.isArray(c.authors)) c.authors = c.authors.filter(x => typeof x === 'string').join(', ');
      for (const k of ['affiliations', 'affiliationCountries', 'openAlexFields', 'openAlexSubfields', 'referencedWorks']) if (k in c && !Array.isArray(c[k])) delete c[k];
      for (const k of Object.keys(c)) if (k[0] === '_' && !KEEP_INTERNAL.includes(k)) delete c[k];
      if (!c.eid && !c.doi && !/^noid:/.test(id)) { if (/^10\.\d{4,9}\//.test(id)) c.doi = id; else c.eid = id; }
      if (works.has(id)) { repeated++; works.set(id, D().compactSearchLog([{ results: [Object.assign({ eid: id }, works.get(id)), Object.assign({ eid: id }, c)] }]).works[id]); continue; }
      works.set(id, c);
      const doi = normDoi(c.doi);
      if (doi) { if (dois.has(doi)) sameDoi++; else dois.set(doi, id); }
    }
    if (unusable) warnings.push(`${unusable} records without an identifier were left out.`);
    if (repeated) warnings.push(`${repeated} records appear more than once in the file and were merged.`);

    // Queries
    const runs = [], seenRuns = new Set(), used = new Set();
    let missing = 0, badQueries = 0, twice = 0, otherDb = 0;
    for (const q of doc.queries) {
      if (!isObject(q) || typeof q.query !== 'string' || !Array.isArray(q.records)) { badQueries++; continue; }
      const view = idText(q.database).toLowerCase() || 'scopus';
      if (!DATABASES.includes(view)) otherDb++;
      const run = { timestamp: idText(q.runAt).slice(0, 40), query: cleanText(q.query, LIMIT.query), view };
      const key = runKey(run); if (seenRuns.has(key)) { twice++; continue; } seenRuns.add(key);
      const results = [];
      for (const x of q.records.slice(0, LIMIT.records)) {
        const id = idText(x); if (!id) continue;
        if (works.has(id)) { results.push(Object.assign({}, works.get(id))); used.add(id); }
        else { missing++; results.push({ eid: id }); }      // the hit counts for PRISMA, even without its record
      }
      run.count = results.length; run.results = results;
      const status = STATUS.includes(q.status) ? q.status : 'active'; if (status !== 'active') run.status = status;
      if (isObject(q.filters)) run.params = clean(q.filters, 5);
      if (isObject(q.imported)) run.imported = clean(q.imported, 5);
      runs.push(run);
    }
    if (badQueries) warnings.push(`${badQueries} queries were incomplete and left out.`);
    if (twice) warnings.push(`${twice} queries appear twice in the file and were taken once.`);
    if (missing) warnings.push(`${missing} hits have no record in the file; only their identifier is kept.`);
    if (otherDb) warnings.push(`${otherDb} queries come from a database this version does not know.`);
    const orphans = works.size - used.size;
    if (orphans > 0) warnings.push(`${orphans} records belong to no query and were left out.`);

    // Tags
    const tagsConfig = { None: '' }, tagAliases = {};
    for (const t of Array.isArray(doc.tags) ? doc.tags : []) {
      if (!isObject(t) || typeof t.key !== 'string') continue;
      const key = cleanText(t.key, 120).trim(); if (!key || key === 'None' || BAD_KEY.test(key)) continue;
      tagsConfig[key] = typeof t.color === 'string' && HEX.test(t.color) ? t.color : '#64a8ff';
      const name = typeof t.name === 'string' ? cleanText(t.name, 120).trim() : '';
      if (name && name !== key) tagAliases[key] = name;
    }
    const annotations = readAnnotations(doc.annotations);
    for (const a of Object.values(annotations)) if (a.color && !tagsConfig[a.color]) { tagsConfig[a.color] = '#64a8ff'; if (a.tag && a.tag !== a.color) tagAliases[a.color] = a.tag; }

    const p = doc.project;
    const project = {
      name: (typeof p.name === 'string' && cleanText(p.name, LIMIT.name).trim()) || 'Imported project',
      description: typeof p.description === 'string' ? cleanText(p.description, LIMIT.description).trim() : '',
      created: typeof p.created === 'string' ? cleanText(p.created, 40) : '',
      icon: readIcon(p.icon),
      exportedAt: typeof doc.exportedAt === 'string' ? cleanText(doc.exportedAt, 40) : '',
      runs, annotations, tagsConfig, tagAliases,
      terms: [...new Set((Array.isArray(doc.searchTerms) ? doc.searchTerms : []).filter(x => typeof x === 'string').map(x => cleanText(x, 300).trim()).filter(Boolean))].slice(0, LIMIT.list),
      strategy: isObject(doc.strategy) ? clean(doc.strategy, 3) : null,
      library: readLibrary(doc.library),
    };
    const ann = Object.values(annotations);
    const summary = {
      queries: runs.length, records: used.size, sameDoi,
      databases: [...new Set(runs.map(r => r.view))],
      screening: ann.filter(a => a.selected || a.corpus || a.excluded).length,
      tags: Object.keys(tagsConfig).length - 1,
      notes: ann.filter(a => OWN_WORDS.some(k => a[k])).length + Object.values((project.library || {}).items || {}).reduce((s, it) => s + it.notes.length + it.annots.length, 0),
      library: project.library ? Object.keys(project.library.items).length + project.library.collections.length : 0,
    };
    return { errors, warnings, project, summary };
  }

  // ── Adding a project to an existing one ───────────────────────────────────

  function similar(target, project) {
    const have = new Set(((target && target.searchLog) || []).filter(Boolean).map(runKey));
    return project.runs.filter(r => have.has(runKey(r))).length;
  }

  const decided = a => !!(a && (a.selected || a.corpus || a.excluded));
  const tagged = a => !!(a && a.color && a.color !== 'None');

  /**
   * Nothing is written here; the result says what to store. Rules:
   *   queries      same database, text and date -> already there, skipped
   *   records      the app merges them by identifier and DOI when it reads
   *   screening    a decision made in the target stays; open records take the
   *   and tags     imported one
   *   notes        both are kept, the imported text goes below the own one
   *   tags         matched by name, so that a colour key with another meaning
   *                in the target does not relabel anything
   */
  function merge(target, project) {
    const t = target || {}, log = (t.searchLog || []).slice(), tags = t.globalTags || {};
    const have = new Set(log.filter(Boolean).map(runKey));
    const fresh = project.runs.filter(r => !have.has(runKey(r)));

    const ids = new Set(), byDoi = new Map();
    for (const run of log) for (const r of (run && run.results) || []) { const id = recordId(r); if (!id) continue; ids.add(id); const d = normDoi(r.doi); if (d && !byDoi.has(d)) byDoi.set(d, id); }
    const doiOf = new Map(), incoming = new Set();
    for (const run of project.runs) for (const r of run.results) { const id = recordId(r); if (!id) continue; const d = normDoi(r.doi); if (d) doiOf.set(id, d); }
    for (const run of project.runs) for (const r of run.results) { const id = recordId(r); if (id) incoming.add(id); }
    const home = id => (ids.has(id) ? id : byDoi.get(doiOf.get(id)) || id);
    let known = 0; for (const id of incoming) if (ids.has(home(id))) known++;

    // Tags by name
    const config = Object.assign({}, t.tagsConfig || { None: '' }), alias = Object.assign({}, t.tagAliases || {}), keyMap = {};
    const nameOf = (k, a) => String((a && a[k]) || k).trim().toLowerCase();
    const byName = new Map(Object.keys(config).filter(k => k !== 'None').map(k => [nameOf(k, alias), k]));
    const free = k => !(k in config) && !(k in alias);
    let newTags = 0;
    for (const key of Object.keys(project.tagsConfig)) {
      if (key === 'None') continue;
      const name = project.tagAliases[key] || key, same = byName.get(nameOf(key, project.tagAliases));
      if (same) { keyMap[key] = same; continue; }
      let k = key; for (let n = 2; !free(k); n++) k = `${key} ${n}`;
      keyMap[key] = k; config[k] = project.tagsConfig[key]; if (name !== k) alias[k] = name; byName.set(name.trim().toLowerCase(), k); newTags++;
    }

    const updates = {}; let applied = 0, kept = 0;
    for (const [id, a] of Object.entries(project.annotations)) {
      const h = home(id), own = Object.assign({}, tags[h] || {}, updates[h] || {}), u = {};
      if (decided(a)) {
        if (!decided(own)) for (const k of ['selected', 'corpus', 'excluded']) { if (a[k]) u[k] = true; }
        else if (['selected', 'corpus', 'excluded'].some(k => !!a[k] !== !!own[k])) kept++;
      }
      if (tagged(a) && !tagged(own)) { const k = keyMap[a.color] || a.color; u.color = k; u.tag = alias[k] || (k === a.color && a.tag) || k; }
      for (const k of OWN_WORDS) if (a[k]) { const mine = String(own[k] || ''); if (!mine) u[k] = a[k]; else if (!mine.includes(a[k])) u[k] = mine.trimEnd() + '\n' + a[k]; }
      if (Object.keys(u).length) { updates[h] = Object.assign(updates[h] || {}, u); applied++; }
    }

    const terms = ((t.queryHistory && t.queryHistory.terms) || []);
    return {
      runs: log.concat(fresh).map((r, i) => [r, i]).sort((a, b) => String(b[0].timestamp || '').localeCompare(String(a[0].timestamp || '')) || a[1] - b[1]).map(x => x[0]),
      annotations: updates, tagsConfig: config, tagAliases: alias,
      terms: project.terms.filter(x => !terms.includes(x)),
      library: mergeLibrary(t.library, project.library, home),
      report: { queriesNew: fresh.length, queriesKnown: project.runs.length - fresh.length, recordsNew: incoming.size - known, recordsKnown: known, annotations: applied, decisionsKept: kept, tagsNew: newTags },
    };
  }

  function mergeLibrary(own, add, home) {
    if (!add) return null;
    const out = JSON.parse(JSON.stringify(Object.assign({ v: 1, items: {}, collections: [], merged: {}, ignoreDup: [] }, own || {})));
    const coll = {};
    for (const c of add.collections) {
      const same = out.collections.find(x => String(x.name).toLowerCase() === c.name.toLowerCase());
      if (same) { coll[c.id] = same.id; continue; }
      let id = c.id; while (out.collections.some(x => x.id === id)) id += 'x';
      coll[c.id] = id; out.collections.push(Object.assign({}, c, { id }));
    }
    // A collection may name its parent
    for (const c of out.collections) for (const k of ['parent', 'p']) if (c[k] && coll[c[k]] && add.collections.some(x => coll[x.id] === c.id)) c[k] = coll[c[k]];
    for (const [id, it] of Object.entries(add.items)) {
      const h = home(id), cur = out.items[h] || { meta: {}, kw: [], coll: [], notes: [], annots: [], files: [] };
      cur.meta = Object.assign({}, it.meta, cur.meta || {});
      cur.kw = (cur.kw || []).concat(it.kw.filter(k => !(cur.kw || []).some(x => x.toLowerCase() === k.toLowerCase())));
      cur.coll = [...new Set((cur.coll || []).concat(it.coll.map(c => coll[c]).filter(Boolean)))];
      cur.notes = (cur.notes || []).concat(it.notes.filter(n => !(cur.notes || []).some(x => x.text === n.text)));
      cur.annots = (cur.annots || []).concat(it.annots.filter(n => !(cur.annots || []).some(x => x.quote === n.quote && x.text === n.text && String(x.page) === String(n.page))));
      cur.files = cur.files || [];
      if (it.src || cur.src) cur.src = Object.assign({}, it.src || {}, cur.src || {});
      out.items[h] = cur;
    }
    for (const [id, m] of Object.entries(add.merged)) if (!out.merged[id] && home(m.to) !== id) out.merged[id] = Object.assign({}, m, { to: home(m.to) });
    for (const x of add.ignoreDup) if (!out.ignoreDup.some(y => JSON.stringify(y) === JSON.stringify(x))) out.ignoreDup.push(x);
    return out;
  }

  root.SLRProjectFormat = { FORMAT, VERSION, MAX_BYTES, DEFAULTS, build, inventory, parse, similar, merge };
})(typeof window !== 'undefined' ? window : globalThis);
