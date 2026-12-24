/**
 * SLR Harvester Web — Query Creator
 *
 * Builds one search strategy and writes it in the syntax of every source. The
 * user collects the terms of each concept (synonyms, joined with OR); concepts
 * are joined with AND, or excluded with NOT. The same structure is then
 * rendered for Scopus, PubMed, OpenAlex, Crossref and DOAJ, so the queries
 * differ in syntax only, not in wording — which is what a reproducible review
 * has to report.
 *
 * Everything is plain string building in the browser: no AI service, no token,
 * no server of our own. "Check hits" and "Search" call the same public database
 * APIs the Search view uses.
 *
 * What the sources understand was checked against their live APIs on
 * 19.12.2026:
 *   PubMed    A field tag applies to a single term only. "(a OR b)[tiab]" is
 *             accepted but silently searches all fields, so every term gets its
 *             own tag.
 *   OpenAlex  One filter per field, joined by commas (AND). The search fields
 *             stem words; a wildcard is rejected outside quotes, so it is
 *             dropped. No filter by journal name.
 *   DOAJ      "AND NOT" excludes; a bare NOT is ignored. Wildcards are refused.
 *   Crossref  Relevance ranking without Boolean logic: gets a plain word list.
 *
 * Global: window.SLRQueryBuilder
 */

window.SLRQueryBuilder = (() => {
  'use strict';

  const DBS = [
    { key: 'scopus',   label: 'Scopus' },
    { key: 'pubmed',   label: 'PubMed' },
    { key: 'openalex', label: 'OpenAlex' },
    { key: 'doaj',     label: 'DOAJ' },
    { key: 'crossref', label: 'Crossref' },
  ];
  const DB_LABEL = Object.fromEntries(DBS.map(d => [d.key, d.label]));

  const FIELDS = [
    { key: 'tak',      label: 'Title, abstract, keywords' },
    { key: 'title',    label: 'Title' },
    { key: 'abstract', label: 'Abstract' },
    { key: 'keywords', label: 'Keywords' },
    { key: 'any',      label: 'Anywhere in the record' },
    { key: 'author',   label: 'Author' },
    { key: 'journal',  label: 'Journal' },
  ];
  const FIELD_LABEL = Object.fromEntries(FIELDS.map(f => [f.key, f.label]));

  const SCOPUS = { tak: 'TITLE-ABS-KEY', title: 'TITLE', abstract: 'ABS', keywords: 'AUTHKEY', any: 'ALL', author: 'AUTH', journal: 'SRCTITLE' };
  // [tiab] includes the authors' keywords.
  const PUBMED = { tak: ['tiab'], title: ['ti'], abstract: ['ab'], keywords: ['ot', 'mh'], any: ['all'], author: ['au'], journal: ['ta'] };
  const OPENALEX = { tak: 'title_and_abstract.search', title: 'title.search', abstract: 'abstract.search', any: 'default.search', author: 'raw_author_name.search' };
  const DOAJ = {
    tak: ['bibjson.title', 'bibjson.abstract', 'bibjson.keywords'], title: ['bibjson.title'], abstract: ['bibjson.abstract'],
    keywords: ['bibjson.keywords'], any: [''], author: ['bibjson.author.name'], journal: ['bibjson.journal.title'],
  };
  // Fields a source lacks: the field used instead, or null to leave the concept
  // out. Either way the preview says so.
  const FALLBACK = { openalex: { keywords: 'tak', journal: null } };

  // Established question frameworks; they only pre-name the concepts.
  const FRAMEWORKS = {
    free:   { label: 'None', names: ['', ''] },
    pico:   { label: 'PICO', names: ['Population', 'Intervention', 'Comparison', 'Outcome'] },
    pcc:    { label: 'PCC', names: ['Population', 'Concept', 'Context'] },
    peo:    { label: 'PEO', names: ['Population', 'Exposure', 'Outcome'] },
    spider: { label: 'SPIDER', names: ['Sample', 'Phenomenon of interest', 'Design', 'Evaluation', 'Research type'] },
  };

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // ── Terms ────────────────────────────────────────────────────────────────

  /** One term as stored: without quotes, brackets and operators, because the
   *  renderers add their own. */
  function cleanTerm(raw) {
    return String(raw || '')
      .replace(/[“”„‟«»]/g, '"').replace(/[‘’‚‛]/g, "'")
      .replace(/["()[\]{}|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Splits typed or pasted text into terms: comma, semicolon, line break or
   *  OR. Commas inside quotes stay. */
  function splitTerms(text) {
    const parts = [];
    let cur = '', quoted = false;
    for (const ch of String(text || '').replace(/[“”„‟«»]/g, '"')) {
      if (ch === '"') { quoted = !quoted; cur += ' '; continue; }
      if (!quoted && /[,;\n\r\t]/.test(ch)) { parts.push(cur); cur = ''; continue; }
      cur += ch;
    }
    parts.push(cur);
    return parts.flatMap(p => p.split(/\s+OR\s+/)).map(cleanTerm).filter(Boolean);
  }

  function withTerms(terms, more) {
    const have = new Set(terms.map(t => t.toLowerCase())), out = [...terms];
    more.forEach(t => { if (!have.has(t.toLowerCase())) { have.add(t.toLowerCase()); out.push(t); } });
    return out;
  }

  // ── Rendering for the five sources ───────────────────────────────────────

  const quote = t => `"${t}"`;
  const noWildcard = t => t.replace(/[*?]/g, '').replace(/\s+/g, ' ').trim();
  const paren = parts => (parts.length > 1 ? `(${parts.join(' OR ')})` : parts[0]);

  /**
   * Renders the concepts for one source.
   * @returns {{query: string, scope: string, notes: string[]}} scope is the
   *   "Search in" value the Search view needs so the query goes out unchanged.
   */
  function render(groups, db) {
    const notes = [];
    let used = groups.filter(g => g.terms.length).map(g => {
      const fb = FALLBACK[db] || {};
      if (!(g.field in fb)) return g;
      const field = FIELD_LABEL[g.field].toLowerCase();
      if (fb[g.field] === null) {
        notes.push(`${DB_LABEL[db]} cannot filter by ${field}: ${g.terms.map(quote).join(', ')} is left out here.`);
        return null;
      }
      notes.push(`${DB_LABEL[db]} has no search in ${field}: title and abstract are used instead.`);
      return { ...g, field: fb[g.field] };
    }).filter(Boolean);

    if (db === 'openalex' || db === 'doaj' || db === 'crossref') {
      if (used.some(g => g.terms.some(t => /[*?]/.test(t)))) {
        notes.push(db === 'openalex'
          ? 'The wildcard is removed: OpenAlex matches word forms by itself.'
          : `The wildcard is removed: ${DB_LABEL[db]} does not support it. Add the word forms you need as separate terms.`);
      }
      used = used
        .map(g => ({ ...g, terms: withTerms([], g.terms.map(noWildcard).filter(Boolean)) }))
        .filter(g => g.terms.length);
    }

    const inc = used.filter(g => !g.exclude);
    const exc = used.filter(g => g.exclude);
    if (!inc.length) return { query: '', scope: 'all', notes };

    if (db === 'scopus') {
      const part = g => `${SCOPUS[g.field]}(${g.terms.map(quote).join(' OR ')})`;
      return { query: inc.map(part).join(' AND ') + exc.map(g => ` AND NOT ${part(g)}`).join(''), scope: 'all', notes };
    }

    if (db === 'pubmed') {
      // Quoted, an author matches only without initials: "smith"[au] misses Smith J.
      const part = g => paren(g.terms.flatMap(t => PUBMED[g.field].map(tag => `${tag === 'au' ? t : quote(t)}[${tag}]`)));
      const body = inc.map(part).join(' AND ');
      return { query: exc.length ? `(${body})${exc.map(g => ` NOT ${part(g)}`).join('')}` : body, scope: 'all', notes };
    }

    if (db === 'doaj') {
      const part = g => paren(g.terms.flatMap(t => DOAJ[g.field].map(f => (f ? `${f}:${quote(t)}` : quote(t)))));
      return { query: inc.map(part).join(' AND ') + exc.map(g => ` AND NOT ${part(g)}`).join(''), scope: 'all', notes };
    }

    if (db === 'openalex') {
      // A comma separates filters, so it must not occur inside a term.
      const q = t => quote(t.replace(/,/g, ' ').replace(/\s+/g, ' '));
      const byField = new Map();
      inc.forEach(g => {
        if (!byField.has(g.field)) byField.set(g.field, []);
        byField.get(g.field).push(`(${g.terms.map(q).join(' OR ')})`);
      });
      const clauses = [...byField].map(([field, parts]) => `${OPENALEX[field]}:${parts.join(' AND ')}`);
      exc.forEach(g => g.terms.forEach(t => clauses.push(`${OPENALEX[g.field]}:!${q(t)}`)));
      return { query: clauses.join(','), scope: 'filter', notes };
    }

    // Crossref: one term of each concept in turn, so that every concept is
    // represented before the list gets too long to rank sensibly.
    const words = [];
    const longest = Math.max(...inc.map(g => g.terms.length));
    for (let i = 0; i < longest && words.length < 8; i++) {
      inc.forEach(g => { if (g.terms[i] && words.length < 8) words.push(g.terms[i]); });
    }
    const total = inc.reduce((n, g) => n + g.terms.length, 0);
    notes.push('Crossref ranks by relevance and has no AND, OR or NOT. Set a result limit, and read this list as a supplement.');
    if (total > words.length) notes.push(`Only ${words.length} of ${total} terms are used: more words make the ranking worse.`);
    if (exc.length) notes.push('Excluded concepts cannot be applied here.');
    const only = f => inc.every(g => g.field === f);
    return { query: words.join(' '), scope: only('title') ? 'title' : only('author') ? 'author' : 'all', notes };
  }

  // ── State: one draft per project, kept in this browser ───────────────────

  const STORE = 'slr-query-builder';
  let seq = 0;
  const newGroup = (name = '') => ({ id: ++seq, name, field: 'tak', exclude: false, terms: [] });
  let S = null;
  let counts = {};      // db -> { state: 'busy' | 'done' | 'error', n, text, query }
  let running = false;

  const app = () => window.SLRApp;
  const folder = () => (app() && app().state.currentFolder) || '';
  const hasScopusKey = () => !!(app() && app().state.settings && app().state.settings.apiKey);

  function readStore() {
    try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (_) { return {}; }
  }
  function load() {
    const d = readStore()[folder()];
    counts = {};
    if (d && Array.isArray(d.groups) && d.groups.length) {
      S = {
        framework: FRAMEWORKS[d.framework] ? d.framework : 'free',
        groups: d.groups.map(g => ({
          ...newGroup(String(g.name || '')),
          field: FIELD_LABEL[g.field] ? g.field : 'tak',
          exclude: !!g.exclude,
          terms: (Array.isArray(g.terms) ? g.terms : []).map(cleanTerm).filter(Boolean),
        })),
        yearFrom: String(d.yearFrom || ''), yearTo: String(d.yearTo || ''), max: String(d.max || ''),
        dbs: Array.isArray(d.dbs) ? d.dbs.filter(k => DB_LABEL[k]) : [],
      };
    } else {
      const s = app().state.search;
      S = {
        framework: 'free', groups: FRAMEWORKS.free.names.map(newGroup),
        yearFrom: s.yearFrom || '', yearTo: s.yearTo || '', max: s.maxResults == null ? '' : String(s.maxResults),
        // Crossref is off by default: without Boolean logic a broad question
        // returns tens of thousands of loosely related records.
        dbs: ['scopus', 'pubmed', 'openalex', 'doaj'],
      };
    }
    if (!hasScopusKey()) S.dbs = S.dbs.filter(k => k !== 'scopus');
  }
  function save() {
    const all = readStore();
    delete all[folder()];
    all[folder()] = {
      framework: S.framework, yearFrom: S.yearFrom, yearTo: S.yearTo, max: S.max, dbs: S.dbs,
      groups: S.groups.map(({ name, field, exclude, terms }) => ({ name, field, exclude, terms })),
    };
    const keys = Object.keys(all);
    keys.slice(0, Math.max(0, keys.length - 30)).forEach(k => delete all[k]); // the 30 most recent projects
    try { localStorage.setItem(STORE, JSON.stringify(all)); } catch (_) { /* storage full or private window: the draft lives until the tab closes */ }
  }

  let root = null, before = null;
  const $ = sel => root.querySelector(sel);

  /** The concepts including text still standing in an input field, so that
   *  preview and buttons never lag behind what is visible. */
  function live() {
    if (!root) return S.groups;
    return S.groups.map(g => {
      const input = $(`[data-g="${g.id}"] [data-qb="term"]`);
      const typed = input ? splitTerms(input.value) : [];
      return typed.length ? { ...g, terms: withTerms(g.terms, typed) } : g;
    });
  }

  // ── Hit counts ───────────────────────────────────────────────────────────

  async function json(url, options) {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  /** Number of matches for a rendered query, without fetching the records. */
  async function countHits(db, { query, scope }, yearFrom, yearTo) {
    const st = app().state.settings || {};
    const year = v => (/^\d{4}$/.test(v || '') ? v : '');
    const from = year(yearFrom), to = year(yearTo);
    if (db === 'pubmed') {
      const u = new URL('https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi');
      u.search = new URLSearchParams({ db: 'pubmed', retmode: 'json', retmax: '0', term: SLRViews.applySearchYears('pubmed', query, from, to) });
      const r = (await json(u)).esearchresult || {};
      if (r.ERROR) throw new Error(r.ERROR);
      return Number(r.count);
    }
    if (db === 'scopus') {
      const u = new URL('https://api.elsevier.com/content/search/scopus');
      u.search = new URLSearchParams({ query: SLRViews.applySearchYears('scopus', query, from, to), count: '1' });
      const r = await json(u, { headers: { Accept: 'application/json', 'X-ELS-APIKey': st.apiKey, ...(st.instToken ? { 'X-ELS-Insttoken': st.instToken } : {}) } });
      return Number((r['search-results'] || {})['opensearch:totalResults']);
    }
    if (db === 'openalex') {
      const u = new URL('https://api.openalex.org/works');
      const filter = [query];
      if (from) filter.push(`from_publication_date:${from}-01-01`);
      if (to) filter.push(`to_publication_date:${to}-12-31`);
      u.search = new URLSearchParams({ filter: filter.join(','), 'per-page': '1', select: 'id', ...(st.openAlexKey ? { api_key: st.openAlexKey } : {}) });
      return Number(((await json(u)).meta || {}).count);
    }
    if (db === 'doaj') {
      let q = query;
      if (from && to) q = `(${query}) AND bibjson.year:[${from} TO ${to}]`;
      else if (from) q = `(${query}) AND bibjson.year:>=${from}`;
      else if (to) q = `(${query}) AND bibjson.year:<=${to}`;
      return Number((await json(`https://doaj.org/api/search/articles/${encodeURIComponent(q)}?pageSize=1`)).total);
    }
    const u = new URL('https://api.crossref.org/works');
    const param = ((SLRViews.SEARCH_SCOPES.crossref || []).find(o => o.wert === scope) || {}).param || 'query';
    const filter = [from && `from-pub-date:${from}`, to && `until-pub-date:${to}`].filter(Boolean).join(',');
    u.search = new URLSearchParams({ [param]: query, rows: '0', ...(filter ? { filter } : {}) });
    return Number(((await json(u)).message || {})['total-results']);
  }

  const jobsNow = () => {
    const groups = live();
    return S.dbs.map(db => ({ db, r: render(groups, db) })).filter(j => j.r.query);
  };

  async function checkHits() {
    const jobs = jobsNow();
    jobs.forEach(j => { counts[j.db] = { state: 'busy', query: j.r.query }; });
    drawPreviews();
    await Promise.all(jobs.map(async ({ db, r }) => {
      let c;
      try {
        const n = await countHits(db, r, S.yearFrom, S.yearTo);
        if (!Number.isFinite(n)) throw new Error('no number returned');
        c = { state: 'done', n, query: r.query };
      } catch (e) { c = { state: 'error', text: (e && e.message) || String(e), query: r.query }; }
      // Edited while the request ran: the number belongs to an older query.
      if (counts[db] && counts[db].query === r.query) counts[db] = c;
      drawPreviews();
    }));
  }

  // ── Running the searches ─────────────────────────────────────────────────

  function applyToSearch(db, r) {
    const s = app().state.search;
    s.db = db; s.query = r.query; s.scope = r.scope;
    s.yearFrom = S.yearFrom; s.yearTo = S.yearTo;
    s.maxResults = S.max ? parseInt(S.max, 10) : null;
    s.error = null; s.lastCount = null;
  }

  /** One source after the other: the app holds a single running search, and a
   *  cancelled run ends the whole series. */
  async function runAll() {
    if (running || app().state.search.isSearching) { app().showToast('A search is already running.', true); return; }
    const jobs = jobsNow();
    if (!jobs.length) return;
    const home = folder(), limit = S.max ? parseInt(S.max, 10) : null, report = [];
    running = true;
    close();
    try {
      for (const { db, r } of jobs) {
        if (folder() !== home) break; // the user opened another project
        applyToSearch(db, r);
        await app().executeSearch(r.query, limit, db);
        const s = app().state.search;
        if (s.error === 'Search cancelled.') { report.push({ ok: false, text: `${DB_LABEL[db]}: cancelled` }); break; }
        report.push({ ok: !s.error, n: s.lastCount || 0, text: `${DB_LABEL[db]}: ${s.error ? 'failed' : (s.lastCount || 0)}` });
      }
    } finally { running = false; }
    app().showToast(`Results saved. ${report.map(x => x.text).join(' · ')}`, report.some(x => !x.ok));
    if (folder() === home && report.some(x => x.n)) app().navigate('articles');
  }

  // ── Dialog ───────────────────────────────────────────────────────────────

  function groupHTML(g, i) {
    const title = g.name || `Concept ${i + 1}`;
    return `
      ${i ? `<div class="qb-join" aria-hidden="true">${g.exclude ? 'NOT' : 'AND'}</div>` : ''}
      <section class="qb-group${g.exclude ? ' is-excluded' : ''}" data-g="${g.id}" aria-label="${esc(title)}">
        <div class="qb-group-head">
          <input class="qb-name" data-qb="name" value="${esc(g.name)}" placeholder="Concept ${i + 1}" aria-label="Name of concept ${i + 1}" maxlength="60" autocomplete="off">
          <button type="button" class="qb-icon" data-qb="remove" title="Remove this concept" aria-label="Remove ${esc(title)}"${S.groups.length < 2 ? ' disabled' : ''}>${SLRIcons.trash}</button>
        </div>
        <div class="qb-chips" data-qb="chips">
          ${g.terms.map((t, n) => `<span class="qb-chip"><span>${esc(t)}</span><button type="button" data-qb="del" data-n="${n}" aria-label="Remove ${esc(t)}">&times;</button></span>`).join('')}
          <input class="qb-term" data-qb="term" list="qb-saved" enterkeyhint="enter" autocomplete="off" autocapitalize="off" spellcheck="false"
                 placeholder="${g.terms.length ? 'Add a synonym' : 'Type a term, then Enter'}" aria-label="Add a term to ${esc(title)}">
        </div>
        <div class="qb-group-foot">
          <label>Search in <select class="filter-select" data-qb="field">${FIELDS.map(f => `<option value="${f.key}"${f.key === g.field ? ' selected' : ''}>${f.label}</option>`).join('')}</select></label>
          <label class="qb-check"><input type="checkbox" data-qb="exclude"${g.exclude ? ' checked' : ''}> Exclude</label>
        </div>
      </section>`;
  }

  function drawGroups(focusId) {
    $('#qb-groups').innerHTML = S.groups.map(groupHTML).join('');
    if (focusId) {
      const el = $(`[data-g="${focusId}"] [data-qb="term"]`);
      if (el) el.focus();
    }
    changed();
  }

  function previewHTML({ key, label }, groups, any) {
    const r = render(groups, key), c = counts[key];
    const noKey = key === 'scopus' && !hasScopusKey(), on = S.dbs.includes(key);
    const hits = !on || !c || c.query !== r.query ? ''
      : c.state === 'busy' ? 'counting …'
      : c.state === 'error' ? `not counted (${esc(c.text)})`
      : `${c.n.toLocaleString('en')} hit${c.n === 1 ? '' : 's'}`;
    return `
      <div class="qb-db${on ? '' : ' is-off'}" data-db="${key}">
        <div class="qb-db-head">
          <label class="qb-check"><input type="checkbox" data-qb="db"${on ? ' checked' : ''}${noKey ? ' disabled' : ''}> <b>${label}</b></label>
          <span class="qb-hits" role="status">${noKey ? 'searching needs your own API key (Settings)' : hits}</span>
          <button type="button" class="qb-icon" data-qb="copy" title="Copy this query" aria-label="Copy the ${label} query"${r.query ? '' : ' disabled'}>${SLRIcons.copy}</button>
          <button type="button" class="btn-secondary btn-sm" data-qb="use" title="Put this query into the Search view to edit it there"${r.query ? '' : ' disabled'}>Edit in Search</button>
        </div>
        <code class="qb-query">${r.query ? esc(r.query) : `<span class="qb-empty">${any ? 'Nothing in this strategy applies here.' : 'Add a term to see the query.'}</span>`}</code>
        ${any && r.notes.length ? `<ul class="qb-notes">${r.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      </div>`;
  }

  function drawPreviews() {
    if (!root) return;
    const groups = live(), any = groups.some(g => g.terms.length && !g.exclude);
    $('#qb-previews').innerHTML = DBS.map(d => previewHTML(d, groups, any)).join('');
    const n = jobsNow().length, run = $('#qb-run');
    run.disabled = !n;
    run.textContent = n ? `Search ${n} database${n === 1 ? '' : 's'}` : 'Search';
    $('#qb-count').disabled = !n;
    $('#qb-copyall').disabled = !any;
  }

  function changed() { save(); drawPreviews(); }

  /** The whole strategy as text, for the methods section or a protocol. */
  function strategyText() {
    const groups = live();
    const lines = [`Search strategy, ${new Date().toISOString().slice(0, 10)}`, ''];
    groups.forEach((g, i) => {
      if (g.terms.length) lines.push(`${g.exclude ? 'Excluded: ' : ''}${g.name || `Concept ${i + 1}`} (${FIELD_LABEL[g.field].toLowerCase()}): ${g.terms.join(' OR ')}`);
    });
    if (S.yearFrom || S.yearTo) lines.push(`Publication years: ${S.yearFrom || 'any'} to ${S.yearTo || 'any'}`);
    S.dbs.forEach(db => {
      const r = render(groups, db), c = counts[db];
      if (r.query) lines.push('', `${DB_LABEL[db]}${c && c.state === 'done' && c.query === r.query ? ` (${c.n} hits)` : ''}:`, r.query);
    });
    return lines.join('\n');
  }
  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); app().showToast(done, false); }
    catch (_) { app().showToast('Copying is not allowed here. Select the text and copy it by hand.', true); }
  }

  const groupOf = el => { const s = el.closest('[data-g]'); return s && S.groups.find(x => x.id === +s.dataset.g); };

  /** Takes over what stands in a term field; returns the concept, or null. */
  function commitTerm(input) {
    const g = groupOf(input), terms = splitTerms(input.value);
    input.value = '';
    if (!g || !terms.length) return null;
    g.terms = withTerms(g.terms, terms);
    return g;
  }

  function onClick(e) {
    const b = e.target.closest('[data-qb]');
    if (!b) return;
    const a = b.dataset.qb, g = groupOf(b);
    const dEl = b.closest('[data-db]'), db = dEl && dEl.dataset.db;
    if (a === 'chips') { if (e.target === b) b.querySelector('input').focus(); }
    else if (a === 'close') close();
    else if (a === 'add') { const n = newGroup(); S.groups.push(n); drawGroups(n.id); }
    else if (a === 'remove') { S.groups = S.groups.filter(x => x !== g); drawGroups(S.groups[0].id); }
    else if (a === 'del') { g.terms.splice(+b.dataset.n, 1); drawGroups(g.id); }
    else if (a === 'copy') copy(render(live(), db).query, `${DB_LABEL[db]} query copied.`);
    else if (a === 'copyall') copy(strategyText(), 'Search strategy copied.');
    else if (a === 'use') { const r = render(live(), db); applyToSearch(db, r); close(); app().navigate('search'); }
    else if (a === 'count') checkHits();
    else if (a === 'run') runAll();
    else if (a === 'clear') { S.groups = FRAMEWORKS[S.framework].names.map(newGroup); counts = {}; drawGroups(S.groups[0].id); }
  }

  function onChange(e) {
    const t = e.target, a = t.dataset.qb, g = groupOf(t);
    if (a === 'field') { g.field = t.value; changed(); }
    else if (a === 'exclude') { g.exclude = t.checked; drawGroups(); const c = $(`[data-g="${g.id}"] [data-qb="exclude"]`); if (c) c.focus(); }
    else if (a === 'name') { g.name = t.value.trim(); save(); }
    else if (a === 'db') {
      const db = t.closest('[data-db]').dataset.db;
      S.dbs = DBS.map(d => d.key).filter(k => (k === db ? t.checked : S.dbs.includes(k)));
      changed();
      const c = $(`[data-db="${db}"] [data-qb="db"]`); if (c) c.focus();
    }
    else if (a === 'framework') {
      S.framework = t.value;
      const names = FRAMEWORKS[t.value].names;
      // Terms already entered are kept; only the names change, and empty
      // concepts are added or removed.
      S.groups = S.groups.filter((x, i) => x.terms.length || i < names.length);
      names.forEach((n, i) => { if (S.groups[i]) S.groups[i].name = n; else S.groups.push(newGroup(n)); });
      drawGroups();
    }
    else if (a === 'yearFrom' || a === 'yearTo') { S[a] = /^\d{4}$/.test(t.value.trim()) ? t.value.trim() : ''; t.value = S[a]; counts = {}; changed(); }
    else if (a === 'max') { const n = parseInt(t.value, 10); S.max = n > 0 ? String(n) : ''; t.value = S.max; save(); }
  }

  function onKey(e) {
    if (!root || !root.contains(e.target)) { if (e.key === 'Escape' && root) { e.stopPropagation(); close(); } return; }
    e.stopPropagation(); // the app's own shortcuts must not fire behind the dialog
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const f = [...root.querySelectorAll('button:not(:disabled), input:not(:disabled), select')].filter(x => x.offsetParent);
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
      return;
    }
    const t = e.target;
    if (t.dataset.qb !== 'term') return;
    if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
      if (e.key !== 'Enter' && (t.value.match(/["“”„]/g) || []).length % 2) return; // inside a quoted phrase
      e.preventDefault();
      const g = commitTerm(t);
      if (g) drawGroups(g.id);
    } else if (e.key === 'Backspace' && !t.value) {
      const g = groupOf(t);
      if (g.terms.length) { e.preventDefault(); g.terms.pop(); drawGroups(g.id); }
    }
  }

  function onPaste(e) {
    if (e.target.dataset.qb !== 'term') return;
    const text = (e.clipboardData && e.clipboardData.getData('text')) || '';
    if (splitTerms(text).length < 2) return;
    e.preventDefault();
    e.target.value = `${e.target.value} ${text}`.trim();
    const g = commitTerm(e.target);
    if (g) drawGroups(g.id);
  }

  // A term that was typed but not confirmed becomes a chip when the field loses
  // focus. Not at once: redrawing between mouse-down and mouse-up would swallow
  // the click that caused the loss of focus. Until then live() counts it in.
  function onBlur(e) {
    if (e.target.dataset.qb !== 'term' || !e.target.value.trim()) return;
    const input = e.target;
    setTimeout(() => {
      if (!root || !input.isConnected || input === document.activeElement || !commitTerm(input)) return;
      const act = document.activeElement, what = act && act.dataset && act.dataset.qb, g = act && act.closest && act.closest('[data-g]');
      const text = act && act.value;
      drawGroups();
      if (!g || !what) return;
      const el = $(`[data-g="${g.dataset.g}"] [data-qb="${what}"]`);
      if (el) { el.focus(); if (what === 'term' && text) el.value = text; }
    }, 250);
  }

  function close() {
    if (!root) return;
    root.querySelectorAll('[data-qb="term"]').forEach(commitTerm);
    save();
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    root = null;
    if (before && before.isConnected) before.focus({ preventScroll: true });
  }

  function open() {
    if (!folder()) { app().showToast('Open a project first.', true); return; }
    if (root) return;
    load();
    before = document.activeElement;
    const saved = ((app().state.projectData || {}).queryHistory || {}).terms || [];
    root = document.createElement('div');
    root.className = 'modal-overlay qb-overlay';
    root.innerHTML = `
      <div class="modal qb-modal" role="dialog" aria-modal="true" aria-labelledby="qb-title">
        <div class="modal-header">
          <h3 id="qb-title">Query Creator</h3>
          <button type="button" class="qb-icon" data-qb="close" title="Close" aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </div>
        <div class="modal-body qb-body">
          <div class="qb-col">
            <p class="qb-lead">Collect the terms for each concept of your question. Terms within a concept are alternatives (OR); the concepts are combined (AND).</p>
            <label class="qb-framework">Framework
              <select class="filter-select" data-qb="framework">${Object.entries(FRAMEWORKS).map(([k, f]) => `<option value="${k}"${k === S.framework ? ' selected' : ''}>${f.label}${f.names[0] ? ` (${f.names.join(', ')})` : ''}</option>`).join('')}</select>
            </label>
            <div id="qb-groups"></div>
            <div class="qb-row">
              <button type="button" class="btn-secondary btn-sm" data-qb="add">Add concept</button>
              <button type="button" class="btn-secondary btn-sm" data-qb="clear">Start over</button>
            </div>
            <div class="qb-limits">
              <label>From year <input class="form-input" data-qb="yearFrom" inputmode="numeric" maxlength="4" placeholder="any" value="${esc(S.yearFrom)}"></label>
              <label>To year <input class="form-input" data-qb="yearTo" inputmode="numeric" maxlength="4" placeholder="any" value="${esc(S.yearTo)}"></label>
              <label>Max per database <input class="form-input" data-qb="max" inputmode="numeric" maxlength="6" placeholder="no limit" value="${esc(S.max)}"></label>
            </div>
            <datalist id="qb-saved">${[...new Set(saved)].slice(0, 400).map(t => `<option value="${esc(t)}"></option>`).join('')}</datalist>
          </div>
          <div class="qb-col" id="qb-previews" role="group" aria-label="Queries per database"></div>
        </div>
        <div class="modal-footer qb-foot">
          <button type="button" class="btn-secondary" id="qb-copyall" data-qb="copyall" title="Concepts, years and all ticked queries as text, for your methods section">Copy strategy</button>
          <button type="button" class="btn-secondary" id="qb-count" data-qb="count" title="Ask each ticked database how many records match, without retrieving them">Check hits</button>
          <button type="button" class="btn-primary" id="qb-run" data-qb="run">Search</button>
        </div>
      </div>`;
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', e => { if (e.target.dataset.qb === 'term') drawPreviews(); });
    root.addEventListener('paste', onPaste);
    root.addEventListener('focusout', onBlur);
    document.addEventListener('keydown', onKey, true);
    drawGroups(S.groups[0].id);
  }

  /** The saved strategy of a project (concepts, years, databases), for export and import. */
  function getDraft(f) {
    const d = readStore()[f];
    return d && Array.isArray(d.groups) && d.groups.some(g => g && Array.isArray(g.terms) && g.terms.length) ? d : null;
  }
  function setDraft(f, d) {
    const all = readStore();
    if (d) all[f] = d; else delete all[f];
    try { localStorage.setItem(STORE, JSON.stringify(all)); } catch (_) { /* storage full: the project itself is not affected */ }
  }

  return { open, close, render, splitTerms, countHits, getDraft, setDraft, DBS };
})();
