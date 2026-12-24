/**
 * SLR Harvester Web  View Renderers
 * All functions that build HTML and attach events for each view.
 * Reads from SLRApp.state, SLRData, SLRIcons.
 *
 * Global: window.SLRViews
 */

window.SLRViews = (() => {

  // Shown under About; the same number as in CHANGELOG.md and in the release tag.
  const VERSION = '2.2.0';

  const TAG_FILTER_NONE = '__none__';

  // Which article fields the shared list-toolbar search box matches against
  // (Articles/Selected/Corpus) — see the "Fields" multi-select next to the
  // search input, openSearchFieldsPopup, and applyFilter's search block.
  const SEARCH_FIELD_OPTIONS = [
    { key: 'title',    label: 'Title',    prop: a => a.title },
    { key: 'abstract', label: 'Abstract', prop: a => a.abstract },
    { key: 'journal',  label: 'Journal',  prop: a => a.publicationName },
    { key: 'authors',  label: 'Authors',  prop: a => a.authors },
    { key: 'tag',      label: 'Tag',      prop: a => a.tag },
  ];
  const DEFAULT_SEARCH_FIELDS = ['title', 'abstract', 'journal'];

  // Which Auto-Tag Rules category cards are currently expanded (by color
  // key) — a plain UI-only concern kept at module scope so it survives the
  // full re-render every add/rename/recolor/delete triggers; collapsed by
  // default so a dozen-plus categories don't turn the view into a wall of
  // keyword chips.
  const expandedAutoTagCards = new Set();

  //  Welcome view's account menu — document-level listeners bound once

  function closeWelcomeAccountMenu() {
    const menu = document.getElementById('welcome-account-menu');
    const btn  = document.getElementById('welcome-account-btn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  // renderWelcome() runs on every Home visit, but a document-level listener
  // added there would never be removed (the render only replaces the view
  // container's own children) — re-visiting Home repeatedly would silently
  // stack up duplicate listeners forever. Bound exactly once instead, and
  // resolves the menu/button fresh by id on every event so it always acts
  // on whichever Welcome render is currently in the DOM.
  let _welcomeAccountMenuBound = false;
  function ensureWelcomeAccountMenuGlobalListeners() {
    if (_welcomeAccountMenuBound) return;
    _welcomeAccountMenuBound = true;
    document.addEventListener('click', e => {
      const menu = document.getElementById('welcome-account-menu');
      if (menu && !menu.hidden && !e.target.closest('#welcome-account-wrap')) closeWelcomeAccountMenu();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeWelcomeAccountMenu();
    });
  }

  //  Utility 

  /** Escape text for safe insertion as textContent isn't always available */
  function esc(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDate(str) {
    if (!str) return '-';
    return str.slice(0, 10);
  }

  function tagColor(projectData, colorName) {
    if (!colorName || colorName === 'None') return '';
    if (!projectData || !projectData.tagsConfig) return '';
    return projectData.tagsConfig[colorName] || '';
  }

  /** Same text, same top-left placement, same "go to Projects" button —
   *  used by every view's empty state for "no project is open yet" instead
   *  of each view inventing its own wording/position. The button's click is
   *  wired once, generically, in app.js (bindEvents), not per view. */
  function renderNoProjectNotice() {
    return `
      <div class="no-project-notice">
        <p>No project selected. Open a project from the Projects view.</p>
        <button class="btn-secondary" data-action="goto-projects">
          ${SLRIcons.projects} Go to Projects
        </button>
      </div>`;
  }

  function normalizeDocTypeKey(docType, source) {
    const raw = String(docType || '').trim().toLowerCase();
    if (!raw) return source === 'arxiv' ? 'preprint' : null;
    if (raw === 'journal-article' || raw === 'proceedings-article' || raw === 'article') return 'article';
    if (raw === 'journal-issue') return 'journal-issue';
    if (raw === 'book-chapter' || raw === 'chapter') return 'chapter';
    if (raw === 'book' || raw === 'edited-book' || raw === 'monograph') return 'book';
    if (raw === 'dataset') return 'dataset';
    if (raw === 'dissertation' || raw === 'thesis') return 'dissertation';
    if (raw === 'report') return 'report';
    if (raw === 'posted-content' || raw === 'preprint') return 'preprint';
    if (raw === 'review') return 'review';
    return raw;
  }

  // Der Titel einer Zeitschrift wird kursiv gesetzt, der Name eines Repositoriums
  // oder einer Konferenz nicht. Entschieden wird nach der Dokumentart, nicht nach
  // dem Namen: „arXiv" ist kein Journal, „Nature" schon, und beides sieht als
  // Zeichenkette gleich aus.
  const ZEITSCHRIFTENARTEN = new Set(['article', 'review', 'journal-issue']);

  function istZeitschrift(a) {
    if (!a || !a.publicationName) return false;
    // normalizeDocTypeKey fasst 'proceedings-article' mit 'journal-article' zu
    // 'article' zusammen — fuer die Auswertung richtig, hier nicht: Der Name
    // einer Konferenzreihe ist kein Zeitschriftentitel. Deshalb wird zusaetzlich
    // die Rohangabe befragt.
    const roh = String(a.docType || '').toLowerCase();
    if (roh.includes('proceeding') || roh.includes('conference')) return false;
    return ZEITSCHRIFTENARTEN.has(normalizeDocTypeKey(a.docType, a.source));
  }

  // Die Suchraeume, die OpenAlex tatsaechlich kennt — am 06.09.2026 gegen die
  // API geprueft; ein erfundenes Feld beantwortet sie mit HTTP 400, diese
  // sechs mit einer Trefferzahl. `filter` reicht die Eingabe unveraendert als
  // Filterausdruck durch, damit auch alles erreichbar bleibt, was hier nicht
  // als eigener Eintrag steht (etwa `keywords.id:` oder `authorships.author.id:`).
  const OPENALEX_SCOPES = [
    { wert: 'all',         label: 'Everything (title, abstract, full text)' },
    { wert: 'titleabs',    label: 'Title & abstract' },
    { wert: 'title',       label: 'Title only' },
    { wert: 'abstract',    label: 'Abstract only' },
    { wert: 'fulltext',    label: 'Full text' },
    { wert: 'affiliation', label: 'Affiliations' },
    { wert: 'filter',      label: 'Raw OpenAlex filter' },
  ];

  // PubMed applies a field tag to the one term in front of it. "(a OR b)[tiab]"
  // is accepted without a warning but searches ALL fields — checked against the
  // API on 19.12.2026: 13,017 instead of 8,204 hits for welding OR soldering.
  // So the tag goes behind every term; operators and brackets stay untouched.
  // A query that already carries field tags goes out as written.
  function pubmedTagged(query, tag) {
    if (/\[[a-z][^\]]*\]/i.test(query)) return query;
    const out = [];
    let words = [];
    const flush = () => { if (words.length) { out.push(`${words.join(' ')}[${tag}]`); words = []; } };
    for (const t of String(query).match(/"[^"]*"|[()]|[^\s()"]+/g) || []) {
      if (t === '(' || t === ')' || /^(AND|OR|NOT)$/i.test(t)) {
        flush();
        out.push(t === '(' || t === ')' ? t : t.toUpperCase());
      } else if (t[0] === '"') {
        flush();
        if (t.length > 2) out.push(`${t}[${tag}]`);
      } else {
        words.push(t);
      }
    }
    flush();
    return out.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
  }

  // "Search in" per source. Each database has its own idea of where a word can be
  // looked for, so each gets its own list; a choice other than the first rewrites
  // the query (Scopus, PubMed, DOAJ) or picks the API parameter (Crossref,
  // OpenAlex above) — unless the query already carries its own field codes, then
  // it goes out exactly as typed. The query that actually ran is what History
  // records, so the search can be repeated and reported.
  const SEARCH_SCOPES = {
    scopus: [
      { wert: 'all',   label: 'As typed (no field added)',          hint: 'Sent to Scopus exactly as written. Use field codes yourself for anything specific.' },
      { wert: 'tak',   label: 'Title, abstract, keywords',          wrap: q => `TITLE-ABS-KEY(${q})` },
      { wert: 'title', label: 'Title only',                         wrap: q => `TITLE(${q})` },
      { wert: 'abs',   label: 'Abstract only',                      wrap: q => `ABS(${q})` },
      { wert: 'key',   label: 'Author keywords',                    wrap: q => `AUTHKEY(${q})` },
      { wert: 'auth',  label: 'Author name',                        wrap: q => `AUTH(${q})` },
      { wert: 'affil', label: 'Affiliation',                        wrap: q => `AFFIL(${q})` },
      { wert: 'src',   label: 'Journal / source title',             wrap: q => `SRCTITLE(${q})` },
    ],
    pubmed: [
      { wert: 'all',   label: 'All fields (PubMed default)',        hint: 'Sent to PubMed exactly as written; PubMed itself maps terms to MeSH and all fields.' },
      { wert: 'tiab',  label: 'Title / abstract',                   wrap: q => pubmedTagged(q, 'tiab') },
      { wert: 'ti',    label: 'Title only',                         wrap: q => pubmedTagged(q, 'ti') },
      { wert: 'ab',    label: 'Abstract only',                      wrap: q => pubmedTagged(q, 'ab') },
      { wert: 'mh',    label: 'MeSH terms',                         wrap: q => pubmedTagged(q, 'mh') },
      { wert: 'au',    label: 'Author',                             wrap: q => pubmedTagged(q, 'au') },
      { wert: 'ad',    label: 'Affiliation',                        wrap: q => pubmedTagged(q, 'ad') },
      { wert: 'ta',    label: 'Journal',                            wrap: q => pubmedTagged(q, 'ta') },
    ],
    crossref: [
      { wert: 'all',          label: 'Everything (relevance search)', param: 'query' },
      { wert: 'bibliographic',label: 'Title, authors, year (citation style)', param: 'query.bibliographic' },
      { wert: 'title',        label: 'Title only',                    param: 'query.title' },
      { wert: 'author',       label: 'Author',                        param: 'query.author' },
      { wert: 'journal',      label: 'Journal / container title',     param: 'query.container-title' },
      { wert: 'affiliation',  label: 'Affiliation',                   param: 'query.affiliation' },
    ],
    doaj: [
      { wert: 'all',      label: 'Everything (all indexed fields)',  hint: 'Sent to DOAJ exactly as written.' },
      { wert: 'title',    label: 'Title only',                       wrap: q => `bibjson.title:(${q})` },
      { wert: 'abstract', label: 'Abstract only',                    wrap: q => `bibjson.abstract:(${q})` },
      { wert: 'keywords', label: 'Keywords',                         wrap: q => `bibjson.keywords:(${q})` },
      { wert: 'author',   label: 'Author',                           wrap: q => `bibjson.author.name:(${q})` },
      { wert: 'journal',  label: 'Journal title',                    wrap: q => `bibjson.journal.title:(${q})` },
    ],
  };
  const SCOPE_OWN_SYNTAX = {
    scopus: /\b(?!AND\b|OR\b|NOT\b)[A-Z][A-Z-]{2,}\s*\(/,
    pubmed: /\[[^\]]+\]/,
    doaj:   /[\w.]+:/,
  };
  function searchScopesFor(db) {
    return db === 'openalex' ? OPENALEX_SCOPES : (SEARCH_SCOPES[db] || []);
  }
  function applySearchScope(db, query, scope) {
    const def = (SEARCH_SCOPES[db] || []).find(o => o.wert === scope);
    if (!def || !def.wrap) return query;
    if (SCOPE_OWN_SYNTAX[db] && SCOPE_OWN_SYNTAX[db].test(query)) return query;
    return def.wrap(String(query).trim());
  }
  // Scopus and PubMed have no years parameter: the range goes into the query.
  function applySearchYears(db, query, from, to) {
    const a = /^\d{4}$/.test(String(from || '')) ? parseInt(from, 10) : null;
    const b = /^\d{4}$/.test(String(to || '')) ? parseInt(to, 10) : null;
    if (a === null && b === null) return query;
    if (db === 'scopus') {
      if (/\bPUBYEAR\b/i.test(query)) return query;
      const teile = [];
      if (a !== null) teile.push(`PUBYEAR > ${a - 1}`);
      if (b !== null) teile.push(`PUBYEAR < ${b + 1}`);
      return `(${query}) AND ${teile.join(' AND ')}`;
    }
    if (db === 'pubmed') {
      if (/\[(dp|pdat|edat)\]/i.test(query)) return query;
      return `(${query}) AND ${a !== null ? a : 1000}:${b !== null ? b : 3000}[dp]`;
    }
    return query;
  }

  function formatDocTypeLabel(docTypeKey) {
    const labels = {
      article: 'Article',
      'journal-issue': 'Journal Issue',
      preprint: 'Preprint',
      book: 'Book',
      chapter: 'Chapter',
      dataset: 'Dataset',
      review: 'Review',
      dissertation: 'Thesis',
      report: 'Report',
    };
    if (!docTypeKey) return '';
    if (labels[docTypeKey]) return labels[docTypeKey];
    return String(docTypeKey)
      .split('-')
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function docTypeClassKey(docTypeKey) {
    if (!docTypeKey) return 'other';
    const normalized = String(docTypeKey)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    return normalized || 'other';
  }

  // Source database labels/keys, shared by the Query History view and the
  // PRISMA Identification breakdown so both agree on the same names.
  const DB_LABELS = {
    scopus: 'Scopus', standard: 'Scopus', complete: 'Scopus', refexpanded: 'Scopus',
    pubmed: 'PubMed', arxiv: 'arXiv', s2: 'Semantic Scholar', openalex: 'OpenAlex',
    crossref: 'Crossref', doaj: 'DOAJ',
    SCOPUS: 'Scopus', PUBMED: 'PubMed', ARXIV: 'arXiv', S2: 'Semantic Scholar', OPENALEX: 'OpenAlex',
    // Not a database. It gets an entry here anyway so an imported list is
    // labelled by where it came from instead of falling back to 'Scopus',
    // which would be a plain untruth about the record's provenance.
    import: 'Imported file',
  };
  const DB_SOURCE_KEY = {
    scopus: 'scopus', standard: 'scopus', complete: 'scopus', refexpanded: 'scopus',
    pubmed: 'pubmed', arxiv: 'arxiv', s2: 's2', openalex: 'openalex',
    crossref: 'crossref', doaj: 'doaj',
    SCOPUS: 'scopus', PUBMED: 'pubmed', ARXIV: 'arxiv', S2: 's2', OPENALEX: 'openalex',
    import: 'import',
  };
  // Same per-source colors as the .badge-source-* CSS, reused for the PRISMA
  // Identification source boxes so a database reads as the same color everywhere.
  const DB_COLORS = {
    scopus: '#e07020', arxiv: '#e05555', pubmed: '#6faad4', s2: '#7aaee8', openalex: '#3ab09e',
    crossref: '#3eb1c8', doaj: '#f58220',
  };

  // Deterministic string -> color, for grouping dimensions (document type,
  // country) that have no user-configured color the way tags do via
  // tagsConfig. Same string always yields the same hue, so a given country
  // or doc type keeps a stable color across renders/chart types.
  function hueColor(str) {
    let hash = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    return `hsl(${hash % 360}, 62%, 52%)`;
  }

  // Walks every raw search-log record (not the deduplicated `articles` list)
  // and reports every record beyond a given id's (EID/DOI) first occurrence
  // as a duplicate — mirrors SLRData.getArticles' own dedup rule (first
  // occurrence wins, iterating searchLog in its stored newest-first order)
  // so "kept" here always matches what getArticles actually kept.
  // Runs that are not in the trash: only these feed lists, charts and counts.
  const liveRuns = log => (log || []).filter(r => !(r && r.status === 'trashed'));

  function computeDuplicates(searchLog) {
    const seen = new Map();
    const dups = [];
    for (const run of liveRuns(searchLog)) {
      if (!Array.isArray(run.results)) continue;
      for (const r of run.results) {
        const id = r.eid || r.doi || null;
        if (!id) continue;
        if (seen.has(id)) {
          dups.push({ title: r.title, id, view: run.view, timestamp: run.timestamp });
        } else {
          seen.set(id, true);
        }
      }
    }
    return dups;
  }

  const getWorldCountryName = (() => {
    let countryMap = null;
    return (code) => {
      if (!code) return '';
      if (!countryMap && Array.isArray(window.SLRWorldMapData)) {
        countryMap = new Map();
        for (const entry of window.SLRWorldMapData) {
          if (entry && entry.iso2 && entry.name) {
            countryMap.set(String(entry.iso2).trim().toUpperCase(), String(entry.name).trim());
          }
        }
      }
      const normalized = String(code).trim().toUpperCase();
      return countryMap?.get(normalized) || normalized;
    };
  })();

  function getAffiliationCountryNames(article) {
    const codes = Array.isArray(article?.affiliationCountries) ? article.affiliationCountries : [];
    const seen = new Set();
    const names = [];
    for (const code of codes) {
      const name = getWorldCountryName(code);
      if (!name || seen.has(name)) continue;
      seen.add(name);
      names.push(name);
    }
    return names;
  }

  function getCountryFlagEmoji(code) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(normalized)) return '';
    const base = 0x1F1E6;
    return String.fromCodePoint(...normalized.split('').map(char => base + (char.charCodeAt(0) - 65)));
  }

  function getAffiliationCountries(article) {
    const codes = Array.isArray(article?.affiliationCountries) ? article.affiliationCountries : [];
    const seen = new Set();
    const countries = [];
    for (const code of codes) {
      const normalized = String(code || '').trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(normalized) || seen.has(normalized)) continue;
      const name = getWorldCountryName(normalized);
      seen.add(normalized);
      countries.push({ code: normalized, name, flag: getCountryFlagEmoji(normalized) });
    }
    return countries;
  }

  function getAffiliationBadgeState(article) {
    const hasAffiliationCountries = Array.isArray(article.affiliationCountries) && article.affiliationCountries.length > 0;
    const hasAffiliations = Array.isArray(article.affiliations) && article.affiliations.length > 0;
    if (hasAffiliationCountries || hasAffiliations) {
      const countryNames = getAffiliationCountryNames(article);
      return {
        state: 'available',
        title: countryNames.length
          ? `Affiliation countries: ${countryNames.join(', ')}`
          : 'Affiliation data available',
        countryNames,
      };
    }

    const sourceId = String(article.eid || article._id || '').toLowerCase();
    const fetchable = Boolean(
      (article.doi && String(article.doi).trim()) ||
      sourceId.startsWith('openalex:') ||
      sourceId.startsWith('pmid:')
    );

    if (fetchable) {
      return {
        state: 'fetchable',
        title: 'Affiliation country data can likely be fetched from DOI, OpenAlex, or PMID metadata',
      };
    }

    return {
      state: 'unavailable',
      title: 'No affiliation country data available yet',
    };
  }

  //  Citation network (intra-project)
  //
  //  Zwei Arbeiten desselben Projekts sind verbunden, wenn die Verweisliste
  //  der einen die OpenAlex-Kennung der anderen enthaelt. Treffer aus Scopus
  //  oder PubMed fuehren keine solche Liste und koennen deshalb nicht
  //  teilnehmen — eine hingenommene Grenze, kein Fehler.
  //
  //  Die Verweislisten kommen ueber „Fetch citation network" und gelten fuer
  //  die laufende Sitzung. Frueher lagen sie in jedem Suchtreffer mit und
  //  wurden mitgespeichert; an echten Daten gemessen waren das 62,5 % des
  //  Speicherbedarfs — bei 160.000 Treffern rund 175 der 280 MB, fuer eine
  //  Angabe, die nur eine einzige Ansicht braucht.

  // Die Verweise liegen seit dem Umbau nicht mehr im gespeicherten Datensatz,
  // sondern nur noch im Sitzungsspeicher (SLRApp.state.refsCache) — sie machten
  // knapp zwei Drittel des Speicherbedarfs einer Trefferliste aus und werden
  // ausschliesslich fuer das Zitationsnetz gebraucht. Aeltere Projekte haben
  // sie noch im Datensatz stehen; deshalb wird beides gelesen, in dieser
  // Reihenfolge.
  function refsVon(a) {
    if (!a) return [];
    if (Array.isArray(a.referencedWorks) && a.referencedWorks.length) return a.referencedWorks;
    const speicher = (window.SLRApp && SLRApp.state && SLRApp.state.refsCache) || null;
    const r = speicher && a.eid ? speicher[a.eid] : null;
    return Array.isArray(r) ? r : [];
  }

  // Cache keyed by array identity: renderArticles/renderCorpus/renderSelected
  // all build this from the same full `articles` array on every re-render
  // (once per keystroke while typing in search, etc.), and it's an O(n)
  // scan — not something to redo 3x for nothing when the list hasn't changed.
  let _networkIndexCache = { articlesRef: null, index: null };

  function buildCitationNetworkIndex(articles) {
    if (_networkIndexCache.articlesRef === articles) return _networkIndexCache.index;

    const byOAId = new Map(); // bare OpenAlex work ID -> article
    for (const a of articles) {
      if (a.source === 'openalex' && a.eid && a.eid.startsWith('openalex:')) {
        byOAId.set(a.eid.slice(9), a);
      }
    }

    const citesMap = new Map();    // eid -> [article it cites, in-project]
    const citedByMap = new Map();  // eid -> [article that cites it, in-project]
    const hasNetwork = new Set();

    for (const a of articles) {
      const refs = refsVon(a);
      if (!refs.length) continue;
      for (const refId of refs) {
        const target = byOAId.get(refId);
        if (!target || target === a) continue;
        if (!citesMap.has(a.eid)) citesMap.set(a.eid, []);
        citesMap.get(a.eid).push(target);
        if (!citedByMap.has(target.eid)) citedByMap.set(target.eid, []);
        citedByMap.get(target.eid).push(a);
        hasNetwork.add(a.eid);
        hasNetwork.add(target.eid);
      }
    }

    const index = { citesMap, citedByMap, hasNetwork };
    _networkIndexCache = { articlesRef: articles, index };
    return index;
  }

  function getNetworkBadgeState(article, networkIndex) {
    if (!networkIndex) return { state: 'unavailable', title: 'No citation network data available for this article yet' };
    if (networkIndex.hasNetwork.has(article.eid)) {
      const citing  = (networkIndex.citesMap.get(article.eid) || []).length;
      const citedBy = (networkIndex.citedByMap.get(article.eid) || []).length;
      const parts = [];
      if (citing)  parts.push(`cites ${citing} article${citing !== 1 ? 's' : ''} in this project`);
      if (citedBy) parts.push(`cited by ${citedBy} article${citedBy !== 1 ? 's' : ''} in this project`);
      return { state: 'available', title: 'Citation network: ' + parts.join(', ') };
    }
    return { state: 'unavailable', title: 'No citation network data available for this article yet' };
  }

  //  Welcome view

  function renderWelcome(container) {
    const supported = typeof window.showDirectoryPicker === 'function';
    // Reachable by clicking "Home" in the sidebar even while already signed
    // in (that nav item always renders this view, regardless of connection
    // state) — without this check it re-showed Sign Up/Log In as if nothing
    // had happened, which reads as broken/forgotten login rather than what
    // it actually is: a nav shortcut that doesn't know you're already in.
    const cloudUser = SLRData.getBackend() === 'cloud' ? SLRDataCloud.currentUser() : null;

    // Same message everywhere the File System Access API is missing — mobile
    // browsers included, since none of them implement it either. Local
    // Folder specifically; Cloud Sync works regardless.
    const compatMessage = `<strong>Local Folder isn't supported in this browser.</strong>
         It requires <strong>Chrome 86+ or Edge 86+ on desktop</strong> for the File
         System Access API — Firefox and Safari (desktop) don't support it, and
         neither does any mobile browser. Use <strong>Sign Up</strong> or
         <strong>Log In</strong> above instead.`;

    // The onboarding walkthrough (mobile/Firefox/Safari, first time with
    // Local Folder, already have local data) used to live here as static
    // text — now it's a dedicated section in About so it's one tap away
    // instead of permanently taking up Home's layout. This hint is the
    // pointer left in its place; dismissing it is remembered for good.

    container.innerHTML = `
      <div class="welcome-view" id="home">
        ${cloudUser ? `
          <!-- Account entry point lives only here on Home, not in the global
               header — see index.html/app.js history for why. -->
          <div class="welcome-account-wrap" id="welcome-account-wrap">
            <button id="welcome-account-btn" class="welcome-account-btn" aria-haspopup="true" aria-expanded="false" title="Account" aria-label="Account menu">
              ${SLRIcons.user}
            </button>
            <div class="welcome-account-menu" id="welcome-account-menu" hidden role="menu">
              <div class="account-menu-email">${esc(cloudUser.email).replace('@', '@<wbr>')}</div>
              <button class="account-menu-item" id="welcome-account-account-btn" role="menuitem">Account</button>
              <button class="account-menu-item account-menu-item--danger" id="welcome-account-signout-btn" role="menuitem">Sign Out</button>
            </div>
          </div>
        ` : ''}

        <div class="welcome-hero">
          <div class="welcome-logo">${SLRIcons.logo}</div>
          <h1>SLR Harvester <span class="title-web">Web</span></h1>
          <p>A browser tool for managing
             <span style="white-space:nowrap">Systematic Literature Reviews</span>.<br>
             Connect a workspace below to get started.</p>
          <p class="welcome-beta"><button type="button" class="beta-pill beta-pill-btn" id="welcome-beta-link" title="Beta: a test project, not a finished product. Click to see what that means." aria-label="Beta: a test project, not a finished product. Open the details.">Beta</button></p>
        </div>

        <div class="welcome-actions">
          ${cloudUser ? `
            <div class="welcome-auth-row">
              <button id="welcome-goto-projects-btn" class="btn-primary">Go to Projects</button>
            </div>
          ` : `
            <div class="welcome-auth-row">
              <button id="welcome-signup-btn" class="btn-primary">Sign Up</button>
              <button id="welcome-login-btn" class="btn-secondary">Log In</button>
            </div>
          `}
          <button id="welcome-open-btn" class="btn-secondary">
            ${SLRIcons.folderOpen}
            Continue with Local Folder
          </button>
        </div>

        <div class="welcome-compat-notice" id="welcome-compat-notice" hidden>
          ${SLRIcons.warning}
          <span>${compatMessage}</span>
        </div>

        <div class="welcome-copyright">
          <span class="welcome-copyright-icon">&copy;</span>
          <span>2026 Gregor Hobersdorfer</span>
        </div>

      </div>`;

    container.querySelector('#welcome-beta-link')?.addEventListener('click', () => SLRApp.navigate('about'));

    container.querySelector('#welcome-open-btn').addEventListener('click', () => {
      if (supported) {
        SLRApp.openFolder();
      } else {
        const notice = container.querySelector('#welcome-compat-notice');
        if (notice) notice.hidden = false;
      }
    });

    if (cloudUser) {
      container.querySelector('#welcome-goto-projects-btn').addEventListener('click', () => {
        SLRApp.navigate('projects');
      });

      const acctBtn  = container.querySelector('#welcome-account-btn');
      const acctMenu = container.querySelector('#welcome-account-menu');
      ensureWelcomeAccountMenuGlobalListeners();
      acctBtn.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = acctMenu.hidden;
        acctMenu.hidden = !willOpen;
        acctBtn.setAttribute('aria-expanded', String(willOpen));
      });
      // Hinter dem Personensymbol erwartet man das eigene Konto, nicht die
      // Einstellungen der Anwendung: E-Mail-Adresse, Passwort, Kontoloeschung.
      container.querySelector('#welcome-account-account-btn').addEventListener('click', () => {
        closeWelcomeAccountMenu();
        SLRApp.navigate('account');
      });
      container.querySelector('#welcome-account-signout-btn').addEventListener('click', () => {
        closeWelcomeAccountMenu();
        SLRApp.cloudSignOut();
      });
    } else {
      container.querySelector('#welcome-signup-btn').addEventListener('click', () => {
        SLRApp.showSupabaseAuthModal('signup');
      });
      container.querySelector('#welcome-login-btn').addEventListener('click', () => {
        SLRApp.showSupabaseAuthModal('signin');
      });
    }

  }

  //  Projects view

  function sortProjectsList(projects, sort) {
    const list = projects.slice();
    switch (sort) {
      case 'oldest': return list.sort((a, b) => String(a.created).localeCompare(String(b.created)));
      case 'az':     return list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      case 'za':     return list.sort((a, b) => String(b.name).localeCompare(String(a.name)));
      case 'recent': {
        const lastOpened = SLRApp.state.projectLastOpened || {};
        return list.sort((a, b) => {
          const ta = lastOpened[a.workspace_folder] || '';
          const tb = lastOpened[b.workspace_folder] || '';
          if (ta !== tb) return tb.localeCompare(ta); // most recently opened first
          return String(b.created).localeCompare(String(a.created)); // never-opened: fall back to newest
        });
      }
      case 'newest':
      default:       return list.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    }
  }

  // Default palette offered by the project-icon picker (see
  // openProjectIconPicker) — SVG choices reuse the app's existing icon set
  // rather than shipping a second one just for this.
  const PROJECT_ICON_EMOJI_CHOICES = [
    '📚', '🔬', '🧠', '💡', '📊', '🌍', '🧪', '🩺', '🧬', '📈', '🖥️', '🎓',
    '📝', '🔍', '🌱', '🏛️', '💻', '🔭', '📖', '⚖️', '🗂️', '🧾', '🌐', '🩻',
  ];
  const PROJECT_ICON_SVG_CHOICES = [
    'folder', 'articles', 'search', 'chart', 'tag', 'globe', 'star', 'layers',
    'databases', 'calendar', 'palette', 'user', 'corpus', 'selected', 'history', 'settings',
  ];

  function deriveProjectInitials(name) {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  // Resolves a project's card icon to renderable HTML — an explicit emoji/
  // svg/letters choice if one's been set, otherwise auto-derived initials
  // (still overridable any time via the picker) so the frame is never empty.
  const PROJECT_COLORS = [['#e5484d', 'Red'], ['#e69f00', 'Orange'], ['#d4a017', 'Yellow'], ['#22a05b', 'Green'], ['#14b8a6', 'Teal'],
    ['#3b82f6', 'Blue'], ['#6366f1', 'Indigo'], ['#a855f7', 'Violet'], ['#ec4899', 'Pink'], ['#64748b', 'Gray']];
  function projectIconDisplay(project) {
    const icon = project && project.icon;
    const color = icon && /^#[0-9a-f]{6}$/i.test(icon.color || '') ? icon.color : '';
    return Object.assign(projectIconSymbol(project, icon), { color });
  }
  function projectIconSymbol(project, icon) {
    if (icon && icon.type === 'emoji' && icon.value) {
      return { html: esc(icon.value), isText: false };
    }
    if (icon && icon.type === 'svg' && icon.value && SLRIcons[icon.value]) {
      return { html: SLRIcons[icon.value], isText: false };
    }
    if (icon && icon.type === 'text' && icon.value) {
      return { html: esc(icon.value.slice(0, 2).toUpperCase()), isText: true };
    }
    return { html: esc(deriveProjectInitials(project && project.name)), isText: true, isDefault: true };
  }

  // Floating picker for a project card's icon — emoji grid, SVG-symbol grid,
  // and a free-text 1-2 letter abbreviation, plus a reset-to-initials
  // option. Mirrors openToolbarPopupMenu's positioning/click-outside-close,
  // just with a richer body than a plain item list.
  function openProjectIconPicker(triggerEl, folder, currentIcon) {
    document.querySelector('.project-icon-picker')?.remove();
    const popup = document.createElement('div');
    popup.className = 'project-icon-picker';

    const emojiHTML = PROJECT_ICON_EMOJI_CHOICES.map(e =>
      `<button type="button" class="project-icon-picker-item" data-icon-type="emoji" data-icon-value="${esc(e)}" title="${esc(e)}">${esc(e)}</button>`
    ).join('');
    const svgHTML = PROJECT_ICON_SVG_CHOICES.map(key =>
      `<button type="button" class="project-icon-picker-item" data-icon-type="svg" data-icon-value="${esc(key)}" title="${esc(key)}">${SLRIcons[key] || ''}</button>`
    ).join('');
    const currentLetters = (currentIcon && currentIcon.type === 'text') ? currentIcon.value : '';
    const currentColor = (currentIcon && currentIcon.color) || '';

    popup.innerHTML = `
      <div class="project-icon-picker-section">
        <div class="project-icon-picker-label">Emoji</div>
        <div class="project-icon-picker-grid">${emojiHTML}</div>
      </div>
      <div class="project-icon-picker-section">
        <div class="project-icon-picker-label">Symbol</div>
        <div class="project-icon-picker-grid">${svgHTML}</div>
      </div>
      <div class="project-icon-picker-section">
        <div class="project-icon-picker-label">Letters</div>
        <div class="project-icon-picker-letters">
          <input type="text" class="project-icon-picker-input" id="project-icon-letters-input" maxlength="2" placeholder="e.g. KI" value="${esc(currentLetters)}">
          <button type="button" class="project-icon-picker-set" id="project-icon-letters-set">Set</button>
        </div>
      </div>
      <div class="project-icon-picker-section">
        <div class="project-icon-picker-label">Color</div>
        <div class="project-icon-picker-colors">${PROJECT_COLORS.map(([hex, name]) =>
          `<button type="button" class="project-color" data-icon-color="${hex}" style="--c:${hex}" title="${name}" aria-label="${name}" aria-pressed="${hex === currentColor}"></button>`).join('')}
          <button type="button" class="project-icon-picker-set" data-icon-color="">None</button></div>
      </div>
      <button type="button" class="project-icon-picker-reset" id="project-icon-reset">Use default (initials)</button>`;
    document.body.appendChild(popup);

    const rect = triggerEl.getBoundingClientRect();
    // Below the icon if it fits, else above, else as low as the window allows
    const h = popup.offsetHeight, below = rect.bottom + 4;
    popup.style.top = (below + h <= window.innerHeight - 8 ? below : rect.top - h - 4 >= 8 ? rect.top - h - 4 : Math.max(8, window.innerHeight - h - 8)) + 'px';
    popup.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - popup.offsetWidth - 8)) + 'px';

    // The colour is stored with the icon and survives a change of the symbol
    const choose = (icon, color = currentColor) => {
      SLRApp.setProjectIcon(folder, color ? { ...(icon || { type: 'initials' }), color } : icon);
      popup.remove();
      document.removeEventListener('click', closeHandler, true);
    };

    popup.querySelectorAll('.project-icon-picker-item').forEach(btn => {
      btn.addEventListener('click', () => choose({ type: btn.dataset.iconType, value: btn.dataset.iconValue }));
    });

    popup.querySelectorAll('[data-icon-color]').forEach(btn => btn.addEventListener('click', () => {
      const { color, ...symbol } = currentIcon || {};
      choose(symbol.type && symbol.type !== 'initials' ? symbol : null, btn.dataset.iconColor);
    }));

    const letterInput = popup.querySelector('#project-icon-letters-input');
    letterInput.addEventListener('input', () => {
      letterInput.value = letterInput.value.toUpperCase().slice(0, 2);
    });
    letterInput.addEventListener('keydown', ev => {
      if (ev.key !== 'Enter') return;
      ev.preventDefault();
      popup.querySelector('#project-icon-letters-set').click();
    });
    popup.querySelector('#project-icon-letters-set').addEventListener('click', () => {
      const val = (letterInput.value || '').trim().toUpperCase().slice(0, 2);
      if (val) choose({ type: 'text', value: val });
    });

    popup.querySelector('#project-icon-reset').addEventListener('click', () => choose(null));

    const closeHandler = ev => {
      if (!popup.contains(ev.target) && ev.target !== triggerEl && !triggerEl.contains(ev.target)) {
        popup.remove();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 10);
  }

  // Content shared by the inline Projects-tab detail panel — extracted from
  // what used to be the standalone "Project Info" view/nav-item.
  function buildProjectInfoDetailHTML(project, projectData) {
    const articles = projectData ? SLRData.getArticles(projectData) : [];
    const stats    = SLRData.getStats(articles);

    const colorCountMap = {};
    for (const a of articles) {
      if (a.color && a.color !== 'None') colorCountMap[a.color] = (colorCountMap[a.color] || 0) + 1;
    }
    const legendAliases = projectData.tagAliases || {};

    const tagLegend = Object.entries(projectData.tagsConfig || {})
      .filter(([name, hex]) => name !== 'None' && hex)
      .map(([name, hex]) => {
        const count = colorCountMap[name] || 0;
        const displayName = legendAliases[name] || name;
        return `
          <div class="tag-legend-item">
            <span class="tag-legend-dot" style="background:${esc(hex)}"></span>
            ${esc(displayName)}
            <span style="color:var(--text-faint);font-size:11px">(${count})</span>
          </div>`;
      }).join('');

    // Beschriftete, sichtbar umrandete Felder statt zweier Zeilen, die erst
    // beim Ueberfahren als Eingaben zu erkennen waren.
    return `
      <div class="project-meta-edit">
        <div class="project-meta-field">
          <label class="project-meta-label" for="proj-name-input">Project title</label>
          <input class="project-name-input" id="proj-name-input" type="text" value="${esc(project.name)}"
                 maxlength="120" placeholder="Untitled project" aria-label="Project title">
        </div>
        <div class="project-meta-field">
          <label class="project-meta-label" for="proj-desc-input">Subtitle / description</label>
          <textarea class="project-desc-input" id="proj-desc-input" rows="2" maxlength="500"
                    placeholder="What this review is about — shown on the project card."
                    aria-label="Project subtitle or description">${esc(project.description || '')}</textarea>
        </div>
        <div class="project-meta-actions">
          <button class="btn-primary" id="save-meta-btn">${SLRIcons.check} Save</button>
          <button class="btn-secondary" id="proj-prisma-btn" title="Open this project's PRISMA screening flow">
            ${SLRIcons.chart} PRISMA flow
          </button>
          <button type="button" class="btn-secondary" data-transfer="export" data-transfer-folder="${esc(project.workspace_folder)}"
                  title="Save this project as a file, to pass it on or move it">${SLRIcons.download} Export</button>
          <button type="button" class="btn-secondary project-delete-btn" data-transfer="delete" data-transfer-folder="${esc(project.workspace_folder)}"
                  title="Delete this project">${SLRIcons.trash} Delete</button>
        </div>
      </div>

      <div class="project-info-cols">
        <div class="info-section">
          <h3>Details</h3>
          <div class="info-grid">
            <div class="info-field">
              <label>Created</label>
              <span>${esc(project.created)}</span>
            </div>
            <div class="info-field">
              <label>Folder</label>
              <span>${esc(project.workspace_folder)}</span>
            </div>
            <div class="info-field">
              <label>Total articles</label>
              <span>${stats.total}</span>
            </div>
            <div class="info-field">
              <label>Queries run</label>
              <span>${liveRuns(projectData.searchLog).length}</span>
            </div>
            <div class="info-field">
              <label>Selected</label>
              <span>${stats.selected}</span>
            </div>
            <div class="info-field">
              <label>In corpus</label>
              <span>${stats.corpus}</span>
            </div>
          </div>
        </div>

        ${tagLegend ? `
        <div class="info-section">
          <h3>Tag Legend</h3>
          <div class="tag-legend">${tagLegend}</div>
        </div>` : ''}
      </div>`;
  }

  function renderProjects(container, projectsIn, currentFolder, allProjectData, sort, detailFolder) {
    if (detailFolder) {
      const project     = (projectsIn || []).find(p => p.workspace_folder === detailFolder);
      const projectData = allProjectData[detailFolder];
      if (project && projectData) {
        container.innerHTML = `
          <div class="projects-view">
            <button type="button" class="project-detail-back" id="project-detail-back">
              ${SLRIcons.chevronLeft} Back to Projects
            </button>
            ${buildProjectInfoDetailHTML(project, projectData)}
          </div>`;

        container.querySelector('#project-detail-back').addEventListener('click', () => SLRApp.closeProjectDetail());

        const saveBtn   = container.querySelector('#save-meta-btn');
        const nameInput = container.querySelector('#proj-name-input');
        const descInput = container.querySelector('#proj-desc-input');
        if (saveBtn) {
          saveBtn.addEventListener('click', () =>
            SLRApp.updateProjectMeta(detailFolder, nameInput.value, descInput.value));
        }
        // Kurzweg zum Screening-Fluss dieses Projekts. Nur sinnvoll fuer das
        // GERADE geoeffnete Projekt: Die Visualisierungen zeichnen immer
        // state.articles, nicht das Projekt der aufgeschlagenen Infokarte.
        const prismaBtn = container.querySelector('#proj-prisma-btn');
        if (prismaBtn) {
          prismaBtn.title = SLRApp.state.currentFolder === detailFolder
            ? "Open this project's PRISMA screening flow"
            : 'Opens this project and shows its PRISMA screening flow';
          prismaBtn.addEventListener('click', async () => {
            // Der Knopf war gesperrt, sobald die aufgeschlagene Infokarte nicht
            // zum gerade geoeffneten Projekt gehoerte — und das ist der
            // Regelfall, denn man schlaegt die Karte ja auf, um sich ein
            // anderes Projekt anzusehen. Ein Knopf, den man fast nie druecken
            // kann, ist keine Hilfe. Statt zu sperren, oeffnet er das Projekt
            // jetzt selbst; die Visualisierungen zeichnen state.articles, also
            // muss es geoeffnet sein, bevor sie etwas Richtiges zeigen koennen.
            SLRApp.state.vizChart = 'prisma';
            if (SLRApp.state.currentFolder !== detailFolder) {
              prismaBtn.disabled = true;
              await SLRApp.openProject(detailFolder);
              // openProject faengt Fehler selbst ab und zeichnet eine Meldung.
              // Dann bleibt es beim bisherigen Projekt, und ein Wechsel in die
              // Visualisierungen zeigte Zahlen eines anderen Projekts.
              if (SLRApp.state.currentFolder !== detailFolder) return;
            }
            SLRApp.state.projectsDetailFolder = null;
            SLRApp.navigate('visualizations');
          });
        }
        return;
      }
      // Stale/missing reference (e.g. project deleted elsewhere) — fall
      // through to the normal grid instead of showing a dead end.
    }

    if (!projectsIn || projectsIn.length === 0) {
      container.innerHTML = `
        <div class="projects-view" style="padding:0">
          <div class="no-project-notice">
            <p>No projects yet in this folder. Click
            <strong>New Project</strong> to create your first one - this also sets up
            <code>projects.json</code> and the <code>projects/</code> folder here automatically.</p>
            <button class="btn-primary projects-add-btn projects-add-btn--emphasize" id="new-project-btn">
              ${SLRIcons.plus} New Project
            </button>
            <button type="button" class="btn-secondary projects-add-btn" data-transfer="import" title="Add a project from a .slr.json file" aria-label="Import project">${SLRIcons.upload} <span class="pt-import-l">Import</span></button>
          </div>
        </div>`;
      container.querySelector('#new-project-btn').addEventListener('click', () => SLRApp.showNewProjectModal());
      return;
    }

    const projects = sortProjectsList(projectsIn, sort || 'newest');
    const pinned = SLRApp.state.pinnedProjects;

    const cards = projects.map(p => {
      const data    = allProjectData[p.workspace_folder];
      const stats   = data ? SLRData.getStats(SLRData.getArticles(data)) : null;
      const nTags   = data ? new Set(
        Object.values(data.globalTags || {}).map(v => v.tag).filter(t => t && t !== 'None')
      ).size : 0;
      const nQueries = data ? liveRuns(data.searchLog).length : 0;
      const nTerms   = data ? new Set((data.queryHistory && data.queryHistory.terms || [])).size : 0;
      const active = p.workspace_folder === currentFolder;
      const isPinned = pinned.has(p.workspace_folder);
      const iconInfo = projectIconDisplay(p);

      return `
        <div class="project-card ${active ? 'active' : ''}${iconInfo.color ? ' has-color' : ''}"${iconInfo.color ? ` style="--pc:${iconInfo.color}"` : ''}
             data-folder="${esc(p.workspace_folder)}">
          <div class="project-card-header">
            <div class="project-card-header-main">
              <button type="button" class="project-icon-frame${iconInfo.isText ? ' is-text' : ''}"
                      data-icon-folder="${esc(p.workspace_folder)}" title="Change project icon" aria-label="Change project icon">
                ${iconInfo.html}
              </button>
              <div class="project-card-titles">
                <div class="project-card-name">${esc(p.name)}</div>
                <div class="project-card-date">Created ${esc(p.created)}</div>
              </div>
            </div>
            <button class="project-pin-dot ${isPinned ? 'pinned' : ''}"
                    data-pin-folder="${esc(p.workspace_folder)}"
                    title="${isPinned ? 'Marked as in progress — click to unmark' : 'Mark as currently in progress'}"
                    aria-label="Toggle in-progress marker" aria-pressed="${isPinned ? 'true' : 'false'}"></button>
          </div>

          ${p.description && p.description !== 'No description' ? `
            <div class="project-card-desc">${esc(p.description)}</div>` : ''}

          ${stats ? `
            <div class="project-card-stats-grid">
              <span class="stat-chip">
                ${SLRIcons.history}
                <span><strong>${nQueries}</strong> quer${nQueries !== 1 ? 'ies' : 'y'}</span>
              </span>
              <span class="stat-chip">
                ${SLRIcons.search}
                <span><strong>${nTerms}</strong> term${nTerms !== 1 ? 's' : ''}</span>
              </span>
              <span class="stat-chip">
                ${SLRIcons.articles}
                <span><strong>${stats.total}</strong> articles</span>
              </span>
              <span class="stat-chip">
                ${SLRIcons.tag}
                <span><strong>${nTags}</strong> tag${nTags !== 1 ? 's' : ''} in use</span>
              </span>
              <span class="stat-chip selected">
                ${SLRIcons.selected}
                <span><strong>${stats.selected}</strong> selected</span>
              </span>
              <span class="stat-chip corpus">
                ${SLRIcons.corpus}
                <span><strong>${stats.corpus}</strong> corpus</span>
              </span>
            </div>` : `
            <div class="project-card-stats">
              <span class="stat-chip">${SLRIcons.refresh} <span>Loading...</span></span>
            </div>`}

          <div class="project-card-actions">
            <button class="open-project-btn" data-folder="${esc(p.workspace_folder)}">
              ${SLRIcons.chevronRight}
              ${active ? 'Current project' : 'Open project'}
            </button>
            ${data ? `
              <button class="project-info-btn" data-info-folder="${esc(p.workspace_folder)}" title="View project info">
                ${SLRIcons.info} Info
              </button>
              <button type="button" class="project-info-btn project-export-btn" data-transfer="export" data-transfer-folder="${esc(p.workspace_folder)}"
                      title="Save this project as a file, to pass it on or move it" aria-label="Export project">
                ${SLRIcons.download}
              </button>` : ''}
          </div>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="projects-view">
        <div class="projects-header">
          <div>
            <p class="projects-subtitle">${projects.length} project${projects.length !== 1 ? 's' : ''} found</p>
          </div>
          <div class="projects-header-actions">
            <select class="filter-select" id="projects-sort" title="Sort projects">
              <option value="newest" ${sort==='newest'?'selected':''}>Newest first</option>
              <option value="oldest" ${sort==='oldest'?'selected':''}>Oldest first</option>
              <option value="recent" ${sort==='recent'?'selected':''}>Recently used</option>
              <option value="az"     ${sort==='az'    ?'selected':''}>Name A-Z</option>
              <option value="za"     ${sort==='za'    ?'selected':''}>Name Z-A</option>
            </select>
            <button type="button" class="btn-secondary projects-add-btn" data-transfer="import" title="Add a project from a .slr.json file" aria-label="Import project">${SLRIcons.upload} <span class="pt-import-l">Import</span></button>
            <button class="btn-primary projects-add-btn" id="new-project-btn">${SLRIcons.plus} New Project</button>
          </div>
        </div>
        <div class="projects-grid">${cards}</div>
      </div>`;

    container.querySelector('#new-project-btn').addEventListener('click', () => SLRApp.showNewProjectModal());

    container.querySelector('#projects-sort').addEventListener('change', e => {
      SLRApp.setProjectsSort(e.target.value);
    });

    container.querySelectorAll('.project-pin-dot').forEach(dot => {
      dot.addEventListener('click', e => {
        e.stopPropagation();
        SLRApp.toggleProjectPin(dot.dataset.pinFolder);
      });
    });

    container.querySelectorAll('.project-info-btn').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        SLRApp.openProjectDetail(btn.dataset.infoFolder);
      });
    });

    container.querySelectorAll('.project-icon-frame').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const folder = btn.dataset.iconFolder;
        const proj = projects.find(p => p.workspace_folder === folder);
        openProjectIconPicker(btn, folder, proj && proj.icon);
      });
    });

    container.querySelectorAll('[data-folder]').forEach(el => {
      el.addEventListener('click', (e) => {
        const folder = el.closest('[data-folder]').dataset.folder ||
                       el.dataset.folder;
        SLRApp.openProject(folder);
      });
    });
  }

  //  Articles view 

  // Shown above the Articles list while it is restricted to one query. It has
  // to name the query, not just say that a filter is on: "1 of 12 queries"
  // would leave the reader guessing which, and a filter whose subject is
  // invisible is worse than no filter — it makes a short list look like a
  // small project.
  function buildQueryFilterBannerHTML(filter, projectData) {
    if (!Number.isInteger(filter.runIndex)) return '';
    const run = ((projectData && projectData.searchLog) || [])[filter.runIndex];
    if (!run) return '';
    const viewKey = String(run.view || 'scopus').toLowerCase();
    const dbLabel = DB_LABELS[viewKey] || run.view || 'Scopus';
    const query   = String(run.query || '').replace(/\s+/g, ' ');
    return `
      <div class="query-filter-banner">
        <span class="query-filter-icon" aria-hidden="true">${SLRIcons.history}</span>
        <div class="query-filter-text">
          <span class="query-filter-label">Showing one query only</span>
          <code class="query-filter-query" title="${esc(query)}">${esc(query.slice(0, 160))}${query.length > 160 ? '\u2026' : ''}</code>
          <span class="query-filter-sub">${esc(dbLabel)} &middot; ${esc(run.timestamp || '')}</span>
        </div>
        <button type="button" class="query-filter-clear" data-action="clear-query-filter"
                title="Show articles from every query again">${SLRIcons.close}<span>Show all</span></button>
      </div>`;
  }

  // Results = one menu item with three lists. Internally the lists keep the view
  // names articles / selected / corpus; the tabs are plain navigation (app.js
  // handles [data-results-tab] by delegation).
  function buildResultsTabsHTML(active, articles) {
    const nAll = articles.length, nSel = articles.filter(a => a.selected).length, nCor = articles.filter(a => a.corpus).length;
    const tab = (view, label, n, title) => `<button type="button" role="tab" data-results-tab="${view}" aria-pressed="${active === view}" aria-selected="${active === view}" title="${esc(title)}">${label}<span class="results-count">${n}</span></button>`;
    return `
        <div class="results-tabs">
          <div class="segc" role="tablist" aria-label="Result lists">
            ${tab('articles', 'Initial', nAll, 'Everything the searches returned')}
            ${tab('selected', 'Selected', nSel, 'Records you picked after screening')}
            ${tab('corpus', 'Corpus', nCor, 'The final set')}
          </div>
        </div>`;
  }

  function renderArticles(container, articles, filter, projectData) {
    // Apply filters (Articles always operates on the full list — the old
    // All/Selected/Corpus mode switch was removed in favor of separate tabs)
    let filtered = shownRecords = applyFilter(articles, Object.assign({}, filter, { mode: 'all' }), projectData);
    const totalAll      = articles.length;
    const totalSelected = articles.filter(a => a.selected).length;
    const totalCorpus   = articles.filter(a => a.corpus).length;
    const totalTagged   = new Set(articles.filter(a => a.color && a.color !== 'None').map(a => a.color)).size;

    // Only the first page's worth of matches become real DOM — with
    // thousands of articles, mounting every one of them at once (each with
    // its own swipe wrapper and half a dozen badges) was the app's biggest
    // source of render/scroll jank. More of `filtered` loads in as the user
    // scrolls near the bottom (wireInfiniteScroll below); the "Showing N of
    // M" stats further down still describe the full filtered set, not just
    // what's currently mounted.
    const renderLimit = filter.renderLimit || 200;
    const visible = filtered.slice(0, renderLimit);
    const hasMore = visible.length < filtered.length;

    // Build article HTML
    const listHTML = !projectData
      ? renderNoProjectNotice()
      : filtered.length === 0
      ? `<div class="article-list-empty">
           ${SLRIcons.articles}
           <p>No results match the current filters.</p>
         </div>`
      : visible.map(a => articleItemHTML(a, projectData, buildCitationNetworkIndex(articles))).join('');

    container.innerHTML = `
      <div class="articles-view">

        
        ${buildQueryFilterBannerHTML(filter, projectData)}
        ${buildResultsTabsHTML('articles', articles)}

        <div class="list-header-collapsible"><div class="list-header-collapsible-inner">

        ${buildListToolbarHTML({
          list: articles, projectData, activeTags: filter.tags,
          filterVisible: !!SLRApp.state.tagBreakdownVisible,
          searchId: 'list-search', searchValue: filter.search, searchFields: filter.searchFields,
          sortId: 'list-sort', sortValue: filter.sort,
          yearFromId: 'list-year-from', yearFromValue: filter.yearFrom,
          yearToId: 'list-year-to', yearToValue: filter.yearTo,
          exportTitle: 'Download current list as .bib, .ris, or .csv',
        })}

        ${buildListStatsHTML(filtered.length, totalAll, '', filter)}
        </div></div>

        <div class="article-list" id="article-list">
          ${listHTML}
        </div>
      </div>`;

    wireListToolbar(container, {
      onFilter: patch => SLRApp.setFilter(patch),
      onTagsChange: tags => SLRApp.setFilter({ tags }),
      onExport: () => {
        const exportBtn = container.querySelector('#export-list-btn');
        openExportMenu(exportBtn, filtered, 'articles');
      },
      activeTags: filter.tags,
    });

    // Expand/collapse articles
    container.querySelector('#article-list').addEventListener('click', e => {
      const item = e.target.closest('.article-item');
      if (!item) return;
      if (e.target.tagName === 'A') return;
      if (e.target.closest('[data-action]')) return;
      if (e.target.closest('.article-id-copy')) return;
      item.classList.toggle('expanded');
    });
    wireArticleActions(container.querySelector('#article-list'), projectData);
    if (window.SLRAuswahl) SLRAuswahl.liste(container, filtered, 'articles');
    restoreKbdFocus(container.querySelector('#article-list'));
    wireInfiniteScroll(container.querySelector('#article-list'), hasMore, () => SLRApp.bumpArticlesRenderLimit());

    const clearQueryBtn = container.querySelector('[data-action="clear-query-filter"]');
    if (clearQueryBtn) clearQueryBtn.addEventListener('click', () => SLRApp.clearQueryFilter());
  }

  // Author lists in bibliographic data routinely run to dozens of names —
  // consortium papers reach into the hundreds. Printed in full they push the
  // journal, year and citation count out of view and make the card unreadable,
  // which is the opposite of what a screening list is for.
  //
  // The card therefore shows at most AUTHORS_SHOWN names and hides the rest
  // behind a chip. Deliberately NOT tied to the card's own expand/collapse:
  // opening an article to read its abstract should not suddenly unroll ninety
  // names. The remaining authors appear only on clicking the chip, and the
  // chip toggles both ways.
  const AUTHORS_SHOWN = 3;

  // Databases separate authors with a comma and give each name as
  // "Surname, Initials" — so a naive split on commas tears every name in two.
  // Scopus and Crossref both use "; " between authors when they use anything
  // at all, so that separator wins when present; otherwise the comma is used
  // and pairs are re-joined when the second half looks like initials.
  function splitAuthors(raw) {
    const s = String(raw || '').trim();
    if (!s) return [];
    if (s.includes(';')) return s.split(';').map(x => x.trim()).filter(Boolean);
    const parts = s.split(',').map(x => x.trim()).filter(Boolean);
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      const next = parts[i + 1];
      // "A.B." / "A. B." / "Anna" directly after a surname belongs to it.
      if (next && /^(?:[A-Z]\.?\s*){1,4}$/.test(next)) {
        out.push(parts[i] + ', ' + next);
        i++;
      } else {
        out.push(parts[i]);
      }
    }
    return out;
  }

  function articleItemHTML(a, projectData, networkIndex) {
    const hex = tagColor(projectData, a.color);
    const styleAttr = hex ? `style="--tag-color:${esc(hex)}"` : '';
    const tagName = (a.tag && a.tag !== 'None') ? a.tag : '';
    const year = a.date ? a.date.slice(0, 4) : '';

    const doiLink = a.doi
      ? `<a href="https://doi.org/${esc(a.doi)}" target="_blank" rel="noopener">${esc(a.doi)}</a>`
      : null;

    // Build EID link pointing to the right platform based on source
    const eidId  = a.eid || a._id || '';
    let eidHref  = null;
    let eidLabel = eidId;
    if (eidId) {
      if (eidId.startsWith('arxiv:')) {
        eidHref  = `https://arxiv.org/abs/${eidId.slice(6)}`;
        eidLabel = eidId;
      } else if (eidId.startsWith('pmid:')) {
        eidHref  = `https://pubmed.ncbi.nlm.nih.gov/${eidId.slice(5)}/`;
        eidLabel = eidId;
      } else if (eidId.startsWith('s2:')) {
        eidHref  = `https://www.semanticscholar.org/paper/${eidId.slice(3)}`;
        eidLabel = eidId;
      } else if (eidId.startsWith('openalex:')) {
        const oaId = eidId.slice(9);
        eidHref  = `https://openalex.org/${oaId}`;
        eidLabel = eidId;
      } else if (eidId.startsWith('crossref:')) {
        eidHref  = `https://doi.org/${eidId.slice(9)}`;
        eidLabel = eidId;
      } else if (eidId.startsWith('doaj:')) {
        eidHref  = `https://doaj.org/article/${encodeURIComponent(eidId.slice(5))}`;
        eidLabel = eidId;
      } else {
        eidHref = `https://www.scopus.com/record/display.uri?eid=${esc(eidId)}&origin=resultslist`;
      }
    }
    const eidLink = eidHref
      ? `<a href="${esc(eidHref)}" target="_blank" rel="noopener">${esc(eidLabel)}</a>`
      : null;

    // Source badge and optional doc-type badge
    const SOURCE_LABELS = { scopus: 'Scopus', arxiv: 'arXiv', pubmed: 'PubMed', s2: 'S2', openalex: 'OpenAlex', crossref: 'Crossref', doaj: 'DOAJ', import: 'Imported' };
    // Infer source from EID prefix for legacy entries that predate the source field
    const _eid = a._id || a.eid || '';
    const source = a.source
      || (_eid.startsWith('arxiv:')    ? 'arxiv'    : null)
      || (_eid.startsWith('openalex:') ? 'openalex' : null)
      || (_eid.startsWith('pubmed:')   ? 'pubmed'   : null)
      || (_eid.startsWith('s2:')       ? 's2'       : null)
      || (_eid.startsWith('crossref:') ? 'crossref' : null)
      || (_eid.startsWith('doaj:')     ? 'doaj'     : null)
      || 'scopus';
    const sourceBadge = `<span class="badge badge-source badge-source-${esc(source)}" title="Source: ${esc(SOURCE_LABELS[source] || source)}">${esc(SOURCE_LABELS[source] || source)}</span>`;
    const docType = normalizeDocTypeKey(a.docType, source);
    const docTypeLabel = formatDocTypeLabel(docType);
    const DOC_ICONS = { article: 'docArticle', review: 'docReview', book: 'docBook', chapter: 'docChapter', preprint: 'docPreprint', dataset: 'docDataset', dissertation: 'docThesis', report: 'docReport', 'journal-issue': 'docIssue' };
    const docTypeBadge = docType
      ? `<span class="badge badge-doctype badge-doctype-${esc(docTypeClassKey(docType))}" title="Document type: ${esc(docTypeLabel)}"><span class="doctype-ico" aria-hidden="true">${SLRIcons[DOC_ICONS[docType] || 'docOther']}</span>${esc(docTypeLabel)}</span>`
      : `<span class="badge badge-doctype badge-doctype-unknown" title="Document type not known (use Fetch &rarr; Types)"><span class="doctype-ico" aria-hidden="true">${SLRIcons.docOther}</span>?</span>`;
    const affiliationBadge = (() => {
      const badge = getAffiliationBadgeState(a);
      return `<span class="affiliation-indicator ${esc(badge.state)}" title="${esc(badge.title)}" aria-label="${esc(badge.title)}">${SLRIcons.globe}</span>`;
    })();

    const networkBadge = (() => {
      const badge = getNetworkBadgeState(a, networkIndex);
      if (badge.state === 'available') {
        return `<button type="button" class="network-indicator available" data-action="show-network" title="${esc(badge.title)}" aria-label="${esc(badge.title)}">${SLRIcons.network}</button>`;
      }
      return `<span class="network-indicator unavailable" title="${esc(badge.title)}" aria-label="${esc(badge.title)}">${SLRIcons.network}</span>`;
    })();

    const affiliationCountries = getAffiliationCountries(a);
    // Same section heading as Abstract — these are different kinds of
    // information, but they are peers inside the same card, so they get the
    // same heading treatment and the same spacing instead of one being an
    // inline "Label:" prefix and the other a title.
    const affiliationCountryDetail = affiliationCountries.length
      ? `<div class="article-detail-block">
           <div class="article-detail-head"><span class="article-detail-title">Affiliation countries</span></div>
           <div class="article-detail-value">${affiliationCountries.map(country => `<span class="article-country-item"><span class="article-country-flag" aria-hidden="true">${esc(country.flag)}</span><span>${esc(country.name)}</span></span>`).join('<span class="article-country-sep">,</span> ')}</div>
         </div>`
      : '';

    // Raw institution names (as fetched via Fetch Affiliations) — a full
    // list can be long, so it's collapsed behind a toggle rather than
    // always shown inline like the country summary above it.
    const affiliations = Array.isArray(a.affiliations) ? a.affiliations.filter(Boolean) : [];
    const affiliationsDetail = affiliations.length
      ? `<div class="article-detail-block">
           <div class="article-detail-head article-detail-head-inline">
             <span class="article-detail-title">Affiliations</span>
             <button type="button" class="article-affiliations-toggle" data-action="toggle-affiliations" aria-expanded="false">
               ${SLRIcons.chevronRight}<span>Show ${affiliations.length} affiliation${affiliations.length !== 1 ? 's' : ''}</span>
             </button>
           </div>
           <ul class="article-affiliations-list" hidden>${affiliations.map(name => `<li>${esc(name)}</li>`).join('')}</ul>
         </div>`
      : '';

    // Two fixed lines, not one running sentence: authors on the first,
    // journal/year/citations on the second. Because every card lays the same
    // three facts out in the same order in the same place, a column of cards
    // can be compared by eye — scanning down the year or the citation count
    // no longer means re-reading a differently-shaped meta line each time.
    //
    // That only holds if the slots stay put when a value is missing, so an
    // absent journal or year leaves a dash behind instead of collapsing and
    // shifting everything after it one position to the left.
    const authorList = splitAuthors(a.authors);
    const authorsHTML = (() => {
      if (!authorList.length) return '<span class="article-meta-missing">No authors listed</span>';
      const shown = authorList.slice(0, AUTHORS_SHOWN);
      const rest  = authorList.slice(AUTHORS_SHOWN);
      const head  = `<span class="article-authors-shown">${esc(shown.join('; '))}</span>`;
      if (!rest.length) return head;
      return `<span class="article-authors">${head}<button type="button"
                  class="article-authors-more" data-action="toggle-authors"
                  aria-expanded="false"
                  title="Show the remaining ${rest.length} author${rest.length !== 1 ? 's' : ''}"
                >+${rest.length} more</button><span class="article-authors-rest" hidden>${esc(rest.join('; '))}</span></span>`;
    })();

    // Quelle, Jahr und Zitationen stehen als ein Zug nebeneinander, durch
    // Punkte getrennt und je von einem Symbol angefuehrt.
    //
    // Vorher waren es drei feste Rasterspalten. Die Absicht dahinter war, dass
    // sich Jahr und Zitationszahl ueber die Karten hinweg untereinander lesen
    // lassen — nur hielt das nicht: Ein langer Zeitschriftentitel wurde zwar
    // beschnitten, die Marken davor (Dokumentart, Open Access) schoben die
    // beiden hinteren Spalten aber trotzdem hin und her, sodass sie eben NICHT
    // untereinander standen. Damit kostete das Raster Platz, ohne den
    // versprochenen Nutzen zu liefern.
    const MISSING = '<span class="article-meta-missing">&mdash;</span>';
    const punkt = '<span class="article-meta-sep" aria-hidden="true">&middot;</span>';
    const factsHTML = `
                <span class="article-meta-fact article-meta-journal${istZeitschrift(a) ? ' is-journal' : ''}"
                      ${a.publicationName ? `title="${esc(a.publicationName)}"` : ''}>
                  <span class="article-meta-icon" aria-hidden="true">${SLRIcons.articles}</span>
                  <span class="article-meta-value">${a.publicationName ? esc(a.publicationName) : MISSING}</span>
                </span>
                ${punkt}
                <span class="article-meta-fact article-meta-year" title="Publication year">
                  <span class="article-meta-icon" aria-hidden="true">${SLRIcons.calendar}</span>
                  <span class="article-meta-value">${year ? esc(year) : MISSING}</span>
                </span>
                ${punkt}
                <span class="article-meta-fact article-meta-cited" title="Times cited">
                  <span class="article-meta-icon" aria-hidden="true">${SLRIcons.quote}</span>
                  <span class="article-meta-value">${a.citedby || 0} cited</span>
                </span>`;

    const idRow = (doiLink || eidLink) ? `
      <div class="article-id-row">
        ${doiLink ? `
          <span class="article-id-item">
            <span class="article-id-label">${SLRIcons.link}DOI</span>
            ${doiLink}
            <button class="article-id-copy" data-copy="${esc(a.doi)}" title="Copy DOI">${SLRIcons.copy}</button>
          </span>` : ''}
        ${eidLink ? `
          <span class="article-id-item">
            <span class="article-id-label">${SLRIcons.externalLink}EID</span>
            ${eidLink}
            <button class="article-id-copy" data-copy="${esc(a.eid || a._id)}" title="Copy EID">${SLRIcons.copy}</button>
          </span>` : ''}
      </div>` : '';

    // Read-aloud sits in the detail area, which only exists while the card is
    // expanded — so the button appears exactly where the abstract it reads is,
    // and never clutters the collapsed list. Offered only when there is
    // actually something to read.
    const abstract = a.abstract
      ? `<div class="article-detail-block">
           <div class="article-detail-head article-detail-head-inline">
             <span class="article-detail-title">Abstract</span>
             <button class="article-speak-btn" data-action="speak-abstract"
                     title="Read this abstract aloud">
               ${SLRIcons.speaker}<span class="article-speak-label">Read aloud</span>
             </button>
           </div>
           <div class="article-abstract">${esc(a.abstract)}</div>${a._restored ? `<p class="article-restored">Thinned out on ${esc(a._pruned)}, fetched again on ${esc(a._restored)}. The text may differ from the original search result.</p>` : ''}
         </div>`
      : `<div class="article-detail-block"><div class="article-abstract no-abstract">No abstract available.</div></div>`;

    const comment = a.comment
      ? `<div class="article-comment">${esc(a.comment)}</div>` : '';

    return `
        <div class="article-item" ${styleAttr}
             data-eid="${esc(a.eid || a._id || '')}"
             data-selected="${a.selected ? 'true' : 'false'}"
             data-corpus="${a.corpus ? 'true' : 'false'}">
          ${window.SLRAuswahl ? SLRAuswahl.ck(a) : ''}
          ${window.SLRLit && SLRLit.typIcon ? SLRLit.typIcon(a) : ''}
          <div class="article-item-header">
            <div class="article-badges">
              <div class="article-badges-row">
                ${sourceBadge}
                ${docTypeBadge}
              </div>
              <div class="article-badges-row">
                <button class="article-tag-pill ${tagName ? 'tag-pill-set' : 'tag-pill-unset'}"
                        data-action="open-tag-picker"
                        title="${tagName ? 'Change tag: ' + tagName : 'Set tag'}">
                  ${tagName ? `<span class="tag-dot" ${hex ? `style="background:${esc(hex)}"` : ''}></span>${esc(tagName)}` : `<span class="tag-dot tag-dot-empty"></span>No tag`}
                </button>
              </div>
            </div>
            <div class="article-main">
              <div class="article-title">${esc(a.title)}</div>
              <div class="article-meta">
                <div class="article-meta-line article-meta-authors">
                  <span class="article-meta-icon" aria-hidden="true">${SLRIcons.user}</span>
                  ${authorsHTML}
                </div>
                <div class="article-meta-line article-meta-facts">${factsHTML}
                </div>
                ${window.SLRLit && SLRLit.tagZeile ? SLRLit.tagZeile(a) : ''}
              </div>
            </div>
          </div>

          <div class="article-tag-row">
            <span class="article-tag-row-indicators">
              <span class="abstract-indicator ${a.abstract ? 'has-abstract' : 'no-abstract'}"
                    title="${a.abstract ? 'Abstract available' : 'No abstract'}">
                ${a.abstract ? SLRIcons.eye : SLRIcons.eyeOff}
              </span>
              ${affiliationBadge}
              ${networkBadge}
            </span>
            <span class="article-tag-row-actions">
              ${window.SLRLit ? SLRLit.knopf(a) : ''}
              ${window.SLRAuswahl ? SLRAuswahl.noteBtn(a) : ''}
              <button class="badge badge-toggle badge-dim"
                      data-action="share-article"
                      title="Share this article"
                      aria-label="Share this article">${SLRIcons.share}</button>
              <button class="badge badge-toggle ${a.selected ? 'badge-selected' : 'badge-dim'}"
                      data-action="toggle-selected"
                      title="${a.selected ? 'Remove from Selected' : 'Mark as Selected'}"
                      aria-label="${a.selected ? 'Remove from Selected' : 'Mark as Selected'}">${SLRIcons.selected}</button>
              <button class="badge badge-toggle ${a.corpus ? 'badge-corpus' : 'badge-dim'}"
                      data-action="toggle-corpus"
                      title="${a.corpus ? 'Remove from Corpus' : 'Add to Corpus'}"
                      aria-label="${a.corpus ? 'Remove from Corpus' : 'Add to Corpus'}">${SLRIcons.corpus}</button>
            </span>
          </div>

          <div class="article-detail">
            ${window.SLRLit && SLRLit.abstractBlock ? SLRLit.abstractBlock(a) : abstract}
            ${affiliationCountryDetail}
            ${affiliationsDetail}
            ${idRow}
            ${comment}
            ${window.SLRLit ? SLRLit.detail(a) : ''}
          </div>
        </div>`;
  }

  //  Article action helpers 

  // Keeps the button in step with what is actually happening: while reading
  // it turns into a stop button, and it resets itself when the text ends or
  // something else takes over the speaker.
  let unwatchSpeaking = null;
  function speakAbstract(btn) {
    const detail = btn.closest('.article-detail');
    const textEl = detail ? detail.querySelector('.article-abstract') : null;
    if (!textEl) return;
    setSpeakBtnState(btn, SLRTts.toggle(textEl.textContent, {
      onFallback: info => showToastSafe(SLRTts.fallbackMessage(info)),
    }));
  }

  function setSpeakBtnState(btn, on) {
    const label = btn.querySelector('.article-speak-label');
    const icon  = btn.querySelector('svg');
    btn.classList.toggle('is-speaking', !!on);
    if (label) label.textContent = on ? 'Stop' : 'Read aloud';
    if (icon && icon.parentNode) {
      icon.outerHTML = on ? SLRIcons.speakerOff : SLRIcons.speaker;
    }
    if (unwatchSpeaking) { unwatchSpeaking(); unwatchSpeaking = null; }
    if (on) {
      unwatchSpeaking = SLRTts.onStateChange(speaking => {
        if (!speaking && btn.isConnected) setSpeakBtnState(btn, false);
      });
    }
  }

  function showToastSafe(msg, isError) {
    if (typeof SLRApp !== 'undefined' && SLRApp.showToast) SLRApp.showToast(msg, isError);
  }

  // ── Sharing ────────────────────────────────────────────────────────
  //
  // Zwei Wege waren denkbar: ein gerendertes Kaertchen als Bild, oder ein
  // Textblock mit Verweis. Es ist der Textblock geworden.
  //
  // Ein Bild sieht im Chat zwar huebsch aus, ist aber eine Sackgasse: der
  // Empfaenger kann nichts anklicken, nichts kopieren, es nicht in Zotero
  // ziehen und nicht darin suchen. Genau das will man mit einer Fundstelle
  // aber tun. Ein DOI-Verweis ist dauerhaft, zitierfaehig und fuehrt zum
  // Volltext; Titel, Autoren und Quelle davor machen daraus eine Nachricht,
  // die auch ohne Anklicken schon aussagekraeftig ist. Dazu kommt, dass ein
  // Bild eine Zeichenflaeche, Schriftmasse und Zeilenumbruchlogik braeuchte
  // - viel Apparat fuer ein schlechteres Ergebnis.
  //
  // Geteilt wird ueber navigator.share, wo es das gibt: das ist genau das
  // Blatt mit WhatsApp, Telegram, "In Dateien sichern" und allem anderen,
  // was auf dem Geraet installiert ist - vom System gestellt, ohne eine
  // einzige fremde Zeile Code. Wo es das nicht gibt (Firefox am Rechner,
  // aeltere Browser), tritt ein eigenes kleines Blatt mit denselben Zielen
  // an seine Stelle.
  function articleYear(a) {
    const m = String(a.date || '').match(/\d{4}/);
    return m ? m[0] : '';
  }

  function articleUrl(a) {
    if (a.doi) return 'https://doi.org/' + String(a.doi).replace(/^https?:\/\/doi\.org\//i, '');
    const id = String(a.eid || a._id || '');
    if (id.startsWith('openalex:')) return 'https://openalex.org/' + id.slice(9);
    if (id.startsWith('pmid:'))     return 'https://pubmed.ncbi.nlm.nih.gov/' + id.slice(5) + '/';
    if (id.startsWith('arxiv:'))    return 'https://arxiv.org/abs/' + id.slice(6);
    if (id.startsWith('s2:'))       return 'https://www.semanticscholar.org/paper/' + id.slice(3);
    if (/^2-s2\.0-/.test(id))       return 'https://www.scopus.com/record/display.uri?eid=' + encodeURIComponent(id) + '&origin=resultslist';
    return '';
  }

  function shareParts(a) {
    const year = articleYear(a);
    const url  = articleUrl(a);
    const head = [a.title, a.authors, [a.publicationName, year].filter(Boolean).join(', ')]
      .map(v => String(v || '').trim()).filter(Boolean);
    return { title: String(a.title || 'Article').trim(), url, text: head.join('\n') };
  }

  // Mit Abstract, wenn einer da ist - beim Kopieren und in der E-Mail, wo
  // Laenge nicht stoert. Das Teilen-Blatt bekommt die kurze Fassung, sonst
  // haengt in WhatsApp ein halber Bildschirm Flieẞtext.
  function shareLongText(a) {
    const p = shareParts(a);
    const out = [p.text];
    if (a.abstract) out.push('', String(a.abstract).trim());
    if (p.url) out.push('', p.url);
    return out.join('\n');
  }

  function shareShortText(a) {
    const p = shareParts(a);
    return p.url ? p.text + '\n' + p.url : p.text;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
    // http://localhost und aeltere Browser haben die Zwischenablage-API nicht.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } finally { ta.remove(); }
  }

  function closeSharePopup() {
    const open = document.querySelector('.share-popup');
    if (open) open.remove();
    document.removeEventListener('click', onShareOutside, true);
    document.removeEventListener('keydown', onShareKey, true);
  }

  function onShareOutside(ev) {
    const pop = document.querySelector('.share-popup');
    if (pop && !pop.contains(ev.target) && !ev.target.closest('[data-action="share-article"]')) closeSharePopup();
  }

  function onShareKey(ev) {
    if (ev.key === 'Escape') { ev.stopPropagation(); closeSharePopup(); }
  }

  function openSharePopup(anchorEl, article) {
    closeSharePopup();
    const p = shareParts(article);
    const short = shareShortText(article);
    const subject = p.title;
    const body = shareLongText(article);

    const items = [
      window.SLRCardImage ? { key: 'image', icon: window.SLRCardImage.icon, label: 'Card as image …' } : null,
      (window.SLRCardImage && navigator.share) ? { key: 'system', icon: SLRIcons.share, label: 'Share …' } : null,
      { key: 'copy',     icon: SLRIcons.copy,     label: 'Copy citation' },
      p.url ? { key: 'copyLink', icon: SLRIcons.link, label: 'Copy link' } : null,
      { key: 'mail',     icon: SLRIcons.mail,     label: 'Email' },
      { key: 'whatsapp', icon: SLRIcons.whatsapp, label: 'WhatsApp' },
      { key: 'telegram', icon: SLRIcons.telegram, label: 'Telegram' },
      { key: 'file',     icon: SLRIcons.download, label: 'Save as file' },
    ].filter(Boolean);

    const pop = document.createElement('div');
    pop.className = 'share-popup';
    pop.setAttribute('role', 'menu');
    pop.innerHTML = `
      <p class="share-popup-title">${esc(truncateLabel(p.title, 60))}</p>
      <div class="share-popup-items">
        ${items.map(it => `
          <button type="button" class="share-popup-item" data-share="${esc(it.key)}" role="menuitem">
            <span class="share-popup-icon" aria-hidden="true">${it.icon}</span>
            <span>${esc(it.label)}</span>
          </button>`).join('')}
      </div>`;
    document.body.appendChild(pop);

    // Am Knopf ausrichten, aber immer im Fenster bleiben.
    const r = anchorEl.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    let left = Math.min(r.left, window.innerWidth - pr.width - 12);
    let top  = r.bottom + 6;
    if (top + pr.height > window.innerHeight - 12) top = Math.max(12, r.top - pr.height - 6);
    pop.style.left = Math.max(12, left) + 'px';
    pop.style.top  = top + 'px';

    pop.addEventListener('click', async ev => {
      const btn = ev.target.closest('[data-share]');
      if (!btn) return;
      ev.stopPropagation();
      const key = btn.dataset.share;
      closeSharePopup();
      try {
        if (key === 'image') {
          const card = anchorEl.closest && anchorEl.closest('.article-item'); if (card) window.SLRCardImage.open(card);
        } else if (key === 'system') {
          try { await navigator.share(p.url ? { title: p.title, text: p.text, url: p.url } : { title: p.title, text: p.text }); }
          catch (e) { if (!e || (e.name !== 'AbortError' && e.name !== 'NotAllowedError')) throw e; }
        } else if (key === 'copy') {
          await copyToClipboard(body);
          showToastSafe('Citation copied');
        } else if (key === 'copyLink') {
          await copyToClipboard(p.url);
          showToastSafe('Link copied');
        } else if (key === 'mail') {
          window.location.href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
        } else if (key === 'whatsapp') {
          window.open('https://wa.me/?text=' + encodeURIComponent(short), '_blank', 'noopener');
        } else if (key === 'telegram') {
          const u = p.url
            ? 'https://t.me/share/url?url=' + encodeURIComponent(p.url) + '&text=' + encodeURIComponent(p.text)
            : 'https://t.me/share/url?url=' + encodeURIComponent(short);
          window.open(u, '_blank', 'noopener');
        } else if (key === 'file') {
          const blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = (p.title.replace(/[^\w\s-]/g, '').trim().slice(0, 60) || 'article') + '.txt';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } catch (e) {
        showToastSafe('Could not share: ' + (e.message || e), true);
      }
    });

    setTimeout(() => {
      document.addEventListener('click', onShareOutside, true);
      document.addEventListener('keydown', onShareKey, true);
    }, 0);
  }

  async function shareArticle(eid, btn) {
    const articles = (typeof SLRApp !== 'undefined' && SLRApp.state && SLRApp.state.articles) || [];
    const article = articles.find(a => (a.eid || a._id) === eid);
    if (!article) return;

    if (navigator.share && !window.SLRCardImage) {      // otherwise the menu below offers the system sheet as well
      const p = shareParts(article);
      try {
        // url getrennt uebergeben, nicht in den Text: Ziele, die einen
        // Verweis eigenstaendig behandeln (Telegram, Mail), bekommen ihn
        // dann als solchen statt als Zeichenkette im Flieẞtext.
        await navigator.share(p.url ? { title: p.title, text: p.text, url: p.url }
                                    : { title: p.title, text: p.text });
        return;
      } catch (e) {
        // Abbrechen im System-Blatt ist kein Fehler und darf nicht in einem
        // Ersatzmenue enden - alles andere schon.
        if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) return;
      }
    }
    openSharePopup(btn, article);
  }

  function wireArticleActions(listEl, projectData) {
    if (!listEl || !projectData) return;
    listEl.addEventListener('click', ev => {
      // Copy buttons
      const copyBtn = ev.target.closest('.article-id-copy');
      if (copyBtn) {
        ev.stopPropagation();
        navigator.clipboard.writeText(copyBtn.dataset.copy || '').then(() => {
          copyBtn.classList.add('copied');
          setTimeout(() => copyBtn.classList.remove('copied'), 1200);
        }).catch(() => {});
        return;
      }

      const btn = ev.target.closest('[data-action]');
      if (!btn) return;
      ev.stopPropagation();
      const action = btn.dataset.action;

      // Read the abstract aloud. Handled before the eid lookup: the text is
      // right there in the card, so this works even for the rare article
      // without an identifier. A second click stops it again.
      if (action === 'speak-abstract') { speakAbstract(btn); return; }

      // Pure UI state, no article identity needed — handled before the eid
      // lookup below so it still works even on the rare article with none.
      // Same reasoning as toggle-affiliations below: pure UI state, so it runs
      // before the eid lookup and works on any card.
      if (action === 'toggle-authors') {
        const wrap = btn.closest('.article-authors');
        const rest = wrap ? wrap.querySelector('.article-authors-rest') : null;
        if (rest) {
          const willShow = rest.hidden;
          rest.hidden = !willShow;
          btn.setAttribute('aria-expanded', String(willShow));
          const n = rest.textContent.split(';').length;
          btn.textContent = willShow ? 'fewer' : `+${n} more`;
          btn.title = willShow
            ? 'Hide the additional authors'
            : `Show the remaining ${n} author${n !== 1 ? 's' : ''}`;
        }
        return;
      }

      if (action === 'toggle-affiliations') {
        const head = btn.closest('.article-detail-head');
        const list = head ? head.nextElementSibling : null;
        if (list && list.classList.contains('article-affiliations-list')) {
          const willShow = list.hidden;
          list.hidden = !willShow;
          btn.setAttribute('aria-expanded', String(willShow));
          const label = btn.querySelector('span');
          const n = list.children.length;
          if (label) label.textContent = willShow ? 'Hide affiliations' : `Show ${n} affiliation${n !== 1 ? 's' : ''}`;
        }
        return;
      }

      const item = btn.closest('.article-item');
      const eid  = item ? item.dataset.eid : null;
      if (!eid) return;
      if (action === 'toggle-selected') {
        SLRApp.updateAnnotation(eid, { selected: item.dataset.selected !== 'true' });
      } else if (action === 'toggle-corpus') {
        SLRApp.updateAnnotation(eid, { corpus: item.dataset.corpus !== 'true' });
      } else if (action === 'open-tag-picker') {
        openTagPickerPopup(btn, eid, projectData);
      } else if (action === 'show-network') {
        SLRApp.showArticleNetwork(eid);
      } else if (action === 'share-article') {
        shareArticle(eid, btn);
      }
    });
  }

  // Grows a paginated article list's render limit (see ARTICLE_PAGE_SIZE /
  // filter.renderLimit in app.js) once the user scrolls within one
  // viewport-height of the bottom, so a huge filtered list still feels
  // like an ordinary scroll instead of hitting a hard wall at page 1.
  // `onBumpLimit` triggers a full re-render with a larger slice; the fresh
  // #list element that produces gets its own fresh listener/flag next
  // time this runs, so there's nothing to reset here after firing once.
  function wireInfiniteScroll(listEl, hasMore, onBumpLimit) {
    if (!listEl || !hasMore) return;
    let firedAlready = false;
    listEl.addEventListener('scroll', () => {
      if (firedAlready) return;
      const distanceToBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight;
      if (distanceToBottom > listEl.clientHeight) return;
      firedAlready = true;
      onBumpLimit();
    }, { passive: true });
  }

  function openTagPickerPopup(triggerEl, eid, projectData) {
    document.querySelector('.tag-picker-popup')?.remove();
    const aliases = projectData.tagAliases || {};
    const tags = Object.entries(projectData.tagsConfig || {});
    const popup = document.createElement('div');
    popup.className = 'tag-picker-popup';
    popup.innerHTML = tags.map(([colorKey, hex]) => {
      const label = aliases[colorKey] || colorKey;
      return `<button class="tag-picker-item" data-color-key="${esc(colorKey)}" data-label="${esc(label)}" data-color="${esc(hex || '')}">
         <span class="tag-picker-dot" ${hex ? `style="background:${esc(hex)}"` : ''}></span>
         <span>${esc(label)}</span>
       </button>`;
    }).join('');
    document.body.appendChild(popup);
    const rect = triggerEl.getBoundingClientRect();
    const estimatedH = Math.min(tags.length * 34 + 8, 280);
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < estimatedH && rect.top > estimatedH) {
      popup.style.top = (rect.top - estimatedH - 4) + 'px';
    } else {
      popup.style.top = (rect.bottom + 4) + 'px';
    }
    popup.style.left = Math.min(rect.left, window.innerWidth - 196) + 'px';
    popup.addEventListener('click', ev => {
      const item = ev.target.closest('.tag-picker-item');
      if (!item) return;
      // color = color key ("Red"), tag = display alias label
      SLRApp.updateAnnotation(eid, { tag: item.dataset.label, color: item.dataset.colorKey });
      popup.remove();
    });
    const closeHandler = ev => {
      if (!popup.contains(ev.target)) {
        popup.remove();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 10);
  }

  // Generic floating choice menu, shared by the Filter row's Fetch/Tag/Export
  // buttons — each just supplies its own list of {icon, label, title, warn,
  // onClick} items instead of reimplementing positioning/click-outside-close
  // three times over.
  function openToolbarPopupMenu(triggerEl, items, note) {
    document.querySelector('.toolbar-popup-menu')?.remove();
    const popup = document.createElement('div');
    popup.className = 'toolbar-popup-menu';
    popup.innerHTML = (note ? `<p class="toolbar-popup-note">${esc(note)}</p>` : '') + items.map((it, i) => `
      <button class="toolbar-popup-item${it.warn ? ' toolbar-popup-item--warn' : ''}"
              data-idx="${i}" title="${esc(it.title || '')}">
        ${it.icon}<span>${esc(it.label)}</span>
      </button>`).join('');
    document.body.appendChild(popup);

    const rect = triggerEl.getBoundingClientRect();
    const estimatedH = 34 * items.length + 8 + (note ? 30 : 0);
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < estimatedH && rect.top > estimatedH) {
      popup.style.top = (rect.top - estimatedH - 4) + 'px';
    } else {
      popup.style.top = (rect.bottom + 4) + 'px';
    }
    popup.style.left = Math.min(rect.left, window.innerWidth - 240) + 'px';

    popup.addEventListener('click', ev => {
      const item = ev.target.closest('.toolbar-popup-item');
      if (!item) return;
      popup.remove();
      items[Number(item.dataset.idx)].onClick();
    });

    const closeHandler = ev => {
      if (!popup.contains(ev.target) && ev.target !== triggerEl && !triggerEl.contains(ev.target)) {
        popup.remove();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 10);
  }

  function openExportMenu(triggerEl, articles, scopeLabel) {
    openToolbarPopupMenu(triggerEl, [
      { icon: SLRIcons.download, label: 'Send to Zotero\u2026', onClick: () => openZoteroDialog(articles) },
      { icon: SLRIcons.download, label: 'Download .ris  (Zotero, Citavi, EndNote)', onClick: () => exportArticleList(articles, 'ris', scopeLabel) },
      { icon: SLRIcons.download, label: 'Download .bib  (BibTeX, Citavi)', onClick: () => exportArticleList(articles, 'bib', scopeLabel) },
      { icon: SLRIcons.download, label: 'Download .csv', onClick: () => exportArticleList(articles, 'csv', scopeLabel) },
      ...(window.SLRLit ? SLRLit.exportItems(articles, scopeLabel) : []),
    ]);
  }

  /**
   * Der Dialog fuer den unmittelbaren Weg nach Zotero.
   *
   * Zwei Schritte in einem Fenster: Schluessel eintragen und verbinden, dann
   * die Sammlung waehlen und senden. Der zweite Teil erscheint erst, wenn der
   * erste getragen hat — so steht nie eine Auswahl da, die ins Leere greift.
   */
  function openZoteroDialog(articles) {
    const rows = Array.isArray(articles) ? articles : [];
    if (!rows.length) {
      SLRApp.showToast('No articles available for export in the current list.', true);
      return;
    }

    // Was tatsaechlich uebertragen wuerde, nach Eintragstyp aufgeschluesselt —
    // damit vor dem Senden sichtbar ist, als was die Liste drueben ankommt.
    const nachTyp = {};
    for (const a of rows) {
      const t = dokumentTyp(a).zotero;
      nachTyp[t] = (nachTyp[t] || 0) + 1;
    }
    const typZeilen = Object.entries(nachTyp).sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `<li class="storage-legend-row"><span class="storage-legend-label">${esc(t)}</span>
            <span class="storage-legend-size">${n.toLocaleString('en')}</span></li>`).join('');

    const ohneAbstract = rows.filter(a => !a.abstract).length;

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay confirm-dialog-overlay';
    overlay.innerHTML = `
      <div class="modal zotero-modal" role="dialog" aria-modal="true" aria-labelledby="zot-title">
        <div class="modal-header"><h3 id="zot-title">Send ${rows.length.toLocaleString('en')} record${rows.length !== 1 ? 's' : ''} to Zotero</h3></div>
        <div class="modal-body">
          <p class="field-hint" style="margin-top:0">Writes straight into your Zotero library through
            <code>api.zotero.org</code>. Zotero does not need to be running, and the entry types are set
            explicitly &mdash; a chapter arrives as a book section, a preprint as a preprint.</p>

          <p class="settings-group-label">Entry types in this list</p>
          <ul class="storage-legend">${typZeilen}</ul>
          ${ohneAbstract ? `<p class="field-hint"><strong>${ohneAbstract.toLocaleString('en')} of these have no abstract yet.</strong>
             Zotero has no way to fill a whole collection in afterwards, so running <em>Fetch</em> first is
             usually worth it.</p>` : ''}

          <p class="settings-group-label">API key</p>
          <div class="settings-card">
            <input type="password" class="form-input monospace" id="zot-key" autocomplete="off" spellcheck="false"
                   placeholder="Zotero API key" value="${esc(zoteroKey())}">
            <p class="field-hint">Create one under <strong>zotero.org &rarr; Settings &rarr; Security &rarr;
              Applications</strong>, with permission to write to your personal library. It is kept in this
              browser and sent only to api.zotero.org.</p>
            <button class="btn-secondary" id="zot-connect" style="margin-top:8px">Connect</button>
            <p class="field-hint" id="zot-status" style="margin-bottom:0"></p>
          </div>

          <div id="zot-step2" class="hidden">
            <p class="settings-group-label">Collection</p>
            <div class="settings-card">
              <select class="filter-select" id="zot-collection" style="width:100%"></select>
              <p class="field-hint" style="margin-bottom:0">Items are added to your library either way; a
                collection just files them.</p>
            </div>
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn-secondary" data-zot="cancel">Cancel</button>
          <button type="button" class="btn-primary" id="zot-send" disabled>Send</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const status = overlay.querySelector('#zot-status');
    const senden = overlay.querySelector('#zot-send');
    const schritt2 = overlay.querySelector('#zot-step2');
    const auswahl = overlay.querySelector('#zot-collection');
    let konto = null;

    const schliessen = () => overlay.remove();
    overlay.querySelector('[data-zot="cancel"]').addEventListener('click', schliessen);
    overlay.addEventListener('click', ev => { if (ev.target === overlay) schliessen(); });
    document.addEventListener('keydown', function esc2(ev) {
      if (ev.key === 'Escape') { schliessen(); document.removeEventListener('keydown', esc2, true); }
    }, true);

    overlay.querySelector('#zot-connect').addEventListener('click', async () => {
      const key = overlay.querySelector('#zot-key').value.trim();
      if (!key) { status.textContent = 'Enter a key first.'; return; }
      zoteroKeyMerken(key);
      status.textContent = 'Checking\u2026';
      try {
        konto = await zoteroKonto();
        if (!konto.darfSchreiben) {
          status.textContent = 'That key cannot write to your library. Give it write permission in Zotero and try again.';
          return;
        }
        status.textContent = `Connected as ${konto.username || konto.userID}.`;
        const sammlungen = await zoteroSammlungen(konto.userID);
        auswahl.innerHTML = ['<option value="">Library root (no collection)</option>']
          .concat(sammlungen.map(c => `<option value="${esc(c.key)}">${esc(c.name)}</option>`)).join('');
        schritt2.classList.remove('hidden');
        senden.disabled = false;
      } catch (err) {
        status.textContent = err.message || String(err);
      }
    });

    senden.addEventListener('click', async () => {
      if (!konto) return;
      senden.disabled = true;
      schliessen();
      try {
        const ergebnis = await zoteroSenden(rows, konto.userID, auswahl.value || null,
          (fertig, gesamt) => SLRApp.showFetchProgress('Sending to Zotero', fertig, gesamt));
        SLRApp.hideFetchProgress();
        if (ergebnis.fehler.length) {
          SLRApp.showToast(`Sent ${ergebnis.uebertragen.toLocaleString('en')} of ${rows.length.toLocaleString('en')}. `
            + `${ergebnis.fehler.length} rejected: ${ergebnis.fehler[0]}`, true);
        } else {
          SLRApp.showToast(`Sent ${ergebnis.uebertragen.toLocaleString('en')} record${ergebnis.uebertragen !== 1 ? 's' : ''} to Zotero.`, false);
        }
      } catch (err) {
        SLRApp.hideFetchProgress();
        SLRApp.showToast('Zotero transfer failed: ' + (err.message || String(err)), true);
      }
    });

    overlay.querySelector('#zot-key').focus();
  }

  function openFetchMenu(triggerEl) {
    const onErr = label => err => SLRApp.showToast(`${label} failed: ` + (err?.message || String(err)), true);
    const scope = fetchScope();
    openToolbarPopupMenu(triggerEl, [
      { icon: SLRIcons.eye, label: 'Fetch Abstracts',
        title: 'Fetch missing abstracts via DOI (Crossref)',
        onClick: () => void SLRApp.fetchAbstractsViaDOI(scope).catch(onErr('Fetch abstracts')) },
      { icon: SLRIcons.user, label: 'Fetch Authors',
        title: 'Fetch full author lists via DOI (Crossref) - Scopus only delivers the first author by default',
        onClick: () => void SLRApp.fetchAuthorsViaDOI(scope).catch(onErr('Fetch authors')) },
      { icon: SLRIcons.tag, label: 'Fetch Document Types',
        title: 'Fetch missing document types via DOI (Crossref) - e.g. Article, Chapter, Dataset, Preprint',
        onClick: () => void SLRApp.fetchTypesViaDOI(scope).catch(onErr('Fetch types')) },
      { icon: SLRIcons.globe, label: 'Fetch Affiliations',
        title: 'Fetch affiliation names and country data via DOI / OpenAlex / PMID',
        onClick: () => void SLRApp.fetchAffiliationsViaIdentifier(scope).catch(onErr('Fetch affiliations')) },
      { icon: SLRIcons.refresh, label: 'Fetch Everything',
        title: 'Fetch abstracts, authors, document types, affiliations, and citation network data in one run',
        onClick: () => void SLRApp.fetchAllMetadata({ mode: SLRApp.state.fetchMode, scopeIds: scope }).catch(onErr('Fetch all metadata')) },
    ], scope ? `Only the ${scope.size.toLocaleString('en')} records shown in this list` : '');
  }

  function openTagMenu(triggerEl) {
    const onErr = err => SLRApp.showToast('Auto-tag failed: ' + (err?.message || String(err)), true);
    openToolbarPopupMenu(triggerEl, [
      { icon: SLRIcons.tag, label: 'Tag Untagged Articles',
        title: "Automatically tag articles that don't have a tag yet, based on journal name",
        onClick: () => void SLRApp.autoTagByJournal(false).catch(onErr) },
      { icon: SLRIcons.tag, label: 'Re-tag All Articles', warn: true,
        title: 'Reset every tag and re-run automatic tagging on all articles, including ones already tagged',
        onClick: () => void SLRApp.autoTagByJournal(true).catch(onErr) },
    ]);
  }

  // ── Unmittelbar nach Zotero ───────────────────────────────────────────────
  //
  // Warum ueberhaupt, wenn es .ris gibt: Eine Datei traegt nur, was das Format
  // kennt. Zoteros RIS-Uebersetzer hat keinen Preprint-Typ, und ein unbekannter
  // Typ kommt dort als Zeitschriftenaufsatz an (`GEN: "journalArticle"` in
  // importTypeMap). Ueber die Schnittstelle laesst sich der Eintragstyp
  // dagegen genau setzen, samt des richtigen Behaelterfelds je Typ.
  //
  // Der zweite Grund ist der, den die Nutzung nahelegt: Angereichert wird hier
  // (Abschnitt "Fetch"), und Zotero kennt keinen Weg, eine ganze Sammlung
  // nachtraeglich nachzuladen. Was beim Uebertragen fehlt, fehlt dort dauerhaft.
  //
  // Weg: die Web-Schnittstelle unter api.zotero.org mit einem persoenlichen
  // Schluessel. Sie ist von fremder Herkunft aus ansprechbar (am 21.09.2026
  // gegen die laufende Anwendung geprueft), verlangt kein laufendes Zotero und
  // kann in eine Sammlung schreiben. Der Schluessel wird im Browser abgelegt
  // und geht ausschliesslich an api.zotero.org.
  const ZOTERO_API = 'https://api.zotero.org';
  const ZOTERO_KEY_SPEICHER = 'slr-zotero-key';
  const ZOTERO_STAPEL = 50;   // Hoechstzahl je Anfrage laut Schnittstelle

  function zoteroKey() {
    try { return localStorage.getItem(ZOTERO_KEY_SPEICHER) || ''; } catch (_) { return ''; }
  }

  function zoteroKeyMerken(key) {
    try { localStorage.setItem(ZOTERO_KEY_SPEICHER, String(key || '').trim()); } catch (_) { /* gesperrt */ }
  }

  async function zoteroAnfrage(pfad, optionen = {}) {
    const key = zoteroKey();
    if (!key) throw new Error('No Zotero API key stored.');
    const res = await fetch(ZOTERO_API + pfad, Object.assign({}, optionen, {
      headers: Object.assign({
        'Zotero-API-Key': key,
        'Zotero-API-Version': '3',
      }, optionen.headers || {}),
    }));
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      // Die haeufigsten drei Faelle beim Namen nennen, statt eine Zahl zu zeigen.
      if (res.status === 403) throw new Error('Zotero rejected the key. Check that it exists and may write to your library.');
      if (res.status === 404) throw new Error('Zotero could not find that library or collection.');
      if (res.status === 413) throw new Error('Zotero refused the batch as too large.');
      throw new Error(`Zotero replied ${res.status}${text ? ': ' + text.slice(0, 120) : ''}`);
    }
    return res;
  }

  /** Wem gehoert dieser Schluessel, und darf er schreiben? */
  async function zoteroKonto() {
    const res = await zoteroAnfrage('/keys/current');
    const d = await res.json();
    const rechte = (d && d.access && d.access.user) || {};
    return {
      userID: d.userID,
      username: d.username || '',
      darfSchreiben: !!rechte.write,
      darfLesen: !!(rechte.library || rechte.write),
    };
  }

  /** Die Sammlungen der Bibliothek, fuer die Auswahl. */
  async function zoteroSammlungen(userID) {
    const res = await zoteroAnfrage(`/users/${userID}/collections?limit=100`);
    const d = await res.json();
    return (Array.isArray(d) ? d : [])
      .map(c => ({ key: c.key, name: (c.data && c.data.name) || c.key,
                   eltern: (c.data && c.data.parentCollection) || null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Ein Artikel als Zotero-Eintrag.
   *
   * Die Feldnamen stammen aus dem Schema unter api.zotero.org/schema (Version
   * 42, geprueft 21.09.2026) und sind je Eintragstyp verschieden — `bookTitle`
   * beim Kapitel, `proceedingsTitle` beim Konferenzbeitrag,
   * `publicationTitle` beim Aufsatz. Was das Schema fuer einen Typ nicht
   * kennt, wird weggelassen statt hineingeschrieben: Zotero weist einen
   * Eintrag mit unbekanntem Feld als Ganzes zurueck.
   */
  function zoteroEintrag(article, sammlung) {
    const typ = dokumentTyp(article);
    const eintrag = { itemType: typ.zotero };

    const titel = String(article.title || '').trim();
    if (titel) eintrag.title = titel;

    const namen = splitAuthorsForRis(article.authors);
    if (namen.length) {
      eintrag.creators = namen.map(name => {
        const roh = String(name).trim();
        // "Nachname, V." ist die Form, in der die Datenbanken liefern.
        const m = roh.match(/^([^,]+),\s*(.+)$/);
        if (m) return { creatorType: 'author', lastName: m[1].trim(), firstName: m[2].trim() };
        const teile = roh.split(/\s+/);
        if (teile.length > 1) {
          return { creatorType: 'author', lastName: teile.pop(), firstName: teile.join(' ') };
        }
        return { creatorType: 'author', name: roh };
      });
    }

    const abstractText = String(article.abstract || '').trim();
    if (abstractText) eintrag.abstractNote = abstractText;

    const behaelter = String(article.publicationName || '').trim();
    if (behaelter && typ.behaelter) eintrag[typ.behaelter] = behaelter;

    const datum = String(article.date || '').trim() || getArticleYear(article);
    if (datum) eintrag.date = datum;

    const doi = String(article.doi || '').trim();
    // DOI ist nicht bei jedem Eintragstyp ein Feld — bei `document` etwa nicht.
    if (doi && ZOTERO_FELDER_MIT_DOI.has(typ.zotero)) eintrag.DOI = doi;
    if (doi) eintrag.url = 'https://doi.org/' + doi;

    // Was sonst verloren ginge: die Kennung der Quelldatenbank, der eigene Tag
    // und der Kommentar. `extra` nimmt jeden Typ an.
    const extra = [];
    const kennung = String(article.eid || article._id || '').trim();
    if (kennung) extra.push(kennung.startsWith('pmid:') ? `PMID: ${kennung.slice(5)}` : `Record ID: ${kennung}`);
    if (doi && !ZOTERO_FELDER_MIT_DOI.has(typ.zotero)) extra.push(`DOI: ${doi}`);
    if (article.comment) extra.push(`Note: ${String(article.comment).replace(/\s+/g, ' ').trim()}`);
    if (extra.length) eintrag.extra = extra.join('\n');

    const marken = [];
    if (article.tag && article.tag !== 'None') marken.push({ tag: String(article.tag) });
    if (article.corpus) marken.push({ tag: 'SLR: corpus' });
    else if (article.selected) marken.push({ tag: 'SLR: selected' });
    if (marken.length) eintrag.tags = marken;

    if (window.SLRLit && SLRLit.zoteroPlus) SLRLit.zoteroPlus(eintrag, article);
    if (sammlung) eintrag.collections = [sammlung];
    return eintrag;
  }

  // Welche Eintragstypen ein eigenes DOI-Feld haben (Schema 42). Bei den
  // uebrigen wandert die DOI nach `extra`, wo Zotero sie ebenfalls erkennt.
  const ZOTERO_FELDER_MIT_DOI = new Set([
    'journalArticle', 'bookSection', 'conferencePaper', 'book',
    'preprint', 'dataset', 'report', 'thesis',
  ]);

  /**
   * Die Liste stapelweise uebertragen.
   *
   * Zotero nimmt hoechstens 50 Eintraege je Anfrage und antwortet mit drei
   * Verzeichnissen — success, unchanged, failed. Das `failed` wird ausgewertet
   * und nicht verschwiegen: Ein Teilerfolg, der als Erfolg gemeldet wird,
   * waere in einer Literaturliste der schlechteste Ausgang.
   */
  async function zoteroSenden(articles, userID, sammlung, melde) {
    let uebertragen = 0;
    const fehler = [];
    for (let i = 0; i < articles.length; i += ZOTERO_STAPEL) {
      const stapel = articles.slice(i, i + ZOTERO_STAPEL);
      if (melde) melde(uebertragen, articles.length);
      const res = await zoteroAnfrage(`/users/${userID}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stapel.map(a => zoteroEintrag(a, sammlung))),
      });
      const d = await res.json().catch(() => ({}));
      uebertragen += Object.keys(d.success || {}).length;
      for (const [idx, grund] of Object.entries(d.failed || {})) {
        const a = stapel[Number(idx)];
        fehler.push(`${(a && a.title ? a.title.slice(0, 60) : '(untitled)')}: ${(grund && grund.message) || 'rejected'}`);
      }
      if (melde) melde(uebertragen, articles.length);
    }
    return { uebertragen, fehler };
  }

  function exportArticleList(articles, format, scopeLabel) {
    const rows = Array.isArray(articles) ? articles : [];
    if (rows.length === 0) {
      SLRApp.showToast('No articles available for export in the current list.', true);
      return;
    }

    const normalizedFormat = String(format || '').toLowerCase();
    let content = '';
    let mime = 'text/plain;charset=utf-8';

    if (normalizedFormat === 'bib') {
      content = toBib(rows);
    } else if (normalizedFormat === 'ris') {
      content = toRis(rows);
    } else if (normalizedFormat === 'csv') {
      content = toCsv(rows);
      mime = 'text/csv;charset=utf-8';
    } else {
      SLRApp.showToast('Unsupported export format.', true);
      return;
    }

    const filename = buildExportFilename(scopeLabel, normalizedFormat);
    downloadText(content, filename, mime);
    SLRApp.showToast(`Exported ${rows.length} article${rows.length !== 1 ? 's' : ''} as .${normalizedFormat}`);
  }

  function buildExportFilename(scopeLabel, ext) {
    const safeScope = String(scopeLabel || 'articles')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'articles';
    const date = new Date().toISOString().slice(0, 10);
    return `slr-${safeScope}-${date}.${ext}`;
  }

  function downloadText(text, filename, mimeType) {
    const blob = new Blob([text], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function getArticleYear(article) {
    if (article && article.yearNum) return String(article.yearNum);
    const date = String(article?.date || '');
    const match = date.match(/\b(19|20)\d{2}\b/);
    return match ? match[0] : '';
  }

  // ── Dokumenttypen: eine Tabelle statt drei Vermutungen ────────────────────
  //
  // Bis zum 21.09.2026 schrieb der RIS-Export fuer jeden Datensatz `TY  - JOUR`
  // und der BibTeX-Export `@article` — unabhaengig davon, was tatsaechlich
  // vorlag. An den realen Projekten gemessen betraf das rund ein Siebtel der
  // Datensaetze: 1.657 Buchkapitel und 383 Buecher landeten in Zotero als
  // Zeitschriftenaufsaetze. Beim Zitieren faellt das erst auf, wenn die
  // Bibliografie steht.
  //
  // Die RIS-Kuerzel und die Zotero-Typen sind nicht geraten, sondern aus
  // Zoteros eigenem RIS-Uebersetzer (`exportTypeMap`/`importTypeMap` in
  // translators/RIS.js) und dem Schema unter api.zotero.org/schema
  // uebernommen; geprueft am 21.09.2026.
  //
  // `behaelter` sagt, was `publicationName` bei diesem Typ bedeutet: bei einem
  // Aufsatz die Zeitschrift, bei einem Kapitel das Buch, bei einem
  // Konferenzbeitrag der Tagungsband. Zotero fuehrt dafuer drei verschiedene
  // Feldnamen — genau die Stelle, an der ein pauschaler Export schiefgeht.
  const DOKUMENTTYPEN = {
    article:        { ris: 'JOUR', bib: 'article',       zotero: 'journalArticle', behaelter: 'publicationTitle' },
    review:         { ris: 'JOUR', bib: 'article',       zotero: 'journalArticle', behaelter: 'publicationTitle' },
    editorial:      { ris: 'JOUR', bib: 'article',       zotero: 'journalArticle', behaelter: 'publicationTitle' },
    letter:         { ris: 'JOUR', bib: 'article',       zotero: 'journalArticle', behaelter: 'publicationTitle' },
    conference:     { ris: 'CONF', bib: 'inproceedings', zotero: 'conferencePaper', behaelter: 'proceedingsTitle' },
    chapter:        { ris: 'CHAP', bib: 'incollection',  zotero: 'bookSection',    behaelter: 'bookTitle' },
    'book-chapter': { ris: 'CHAP', bib: 'incollection',  zotero: 'bookSection',    behaelter: 'bookTitle' },
    book:           { ris: 'BOOK', bib: 'book',          zotero: 'book',           behaelter: null },
    dissertation:   { ris: 'THES', bib: 'phdthesis',     zotero: 'thesis',         behaelter: null },
    report:         { ris: 'RPRT', bib: 'techreport',    zotero: 'report',         behaelter: null },
    dataset:        { ris: 'DATA', bib: 'misc',          zotero: 'dataset',        behaelter: null },
    // Zoteros RIS-Uebersetzer kennt keinen Preprint-Typ — in RIS.js kommt das
    // Wort nicht vor. `UNPD` wird dort zu "manuscript"; das ist nicht richtig,
    // aber naeher an der Sache als ein Zeitschriftenaufsatz, und `M3` haelt
    // die Gattung fest. Der unmittelbare Weg nach Zotero setzt dagegen den
    // echten Typ `preprint` — einer der Gruende, warum es ihn gibt.
    preprint:       { ris: 'UNPD', bib: 'misc',          zotero: 'preprint',       behaelter: 'repository' },
    paratext:       { ris: 'GEN',  bib: 'misc',          zotero: 'document',       behaelter: null },
    other:          { ris: 'GEN',  bib: 'misc',          zotero: 'document',       behaelter: null },
  };

  /**
   * Welcher Typ gilt fuer diesen Datensatz?
   *
   * Ohne Angabe wird nicht geraten, sondern nachgesehen: Steht ein
   * Behaeltertitel da, ist es mit grosser Wahrscheinlichkeit ein Aufsatz;
   * steht keiner da, ist jede Festlegung eine Erfindung, und `document` sagt
   * wenigstens nichts Falsches. Zu beachten: In RIS wird `GEN` von Zotero
   * ausdruecklich als journalArticle eingelesen (importTypeMap), weshalb der
   * unbekannte Fall dort ohnehin als Aufsatz ankommt — der unmittelbare Weg
   * kann es besser.
   */
  function dokumentTyp(article) {
    const roh = String((article && article.docType) || '').trim().toLowerCase();
    if (roh && DOKUMENTTYPEN[roh]) return DOKUMENTTYPEN[roh];
    if (article && article.publicationName) return DOKUMENTTYPEN.article;
    return DOKUMENTTYPEN.other;
  }

  function toBib(articles) {
    return articles.map((article, index) => {
      const key = makeBibKey(article, index);
      const typ = dokumentTyp(article);
      const year = getArticleYear(article);
      const fields = [];

      const title = escBib(article.title);
      if (title) fields.push(`  title = {${title}}`);

      const authors = escBib(formatBibAuthors(article.authors));
      if (authors) fields.push(`  author = {${authors}}`);

      // Der Behaelter heisst je nach Typ anders. `journal` an einem
      // @incollection ist kein Schoenheitsfehler: Die meisten Leser ignorieren
      // das Feld dort, und der Buchtitel fehlt dann in der Bibliografie.
      const behaelter = escBib(article.publicationName);
      if (behaelter) {
        if (typ.bib === 'incollection') fields.push(`  booktitle = {${behaelter}}`);
        else if (typ.bib === 'inproceedings') fields.push(`  booktitle = {${behaelter}}`);
        else if (typ.bib === 'article') fields.push(`  journal = {${behaelter}}`);
        else if (typ.bib === 'misc' && typ.zotero === 'preprint') fields.push(`  howpublished = {${behaelter}}`);
      }

      if (year) fields.push(`  year = {${year}}`);

      const doi = escBib(article.doi);
      if (doi) fields.push(`  doi = {${doi}}`);

      const abstractText = escBib(article.abstract);
      if (abstractText) fields.push(`  abstract = {${abstractText}}`);

      const eid = escBib(article.eid || article._id);
      if (eid) fields.push(`  note = {EID: ${eid}}`);

      if (window.SLRLit && SLRLit.bibPlus) fields.push(...SLRLit.bibPlus(article));      // volume, issue, pages, publisher, editors, tags
      return `@${typ.bib}{${key},\n${fields.join(',\n')}\n}`;
    }).join('\n\n');
  }

  function makeBibKey(article, index) {
    const raw = String(article?.eid || article?._id || article?.doi || article?.title || `item${index + 1}`);
    const base = raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) || `item${index + 1}`;
    return `${base}${index + 1}`;
  }

  function formatBibAuthors(authors) {
    const raw = String(authors || '').trim();
    if (!raw) return '';
    // splitAuthors, not a bare comma split: databases write a single author as
    // "Surname, Initials", and splitting that on the comma turned one person
    // into two — every re-import then read a phantom co-author. splitAuthors
    // re-joins the pair, which is the same rule the article card already uses.
    const parts = raw.includes(';') || raw.includes(',')
      ? splitAuthors(raw)
      : raw.split(/\s+and\s+/i).map(part => part.trim()).filter(Boolean);
    if (parts.length <= 1) return raw;
    return parts.join(' and ');
  }

  function escBib(value) {
    return String(value || '')
      .replace(/\\/g, '\\\\')
      .replace(/[{}]/g, '\\$&')
      .replace(/\r?\n+/g, ' ')
      .trim();
  }

  function toRis(articles) {
    return articles.map(article => {
      const typ = dokumentTyp(article);
      const lines = [`TY  - ${typ.ris}`];
      const title = risSafe(article.title);
      if (title) lines.push(`TI  - ${title}`);

      const authorLines = splitAuthorsForRis(article.authors);
      authorLines.forEach(author => lines.push(`AU  - ${risSafe(author)}`));

      // T2 statt JO: Zotero liest `T2` je nach Eintragstyp als Zeitschrift,
      // Buch- oder Tagungsbandtitel. `JO` gilt nur fuer Zeitschriften und lief
      // bei jedem Kapitel ins Leere.
      const behaelter = risSafe(article.publicationName);
      if (behaelter) lines.push(`T2  - ${behaelter}`);
      // Zotero reads the proceedings title from C3; T2 is the conference name there.
      if (behaelter && typ.zotero === 'conferencePaper') lines.push(`C3  - ${behaelter}`);

      // Die Gattung, wo der Typ sie nicht traegt — Zoteros RIS-Uebersetzer
      // kennt keinen Preprint, deshalb steht sie hier wenigstens im Klartext.
      if (typ.zotero === 'preprint') lines.push('M3  - Preprint');
      if (typ.zotero === 'thesis')   lines.push('M3  - Dissertation');

      const year = getArticleYear(article);
      if (year) lines.push(`PY  - ${year}`);

      // RIS wants YYYY/MM/DD/; Zotero keeps an ISO date as plain text, others drop it.
      const date = risSafe(article.date).replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$1/$2/$3/').replace(/^(\d{4})-(\d{2})$/, '$1/$2//');
      if (date) lines.push(`DA  - ${date}`);

      const doi = risSafe(article.doi);
      if (doi) {
        lines.push(`DO  - ${doi}`);
        lines.push(`UR  - https://doi.org/${doi}`);
      }

      const abstractText = risSafe(article.abstract);
      if (abstractText) lines.push(`AB  - ${abstractText}`);

      const eid = risSafe(article.eid || article._id);
      if (eid) lines.push(`ID  - ${eid}`);

      if (window.SLRLit && SLRLit.risPlus) lines.push(...SLRLit.risPlus(article));
      lines.push('ER  -');
      return lines.join('\n');
    }).join('\n\n');
  }

  function splitAuthorsForRis(authors) {
    const raw = String(authors || '').trim();
    if (!raw) return [];
    // Same correction as in formatBibAuthors above: the mappers join authors
    // with ', ' AND write each name as "Surname, Initials", so the comma alone
    // cannot tell a separator from part of a name. splitAuthors knows the
    // difference; a plain split produced one AU line per half-name.
    if (raw.includes(';') || raw.includes(',')) return splitAuthors(raw);
    if (/\sand\s/i.test(raw)) {
      return raw.split(/\s+and\s+/i).map(part => part.trim()).filter(Boolean);
    }
    return [raw];
  }

  function risSafe(value) {
    return String(value || '').replace(/\r?\n+/g, ' ').trim();
  }

  function toCsv(articles) {
    const headers = [
      'eid', 'title', 'authors', 'journal', 'date', 'year', 'citedby', 'doi',
      'abstract', 'tag', 'color', 'selected', 'corpus', 'source', 'docType'
    ];
    const rows = articles.map(article => ([
      article.eid || article._id || '',
      article.title || '',
      article.authors || '',
      article.publicationName || '',
      article.date || '',
      getArticleYear(article),
      article.citedby || 0,
      article.doi || '',
      article.abstract || '',
      article.tag || '',
      article.color || '',
      article.selected ? 'true' : 'false',
      article.corpus ? 'true' : 'false',
      article.source || '',
      article.docType || ''
    ]));
    if (window.SLRLit && SLRLit.csvPlus) { headers.push(...SLRLit.csvPlus.kopf); rows.forEach((r, i) => r.push(...SLRLit.csvPlus.werte(articles[i]))); }      // extra columns at the end, the existing ones keep their place
    return [headers, ...rows]
      .map(line => line.map(csvEscape).join(','))
      .join('\n');
  }

  function csvEscape(value) {
    const text = String(value ?? '').replace(/\r?\n/g, ' ').trim();
    if (!/[",\n]/.test(text)) return text;
    return `"${text.replace(/"/g, '""')}"`;
  }

  //  Import: reading .bib / .ris / .csv back in

  // What every parser below produces. The shape is deliberately the same one
  // the search mappers emit (mapPubmedResult and friends in app.js), because
  // from here on an imported record has to be indistinguishable from a
  // searched one — it lands in the same search log, is deduplicated by the
  // same rule, and is screened with the same buttons.
  //
  // Two things are NOT imported, and both are on purpose:
  //   * Tags and screening state. They live in slr_global_tags.json keyed by
  //     id, not in the search log, so re-importing a list into the project it
  //     came from finds its own annotations still attached. Writing them back
  //     from the file would instead overwrite whatever the user has decided
  //     since the export.
  //   * Citation counts as a live value. They are read if present but never
  //     refreshed — a number from a file is as old as the file.
  function parseImportFile(text, filename) {
    const name   = String(filename || '').toLowerCase();
    const body   = String(text || '');
    // Extension first, content sniffing only as a fallback: a file the user
    // renamed is rarer than a format that superficially resembles another.
    let format =
      name.endsWith('.bib')  ? 'bib' :
      name.endsWith('.ris')  ? 'ris' :
      name.endsWith('.csv')  ? 'csv' :
      /^\s*@[a-zA-Z]+\s*\{/.test(body) ? 'bib' :
      /^\s*(TY|A1|AU|T1|TI)\s{2}-\s/m.test(body) ? 'ris' :
      'csv';

    const records =
      format === 'bib' ? parseBib(body) :
      format === 'ris' ? parseRis(body) :
                         parseCsvRecords(body);

    return { format, records: records.filter(r => r.title) };
  }

  // A record needs an id, and it has to be the SAME id next time the same
  // record arrives — otherwise re-importing a file, or importing an exported
  // list back into its own project, silently doubles every entry instead of
  // merging with what is already there.
  //
  // Order of preference: the id the file carries (a round-trip through our own
  // exporter keeps it, so nothing changes), then the DOI (globally unique and
  // stable), then a hash of title and year as a last resort.
  function importId(rec) {
    const given = String(rec.eid || '').trim();
    if (given) return given;
    const doi = String(rec.doi || '').trim().toLowerCase();
    if (doi) return doi;
    const basis = `${String(rec.title || '').toLowerCase().replace(/\s+/g, ' ').trim()}|${rec.year || ''}`;
    let hash = 0;
    for (let i = 0; i < basis.length; i++) hash = (hash * 31 + basis.charCodeAt(i)) >>> 0;
    return `import:${hash.toString(36)}`;
  }

  function toImportedArticle(rec) {
    const year = String(rec.year || '').match(/\b(1\d|20)\d{2}\b/);
    return {
      eid:             importId(rec),
      title:           String(rec.title || '').trim(),
      authors:         String(rec.authors || '').trim(),
      publicationName: String(rec.journal || '').trim(),
      // getArticles reads the year off date.slice(0,4), so a bare year is a
      // valid date here — no fake month and day are invented to fill it out.
      // RIS pads incomplete dates with slashes: "2000///"
      date:            String(rec.date || (year ? year[0] : '')).trim().replace(/\/+$/, ''),
      doi:             String(rec.doi || '').trim(),
      abstract:        String(rec.abstract || '').trim(),
      citedby:         parseInt(rec.citedby, 10) || 0,
      source:          String(rec.source || '').trim() || 'import',
      docType:         String(rec.docType || '').trim(),
    };
  }

  //  BibTeX

  function parseBib(text) {
    const records = [];
    // Entry starts are found by scanning rather than by one big regular
    // expression: field values may contain braces of their own, which no
    // regex can balance.
    const re = /@([a-zA-Z]+)\s*\{/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const open = re.lastIndex - 1;
      const close = matchBrace(text, open);
      if (close < 0) break;
      records.push(parseBibEntry(text.slice(open + 1, close), m[1]));
      re.lastIndex = close;
    }
    return records;
  }

  // Index of the '}' closing the '{' at `from`, or -1. Escaped braces (\{)
  // do not count.
  function matchBrace(text, from) {
    let depth = 0;
    for (let i = from; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\\') { i++; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) return i; }
    }
    return -1;
  }

  function parseBibEntry(inner, entryType) {
    const rec = { docType: entryType === 'article' ? 'article' : entryType };
    // Everything up to the first comma is the citation key, which carries no
    // information we keep — the id comes from the note/DOI instead.
    let i = inner.indexOf(',');
    if (i < 0) return rec;

    while (i < inner.length) {
      const eq = inner.indexOf('=', i);
      if (eq < 0) break;
      const key = inner.slice(i + 1, eq).trim().toLowerCase();
      let j = eq + 1;
      while (j < inner.length && /\s/.test(inner[j])) j++;
      let value = '';
      if (inner[j] === '{') {
        const end = matchBrace(inner, j);
        if (end < 0) break;
        value = inner.slice(j + 1, end);
        i = inner.indexOf(',', end);
      } else if (inner[j] === '"') {
        const end = inner.indexOf('"', j + 1);
        if (end < 0) break;
        value = inner.slice(j + 1, end);
        i = inner.indexOf(',', end);
      } else {
        const end = inner.indexOf(',', j);
        value = inner.slice(j, end < 0 ? inner.length : end);
        i = end;
      }
      assignBibField(rec, key, unescapeBib(value));
      if (i < 0) break;
    }
    return rec;
  }

  function assignBibField(rec, key, value) {
    if (!value) return;
    if (key === 'title')                          rec.title   = value;
    else if (key === 'author')                    rec.authors = bibAuthorsToList(value);
    else if (key === 'journal' || key === 'booktitle') rec.journal = value;
    else if (key === 'year')                      rec.year    = value;
    else if (key === 'doi')                       rec.doi     = value;
    else if (key === 'abstract')                  rec.abstract = value;
    // Our own exporter parks the id in note as "EID: ...". Any other note is
    // not an id and is ignored rather than guessed at.
    else if (key === 'note') {
      const m = value.match(/EID:\s*(\S+)/i);
      if (m) rec.eid = m[1];
    }
  }

  // BibTeX joins authors with " and "; the app stores them separated by "; ",
  // which is also what splitAuthors reads back.
  function bibAuthorsToList(value) {
    return String(value).split(/\s+and\s+/i).map(v => v.trim()).filter(Boolean).join('; ');
  }

  // LaTeX spellings of letters and signs. Zotero writes most characters as they
  // are, publishers' and Google Scholar's files write {\"o} and \textendash.
  const BIB_ACCENTS = { '`': '\u0300', "'": '\u0301', '^': '\u0302', '~': '\u0303', '"': '\u0308', '=': '\u0304', '.': '\u0307',
    c: '\u0327', v: '\u030c', u: '\u0306', H: '\u030b', k: '\u0328', r: '\u030a', d: '\u0323', b: '\u0331' };
  const BIB_SIGNS = { ss: 'ß', o: 'ø', O: 'Ø', l: 'ł', L: 'Ł', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', i: 'ı', j: 'ȷ',
    textbar: '|', textendash: '–', textemdash: '—', textquoteright: '’', textquoteleft: '‘', textquotedblleft: '“', textquotedblright: '”',
    textasciitilde: '~', textasciicircum: '^', textbackslash: '\\', textless: '<', textgreater: '>', ldots: '…', dots: '…', textregistered: '®', texttrademark: '™', textdegree: '°' };
  function decodeLatex(s) {
    if (!s.includes('\\')) return s;
    return s
      .replace(/\\([`'^~"=.])\s*(?:\{\s*(\\?[A-Za-z])\s*\}|(\\?[A-Za-z]))/g, bibAccent)
      .replace(/\\([cvuHkrdb])(?:\s*\{\s*(\\?[A-Za-z])\s*\}|\s+(\\?[A-Za-z])(?![A-Za-z]))/g, bibAccent)
      .replace(/\\([A-Za-z]+)(?:\{\}|\s+|(?![A-Za-z]))/g, (all, name) => Object.prototype.hasOwnProperty.call(BIB_SIGNS, name) ? BIB_SIGNS[name] : all);
  }
  function bibAccent(all, mark, a, b) {
    return ((a || b).replace('\\', '') + BIB_ACCENTS[mark]).normalize('NFC');
  }

  function unescapeBib(value) {
    return decodeLatex(String(value))
      .replace(/[\r\n]+/g, ' ')
      .replace(/\\([&%$#_{}])/g, '$1')
      .replace(/[{}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  //  RIS

  function parseRis(text) {
    const records = [];
    let rec = null;
    let lastKey = null;
    const authors = [];

    const flush = () => {
      if (!rec) return;
      if (authors.length) rec.authors = authors.join('; ');
      records.push(rec);
      rec = null;
      authors.length = 0;
      lastKey = null;
    };

    for (const rawLine of String(text).split(/\r?\n/)) {
      const m = rawLine.match(/^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/);
      if (!m) {
        // A continuation line: RIS wraps long abstracts without repeating the
        // tag. Dropping these truncated every long abstract at the first line.
        if (rec && lastKey && rawLine.trim()) {
          const add = ' ' + rawLine.trim();
          if (lastKey === 'AB') rec.abstract = (rec.abstract || '') + add;
          else if (lastKey === 'TI') rec.title = (rec.title || '') + add;
        }
        continue;
      }
      const [, key, value] = m;
      if (key === 'TY') { flush(); rec = { docType: risTypeToDocType(value.trim()) }; lastKey = key; continue; }
      if (!rec) rec = {};
      const v = value.trim();
      lastKey = key;
      if (key === 'ER') { flush(); continue; }
      if (!v) continue;
      if (key === 'TI' || key === 'T1')                    rec.title = rec.title ? rec.title : v;
      else if (key === 'AU' || key === 'A1')               authors.push(v);
      else if (key === 'JO' || key === 'JF' || key === 'T2') rec.journal = rec.journal || v;
      else if (key === 'PY' || key === 'Y1')               rec.year = rec.year || v;
      else if (key === 'DA')                               rec.date = rec.date || v;
      else if (key === 'DO')                               rec.doi = v;
      else if (key === 'AB' || key === 'N2')               rec.abstract = rec.abstract || v;
      else if (key === 'ID')                               rec.eid = v;
    }
    flush();
    return records;
  }

  function risTypeToDocType(ty) {
    const t = String(ty || '').toUpperCase();
    if (t === 'JOUR') return 'article';
    if (t === 'CONF' || t === 'CPAPER') return 'article';
    if (t === 'CHAP') return 'chapter';
    if (t === 'BOOK') return 'book';
    if (t === 'THES') return 'dissertation';
    if (t === 'RPRT') return 'report';
    if (t === 'DATA') return 'dataset';
    return '';
  }

  //  CSV

  // Full RFC-4180 field scanning, not a split on commas: exported abstracts
  // are quoted and routinely contain commas, and foreign files may even
  // contain newlines inside a quoted field.
  function parseCsvRows(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const src = String(text).replace(/^﻿/, '');

    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"') {
          if (src[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else field += ch;
        continue;
      }
      if (ch === '"')       inQuotes = true;
      else if (ch === ',')  { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (ch !== '\r') field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(cell => String(cell).trim() !== ''));
  }

  // Header aliases so a file exported straight out of Scopus or Web of
  // Science imports without the user having to rename columns first. Our own
  // export headers are the first entry of each list.
  const CSV_ALIASES = {
    eid:      ['eid', 'id', 'accession number', 'ut (unique wos id)'],
    title:    ['title', 'document title', 'article title', 'ti'],
    authors:  ['authors', 'author', 'author full names', 'af', 'au'],
    journal:  ['journal', 'source title', 'publication name', 'so'],
    date:     ['date', 'publication date', 'cover date'],
    year:     ['year', 'publication year', 'py'],
    citedby:  ['citedby', 'cited by', 'times cited', 'citations', 'tc'],
    doi:      ['doi', 'di'],
    abstract: ['abstract', 'ab'],
    source:   ['source', 'database'],
    docType:  ['doctype', 'document type', 'dt', 'type'],
  };

  function parseCsvRecords(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return [];
    const headers = rows[0].map(h => String(h).trim().toLowerCase());

    // Resolve each field once, up front, instead of searching the header row
    // again for every one of possibly thousands of rows.
    const columnOf = {};
    for (const [field, names] of Object.entries(CSV_ALIASES)) {
      const idx = headers.findIndex(h => names.includes(h));
      if (idx >= 0) columnOf[field] = idx;
    }

    return rows.slice(1).map(row => {
      const rec = {};
      for (const [field, idx] of Object.entries(columnOf)) {
        const value = String(row[idx] ?? '').trim();
        if (value) rec[field] = value;
      }
      return rec;
    });
  }

  // Search box of the lists: ";" joins parts that must all apply, " OR " offers
  // alternatives within a part, a leading "-" excludes. A part is matched as it
  // stands (several words = phrase); quotation marks are allowed, not needed.
  function parseListSearch(text) {
    const bare = s => s.trim().replace(/^["“„]+|["”“]+$/g, '').trim().toLowerCase();
    return String(text).split(';').map(p => p.trim()).filter(Boolean).map(p => {
      const not = /^-\s*["“„\p{L}\p{N}]/u.test(p);
      return { not, any: (not ? p.slice(1) : p).split(/\s+OR\s+/).map(bare).filter(Boolean) };
    }).filter(p => p.any.length);
  }

  // The records the open list shows right now; "Fetch" works on exactly these.
  let shownRecords = [];
  function fetchScope() {
    const all = (SLRApp.state.articles || []).length;
    if (!shownRecords.length || shownRecords.length >= all) return undefined;
    return new Set(shownRecords.map(a => a.eid || a._id || a.doi));
  }

  function applyFilter(articles, filter, projectData) {
    let list = articles;

    // Mode
    if (filter.mode === 'selected') list = list.filter(a => a.selected);
    if (filter.mode === 'corpus')   list = list.filter(a => a.corpus);

    // Single query. _runs comes from SLRData.getArticles and holds every run
    // that returned this article — a duplicate found by two searches belongs
    // to both, so this is a membership test and not an equality one.
    if (Number.isInteger(filter.runIndex)) {
      list = list.filter(a => Array.isArray(a._runs) && a._runs.includes(filter.runIndex));
    }

    // Tag (multi-select — an article matches if its tag is any one of the
    // selected tags; empty selection means no tag filtering at all)
    if (Array.isArray(filter.tags) && filter.tags.length > 0) {
      const tagSet = new Set(filter.tags);
      list = list.filter(a => {
        const effective = (a.tag && a.tag !== 'None') ? a.tag : TAG_FILTER_NONE;
        return tagSet.has(effective);
      });
    }

    // Reference library: collection, keyword, with full text, with notes
    if (window.SLRLit) list = SLRLit.filter(list, filter);

    // Year
    const yFrom = parseInt(filter.yearFrom, 10) || 0;
    const yTo   = parseInt(filter.yearTo,   10) || 9999;
    if (yFrom > 0 || yTo < 9999) {
      list = list.filter(a => {
        const y = a.yearNum || 0;
        return y >= yFrom && y <= yTo;
      });
    }

    // Search — scoped to whichever fields are checked in the toolbar's
    // "Fields" multi-select (title/abstract/journal by default, same as the
    // fixed 3-field search this replaced).
    if (filter.search) {
      const terms = parseListSearch(filter.search);
      const fieldKeys = (Array.isArray(filter.searchFields) && filter.searchFields.length)
        ? filter.searchFields : DEFAULT_SEARCH_FIELDS;
      const fieldGetters = SEARCH_FIELD_OPTIONS.filter(f => fieldKeys.includes(f.key)).map(f => f.prop);
      if (terms.length > 0 && fieldGetters.length > 0) {
        list = list.filter(a => {
          const searchableText = fieldGetters.map(getProp => getProp(a) || '').join(' ').toLowerCase();
          return terms.every(t => t.any.some(w => searchableText.includes(w)) !== t.not);
        });
      }
    }

    // Sort
    const s = filter.sort;
    list = list.slice().sort((a, b) => {
      if (s === 'newest') return (b.yearNum || 0) - (a.yearNum || 0);
      if (s === 'oldest') return (a.yearNum || 0) - (b.yearNum || 0);
      if (s === 'cited')  return (b.citedby  || 0) - (a.citedby  || 0);
      if (s === 'title')  return (a.title || '').localeCompare(b.title || '');
      return 0;
    });

    return list;
  }

  // Tag chips-with-counts row, shared by Articles / Selected / Corpus.
  // `activeTags` is an array — multiple chips can be active/pinned at once.
  function buildTagBreakdownHTML(list, projectData, activeTags) {
    const activeSet = new Set(activeTags || []);
    const tagMap = new Map();
    for (const a of list) {
      const label = (a.tag && a.tag !== 'None') ? a.tag : null;
      if (!label) continue;
      if (!tagMap.has(label)) tagMap.set(label, { count: 0, hex: tagColor(projectData, a.color) || '' });
      tagMap.get(label).count++;
    }
    const chips = [...tagMap.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([t, { count: n, hex: hexVal }]) => {
        const active = activeSet.has(t) ? 'active' : '';
        return `<button class="corpus-tag-chip ${active}" data-tag="${esc(t)}"
                        ${hexVal ? `style="--tag-color:${esc(hexVal)}"` : ''}>
                  <span class="tag-dot" ${hexVal ? `style="background:${esc(hexVal)}"` : ''}></span>
                  ${esc(t)}
                  <span class="chip-count">${n}</span>
                </button>`;
      }).join('');

    const untaggedCount = list.filter(a => !a.tag || a.tag === 'None').length;
    const noneChip = untaggedCount > 0
      ? `<button class="corpus-tag-chip ${activeSet.has(TAG_FILTER_NONE) ? 'active' : ''}" data-tag="${TAG_FILTER_NONE}">
           <span class="tag-dot tag-dot-empty"></span>
           None
           <span class="chip-count">${untaggedCount}</span>
         </button>`
      : '';

    return [noneChip, chips].filter(Boolean).join('');
  }

  // "Tag: X" / "Tags: X, Y" summary label shared by the stats row below.
  function formatActiveTagsLabel(tags) {
    if (!tags || !tags.length) return '';
    const names = tags.map(t => t === TAG_FILTER_NONE ? 'None' : t);
    return `<span class="stats-sep">|</span><span>${tags.length > 1 ? 'Tags' : 'Tag'}: ${esc(names.join(', '))}</span>`;
  }

  // The small "Showing N of M" line under the toolbar — identical shape in
  // Articles/Selected/Corpus (no per-view selected/corpus breakdown here;
  // that's already in the green banner above the toolbar).
  function buildListStatsHTML(shownCount, totalCount, totalLabel, filter) {
    return `
      <div class="articles-stats">
        <span>Showing <strong>${shownCount}</strong> of <strong>${totalCount}</strong>${totalLabel ? ' ' + esc(totalLabel) : ''}</span>
        ${formatActiveTagsLabel(filter.tags)}
        ${filter.search ? `<span class="stats-sep">|</span><span>Search: "${esc(filter.search)}"</span>` : ''}
      </div>`;
  }

  // Toolbar markup shared by Articles / Selected / Corpus — same layout in
  // all three:
  //   Row 1 — Filter toggle, then Fetch / Tag / Export (each opens a choice
  //           popup rather than being 7+ separate buttons).
  //   (only while the Filter toggle is on: tag chips)
  //   Row 2 — search box + the "Fields" multi-select (which fields the
  //           search box matches against).
  //   Row 3 — year range + sort, always visible (used to hide behind the
  //           Filter toggle along with the tag chips; now it's its own
  //           permanent row since it's core filtering, not a rarely-needed
  //           extra like the tag breakdown).
  function buildListToolbarHTML(opts) {
    const {
      list, projectData, activeTags, filterVisible,
      searchId, searchValue, searchFields,
      sortId, sortValue,
      yearFromId, yearFromValue, yearToId, yearToValue,
      exportTitle,
    } = opts;

    const breakdown = buildTagBreakdownHTML(list, projectData, activeTags);
    const activeCount = (activeTags || []).length;
    const fields = (Array.isArray(searchFields) && searchFields.length) ? searchFields : DEFAULT_SEARCH_FIELDS;

    const filterCount = activeCount + (yearFromValue ? 1 : 0) + (yearToValue ? 1 : 0);

    return `
      <div class="list-toolbar list-toolbar--compact">
        <div class="list-toolbar-row">
          <div class="search-input-wrap">
            ${SLRIcons.search}
            <input class="search-input" id="${searchId}"
                   type="text" placeholder="Search selected fields (use ; for AND)"
                   title="; = AND · OR between words = either · -word = without"
                   value="${esc(searchValue)}" autocomplete="off">
          </div>
          <button type="button" class="articles-action-btn search-fields-toggle" id="search-fields-toggle"
                  data-fields="${esc(fields.join(','))}" title="Choose which fields the search box matches against">
            ${SLRIcons.rows} Fields (${fields.length})
          </button>
          <select class="filter-select" id="${sortId}" title="Sort order">
            <option value="newest" ${sortValue==='newest'?'selected':''}>Newest first</option>
            <option value="oldest" ${sortValue==='oldest'?'selected':''}>Oldest first</option>
            <option value="cited"  ${sortValue==='cited' ?'selected':''}>Most cited</option>
            <option value="title"  ${sortValue==='title' ?'selected':''}>Title A-Z</option>
          </select>
          <button type="button" class="list-filter-toggle${filterVisible || filterCount ? ' active' : ''}" id="list-filter-toggle"
                  title="${filterVisible ? 'Hide' : 'Show'} year and tag filters" aria-label="Toggle year and tag filters" aria-expanded="${filterVisible ? 'true' : 'false'}">
            ${SLRIcons.filter}
            <span>Filters${filterCount ? ` (${filterCount})` : ''}</span>
          </button>
          <button class="articles-action-btn" id="fetch-menu-btn"
                  title="Fetch missing abstracts, authors, document types, or affiliations">
            ${SLRIcons.refresh}<span class="btn-label"> Fetch</span>
          </button>
          <button class="articles-action-btn" id="tag-menu-btn"
                  title="Automatically tag articles by journal name">
            ${SLRIcons.tag}<span class="btn-label"> Tag</span>
          </button>
          <button class="articles-action-btn" id="export-list-btn"
              title="${esc(exportTitle || 'Download current list as .bib, .ris, or .csv')}">
            ${SLRIcons.download}<span class="btn-label"> Export</span>
          </button>
        </div>

        <div class="list-filter-panel"${filterVisible ? '' : ' hidden'}>
          <div class="list-toolbar-row">
            <span class="list-filter-label">Years</span>
            <div class="filter-year-wrap">
              ${buildYearFieldHTML(yearFromId, yearFromValue, 1900, 'Earliest publication year')}
              <span class="year-dash">–</span>
              ${buildYearFieldHTML(yearToId, yearToValue, new Date().getFullYear(), 'Latest publication year')}
            </div>
          </div>
          ${breakdown ? `<div class="corpus-tag-breakdown">${breakdown}</div>` : ''}
        </div>
      </div>`;
  }

  // Multi-select popup for the "Fields" button — unlike openToolbarPopupMenu
  // (Fetch/Tag/Export), it stays open while the user toggles several
  // checkboxes instead of closing after the first click, and applies each
  // change live via onChange.
  function openSearchFieldsPopup(triggerEl, currentFields, onChange) {
    document.querySelector('.search-fields-popup')?.remove();
    const selected = new Set((currentFields && currentFields.length) ? currentFields : DEFAULT_SEARCH_FIELDS);
    const popup = document.createElement('div');
    popup.className = 'toolbar-popup-menu search-fields-popup';
    popup.innerHTML = SEARCH_FIELD_OPTIONS.map(opt => `
      <label class="settings-category-item search-fields-item">
        <input type="checkbox" value="${esc(opt.key)}" ${selected.has(opt.key) ? 'checked' : ''}>
        <span>${esc(opt.label)}</span>
      </label>`).join('');
    document.body.appendChild(popup);

    const rect = triggerEl.getBoundingClientRect();
    const estimatedH = SEARCH_FIELD_OPTIONS.length * 30 + 10;
    const spaceBelow = window.innerHeight - rect.bottom;
    if (spaceBelow < estimatedH && rect.top > estimatedH) {
      popup.style.top = (rect.top - estimatedH - 4) + 'px';
    } else {
      popup.style.top = (rect.bottom + 4) + 'px';
    }
    popup.style.left = Math.min(rect.left, window.innerWidth - 200) + 'px';

    popup.addEventListener('change', ev => {
      const cb = ev.target.closest('input[type="checkbox"]');
      if (!cb) return;
      if (cb.checked) {
        selected.add(cb.value);
      } else {
        // Never let every field end up unchecked — that would silently
        // match nothing rather than "search nothing in particular".
        if (selected.size <= 1) { cb.checked = true; return; }
        selected.delete(cb.value);
      }
      onChange([...selected]);
    });

    const closeHandler = ev => {
      if (!popup.contains(ev.target) && ev.target !== triggerEl && !triggerEl.contains(ev.target)) {
        popup.remove();
        document.removeEventListener('click', closeHandler, true);
      }
    };
    setTimeout(() => document.addEventListener('click', closeHandler, true), 10);
  }

  // Wires the shared toolbar's controls. `onFilter` receives a state patch
  // for the view's own setXFilter; `onExport` receives no args (the caller
  // closes over the current filtered list); `onTagsChange` receives the full
  // new tags array when a chip is clicked (add/remove one tag).
  function wireListToolbar(container, { onFilter, onExport, onTagsChange, activeTags }) {
    const filterToggle = container.querySelector('#list-filter-toggle');
    if (filterToggle) filterToggle.addEventListener('click', () => SLRApp.toggleTagBreakdown());

    container.querySelectorAll('.corpus-tag-breakdown .corpus-tag-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.tag;
        const current = activeTags || [];
        const next = current.includes(t) ? current.filter(x => x !== t) : [...current, t];
        onTagsChange(next);
      });
    });

    const searchInput = container.querySelector('#list-search');
    if (searchInput) {
      let searchTimer;
      searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => onFilter({ search: searchInput.value }), 220);
      });
    }

    const fieldsToggle = container.querySelector('#search-fields-toggle');
    if (fieldsToggle) {
      fieldsToggle.addEventListener('click', ev => {
        ev.stopPropagation();
        const current = (fieldsToggle.dataset.fields || '').split(',').filter(Boolean);
        openSearchFieldsPopup(fieldsToggle, current, fields => onFilter({ searchFields: fields }));
      });
    }

    const sortSelect = container.querySelector('#list-sort');
    if (sortSelect) sortSelect.addEventListener('change', e => onFilter({ sort: e.target.value }));

    wireYearSteppers(container);
    const yearFrom = container.querySelector('#list-year-from');
    const yearTo   = container.querySelector('#list-year-to');
    if (yearFrom && yearTo) {
      let yearTimer;
      const onYearChange = () => {
        clearTimeout(yearTimer);
        yearTimer = setTimeout(() => onFilter({ yearFrom: yearFrom.value, yearTo: yearTo.value }), 400);
      };
      yearFrom.addEventListener('input', onYearChange);
      yearTo.addEventListener('input', onYearChange);
    }

    const bind = (id, handler) => {
      const el = container.querySelector('#' + id);
      if (el) el.addEventListener('click', handler);
    };
    bind('fetch-menu-btn', ev => { ev.stopPropagation(); openFetchMenu(ev.currentTarget); });
    bind('tag-menu-btn', ev => { ev.stopPropagation(); openTagMenu(ev.currentTarget); });
    bind('export-list-btn', ev => {
      ev.stopPropagation();
      onExport(ev);
    });
  }

  //  History view

  function renderHistory(container, searchLog, projectData, historyState) {
    if (!projectData) {
      container.innerHTML = `<div class="history-view" style="padding:0">${renderNoProjectNotice()}</div>`;
      return;
    }

    const statusFilter = (historyState && historyState.statusFilter) || 'active';
    const sortDir      = (historyState && historyState.sortDir) || 'desc';

    // Every entry is tagged with its true position in the raw (unreversed,
    // newest-first) searchLog array BEFORE any filtering/sorting for display
    // \u2014 that raw index is what every backend mutation (trash/archive/restore/
    // delete) addresses, so it must travel with the entry regardless of the
    // order it ends up rendered in. Mixing this up (using a post-sort
    // display position instead) is exactly what caused queries to delete
    // the wrong entry.
    const tagged = (searchLog || []).map((run, rawIndex) => ({ run, rawIndex }));

    const counts = { active: 0, imported: 0, archived: 0, trashed: 0 };
    for (const { run } of tagged) {
      const s = run.status || 'active';
      if (counts[s] !== undefined) counts[s]++;
    }

    // Raw array is already newest-first (new entries are unshifted in), so
    // "newest first" is just ascending rawIndex order and "oldest first" is
    // descending rawIndex order \u2014 no timestamp parsing needed.
    const filtered = tagged
      .filter(({ run }) => (run.status || 'active') === statusFilter)
      .sort((a, b) => sortDir === 'asc' ? b.rawIndex - a.rawIndex : a.rawIndex - b.rawIndex);

    const tabsHTML = `
      <div class="history-toolbar">
        <div class="hist-tabs" role="tablist">
          <button class="hist-tab${statusFilter === 'active' ? ' active' : ''}" data-tab="active" role="tab" aria-selected="${statusFilter === 'active'}">Active<span class="hist-tab-count">${counts.active}</span></button>
          <button class="hist-tab${statusFilter === 'imported' ? ' active' : ''}" data-tab="imported" role="tab" aria-selected="${statusFilter === 'imported'}">${SLRIcons.upload}Imported<span class="hist-tab-count">${counts.imported}</span></button>
          <button class="hist-tab${statusFilter === 'archived' ? ' active' : ''}" data-tab="archived" role="tab" aria-selected="${statusFilter === 'archived'}">${SLRIcons.archive}Archived<span class="hist-tab-count">${counts.archived}</span></button>
          <button class="hist-tab${statusFilter === 'trashed' ? ' active' : ''}" data-tab="trashed" role="tab" aria-selected="${statusFilter === 'trashed'}">${SLRIcons.trash}Trash<span class="hist-tab-count">${counts.trashed}</span></button>
        </div>
        <div class="history-toolbar-right">
          <button type="button" class="articles-action-btn" id="history-import-btn"
                  title="Read a .bib, .ris or .csv list into this project">
            ${SLRIcons.upload} Import list
          </button>
          <input type="file" id="history-import-input" accept=".bib,.ris,.csv,.txt" hidden>
          <select class="filter-select" id="history-sort" title="Sort by date">
            <option value="desc"${sortDir === 'desc' ? ' selected' : ''}>Newest first</option>
            <option value="asc"${sortDir === 'asc' ? ' selected' : ''}>Oldest first</option>
          </select>
        </div>
      </div>`;

    // Per-tab swipe/action mapping \u2014 left swipe (or the left action button)
    // is always the "more destructive" action, right is always "less
    // destructive / undo", so the gesture stays consistent across tabs.
    let leftAction, rightAction;
    if (statusFilter === 'trashed') {
      leftAction  = { action: 'delete-forever', icon: SLRIcons.trash,   label: 'Delete',  cls: 'danger', title: 'Delete permanently' };
      rightAction = { action: 'restore',        icon: SLRIcons.restore, label: 'Restore', cls: 'accent', title: 'Restore to active' };
    } else if (statusFilter === 'archived') {
      leftAction  = { action: 'trash',   icon: SLRIcons.trash,   label: 'Trash',   cls: 'danger', title: 'Move to trash' };
      rightAction = { action: 'restore', icon: SLRIcons.restore, label: 'Restore', cls: 'accent', title: 'Restore to active' };
    } else if (statusFilter === 'imported') {
      // An imported list can be archived and trashed like any other entry;
      // what it cannot do is become "Active", because that tab means "a search
      // this project ran" and an import is not one.
      leftAction  = { action: 'trash',   icon: SLRIcons.trash,   label: 'Trash',   cls: 'danger', title: 'Move to trash' };
      rightAction = { action: 'archive', icon: SLRIcons.archive, label: 'Archive', cls: 'accent', title: 'Archive this list' };
    } else {
      leftAction  = { action: 'trash',   icon: SLRIcons.trash,   label: 'Trash',   cls: 'danger', title: 'Move to trash' };
      rightAction = { action: 'archive', icon: SLRIcons.archive, label: 'Archive', cls: 'accent', title: 'Archive this query' };
    }

    let bodyHTML;
    if (filtered.length === 0) {
      const emptyMsg = statusFilter === 'active' ? 'No query history found for this project.'
        : statusFilter === 'imported' ? 'Nothing imported yet. Use "Import list" above to read a .bib, .ris or .csv file into this project.'
        : statusFilter === 'archived' ? 'No archived queries.'
        : 'Trash is empty.';
      bodyHTML = `<p style="color:var(--text-faint)">${esc(emptyMsg)}</p>`;
    } else {
      const items = filtered.map(({ run, rawIndex }) => {
        const queryPreview = (run.query || '').replace(/\s+/g, ' ').slice(0, 120);
        const count = run.count || (run.results ? run.results.length : 0);

        // Resolve DB badge from run.view
        const viewKey = (run.view || 'scopus').toLowerCase();
        const dbSourceKey = DB_SOURCE_KEY[viewKey] || 'scopus';
        const dbLabel     = DB_LABELS[viewKey]     || run.view || 'Scopus';
        const dbBadge = `<span class="badge badge-source badge-source-${esc(dbSourceKey)}">${esc(dbLabel)}</span>`;

        const results = Array.isArray(run.results) ? run.results : [];
        const resultsHTML = results.slice(0, 30).map(r => {
          const ann  = projectData.globalTags[r.eid] || {};
          const hex  = tagColor(projectData, ann.color);
          const year = r.date ? r.date.slice(0, 4) : '';
          return `
            <div class="history-result-item">
              <div class="history-result-dot"
                   ${hex ? `style="background:${esc(hex)}"` : ''}></div>
              <div class="history-result-title">${esc(r.title)}</div>
              <div class="history-result-year">${esc(year)}</div>
            </div>`;
        }).join('');

        const moreCount = results.length > 30 ? results.length - 30 : 0;

        // Tag distribution bar
        const tagBar = (() => {
          if (!results.length) return '';
          const colorCounts = {};
          let untagged = 0;
          for (const r of results) {
            const ann = (projectData.globalTags || {})[r.eid] || {};
            if (ann.color && ann.color !== 'None') {
              colorCounts[ann.color] = (colorCounts[ann.color] || 0) + 1;
            } else {
              untagged++;
            }
          }
          const aliases = projectData.tagAliases || {};
          const segs = Object.entries(colorCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([colorKey, n]) => {
              const hex   = tagColor(projectData, colorKey) || '#888';
              const label = aliases[colorKey] || colorKey;
              return `<span class="hist-tag-seg" style="flex:${n};background:${esc(hex)}" title="${esc(label)}: ${n}"></span>`;
            });
          if (untagged > 0) segs.push(`<span class="hist-tag-seg hist-tag-seg-none" style="flex:${untagged}" title="Untagged: ${untagged}"></span>`);
          if (segs.length === 0) return '';
          return `<div class="hist-tag-bar">${segs.join('')}</div>`;
        })();

        // The hover-reveal action buttons are gone. They crowded the card's top
        // right — exactly where the source and result badges belong — and they
        // duplicated two gestures that already exist and work on every input
        // device: swiping the card sideways, and dragging it onto one of the
        // Active / Archived / Trash tabs.

        return `
          <div class="history-item-swipe">
            <div class="hist-swipe-action hist-swipe-reveal-left hist-swipe-${leftAction.cls}" data-action="${leftAction.action}" data-index="${rawIndex}" title="${esc(leftAction.title)}">
              ${leftAction.icon}<span>${esc(leftAction.label)}</span>
            </div>
            <div class="hist-swipe-action hist-swipe-reveal-right hist-swipe-${rightAction.cls}" data-action="${rightAction.action}" data-index="${rawIndex}" title="${esc(rightAction.title)}">
              ${rightAction.icon}<span>${esc(rightAction.label)}</span>
            </div>
            <div class="history-item" id="hist-${rawIndex}" draggable="true" data-index="${rawIndex}" data-imported="${run.imported ? 'true' : 'false'}">
              <div class="history-item-header" data-hist="${rawIndex}">
                <div class="history-item-top">
                  <span class="history-chevron">${SLRIcons.chevronRight}</span>
                  <div class="history-meta">
                    <div class="history-timestamp">${esc(run.timestamp)}</div>
                    <div class="history-query-preview">${esc(queryPreview)}${run.query && run.query.length > 120 ? '\u2026' : ''}</div>
                  </div>
                  <div class="history-badges">
                    ${dbBadge}
                    <span class="history-count">${count} result${count !== 1 ? 's' : ''}</span>
                  </div>
                </div>
                ${tagBar}
              </div>
              <div class="history-query-full">
                <pre>${esc(run.query)}</pre>
                <div class="hist-query-actions">
                  <button class="hist-copy-btn" data-query="${esc(run.query || '')}"
                          title="Copy this query to the clipboard">${SLRIcons.copy}<span>Copy query</span></button>
                  <button class="hist-copy-btn hist-show-articles-btn" data-action="show-articles" data-index="${rawIndex}"
                          title="Open the article list restricted to this query">${SLRIcons.articles}<span>Show these ${count} in Articles</span></button>
                </div>
              </div>
              <div class="history-results-list">
                ${resultsHTML}
                ${moreCount > 0 ? `<div style="padding:8px 16px;font-size:12px;color:var(--text-faint)"> and ${moreCount} more</div>` : ''}
              </div>
            </div>
          </div>`;
      }).join('');
      bodyHTML = `<div class="history-list">${items}</div>`;
    }

    container.innerHTML = `<div class="history-view">${tabsHTML}${bodyHTML}</div>`;

    container.querySelectorAll('.hist-tab').forEach(btn => {
      btn.addEventListener('click', () => SLRApp.setHistoryStatusFilter(btn.dataset.tab));
    });

    // Dragging a query card onto a tab moves it there — the replacement for the
    // hover buttons that used to sit on the card. All three moves are the same
    // operation underneath (setHistoryQueryStatus), so no combination needs a
    // special case; dropping a card on the tab it already lives in is the only
    // no-op.
    const MOVE_BY_TAB = {
      active:   { fn: 'restoreHistoryQuery', label: 'Restore to Active' },
      archived: { fn: 'archiveHistoryQuery', label: 'Archive' },
      trashed:  { fn: 'trashHistoryQuery',   label: 'Move to Trash' },
    };

    let draggedIndex = null;
    let draggedImported = false;

    container.querySelectorAll('.history-item[draggable="true"]').forEach(card => {
      card.addEventListener('dragstart', ev => {
        draggedIndex = parseInt(card.dataset.index, 10);
        draggedImported = card.dataset.imported === 'true';
        card.classList.add('is-dragging');
        // Some browsers refuse to start a drag without transfer data.
        try { ev.dataTransfer.setData('text/plain', String(draggedIndex)); } catch (_) { /* noop */ }
        if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        draggedIndex = null;
        draggedImported = false;
        card.classList.remove('is-dragging');
        container.querySelectorAll('.hist-tab').forEach(t => t.classList.remove('drop-target'));
      });
    });

    container.querySelectorAll('.hist-tab').forEach(tab => {
      const move = MOVE_BY_TAB[tab.dataset.tab];
      // Imported is not a drop target — a search is not an import, and nothing
      // should be able to relabel it as one. The reverse is barred too: an
      // imported list dropped on Active would be restored straight back to
      // Imported, so the tab would light up and then appear to do nothing.
      const usable = () =>
        draggedIndex !== null &&
        move &&
        tab.dataset.tab !== statusFilter &&
        !(draggedImported && tab.dataset.tab === 'active');

      tab.addEventListener('dragover', ev => {
        if (!usable()) return;
        ev.preventDefault();                       // without this, no drop fires
        ev.dataTransfer.dropEffect = 'move';
        tab.classList.add('drop-target');
      });
      tab.addEventListener('dragleave', () => tab.classList.remove('drop-target'));
      tab.addEventListener('drop', ev => {
        if (!usable()) return;
        ev.preventDefault();
        tab.classList.remove('drop-target');
        const idx = draggedIndex;
        draggedIndex = null;
        draggedImported = false;
        // No confirm() here on purpose: dropping is already a deliberate,
        // two-step gesture, and every move is reversible from the target tab.
        if (typeof SLRApp[move.fn] === 'function') SLRApp[move.fn](idx);
      });
    });
    const sortSel = container.querySelector('#history-sort');
    if (sortSel) sortSel.addEventListener('change', e => SLRApp.setHistorySortDir(e.target.value));

    // The file input stays hidden and is driven by the visible button: a bare
    // <input type="file"> cannot be styled to match the rest of the toolbar,
    // and its value has to be cleared afterwards or picking the same file
    // twice in a row fires no change event at all.
    const importBtn   = container.querySelector('#history-import-btn');
    const importInput = container.querySelector('#history-import-input');
    if (importBtn && importInput) {
      importBtn.addEventListener('click', () => importInput.click());
      importInput.addEventListener('change', () => {
        const file = importInput.files && importInput.files[0];
        importInput.value = '';
        if (file) SLRApp.importQueryFile(file);
      });
    }

    if (filtered.length === 0) return;

    const HISTORY_CONFIRM = {
      trash:            { title: 'Move to Trash?', message: 'You can restore the query from the Trash tab later.', confirmLabel: 'Move to Trash', run: i => SLRApp.trashHistoryQuery(i) },
      archive:          { title: 'Archive this query?', message: 'You can find it later in the Archived tab.', confirmLabel: 'Archive', run: i => SLRApp.archiveHistoryQuery(i) },
      restore:          { title: 'Restore to Active?', message: 'The query and its results count as active again.', confirmLabel: 'Restore', run: i => SLRApp.restoreHistoryQuery(i) },
      'delete-forever': { title: 'Delete permanently?', message: 'The query and its saved results are removed.\nThis cannot be undone.', confirmLabel: 'Delete permanently', danger: true, run: i => SLRApp.permanentlyDeleteHistoryQuery(i) },
    };
    const runHistoryAction = (action, idx) => {
      const def = HISTORY_CONFIRM[action];
      if (!def) return Promise.resolve(false);
      return confirmDialog(def).then(ok => { if (ok) def.run(idx); return ok; });
    };

    container.querySelector('.history-list').addEventListener('click', e => {
      const swipeAction = e.target.closest('.hist-swipe-action');
      if (swipeAction) {
        e.stopPropagation();
        const idx = parseInt(swipeAction.dataset.index, 10);
        const card = swipeAction.closest('.history-item-swipe').querySelector('.history-item');
        runHistoryAction(swipeAction.dataset.action, idx).then(ok => {
          if (!ok) {
            card.style.transition = 'transform .2s ease';
            card.style.transform = '';
          }
        });
        return;
      }

      const showBtn = e.target.closest('[data-action="show-articles"]');
      if (showBtn) {
        e.stopPropagation();
        SLRApp.showArticlesForQuery(parseInt(showBtn.dataset.index, 10));
        return;
      }

      const copyBtn = e.target.closest('.hist-copy-btn');
      if (copyBtn) {
        e.stopPropagation();
        const q = copyBtn.dataset.query;
        if (navigator.clipboard) navigator.clipboard.writeText(q);
        const prev = copyBtn.innerHTML;
        copyBtn.innerHTML = SLRIcons.check;
        setTimeout(() => { copyBtn.innerHTML = prev; }, 1200);
        return;
      }

      const header = e.target.closest('.history-item-header');
      if (!header) return;
      const swipeEl = header.closest('.history-item-swipe');
      if (swipeEl && swipeEl.dataset.suppressClick === '1') {
        delete swipeEl.dataset.suppressClick;
        return;
      }
      const item = header.closest('.history-item');
      item.classList.toggle('expanded');
    });

    // Touch swipe: left reveals leftAction, right reveals rightAction.
    // Mouse/pen keep the desktop hover-reveal buttons above instead \u2014
    // dragging the header with a mouse would fight with click-to-expand.
    const REVEAL = 96, THRESHOLD = 56;
    container.querySelectorAll('.history-item-swipe').forEach(swipeEl => {
      const card = swipeEl.querySelector('.history-item');
      const header = swipeEl.querySelector('.history-item-header');
      let startX = null, startY = 0, baseX = 0, dx = 0, dragging = false, openDir = 0;

      const setX = (x, animate) => {
        card.style.transition = animate ? 'transform .2s ease' : 'none';
        card.style.transform = x ? `translateX(${x}px)` : '';
      };

      header.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch') return;
        startX = e.clientX;
        startY = e.clientY;
        dragging = false;
        baseX = openDir === -1 ? -REVEAL : openDir === 1 ? REVEAL : 0;
      });

      header.addEventListener('pointermove', e => {
        if (e.pointerType !== 'touch' || startX === null) return;
        const rawDx = e.clientX - startX;
        if (!dragging) {
          if (Math.abs(rawDx) < 8 || Math.abs(rawDx) < Math.abs(e.clientY - startY)) return;
          dragging = true;
          try { header.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        }
        dx = Math.max(-REVEAL, Math.min(REVEAL, baseX + rawDx));
        setX(dx, false);
        e.preventDefault();
      });

      const finish = () => {
        if (dragging) {
          if (dx <= -THRESHOLD) { setX(-REVEAL, true); openDir = -1; }
          else if (dx >= THRESHOLD) { setX(REVEAL, true); openDir = 1; }
          else { setX(0, true); openDir = 0; }
          swipeEl.dataset.suppressClick = '1';
        } else if (openDir !== 0 && startX !== null) {
          setX(0, true);
          openDir = 0;
          swipeEl.dataset.suppressClick = '1';
        }
        startX = null;
        dragging = false;
      };

      header.addEventListener('pointerup', finish);
      header.addEventListener('pointercancel', finish);
    });
  }

  //  Loading state

  function renderLoading(container, message) {
    container.innerHTML = `
      <div class="loading-spinner">
        <svg class="spinner-ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle class="spinner-ring-track" cx="22" cy="22" r="18"></circle>
          <circle class="spinner-ring-arc" cx="22" cy="22" r="18"></circle>
        </svg>
        <span>${esc(message || 'Loading...')}</span>
      </div>`;
  }

  function renderError(container, message) {
    container.innerHTML = `
      <div class="error-notice">
        ${SLRIcons.warning}
        <span>${esc(message)}</span>
      </div>`;
  }

  //  Corpus view 

  /**
   * Dedicated Corpus view  shows only corpus=true articles.
   * Has its own search/sort/tag filter but no mode tabs.
   */
  function renderCorpus(container, articles, filter, projectData) {
    const corpusArticles = articles.filter(a => a.corpus);
    const stats          = SLRData.getStats(corpusArticles);

    const filtered = shownRecords = applyFilter(corpusArticles, Object.assign({}, filter, { mode: 'corpus' }), projectData);
    const renderLimit = filter.renderLimit || 200;
    const visible = filtered.slice(0, renderLimit);
    const hasMore = visible.length < filtered.length;
    const listHTML = !projectData
      ? renderNoProjectNotice()
      : filtered.length === 0
      ? `<div class="article-list-empty">${SLRIcons.corpus}<p>No corpus articles match the current filters.</p></div>`
      : visible.map(a => articleItemHTML(a, projectData, buildCitationNetworkIndex(articles))).join('');

    container.innerHTML = `
      <div class="articles-view">

        
        ${buildResultsTabsHTML('corpus', articles)}

        <div class="list-header-collapsible"><div class="list-header-collapsible-inner">

        ${buildListToolbarHTML({
          list: corpusArticles, projectData, activeTags: filter.tags,
          filterVisible: !!SLRApp.state.tagBreakdownVisible,
          searchId: 'list-search', searchValue: filter.search, searchFields: filter.searchFields,
          sortId: 'list-sort', sortValue: filter.sort,
          yearFromId: 'list-year-from', yearFromValue: filter.yearFrom,
          yearToId: 'list-year-to', yearToValue: filter.yearTo,
          exportTitle: 'Download current list as .bib, .ris, or .csv',
        })}

        ${buildListStatsHTML(filtered.length, stats.corpus, 'corpus articles', filter)}
        </div></div>

        <div class="article-list" id="corpus-list">
          ${listHTML}
        </div>
      </div>`;

    wireListToolbar(container, {
      onFilter: patch => SLRApp.setCorpusFilter(patch),
      onTagsChange: tags => SLRApp.setCorpusFilter({ tags }),
      onExport: () => {
        const exportBtn = container.querySelector('#export-list-btn');
        openExportMenu(exportBtn, filtered, 'corpus');
      },
      activeTags: filter.tags,
    });

    container.querySelector('#corpus-list').addEventListener('click', e => {
      const item = e.target.closest('.article-item');
      if (!item || e.target.tagName === 'A') return;
      if (e.target.closest('[data-action]')) return;
      if (e.target.closest('.article-id-copy')) return;
      item.classList.toggle('expanded');
    });
    wireArticleActions(container.querySelector('#corpus-list'), projectData);
    if (window.SLRAuswahl) SLRAuswahl.liste(container, filtered, 'corpus');
    restoreKbdFocus(container.querySelector('#corpus-list'));
    wireInfiniteScroll(container.querySelector('#corpus-list'), hasMore, () => SLRApp.bumpCorpusRenderLimit());
  }

  //  Selected view 

  function renderSelected(container, articles, filter, projectData) {
    const selectedArticles = articles.filter(a => a.selected);
    const stats = SLRData.getStats(selectedArticles);

    const filtered = shownRecords = applyFilter(selectedArticles, Object.assign({}, filter, { mode: 'selected' }), projectData);
    const renderLimit = filter.renderLimit || 200;
    const visible = filtered.slice(0, renderLimit);
    const hasMore = visible.length < filtered.length;
    const listHTML = !projectData
      ? renderNoProjectNotice()
      : filtered.length === 0
      ? `<div class="article-list-empty">${SLRIcons.selected}<p>No selected articles match the current filters.</p></div>`
      : visible.map(a => articleItemHTML(a, projectData, buildCitationNetworkIndex(articles))).join('');

    container.innerHTML = `
      <div class="articles-view">
        
        ${buildResultsTabsHTML('selected', articles)}

        <div class="list-header-collapsible"><div class="list-header-collapsible-inner">

        ${buildListToolbarHTML({
          list: selectedArticles, projectData, activeTags: filter.tags,
          filterVisible: !!SLRApp.state.tagBreakdownVisible,
          searchId: 'list-search', searchValue: filter.search, searchFields: filter.searchFields,
          sortId: 'list-sort', sortValue: filter.sort,
          yearFromId: 'list-year-from', yearFromValue: filter.yearFrom,
          yearToId: 'list-year-to', yearToValue: filter.yearTo,
          exportTitle: 'Download current list as .bib, .ris, or .csv',
        })}

        ${buildListStatsHTML(filtered.length, selectedArticles.length, 'selected articles', filter)}
        </div></div>

        <div class="article-list" id="selected-list">${listHTML}</div>
      </div>`;

    wireListToolbar(container, {
      onFilter: patch => SLRApp.setSelectedFilter(patch),
      onTagsChange: tags => SLRApp.setSelectedFilter({ tags }),
      onExport: () => {
        const exportBtn = container.querySelector('#export-list-btn');
        openExportMenu(exportBtn, filtered, 'selected');
      },
      activeTags: filter.tags,
    });

    container.querySelector('#selected-list').addEventListener('click', e => {
      const item = e.target.closest('.article-item');
      if (!item || e.target.tagName === 'A') return;
      if (e.target.closest('[data-action]')) return;
      if (e.target.closest('.article-id-copy')) return;
      item.classList.toggle('expanded');
    });
    wireArticleActions(container.querySelector('#selected-list'), projectData);
    if (window.SLRAuswahl) SLRAuswahl.liste(container, filtered, 'selected');
    restoreKbdFocus(container.querySelector('#selected-list'));
    wireInfiniteScroll(container.querySelector('#selected-list'), hasMore, () => SLRApp.bumpSelectedRenderLimit());
  }

  //  Visualizations view 

  // ── Chart export: one drawing pass, two output formats ─────────────────────
  //
  // Native Canvas 2D — no foreignObject, so no tainted canvas. The SVG variant
  // reuses the exact same drawing code through a recording surface (see
  // svgZeichenflaeche below) rather than re-implementing every chart a second
  // time.

  // Canvas-Flaeche: reicht den echten Kontext durch und kann als Einziges
  // wirklich rastern.
  function canvasZeichenflaeche(W, H, SCALE) {
    const canvas = document.createElement('canvas');
    canvas.width  = Math.ceil(W * SCALE);
    canvas.height = Math.ceil(H * SCALE);
    const ctx = canvas.getContext('2d');
    ctx.scale(SCALE, SCALE);
    if (!ctx.roundRect) ctx.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
    return {
      ctx,
      endung: 'png',
      // Die Vorlage wird gerastert: Ein Bild ist alles, was eine Canvas von
      // einer SVG aufnehmen kann.
      zeichneSvgQuelle(xml, x, y, w, h) {
        const uri = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(xml)));
        return new Promise((res, rej) => {
          const img = new Image();
          img.onload  = () => { ctx.drawImage(img, x, y, w, h); res(); };
          img.onerror = () => rej(new Error('SVG render failed'));
          img.src = uri;
        });
      },
      blob() {
        return new Promise((resolve, reject) => {
          canvas.toBlob(b => b ? resolve(b) : reject(new Error('Canvas export failed')), 'image/png');
        });
      },
    };
  }

  // SVG-Flaeche: nimmt dieselben Aufrufe entgegen und schreibt Knoten.
  //
  // Zwei Stellen verdienen eine Erklaerung. Erstens die Textbreite: SVG kennt
  // kein maxWidth, und der Export uebergibt eines (die Beschriftungsspalte der
  // Balken). Gemessen wird deshalb auf einer echten, unsichtbaren Canvas mit
  // derselben Schrift; nur wenn der Text wirklich zu breit ist, wird er ueber
  // textLength gestaucht — sonst stuende jede kurze Beschriftung unnoetig
  // verzerrt da. Zweitens der Pfad: Besteht er aus genau einem Rechteck, wird
  // ein <rect> geschrieben statt eines <path>, weil das die Datei lesbar haelt
  // und abgerundete Ecken ohne Bogenrechnung erlaubt.
  function svgZeichenflaeche(W, H, hintergrund) {
    const teile = [];
    const messer = document.createElement('canvas').getContext('2d');
    const stapel = [];
    let pfad = [];

    const z = n => Math.round((Number(n) || 0) * 100) / 100;
    const esc = t => String(t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    const schriftTeile = (f) => {
      const m = /^\s*(?:(\d{3})\s+)?(\d+(?:\.\d+)?)px\s+(.+)$/.exec(String(f || ''));
      return m ? { gewicht: m[1] || '400', groesse: m[2], familie: m[3] }
               : { gewicht: '400', groesse: '12', familie: 'sans-serif' };
    };

    const strichAttr = (o) => {
      let a = ` stroke="${esc(o.strokeStyle)}" stroke-width="${z(o.lineWidth)}"`;
      if (o.dash && o.dash.length) a += ` stroke-dasharray="${o.dash.map(z).join(' ')}"`;
      return a;
    };

    const pfadSchreiben = (o, gefuellt) => {
      if (!pfad.length) return;
      const farbe = gefuellt ? ` fill="${esc(o.fillStyle)}"` : ' fill="none"';
      const strich = gefuellt ? '' : strichAttr(o);
      if (pfad.length === 1 && pfad[0].k === 'rect') {
        const r = pfad[0];
        teile.push(`<rect x="${z(r.x)}" y="${z(r.y)}" width="${z(r.w)}" height="${z(r.h)}"`
          + (r.r ? ` rx="${z(r.r)}"` : '') + farbe + strich + '/>');
        return;
      }
      const d = pfad.map(p => p.k === 'rect'
        ? `M${z(p.x)} ${z(p.y)}H${z(p.x + p.w)}V${z(p.y + p.h)}H${z(p.x)}Z`
        : (p.k === 'm' ? `M${z(p.x)} ${z(p.y)}` : `L${z(p.x)} ${z(p.y)}`)).join(' ');
      teile.push(`<path d="${d}"${farbe}${strich}/>`);
    };

    const flaeche = {
      endung: 'svg',
      ctx: null,
      zeichneSvgQuelle(xml, x, y, w, h) {
        // Verschachtelte SVG statt Rasterbild: Die Laendergrenzen und die
        // Ringsegmente bleiben Vektor, und genau darum geht es hier.
        teile.push(`<g transform="translate(${z(x)},${z(y)})">${xml}</g>`);
        return Promise.resolve();
      },
      blob() {
        const kopf = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"`
          + ` width="${z(W)}" height="${z(H)}" viewBox="0 0 ${z(W)} ${z(H)}">`;
        const text = kopf + teile.join('') + '</svg>';
        return Promise.resolve(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
      },
    };

    flaeche.ctx = {
      fillStyle: hintergrund || '#000', strokeStyle: '#000', lineWidth: 1,
      font: '400 12px sans-serif', textAlign: 'left', dash: null,

      scale() { /* Die SVG traegt ihre Groesse im viewBox, nicht in der Matrix. */ },
      save() { stapel.push({ fillStyle: this.fillStyle, strokeStyle: this.strokeStyle,
                             lineWidth: this.lineWidth, font: this.font,
                             textAlign: this.textAlign, dash: this.dash }); },
      restore() { const o = stapel.pop(); if (o) Object.assign(this, o); },
      setLineDash(a) { this.dash = a && a.length ? a : null; },

      beginPath() { pfad = []; },
      moveTo(x, y) { pfad.push({ k: 'm', x, y }); },
      lineTo(x, y) { pfad.push({ k: 'l', x, y }); },
      rect(x, y, w, h) { pfad.push({ k: 'rect', x, y, w, h, r: 0 }); },
      roundRect(x, y, w, h, r) { pfad.push({ k: 'rect', x, y, w, h, r: Array.isArray(r) ? r[0] : (r || 0) }); },
      fill() { pfadSchreiben(this, true); },
      stroke() { pfadSchreiben(this, false); },

      fillRect(x, y, w, h) {
        teile.push(`<rect x="${z(x)}" y="${z(y)}" width="${z(w)}" height="${z(h)}" fill="${esc(this.fillStyle)}"/>`);
      },

      measureText(t) { messer.font = this.font; return messer.measureText(String(t)); },

      fillText(t, x, y, maxWidth) {
        const txt = String(t == null ? '' : t);
        if (!txt.trim()) return;
        const f = schriftTeile(this.font);
        const anker = this.textAlign === 'center' ? 'middle'
                    : this.textAlign === 'right'  ? 'end' : 'start';
        let laenge = '';
        if (maxWidth) {
          messer.font = this.font;
          if (messer.measureText(txt).width > maxWidth) {
            laenge = ` textLength="${z(maxWidth)}" lengthAdjust="spacingAndGlyphs"`;
          }
        }
        teile.push(`<text x="${z(x)}" y="${z(y)}" font-family="${esc(f.familie)}"`
          + ` font-size="${f.groesse}" font-weight="${f.gewicht}" fill="${esc(this.fillStyle)}"`
          + ` text-anchor="${anker}"${laenge}>${esc(txt)}</text>`);
      },
    };

    return flaeche;
  }

  async function exportViz(chartEl, title, chartType, format) {
    const gv  = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const bgC = gv('--bg') || '#0d1117', txtC = gv('--text') || '#e6edf3',
          mutC = gv('--text-muted') || '#8b949e', sfC = gv('--surface-2') || '#21262d',
          bdC  = gv('--border') || '#30363d';
    const FONT = 'system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    const SCALE = 2, PAD = 44, HDR = 52;
    const cr = chartEl.getBoundingClientRect();
    const cW = Math.max(cr.width, 820), cH = Math.max(cr.height, 420);
    const W = cW + PAD * 2, H = cH + HDR + PAD * 2;
    const flaeche = format === 'svg' ? svgZeichenflaeche(W, H, bgC) : canvasZeichenflaeche(W, H, SCALE);
    const ctx = flaeche.ctx;
    ctx.fillStyle = bgC; ctx.fillRect(0, 0, W, H);
    ctx.font = `600 15px ${FONT}`; ctx.fillStyle = txtC;
    ctx.fillText(title, PAD, PAD);
    ctx.font = `400 11px ${FONT}`; ctx.fillStyle = mutC;
    ctx.fillText(`SLR Harvester Web \u00b7 ${new Date().toLocaleDateString()}`, PAD, PAD + 20);
    const ox = PAD, oy = PAD + HDR;
    const resolveVarStr = s => s.replace(/var\(\s*([^,)]+)(?:,\s*([^)]*))?\s*\)/g,
      (_, k, fb) => gv(k.trim()) || fb || '#888');

    if (chartType === 'doughnut') {
      const svgEl = chartEl.querySelector('svg.viz-doughnut-svg');
      if (svgEl) {
        const sr = svgEl.getBoundingClientRect();
        const sw = Math.ceil(sr.width || 340), sh = Math.ceil(sr.height || 340);
        const origEls   = [svgEl, ...svgEl.querySelectorAll('*')];
        const compFills = origEls.map(el => getComputedStyle(el).fill);
        const clone     = svgEl.cloneNode(true);
        clone.setAttribute('width', sw); clone.setAttribute('height', sh);
        const cloneEls  = [clone, ...clone.querySelectorAll('*')];
        origEls.forEach((orig, i) => {
          const cl = cloneEls[i]; if (!cl) return;
          cl.removeAttribute('class');
          ['fill', 'stroke'].forEach(attr => {
            const v = orig.getAttribute(attr);
            if (v !== null) cl.setAttribute(attr, v.includes('var(') ? resolveVarStr(v) : v);
          });
          if (!orig.getAttribute('fill') && (orig.tagName === 'text' || orig.tagName === 'tspan')) {
            const cf = compFills[i];
            cl.setAttribute('fill', (cf && cf !== 'rgb(0, 0, 0)') ? cf : txtC);
          }
        });
        await flaeche.zeichneSvgQuelle(new XMLSerializer().serializeToString(clone), ox, oy, sw, sh);
        let ly = oy + 8; const lx = ox + sw + 24;
        chartEl.querySelectorAll('.viz-legend-item').forEach(item => {
          const dot = item.querySelector('.viz-legend-dot');
          const lbl = item.querySelector('.viz-legend-label');
          const cnt = item.querySelector('.viz-legend-count');
          if (!dot || !lbl) return;
          ctx.fillStyle = getComputedStyle(dot).backgroundColor;
          ctx.beginPath(); ctx.roundRect(lx, ly, 10, 10, 2); ctx.fill();
          ctx.font = `400 12px ${FONT}`; ctx.fillStyle = txtC;
          ctx.fillText((lbl.textContent || '').trim(), lx + 14, ly + 10);
          if (cnt) { ctx.font = `600 12px ${FONT}`; ctx.fillText((cnt.textContent || '').trim(), lx + 200, ly + 10); }
          ly += 20;
        });
      }
    } else if (chartType === 'world') {
      const svgEl = chartEl.querySelector('svg.viz-world-svg');
      if (svgEl) {
        const sr = svgEl.getBoundingClientRect();
        const sw = Math.ceil(sr.width || 1000), sh = Math.ceil(sr.height || 520);
        const clone = svgEl.cloneNode(true);
        clone.setAttribute('width', sw);
        clone.setAttribute('height', sh);
        await flaeche.zeichneSvgQuelle(new XMLSerializer().serializeToString(clone), ox, oy, sw, sh);
        // The frame moved out of the SVG and onto .viz-world-stage (so that
        // zooming cannot carry it away), which means the serialised SVG no
        // longer brings one along. Draw it here instead, same radius and
        // colour, so the exported map keeps the edge the screen shows.
        ctx.save();
        ctx.strokeStyle = bdC;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(ox, oy, sw, sh, 18); ctx.stroke();
        ctx.restore();
        let ly = oy + 8;
        const lx = ox + sw + 24;
        chartEl.querySelectorAll('.viz-world-legend-item').forEach(item => {
          const dot = item.querySelector('.viz-legend-dot');
          const lbl = item.querySelector('.viz-legend-label');
          const cnt = item.querySelector('.viz-legend-count');
          if (!dot || !lbl) return;
          ctx.fillStyle = getComputedStyle(dot).backgroundColor;
          ctx.beginPath(); ctx.roundRect(lx, ly, 10, 10, 2); ctx.fill();
          ctx.font = `400 12px ${FONT}`; ctx.fillStyle = txtC;
          ctx.fillText((lbl.textContent || '').trim(), lx + 14, ly + 10);
          if (cnt) { ctx.font = `600 12px ${FONT}`; ctx.fillText((cnt.textContent || '').trim(), lx + 200, ly + 10); }
          ly += 20;
        });
      }
    } else if (chartType === 'network') {
      const svgEl = chartEl.querySelector('svg.viz-network-svg');
      if (svgEl) {
        const sr = svgEl.getBoundingClientRect();
        const sw = Math.ceil(sr.width || 900), sh = Math.ceil(sr.height || 500);
        const clone = svgEl.cloneNode(true);
        clone.setAttribute('width', sw); clone.setAttribute('height', sh);
        clone.querySelectorAll('*').forEach(el => {
          el.removeAttribute('class'); el.removeAttribute('style');
          ['fill', 'stroke'].forEach(attr => {
            const v = el.getAttribute(attr);
            if (v !== null && v.includes('var(')) el.setAttribute(attr, resolveVarStr(v));
          });
        });
        await flaeche.zeichneSvgQuelle(new XMLSerializer().serializeToString(clone), ox, oy, sw, sh);
      }
    } else if (chartType === 'bars') {
      const lblW = Math.floor(cW * 0.28), barW = cW - lblW - 72;
      let y = oy;
      chartEl.querySelectorAll('.viz-bar-row').forEach(row => {
        const lE = row.querySelector('.viz-bar-label'), fE = row.querySelector('.viz-bar-fill'),
              cE = row.querySelector('.viz-bar-count');
        if (!lE || !fE) return;
        ctx.font = `400 12px ${FONT}`; ctx.fillStyle = txtC;
        ctx.fillText((lE.textContent || '').trim(), ox, y + 16, lblW - 6);
        ctx.fillStyle = sfC; ctx.beginPath(); ctx.roundRect(ox + lblW, y + 6, barW, 18, 3); ctx.fill();
        const pct = parseFloat(fE.style.width) || 0;
        if (pct > 0) {
          ctx.fillStyle = getComputedStyle(fE).backgroundColor;
          ctx.beginPath(); ctx.roundRect(ox + lblW, y + 6, barW * pct / 100, 18, 3); ctx.fill();
        }
        if (cE) { ctx.font = `600 11px ${FONT}`; ctx.fillStyle = mutC; ctx.fillText((cE.textContent || '').trim(), ox + lblW + barW + 6, y + 16); }
        y += 36;
      });
    } else if (chartType === 'year') {
      // The chart is now three parallel rows (counts / bars-area / year
      // labels) instead of one .viz-col-item per column, so the per-column
      // elements are gathered by matching index across each row rather than
      // queried from within a single grouping element.
      const barWraps = [...chartEl.querySelectorAll('.viz-col-bar-wrap')];
      const labelEls = [...chartEl.querySelectorAll('.viz-col-label')];
      const countEls = [...chartEl.querySelectorAll('.viz-col-count')];
      const chartH = cH - 56, cw2 = barWraps.length ? Math.min(50, Math.floor((cW - 8) / barWraps.length)) : 40;

      const gridLines = [...chartEl.querySelectorAll('.viz-year-grid-line')];
      if (gridLines.length) {
        ctx.save();
        ctx.strokeStyle = bdC;
        ctx.setLineDash([3, 3]);
        gridLines.forEach(line => {
          const bottomPct = parseFloat(line.style.bottom) || 0;
          const y = oy + chartH - (chartH * bottomPct / 100);
          ctx.beginPath(); ctx.moveTo(ox, y); ctx.lineTo(ox + cW, y); ctx.stroke();
        });
        ctx.restore();
      }

      let x = ox; ctx.textAlign = 'center';
      barWraps.forEach((wrap, i) => {
        const bEl = wrap.querySelector('.viz-col-bar');
        const lEl = labelEls[i], kEl = countEls[i];
        if (!bEl || !lEl) return;
        const barH = chartH * (parseFloat(bEl.style.height) || 0) / 100;
        const barTop = oy + (chartH - barH);
        const segs  = [...bEl.querySelectorAll('.viz-col-seg')];
        const total = segs.reduce((s, sg) => s + (parseFloat(sg.style.flex) || 1), 0) || 1;
        let segY = barTop;
        segs.forEach(sg => {
          const flex = parseFloat(sg.style.flex) || 1;
          ctx.fillStyle = getComputedStyle(sg).backgroundColor;
          ctx.fillRect(x + 2, segY, cw2 - 4, barH * flex / total);
          segY += barH * flex / total;
        });
        ctx.font = `400 9px ${FONT}`; ctx.fillStyle = mutC;
        ctx.fillText((lEl.textContent || '').trim(), x + cw2 / 2, oy + chartH + 14);
        if (kEl && barH > 0) { ctx.font = `600 9px ${FONT}`; ctx.fillStyle = txtC; ctx.fillText((kEl.textContent || '').trim(), x + cw2 / 2, barTop - 3); }
        x += cw2;
      });
      let lx2 = ox, ly2 = oy + chartH + 28; ctx.textAlign = 'left';
      chartEl.querySelectorAll('.viz-year-legend-item').forEach(item => {
        const d2 = item.querySelector('.viz-legend-dot'), l2 = item.querySelector('.viz-legend-label');
        if (!d2 || !l2) return;
        ctx.fillStyle = getComputedStyle(d2).backgroundColor;
        ctx.beginPath(); ctx.roundRect(lx2, ly2, 8, 8, 2); ctx.fill();
        ctx.font = `400 10px ${FONT}`; ctx.fillStyle = txtC;
        const t2 = (l2.textContent || '').trim();
        ctx.fillText(t2, lx2 + 11, ly2 + 8);
        lx2 += ctx.measureText(t2).width + 24;
        if (lx2 > ox + cW - 80) { lx2 = ox; ly2 += 15; }
      });
    } else if (chartType === 'prisma') {
      const steps = chartEl.querySelector('.prisma-steps'), boxW = Math.min(480, cW - 160);
      let y = oy + 4;
      if (steps) {
        [...steps.children].forEach(child => {
          if (child.classList.contains('prisma-box')) {
            // The computed colour of the bar: the box itself may carry var(--viz-accent), which no other program resolves
            const bar2 = child.querySelector('.prisma-pbar-fill');
            const bc2  = (bar2 && getComputedStyle(bar2).backgroundColor) || '#64A8FF';
            const pct2 = parseFloat(child.querySelector('.prisma-pbar-fill')?.style.width || '100');
            ctx.fillStyle = sfC; ctx.strokeStyle = bdC; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.roundRect(ox, y, boxW, 62, 4); ctx.fill(); ctx.stroke();
            ctx.fillStyle = bc2; ctx.fillRect(ox, y, 4, 62);
            ctx.font = `700 9px ${FONT}`; ctx.fillStyle = mutC;
            ctx.fillText((child.querySelector('.prisma-box-stage')?.textContent || '').toUpperCase(), ox + 12, y + 12);
            const nE = child.querySelector('.prisma-box-n'), dE = child.querySelector('.prisma-box-desc'),
                  mE = child.querySelector('.prisma-box-meta');
            if (nE) { ctx.font = `700 22px ${FONT}`; ctx.fillStyle = txtC; ctx.fillText(nE.textContent || '', ox + 12, y + 42); }
            if (dE) { ctx.font = `400 11px ${FONT}`; ctx.fillStyle = txtC; ctx.fillText((dE.textContent || '').trim(), ox + 85, y + 28); }
            if (mE) { ctx.font = `400 10px ${FONT}`; ctx.fillStyle = mutC; ctx.fillText((mE.textContent || '').trim(), ox + 85, y + 46); }
            ctx.fillStyle = bdC; ctx.fillRect(ox, y + 58, boxW, 4);
            ctx.fillStyle = bc2; ctx.fillRect(ox, y + 58, boxW * pct2 / 100, 4);
            y += 70;
          } else if (child.classList.contains('prisma-step-connector')) {
            ctx.strokeStyle = bdC; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(ox + boxW / 2, y); ctx.lineTo(ox + boxW / 2, y + 24); ctx.stroke();
            ctx.fillStyle = bdC;
            ctx.beginPath(); ctx.moveTo(ox + boxW / 2 - 5, y + 20); ctx.lineTo(ox + boxW / 2 + 5, y + 20); ctx.lineTo(ox + boxW / 2, y + 28); ctx.fill();
            const nX = child.querySelector('.prisma-excl-n'), lX = child.querySelector('.prisma-excl-label');
            if (nX) {
              const exX = ox + boxW + 18, exY = y + 4, exW = Math.min(190, cW - boxW - 30);
              ctx.fillStyle = sfC; ctx.strokeStyle = bdC; ctx.lineWidth = 1;
              ctx.setLineDash([3, 2]); ctx.beginPath(); ctx.roundRect(exX, exY, exW, 36, 4); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
              ctx.beginPath(); ctx.moveTo(ox + boxW, y + 16); ctx.lineTo(exX, exY + 18); ctx.stroke();
              ctx.font = `700 14px ${FONT}`; ctx.fillStyle = mutC; ctx.fillText(nX.textContent || '', exX + 8, exY + 18);
              if (lX) { ctx.font = `400 9px ${FONT}`; ctx.fillText((lX.textContent || '').trim(), exX + 8, exY + 30); }
            }
            y += 38;
          }
        });
      }
    }

    const blob = await flaeche.blob();
    const a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u;
    a.download = `slr-viz-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
      + `-${new Date().toISOString().slice(0, 10)}.${flaeche.endung}`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1000);
  }

  // Wer im eigenen Bestand am haeufigsten zitiert wird.
  //
  // Braucht keine Abfrage: referencedWorks liegt in jedem OpenAlex-Treffer,
  // und die Autor:innen der zitierten Arbeit stehen ebenfalls schon da.
  // Gezaehlt wird je zitierender Arbeit einmal pro Autor:in — wer eine Arbeit
  // zu fuenft geschrieben hat, bekommt fuenfmal eine Zitation gutgeschrieben,
  // wie in der Bibliometrie ueblich (whole counting).
  function buildInCorpusAuthorRanking(subset) {
    const nachId = new Map();          // openalex:W… -> Artikel
    for (const a of subset) {
      const id = String(a.eid || a._id || '');
      if (id.startsWith('openalex:')) nachId.set(id.slice(9), a);
    }

    const zaehler = new Map();         // Name -> { count, works:Set }
    for (const zitierend of subset) {
      const refs = refsVon(zitierend);
      for (const ref of refs) {
        const zitiert = nachId.get(ref);
        if (!zitiert) continue;                       // Referenz zeigt nach draussen
        if (zitiert === zitierend) continue;          // Selbstverweis im Datensatz
        for (const name of splitAuthors(zitiert.authors)) {
          const e = zaehler.get(name) || { count: 0, works: new Set() };
          e.count += 1;
          e.works.add(zitiert.eid || zitiert._id);
          zaehler.set(name, e);
        }
      }
    }

    return [...zaehler.entries()]
      .map(([name, e]) => ({ name, count: e.count, works: e.works.size }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  // ── Citation network of a whole selection (Litmaps-style) ─────────────────
  // Nodes are the articles of the selection that are linked to another article of
  // the same selection; a link means "the reference list of A contains B"
  // (refsVon: OpenAlex records only, lists fetched on demand). Everything is
  // computed from the articles it is given, so deleting query runs or changing
  // the selection changes the picture at once; nothing is remembered here.
  function buildProjectNetwork(subset) {
    const byId = new Map();
    let openalex = 0;
    for (const a of subset) {
      const id = String(a.eid || a._id || '');
      if (id.startsWith('openalex:')) { byId.set(id.slice(9), a); openalex++; }
    }
    const edges = [], seen = new Set();
    const inDeg = new Map(), outDeg = new Map(), used = new Map();
    let withRefs = 0;
    for (const a of subset) {
      const refs = refsVon(a);
      if (!refs.length) continue;
      withRefs++;
      const from = a.eid || a._id;
      for (const r of refs) {
        const t = byId.get(r);
        if (!t || t === a) continue;
        const to = t.eid || t._id;
        const key = from + '>' + to;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push([from, to]);
        outDeg.set(from, (outDeg.get(from) || 0) + 1);
        inDeg.set(to, (inDeg.get(to) || 0) + 1);
        used.set(from, a); used.set(to, t);
      }
    }
    const nodes = [...used.entries()].map(([id, a]) => ({ id, a, inDeg: inDeg.get(id) || 0, outDeg: outDeg.get(id) || 0 }));
    return { nodes, edges, total: subset.length, openalex, withRefs };
  }

  // x = publication year, y = how often the work is cited (log scale), size = how
  // often other articles of the selection cite it; overlaps are pushed apart.
  function layoutProjectNetwork(nodes, W, H) {
    const yearOf = a => a.yearNum || (a.date ? parseInt(String(a.date).slice(0, 4), 10) : 0) || 0;
    const years = nodes.map(n => yearOf(n.a)).filter(Boolean).sort((p, q) => p - q);
    const median = years.length ? years[Math.floor(years.length / 2)] : new Date().getFullYear();
    const minY = years.length ? years[0] : median, maxY = years.length ? years[years.length - 1] : median;
    const span = Math.max(1, maxY - minY);
    const L = 56, R = 28, T = 24, B = 44;
    const maxLog = Math.max(1, ...nodes.map(n => Math.log10((n.a.citedby || 0) + 1)));
    for (const n of nodes) {
      n.r = Math.min(16, 4 + 2.2 * Math.sqrt(n.inDeg));
      const yr = yearOf(n.a) || median;
      n.x = L + ((yr - minY) / span) * (W - L - R);
      n.y = H - B - (Math.log10((n.a.citedby || 0) + 1) / maxLog) * (H - T - B);
    }
    for (let it = 0; it < 90; it++) {
      let moved = false;
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const p = nodes[i], q = nodes[j];
          let dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          const min = p.r + q.r + 2;
          if (d >= min) continue;
          if (d < 0.01) { dx = (i % 2 ? 1 : -1) * 0.5; dy = 0.5; d = Math.hypot(dx, dy); }
          const push = (min - d) / 2 / d;
          p.x -= dx * push; p.y -= dy * push; q.x += dx * push; q.y += dy * push;
          moved = true;
        }
      }
      for (const n of nodes) { n.x = Math.max(L - 8, Math.min(W - R + 8, n.x)); n.y = Math.max(T, Math.min(H - B, n.y)); }
      if (!moved) break;
    }
    return { minY, maxY, L, R, T, B };
  }

  function renderVisualizations(container, articles, projectData) {
    if (!projectData) {
      container.innerHTML = `<div class="viz-view" style="padding:0">${renderNoProjectNotice()}</div>`;
      return;
    }
    if (!articles || articles.length === 0) {
      container.innerHTML = `<div class="viz-view"><p style="color:var(--text-faint);padding:20px">No articles in this project yet.</p></div>`;
      return;
    }
    const stats = SLRData.getStats(articles);

    // Which category (or categories — an article can carry several
    // affiliation countries) an article belongs to under a given grouping
    // dimension. Shared by every chart type below and by the year chart's
    // per-year stacking, so "group by X" means the same thing everywhere.
    const NONE_LABELS = { tag: 'None', doctype: 'Unknown Type', country: 'No Country Data' };
    const getArticleCategories = (a, groupBy) => {
      if (groupBy === 'doctype') {
        const key = normalizeDocTypeKey(a.docType, a.source);
        return key ? [{ key, label: formatDocTypeLabel(key), hex: hueColor(key) }] : [];
      }
      if (groupBy === 'country') {
        return getAffiliationCountries(a).map(c => ({ key: c.code, label: c.name, hex: hueColor(c.code) }));
      }
      const hasNamedTag = a.tag && a.tag !== 'None';
      return hasNamedTag ? [{ key: a.tag, label: a.tag, hex: tagColor(projectData, a.color) || '#888' }] : [];
    };

    // Build category data from articles (label -> { count, hex }) for the
    // doughnut/bars charts. An article missing the chosen dimension (no
    // tag, no doc type, no country data) falls into a "None"/"Unknown"
    // bucket, same as the old tag-only behavior.
    const computeGroupedData = (subset, groupBy, includeNone = true) => {
      const labelMap = new Map();
      for (const a of subset) {
        const cats = getArticleCategories(a, groupBy);
        if (cats.length === 0) {
          if (!includeNone) continue;
          if (!labelMap.has(TAG_FILTER_NONE)) labelMap.set(TAG_FILTER_NONE, { label: NONE_LABELS[groupBy] || 'None', hex: 'var(--surface-3)', count: 0 });
          labelMap.get(TAG_FILTER_NONE).count++;
          continue;
        }
        for (const c of cats) {
          if (!labelMap.has(c.key)) labelMap.set(c.key, { label: c.label, hex: c.hex, count: 0 });
          labelMap.get(c.key).count++;
        }
      }
      const bars = [...labelMap.entries()]
        .map(([key, { label, hex, count }]) => ({ name: label, key, hex, count }))
        .sort((a, b) => b.count - a.count);
      return { total: subset.length, bars };
    };

    const getSubset = (mode) =>
      mode === 'selected' ? articles.filter(a => a.selected)
    : mode === 'corpus'   ? articles.filter(a => a.corpus)
    : articles;

    // Height is user-resizable (drag handle below each chart) and persisted
    // per chart type — but the *first-paint* default (before a user has ever
    // dragged that particular chart) is shared across bars/doughnut/year and
    // depends on the viewport's current orientation, so a fresh project shows
    // a taller chart in portrait (more vertical room) than in landscape,
    // without ever locking the chart to a viewport-height clamp() (that used
    // to make charts towering in portrait and squashed in landscape).
    const CHART_HEIGHT_MIN = 160, CHART_HEIGHT_MAX = 700;
    // One standard size for every chart. The bars chart at its default track
    // height is the reference: compact enough that a whole chart fits on
    // screen without scrolling, on a laptop as well as on a phone. Doughnut,
    // year bars, world map and PRISMA now start from the same figure instead
    // of each having grown its own default (320/440 before, which pushed the
    // legend below the fold on smaller screens). Portrait still gets more,
    // because there is more vertical room there.
    // Wo der Ziehgriff eines Diagramms per Voreinstellung steht, ausgedrueckt
    // als Anteil seines eigenen Ziehbereichs. EIN Wert fuer alle Diagramme
    // ausser PRISMA: Die Bereiche sind verschieden (Hoehen 160-700 Pixel,
    // Balkenstaerke 14-44 Pixel), die Stellung des Griffs darin ist es nicht
    // mehr. Vorher hatten die Hoehendiagramme im Hochformat 340 (33 %),
    // waehrend die Balken bei 20 (20 %) blieben — derselbe Griff stand je
    // nach Diagramm woanders.
    const VIZ_HANDLE_FRACTION = 0.20;
    const VIZ_HANDLE_FRACTION_PORTRAIT = 0.33;
    const vizHandleFraction = () => {
      const portrait = typeof window.matchMedia === 'function' && window.matchMedia('(orientation: portrait)').matches;
      return portrait ? VIZ_HANDLE_FRACTION_PORTRAIT : VIZ_HANDLE_FRACTION;
    };
    const vizDefaultFor = (min, max) => Math.round(min + (max - min) * vizHandleFraction());
    const getDefaultChartHeight = () => vizDefaultFor(CHART_HEIGHT_MIN, CHART_HEIGHT_MAX);
    const getChartHeight = (storageKey) => {
      const saved = parseInt(localStorage.getItem(storageKey), 10);
      return (Number.isFinite(saved) && saved >= CHART_HEIGHT_MIN && saved <= CHART_HEIGHT_MAX) ? saved : getDefaultChartHeight();
    };

    // Unlike the other charts, dragging the bars chart's handle doesn't
    // resize a container to clip/scroll within — there's no graphic to
    // clip, "resize" here means each row's own track thickness, and the
    // list just takes up however much total height that produces. Own
    // (much smaller) range and storage key since the value means something
    // completely different from a container height.
    const BAR_TRACK_MIN = 14, BAR_TRACK_MAX = 44;
    const getBarTrackHeight = () => {
      const saved = parseInt(localStorage.getItem('slr-bars-row-height'), 10);
      return (Number.isFinite(saved) && saved >= BAR_TRACK_MIN && saved <= BAR_TRACK_MAX)
        ? saved
        : vizDefaultFor(BAR_TRACK_MIN, BAR_TRACK_MAX);
    };

      const renderBars = (mode, groupBy, includeNone) => {
      const { total, bars } = computeGroupedData(getSubset(mode), groupBy, includeNone);
      if (bars.length === 0) return `<div class="viz-empty-bars">No data in this selection.</div>`;
      const maxCount = bars[0].count;
      const rowsHTML = bars.map(d => {
        const pct    = total > 0 ? (d.count / total * 100).toFixed(1) : '0.0';
        const barPct = maxCount > 0 ? (d.count / maxCount * 100).toFixed(1) : '0';
        return `
          <div class="viz-bar-row">
            <div class="viz-bar-label" title="${esc(d.name)}">${groupBy === 'country' ? SLRFlag(d.key) : ''}${esc(d.name)}</div>
            <div class="viz-bar-track">
              <div class="viz-bar-fill" style="width:${barPct}%;background:${esc(d.hex)}"></div>
            </div>
            <div class="viz-bar-count"><strong>${d.count}</strong> <span class="viz-bar-pct">${pct}%</span></div>
          </div>`;
      }).join('');
      // The label column is only ever as wide as the longest label actually
      // showing (capped for pathological cases) — it used to be a flat
      // 260px regardless of content, which on a chart of short labels wasted
      // several cm of width that the bars themselves could have used.
      const maxLabelLen = bars.reduce((m, d) => Math.max(m, d.name.length), 4);
      const labelWidthCh = Math.min(maxLabelLen, 40);
      const trackH = getBarTrackHeight();
      return `
        <div class="viz-resizable-chart-block">
          <div class="viz-bars-scroll" id="viz-bars-area" style="--bar-label-w:${labelWidthCh}ch;--bar-track-h:${trackH}px">${rowsHTML}</div>
          <div class="viz-col-resize-handle" id="viz-bars-resize-handle"
               title="Drag to resize bar thickness" role="separator" aria-orientation="horizontal">
            <span class="viz-col-resize-grip"></span>
          </div>
        </div>`;
    };

      const renderDoughnut = (mode, groupBy, showLegend, includeNone) => {
      const { bars: rawBars } = computeGroupedData(getSubset(mode), groupBy, includeNone);
      if (rawBars.length === 0) return `<div class="viz-empty-bars">No data in this selection.</div>`;
      // Sort by hue so visually similar colours are adjacent in the ring
      const hexHue = hex => {
        const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255;
        const max = Math.max(r,g,b), min = Math.min(r,g,b), d = max-min;
        if (d === 0) return 0;
        let h = max===r ? ((g-b)/d+6)%6 : max===g ? (b-r)/d+2 : (r-g)/d+4;
        return h * 60;
      };
      const bars = [...rawBars].sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count; // largest first
        // tiebreaker: group similar hues together
        const ha = a.hex.length === 7 ? hexHue(a.hex) : 0;
        const hb = b.hex.length === 7 ? hexHue(b.hex) : 0;
        return ha - hb;
      });
      const sum  = bars.reduce((s, d) => s + d.count, 0);
      const r = 130, cx = 170, cy = 170;
      const circ = 2 * Math.PI * r;
      let cumulative = 0;
      const segments = bars.map((d, i) => {
        const arc = (d.count / sum) * circ;
        const dashOffset = -cumulative;
        cumulative += arc;
        return `<circle class="viz-seg" data-idx="${i}" cx="${cx}" cy="${cy}" r="${r}"
          fill="none" stroke="${esc(d.hex)}" stroke-width="58"
          stroke-dasharray="${arc.toFixed(3)} ${circ.toFixed(3)}"
          stroke-dashoffset="${dashOffset.toFixed(3)}"
          pointer-events="all" style="cursor:pointer"
          transform="rotate(-90 ${cx} ${cy})"/>`;
      }).join('');
      const legend = bars.map((d, i) => {
        const pct = sum > 0 ? (d.count / sum * 100).toFixed(1) : '0';
        return `<div class="viz-legend-item" data-idx="${i}" style="cursor:pointer">
          <span class="viz-legend-dot" style="background:${esc(d.hex)}"></span>
          ${groupBy === 'country' ? SLRFlag(d.key) : ''}
          <span class="viz-legend-label" title="${esc(d.name)}">${esc(d.name)}</span>
          <span class="viz-legend-count">${d.count}</span>
          <span class="viz-bar-pct">${pct}%</span>
        </div>`;
      }).join('');
        const centerSub = groupBy === 'doctype' ? 'typed' : groupBy === 'country' ? 'assignments' : 'tagged';
        const chartHeight = getChartHeight('slr-doughnut-chart-height');
        // The legend lives outside the resizable area (like the year
        // chart's .viz-year-legend below its own resize block) — the
        // height handle only ever resizes the graphic itself, never the
        // legend, which is only ever toggled by the Hide Legend button.
        // The svg itself scales to fill the resized height (see
        // .viz-doughnut-svg's height:100% in style.css) instead of staying
        // a fixed size and getting clipped/scrolled within a shorter box.
        return `
        <div class="viz-resizable-chart-block">
          <div class="viz-doughnut-scroll" id="viz-doughnut-area" style="height:${chartHeight}px">
            <svg class="viz-doughnut-svg" viewBox="0 0 340 340" aria-hidden="true">
              <circle cx="${cx}" cy="${cy}" r="${r}" fill="none"
                      stroke="var(--surface-2)" stroke-width="58"/>
              ${segments}
              <text x="${cx}" y="${cy - 12}" text-anchor="middle"
                    class="viz-doughnut-num">${sum}</text>
              <text x="${cx}" y="${cy + 20}" text-anchor="middle"
                    class="viz-doughnut-sub">${esc(centerSub)}</text>
            </svg>
          </div>
          <div class="viz-col-resize-handle" id="viz-doughnut-resize-handle"
               title="Drag to resize chart" role="separator" aria-orientation="horizontal">
            <span class="viz-col-resize-grip"></span>
          </div>
        </div>
        ${showLegend ? `<div class="viz-legend viz-doughnut-legend">${legend}</div>` : ''}`;
    };

    //  Year distribution (stacked by the selected grouping dimension)
    const computeYearData = (subset, groupBy, includeNone = true) => {
      const yearMap = new Map(); // year -> Map<key, {count, hex, label}>
      for (const a of subset) {
        const yr = a.yearNum;
        if (!yr || yr < 1900 || yr > 2100) continue;
        if (!yearMap.has(yr)) yearMap.set(yr, new Map());
        const tm = yearMap.get(yr);
        const cats = getArticleCategories(a, groupBy);
        if (cats.length === 0) {
          if (!includeNone) continue;
          if (!tm.has(TAG_FILTER_NONE)) tm.set(TAG_FILTER_NONE, { count: 0, hex: 'var(--surface-3)', label: NONE_LABELS[groupBy] || 'None' });
          tm.get(TAG_FILTER_NONE).count++;
          continue;
        }
        for (const c of cats) {
          if (!tm.has(c.key)) tm.set(c.key, { count: 0, hex: c.hex, label: c.label });
          tm.get(c.key).count++;
        }
      }
      const years = [...yearMap.entries()].sort((a, b) => a[0] - b[0]);
      const maxTotal = years.reduce((m, [, tm]) => {
        const t = [...tm.values()].reduce((s, v) => s + v.count, 0);
        return Math.max(m, t);
      }, 0);
      return { years, maxTotal };
    };

      // Nice round tick values for the year chart's count-axis grid (e.g.
      // 0/10/20/30/40/50 for a max around 47) — same "nice numbers" approach
      // any charting library uses, so the grid always lands on round marks
      // instead of splitting the raw max into awkward fractions. The top
      // tick must never land below `max` (that used to happen — e.g. max=47
      // stopped at 40, not 50 — which let the tallest bar's height% exceed
      // 100 and poke up over the count label above it); rounding the top
      // tick up to the next whole step guarantees it's always >= max.
      const niceTicks = (maxValue, targetCount = 5) => {
        const max = Math.max(1, maxValue);
        const rawStep = max / targetCount;
        const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
        const norm = rawStep / mag;
        const niceNorm = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
        const step = Math.max(1, Math.round(niceNorm * mag));
        const top = Math.ceil(max / step) * step;
        const ticks = [];
        for (let v = 0; v <= top + step * 0.001; v += step) ticks.push(v);
        return ticks;
      };

      const renderYearBars = (mode, groupBy, showLegend, includeNone) => {
      const { years, maxTotal } = computeYearData(getSubset(mode), groupBy, includeNone);
      if (years.length === 0) return `<div class="viz-empty-bars">No year data available.</div>`;

      // Build unique tag list ordered by total count (for legend)
      const tagTotals = new Map();
      for (const [, tagMap] of years) {
        for (const [key, v] of tagMap.entries()) {
          if (!tagTotals.has(key)) tagTotals.set(key, { label: v.label, hex: v.hex, total: 0 });
          tagTotals.get(key).total += v.count;
        }
      }
      const namedTags    = [...tagTotals.entries()].filter(([k]) => k !== '__none__').sort((a, b) => b[1].total - a[1].total);
      const noneMeta = tagTotals.get('__none__');
      const allTagEntries = noneMeta ? [...namedTags, ['__none__', noneMeta]] : namedTags;

      const ticks    = niceTicks(maxTotal);
      const topValue = ticks[ticks.length - 1];
      const gridHTML = ticks.map(t => `
        <div class="viz-year-grid-line" style="bottom:${(t / topValue * 100).toFixed(2)}%">
          <span class="viz-year-grid-label">${t}</span>
        </div>`).join('') + `<div class="viz-year-axis" aria-hidden="true">${ticks.map(t => `<span style="bottom:${(t / topValue * 100).toFixed(2)}%">${t}</span>`).join('')}</div>`;

      const counts = years.map(([, tagMap]) => {
        const total = [...tagMap.values()].reduce((s, v) => s + v.count, 0);
        return `<div class="viz-col-count">${total}</div>`;
      }).join('');

      const bars = years.map(([, tagMap]) => {
        const total = [...tagMap.values()].reduce((s, v) => s + v.count, 0);
        // Clamped defensively — niceTicks already guarantees topValue >= max,
        // but the tallest bar must never be able to poke up past the top
        // grid line/over the count label above it regardless.
        const heightPct = topValue > 0 ? Math.min(100, total / topValue * 100).toFixed(1) : '0';
        const tagged   = [...tagMap.entries()].filter(([k]) => k !== '__none__').sort((a, b) => b[1].count - a[1].count);
        const none     = tagMap.get('__none__');
        const allSegs  = none ? [...tagged, ['__none__', none]] : tagged;
        const segs = allSegs.map(([key, v]) => {
          return `<div class="viz-col-seg" data-tag-key="${esc(key)}" style="flex:${v.count};background:${v.hex}" title="${esc(v.label)}: ${v.count}"></div>`;
        }).join('');
        return `<div class="viz-col-bar-wrap"><div class="viz-col-bar" style="height:${heightPct}%">${segs}</div></div>`;
      }).join('');

      const labels = years.map(([yr]) => `<div class="viz-col-label">${yr}</div>`).join('');

      const legendHTML = allTagEntries.map(([key, { label, hex }]) =>
        `<div class="viz-year-legend-item viz-legend-item" data-tag-key="${esc(key)}">
          <span class="viz-legend-dot" style="background:${esc(hex)}"></span>
          ${groupBy === 'country' ? SLRFlag(key) : ''}
          <span class="viz-legend-label">${esc(label)}</span>
        </div>`
      ).join('');

      const chartHeight = getChartHeight('slr-year-chart-height');

      return `
        <div class="viz-resizable-chart-block">
          <div class="viz-col-chart-wrap${showLegend ? '' : ' legend-hidden'}">
            <div class="viz-col-chart">
              <div class="viz-col-counts">${counts}</div>
              <div class="viz-col-bars-area" id="viz-year-bars-area" style="height:${chartHeight}px">
                <div class="viz-year-grid">${gridHTML}</div>
                ${bars}
              </div>
              <div class="viz-col-years">${labels}</div>
            </div>
          </div>
          <div class="viz-col-resize-handle" id="viz-year-resize-handle"
               title="Drag to resize chart height" role="separator" aria-orientation="horizontal">
            <span class="viz-col-resize-grip"></span>
          </div>
        </div>
        ${showLegend && legendHTML ? `<div class="viz-year-legend">${legendHTML}</div>` : ''}`;
    };

    const renderPrisma = () => {
      const history    = liveRuns(projectData.searchLog);
      const nQueries   = history.length;
      const nRaw       = history.reduce((s, e) => s + (Array.isArray(e.results) ? e.results.length : (e.count || 0)), 0);
      if (nQueries === 0 || nRaw === 0) {
        return `<div class="viz-empty-bars">No search history yet. Run queries first to see the PRISMA screening flow.</div>`;
      }
      const nDedup  = articles.length;
      const nDups   = Math.max(0, nRaw - nDedup);
      const nExcl   = Math.max(0, nDedup - stats.selected);
      const nDrop   = Math.max(0, stats.selected - stats.corpus);
      // relative: each step's percentage and bar width vs its direct predecessor
      const relPct  = (n, of) => of > 0 ? (n / of * 100).toFixed(1) : '0.0';

      const mkBox = (stageKey, stage, n, desc, meta, color, bw) => `
        <div class="prisma-box prisma-box-clickable" data-prisma-stage="${esc(stageKey)}" style="border-left-color:${color}" tabindex="0" role="button" aria-label="View ${esc(stage)} records">
          <div class="prisma-box-stage">${esc(stage)}</div>
          <div class="prisma-box-body">
            <span class="prisma-box-n">${n.toLocaleString()}</span>
            <div class="prisma-box-text">
              <span class="prisma-box-desc">${esc(desc)}</span>
              <span class="prisma-box-meta">${esc(meta)}</span>
            </div>
          </div>
          <div class="prisma-pbar"><div class="prisma-pbar-fill" style="width:${bw}%;background:${color}"></div></div>
        </div>`;

      const mkConn = (exclKey, n, label, reason) => `
        <div class="prisma-step-connector prisma-step-connector-clickable" data-prisma-excl="${esc(exclKey)}" tabindex="0" role="button" aria-label="View ${esc(label)}">
          <div class="prisma-sc-vline"></div>
          <div class="prisma-sc-right">
            <div class="prisma-sc-excl">
              <span class="prisma-excl-n">${n.toLocaleString()}</span>
              <div class="prisma-excl-text">
                <span class="prisma-excl-label">${esc(label)}</span>
                <span class="prisma-excl-reason">${esc(reason)}</span>
              </div>
            </div>
          </div>
        </div>`;

      // Per-source breakdown for the Identification stage \u2014 e.g. "1 query on
      // Scopus, 2 on OpenAlex" \u2014 computed from the same searchLog runs that
      // feed nRaw/nQueries above, so it always agrees with those numbers.
      const sourceStats = new Map();
      for (const run of history) {
        const viewKey = (run.view || 'scopus').toLowerCase();
        const key   = DB_SOURCE_KEY[viewKey] || 'scopus';
        const label = DB_LABELS[viewKey] || run.view || 'Scopus';
        const records = Array.isArray(run.results) ? run.results.length : (run.count || 0);
        if (!sourceStats.has(key)) sourceStats.set(key, { label, queries: 0, records: 0 });
        const s = sourceStats.get(key);
        s.queries++;
        s.records += records;
      }
      // Rendered as its own row of small cards feeding into the Identification
      // box below \u2014 same .prisma-box look as the main stages, just narrower \u2014
      // instead of the old badge-chip row that used to sit under that box.
      const sourceBoxesHTML = [...sourceStats.entries()].map(([key, s]) => {
        const color = DB_COLORS[key] || '#888';
        return `
        <div class="prisma-box prisma-box-source prisma-box-clickable prisma-source-chip" data-source-key="${esc(key)}" style="border-left-color:${color}" tabindex="0" role="button" aria-label="View ${esc(s.label)} queries">
          <div class="prisma-box-stage">${esc(s.label)}</div>
          <div class="prisma-box-body">
            <span class="prisma-box-n">${s.records.toLocaleString()}</span>
            <div class="prisma-box-text">
              <span class="prisma-box-desc">Record${s.records === 1 ? '' : 's'} identified</span>
              <span class="prisma-box-meta">${s.queries} quer${s.queries === 1 ? 'y' : 'ies'}</span>
            </div>
          </div>
          <div class="prisma-pbar"><div class="prisma-pbar-fill" style="width:${relPct(s.records, nRaw)}%;background:${color}"></div></div>
        </div>`;
      }).join('');

      return `
        <div class="prisma-wrap">
          <div class="prisma-steps">
            ${sourceBoxesHTML ? `<div class="prisma-sources-row">${sourceBoxesHTML}</div><div class="prisma-sources-connector"></div>` : ''}
            ${mkBox('identification', 'Identification', nRaw,
              'Records identified from database searches',
              `${nQueries} search quer${nQueries===1?'y':'ies'} \u00b7 starting point`,
              'var(--viz-accent, #64A8FF)', 100)}
            ${mkConn('duplicates', nDups,  'Records removed before screening', 'Duplicates removed (same EID or DOI across queries)')}
            ${mkBox('screening', 'Screening', nDedup,
              'Records screened after deduplication',
              `${relPct(nDedup, nRaw)}% of identified \u00b7 ${nDedup.toLocaleString()} unique articles`,
              'var(--viz-accent, #7BD3D3)', +relPct(nDedup, nRaw))}
            ${mkConn('screening-excluded', nExcl, 'Records excluded', 'Not marked as selected in title / abstract screening')}
            ${mkBox('eligibility', 'Eligibility', stats.selected,
              'Records assessed for eligibility',
              `${relPct(stats.selected, nDedup)}% of screening \u00b7 selected for full-text review`,
              'var(--viz-accent, #81C995)', +relPct(stats.selected, nDedup))}
            ${mkConn('eligibility-excluded', nDrop, 'Records excluded', 'Selected but not included in corpus after full-text review')}
            ${mkBox('included', 'Included', stats.corpus,
              'Studies included in review corpus',
              `${relPct(stats.corpus, stats.selected)}% of eligibility \u00b7 final corpus`,
              'var(--viz-accent, #00aa55)', +relPct(stats.corpus, stats.selected))}
          </div>
          <p class="prisma-hint">Click a stage to jump to its records, or an exclusion step to see what was removed. Drag the handle below to show less/more detail.</p>
        </div>
        <div class="viz-col-resize-handle" id="viz-prisma-resize-handle"
             title="Drag to show more or less detail" role="separator" aria-orientation="horizontal">
          <span class="viz-col-resize-grip"></span>
        </div>`;
    };

    const nQueries  = liveRuns(projectData.searchLog).length;

    container.innerHTML = `
      <div class="viz-view">

        <div class="viz-section">
          <div class="viz-section-controls">
            <div class="viz-controls-row viz-controls-row--top">
              <div class="viz-controls-left">
                <select class="filter-select viz-chart-select" id="viz-chart-select" title="Chart type">
                  <option value="doughnut">Tag Distribution — Doughnut</option>
                  <option value="bars">Tag Distribution — Bars</option>
                  <option value="year">Year Distribution</option>
                  <option value="world">World Map</option>
                  <option value="authors">Cited Authors</option>
                  <option value="network">Citation Network</option>
                  <option value="prisma">Screening Flow (PRISMA)</option>
                </select>
                <select class="filter-select viz-groupby-select" id="viz-groupby-select" title="Group by">
                  <option value="tag">Group by Tag</option>
                  <option value="doctype">Group by Document Type</option>
                  <option value="country">Group by Country</option>
                </select>
                <select class="filter-select viz-palette-select" id="viz-palette-select" title="Chart colours">
                  <option value="default">Colours &mdash; Theme</option>
                  <option value="blue">Colours &mdash; Blue</option>
                  <option value="red">Colours &mdash; Red</option>
                  <option value="amber">Colours &mdash; Amber</option>
                  <option value="violet">Colours &mdash; Violet</option>
                  <option value="grey">Colours &mdash; Grey (print)</option>
                </select>
              </div>
              <div class="viz-controls-right">
                <div class="viz-mode-tabs">
                  <button class="viz-mode-tab active" data-mode="all">All&nbsp;(${stats.total})</button>
                  <button class="viz-mode-tab" data-mode="selected">Selected&nbsp;(${stats.selected})</button>
                  <button class="viz-mode-tab" data-mode="corpus">Corpus&nbsp;(${stats.corpus})</button>
                </div>
                <button class="viz-legend-toggle" id="viz-none-toggle"><span class="viz-toggle-icon"></span><span>Hide None</span></button>
                <button class="viz-legend-toggle" id="viz-legend-toggle"><span class="viz-toggle-icon"></span><span>Hide Legend</span></button>
                <button class="viz-legend-toggle" id="viz-tags-btn" title="Open Tags \u2014 rename categories and change the colours the tag charts use">${SLRIcons.tag || ''}<span>Tags</span></button>
                <button class="viz-legend-toggle viz-export-btn" id="viz-export-btn" title="Export the current chart as PNG or SVG">${SLRIcons.download}<span>Export</span></button>
              </div>
            </div>
          </div>
          <h3 id="viz-chart-title" class="viz-chart-heading">Tag Distribution</h3>
          <div id="viz-chart" class="viz-bars"></div>
        </div>

      </div>`;

    // State
      let currentMode    = 'all';
      // Ein Kurzweg von ausserhalb (derzeit „PRISMA flow" in Projects/Info)
      // darf ein Diagramm vorwaehlen. Der Wunsch gilt genau einmal — sonst
      // saesse die Ansicht dauerhaft auf dem vorgewaehlten Diagramm fest.
      let currentChart   = 'doughnut';
      if (SLRApp.state && SLRApp.state.vizChart) {
        currentChart = SLRApp.state.vizChart;
        SLRApp.state.vizChart = null;
      }
      let currentGroupBy = 'tag';
      let showLegend     = true;
      let showNone       = true;

      // Die Farbstellung haengt am Wurzelelement, nicht an dieser Ansicht:
      // world-map.js liest --heat-low/--heat-high ueber
      // getComputedStyle(document.documentElement), und der Export tut
      // dasselbe. Ein Attribut dort oben wirkt deshalb ohne weiteres Zutun
      // auf Schirm UND Ausgabe. Gemerkt wird sie, weil eine einmal gewaehlte
      // Farbe fuer eine Arbeit gilt und nicht fuer einen Seitenaufruf.
      const PALETTE_KEY = 'slr-viz-palette';
      let currentPalette = 'default';
      try { currentPalette = localStorage.getItem(PALETTE_KEY) || 'default'; } catch (_) { /* Speicher gesperrt */ }
      const applyPalette = (name) => {
        currentPalette = name || 'default';
        const wurzel = document.documentElement;
        if (currentPalette === 'default') wurzel.removeAttribute('data-viz-palette');
        else wurzel.setAttribute('data-viz-palette', currentPalette);
        try { localStorage.setItem(PALETTE_KEY, currentPalette); } catch (_) { /* Speicher gesperrt */ }
      };
      applyPalette(currentPalette);

    // Lets a chart's height be dragged instead of being locked to a fixed or
    // viewport-derived value (the old source of portrait being towering and
    // landscape being squashed). Shared by every resizable chart (bars,
    // doughnut, year) — each just passes its own handle/area ids and
    // localStorage key so their heights persist independently.
    // areaEl/applyHeight/startFrom exist for the world map: it has no box to
    // clip — the SVG scales itself — so its resize caps the SVG through a
    // custom property, and the current value has to be read back from that
    // property rather than measured off a container.
    const wireChartResize = (el, { handleId, areaId, storageKey, areaEl, applyHeight, startFrom }) => {
      const handle = el.querySelector('#' + handleId);
      const area   = areaEl || el.querySelector('#' + areaId);
      if (!handle || !area) return;
      let dragging = false, startY = 0, startH = 0;
      handle.addEventListener('pointerdown', ev => {
        dragging = true;
        startY = ev.clientY;
        startH = startFrom ? startFrom(area) : area.getBoundingClientRect().height;
        handle.classList.add('is-dragging');
        try { handle.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      });
      handle.addEventListener('pointermove', ev => {
        if (!dragging) return;
        const newH = Math.max(CHART_HEIGHT_MIN, Math.min(CHART_HEIGHT_MAX, startH + (ev.clientY - startY)));
        if (applyHeight) applyHeight(area, newH); else area.style.height = newH + 'px';
        area.dataset.chartHeight = String(Math.round(newH));
      });
      const endDrag = ev => {
        if (!dragging) return;
        dragging = false;
        handle.classList.remove('is-dragging');
        const finalH = applyHeight
          ? parseInt(area.dataset.chartHeight, 10)
          : Math.round(area.getBoundingClientRect().height);
        if (Number.isFinite(finalH)) localStorage.setItem(storageKey, String(finalH));
        if (ev && handle.releasePointerCapture && ev.pointerId != null) {
          try { handle.releasePointerCapture(ev.pointerId); } catch (_) { /* noop */ }
        }
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
    };

    // Bars chart: dragging controls each row's track thickness (a CSS
    // custom property), not a container height to clip within — read the
    // starting value from storage instead of measuring the container's own
    // rendered height (which no longer equals the dragged quantity at all).
    // A damping factor keeps the small 14-44px range from swinging end to
    // end within the first few pixels of an actual mouse drag.
    const wireBarsResize = (el) => {
      const handle = el.querySelector('#viz-bars-resize-handle');
      const area   = el.querySelector('#viz-bars-area');
      if (!handle || !area) return;
      let dragging = false, startY = 0, startVal = 0, currentVal = getBarTrackHeight();
      handle.addEventListener('pointerdown', ev => {
        dragging = true;
        startY = ev.clientY;
        startVal = currentVal;
        handle.classList.add('is-dragging');
        try { handle.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      });
      handle.addEventListener('pointermove', ev => {
        if (!dragging) return;
        currentVal = Math.max(BAR_TRACK_MIN, Math.min(BAR_TRACK_MAX, startVal + (ev.clientY - startY) * 0.3));
        area.style.setProperty('--bar-track-h', currentVal + 'px');
      });
      const endDrag = ev => {
        if (!dragging) return;
        dragging = false;
        handle.classList.remove('is-dragging');
        localStorage.setItem('slr-bars-row-height', String(Math.round(currentVal)));
        if (ev && handle.releasePointerCapture && ev.pointerId != null) {
          try { handle.releasePointerCapture(ev.pointerId); } catch (_) { /* noop */ }
        }
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
    };

    // PRISMA has no single graphic to scale/clip — it's a stack of boxes
    // and connectors — so dragging its handle means something different:
    // smaller progressively hides secondary detail (first the exclusion
    // connectors, then the per-source boxes), bigger brings it all back.
    // No CSS height/overflow involved, which is exactly what avoids the
    // clipping the other charts used to have before they could scale.
    const PRISMA_DETAIL_MIN = 160, PRISMA_DETAIL_MAX = 700;
    const PRISMA_TIGHTEN_BELOW = 520;
    const PRISMA_HIDE_CONNECTORS_BELOW = 280;
    const PRISMA_HIDE_SOURCES_BELOW = 210;
    // The standard size the other charts use, expressed on PRISMA's own
    // scale: arrows already tightened, boxes just under full size. Dragging
    // still reaches both ends.
    const PRISMA_DETAIL_DEFAULT = 420;
    const getPrismaDetailLevel = () => {
      const saved = parseInt(localStorage.getItem('slr-prisma-chart-height'), 10);
      return (Number.isFinite(saved) && saved >= PRISMA_DETAIL_MIN && saved <= PRISMA_DETAIL_MAX) ? saved : PRISMA_DETAIL_DEFAULT;
    };

    // Linear interpolation, clamped at both ends.
    const between = (v, from, to, a, b) => {
      const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
      return a + (b - a) * t;
    };

    // Shrinking happens in three overlapping stages rather than all at once,
    // because hiding a step outright loses information the reader may need:
    //
    //   700 -> 460   the connector arrows shorten (whitespace only, no loss)
    //   520 -> 300   the boxes themselves scale down (still fully readable)
    //   below 280    connectors hide; below 210 the per-source row as well
    //
    // The ranges overlap on purpose, so the drag feels continuous instead of
    // snapping between three fixed looks.
    const applyPrismaDetailLevel = (wrap, level) => {
      wrap.style.setProperty('--prisma-conn',  between(level, 460, 700, 0.28, 1).toFixed(3));
      wrap.style.setProperty('--prisma-scale', between(level, 300, 520, 0.72, 1).toFixed(3));
      // Shortening the arrow's padding alone barely helps: the exclusion card
      // inside sets the height, and its second line ("Duplicates removed (same
      // EID or DOI ...)") is what makes it two lines tall. That reason line is
      // the least essential piece, so it goes before anything else is hidden —
      // the count and its label stay.
      wrap.classList.toggle('prisma-tight', level < PRISMA_TIGHTEN_BELOW);
      wrap.classList.toggle('prisma-hide-connectors', level < PRISMA_HIDE_CONNECTORS_BELOW);
      wrap.classList.toggle('prisma-hide-sources', level < PRISMA_HIDE_SOURCES_BELOW);
    };
    const wirePrismaResize = (el) => {
      const handle = el.querySelector('#viz-prisma-resize-handle');
      const wrap   = el.querySelector('.prisma-wrap');
      if (!handle || !wrap) return;
      let dragging = false, startY = 0, startLevel = 0, currentLevel = getPrismaDetailLevel();
      applyPrismaDetailLevel(wrap, currentLevel);
      handle.addEventListener('pointerdown', ev => {
        dragging = true;
        startY = ev.clientY;
        startLevel = currentLevel;
        handle.classList.add('is-dragging');
        try { handle.setPointerCapture(ev.pointerId); } catch (_) { /* ignore */ }
      });
      handle.addEventListener('pointermove', ev => {
        if (!dragging) return;
        currentLevel = Math.max(PRISMA_DETAIL_MIN, Math.min(PRISMA_DETAIL_MAX, startLevel + (ev.clientY - startY)));
        applyPrismaDetailLevel(wrap, currentLevel);
      });
      const endDrag = ev => {
        if (!dragging) return;
        dragging = false;
        handle.classList.remove('is-dragging');
        localStorage.setItem('slr-prisma-chart-height', String(Math.round(currentLevel)));
        if (ev && handle.releasePointerCapture && ev.pointerId != null) {
          try { handle.releasePointerCapture(ev.pointerId); } catch (_) { /* noop */ }
        }
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
    };

    const wireChartInteractivity = (el, chartType) => {
      if (chartType === 'doughnut') {
        const segs  = [...el.querySelectorAll('.viz-seg')];
        const items = [...el.querySelectorAll('.viz-legend-item[data-idx]')];
        const activate = (i) => {
          segs.forEach((s, j)  => s.classList.toggle('viz-seg-dim', j !== i));
          items.forEach((li, j) => li.classList.toggle('viz-legend-active', j === i));
        };
        const reset = () => {
          segs.forEach(s   => s.classList.remove('viz-seg-dim'));
          items.forEach(li => li.classList.remove('viz-legend-active'));
        };
        segs.forEach((s, i)  => { s.addEventListener('mouseenter', () => activate(i)); s.addEventListener('mouseleave', reset); });
        items.forEach((li, i) => { li.addEventListener('mouseenter', () => activate(i)); li.addEventListener('mouseleave', reset); });
        wireChartResize(el, { handleId: 'viz-doughnut-resize-handle', areaId: 'viz-doughnut-area', storageKey: 'slr-doughnut-chart-height' });
      }
      if (chartType === 'year') {
        const segs  = [...el.querySelectorAll('.viz-col-seg[data-tag-key]')];
        const items = [...el.querySelectorAll('.viz-year-legend-item[data-tag-key]')];
        const activate = (key) => {
          segs.forEach(s   => s.classList.toggle('viz-seg-dim', s.dataset.tagKey !== key));
          items.forEach(li => li.classList.toggle('viz-legend-active', li.dataset.tagKey === key));
        };
        const reset = () => {
          segs.forEach(s   => s.classList.remove('viz-seg-dim'));
          items.forEach(li => li.classList.remove('viz-legend-active'));
        };
        segs.forEach(s   => { s.addEventListener('mouseenter', () => activate(s.dataset.tagKey)); s.addEventListener('mouseleave', reset); });
        items.forEach(li => { li.addEventListener('mouseenter', () => activate(li.dataset.tagKey)); li.addEventListener('mouseleave', reset); });
        wireChartResize(el, { handleId: 'viz-year-resize-handle', areaId: 'viz-year-bars-area', storageKey: 'slr-year-chart-height' });
      } else if (chartType === 'world') {
        const wrap = el.querySelector('.viz-world-wrap');
        if (wrap) {
          // Die Karte startet ausgefuellt, nicht auf dem gemeinsamen
          // Vorgabewert der Hoehendiagramme. Bei ihr bestimmt die Hoehe ueber
          // das Seitenverhaeltnis auch die Breite — mit den rund 268px der
          // uebrigen Diagramme waere sie nur 492px breit und stuende als
          // Briefmarke in einer weiten Spalte. Wer sie kleiner will, zieht
          // sie kleiner; der Wert wird dann gemerkt.
          const gemerkt = parseInt(localStorage.getItem('slr-world-chart-height'), 10);
          const h = (Number.isFinite(gemerkt) && gemerkt >= CHART_HEIGHT_MIN && gemerkt <= CHART_HEIGHT_MAX)
            ? gemerkt : CHART_HEIGHT_MAX;
          wrap.style.setProperty('--viz-map-h', h + 'px');
          wireChartResize(el, {
            handleId: 'viz-world-resize-handle',
            storageKey: 'slr-world-chart-height',
            areaEl: wrap,
            startFrom: () => {
              const g = parseInt(localStorage.getItem('slr-world-chart-height'), 10);
              return (Number.isFinite(g) && g >= CHART_HEIGHT_MIN && g <= CHART_HEIGHT_MAX) ? g : CHART_HEIGHT_MAX;
            },
            applyHeight: (target, newH) => target.style.setProperty('--viz-map-h', newH + 'px'),
          });
        }
      }
      if (chartType === 'world') {
        const countries = [...el.querySelectorAll('.viz-world-country-has-data[data-country-key]')];
        const items = [...el.querySelectorAll('.viz-world-legend-item[data-country-key]')];
        let lockedKey = null;

        const setActive = (key) => {
          countries.forEach(c => {
            c.classList.toggle('viz-world-country-active', c.dataset.countryKey === key);
          });
          items.forEach(item => {
            const isActive = item.dataset.countryKey === key;
            item.classList.toggle('viz-seg-dim', !isActive);
            item.classList.toggle('viz-legend-active', isActive);
          });
        };

        const reset = () => {
          countries.forEach(c => c.classList.remove('viz-world-country-active'));
          items.forEach(item => {
            item.classList.remove('viz-seg-dim');
            item.classList.remove('viz-legend-active');
          });
        };

        const activate = (key) => {
          if (!key) return;
          setActive(key);
        };

        const deactivate = () => {
          if (lockedKey) {
            setActive(lockedKey);
            return;
          }
          reset();
        };

        const toggleLock = (key) => {
          if (!key) return;
          lockedKey = lockedKey === key ? null : key;
          if (lockedKey) {
            setActive(lockedKey);
          } else {
            reset();
          }
        };

        const bindInteractive = (node) => {
          const key = node.dataset.countryKey;
          node.addEventListener('mouseenter', () => activate(key));
          node.addEventListener('mouseleave', deactivate);
          node.addEventListener('focus', () => activate(key));
          node.addEventListener('blur', deactivate);
          node.addEventListener('click', () => toggleLock(key));
          node.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              toggleLock(key);
            }
          });
        };

        countries.forEach(bindInteractive);
        items.forEach(bindInteractive);

        const stage = el.querySelector('.viz-world-stage');
        if (stage && window.SLRWorldMap && typeof SLRWorldMap.wireZoomPan === 'function') {
          SLRWorldMap.wireZoomPan(stage);
        }
      }
      if (chartType === 'bars') {
        const rows = [...el.querySelectorAll('.viz-bar-row')];
        const activate = (i) => rows.forEach((r, j) => r.classList.toggle('viz-row-dim', j !== i));
        const reset = () => rows.forEach(r => r.classList.remove('viz-row-dim'));
        rows.forEach((r, i) => { r.addEventListener('mouseenter', () => activate(i)); r.addEventListener('mouseleave', reset); });
        wireBarsResize(el);
      }
      if (chartType === 'prisma') {
        wirePrismaResize(el);
        const overlay = document.getElementById('modal-overlay');
        const history = liveRuns(projectData.searchLog);

        const rowsOrEmpty = (rows, emptyMsg) => rows.length
          ? rows.join('')
          : `<p style="color:var(--text-faint);padding:8px 0">${esc(emptyMsg)}</p>`;

        // A row in these lists used to be a dead end: it named an article but
        // said nothing about it, and finding out more meant leaving the flow
        // diagram for the article list and searching there. Each row now
        // expands in place instead — enough detail to recognise the record
        // without losing the context it was opened from.
        const articleRow = (a, idx, prefix) => {
          const hex   = tagColor(projectData, a.color);
          const year  = a.yearNum || '';
          const id    = `${prefix}-${idx}`;
          const facts = [];
          if (a.authors)  facts.push(['Authors', a.authors]);
          if (a.journal || a.publicationName) facts.push(['Source', a.journal || a.publicationName]);
          if (a.doctype)  facts.push(['Type', a.doctype]);
          if (a.doi)      facts.push(['DOI', a.doi]);
          if (a.eid)      facts.push(['ID', a.eid]);
          if (Number.isFinite(a.citedby) && a.citedby > 0) facts.push(['Cited by', String(a.citedby)]);
          if (a.tag)      facts.push(['Tag', a.tag]);
          const factsHTML = facts.map(([k, v]) =>
            `<div class="prisma-detail-fact"><dt>${esc(k)}</dt><dd>${esc(String(v))}</dd></div>`).join('');
          const abstractHTML = a.abstract
            ? `<p class="prisma-detail-abstract">${esc(a.abstract)}</p>`
            : `<p class="prisma-detail-abstract prisma-detail-empty">No abstract stored for this record.</p>`;
          return `<div class="history-result-item history-result-item--expandable"
                       data-expand="${esc(id)}" tabindex="0" role="button" aria-expanded="false"
                       aria-controls="${esc(id)}">
              <div class="history-result-dot" ${hex ? `style="background:${esc(hex)}"` : ''}></div>
              <div class="history-result-title">${esc(a.title)}</div>
              <div class="history-result-year">${esc(String(year))}</div>
              <span class="prisma-expand-caret" aria-hidden="true"></span>
            </div>
            <div class="prisma-detail hidden" id="${esc(id)}">
              <dl class="prisma-detail-facts">${factsHTML}</dl>
              ${abstractHTML}
            </div>`;
        };

        const openArticleListModal = (title, subsetArticles) => {
          if (!overlay) return;
          const rows = subsetArticles.map((a, i) => articleRow(a, i, 'excl'));
          renderPrismaDetailModal(overlay, {
            title,
            subtitle: `${subsetArticles.length.toLocaleString()} record${subsetArticles.length !== 1 ? 's' : ''}`,
            bodyHTML: rowsOrEmpty(rows, 'No records in this group.'),
          });
        };

        const openQueryListModal = (title, runs) => {
          if (!overlay) return;
          const rows = runs.map(run => {
            const viewKey = (run.view || 'scopus').toLowerCase();
            const dbLabel = DB_LABELS[viewKey] || run.view || 'Scopus';
            const count   = run.count || (run.results ? run.results.length : 0);
            const preview = (run.query || '').replace(/\s+/g, ' ').slice(0, 140);
            return `<div class="prisma-modal-row">
              <div class="prisma-modal-row-title">${esc(dbLabel)} · ${count.toLocaleString()} record${count !== 1 ? 's' : ''}</div>
              <div class="prisma-modal-row-meta">${esc(run.timestamp || '')} — ${esc(preview)}${run.query && run.query.length > 140 ? '…' : ''}</div>
            </div>`;
          });
          renderPrismaDetailModal(overlay, {
            title,
            subtitle: `${runs.length.toLocaleString()} search quer${runs.length !== 1 ? 'ies' : 'y'}`,
            bodyHTML: rowsOrEmpty(rows, 'No queries in this group.'),
          });
        };

        const openDuplicatesModal = () => {
          if (!overlay) return;
          const dups = computeDuplicates(history);
          // Duplicates carry their own provenance (which database, which run)
          // on top of the article fields, so the meta line stays and the
          // expandable detail is appended below it.
          const rows = dups.map((d, i) => {
            const viewKey = (d.view || 'scopus').toLowerCase();
            const dbLabel = DB_LABELS[viewKey] || d.view || 'Scopus';
            const id = `dup-${i}`;
            const facts = [];
            if (d.authors) facts.push(['Authors', d.authors]);
            if (d.doi)     facts.push(['DOI', d.doi]);
            if (d.eid)     facts.push(['ID', d.eid]);
            facts.push(['Found in', dbLabel]);
            if (d.timestamp) facts.push(['Query run', d.timestamp]);
            const factsHTML = facts.map(([k, v]) =>
              `<div class="prisma-detail-fact"><dt>${esc(k)}</dt><dd>${esc(String(v))}</dd></div>`).join('');
            return `<div class="prisma-modal-row prisma-modal-row--expandable"
                         data-expand="${esc(id)}" tabindex="0" role="button" aria-expanded="false"
                         aria-controls="${esc(id)}">
                <div class="prisma-modal-row-title">${esc(d.title || 'Untitled')}</div>
                <div class="prisma-modal-row-meta">Duplicate found in ${esc(dbLabel)} · ${esc(d.timestamp || '')}</div>
                <span class="prisma-expand-caret" aria-hidden="true"></span>
              </div>
              <div class="prisma-detail hidden" id="${esc(id)}">
                <dl class="prisma-detail-facts">${factsHTML}</dl>
                ${d.abstract ? `<p class="prisma-detail-abstract">${esc(d.abstract)}</p>` : ''}
              </div>`;
          });
          renderPrismaDetailModal(overlay, {
            title: 'Removed Duplicates',
            subtitle: `${dups.length.toLocaleString()} record${dups.length !== 1 ? 's' : ''} removed as duplicates`,
            bodyHTML: rowsOrEmpty(rows, 'No duplicates found.'),
          });
        };

        el.querySelectorAll('[data-prisma-stage]').forEach(box => {
          const activate = () => {
            const stage = box.dataset.prismaStage;
            if (stage === 'identification') openQueryListModal('Identification — All Searches', history);
            else if (stage === 'screening') SLRApp.navigate('articles');
            else if (stage === 'eligibility') SLRApp.navigate('selected');
            else if (stage === 'included') SLRApp.navigate('corpus');
          };
          box.addEventListener('click', activate);
          box.addEventListener('keydown', ev => {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); }
          });
        });

        el.querySelectorAll('[data-prisma-excl]').forEach(conn => {
          const activate = () => {
            const excl = conn.dataset.prismaExcl;
            if (excl === 'duplicates') openDuplicatesModal();
            else if (excl === 'screening-excluded') openArticleListModal('Excluded in Screening', articles.filter(a => !a.selected));
            else if (excl === 'eligibility-excluded') openArticleListModal('Excluded after Eligibility', articles.filter(a => a.selected && !a.corpus));
          };
          conn.addEventListener('click', activate);
          conn.addEventListener('keydown', ev => {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); }
          });
        });

        el.querySelectorAll('.prisma-source-chip[data-source-key]').forEach(chip => {
          const activate = () => {
            const key = chip.dataset.sourceKey;
            const runs = history.filter(run => (DB_SOURCE_KEY[(run.view || 'scopus').toLowerCase()] || 'scopus') === key);
            openQueryListModal(`Identification — ${DB_LABELS[key] || key}`, runs);
          };
          chip.addEventListener('click', ev => { ev.stopPropagation(); activate(); });
          chip.addEventListener('keydown', ev => {
            if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.stopPropagation(); activate(); }
          });
        });
      }
    };

    const CHART_TITLES = {
      bars:    'Tag Distribution',
      doughnut:'Tag Distribution',
      year:    'Year Distribution',
      world:   'World Map',
      prisma:  'PRISMA 2020',
      authors: 'Cited Authors',
      network: 'Citation Network',
    };

    // Rangliste als Balken. Eigener Bauer statt renderBars: dort ist eine
    // "Kategorie" ein Artikelmerkmal mit fester Farbe, hier ist es eine Person
    // mit einer Anzahl — und der Anteil an einer Gesamtmenge waere sinnlos,
    // weil eine Arbeit mehrere Autor:innen hat und die Summe der Anteile
    // ueber hundert Prozent laege.
    const AUTOR_SCHRITT = 25;
    let autorenZeilen = AUTOR_SCHRITT;      // wird mit "Show more" erhoeht
    const renderAuthorRanking = (liste, hinweis) => {
      if (!liste.length) {
        return `<div class="viz-empty-bars">${esc(hinweis || 'No citations between the articles in this selection.')}</div>`;
      }
      const max = liste[0].count;
      const zeilen = liste.slice(0, autorenZeilen).map((d, i) => `
        <div class="viz-bar-row">
          <div class="viz-bar-label" title="${esc(d.name)}"><span class="viz-rank">${i + 1}</span>${esc(d.name)}</div>
          <div class="viz-bar-track">
            <div class="viz-bar-fill" style="width:${Math.max(2, Math.round(d.count / max * 100))}%;background:var(--viz-accent, var(--accent))"></div>
          </div>
          <div class="viz-bar-count"><strong>${d.count}</strong>${d.works !== undefined ? ` <span class="viz-bar-pct">${d.works}&nbsp;work${d.works !== 1 ? 's' : ''}</span>` : ''}</div>
        </div>`).join('');
      const restN = liste.length - autorenZeilen;
      const rest = restN > 0
        ? `<div class="viz-authors-more">${restN} more author${restN !== 1 ? 's' : ''} below the top ${autorenZeilen}.
             <button type="button" class="link-btn" data-authors-more="${AUTOR_SCHRITT}">Show ${Math.min(AUTOR_SCHRITT, restN)} more</button>
             <button type="button" class="link-btn" data-authors-more="all">Show all ${liste.length}</button></div>`
        : '';
      return `${hinweis ? `<div class="viz-authors-note viz-note-small">${hinweis}</div>` : ''}
        <div class="viz-resizable-chart-block">
          <div class="viz-bars-scroll" id="viz-bars-area" style="--bar-label-w:28ch;--bar-track-h:18px">${zeilen}${rest}</div>
          <div class="viz-col-resize-handle" id="viz-bars-resize-handle"
               title="Drag to resize" role="separator" aria-orientation="horizontal">
            <span class="viz-col-resize-grip"></span>
          </div>
        </div>`;
    };

    // Der weltweite Lauf haengt an einer Abfrage und wird deshalb gemerkt:
    // ein Wechsel des Diagrammtyps und zurueck soll ihn nicht wiederholen.
    const weltweitCache = {};
    let autorenModus = 'corpus';

    const renderAuthorsPanel = () => {
      const subset = getSubset(currentMode);
      const eigen = buildInCorpusAuthorRanking(subset);
      const cacheKey = currentMode;
      const welt = weltweitCache[cacheKey];

      const MODE_BASIS = { all: 'the chosen scope', selected: 'the Selected list', corpus: 'the Corpus' };
      const basisZeile = `<div class="viz-authors-note">Basis: <strong>${subset.length}</strong> article${subset.length !== 1 ? 's' : ''} of ${MODE_BASIS[currentMode] || 'this selection'} as they are right now. Deleted or trashed queries do not count.</div>`;
      const hilfe = `
        <details class="viz-help">
          <summary>What is this, and why is it sometimes empty?</summary>
          <div class="viz-help-body">
            <p><strong>Within this project</strong> counts how often the authors of the articles in your list are cited
              <em>by other articles of the same list</em>. For that the app needs each article&rsquo;s reference list, and it
              does not keep reference lists in your project (they would take far too much space). They are loaded only for the
              current visit, with <em>Fetch &rarr; Citation network</em> in a result list, and only OpenAlex records have them.
              So this view is empty until you have fetched them in this session, after every reload, and when no article of the list
              cites another one.</p>
            <p><strong>Everything cited</strong> asks OpenAlex, live, who is in the reference lists of your articles &mdash; also
              authors who are not in your project at all. That is why it usually shows names even when the first view is empty.
              OpenAlex answers for up to 50 articles at a time; such a group is called a <em>batch</em>, so 200 articles take 4 requests.
              The answer is not saved anywhere, so it is gone when you leave the chart or reload the page; press the button again
              to repeat it. OpenAlex returns at most 200 authors per batch, so authors cited only once can be missing.</p>
            <p>Both views use exactly the scope chosen above (stage and narrowing) as it is right now. Deleted or
              trashed queries do not count.</p>
          </div>
        </details>`;
      const kopf = basisZeile + hilfe + `
        <div class="viz-authors-tabs">
          <button class="viz-mode-tab${autorenModus === 'corpus' ? ' active' : ''}" data-authors-mode="corpus">Within this project</button>
          <button class="viz-mode-tab${autorenModus === 'world' ? ' active' : ''}" data-authors-mode="world">Everything cited</button>
        </div>`;

      if (autorenModus === 'corpus') {
        return kopf + renderAuthorRanking(eigen,
          eigen.length
            ? 'Authors of articles <strong>in this selection</strong>, ranked by how often other articles in the same selection cite them. Computed from the reference lists loaded in this visit \u2014 no new requests.'
            : 'None of the articles in this selection cite one another \u2014 or their reference lists have not been fetched yet (only OpenAlex results carry them).');
      }

      if (welt && welt.status === 'ok') {
        const teile = [
          `Every author cited by the ${welt.basis} OpenAlex article${welt.basis !== 1 ? 's' : ''} in this selection, including authors who are not in the project. ${welt.referenzierteWerke.toLocaleString()} referenced works.`,
        ];
        if (welt.uebersprungen) teile.push(`${welt.uebersprungen} article${welt.uebersprungen !== 1 ? 's' : ''} skipped \u2014 only OpenAlex records carry reference data.`);
        if (welt.gekappt) teile.push('<strong>Counts are a lower bound:</strong> OpenAlex returns at most 200 authors per batch, so authors cited only once may be missing.');
        return kopf + renderAuthorRanking(welt.autoren, teile.join(' '));
      }
      if (welt && welt.status === 'laeuft') {
        return kopf + `<div class="viz-authors-note">Asking OpenAlex \u2026 batch ${welt.schritt} of ${welt.gesamt}.</div>`;
      }
      if (welt && welt.status === 'fehler') {
        return kopf + `<div class="viz-empty-bars">${esc(welt.meldung)}</div>`;
      }
      return kopf + `
        <div class="viz-authors-note">
          This asks OpenAlex which authors the articles in this selection cite \u2014 including
          authors outside the project. One request per 50 articles, aggregated by OpenAlex itself.
        </div>
        <button class="btn btn-primary" id="viz-authors-run">Look up cited authors</button>`;
    };

    // Citation network of the current selection (see buildProjectNetwork).
    const MODE_NAMES = { all: 'chosen scope', selected: 'Selected', corpus: 'Corpus' };
    const renderNetworkPanel = () => {
      const subset = getSubset(currentMode);
      const g = buildProjectNetwork(subset);
      const basis = `<strong>${subset.length}</strong> article${subset.length !== 1 ? 's' : ''} (${MODE_NAMES[currentMode] || currentMode})`;
      const fetchBtn = `<button class="btn-secondary" id="viz-net-fetch" type="button">${SLRIcons.refresh} Fetch reference lists for this selection</button>`;
      if (!subset.length) return `<div class="viz-empty-bars">This selection holds no articles, so there is no network.</div>`;
      if (!g.openalex) {
        return `<div class="viz-authors-note">Based on ${basis}. None of them is an OpenAlex record, and only OpenAlex records carry reference lists, so no citation links can be drawn. Search OpenAlex to get them.</div>`;
      }
      if (!g.nodes.length) {
        return `<div class="viz-authors-note">Based on ${basis}, of which ${g.openalex} come from OpenAlex. ${g.withRefs
          ? 'Their reference lists are loaded, but no article of this selection cites another one.'
          : 'Reference lists are fetched on demand and kept for this session only, so they have to be loaded first.'}</div>
          <div class="settings-save-row">${fetchBtn}</div>`;
      }
      const MAXN = 700;
      let nodes = g.nodes;
      let cut = 0;
      if (nodes.length > MAXN) {
        nodes = nodes.slice().sort((p, q) => (q.inDeg + q.outDeg) - (p.inDeg + p.outDeg)).slice(0, MAXN);
        cut = g.nodes.length - nodes.length;
      }
      const ids = new Set(nodes.map(n => n.id));
      const edges = g.edges.filter(([f, t]) => ids.has(f) && ids.has(t));
      const VW = 1000, VH = 560;
      const lay = layoutProjectNetwork(nodes, VW, VH);
      const pos = new Map(nodes.map(n => [n.id, n]));
      const ticks = [];
      const nt = Math.min(6, Math.max(1, lay.maxY - lay.minY));
      for (let i = 0; i <= nt; i++) ticks.push(Math.round(lay.minY + (lay.maxY - lay.minY) * i / nt));
      const tx = yr => lay.L + ((yr - lay.minY) / Math.max(1, lay.maxY - lay.minY)) * (VW - lay.L - lay.R);
      const axis = [...new Set(ticks)].map(yr => `<line x1="${tx(yr).toFixed(1)}" y1="${lay.T}" x2="${tx(yr).toFixed(1)}" y2="${VH - lay.B}" stroke="var(--border-subtle)" stroke-width="1"/>
        <text x="${tx(yr).toFixed(1)}" y="${VH - lay.B + 18}" text-anchor="middle" font-size="12" fill="var(--text-muted)">${yr}</text>`).join('');
      const edgeSvg = edges.map(([f, t]) => {
        const p = pos.get(f), q = pos.get(t);
        const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2 - Math.min(40, Math.abs(p.x - q.x) * 0.12);
        return `<path d="M${p.x.toFixed(1)},${p.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${q.x.toFixed(1)},${q.y.toFixed(1)}" fill="none" stroke="var(--text-faint)" stroke-opacity=".5" stroke-width="1" data-from="${esc(f)}" data-to="${esc(t)}" class="viz-net-edge"/>`;
      }).join('');
      const nodeSvg = nodes.map(n => {
        const hex = tagColor(projectData, n.a.color) || 'var(--accent)';
        const yr = n.a.yearNum || (n.a.date ? String(n.a.date).slice(0, 4) : '');
        const tip = `${n.a.title || 'Untitled'}\n${yr ? yr + ' · ' : ''}${n.a.citedby || 0} cited in total · cited by ${n.inDeg} / cites ${n.outDeg} in this selection`;
        return `<circle class="viz-net-node" data-id="${esc(n.id)}" cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" fill="${esc(hex)}" fill-opacity=".9" stroke="var(--bg)" stroke-width="1.5" tabindex="0" style="cursor:pointer"><title>${esc(tip)}</title></circle>`;
      }).join('');
      const tagKeys = [...new Map(nodes.filter(n => n.a.tag && n.a.tag !== 'None').map(n => [n.a.tag, tagColor(projectData, n.a.color) || '#888'])).entries()];
      const legend = tagKeys.length ? `<div class="viz-net-legend">${tagKeys.map(([t, hx]) => `<span class="viz-legend-item"><span class="viz-legend-dot" style="background:${esc(hx)}"></span><span class="viz-legend-label">${esc(t)}</span></span>`).join('')}</div>` : '';
      return `
        <div class="viz-authors-note viz-note-small">Based on ${basis}: <strong>${nodes.length}</strong> linked by <strong>${edges.length}</strong> citation${edges.length !== 1 ? 's' : ''}.${cut ? ` <strong>${cut} least-connected articles are left out for readability.</strong>` : ''}</div>
        <details class="viz-help">
          <summary>How to read this</summary>
          <div class="viz-help-body">
            <p>Left to right is the publication year; higher means cited more often overall. The size of a dot is the number of articles in this selection that cite it; the colour is its tag. Hover a dot to follow its links, click it for that work&rsquo;s own network.</p>
            <p>Only OpenAlex records carry reference lists${g.openalex < subset.length ? ` (${g.openalex} of ${subset.length} here; the others cannot appear)` : ''}, and the lists are loaded per visit with the button below.</p>
          </div>
        </details>
        <div class="viz-net-wrap">
          <svg class="viz-network-svg" viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Citation network of the selection">
            <rect x="0" y="0" width="${VW}" height="${VH}" fill="var(--surface)"/>
            ${axis}
            <text x="${VW - 10}" y="${lay.T + 6}" text-anchor="end" font-size="11" fill="var(--text-muted)">higher = cited more often \u2191</text>
            <g>${edgeSvg}</g><g>${nodeSvg}</g>
          </svg>
        </div>
        ${legend}
        <div class="settings-save-row">${fetchBtn}</div>`;
    };

    const wireNetworkPanel = el => {
      const svg = el.querySelector('svg.viz-network-svg');
      el.querySelector('#viz-net-fetch')?.addEventListener('click', () => {
        // The fetch redraws the view; come back to this chart afterwards.
        SLRApp.state.vizChart = 'network';
        SLRApp.fetchCitationNetworkData(new Set(getSubset(currentMode).map(a => a.eid || a._id || a.doi)));
      });
      if (!svg) return;
      const edges = [...svg.querySelectorAll('.viz-net-edge')];
      const nodes = [...svg.querySelectorAll('.viz-net-node')];
      const focus = id => {
        const near = new Set([id]);
        for (const e of edges) {
          const on = e.dataset.from === id || e.dataset.to === id;
          if (on) { near.add(e.dataset.from); near.add(e.dataset.to); }
          e.setAttribute('stroke', on ? 'var(--accent)' : 'var(--text-faint)');
          e.setAttribute('stroke-opacity', on ? '.95' : '.08');
          e.setAttribute('stroke-width', on ? '1.8' : '1');
        }
        for (const n of nodes) n.setAttribute('fill-opacity', near.has(n.dataset.id) ? '1' : '.18');
      };
      const clear = () => {
        for (const e of edges) { e.setAttribute('stroke', 'var(--text-faint)'); e.setAttribute('stroke-opacity', '.5'); e.setAttribute('stroke-width', '1'); }
        for (const n of nodes) n.setAttribute('fill-opacity', '.9');
      };
      nodes.forEach(n => {
        n.addEventListener('mouseenter', () => focus(n.dataset.id));
        n.addEventListener('focus', () => focus(n.dataset.id));
        n.addEventListener('mouseleave', clear);
        n.addEventListener('blur', clear);
        n.addEventListener('click', () => SLRApp.showArticleNetwork(n.dataset.id));
        n.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); SLRApp.showArticleNetwork(n.dataset.id); } });
      });
    };

    const updateChart = () => {
      const el          = container.querySelector('#viz-chart');
      const titleEl     = container.querySelector('#viz-chart-title');
      // Die Auswahlliste an currentChart angleichen. Sie traegt statische
      // <option>-Eintraege ohne selected; solange nur der Nutzer sie bedient,
      // faellt das nicht auf, aber eine Vorwahl von aussen (Kurzweg aus
      // Projects/Info) haette sonst das Diagramm gewechselt und die Liste auf
      // dem alten Eintrag stehen lassen.
      const chartSel    = container.querySelector('#viz-chart-select');
      if (chartSel && chartSel.value !== currentChart) chartSel.value = currentChart;
        const modeTabs    = container.querySelector('.viz-mode-tabs');
        const legendBtn   = container.querySelector('#viz-legend-toggle');
        const noneBtn     = container.querySelector('#viz-none-toggle');
        const groupBySel  = container.querySelector('#viz-groupby-select');
      const legendSupported  = currentChart === 'doughnut' || currentChart === 'year' || currentChart === 'world';
      const noneSupported    = currentChart === 'doughnut' || currentChart === 'year' || currentChart === 'bars';
      const groupBySupported = currentChart === 'doughnut' || currentChart === 'year' || currentChart === 'bars';
      // Update heading to reflect active chart
      if (titleEl) titleEl.textContent = CHART_TITLES[currentChart] || 'Visualisations';
      // Mode tabs are always visible; dim them when irrelevant (PRISMA doesn't use mode)
      if (modeTabs) modeTabs.hidden = currentChart === 'prisma';
        // Das Auge zeigt den ZUSTAND, nicht die Handlung: offen heisst
        // sichtbar, durchgestrichen heisst ausgeblendet. Die Beschriftung
        // nennt weiterhin die Handlung, sonst muesste man beim Lesen raten,
        // ob „Legend" gerade eine Feststellung oder ein Knopf ist.
        const setzeSchalter = (btn, sichtbar, wortSichtbar, wortWeg, moeglich) => {
          if (!btn) return;
          const symbol = btn.querySelector('.viz-toggle-icon');
          const text   = btn.querySelector('span:last-child');
          if (symbol) symbol.innerHTML = sichtbar ? SLRIcons.eye : SLRIcons.eyeOff;
          if (text) text.textContent = sichtbar ? wortSichtbar : wortWeg;
          btn.classList.toggle('is-active', !sichtbar);
          btn.disabled = !moeglich;
          btn.style.opacity = moeglich ? '1' : '0.45';
        };
        setzeSchalter(legendBtn, showLegend, 'Hide Legend', 'Show Legend', legendSupported);
        setzeSchalter(noneBtn,   showNone,   'Hide None',   'Show None',   noneSupported);
        // Was zum gewaehlten Diagramm nicht gehoert, wird nicht grau gezeigt, sondern weggelassen.
        if (legendBtn) legendBtn.hidden = !legendSupported;
        if (noneBtn) noneBtn.hidden = !noneSupported;
        if (groupBySel) groupBySel.hidden = !groupBySupported;
        if (groupBySel) {
          groupBySel.disabled = !groupBySupported;
          groupBySel.style.opacity = groupBySupported ? '1' : '0.45';
          groupBySel.title = groupBySupported ? 'Group by' : 'Not applicable to this chart';
        }
        // Nur Karte und Autorenrangliste faerben sich hierueber. Doughnut,
        // Balken und Jahresverteilung nehmen die Farbe des jeweiligen Tags —
        // wer die aendern will, geht in die Tags-Ansicht, und genau dorthin
        // fuehrt der Knopf daneben. Das steht auch im Titel, damit die
        // ausgegraute Liste nicht als Fehler gelesen wird.
        const paletteSel = container.querySelector('#viz-palette-select');
        if (paletteSel) {
          const paletteSupported = currentChart === 'world' || currentChart === 'authors';
          if (paletteSel.value !== currentPalette) paletteSel.value = currentPalette;
          paletteSel.disabled = !paletteSupported;
          paletteSel.hidden = !paletteSupported;
          paletteSel.style.opacity = paletteSupported ? '1' : '0.45';
          paletteSel.title = paletteSupported
            ? 'Colour scheme for the map and the author bars'
            : currentChart === 'prisma'
              ? 'The screening flow uses fixed stage colours'
              : 'This chart takes its colours from the tags \u2014 change them under Tags';
        }
      el.className = currentChart === 'bars' ? 'viz-bars' : currentChart === 'world' ? 'viz-world' : '';
        el.innerHTML = currentChart === 'doughnut'
          ? renderDoughnut(currentMode, currentGroupBy, showLegend, showNone)
        : currentChart === 'year'
            ? renderYearBars(currentMode, currentGroupBy, showLegend, showNone)
          : currentChart === 'world'
            ? SLRWorldMap.renderWorldMap(getSubset(currentMode), showLegend) +
              '<div class="viz-col-resize-handle" id="viz-world-resize-handle" ' +
              'title="Drag to resize the map" role="separator" aria-orientation="horizontal">' +
              '<span class="viz-col-resize-grip"></span></div>'
          : currentChart === 'prisma'
            ? renderPrisma()
          : currentChart === 'authors'
            ? renderAuthorsPanel()
          : currentChart === 'network'
            ? renderNetworkPanel()
            : renderBars(currentMode, currentGroupBy, showNone);
      wireChartInteractivity(el, currentChart);
      if (currentChart === 'authors') wireAuthorsPanel(el);
      if (currentChart === 'network') wireNetworkPanel(el);
      if (currentChart === 'year') {
        const chartWrap = el.querySelector('.viz-col-chart-wrap');
        if (chartWrap) chartWrap.scrollLeft = chartWrap.scrollWidth;
      }
    };
    function wireAuthorsPanel(el) {
      el.querySelectorAll('[data-authors-more]').forEach(btn => {
        btn.addEventListener('click', () => {
          autorenZeilen = btn.dataset.authorsMore === 'all' ? Number.MAX_SAFE_INTEGER : autorenZeilen + AUTOR_SCHRITT;
          updateChart();
        });
      });
      el.querySelectorAll('[data-authors-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          autorenModus = btn.dataset.authorsMode;
          updateChart();
        });
      });

      const start = el.querySelector('#viz-authors-run');
      if (!start) return;
      start.addEventListener('click', async () => {
        const key = currentMode;
        weltweitCache[key] = { status: 'laeuft', schritt: 0, gesamt: 0 };
        updateChart();
        try {
          const ergebnis = await SLRApp.collectCitedAuthors(getSubset(key), (schritt, gesamt) => {
            // Nur den Fortschritt neu zeichnen, wenn die Ansicht noch auf
            // diesem Diagramm steht — sonst reisst ein spaeter Rueckruf die
            // Anzeige unter einem anderen Diagramm an sich.
            weltweitCache[key] = { status: 'laeuft', schritt, gesamt };
            if (currentChart === 'authors' && currentMode === key) updateChart();
          });
          weltweitCache[key] = Object.assign({ status: 'ok' }, ergebnis);
        } catch (err) {
          weltweitCache[key] = { status: 'fehler', meldung: `Lookup failed: ${err.message || err}` };
        }
        if (currentChart === 'authors') updateChart();
      });
    }

    updateChart();

    container.querySelector('#viz-chart-select')?.addEventListener('change', e => {
      currentChart = e.target.value;
      updateChart();
    });

    container.querySelector('#viz-groupby-select')?.addEventListener('change', e => {
      currentGroupBy = e.target.value;
      updateChart();
    });

    container.querySelector('#viz-legend-toggle')?.addEventListener('click', () => {
      if (currentChart !== 'doughnut' && currentChart !== 'year' && currentChart !== 'world') return;
      showLegend = !showLegend;
      updateChart();
    });

    container.querySelector('#viz-none-toggle')?.addEventListener('click', () => {
      if (currentChart === 'prisma') return;
      showNone = !showNone;
      updateChart();
    });

    container.querySelector('#viz-palette-select')?.addEventListener('change', e => {
      applyPalette(e.target.value);
      updateChart();          // Die Karte backt ihre Farben beim Zeichnen ein.
    });

    container.querySelector('#viz-tags-btn')?.addEventListener('click', () => {
      // navigate('tags') klappt den Tags-Abschnitt in den Einstellungen auf.
      // Danach noch hinscrollen — die Einstellungen beginnen mit Scopus und
      // OpenAlex, Tags steht weit unten und waere sonst nicht im Bild.
      SLRApp.navigate('tags');
      // Nicht ueber scrollIntoView mit behavior:'smooth' — das haengt an einer
      // Bildfolge, und wenn das Fenster gerade nicht gezeichnet wird, laeuft
      // die Bewegung nie an; gemessen blieb scrollTop dann auf 0, waehrend das
      // Ziel 1998px tiefer stand. Der Rollbalken wird deshalb direkt gesetzt.
      const hinrollen = (versuch = 0) => {
        const behaelter = document.getElementById('view-container');
        const ziel = document.querySelector('#tags-tags');
        if (!behaelter || !ziel) {
          if (versuch < 10) setTimeout(() => hinrollen(versuch + 1), 40);
          return;
        }
        const abstand = ziel.getBoundingClientRect().top - behaelter.getBoundingClientRect().top;
        behaelter.scrollTop += abstand - 12;   // ein wenig Luft ueber der Ueberschrift
      };
      // Zweimal: Der Tags-Bereich wird nach dem Zeichnen der Einstellungen
      // nachtraeglich befuellt und waechst dabei, sodass die erste Messung um
      // einige hundert Pixel danebenliegt. Der zweite Lauf raeumt das auf.
      setTimeout(hinrollen, 0);
      setTimeout(hinrollen, 180);
    });

    container.querySelector('#viz-export-btn')?.addEventListener('click', () => {
      const btn = container.querySelector('#viz-export-btn');
      const lauf = async (format) => {
        const el = container.querySelector('#viz-chart');
        if (!el) return;
        if (btn) btn.disabled = true;
        try {
          await exportViz(el, CHART_TITLES[currentChart] || 'visualisation', currentChart, format);
        } catch (err) {
          if (typeof SLRApp !== 'undefined' && SLRApp.showToast) {
            SLRApp.showToast('Export failed: ' + (err.message || String(err)), true);
          }
        } finally {
          if (btn) btn.disabled = false;
        }
      };
      openToolbarPopupMenu(btn, [
        { icon: SLRIcons.download, label: 'Export as SVG (vector)', onClick: () => void lauf('svg') },
        { icon: SLRIcons.download, label: 'Export as PNG (image)',  onClick: () => void lauf('png') },
      ]);
    });

    container.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentMode = btn.dataset.mode;
        container.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('active', b === btn));
        updateChart();
      });
    });
  }

  //  Databases view 

  const DB_GROUPS = [
    {
      heading: 'Integrated \u2014 search directly in this app',
      note: 'These databases can be queried from the Search view. Results are saved to your project automatically.',
      items: [
        { label: 'Scopus',           abbr: 'Sc', color: '#E47025', url: 'https://www.scopus.com',               desc: 'Elsevier citation and abstract index (API key required)', integrated: true },
        { label: 'PubMed',           abbr: 'PM', color: '#326599', url: 'https://pubmed.ncbi.nlm.nih.gov',      desc: 'MEDLINE biomedical literature database',                   integrated: true },
        { label: 'OpenAlex',         abbr: 'OA', color: '#3ab09e', url: 'https://openalex.org',                 desc: 'Open index of scholarly works',                            integrated: true },
        { label: 'Crossref',         abbr: 'CR', color: '#3EB1C8', url: 'https://search.crossref.org',          desc: 'DOI metadata, relevance search (no Boolean logic)',        integrated: true },
        { label: 'DOAJ',             abbr: 'DJ', color: '#F58220', url: 'https://doaj.org',                     desc: 'Open-access journals, up to 1,000 records per query',      integrated: true },
      ],
    },
    {
      heading: 'Not available \u2014 API restrictions',
      note: 'These databases were tested but cannot be used from a browser due to CORS restrictions or API errors. Use them externally via their websites.',
      items: [
        { label: 'arXiv',            abbr: 'aX', color: '#B31B1B', url: 'https://arxiv.org',                    desc: 'Open-access preprint server' },
        { label: 'Semantic Scholar', abbr: 'SS', color: '#1857A4', url: 'https://www.semanticscholar.org',      desc: 'AI-assisted academic search engine' },
      ],
    },
    {
      heading: 'Major citation indexes',
      note: 'Subscription-based or access-restricted databases \u2014 open externally.',
      items: [
        { label: 'Web of Science',   abbr: 'WS', color: '#1C5FAD', url: 'https://www.webofscience.com',         desc: 'Clarivate multidisciplinary citation index' },
        { label: 'Google Scholar',   abbr: 'GS', color: '#4285F4', url: 'https://scholar.google.com',           desc: 'Free scholarly search across sources' },
        { label: 'JSTOR',            abbr: 'JS', color: '#9B2020', url: 'https://www.jstor.org',                desc: 'Journal and primary-source archive' },
        { label: 'ProQuest',         abbr: 'PQ', color: '#4E2587', url: 'https://www.proquest.com',             desc: 'Databases for dissertations and news' },
        { label: 'Dimensions',       abbr: 'Di', color: '#5B6BD5', url: 'https://app.dimensions.ai',            desc: 'Publications, grants and patents, linked (free tier)' },
      ],
    },
    {
      heading: 'Subject databases — social sciences & economics',
      note: 'Discipline-specific indexes and working-paper series. Several are licensed through your library — sign in via your institution.',
      items: [
        { label: 'EBSCOhost',        abbr: 'EB', color: '#1B5E91', url: 'https://research.ebsco.com',           desc: 'SocINDEX, Business Source and more (institutional login)' },
        { label: 'APA PsycInfo',     abbr: 'Ps', color: '#2C4D8E', url: 'https://www.apa.org/pubs/databases/psycinfo', desc: 'Behavioural and social science literature' },
        { label: 'ERIC',             abbr: 'ER', color: '#0D6E6E', url: 'https://eric.ed.gov/',                 desc: 'Education research, open access' },
        { label: 'SSOAR',            abbr: 'SO', color: '#A5143C', url: 'https://www.ssoar.info',               desc: 'Social Science Open Access Repository (GESIS)' },
        { label: 'EconBiz',          abbr: 'EZ', color: '#E2001A', url: 'https://www.econbiz.de',               desc: 'Economics and business literature (ZBW)' },
        { label: 'RePEc / IDEAS',    abbr: 'Re', color: '#3E6D9C', url: 'https://ideas.repec.org',              desc: 'Economics working papers and articles' },
        { label: 'SSRN',             abbr: 'SR', color: '#0060A9', url: 'https://www.ssrn.com',                 desc: 'Preprints in social sciences and law' },
        { label: 'NBER',             abbr: 'NB', color: '#1F3A60', url: 'https://www.nber.org/papers',          desc: 'US economics working papers' },
        { label: 'IZA',              abbr: 'IZ', color: '#00508C', url: 'https://www.iza.org/publications/dp',  desc: 'Labour economics discussion papers' },
      ],
    },
    {
      heading: 'Open access & open indexes',
      note: 'Free to search without an account. Useful for locating full texts and for cross-checking coverage.',
      items: [
        { label: 'CORE',             abbr: 'CO', color: '#B75400', url: 'https://core.ac.uk',                   desc: 'Aggregated open-access full texts' },
        { label: 'BASE',             abbr: 'BA', color: '#2A6F97', url: 'https://www.base-search.net',          desc: 'Institutional repositories worldwide' },
        { label: 'The Lens',         abbr: 'Le', color: '#1A7F8E', url: 'https://www.lens.org',                 desc: 'Open scholarly and patent search' },
        { label: 'Europe PMC',       abbr: 'EP', color: '#20699C', url: 'https://europepmc.org',                desc: 'Life-science literature, many full texts' },
      ],
    },
    {
      heading: 'Publisher platforms',
      note: 'Full-text platforms of major publishers — useful once a record is found; not a substitute for a cross-publisher index.',
      items: [
        { label: 'ScienceDirect',    abbr: 'SD', color: '#EB6500', url: 'https://www.sciencedirect.com',        desc: 'Elsevier journals and books' },
        { label: 'SpringerLink',     abbr: 'SL', color: '#0F4C81', url: 'https://link.springer.com',            desc: 'Springer Nature journals and books' },
        { label: 'Wiley Online Library', abbr: 'Wi', color: '#1B3F6B', url: 'https://onlinelibrary.wiley.com',  desc: 'Wiley journals and books' },
        { label: 'Taylor & Francis', abbr: 'TF', color: '#1E4E79', url: 'https://www.tandfonline.com',          desc: 'Taylor & Francis Online journals' },
        { label: 'SAGE Journals',    abbr: 'SG', color: '#2F5597', url: 'https://journals.sagepub.com',         desc: 'Social science and humanities journals' },
        { label: 'IEEE Xplore',      abbr: 'IE', color: '#00629B', url: 'https://ieeexplore.ieee.org',          desc: 'Engineering and computer science' },
        { label: 'ACM Digital Library', abbr: 'AC', color: '#0085CA', url: 'https://dl.acm.org',               desc: 'Computing literature' },
      ],
    },
    {
      heading: 'Discovery & AI tools',
      note: 'Literature discovery, citation mapping, and AI-assisted research tools. Treat their output as a lead, not as a search result for your PRISMA count.',
      items: [
        { label: 'Elicit',           abbr: 'El', color: '#7C4DFF', url: 'https://elicit.com',                   desc: 'AI assistant for research workflows' },
        { label: 'Consensus',        abbr: 'Cs', color: '#2B6CB0', url: 'https://consensus.app',                desc: 'AI search that summarises study findings' },
        { label: 'scite',            abbr: 'Si', color: '#E0457B', url: 'https://scite.ai',                     desc: 'Shows whether citations support or dispute' },
        { label: 'Litmaps',          abbr: 'Lm', color: '#00897B', url: 'https://www.litmaps.com',              desc: 'Citation-network visualisation tool' },
        { label: 'Connected Papers', abbr: 'CP', color: '#2D7DD2', url: 'https://www.connectedpapers.com',      desc: 'Graph view of related papers' },
        { label: 'ResearchRabbit',   abbr: 'RR', color: '#16A34A', url: 'https://www.researchrabbit.ai',        desc: 'Follow citation trails from seed papers' },
        { label: 'Inciteful',        abbr: 'In', color: '#6B46C1', url: 'https://inciteful.xyz',                desc: 'Citation-graph search from a paper set' },
      ],
    },
    {
      heading: 'Research community & identifiers',
      note: 'Researcher profiles, paper sharing, and persistent identifiers.',
      items: [
        { label: 'ResearchGate',     abbr: 'RG', color: '#00CCBB', url: 'https://www.researchgate.net',         desc: 'Research network and profile platform' },
        { label: 'Academia.edu',     abbr: 'Ac', color: '#41A85F', url: 'https://www.academia.edu',             desc: 'Academic paper sharing community' },
        { label: 'ORCID',            abbr: 'OR', color: '#A6CE39', url: 'https://orcid.org',                    desc: 'Persistent researcher identifier registry' },
      ],
    },
  ];

  // Only with consent: the switch "Logos" in the Databases view (off by default), since
  // every logo request shows Google the visitor's IP address.
  const DB_LOGOS_KEY = 'slr-db-logos';
  const dbLogosOn = () => { try { return localStorage.getItem(DB_LOGOS_KEY) === '1'; } catch (_) { return false; } };

  // Logos der Datenbanken. Sie werden beim Anzeigen von Googles Favicon-Dienst geholt
  // (nichts wird gespeichert) und ueber das Buchstabenkuerzel gelegt; app-ui.js
  // (initDbLogos) schaltet sie sichtbar, sobald ein echtes Bild da ist (Googles
  // Platzhalter ist nur 16 px gross und zaehlt nicht). Dienste, fuer die der Favicon-
  // Dienst nichts hat, bekommen die Adresse ihres Mutterhauses; wo trotzdem kein
  // Logo kommt (u.a. Scopus: sperrt Abrufe von aussen), bleibt das Kuerzel.
  const LOGO_HOST = {
    'ieeexplore.ieee.org': 'ieee.org',
    'www.webofscience.com': 'clarivate.com',
    'www.lens.org': 'about.lens.org',
    'research.ebsco.com': 'ebsco.com',
    'www.tandfonline.com': 'taylorandfrancis.com',
    'orcid.org': 'info.orcid.org',
  };
  function dbLogoImg(url) {
    if (!dbLogosOn()) return '';
    let host = '';
    try { host = new URL(url).hostname; } catch (_) { return ''; }
    const use = LOGO_HOST[host] || host;
    const src = 'https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=http://' + encodeURIComponent(use) + '&size=64';
    return `<img src="${src}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  }

  // Which databases were opened or searched through this app, and when. Kept on
  // this device only; feeds the "Recently used" sort of the Databases view.
  const DB_USED_KEY = 'slr-db-used';
  function dbUsedMap() {
    try { const v = JSON.parse(localStorage.getItem(DB_USED_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; }
    catch (_) { return {}; }
  }
  function markDbUsed(label) {
    if (!label) return;
    try { const m = dbUsedMap(); m[label] = Date.now(); localStorage.setItem(DB_USED_KEY, JSON.stringify(m)); } catch (_) { /* storage blocked */ }
  }
  function relTime(ts) {
    const d = Math.floor((Date.now() - ts) / 86400000);
    if (d <= 0) return 'today';
    if (d === 1) return 'yesterday';
    if (d < 30) return d + ' days ago';
    const m = Math.floor(d / 30);
    return m < 12 ? m + ' month' + (m > 1 ? 's' : '') + ' ago' : 'over a year ago';
  }

  function renderDatabases(container) {
    const renderDbLogo = (db) => `<span class="db-card-badge-fallback">${esc(db.abbr)}</span>${dbLogoImg(db.url)}`;
    const SORTS = [['type', 'By type'], ['az', 'A\u2013Z'], ['za', 'Z\u2013A'], ['recent', 'Recently used']];
    let sort = 'type';
    try { const v = localStorage.getItem('slr-db-sort'); if (SORTS.some(x => x[0] === v)) sort = v; } catch (_) { /* default */ }
    const used = dbUsedMap();
    let view = 'list';
    try { if (localStorage.getItem('slr-db-view') === 'cards') view = 'cards'; } catch (_) { /* default */ }

    // One card for every sort order and both views: logo, name, description; the
    // "In-app" pill sits at the right edge of the card.
    function makeCard(db) {
      return `
      <a class="db-card${db.integrated ? ' db-card--integrated' : ''}" href="${esc(db.url)}" target="_blank" rel="noopener noreferrer"
         style="--db-color:${esc(db.color)}" data-db-label="${esc(db.label)}">
        <div class="db-card-badge" title="${esc(db.label)}" aria-label="${esc(db.label)}">${renderDbLogo(db)}</div>
        <div class="db-card-body">
          <div class="db-card-name">${esc(db.label)}</div>
          <div class="db-card-desc" title="${esc(db.desc)}">${esc(db.desc)}</div>
        </div>
        ${db.integrated ? '<span class="db-integrated-pill">In-app</span>' : ''}
      </a>`;
    }

    const flat = DB_GROUPS.flatMap(g => g.items.map(it => Object.assign({}, it, { _type: g.heading.split(' \u2014 ')[0] })));
    const byName = (p, q) => p.label.localeCompare(q.label, undefined, { sensitivity: 'base' });
    let groupSections;
    if (sort === 'type') {
      groupSections = DB_GROUPS.map(g => `
      <div class="databases-section">
        <h3 class="databases-section-heading">${esc(g.heading)}</h3>
        ${g.note ? `<p class="databases-section-note">${esc(g.note)}</p>` : ''}
        <div class="databases-grid db-view-${view}">${g.items.map(makeCard).join('')}</div>
      </div>`).join('');
    } else {
      let list, heading, note;
      if (sort === 'az') { list = flat.slice().sort(byName); heading = 'All databases \u2014 A to Z'; note = 'Every source in one list, sorted by name.'; }
      else if (sort === 'za') { list = flat.slice().sort((p, q) => byName(q, p)); heading = 'All databases \u2014 Z to A'; note = 'Every source in one list, sorted by name.'; }
      else {
        list = flat.slice().sort((p, q) => (used[q.label] || 0) - (used[p.label] || 0) || byName(p, q));
        heading = 'Recently used first';
        note = Object.keys(used).length
          ? 'Sources you opened here or searched through this app come first, newest on top; the rest follow alphabetically.'
          : 'Nothing opened yet. Sources you open here or search through this app will move to the top.';
      }
      groupSections = `
      <div class="databases-section">
        <h3 class="databases-section-heading">${esc(heading)}</h3>
        <p class="databases-section-note">${esc(note)}</p>
        <div class="databases-grid db-view-${view}">${list.map(makeCard).join('')}</div>
      </div>`;
    }

    const toolbar = `
        <div class="databases-toolbar">
          <select class="filter-select" id="db-sort" title="Sort databases" aria-label="Sort databases">
            ${SORTS.map(([k, t]) => `<option value="${k}"${k === sort ? ' selected' : ''}>${t}</option>`).join('')}
          </select>
          <div class="segc" role="group" aria-label="View">
            <button type="button" data-db-view="list" aria-pressed="${view === 'list'}" title="Show as a list">${SLRIcons.rows}<span class="db-view-label">List</span></button>
            <button type="button" data-db-view="cards" aria-pressed="${view === 'cards'}" title="Show as cards">${SLRIcons.grid}<span class="db-view-label">Cards</span></button>
          </div>
          <label class="stufen-alle databases-logos" title="Logos come from Google's favicon service, which then sees your IP address. Off: abbreviations, nothing is loaded.">
            <span>Logos</span><input type="checkbox" class="stufen-sw" id="db-logos"${dbLogosOn() ? ' checked' : ''}>
          </label>
        </div>`;

    container.innerHTML = `
      <div class="databases-view">
        ${toolbar}

        ${groupSections}

        <div class="databases-section">
          <h3 class="databases-section-heading">Reference Managers</h3>
          <p class="databases-section-note">Use your preferred reference manager to import the final corpus and manage citations for your research paper.</p>
          <div class="databases-grid db-view-${view}">
            <button class="db-card" id="db-zotero-btn" style="--db-color:#CC2936" title="Opens Zotero if it is installed on this device — otherwise nothing happens">
              <div class="db-card-badge" title="Zotero" aria-label="Zotero">${renderDbLogo({ label: 'Zotero', abbr: 'Zo', url: 'https://www.zotero.org' })}</div>
              <div class="db-card-body">
                <div class="db-card-name">Zotero</div>
                <div class="db-card-desc">Opens the desktop app, if installed</div>
              </div>
            </button>
            <button class="db-card" id="db-citavi-btn" style="--db-color:#005A9E" title="Opens Citavi if it is installed on this device (Windows only) — otherwise nothing happens">
              <div class="db-card-badge" title="Citavi" aria-label="Citavi">${renderDbLogo({ label: 'Citavi', abbr: 'Ci', url: 'https://www.citavi.com' })}</div>
              <div class="db-card-body">
                <div class="db-card-name">Citavi</div>
                <div class="db-card-desc">Opens the desktop app, if installed (Windows)</div>
              </div>
            </button>
          </div>
        </div>
      </div>`;

    container.querySelectorAll('[data-db-view]').forEach(btn => btn.addEventListener('click', () => {
      try { localStorage.setItem('slr-db-view', btn.dataset.dbView); } catch (_) { /* default next time */ }
      renderDatabases(container);
    }));
    container.querySelector('#db-sort').addEventListener('change', e => {
      try { localStorage.setItem('slr-db-sort', e.target.value); } catch (_) { /* default next time */ }
      renderDatabases(container);
      container.querySelector('#db-sort').focus();
    });
    container.querySelector('#db-logos').addEventListener('change', e => {
      try { localStorage.setItem(DB_LOGOS_KEY, e.target.checked ? '1' : '0'); } catch (_) { /* stays off */ }
      renderDatabases(container);
      container.querySelector('#db-logos').focus();
    });
    // Opening a source through its card counts as using it (the page itself loads in a new tab).
    container.querySelectorAll('a.db-card[data-db-label]').forEach(a => a.addEventListener('click', () => markDbUsed(a.dataset.dbLabel)));

    container.querySelector('#db-zotero-btn').addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.style.display = 'none';
      frame.src = 'zotero://select/library';
      document.body.appendChild(frame);
      setTimeout(() => document.body.removeChild(frame), 2000);
    });
    container.querySelector('#db-citavi-btn').addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.style.display = 'none';
      frame.src = 'citavi://';
      document.body.appendChild(frame);
      setTimeout(() => document.body.removeChild(frame), 2000);
    });
  }


  //  Search view 

  // Field codes for Scopus query syntax
  //  Field codes per database 
  // mode: 'wrap'    inserts CODE() with cursor inside parens  (Scopus functions)
  // mode: 'append'  inserts CODE after cursor (PubMed field tags, e.g. term[TIAB])
  // mode: 'insert'  inserts CODE + space at cursor (operators, wildcards, OA filters)
  const FIELD_CODES_BY_DB = {

    //  Scopus 
    scopus: [
      { group: 'Operators', mode: 'insert', fields: [
        { code: 'AND',   desc: 'Boolean AND  both terms required' },
        { code: 'OR',    desc: 'Boolean OR  either term' },
        { code: 'NOT',   desc: 'Boolean NOT  exclude term' },
        { code: '(',     desc: 'Open grouping parenthesis' },
        { code: ')',     desc: 'Close grouping parenthesis' },
        { code: 'W/n',   desc: 'Within n words (e.g. W/3)' },
        { code: 'PRE/n', desc: 'Precedes by n words (e.g. PRE/3)' },
      ]},
      { group: 'Wildcards', mode: 'insert', fields: [
        { code: '*',  desc: 'Zero or more characters (e.g. comput*)' },
        { code: '?',  desc: 'Exactly one character (e.g. wom?n)' },
        { code: '#',  desc: 'Zero or one character (e.g. colo#r)' },
        { code: '""', desc: 'Exact phrase (e.g. "machine learning")' },
        { code: '{}', desc: 'Exact string match' },
      ]},
      { group: 'Content', mode: 'wrap', fields: [
        { code: 'TITLE-ABS-KEY',      desc: 'Title, abstract & keywords (most common)' },
        { code: 'TITLE-ABS-KEY-AUTH', desc: 'Title, abstract, keywords & author' },
        { code: 'TITLE-ABS',          desc: 'Title and abstract' },
        { code: 'TITLE',              desc: 'Article title' },
        { code: 'ABS',                desc: 'Abstract' },
        { code: 'KEY',                desc: 'Author keywords' },
        { code: 'AUTHKEY',            desc: 'Author-assigned keywords' },
        { code: 'INDEXTERMS',         desc: 'Index terms' },
        { code: 'ALL',                desc: 'All fields' },
      ]},
      { group: 'Author', mode: 'wrap', fields: [
        { code: 'AUTH',          desc: 'Author name' },
        { code: 'AUTHCOLLAB',    desc: 'Collaborative author' },
        { code: 'AUTHFIRST',     desc: 'First author' },
        { code: 'AUTHLASTNAME',  desc: 'Author last name' },
        { code: 'AUTHOR-NAME',   desc: 'Author full name' },
        { code: 'FIRSTAUTH',     desc: 'First author (alt)' },
        { code: 'AU-ID',         desc: 'Author Scopus ID' },
        { code: 'ORCID',         desc: 'Author ORCID' },
        { code: 'EDITOR',        desc: 'Editor name' },
        { code: 'EDFIRST',       desc: 'First editor' },
        { code: 'EDLASTNAME',    desc: 'Editor last name' },
      ]},
      { group: 'Affiliation', mode: 'wrap', fields: [
        { code: 'AFFIL',         desc: 'Affiliation name' },
        { code: 'AFFILCITY',     desc: 'Affiliation city' },
        { code: 'AFFILCOUNTRY',  desc: 'Affiliation country' },
        { code: 'AF-ID',         desc: 'Affiliation Scopus ID' },
        { code: 'AFFILORG',      desc: 'Affiliation organization' },
      ]},
      { group: 'Source', mode: 'wrap', fields: [
        { code: 'SRCTITLE',      desc: 'Journal / source title' },
        { code: 'EXACTSRCTITLE', desc: 'Exact source title match' },
        { code: 'ISSN',          desc: 'ISSN (print)' },
        { code: 'ISSNP',         desc: 'ISSN (print, alt)' },
        { code: 'EISSN',         desc: 'ISSN (electronic)' },
        { code: 'ISBN',          desc: 'ISBN' },
        { code: 'SRCTYPE',       desc: 'Source type (j, b, p, ...)' },
        { code: 'SRCID',         desc: 'Source Scopus ID' },
        { code: 'PUBYEAR',       desc: 'Publication year' },
        { code: 'PUBDATETXT',    desc: 'Publication date text' },
        { code: 'VOLUME',        desc: 'Volume' },
        { code: 'ISSUE',         desc: 'Issue' },
        { code: 'CODEN',         desc: 'CODEN' },
        { code: 'BOOKPUB',       desc: 'Book publisher' },
        { code: 'WEBSITE',       desc: 'Website' },
        { code: 'PMID',          desc: 'PubMed ID' },
      ]},
      { group: 'Document', mode: 'wrap', fields: [
        { code: 'DOCTYPE',       desc: 'Document type (ar, re, ch, ...)' },
        { code: 'DOI',           desc: 'DOI' },
        { code: 'EID',           desc: 'Scopus EID' },
        { code: 'ARTNUM',        desc: 'Article number' },
        { code: 'PAGEFIRST',     desc: 'First page' },
        { code: 'PAGELAST',      desc: 'Last page' },
        { code: 'PAGES',         desc: 'Page range' },
        { code: 'LANGUAGE',      desc: 'Language' },
        { code: 'OA',            desc: 'Open access (all, gold, ...)' },
        { code: 'INDEX',         desc: 'Indexed in (Medline, ...)' },
        { code: 'LOAD-DATE',     desc: 'Load date (Scopus)' },
      ]},
      { group: 'Funding', mode: 'wrap', fields: [
        { code: 'FUND-ALL',      desc: 'Any funding field' },
        { code: 'FUND-SPONSOR',  desc: 'Funding sponsor name' },
        { code: 'FUND-NO',       desc: 'Funding grant number' },
        { code: 'FUND-ACR',      desc: 'Funding acronym' },
      ]},
      { group: 'Conference', mode: 'wrap', fields: [
        { code: 'CONF',          desc: 'Conference name or location' },
        { code: 'CONFNAME',      desc: 'Conference name' },
        { code: 'CONFLOC',       desc: 'Conference location' },
        { code: 'CONFSPONSORS',  desc: 'Conference sponsors' },
      ]},
      { group: 'Chemical', mode: 'wrap', fields: [
        { code: 'CHEM',          desc: 'Chemical name' },
        { code: 'CHEMNAME',      desc: 'Chemical substance name' },
        { code: 'CASREGNUMBER',  desc: 'CAS registry number' },
        { code: 'MANUFACTURER',  desc: 'Manufacturer' },
        { code: 'TRADENAME',     desc: 'Trade name' },
        { code: 'SEQBANK',       desc: 'Sequence bank' },
        { code: 'SEQNUMBER',     desc: 'Sequence number' },
      ]},
      { group: 'References', mode: 'wrap', fields: [
        { code: 'REF',           desc: 'Reference (title, author, ...)' },
        { code: 'REFTITLE',      desc: 'Referenced article title' },
        { code: 'REFAUTH',       desc: 'Referenced author' },
        { code: 'REFSRCTITLE',   desc: 'Referenced source title' },
        { code: 'REFPUBYEAR',    desc: 'Referenced publication year' },
        { code: 'REFPAGE',       desc: 'Referenced page' },
        { code: 'REFPAGEFIRST',  desc: 'Referenced first page' },
        { code: 'REFARTNUM',     desc: 'Referenced article number' },
      ]},
      { group: 'Subject Area', mode: 'wrap', fields: [
        { code: 'SUBJAREA',  desc: 'Subject area code' },
        { code: 'MULT',      desc: 'Multidisciplinary' },
        { code: 'MEDI',      desc: 'Medicine' },
        { code: 'NURS',      desc: 'Nursing' },
        { code: 'DENT',      desc: 'Dentistry' },
        { code: 'VETE',      desc: 'Veterinary' },
        { code: 'HEAL',      desc: 'Health professions' },
        { code: 'BIOC',      desc: 'Biochemistry' },
        { code: 'IMMU',      desc: 'Immunology' },
        { code: 'NEUR',      desc: 'Neuroscience' },
        { code: 'PHAR',      desc: 'Pharmacology' },
        { code: 'AGRI',      desc: 'Agricultural & biological sciences' },
        { code: 'COMP',      desc: 'Computer science' },
        { code: 'ENGI',      desc: 'Engineering' },
        { code: 'CENG',      desc: 'Chemical engineering' },
        { code: 'ENVI',      desc: 'Environmental science' },
        { code: 'EART',      desc: 'Earth & planetary sciences' },
        { code: 'ENER',      desc: 'Energy' },
        { code: 'MATE',      desc: 'Materials science' },
        { code: 'PHYS',      desc: 'Physics & astronomy' },
        { code: 'MATH',      desc: 'Mathematics' },
        { code: 'ARTS',      desc: 'Arts & humanities' },
        { code: 'SOCI',      desc: 'Social sciences' },
        { code: 'PSYC',      desc: 'Psychology' },
        { code: 'ECON',      desc: 'Economics & finance' },
        { code: 'BUSI',      desc: 'Business & management' },
        { code: 'DECI',      desc: 'Decision sciences' },
      ]},
      { group: 'Limits', mode: 'insert', fields: [
        { code: 'BEF',  desc: 'Before date (e.g. BEF 2020)' },
        { code: 'AFT',  desc: 'After date (e.g. AFT 2015)' },
        { code: 'IS',   desc: 'Exact match operator' },
      ]},
    ],

    //  PubMed 
    // Syntax: term[FIELD]  field tag appended after the search term
    pubmed: [
      { group: 'Operators', mode: 'insert', fields: [
        { code: 'AND',   desc: 'Boolean AND  both terms required' },
        { code: 'OR',    desc: 'Boolean OR  either term' },
        { code: 'NOT',   desc: 'Boolean NOT  exclude term' },
        { code: '(',     desc: 'Open grouping parenthesis' },
        { code: ')',     desc: 'Close grouping parenthesis' },
      ]},
      { group: 'Wildcards', mode: 'insert', fields: [
        { code: '*',  desc: 'Truncation  zero or more chars (min 3 chars before *, e.g. learn*)' },
        { code: '""', desc: 'Exact phrase (e.g. "machine learning")' },
      ]},
      { group: 'Content', mode: 'append', fields: [
        { code: '[TIAB]', desc: 'Title + Abstract  most common field tag' },
        { code: '[TI]',   desc: 'Title only' },
        { code: '[AB]',   desc: 'Abstract only' },
        { code: '[tw]',   desc: 'Text Word  all searchable words in record' },
        { code: '[all]',  desc: 'All fields  broadest search' },
      ]},
      { group: 'MeSH', mode: 'append', fields: [
        { code: '[MeSH]',  desc: 'MeSH controlled vocabulary term (exact match)' },
        { code: '[MAJR]',  desc: 'MeSH major topic  primary focus of article' },
        { code: '[SH]',    desc: 'MeSH subheading qualifier' },
      ]},
      { group: 'Keywords', mode: 'append', fields: [
        { code: '[kw]', desc: 'Author-supplied keywords' },
      ]},
      { group: 'Author', mode: 'append', fields: [
        { code: '[au]',     desc: 'Author name (surname initials, e.g. smith j[au])' },
        { code: '[1au]',    desc: 'First (senior) author' },
        { code: '[lastau]', desc: 'Last author' },
        { code: '[auid]',   desc: 'Author identifier (ORCID, etc.)' },
        { code: '[ir]',     desc: 'Investigator / collaborator name' },
      ]},
      { group: 'Affiliation', mode: 'append', fields: [
        { code: '[ad]', desc: 'Author affiliation / institution name' },
      ]},
      { group: 'Source', mode: 'append', fields: [
        { code: '[ta]',  desc: 'Journal title or NLM abbreviation' },
        { code: '[is]',  desc: 'ISSN  print or electronic' },
        { code: '[vi]',  desc: 'Volume number' },
        { code: '[ip]',  desc: 'Issue / part number' },
      ]},
      { group: 'Document', mode: 'append', fields: [
        { code: '[pt]',  desc: 'Publication type (e.g. review[pt], clinical trial[pt])' },
        { code: '[la]',  desc: 'Language (e.g. english[la], french[la])' },
        { code: '[sb]',  desc: 'Subset filter (e.g. medline[sb])' },
        { code: '[uid]', desc: 'PubMed ID (PMID)' },
      ]},
      { group: 'Date', mode: 'append', fields: [
        { code: '[dp]',   desc: 'Publication date  range: 2019:2024[dp]' },
        { code: '[PDAT]', desc: 'Print publication date (alternative to [dp])' },
        { code: '[edat]', desc: 'Entrez date  when record was added to database' },
      ]},
    ],

    //  OpenAlex 
    // Plain search: keyword query (search= param). Filter mode: use filter-style
    // syntax (comma-separated conditions) which the app auto-detects.
    openalex: [
      { group: 'Operators', mode: 'insert', fields: [
        { code: 'AND',  desc: 'Boolean AND  both terms required' },
        { code: 'OR',   desc: 'Boolean OR  either term' },
        { code: 'NOT',  desc: 'Boolean NOT  exclude term' },
        { code: '(',    desc: 'Group terms' },
        { code: ')',    desc: 'Close group' },
      ]},
      { group: 'Wildcards', mode: 'insert', fields: [
        { code: '""', desc: 'Exact phrase (e.g. "machine learning")' },
      ]},
      { group: 'Filters', mode: 'insert', fields: [
        { code: 'title.search:',                            desc: 'Title contains keyword  e.g. title.search:deep learning' },
        { code: 'abstract.search:',                         desc: 'Abstract contains keyword' },
        { code: 'publication_year:>',                       desc: 'Published after year  e.g. publication_year:>2019' },
        { code: 'publication_year:<',                       desc: 'Published before year' },
        { code: 'type:article',                             desc: 'Articles only' },
        { code: 'type:book-chapter',                        desc: 'Book chapters only' },
        { code: 'open_access.is_oa:true',                   desc: 'Open access only' },
        { code: 'language:en',                              desc: 'English language only' },
        { code: 'primary_topic.field.id:',                  desc: 'Research field by number  e.g. primary_topic.field.id:33 (Social Sciences)' },
        { code: 'raw_author_name.search:',                  desc: 'Author name search  e.g. raw_author_name.search:bourdieu' },
      ]},
    ],

    //  Crossref
    // Relevance search over bibliographic metadata. No Boolean logic and no
    // field codes in the query itself — words are matched loosely.
    crossref: [
      { group: 'Phrases', mode: 'insert', fields: [
        { code: '""', desc: 'Keep words together. Crossref still ranks by relevance; this is not a strict phrase filter.' },
      ]},
    ],

    //  DOAJ
    // Elasticsearch query-string syntax on the article records.
    doaj: [
      { group: 'Operators', mode: 'insert', fields: [
        { code: 'AND', desc: 'Both terms required' },
        { code: 'OR',  desc: 'Either term' },
        { code: 'NOT', desc: 'Exclude term' },
        { code: '(',   desc: 'Group terms' },
        { code: ')',   desc: 'Close group' },
      ]},
      { group: 'Wildcards', mode: 'insert', fields: [
        { code: '""', desc: 'Exact phrase' },
        { code: '*',  desc: 'Truncation, e.g. automat*' },
      ]},
      { group: 'Fields', mode: 'insert', fields: [
        { code: 'bibjson.title:',            desc: 'Title' },
        { code: 'bibjson.abstract:',         desc: 'Abstract' },
        { code: 'bibjson.keywords:',         desc: 'Author keywords' },
        { code: 'bibjson.author.name:',      desc: 'Author name' },
        { code: 'bibjson.journal.title:',    desc: 'Journal title' },
        { code: 'bibjson.subject.term:',     desc: 'Subject classification term' },
        { code: 'bibjson.journal.language:', desc: 'Language code, e.g. EN' },
      ]},
    ],

  };

  // Database tab definitions  only working databases. color/abbr match
  // DB_GROUPS' "Integrated" entries (Databases view) exactly, so the
  // search-database selector reads as the same card design, just compact.
  const DB_TABS = [
    { key: 'scopus',    label: 'Scopus',    abbr: 'Sc', url: 'https://www.scopus.com', color: '#E47025', note: null },
    { key: 'pubmed',    label: 'PubMed',    abbr: 'PM', url: 'https://pubmed.ncbi.nlm.nih.gov', color: '#326599', note: 'Free  No key required' },
    { key: 'openalex',  label: 'OpenAlex',  abbr: 'OA', url: 'https://openalex.org', color: '#3ab09e', note: 'Free  No key required' },
    { key: 'crossref',  label: 'Crossref',  abbr: 'CR', url: 'https://search.crossref.org', color: '#3EB1C8', note: 'Free  relevance search, no Boolean logic' },
    { key: 'doaj',      label: 'DOAJ',      abbr: 'DJ', url: 'https://doaj.org', color: '#F58220', note: 'Free  open-access journals, max. 1,000 records per query' },
  ];

  // Welche Abfragesprache gerade gilt — steht klein neben der Ueberschrift
  // des Textfelds, damit beim Wechsel der Quelle sofort sichtbar ist, dass
  // sich auch die Syntax aendert.
  const DB_SYNTAX_NAMES = {
    scopus:   'Scopus Boolean syntax',
    pubmed:   'PubMed query syntax',
    openalex: 'OpenAlex keyword / filter syntax',
    crossref: 'Crossref relevance search',
    doaj:     'DOAJ query syntax',
  };

  // Hints per database (shown below the query textarea)
  // Was in der jeweiligen Datenbank in das Abfragefeld gehoert — als
  // ausgegrauter Vorschlag IM Feld, nicht als Hinweiskasten darunter. Der
  // Kasten sagte dasselbe, brauchte aber eine eigene Zeile und einen eigenen
  // Schliessknopf, und der Blick musste vom Eingabefeld weg.
  const DB_PLACEHOLDERS = {
    scopus:   'Scopus Boolean syntax — e.g. TITLE-ABS-KEY("machine learning") AND PUBYEAR > 2019',
    pubmed:   'PubMed query syntax — e.g. machine learning[Title] AND 2019:2024[PDAT]',
    openalex: 'Keyword search across title, abstract & full text — or filter syntax for precision, e.g. title.search:"deep learning",publication_year:>2019 (comma = AND)',
    crossref: 'Plain words, ranked by relevance — no AND/OR. Best for checking coverage or finding a known title, e.g. algorithmic management platform work',
    doaj:     'Boolean query on open-access articles — e.g. bibjson.title:"artificial intelligence" AND (labour OR labor)',
  };


  // Ein Jahresfeld mit eigenen Auf-/Ab-Knoepfen.
  //
  // Die Pfeilchen, die ein <input type="number"> selbst mitbringt, zeichnet
  // der Browser — sie folgen dem hellen Farbschema des Betriebssystems und
  // bleiben im dunklen Fenster hell. Ausserdem sehen sie in jedem Browser
  // anders aus. Diese hier sind zwei gewoehnliche Knoepfe und nehmen deshalb
  // die Farben der Anwendung an.
  function buildYearFieldHTML(id, wert, platzhalter, beschriftung) {
    return `
      <div class="year-field">
        <input class="year-input" id="${id}" type="number" inputmode="numeric"
               placeholder="${esc(String(platzhalter))}" min="1800" max="2100"
               aria-label="${esc(beschriftung)}" value="${esc(String(wert == null ? '' : wert))}">
        <span class="year-steps" aria-hidden="true">
          <button type="button" class="year-step" data-year-step="1" tabindex="-1">&#9650;</button>
          <button type="button" class="year-step" data-year-step="-1" tabindex="-1">&#9660;</button>
        </span>
      </div>`;
  }

  // Die Knoepfe zaehlen um eins; ein leeres Feld faengt beim Platzhalter an,
  // damit der erste Klick nicht im Jahr 1801 landet.
  function wireYearSteppers(container) {
    container.querySelectorAll('.year-field').forEach(feld => {
      const eingabe = feld.querySelector('.year-input');
      if (!eingabe) return;
      feld.querySelectorAll('[data-year-step]').forEach(knopf => {
        knopf.addEventListener('click', () => {
          if (eingabe.disabled) return;
          const schritt = parseInt(knopf.dataset.yearStep, 10) || 1;
          const start = parseInt(eingabe.value, 10);
          const grund = Number.isFinite(start)
            ? start
            : (parseInt(eingabe.placeholder, 10) || new Date().getFullYear());
          const min = parseInt(eingabe.min, 10) || 1800;
          const max = parseInt(eingabe.max, 10) || 2100;
          const neu = Math.max(min, Math.min(max, Number.isFinite(start) ? grund + schritt : grund));
          eingabe.value = String(neu);
          eingabe.dispatchEvent(new Event('input', { bubbles: true }));
          eingabe.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });
    });
  }

  function renderSearch(container, projectData, settings, search) {
    const db       = (search && search.db) || 'scopus';
    const query    = (search && search.query) || '';
    // null heisst: keine Obergrenze; dann bleibt das Feld leer und der
    // Platzhalter sagt, was das bedeutet.
    const maxRes   = (search && search.maxResults !== undefined)
      ? (search.maxResults === null ? '' : search.maxResults)
      : 500;
    // The saved choice only counts if the selected source offers it.
    const scopeVal    = (search && search.scope) || 'all';
    const scopeEff    = searchScopesFor(db).some(o => o.wert === scopeVal) ? scopeVal : 'all';
    const yearFromVal = (search && search.yearFrom) || '';
    const yearToVal   = (search && search.yearTo)   || '';
    const isSearch = !!(search && search.isSearching);
    const errMsg   = (search && search.error) || '';
    const lastCnt  = search && search.lastCount != null ? search.lastCount : null;

    // Scopus requires API key
    const noKey = db === 'scopus' && !(settings && settings.apiKey);

    // Field-code panel  db-specific
    const fcCodes = FIELD_CODES_BY_DB[db] || FIELD_CODES_BY_DB.scopus;
    const fcPanelHTML = fcCodes.map(g => {
      const gMode = g.mode || 'wrap';
      return `
      <div class="fc-group">
        <div class="fc-group-header">${esc(g.group)}</div>
        <div class="fc-chips">
          ${g.fields.map(f => `<button class="fc-chip" data-fc="${esc(f.code)}" data-fc-mode="${esc(f.mode || gMode)}" title="${esc(f.desc)}">${esc(f.code)}</button>`).join('')}
        </div>
      </div>`;
    }).join('');

    // Past query terms  deduplicated, sorted alphabetically
    const pastTerms = (projectData && projectData.queryHistory && projectData.queryHistory.terms) || [];
    const sortedTerms = [...new Set(pastTerms)].sort((a, b) => a.localeCompare(b));
    const termsHTML = sortedTerms.length > 0
      ? sortedTerms.map(t =>
          `<div class="search-term-row">
             <button class="search-term-item" data-term="${esc(t)}" title="Insert this term in quotes at the cursor">${esc(t)}</button>
             <button class="search-term-delete" data-delete-term="${esc(t)}" title="Delete this saved term" aria-label="Delete saved term">${SLRIcons.trash}</button>
           </div>`
        ).join('')
      : `<p class="search-terms-empty">Previous search terms from this project will appear here.</p>`;

    // DB tabs  styled like a compact .db-card (Databases view): colored
    // left border + abbreviation badge, same --db-color custom property.
    const tabsHTML = DB_TABS.map(t => `
      <button type="button" class="search-db-card${db === t.key ? ' active' : ''}" data-db="${esc(t.key)}"
              style="--db-color:${esc(t.color)}" title="${esc(t.label)}${t.note ? ' — ' + esc(t.note) : ''}">
        <span class="search-db-card-badge"><span class="db-abbr">${esc(t.abbr)}</span>${dbLogoImg(t.url)}</span>
        <span class="search-db-card-name">${esc(t.label)}</span>
      </button>`
    ).join('');

    // Hint box
    // Scopus key warning
    const keyWarnHTML = (db === 'scopus' && noKey)
      ? `<div class="search-notice search-notice-warn">${SLRIcons.warning}
           <span>No Scopus API key configured.
           <button class="link-btn" id="search-go-settings">Open Settings</button> to add one.</span>
         </div>`
      : '';

    // Progress / status
    //
    // Waehrend des Laufs steht hier nichts mehr: Der Fortschritt wird in der
    // Fussleiste gezeigt — mit Ladekreis, Prozentzahl und "x von y" —, und
    // zwar in jeder Ansicht, nicht nur auf dieser Seite. Ein zweiter Balken
    // an dieser Stelle waere dieselbe Auskunft ein zweites Mal, nur
    // ungenauer.
    let statusHTML = '';
    if (isSearch) {
      statusHTML = '';
    } else if (errMsg) {
      statusHTML = `<div class="search-notice search-notice-error">${SLRIcons.warning}<span>${esc(errMsg)}</span></div>`;
    } else if (lastCnt !== null) {
      statusHTML = `<div class="search-notice search-notice-success">${SLRIcons.check}
        <span>Search complete  <strong>${lastCnt}</strong> result${lastCnt !== 1 ? 's' : ''} saved to project.</span></div>`;
    }

    const placeholder = DB_PLACEHOLDERS[db] || '';

    // Die beiden Schubladen merken sich ihre Stellung selbst. Vorgabe haengt
    // an der Bildschirmbreite — am Telefon zu, am Desktop offen —, aber nur
    // beim ersten Mal; danach entscheidet der Nutzer.
    const isNarrow = window.matchMedia('(max-width: 900px)').matches;
    const drawerOpen = (key, fallback) => {
      let saved = null;
      try { saved = localStorage.getItem('slr-search-drawer2-' + key); } catch (_) { /* privates Fenster */ }
      return saved === null ? fallback : saved === '1';
    };
    // Beide von Anfang an offen — auch am Telefon. Sie sind der Grund, warum
    // die Ansicht drei Spalten hat; zugeklappt muesste man sie erst suchen.
    // Wer sie zumacht, findet sie beim naechsten Mal zu (drawerOpen liest den
    // gemerkten Stand und faellt nur ohne einen auf die Vorgabe zurueck).
    // Am Telefon und auf schmalen Tablets sind sie von Anfang an zugeklappt
    // (die Quelle und die Abfrage sollen ohne Rollen im Bild stehen); der
    // Schluessel hat ein "2", damit ein frueher gemerktes "offen" die neue
    // Vorgabe nicht uebersteuert. Ab 1024 px stehen sie ohnehin offen.
    const fcOpen    = drawerOpen('field-codes', !isNarrow);
    const termsOpen = drawerOpen('past-terms', !isNarrow);
    const fcCount   = fcCodes.reduce((n, g) => n + g.fields.length, 0);

    // Eine Spalte, auf jeder Breite dieselbe: Quelle -> Abfrage -> Suchen,
    // darunter die Helfer. Kein `order`-Umsortieren, keine eigene
    // Mobilfassung — der Unterschied zwischen Telefon und Desktop ist die
    // Breite der Spalte, nicht ihr Aufbau.
    container.innerHTML = `
      <div class="search-view">
        <div class="search-page">

          <div class="search-main">
          <div class="search-step">
            <div class="search-step-label">Source</div>
            <div class="search-db-tabs" id="search-db-tabs">${tabsHTML}</div>
          </div>

          <div class="search-composer">
            <div class="search-composer-head">
              <label class="search-step-label" for="search-query">Query</label>
              <span class="search-composer-syntax">${esc(DB_SYNTAX_NAMES[db] || '')}</span>
              <button type="button" class="btn-secondary btn-sm search-qb-btn" id="search-qb-btn"
                      title="Build the query from concepts and synonyms, for one or all databases" ${isSearch ? 'disabled' : ''}>
                Query Creator
              </button>
            </div>

            <div class="search-textarea-wrap">
              <textarea class="search-textarea" id="search-query" rows="2"
                placeholder="${esc(placeholder)}"
                ${isSearch ? 'disabled' : ''}>${esc(query)}</textarea>
              <!-- Eigener Griff statt der Browserecke: Die native Ecke einer
                   Textarea reagiert auf der Maus, aber nicht auf einen Finger —
                   auf dem Tablet liesse sich das Feld sonst gar nicht ziehen.
                   Dieser hier haengt an Pointer-Ereignissen und gilt fuer
                   beides. -->
              <div class="search-textarea-grip" id="search-query-grip"
                   role="separator" aria-orientation="horizontal"
                   aria-label="Drag to resize the query field"
                   title="Drag to resize"></div>
            </div>

            <!-- Warnungen bleiben direkt am Feld: Ohne Schluessel laeuft die
                 Suche gar nicht, das ist keine Erlaeuterung, sondern ein
                 Hindernis. Die beiden Erlaeuterungen stehen unter der
                 Bedienzeile, siehe unten. -->
            ${keyWarnHTML}

            <div class="search-actions">
              <div class="search-field search-field--scope">
                <label class="search-field-label" for="search-scope">Search in</label>
                <select class="filter-select" id="search-scope" ${isSearch ? 'disabled' : ''}
                        title="Where in a record the words are looked for. The list belongs to the selected source.">
                  ${searchScopesFor(db).map(o =>
                    `<option value="${o.wert}"${scopeEff === o.wert ? ' selected' : ''}>${o.label}</option>`
                  ).join('')}
                </select>
              </div>

              <div class="search-field">
                <label class="search-field-label" for="search-year-from">Years</label>
                <div class="search-year-pair">
                  ${buildYearFieldHTML('search-year-from', yearFromVal, 1900, 'Earliest publication year')}
                  <span class="year-dash">–</span>
                  ${buildYearFieldHTML('search-year-to', yearToVal, new Date().getFullYear(), 'Latest publication year')}
                </div>
              </div>

              <div class="search-field">
                <label class="search-field-label" for="search-max">Max results</label>
                <div class="search-max-stepper">
                  <button type="button" class="search-step-btn" data-step="-1"
                          aria-label="Lower the result limit" ${isSearch ? 'disabled' : ''}>&minus;</button>
                  <input class="form-input" id="search-max" type="number"
                    min="1" max="10000" step="50" placeholder="No limit"
                    title="Leave empty for no limit — everything the database returns"
                    value="${esc(String(maxRes))}"
                    ${isSearch ? 'disabled' : ''}>
                  <button type="button" class="search-step-btn" data-step="1"
                          aria-label="Raise the result limit" ${isSearch ? 'disabled' : ''}>+</button>
                </div>
              </div>
            </div>

            ${statusHTML}
          </div>
          </div>

          <div class="search-run-row">
            ${isSearch
              ? `<button class="btn-primary search-run-btn" id="search-cancel-btn">Cancel</button>`
              : `<button class="btn-primary search-run-btn" id="search-run-btn" ${noKey ? 'disabled' : ''}>
                   ${SLRIcons.search} Run search
                 </button>`
            }
          </div>

          <details class="search-drawer" data-drawer="field-codes"${fcOpen ? ' open' : ''}>
            <summary class="search-drawer-summary">
              ${SLRIcons.filter}
              <span class="search-drawer-title">Field codes</span>
              <span class="search-drawer-count">${fcCount}</span>
            </summary>
            <div class="search-drawer-body">
              <input class="form-input search-fc-filter" id="search-fc-filter" type="search"
                     placeholder="Filter field codes…" aria-label="Filter field codes">
              <div class="fc-list" id="search-fc-list">${fcPanelHTML}</div>
              <p class="search-fc-empty" id="search-fc-empty" hidden>No field code matches that filter.</p>
            </div>
          </details>

          <details class="search-drawer" data-drawer="past-terms"${termsOpen ? ' open' : ''}>
            <summary class="search-drawer-summary">
              ${SLRIcons.history}
              <span class="search-drawer-title">Saved terms</span>
              <span class="search-drawer-count">${sortedTerms.length}</span>
            </summary>
            <div class="search-drawer-body">
              <input class="form-input search-fc-filter" id="search-term-filter" type="search"
                     placeholder="Filter saved terms&hellip;" aria-label="Filter saved terms">
              <div class="search-terms-list" id="search-terms-list">${termsHTML}</div>
              <p class="search-fc-empty" id="search-term-empty" hidden>No saved term matches that filter.</p>
            </div>
          </details>

        </div>
      </div>`;

    // Wire: DB tabs
    container.querySelectorAll('.search-db-card').forEach(btn => {
      btn.addEventListener('click', () => {
        const newDb = btn.dataset.db;
        if (SLRApp.state.search.db !== newDb) SLRApp.state.search.scope = 'all';
        if (SLRApp.state.search.db !== newDb) {
          SLRApp.state.search.db = newDb;
          renderSearch(container, SLRApp.state.projectData, SLRApp.state.settings, SLRApp.state.search);
        }
      });
    });

    // Schubladenstellung merken. Kein Neuzeichnen noetig — <details> klappt
    // von selbst auf und zu; hier wird nur festgehalten, was der Nutzer
    // entschieden hat.
    container.querySelectorAll('.search-drawer[data-drawer]').forEach(det => {
      // An open <details> reports "toggle" once when it is inserted; that is not a choice of the user
      let state = det.open;
      det.addEventListener('toggle', () => {
        if (det.open === state) return; state = det.open;
        // On wide windows both lists are held open (see below); only a choice made on a narrow one counts
        if (window.matchMedia('(min-width: 1024px)').matches) return;
        try { localStorage.setItem('slr-search-drawer2-' + det.dataset.drawer, det.open ? '1' : '0'); }
        catch (_) { /* privates Fenster: dann eben nur fuer diese Sitzung */ }
      });
    });

    // Filter ueber den Feldcodes. Bei Scopus sind es 166 Stueck in 26
    // Gruppen — ohne Filter findet man darin nichts, mit Filter ist die
    // Liste in zwei Anschlaegen auf das Gesuchte herunter. Eine Gruppe
    // verschwindet mit ihrer letzten sichtbaren Karte.
    // Dieselbe Bedienung wie bei den Feldcodes: tippen, und die Liste bleibt
    // auf dem, was passt. Bei ueber hundert gespeicherten Begriffen ist das
    // Suchen von Hand sonst laestiger als das Neutippen des Begriffs.
    const termFilter = container.querySelector('#search-term-filter');
    if (termFilter) {
      const zeilen = [...container.querySelectorAll('#search-terms-list .search-term-row')];
      const leerHinweisT = container.querySelector('#search-term-empty');
      termFilter.addEventListener('input', () => {
        const q = termFilter.value.trim().toLowerCase();
        let sichtbar = 0;
        zeilen.forEach(z => {
          const text = (z.querySelector('.search-term-item')?.textContent || '').toLowerCase();
          const passt = !q || text.includes(q);
          z.hidden = !passt;
          if (passt) sichtbar++;
        });
        if (leerHinweisT) leerHinweisT.hidden = sichtbar !== 0;
      });
    }

    const fcFilter = container.querySelector('#search-fc-filter');
    if (fcFilter) {
      const gruppen = [...container.querySelectorAll('#search-fc-list .fc-group')];
      const leerHinweis = container.querySelector('#search-fc-empty');
      fcFilter.addEventListener('input', () => {
        const q = fcFilter.value.trim().toLowerCase();
        let sichtbar = 0;
        gruppen.forEach(g => {
          const kopf = (g.querySelector('.fc-group-header')?.textContent || '').toLowerCase();
          let trefferInGruppe = 0;
          g.querySelectorAll('.fc-chip').forEach(chip => {
            const passt = !q
              || kopf.includes(q)
              || (chip.textContent || '').toLowerCase().includes(q)
              || (chip.getAttribute('title') || '').toLowerCase().includes(q);
            chip.hidden = !passt;
            if (passt) trefferInGruppe++;
          });
          g.hidden = trefferInGruppe === 0;
          sichtbar += trefferInGruppe;
        });
        if (leerHinweis) leerHinweis.hidden = sichtbar > 0;
      });
    }

    // Wire: Field code chips  mode-aware insertion
    container.querySelectorAll('.fc-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const ta = container.querySelector('#search-query');
        if (!ta) return;
        const fc   = chip.dataset.fc;
        const mode = chip.dataset.fcMode || 'wrap';
        let ins, cur;
        if (mode === 'wrap') {
          ins = fc + '()'; cur = ins.length - 1;   // cursor inside parens
        } else if (mode === 'append') {
          ins = fc; cur = ins.length;               // tag appended after term
        } else {
          ins = fc + ' '; cur = ins.length;         // insert operator/filter
        }
        const s = ta.selectionStart, e = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + ins + ta.value.slice(e);
        ta.selectionStart = ta.selectionEnd = s + cur;
        ta.focus();
      });
    });

    // Wire: past term clicks
    //
    // Der Begriff wird an der Schreibmarke EINGEFUEGT, nicht gegen die ganze
    // Abfrage getauscht. Vorher setzte ein Klick ta.value auf den Begriff und
    // loeschte damit alles, was schon dastand — man konnte eine Abfrage also
    // nicht aus mehreren gemerkten Begriffen zusammensetzen, obwohl genau das
    // der Zweck der Liste ist.
    //
    // In Anfuehrungszeichen, weil ein gemerkter Begriff aus mehreren Woertern
    // bestehen kann: machine learning ohne Anfuehrungszeichen sind fuer jede
    // der drei Datenbanken zwei durch UND verbundene Woerter, nicht die
    // Wendung. Die Anfuehrungszeichen sind zugleich das Merkmal, an dem die
    // Gegenrichtung neue Begriffe wiedererkennt (siehe extractQueryTerms).
    container.querySelectorAll('.search-term-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const ta = container.querySelector('#search-query');
        if (!ta) return;
        const roh = String(btn.dataset.term || '').trim();
        if (!roh) return;
        // Steht der Begriff schon in Anfuehrungszeichen, nicht noch einmal
        // welche darumsetzen; innenliegende werden entfernt, sonst endete die
        // Wendung mitten im Begriff.
        const begriff = /^".*"$/.test(roh) ? roh : '"' + roh.replace(/"/g, '') + '"';

        const s = ta.selectionStart, e = ta.selectionEnd;
        const davor = ta.value.slice(0, s), danach = ta.value.slice(e);
        // Ein Leerzeichen nur dort, wo sonst zwei Bestandteile zusammenkleben —
        // nicht hinter einer oeffnenden und nicht vor einer schliessenden
        // Klammer.
        const luftVorn   = davor  && !/[\s(]$/.test(davor);
        const luftHinten = danach && !/^[\s)]/.test(danach);
        const ins = (luftVorn ? ' ' : '') + begriff + (luftHinten ? ' ' : '');

        ta.value = davor + ins + danach;
        const pos = s + ins.length;
        ta.selectionStart = ta.selectionEnd = pos;
        ta.focus();
        // Damit das Feld mitwaechst und alles reagiert, was am Eingabefeld
        // haengt — ein von Hand gesetztes value loest von sich aus nichts aus.
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });

    container.querySelectorAll('.search-term-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const term = btn.dataset.deleteTerm || '';
        if (!term) return;
        const ok = await confirmDialog({ title: 'Delete saved term?', message: `"${term}" is removed from this project's saved terms. Past searches are not affected.`, confirmLabel: 'Delete', danger: true });
        if (ok) void SLRApp.deleteQueryTerm(term);
      });
    });

    const qbBtn = container.querySelector('#search-qb-btn');
    if (qbBtn) qbBtn.addEventListener('click', () => SLRQueryBuilder.open());

    // Wire: settings link
    const goSettings = container.querySelector('#search-go-settings');
    if (goSettings) goSettings.addEventListener('click', () => SLRApp.navigate('settings'));

    // Das Eingabefeld waechst mit dem Inhalt — bis der Nutzer selbst eine
    // Hoehe einstellt. Danach gilt seine.
    //
    // Woran das erkannt wird: Beide, das Mitwachsen und der Zug am Griff,
    // schreiben in style.height. Gemerkt wird deshalb der zuletzt selbst
    // gesetzte Wert; steht dort etwas anderes, war es die Hand des Nutzers.
    const queryFeld = container.querySelector('#search-query');
    if (queryFeld) {
      // Eine von Hand eingestellte Hoehe ueberlebt das naechste Neuzeichnen der
      // Ansicht. Ohne das schnappt das Feld bei jedem Ansichtswechsel auf zwei
      // Zeilen zurueck, was sich anfuehlt, als liesse es sich gar nicht ziehen.
      const HOEHE_KEY = 'slr-search-query-height';
      let selbstGesetzt = '';
      // Ohne eine von Hand eingestellte Hoehe fuellt das Feld den Platz, den
      // ihm die Spalte laesst — im Querformat also bis hinunter zum Suchknopf.
      // Sobald jemand zieht, gilt seine Hoehe, und das Fuellen hoert auf.
      const huelle = queryFeld.closest('.search-textarea-wrap');
      let vonHand = false;
      try {
        const gemerkt = localStorage.getItem(HOEHE_KEY);
        if (gemerkt && /^\d+px$/.test(gemerkt)) {
          queryFeld.style.height = gemerkt;
          vonHand = true;
        }
      } catch (_) { /* privates Fenster */ }
      if (huelle) huelle.classList.toggle('is-manual', vonHand);

      // Ein Zug am Griff aendert die Hoehe, ohne dass ein Ereignis dafuer
      // ausgeloest wuerde — deshalb der Beobachter. Was wir selbst gesetzt
      // haben, wird dabei uebergangen.
      if (typeof ResizeObserver === 'function') {
        let letzte = queryFeld.getBoundingClientRect().height;
        new ResizeObserver(() => {
          const jetzt = queryFeld.getBoundingClientRect().height;
          if (Math.abs(jetzt - letzte) < 1) return;
          letzte = jetzt;
          if (queryFeld.style.height && queryFeld.style.height !== selbstGesetzt) {
            try { localStorage.setItem(HOEHE_KEY, queryFeld.style.height); } catch (_) { /* egal */ }
          }
        }).observe(queryFeld);
      }
      // Das Mitwachsen hoert bei knapp der halben Fensterhoehe auf, sonst
      // schoebe eine sehr lange Abfrage den Suchknopf aus dem Bild. Von Hand
      // gilt diese Grenze NICHT — deshalb steht sie hier und nicht als
      // max-height im Stylesheet, wo sie auch das Ziehen gedeckelt haette.
      const mitwachsen = () => {
        // Im Fuellmodus bestimmt die Spalte die Hoehe, nicht der Inhalt.
        if (huelle && !huelle.classList.contains('is-manual')) return;
        if (queryFeld.style.height && queryFeld.style.height !== selbstGesetzt) return;
        const grenze = Math.round(window.innerHeight * 0.45);
        queryFeld.style.height = 'auto';
        queryFeld.style.height = Math.min(queryFeld.scrollHeight, grenze) + 'px';
        selbstGesetzt = queryFeld.style.height;
      };
      queryFeld.addEventListener('input', mitwachsen);

      // Der eigene Griff. Zieht in beide Richtungen, kennt eine Untergrenze
      // von einer Zeile und keine Obergrenze — die gilt nur fuers
      // automatische Mitwachsen.
      const griff = container.querySelector('#search-query-grip');
      if (griff) {
        let ziehtGerade = false, startY = 0, startH = 0;
        griff.addEventListener('pointerdown', ev => {
          // Beim Zugbeginn aus dem Fuellmodus heraus: die aktuelle Hoehe
          // festschreiben, sonst spraenge das Feld beim ersten Pixel.
          if (huelle && !huelle.classList.contains('is-manual')) {
            queryFeld.style.height = queryFeld.getBoundingClientRect().height + 'px';
            huelle.classList.add('is-manual');
          }
          ziehtGerade = true;
          startY = ev.clientY;
          startH = queryFeld.getBoundingClientRect().height;
          griff.classList.add('is-dragging');
          try { griff.setPointerCapture(ev.pointerId); } catch (_) { /* egal */ }
          ev.preventDefault();
        });
        griff.addEventListener('pointermove', ev => {
          if (!ziehtGerade) return;
          const neu = Math.max(34, startH + (ev.clientY - startY));
          queryFeld.style.height = Math.round(neu) + 'px';
        });
        const fertig = () => {
          if (!ziehtGerade) return;
          ziehtGerade = false;
          griff.classList.remove('is-dragging');
          if (huelle) huelle.classList.add('is-manual');
          try { localStorage.setItem(HOEHE_KEY, queryFeld.style.height); } catch (_) { /* egal */ }
        };
        griff.addEventListener('pointerup', fertig);
        griff.addEventListener('pointercancel', fertig);
      }
      // Auch beim Aufbau, damit eine gemerkte lange Abfrage gleich sichtbar ist.
      mitwachsen();
    }

    // Obergrenze: tippen, klicken oder scrollen. Das Zahlenfeld bringt zwar
    // eigene Pfeilchen mit, die sind aber winzig und in manchen Browsern erst
    // beim Ueberfahren da; ausserdem dreht ein Mausrad ueber einem
    // Zahlenfeld von sich aus gar nichts.
    wireYearSteppers(container);

    const maxFeld = container.querySelector('#search-max');
    if (maxFeld) {
      const SCHRITT = 50, MIN = 1, MAX = 10000, VORGABE = 500;
      const setze = (wert) => {
        const n = Math.max(MIN, Math.min(MAX, Math.round(wert)));
        maxFeld.value = String(n);
        maxFeld.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const leer = () => String(maxFeld.value).trim() === '';
      const jetzt = () => parseInt(maxFeld.value, 10) || VORGABE;

      // Aus dem leeren Feld ("keine Obergrenze") springen Plus UND Minus auf die
      // Vorgabe 500; erst danach zaehlt jeder Klick 50.
      const schritt = (richtung) => {
        if (leer()) {
          setze(VORGABE);
          return;
        }
        setze(jetzt() + SCHRITT * richtung);
      };

      container.querySelectorAll('.search-step-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          if (maxFeld.disabled) return;
          schritt(parseInt(btn.dataset.step, 10) || 1);
        });
      });

      // Nur wenn das Feld den Fokus hat oder die Maus darueber steht — sonst
      // wuerde ein Rollen ueber der Seite die Zahl unbemerkt verstellen.
      // passive:false, weil das Scrollen der Seite dabei unterbleiben soll.
      maxFeld.addEventListener('wheel', (ev) => {
        if (maxFeld.disabled) return;
        ev.preventDefault();
        schritt(ev.deltaY < 0 ? 1 : -1);
      }, { passive: false });
    }

    // Field codes und Saved terms sind Nachschlagewerke, keine Ablagen: Ist
    // Platz fuer drei Spalten — am Schreibtisch und auf dem Tablet quer —,
    // stehen sie offen und lassen sich nicht zuklappen. Erst wenn der Platz
    // fehlt, wird das Zuklappen wieder gebraucht und wieder erlaubt.
    const breitGenug = () => window.matchMedia('(min-width: 1024px)').matches;
    const schubladen = [...container.querySelectorAll('.search-drawer')];
    let warFest = null;
    function schubladenNachPlatz() {
      if (warFest !== null && !container.contains(schubladen[0])) { window.removeEventListener('resize', schubladenNachPlatz); return; }
      const fest = breitGenug();
      if (fest === warFest) return;
      schubladen.forEach(d => {
        d.classList.toggle('is-locked-open', fest);
        // Turned back to portrait: what the user had chosen there, closed by default
        if (fest) d.open = true; else if (warFest) d.open = drawerOpen(d.dataset.drawer, false);
      });
      warFest = fest;
    }
    schubladen.forEach(d => {
      const kopf = d.querySelector('summary');
      if (kopf) kopf.addEventListener('click', ev => { if (breitGenug()) ev.preventDefault(); });
    });
    schubladenNachPlatz();
    window.addEventListener('resize', schubladenNachPlatz);

    // Wire: Run
    const runBtn = container.querySelector('#search-run-btn');
    if (runBtn) {
      runBtn.addEventListener('click', () => {
        const ta  = container.querySelector('#search-query');
        const max = container.querySelector('#search-max');
        const q   = ta ? ta.value.trim() : '';
        if (!q) return;
        markDbUsed((DB_TABS.find(t => t.key === db) || {}).label);
        // Feldbereich und Zeitraum stehen im Zustand, nicht in den Argumenten
        // von executeSearch. Der Feldbereich ist je Quelle ein eigener (siehe
        // SEARCH_SCOPES); Scopus und PubMed bekommen Bereich und Zeitraum in die
        // Abfrage geschrieben (applySearchScope / applySearchYears).
        const jahr = (id) => {
          const el = container.querySelector(id);
          const v = el ? String(el.value).trim() : '';
          return /^\d{4}$/.test(v) ? v : '';
        };
        const scopeSel = container.querySelector('#search-scope');
        SLRApp.state.search.scope    = scopeSel ? scopeSel.value : 'all';
        SLRApp.state.search.yearFrom = jahr('#search-year-from');
        SLRApp.state.search.yearTo   = jahr('#search-year-to');
        // Leeres Feld heisst: keine Obergrenze. Deshalb null statt einer
        // Ersatzzahl — executeSearch unterscheidet beides.
        const rohGrenze = max ? String(max.value).trim() : '';
        const grenze = rohGrenze === '' ? null : (parseInt(rohGrenze, 10) || null);
        SLRApp.executeSearch(q, grenze, SLRApp.state.search.db);
      });
    }

    // Wire: Cancel
    const cancelBtn = container.querySelector('#search-cancel-btn');
    if (cancelBtn) cancelBtn.addEventListener('click', () => SLRApp.cancelSearch());
  }

  //  Settings view 

  function formatScopusTestResult(result) {
    if (!result || !result.hasKey) {
      return 'No Scopus API key configured. Enter one above and click Save first.';
    }
    const lines = [];
    if (result.std && result.std.ok) {
      lines.push(`<div>&#10003; API key is valid  STANDARD view works (key ${esc(result.keyPreview || '')}).</div>`);
      if (result.complete) {
        lines.push(result.complete.ok
          ? '<div>&#10003; COMPLETE view is authorized for this key.</div>'
          : `<div>&#10007; COMPLETE view is <strong>not</strong> authorized for this key (HTTP ${esc(String(result.complete.status))}${result.complete.detail ? `: ${esc(result.complete.detail)}` : ''}). Searches automatically fall back to STANDARD view, so this only limits full author lists/abstracts.</div>`);
      }
    } else {
      const status = result.std ? result.std.status : 0;
      const detail = result.std ? result.std.detail : '';
      lines.push(`<div>&#10007; API key rejected${status ? ` (HTTP ${esc(String(status))})` : ''}${detail ? `: ${esc(detail)}` : ''}.</div>`);
      lines.push('<div>Check the key in Settings, or generate/renew one at <a href="https://dev.elsevier.com/" target="_blank" rel="noopener">dev.elsevier.com</a>  keys can be revoked if unused or if the associated subscription lapsed.</div>');
    }
    return lines.join('');
  }

  // Supabase's own error messages, translated into what to actually do about
  // them. "Invalid login credentials" covers three different real causes —
  // wrong password, no account with this email yet, AND an account that
  // exists but was never confirmed — current Supabase versions deliberately
  // no longer distinguish the unconfirmed case in the message (to avoid
  // leaking account existence), so this can't pattern-match its way to a
  // more specific answer; all three possibilities have to be spelled out.
  // Shared by the Settings Cloud Sync form and the Welcome-screen modal.
  function describeAuthError(err, action) {
    const msg = err && err.message ? err.message : String(err);
    if (/invalid login credentials/i.test(msg) && action === 'signin') {
      return 'Invalid login credentials. This covers three different things: wrong '
        + 'password, no account with this email in this project yet (use Sign Up), '
        + 'or — very common — an account that was created but never confirmed. For '
        + 'the last one, click Sign Up again with the same email/password (Supabase '
        + 'resends the confirmation instead of erroring) or use "Resend confirmation '
        + 'email" below, then check Authentication → Users in your Supabase '
        + 'dashboard to see whether that account shows as confirmed.';
    }
    if (/email not confirmed/i.test(msg)) {
      return 'This account’s email hasn’t been confirmed yet — check your inbox for the confirmation link, or resend it below.';
    }
    return msg;
  }

  // Shown wherever the Supabase email/password fields themselves appear
  // (currently just the Home modal) — sign-in is the part that's currently
  // unreliable, not Cloud Sync as a whole.
  function renderSupabaseDevNotice() {
    return `
      <div class="scopus-api-notice scopus-api-notice-caution" style="margin-bottom:14px">
        <span class="scopus-api-notice-icon">${SLRIcons.warning}</span>
        <div><strong>Cloud Sync sign-in is still being implemented</strong> and currently
          doesn't work reliably, or only works partially. <strong>Local Folder</strong> is
          the dependable option for now.</div>
      </div>`;
  }

  // Deliberately minimal: Project URL/key/Save Connection/the full auth form
  // used to live here too, for pointing Cloud Sync at a different Supabase
  // project (self-hosting). That's a repo-fork-and-edit-the-constant
  // scenario now (see DEFAULT_URL/DEFAULT_KEY in data-supabase.js), not a
  // Settings-UI one — this section is what an ordinary user actually needs:
  // which backend is active, and sign-out once signed in.
  //  Collapsible sections

  // Shared by Settings, Tags and About. Native <details>/<summary> rather
  // than a hand-rolled accordion: keyboard operation and screen-reader
  // semantics come for free, and browser find-in-page can still reach text
  // inside a closed section.
  //
  // Open/closed state is persisted per section id. These views re-render on
  // almost every action (saving a key, adding a tag, applying a scheme), so
  // state held only in memory would snap every section shut under the user
  // mid-task.
  const SECTION_STATE_KEY = 'slr-open-sections';

  function readOpenSections() {
    try {
      const raw = JSON.parse(localStorage.getItem(SECTION_STATE_KEY));
      return raw && typeof raw === 'object' ? raw : {};
    } catch (e) {
      return {};
    }
  }

  function isSectionOpen(id, fallback) {
    const map = readOpenSections();
    return typeof map[id] === 'boolean' ? map[id] : !!fallback;
  }

  function rememberSectionOpen(id, open) {
    const map = readOpenSections();
    map[id] = open;
    try {
      localStorage.setItem(SECTION_STATE_KEY, JSON.stringify(map));
    } catch (e) {
      /* storage full or blocked — the section still opens, it just won't be
         remembered next time. Not worth interrupting the user over. */
    }
  }

  // `meta` is the whole point of collapsing rather than hiding: a closed
  // section should still answer the question most people open it for
  // ("is my key set?", "which folder am I in?"), so pass a short status.
  function collapseSection({ id, title, meta, metaSet, body, open, listClass }) {
    return `
      <details class="collapse-section${listClass ? ' ' + listClass : ''}" id="${esc(id)}"
               data-section="${esc(id)}" ${isSectionOpen(id, open) ? 'open' : ''}>
        <summary class="collapse-summary">
          <span class="collapse-chevron" aria-hidden="true">${SLRIcons.chevronRight}</span>
          <span class="collapse-title">${title}</span>
          ${meta ? `<span class="collapse-meta${metaSet ? ' is-set' : ''}">${meta}</span>` : ''}
        </summary>
        <div class="collapse-body">${body}</div>
      </details>`;
  }

  function wireCollapseSections(container) {
    container.querySelectorAll('details[data-section]').forEach(el => {
      el.addEventListener('toggle', () => rememberSectionOpen(el.dataset.section, el.open));
    });
  }


  // Renders whichever of the two states applies: a pending deletion (with a
  // way out) or the request form.
  async function refreshDeletionState(container) {
    const host = container.querySelector('#account-deletion-state');
    if (!host) return;
    let request = null;
    try { request = await SLRDataCloud.getDeletionRequest(); } catch (e) { request = null; }
    if (!request) return;   // form as rendered

    const when = new Date(request.scheduled_for);
    const days = Math.max(0, Math.ceil((when - Date.now()) / 86400000));
    host.innerHTML = `
      <div class="deletion-pending">
        ${SLRIcons.warning}
        <div>
          <strong>This account is scheduled for deletion.</strong>
          Your cloud data has already been removed. The login will be deleted on
          <strong>${esc(when.toLocaleDateString())}</strong> — ${days} day${days !== 1 ? 's' : ''} from now.
        </div>
      </div>
      <button class="btn-secondary" id="account-cancel-delete-btn" style="margin-top:12px">Cancel deletion</button>
      <p class="settings-error" id="account-delete-error" hidden></p>`;
    host.querySelector('#account-cancel-delete-btn').addEventListener('click', async () => {
      try {
        await SLRDataCloud.cancelAccountDeletion();
        SLRApp.showToast('Account deletion cancelled');
        SLRApp.navigate('settings');
      } catch (e) {
        const err = host.querySelector('#account-delete-error');
        if (err) { err.hidden = false; err.textContent = e.message || String(e); }
      }
    });
  }

  function wireAccountCredentials(container) {
    const $$ = sel => container.querySelector(sel);
    const show = (id, msg) => { const el = $$(id); if (el) { el.hidden = false; el.textContent = msg; } };
    const clear = id => { const el = $$(id); if (el) el.hidden = true; };
    const flash = id => {
      const el = $$(id);
      if (!el) return;
      el.classList.add('visible');
      setTimeout(() => el.classList.remove('visible'), 2500);
    };

    $$('#account-password-btn')?.addEventListener('click', async () => {
      clear('#account-password-error');
      const a = $$('#account-new-password').value;
      const b = $$('#account-new-password2').value;
      if (a.length < 6) { show('#account-password-error', 'The password must be at least 6 characters long.'); return; }
      if (a !== b) { show('#account-password-error', 'The two passwords do not match.'); return; }
      const btn = $$('#account-password-btn');
      btn.disabled = true;
      try {
        await SLRDataCloud.changePassword(a);
        $$('#account-new-password').value = '';
        $$('#account-new-password2').value = '';
        flash('#account-password-msg');
        showToastSafe('Password changed');
      } catch (e) {
        show('#account-password-error', e.message || String(e));
      } finally {
        btn.disabled = false;
      }
    });

    $$('#account-email-btn')?.addEventListener('click', async () => {
      clear('#account-email-error');
      const email = $$('#account-new-email').value.trim();
      const current = (SLRDataCloud.currentUser() || {}).email || '';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { show('#account-email-error', 'Please enter a valid email address.'); return; }
      if (email.toLowerCase() === current.toLowerCase()) { show('#account-email-error', 'That is already your current address.'); return; }
      const btn = $$('#account-email-btn');
      btn.disabled = true;
      try {
        await SLRDataCloud.changeEmail(email);
        flash('#account-email-msg');
        showToastSafe('Confirmation sent — open the link to complete the change');
      } catch (e) {
        show('#account-email-error', e.message || String(e));
      } finally {
        btn.disabled = false;
      }
    });
  }

  function wireAccountDeletion(container) {
    const confirmInput = container.querySelector('#account-delete-confirm');
    const btn = container.querySelector('#account-delete-btn');
    if (!confirmInput || !btn) return;
    const email = (SLRDataCloud.currentUser() || {}).email || '';

    // The button only unlocks once the address matches — deleting a research
    // corpus should not be one stray click away.
    confirmInput.addEventListener('input', () => {
      btn.disabled = confirmInput.value.trim().toLowerCase() !== email.toLowerCase();
    });

    btn.addEventListener('click', async () => {
      const err = container.querySelector('#account-delete-error');
      if (err) err.hidden = true;
      const ok = await confirmDialog({
        title: `Delete the account ${email}?`,
        message: 'All cloud projects, articles, tags and saved API keys are deleted immediately. ' +
          'The login is removed after 30 days and can be restored until then by signing in ' +
          'and cancelling.\n\nThis cannot be undone.',
        confirmLabel: 'Delete account',
        danger: true,
      });
      if (!ok) return;
      btn.disabled = true;
      btn.textContent = 'Deleting…';
      try {
        await SLRDataCloud.requestAccountDeletion({ wipeNow: true });
        SLRApp.showToast('Account data deleted — login scheduled for removal in 30 days');
        SLRApp.navigate('settings');
      } catch (e) {
        if (err) { err.hidden = false; err.textContent = e.message || String(e); }
        btn.disabled = false;
        btn.textContent = 'Delete my account';
      }
    });
  }

  function wireCloudSyncSection(container) {
    container.querySelectorAll('input[name="backend-switch"]').forEach(radio => {
      radio.addEventListener('change', () => {
        if (radio.checked) SLRApp.switchBackend(radio.value);
      });
    });

    const signOutBtn = container.querySelector('#settings-supabase-signout-btn');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', () => SLRApp.cloudSignOut());
    }
  }


  // ── Read aloud settings ─────────────────────────────────────────────
  // Same collapsible pattern and the same form controls as every other
  // settings section, so it reads as part of the page rather than a bolt-on.
  function systemVoiceOptions(lang) {
    const list = SLRTts.voicesForLang(lang);
    const cur = (SLRTts.getSettings().voices || {})[lang] || '';
    const best = list[0];
    if (!list.length) {
      return `<option value="">No ${lang === 'de' ? 'German' : 'English'} voice installed on this device</option>`;
    }
    return `<option value="">Automatic${best ? ' — ' + esc(best.name) + (best.localService === false ? ' — online' : '') : ''}</option>` +
      // Voices with localService === false are synthesised by the browser
      // vendor's server (Edge "Online (Natural)", Chrome "Google ..."): the
      // text being read goes to Microsoft or Google. Marked so that this is
      // a visible choice, not a silent one.
      list.map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${SLRTts.isNatural(v) ? '\u2728 ' : ''}${esc(v.name)} — ${esc(v.lang)}${v.localService === false ? ' — online' : ''}</option>`).join('');
  }

  function piperVoiceOptions(lang, stored) {
    const cur = SLRTts.voiceKey(SLRTts.piperVoice(lang));
    return SLRTts.PIPER_VOICES[lang].map(v => {
      const key = SLRTts.voiceKey(v);
      const mark = (stored || []).includes(v.id) ? '\u2713 ' : '';
      return `<option value="${esc(key)}" ${key === cur ? 'selected' : ''}>${mark}${esc(v.label)}</option>`;
    }).join('');
  }

  function renderReadAloudSection() {
    const t = SLRTts.getSettings();
    const neural = t.engine === 'neural';
    const body = `
      <p class="field-hint" style="margin-top:0">Reads an article's abstract aloud — the
        <strong>Read aloud</strong> button appears in the abstract of any expanded article card.
        The language is detected per text, so English and German abstracts each get their own voice.</p>

      <div class="form-field" style="margin-top:14px">
        <label for="tts-engine">Voice engine</label>
        <select class="form-input" id="tts-engine">
          <option value="system" ${neural ? '' : 'selected'}>Device voices — instant, no download</option>
          <option value="neural" ${neural ? 'selected' : ''}>Natural voices — first use needs an internet connection</option>
        </select>
        <p class="field-hint">${neural
          ? `The voice is computed inside this browser — the text being read never leaves the device. The engine and the voices are fetched from ${SLRTts.NEURAL_REMOTE_HOSTS.map(h => `<code>${esc(h.host)}</code>`).join(', ')}; like any download, those services see your IP address. Voice models (~63 MB per language) and engine files are then kept on this device, so a voice you have used once also works offline. <strong>A voice not yet used online — or any voice when a filter blocks these hosts — falls back to a device voice.</strong> <a href="#" id="tts-privacy-link">Details and voice licences</a>`
          : 'Uses the voices your browser and system provide. Quality depends on what the device offers (\u2728 marks the natural-sounding ones). Voices marked <em>online</em> are generated on the browser vendor\u2019s server — with those, the text being read is sent to Microsoft or Google.'}</p>
      </div>

      <div class="form-field">
        <label for="tts-voice-en">English voice</label>
        <div class="tts-voice-row">
          <select class="form-input" id="tts-voice-en">${neural ? piperVoiceOptions('en', []) : systemVoiceOptions('en')}</select>
          <button class="btn-secondary tts-test-btn" type="button" data-tts-test="en">${SLRIcons.speaker} Test</button>
        </div>
      </div>

      <div class="form-field">
        <label for="tts-voice-de">German voice</label>
        <div class="tts-voice-row">
          <select class="form-input" id="tts-voice-de">${neural ? piperVoiceOptions('de', []) : systemVoiceOptions('de')}</select>
          <button class="btn-secondary tts-test-btn" type="button" data-tts-test="de">${SLRIcons.speaker} Test</button>
        </div>
      </div>

      ${!neural ? `<div class="form-field">
        <div class="settings-save-row" style="margin-top:0">
          <button class="btn-secondary" type="button" id="tts-reload-voices">${SLRIcons.refresh} Reload voice list</button>
        </div>
        <p class="field-hint">${SLRTts.IOS
          ? 'On iPhone and iPad the list often fills in after a few seconds, and better voices (Enhanced, Premium, Siri) appear only once they are downloaded in iOS Settings &rarr; Accessibility &rarr; Spoken Content &rarr; Voices. Then reload the list here.'
          : 'If a voice you installed is missing, reload the list.'}</p>
      </div>` : ''}

      <div class="form-field">
        <label for="tts-rate">Speed — <span id="tts-rate-label">${(t.rate || 1).toFixed(2)}\u00d7</span></label>
        <input type="range" class="tts-rate-slider" id="tts-rate" min="0.7" max="1.3" step="0.05" value="${t.rate || 1}">
      </div>

      <div id="tts-neural-block" ${neural ? '' : 'hidden'}>
        <p class="field-hint" id="tts-status">Checking stored voices\u2026</p>
        <div class="settings-save-row">
          <button class="btn-secondary" type="button" id="tts-download">Download selected voices</button>
          <button class="btn-secondary" type="button" id="tts-remove">Remove downloads</button>
        </div>
      </div>

      <div class="settings-save-row">
        <button class="btn-secondary" type="button" id="tts-stop">${SLRIcons.speakerOff} Stop</button>
      </div>`;

    return collapseSection({
      id: 'settings-readaloud',
      title: 'Read aloud',
      meta: neural ? 'Natural voices' : 'Device voices',
      metaSet: neural,
      open: false,
      body,
    });
  }

  function wireReadAloudSection(container) {
    const $$ = sel => container.querySelector(sel);
    const engine = $$('#tts-engine');
    if (!engine) return;

    $$('#tts-privacy-link')?.addEventListener('click', e => {
      e.preventDefault();
      SLRApp.navigate('privacy');
    });

    const refreshStatus = async () => {
      const status = $$('#tts-status');
      if (!status || SLRTts.getSettings().engine !== 'neural') return;
      const stored = await SLRTts.storedVoices();
      const active = ['de', 'en'].map(l => SLRTts.piperVoice(l).id);
      const missing = active.filter(id => !stored.includes(id));
      status.textContent = stored.length
        ? `On this device: ${stored.map(SLRTts.voiceLabel).join(', ')}`
            + (missing.length
              ? ` — ${missing.map(SLRTts.voiceLabel).join(' and ')} still to download (~63 MB each, fetched automatically on first use).`
              : ' — both selected voices are ready.')
        : 'Nothing downloaded yet — the selected voice is fetched the first time you use it (~63 MB per language, then stored on this device).';
      // Mark the already-downloaded ones in the pickers.
      ['de', 'en'].forEach(lang => {
        const sel = $$(`#tts-voice-${lang}`);
        if (sel) sel.innerHTML = piperVoiceOptions(lang, stored);
      });
      const dl = $$('#tts-download');
      if (dl) dl.textContent = missing.length ? 'Download selected voices' : 'Selected voices are downloaded';
    };

    engine.addEventListener('change', () => {
      SLRTts.stop();
      SLRTts.set({ engine: engine.value === 'neural' ? 'neural' : 'system' });
      // Die Ansicht neu zeichnen lassen — der Motorwechsel tauscht beide
      // Stimmenlisten und die Erklaertexte aus.
      SLRApp.navigate('settings');
    });

    ['de', 'en'].forEach(lang => {
      const sel = $$(`#tts-voice-${lang}`);
      if (!sel) return;
      sel.addEventListener('change', () => {
        const t = SLRTts.getSettings();
        SLRTts.stop();
        if (t.engine === 'neural') {
          SLRTts.set({ piper: { ...t.piper, [lang]: sel.value } });
          // The loaded model has to go, or the next sentence still comes out
          // in the previous voice.
          SLRTts.resetSession();
        } else {
          SLRTts.set({ voices: { ...t.voices, [lang]: sel.value } });
        }
      });
    });

    const rate = $$('#tts-rate');
    if (rate) rate.addEventListener('input', () => {
      SLRTts.set({ rate: parseFloat(rate.value) || 1 });
      const label = $$('#tts-rate-label');
      if (label) label.textContent = (parseFloat(rate.value) || 1).toFixed(2) + '\u00d7';
    });

    container.querySelectorAll('[data-tts-test]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const lang = btn.dataset.ttsTest;
        SLRTts.stop();
        const status = $$('#tts-status');
        if (SLRTts.getSettings().engine === 'neural' && status) {
          const v = SLRTts.piperVoice(lang);
          const stored = await SLRTts.storedVoices();
          if (!stored.includes(v.id)) {
            status.textContent = `Preparing ${SLRTts.voiceLabel(v.id)} — the first use downloads the voice (~63 MB)\u2026`;
          }
        }
        SLRTts.speak(lang === 'de'
          ? 'Diese Stimme liest Ihnen die Zusammenfassung eines Artikels vor.'
          : 'This voice reads the abstract of an article aloud.', {
            lang,
            onProgress: p => { if (status && p && p.total) status.textContent = `Downloading voice\u2026 ${Math.round((p.loaded / p.total) * 100)}%`; },
            onFallback: info => showToastSafe(SLRTts.fallbackMessage(info), true),
          });
        setTimeout(refreshStatus, 800);
      });
    });

    $$('#tts-stop')?.addEventListener('click', () => SLRTts.stop());

    // Device voices: refill both pickers whenever the browser reports a new list
    // (iOS in particular delivers it late), unless one is open right now.
    const fillVoices = () => {
      if (SLRTts.getSettings().engine === 'neural') return;
      ['de', 'en'].forEach(lang => {
        const sel = $$(`#tts-voice-${lang}`);
        if (sel && document.activeElement !== sel) sel.innerHTML = systemVoiceOptions(lang);
      });
    };
    const stopWatching = SLRTts.onVoicesChanged(() => {
      if (!container.isConnected || !$$('#tts-engine')) { stopWatching(); return; }
      fillVoices();
    });
    $$('#tts-reload-voices')?.addEventListener('click', () => { SLRTts.refreshVoices(); showToastSafe('Asking the browser for its voices again …'); });
    SLRTts.refreshVoices(true);

    $$('#tts-download')?.addEventListener('click', async () => {
      const btn = $$('#tts-download');
      const status = $$('#tts-status');
      btn.disabled = true;
      try {
        await SLRTts.downloadVoices(msg => { if (status) status.textContent = msg; });
        await refreshStatus();
        showToastSafe('Natural voices ready');
      } catch (e) {
        if (status) status.textContent = 'Download failed: ' + (e && e.message ? e.message : e);
      } finally {
        btn.disabled = false;
      }
    });

    $$('#tts-remove')?.addEventListener('click', async () => {
      const status = $$('#tts-status');
      if (status) status.textContent = 'Removing\u2026';
      const left = await SLRTts.removeVoices();
      await refreshStatus();
      showToastSafe(left.length ? `Could not remove: ${left.length} voice(s) still stored` : 'Downloaded voices removed');
    });

    refreshStatus();
  }

  // Workspace
  //
  // Wo die Projekte liegen, war bisher eine zugeklappte Sektion namens
  // "Cloud Sync (Supabase)" unter der Gruppe "Workspace & data" ganz unten
  // in den Einstellungen - also drei Ebenen tief fuer die vielleicht
  // grundlegendste Entscheidung der App. Jetzt ein eigener Menuepunkt, und
  // die aktive Wahl steht als Erstes und ausgeschrieben da, nicht nur als
  // angehakter Radioknopf.
  // Bytes in the shortest form that is still honest: no unit jumps below the
  // next thousand, and one decimal from a megabyte up, because "13 MB" and
  // "13,6 MB" are a different answer to "is this a lot".
  function byteText(n) {
    const b = Number(n) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1048576) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} kB`;
    return `${(b / 1048576).toFixed(b < 10485760 ? 2 : 1)} MB`;
  }

  // The Supabase free tier's database size, for the whole project — not per
  // account. Every signed-in user of this installation shares it, which is
  // exactly why it is shown. Retrieved from supabase.com/pricing on
  // 18.09.2026; if the tier changes, this number and the note in the Privacy
  // and About views change with it.
  const CLOUD_FREI_BYTES = 500 * 1048576;

  // Storage, measured rather than guessed. Read-only by design: it counts
  // what is there and says what a future thinning could reach, and it removes
  // nothing. Automatic thinning does not exist yet — saying so plainly here
  // is part of the point, because a page about storage that stayed silent
  // about deletion would read as if deletion happened.
  function storageSectionHTML(allProjectData, projects, usingCloud) {
    const m = SLRData.measureWorkspace(allProjectData || {});
    if (!m.projects || !m.rows) {
      return `
        <p class="settings-group-label">Storage</p>
        <div class="settings-card">
          <p class="field-hint" style="margin-top:0">Nothing stored in this workspace yet.
            Once a project holds search results, this is where their size is broken down.</p>
        </div>`;
    }

    const nameOf = folder => {
      const p = (projects || []).find(x => x.workspace_folder === folder);
      return (p && p.name) || folder;
    };

    const anteil = Math.min(100, (m.bytes.total / CLOUD_FREI_BYTES) * 100);
    const budget = usingCloud
      ? `<div class="storage-meter" role="img"
              aria-label="${byteText(m.bytes.total)} of the shared 500 MB free-tier database">
           <span class="storage-meter-fill" style="width:${anteil < 0.6 ? 0.6 : anteil.toFixed(2)}%"></span>
         </div>
         <p class="field-hint">${byteText(m.bytes.total)} of the <strong>500 MB</strong> database the free
           Supabase tier provides &mdash; and that 500 MB belongs to the installation, not to your account:
           every signed-in user shares it. There is no per-account quota today, which is precisely why
           this figure is worth watching. Free-tier figures retrieved 18.09.2026.</p>`
      : `<p class="field-hint" style="margin-top:0">${byteText(m.bytes.total)} in the folder you opened.
           A local workspace has no quota beyond the disk it sits on &mdash; the numbers below matter
           here for speed and for backups, not for a limit.</p>`;

    const zeilen = Object.entries(m.jeProjekt)
      .sort((a, b) => b[1].bytes.total - a[1].bytes.total)
      .map(([folder, pm]) => `
        <li class="storage-project">
          <span class="storage-project-name">${esc(nameOf(folder))}</span>
          <span class="storage-project-meta">${pm.works.toLocaleString()} work${pm.works !== 1 ? 's' : ''}</span>
          <span class="storage-project-size">${byteText(pm.bytes.total)}</span>
        </li>`).join('');

    // Two different cuts of the same total, kept visually apart on purpose.
    // Mixing them is the easy mistake: "69% is re-fetchable" and "58% is a
    // repeated copy" overlap, they do not add up.
    const teile = [
      { k: 'kennung',    label: 'Identifiers and dates', hint: 'Never removable — without them a record cannot be found again.' },
      { k: 'anzeige',    label: 'Title, journal, type',  hint: 'Small, and what makes a pruned list still readable.' },
      { k: 'nachladbar', label: 'Abstracts, authors, affiliations', hint: 'Recoverable from Crossref, OpenAlex or PubMed via the DOI.' },
      { k: 'eigen',      label: 'Your notes and decisions', hint: 'Tags, comments, screening decisions, saved query terms — no external source can return these.' },
    ];
    const segs = teile.map(t => {
      const v = m.bands[t.k] || 0;
      if (!v) return '';
      return `<span class="storage-seg storage-seg-${t.k}" style="flex:${v}"
                    title="${esc(t.label)}: ${byteText(v)}"></span>`;
    }).join('');
    const legende = teile.map(t => {
      const v = m.bands[t.k] || 0;
      if (!v) return '';
      const pct = (100 * v / m.bytes.total).toFixed(0);
      return `<li class="storage-legend-row">
                <span class="storage-dot storage-seg-${t.k}"></span>
                <span class="storage-legend-label">${esc(t.label)}</span>
                <span class="storage-legend-size">${byteText(v)} &middot; ${pct}%</span>
                <span class="storage-legend-hint">${esc(t.hint)}</span>
              </li>`;
    }).join('');

    const mehrfachPct = m.ergebnisse ? (100 * m.mehrfach / m.ergebnisse).toFixed(0) : '0';

    // Beide Vorschauen sind reine Rechnungen auf schon geladenen Daten — kein
    // Zugriff, keine Veraenderung. Faellt eine aus, fehlt die Vorschau, nicht
    // die Ansicht.
    let kompaktPlan = null, prunePlan = null, prunePlanAlle = null, tage = 60;
    try {
      kompaktPlan   = SLRApp.planCompaction();
      tage          = SLRApp.aufbewahrungTage();
      prunePlan     = SLRApp.planAbtragen(tage);
      prunePlanAlle = SLRApp.planAbtragen(tage, true);
    } catch (_) { /* Vorschau ist Beiwerk */ }
    const cloudBlockiert = usingCloud && SLRDataCloud.kompaktBereit === false;

    return `
      <p class="settings-group-label">Storage</p>
      <div class="settings-card">
        ${budget}
        <ul class="storage-project-list">${zeilen}</ul>
      </div>

      <p class="settings-group-label">What the space holds</p>
      <div class="settings-card">
        <div class="storage-bar">${segs}</div>
        <ul class="storage-legend">${legende}</ul>
        <p class="field-hint">Measured across ${m.rows.toLocaleString()} stored result rows covering
          ${m.works.toLocaleString()} distinct work${m.works !== 1 ? 's' : ''}. Sizes are the JSON as it is
          written${usingCloud ? ' and as it crosses the wire on every save; what Postgres then occupies is smaller, because a large jsonb value is compressed' : ''}.</p>
      </div>

      <p class="settings-group-label">Thin out old records</p>
      <div class="settings-card">
        <p class="field-hint" style="margin-top:0">
          <strong>${byteText(m.bands.nachladbar)} could be fetched again</strong> from Crossref, OpenAlex or
          PubMed as long as the identifiers stay. Records can give those fields up and get them back with
          <em>Fetch</em> when needed &mdash; that is the amber band above.</p>
        <div class="storage-retention">
          <label for="storage-retention-days">Retention window</label>
          <select class="filter-select" id="storage-retention-days">
            ${[30, 60, 90, 180, 365].map(d =>
              `<option value="${d}"${d === tage ? ' selected' : ''}>${d} days</option>`).join('')}
          </select>
        </div>
        ${prunePlan ? `
          <ul class="storage-legend storage-plan">
            <li class="storage-legend-row">
              <span class="storage-dot storage-seg-nachladbar"></span>
              <span class="storage-legend-label">Would be thinned out</span>
              <span class="storage-legend-size">${prunePlan.arbeiten.toLocaleString()} &middot; ${byteText(prunePlan.bytes)}</span>
            </li>
            <li class="storage-legend-row">
              <span class="storage-dot storage-seg-eigen"></span>
              <span class="storage-legend-label">Kept &mdash; selected or in the corpus</span>
              <span class="storage-legend-size">${prunePlan.geschuetzt.toLocaleString()}</span>
            </li>
            <li class="storage-legend-row">
              <span class="storage-dot storage-seg-kennung"></span>
              <span class="storage-legend-label">Kept &mdash; no identifier to fetch it back with</span>
              <span class="storage-legend-size">${prunePlan.ohneKennung.toLocaleString()}</span>
            </li>
            <li class="storage-legend-row">
              <span class="storage-dot storage-seg-anzeige"></span>
              <span class="storage-legend-label">Kept &mdash; newer than the window</span>
              <span class="storage-legend-size">${(prunePlan.zuJung + prunePlan.ohneZeit).toLocaleString()}</span>
            </li>
          </ul>
          <div class="storage-actions">
            ${prunePlan.arbeiten > 0
              ? `<button class="btn-secondary" id="storage-prune">
                   ${SLRIcons.trash} Thin out ${prunePlan.arbeiten.toLocaleString()} record${prunePlan.arbeiten !== 1 ? 's' : ''}</button>`
              : `<p class="field-hint" style="margin:0">Nothing is old enough to thin out at this window.</p>`}
            ${prunePlanAlle && prunePlanAlle.arbeiten > prunePlan.arbeiten
              ? `<button class="btn-secondary" id="storage-prune-all">
                   ${SLRIcons.trash} Ignore the window &mdash; thin out all ${prunePlanAlle.arbeiten.toLocaleString()}</button>`
              : ''}
          </div>` : ''}
        ${prunePlanAlle && prunePlanAlle.arbeiten > prunePlan.arbeiten ? `
          <p class="field-hint">The second button disregards the age test and takes every record that can be
            fetched again &mdash; ${(prunePlanAlle.arbeiten - prunePlan.arbeiten).toLocaleString()} more than the
            window allows. The other three conditions still hold: nothing selected, nothing in the corpus, and
            nothing without an identifier is touched.</p>` : ''}
        <p class="field-hint storage-note">
          This never runs on its own. There is no schedule and no background job: the figures above are a
          preview, and only a button does anything. What goes is always recoverable from the source;
          what the source cannot return &mdash; your tags, comments and screening decisions &mdash; is
          never touched.</p>
      </div>

      <p class="settings-group-label">Store each work once</p>
      <div class="settings-card">
        ${m.format >= 2 && !(kompaktPlan && kompaktPlan.ersparnis > 0)
          ? `<p class="field-hint" style="margin-top:0">
               <strong>Already compact.</strong> Every work is stored once, and each search keeps the list of
               identifiers it returned. The query history, the duplicate count and the PRISMA diagram are
               unaffected by this &mdash; they count the references, not the copies.</p>`
          : `<p class="field-hint" style="margin-top:0">
               <strong>${byteText(m.mehrfach)} is the same work stored more than once.</strong>
               A query log keeps every run's own result list, so a work returned by four searches is written
               four times. Compacting keeps <em>which</em> search returned it &mdash; as an identifier instead
               of a copy &mdash; so the query history, the duplicate count and the PRISMA diagram show the same
               numbers afterwards. Nothing is lost.</p>
             ${kompaktPlan && kompaktPlan.ersparnis > 0
               ? `<p class="field-hint">Compacting now would free about
                    <strong>${byteText(kompaktPlan.ersparnis)}</strong>.</p>
                  <button class="btn-secondary" id="storage-compact" style="margin-top:6px">
                    ${SLRIcons.archive} Compact now</button>`
               : `<p class="field-hint">Nothing to gain here right now.</p>`}`}
        ${cloudBlockiert ? `
          <p class="field-hint storage-note">Cloud Sync writes the old format until your Supabase project
            has the format&nbsp;2 functions. Run the block at the end of
            <code>supabase/schema.sql</code> once, then reload. Until then nothing changes and nothing
            breaks &mdash; the app simply keeps writing what your database can append to.</p>` : ''}
      </div>`;
  }

  function renderWorkspace(container, { folderName, allProjectData, projects }) {
    const backend    = SLRData.getBackend();
    const cloudUser  = SLRDataCloud.currentUser();
    const usingCloud = backend === 'cloud';

    const activeLabel = usingCloud ? 'Cloud Sync' : 'Local Folder';
    // Ganze Saetze je Fall statt eines Satzanfangs mit eingesetztem Fragment:
    // "Projects are stored in no folder opened yet" ist kein Satz.
    const activeWhere = usingCloud
      ? (cloudUser
          ? `Projects are stored in your account, <strong>${esc(cloudUser.email)}</strong>.`
          : 'Cloud Sync is selected, but you are <strong>not signed in yet</strong>, so nothing is being synced.')
      : (folderName
          ? `Projects are stored in <strong>${esc(folderName)}</strong> on this device.`
          : '<strong>No folder opened yet</strong> &mdash; pick one below to start storing projects.');

    container.innerHTML = `
      <div class="settings-view">

        <div class="workspace-active-card ${usingCloud ? 'is-cloud' : 'is-local'}">
          <span class="workspace-active-icon">${usingCloud ? SLRIcons.databases : SLRIcons.folder}</span>
          <div class="workspace-active-body">
            <p class="workspace-active-label">Active workspace</p>
            <p class="workspace-active-name">${esc(activeLabel)}</p>
            <p class="workspace-active-where">${activeWhere}</p>
          </div>
        </div>

        ${storageSectionHTML(allProjectData, projects, usingCloud)}

        <p class="settings-group-label">Switch workspace</p>
        <div class="settings-card">
          <div class="backend-switch-row">
            <label class="backend-switch-option">
              <input type="radio" name="backend-switch" value="local" ${!usingCloud ? 'checked' : ''}>
              Local Folder
            </label>
            <label class="backend-switch-option">
              <input type="radio" name="backend-switch" value="cloud" ${usingCloud ? 'checked' : ''}>
              Cloud Sync
            </label>
          </div>
          <p class="field-hint">Local Folder reads and writes a folder on this device through the
            File System Access API &mdash; nothing leaves the machine. Cloud Sync stores the same
            data in Supabase under your account, so it follows you across browsers and devices, and
            it is the only option on mobile, Firefox and Safari.</p>
          <p class="field-hint">These are <strong>separate workspaces</strong>, not two views of the
            same projects. Switching moves nothing; each side keeps what it already has.</p>
        </div>

        <p class="settings-group-label">Local folder</p>
        <div class="settings-card">
          <p class="field-hint" style="margin-top:0">
            ${usingCloud
              ? `Not in use right now. Opening a folder switches this browser to the local
                 workspace; your cloud projects stay untouched and come back when you switch back.`
              : folderName
                ? `Currently open: <strong>${esc(folderName)}</strong>`
                : 'No folder is currently open.'}
          </p>
          <button class="btn-secondary" id="settings-open-folder" style="margin-top:10px">
            ${SLRIcons.folderOpen} ${usingCloud ? 'Open a local folder&hellip;' : 'Open different folder&hellip;'}
          </button>
        </div>

        <p class="settings-group-label">Cloud Sync</p>
        <div class="settings-card">
          ${cloudUser
            ? `<p class="field-hint" style="margin-top:0">Signed in as <strong>${esc(cloudUser.email)}</strong>.
                 Password, email address and account deletion live under
                 <button type="button" class="link-btn" id="workspace-goto-account">Account</button>.</p>`
            : `<p class="field-hint" style="margin-top:0">Not signed in. Use <strong>Sign Up / Log In</strong>
                 on the Home screen to create an account or sign in &mdash; after that, Cloud Sync keeps
                 your projects in your account.</p>`}
        </div>
      </div>`;

    const compactBtn = container.querySelector('#storage-compact');
    if (compactBtn) compactBtn.addEventListener('click', () => SLRApp.compactStorage());
    const pruneBtn = container.querySelector('#storage-prune');
    if (pruneBtn) pruneBtn.addEventListener('click', () => SLRApp.applyPruning(false));
    const pruneAllBtn = container.querySelector('#storage-prune-all');
    if (pruneAllBtn) pruneAllBtn.addEventListener('click', () => SLRApp.applyPruning(true));
    const retentionSel = container.querySelector('#storage-retention-days');
    if (retentionSel) retentionSel.addEventListener('change', () => SLRApp.setAufbewahrungTage(retentionSel.value));

    wireCloudSyncSection(container);

    const openBtn = container.querySelector('#settings-open-folder');
    if (openBtn) openBtn.addEventListener('click', () => SLRApp.openFolder());

    const acctLink = container.querySelector('#workspace-goto-account');
    if (acctLink) acctLink.addEventListener('click', () => SLRApp.navigate('account'));
  }

  // Account
  //
  // Passwort, E-Mail-Adresse und Kontoloeschung lagen bisher am Ende einer
  // zugeklappten Sektion, die "Cloud Sync (Supabase)" hiess - man musste
  // also wissen, dass das eigene Konto dort drinsteckt.
  function renderAccount(container) {
    const cloudUser  = SLRDataCloud.currentUser();
    const usingCloud = SLRData.getBackend() === 'cloud';

    const signedOutBody = `
      <div class="settings-card">
        <p class="field-hint" style="margin-top:0">
          ${usingCloud
            ? `Cloud Sync is the active workspace, but you are not signed in yet. Use
               <strong>Sign Up / Log In</strong> on the Home screen.`
            : `An account only applies to <strong>Cloud Sync</strong>. You are currently working in a
               <strong>local folder</strong>, which needs no account and stores nothing online.`}
        </p>
        <div class="settings-save-row" style="margin-top:12px">
          <button class="btn-secondary" id="account-goto-home">Go to Home</button>
          <button class="btn-secondary" id="account-goto-workspace">Workspace settings</button>
        </div>
      </div>`;

    // Mail-Adressen duerfen am @ umbrechen, nicht mitten im Wort.
    const emailHtml = cloudUser ? esc(cloudUser.email).replace('@', '@<wbr>') : '';
    const fmtDate = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
    const fmtDateTime = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; };
    const accountMeta = cloudUser
      ? [
        'Cloud Sync account',
        fmtDate(cloudUser.created_at) ? 'Member since ' + fmtDate(cloudUser.created_at) : '',
        fmtDateTime(cloudUser.last_sign_in_at) ? 'Last sign-in ' + fmtDateTime(cloudUser.last_sign_in_at) : '',
      ].filter(Boolean).join(' · ')
      : '';

    container.innerHTML = `
      <div class="settings-view">

        ${cloudUser ? `
          <div class="account-identity-card">
            <span class="account-identity-icon account-avatar" aria-hidden="true">${esc((cloudUser.email || '?').trim().charAt(0))}</span>
            <div class="account-identity-body">
              <p class="account-identity-label">Signed in as</p>
              <p class="account-identity-email">${emailHtml}</p>
              <p class="account-identity-meta">${accountMeta}</p>
            </div>
            <button class="btn-secondary" id="settings-supabase-signout-btn">Sign Out</button>
          </div>

          <p class="settings-group-label">Sign-in details</p>
          <div class="account-grid">
          <div class="account-credentials">
            <h4>Change password</h4>
            <div class="form-field">
              <label for="account-new-password">New password</label>
              <input class="form-input" id="account-new-password" type="password"
                     autocomplete="new-password" placeholder="At least 6 characters">
            </div>
            <div class="form-field">
              <label for="account-new-password2">Repeat new password</label>
              <input class="form-input" id="account-new-password2" type="password"
                     autocomplete="new-password">
            </div>
            <div class="settings-save-row">
              <button class="btn-primary" id="account-password-btn">Change password</button>
              <span class="settings-saved-msg" id="account-password-msg">Changed!</span>
            </div>
            <p class="settings-error" id="account-password-error" hidden></p>
          </div>

          <div class="account-credentials">
            <h4>Change email address</h4>
            <p class="field-hint" style="margin-top:0">
              Currently <strong class="account-email-now">${emailHtml}</strong>. Changing it is not immediate:
              Supabase sends a confirmation link to the new address &mdash; and, with the default
              "Secure email change" setting, to the current one as well. The change takes effect
              once the link(s) have been opened; until then you keep signing in with the old
              address.
            </p>
            <div class="form-field" style="margin-top:12px">
              <label for="account-new-email">New email address</label>
              <input class="form-input" id="account-new-email" type="email"
                     autocomplete="email" placeholder="name@example.com">
            </div>
            <div class="settings-save-row">
              <button class="btn-primary" id="account-email-btn">Send confirmation</button>
              <span class="settings-saved-msg" id="account-email-msg">Sent!</span>
            </div>
            <p class="settings-error" id="account-email-error" hidden></p>
          </div>
          </div>

          <p class="settings-group-label">Danger zone</p>
          <div class="danger-zone" id="account-danger-zone">
            <h4>Delete account</h4>
            <div id="account-deletion-state">
              <p class="field-hint" style="margin-top:0">
                Deletes <strong>all your projects, articles, tags and saved API keys</strong> from
                the cloud straight away. The login itself is then removed after a
                <strong>30-day grace period</strong> &mdash; sign in again within those 30 days and
                you can call it off; after that the account is gone for good.
              </p>
              <p class="field-hint">
                This affects Cloud Sync only. Anything in a local folder stays untouched on your
                own device.
              </p>
              <div class="form-field" style="margin-top:12px;margin-bottom:8px">
                <label for="account-delete-confirm">Type your email address to confirm</label>
                <input class="form-input" id="account-delete-confirm" type="email"
                       autocomplete="off" placeholder="${esc(cloudUser.email)}">
              </div>
              <button class="btn-danger" id="account-delete-btn" disabled>Delete my account</button>
              <p class="settings-error" id="account-delete-error" hidden></p>
            </div>
          </div>
        ` : signedOutBody}
      </div>`;

    if (cloudUser) {
      const signOutBtn = container.querySelector('#settings-supabase-signout-btn');
      if (signOutBtn) signOutBtn.addEventListener('click', () => SLRApp.cloudSignOut());
      wireAccountCredentials(container);
      wireAccountDeletion(container);
      // Ohne das steht hier wieder das normale Loeschformular, obwohl bereits
      // eine Loeschung laeuft — und die Schaltflaeche zum Abbrechen fehlte.
      refreshDeletionState(container);
    } else {
      const home = container.querySelector('#account-goto-home');
      if (home) home.addEventListener('click', () => SLRApp.navigate('welcome'));
      const ws = container.querySelector('#account-goto-workspace');
      if (ws) ws.addEventListener('click', () => SLRApp.navigate('workspace'));
    }
  }

  function renderSettings(container, { apiKey, instToken, openAlexKey, openAlexEmail, autoFetchEnabled, fetchMode, autoTagEnabled, autoRunScope, autoTagCategories, allTagCategories, folderName, guidedMode }) {
    const categories = Array.isArray(allTagCategories) ? allTagCategories : [];
    const enabledCategorySet = new Set(Array.isArray(autoTagCategories) && autoTagCategories.length ? autoTagCategories : categories);

    // Status lines for the collapsed headers. Kept factual and short — they
    // exist so you can answer "is this configured?" without opening anything.
    const scopusMeta = apiKey
      ? (instToken ? 'Key + token set' : 'Key set')
      : 'Not set — Scopus search off';
    const openAlexParts = [openAlexKey ? 'key' : null, openAlexEmail ? 'email' : null].filter(Boolean);
    const openAlexMeta = openAlexParts.length ? `${openAlexParts.join(' + ')} set` : 'Optional — not set';
    const automationMeta = `Auto-fetch ${autoFetchEnabled ? 'on' : 'off'} · Auto-tag ${autoTagEnabled ? 'on' : 'off'}`;
    const scopusBody = `
      <div class="scopus-api-notice">
        <span class="scopus-api-notice-icon">${SLRIcons.info}</span>
        <div>
          <strong>Without a key there is no Scopus search</strong> — unlike OpenAlex, Scopus has
          no anonymous access at all. Keys are free for academic institutions:
          <a href="https://dev.elsevier.com/apikey/manage" target="_blank" rel="noopener">register one</a>
          with your institutional account, and add the
          <a href="https://dev.elsevier.com/support.html" target="_blank" rel="noopener">institutional token</a>
          for full-text or off-campus access.
          Your key is stored only in your browser's <code>localStorage</code> and, with a local folder, in its <code>slr_config.json</code>. It is sent only to Scopus, with your searches.
        </div>
      </div>

      <div class="form-field" style="margin-top:14px">
        <label for="settings-apikey">API Key</label>
        <div class="secret-input-row">
          <input class="form-input monospace" id="settings-apikey" type="password"
            placeholder="Enter your Scopus API key"
            value="${esc(apiKey || '')}">
          <button class="btn-secondary secret-toggle-btn" type="button" data-target="settings-apikey" aria-label="Show API key" aria-pressed="false">
            <span class="secret-toggle-icon">${SLRIcons.eye}</span>
            <span class="secret-toggle-label">Show</span>
          </button>
        </div>
        <p class="field-hint">Required for Scopus searches. Leave blank to use PubMed / OpenAlex only.</p>
      </div>

      <div class="form-field">
        <label for="settings-insttoken">Institutional Token (optional)</label>
        <div class="secret-input-row">
          <input class="form-input monospace" id="settings-insttoken" type="password"
            placeholder="X-ELS-Insttoken — only required on some networks"
            value="${esc(instToken || '')}">
          <button class="btn-secondary secret-toggle-btn" type="button" data-target="settings-insttoken" aria-label="Show institutional token" aria-pressed="false">
            <span class="secret-toggle-icon">${SLRIcons.eye}</span>
            <span class="secret-toggle-label">Show</span>
          </button>
        </div>
        <p class="field-hint">Needed only when accessing Scopus from outside your institution's IP range.</p>
      </div>

      <div class="settings-save-row">
        <button class="btn-primary" id="settings-save-btn">Save Scopus Settings</button>
        <button class="btn-secondary" type="button" id="settings-scopus-test-btn">Test API Key</button>
        <span class="settings-saved-msg" id="settings-saved-msg">Saved!</span>
      </div>
      <div id="settings-scopus-test-result" class="scopus-test-result" hidden></div>`;

    const openAlexBody = `
      <div class="scopus-api-notice">
        <span class="scopus-api-notice-icon">${SLRIcons.info}</span>
        <div>
          <strong>OpenAlex rate-limits anonymous search.</strong> Once the limit is reached you
          get shortened result lists; an API key removes that. A key is free: sign in at
          <a href="https://openalex.org/" target="_blank" rel="noopener">openalex.org</a>
          with a magic link (no password) and copy it from your account. A contact email alone
          already moves requests into the polite pool.
        </div>
      </div>

      <div class="form-field" style="margin-top:14px">
        <label for="settings-openalex-key">API Key (optional)</label>
        <div class="secret-input-row">
          <input class="form-input monospace" id="settings-openalex-key" type="password"
            placeholder="Enter your OpenAlex API key"
            value="${esc(openAlexKey || '')}">
          <button class="btn-secondary secret-toggle-btn" type="button" data-target="settings-openalex-key" aria-label="Show OpenAlex API key" aria-pressed="false">
            <span class="secret-toggle-icon">${SLRIcons.eye}</span>
            <span class="secret-toggle-label">Show</span>
          </button>
        </div>
      </div>

      <div class="form-field">
        <label for="settings-openalex-email">Contact Email (optional)</label>
        <input class="form-input monospace" id="settings-openalex-email" type="email"
          placeholder="name@example.com"
          value="${esc(openAlexEmail || '')}">
        <p class="field-hint">Used as the OpenAlex <strong>mailto</strong> parameter for polite-pool requests.</p>
      </div>

      <div class="settings-save-row">
        <button class="btn-primary" id="settings-openalex-save-btn">Save OpenAlex Settings</button>
        <button class="btn-secondary" type="button" id="settings-openalex-test-btn">Test API Key</button>
        <span class="settings-saved-msg" id="settings-openalex-saved-msg">Saved!</span>
      </div>
      <div id="settings-openalex-test-result" class="scopus-test-result" hidden></div>`;

    // Rows with a toggle (title and short explanation on the left).
    const tgRow = (id, title, desc, on, extraAttr) => `
      <div class="srow">
        <div class="stxt"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</div>
        <div class="sctl"><label class="tg"><input type="checkbox" role="switch" id="${id}"${on ? ' checked' : ''} aria-label="${esc(title)}"${extraAttr || ''}><span class="sl"></span></label></div>
      </div>`;

    const automationBody = `
      <p class="field-hint" style="margin-top:0">Configure how metadata enrichment runs by default in the result lists and after new searches.</p>

      <div class="srow-list">
        ${tgRow('settings-auto-fetch-enabled', 'Auto-fetch metadata (Crossref) after search', 'Abstracts, authors, types and affiliations are fetched automatically after each successful search.', autoFetchEnabled)}
        ${tgRow('settings-auto-tag-enabled', 'Auto-tag after search', 'Journal-keyword auto-tagging runs after each successful search, like the Tag button in the result lists.', autoTagEnabled)}
        ${tgRow('settings-auto-run-scope', 'Only for newly added articles', 'Off: the automatic actions cover every eligible article in the project. On: only what the last search added. The manual Fetch and Tag buttons always cover the whole project.', autoRunScope === 'new')}
        ${tgRow('settings-fetch-mode', 'Re-fetch records that already have data', 'Off: Fetch only fills what is missing. On: Fetch overwrites everything eligible (the default for the Fetch actions and Fetch All).', fetchMode === 'all')}
      </div>
      <p class="field-hint"><strong>Worth switching auto-fetch off for large result sets.</strong> Enrichment queries Crossref once per
        record, so a few hundred articles take a while and a few thousand can run for several minutes, during which the
        search you just started is still busy. With big lists it is usually better to leave it off and run
        <em>Fetch</em> from the result lists later, once you have screened out what you do not need.</p>

      <div class="form-field">
        <label>Auto-tag disciplines</label>
        <p class="field-hint" style="margin-top:2px">
          Deselect disciplines that don't apply to this project to remove them as
          auto-tag candidates entirely — sharpens results among the ones that remain
          instead of competing against irrelevant categories. All enabled by default.
        </p>
        <div class="settings-category-grid" id="settings-autotag-categories">
          ${categories.map(cat => `
            <label class="settings-category-item">
              <input type="checkbox" value="${esc(cat)}" ${enabledCategorySet.has(cat) ? 'checked' : ''}>
              <span>${esc(cat)}</span>
            </label>`).join('')}
        </div>
        <div class="settings-category-actions">
          <button type="button" class="link-btn" id="settings-autotag-categories-all">Select all</button>
          <button type="button" class="link-btn" id="settings-autotag-categories-none">Select none</button>
        </div>
      </div>

      <div class="settings-save-row">
        <button class="btn-primary" id="settings-fetch-save-btn">Save Fetch Settings</button>
        <span class="settings-saved-msg" id="settings-fetch-saved-msg">Saved!</span>
      </div>`;

    // Three groups instead of five flat sections. The split follows the
    // question a user is actually asking when they come here: "how do I reach
    // the databases", "what should the app do on its own", "where does my
    // data live" — rather than mirroring the order the features were built in.
    // Appearance (colour scheme + visual theme). The buttons carry data-
    // attributes only; app.js handles the clicks by delegation, because this
    // view is redrawn on every visit.
    const themeMode = (function () { try { return localStorage.getItem('slr-theme') || 'dark'; } catch (e) { return 'dark'; } })();
    const themeStyle = SLRAppUI.currentStyle();
    const hiddenNav = new Set(SLRAppUI.navHidden());
    const sidebarHtml = `
        <p class="settings-group-label">Sidebar</p>
        <div class="settings-card" id="settings-nav">
          <p class="field-hint" style="margin-top:0">Choose which menu items the sidebar shows. Settings and About always stay. Hidden views remain reachable through the search box.</p>
          ${SLRAppUI.NAV_ITEMS.map(([id, label]) => tgRow('settings-nav-' + id, label, '', !hiddenNav.has(id), ` data-nav-toggle="${id}"`)).join('')}
        </div>`;

    const appearanceHtml = `
        <p class="settings-group-label">Appearance</p>
        <div class="settings-card">
          <div class="form-field">
            <label>Language</label>
            <div class="segc" role="group" aria-label="Language" data-notr>
              ${[['en', 'English'], ['de', 'Deutsch'], ['es', 'Español']].map(([k, t]) => `<button type="button" lang="${k}" data-language="${k}" aria-pressed="${k === SLRLang.l}">${t}</button>`).join('')}
            </div>
            <p class="field-hint">For the interface. Titles, abstracts and your own texts are not translated. The app reloads once.</p>
          </div>
          <div class="form-field">
            <label>Colour scheme</label>
            <div class="segc" role="group" aria-label="Colour scheme">
              ${SLRAppUI.THEME_MODES.map(([k, t]) => `<button type="button" data-theme-mode="${k}" aria-pressed="${k === themeMode}">${t}</button>`).join('')}
            </div>
            <p class="field-hint">&ldquo;Automatic&rdquo; follows the operating system. The switch in the header flips between light and dark.</p>
          </div>
          <div class="form-field">
            <label>Theme</label>
            <div class="style-grid" role="group" aria-label="Theme">
              ${SLRAppUI.STYLES.map(([k, t]) => `<button type="button" class="style-tile" data-style-key="${k}" aria-pressed="${k === themeStyle}"><span class="style-preview ${k}"><i></i></span>${t}</button>`).join('')}
            </div>
            <p class="field-hint">Changes the look only (surfaces, corners, shadows); colours stay, and light/dark works in every theme.</p>
          </div>
        </div>`;

    container.innerHTML = `
      <div class="settings-view">
        ${appearanceHtml}
        ${sidebarHtml}

        <p class="settings-group-label">Database access</p>
        ${collapseSection({
          id: 'settings-scopus',
          title: 'Scopus API',
          meta: scopusMeta,
          metaSet: !!apiKey,
          open: !apiKey,
          body: scopusBody,
        })}
        ${collapseSection({
          id: 'settings-openalex',
          title: 'OpenAlex API',
          meta: openAlexMeta,
          metaSet: openAlexParts.length > 0,
          open: false,
          body: openAlexBody,
        })}

        <p class="settings-group-label">Automation</p>
        ${collapseSection({
          id: 'settings-automation',
          title: 'Fetch &amp; auto-tag',
          meta: automationMeta,
          metaSet: autoFetchEnabled || autoTagEnabled,
          open: false,
          body: automationBody,
        })}

        <p class="settings-group-label">Guidance</p>
        <div class="settings-card">
          ${tgRow('settings-guided-mode', 'Guided mode', 'Each view explains itself once with a short set of cards: what the page is for and what to do here first. Page through them with &lsaquo; and &rsaquo; or by swiping, skip them for now, or silence them for a single view.', guidedMode)}
          <div class="srow"><div class="stxt"><b>Show all guides again</b><small>Brings back the cards you have already dismissed.</small></div><div class="sctl"><button type="button" class="btn-secondary" id="settings-guided-reset">Reset guides</button></div></div>
        </div>

        <p class="settings-group-label">Reading</p>
        ${renderReadAloudSection()}

        <p class="settings-group-label">Tags</p>
        <div id="settings-tags-mount"></div>

        <p class="settings-foot"><button type="button" class="link-btn" id="settings-privacy-link">See what's stored and why</button></p>
      </div>`;

    function collectSettingsFromForm() {
      const categoryBoxes = [...container.querySelectorAll('#settings-autotag-categories input[type="checkbox"]')];
      const checkedCategories = categoryBoxes.filter(cb => cb.checked).map(cb => cb.value);
      // Empty selection means "restrict to nothing", which would silently
      // disable auto-tagging entirely — treat "none checked" as "all enabled"
      // instead, since that's almost certainly not what a user intends.
      const autoTagCategoriesValue = checkedCategories.length ? checkedCategories : categories;
      return {
        apiKey: container.querySelector('#settings-apikey').value.trim(),
        instToken: container.querySelector('#settings-insttoken').value.trim(),
        openAlexKey: container.querySelector('#settings-openalex-key').value.trim(),
        openAlexEmail: container.querySelector('#settings-openalex-email').value.trim(),
        autoFetchEnabled: container.querySelector('#settings-auto-fetch-enabled').checked,
        autoTagEnabled: container.querySelector('#settings-auto-tag-enabled').checked,
        autoRunScope: container.querySelector('#settings-auto-run-scope').checked ? 'new' : 'all',
        autoTagCategories: autoTagCategoriesValue,
        fetchMode: container.querySelector('#settings-fetch-mode').checked ? 'all' : 'missing',
        guidedMode: !!(container.querySelector('#settings-guided-mode') || { checked: true }).checked,
      };
    }

    // Jede Aenderung wird sofort gespeichert und ueberlebt damit das
    // Neuladen. Vorher galt eine umgestellte Auswahl erst, wenn man den
    // passenden Speicherknopf fand — wer „Auto-fetch" abschaltete und die
    // Seite neu lud, fand es wieder eingeschaltet vor.
    //
    // Kurz aufgeschoben, damit ein Haken nach dem anderen in den Disziplinen
    // nicht ebenso viele Schreibvorgaenge ausloest; der Speicherknopf bleibt
    // fuer die Schluessel, die zusaetzlich in den Arbeitsordner geschrieben
    // werden.
    let sofortTimer = null;
    const sofortSpeichern = () => {
      clearTimeout(sofortTimer);
      sofortTimer = setTimeout(() => { void SLRApp.saveSettings(collectSettingsFromForm()); }, 350);
    };
    [
      '#settings-auto-fetch-enabled', '#settings-auto-tag-enabled',
      '#settings-auto-run-scope', '#settings-fetch-mode', '#settings-guided-mode',
      '#settings-apikey', '#settings-insttoken',
      '#settings-openalex-key', '#settings-openalex-email',
    ].forEach(wahl => {
      const el = container.querySelector(wahl);
      if (el) el.addEventListener('change', sofortSpeichern);
    });
    container.querySelectorAll('#settings-autotag-categories input[type="checkbox"]')
      .forEach(cb => cb.addEventListener('change', sofortSpeichern));

    const fuehrungKnopf = container.querySelector('#settings-guided-reset');
    if (fuehrungKnopf) {
      fuehrungKnopf.addEventListener('click', () => {
        fuehrungZuruecksetzen();
        SLRApp.showToast('Guides will show again.', false);
      });
    }

    function flashSavedMsg(id) {
      const msg = container.querySelector(id);
      if (msg) {
        msg.classList.add('visible');
        setTimeout(() => msg.classList.remove('visible'), 2000);
      }
    }

    container.querySelector('#settings-save-btn').addEventListener('click', async () => {
      await SLRApp.saveSettings(collectSettingsFromForm());
      flashSavedMsg('#settings-saved-msg');
    });

    container.querySelector('#settings-openalex-save-btn').addEventListener('click', async () => {
      await SLRApp.saveSettings(collectSettingsFromForm());
      flashSavedMsg('#settings-openalex-saved-msg');
    });

    container.querySelector('#settings-fetch-save-btn').addEventListener('click', async () => {
      await SLRApp.saveSettings(collectSettingsFromForm());
      flashSavedMsg('#settings-fetch-saved-msg');
    });

    container.querySelector('#settings-autotag-categories-all')?.addEventListener('click', () => {
      container.querySelectorAll('#settings-autotag-categories input[type="checkbox"]').forEach(cb => { cb.checked = true; });
      sofortSpeichern();
    });
    container.querySelector('#settings-autotag-categories-none')?.addEventListener('click', () => {
      container.querySelectorAll('#settings-autotag-categories input[type="checkbox"]').forEach(cb => { cb.checked = false; });
      sofortSpeichern();
    });

    container.querySelector('#settings-scopus-test-btn').addEventListener('click', async () => {
      const btn = container.querySelector('#settings-scopus-test-btn');
      const resultEl = container.querySelector('#settings-scopus-test-result');
      if (!btn || !resultEl) return;
      btn.disabled = true;
      const originalLabel = btn.textContent;
      btn.textContent = 'Testing…';
      resultEl.hidden = false;
      resultEl.className = 'scopus-test-result';
      resultEl.textContent = 'Contacting api.elsevier.com…';
      try {
        const keyInput = container.querySelector('#settings-apikey').value.trim();
        const tokenInput = container.querySelector('#settings-insttoken').value.trim();
        const result = await SLRApp.testScopusApiKey(keyInput, tokenInput);
        resultEl.innerHTML = formatScopusTestResult(result);
        resultEl.classList.add(result.hasKey && result.std && result.std.ok ? 'scopus-test-ok' : 'scopus-test-fail');
      } catch (err) {
        resultEl.textContent = `Test failed: ${err && err.message ? err.message : String(err)}`;
        resultEl.classList.add('scopus-test-fail');
      } finally {
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });

    container.querySelector('#settings-openalex-test-btn')?.addEventListener('click', async () => {
      const btn = container.querySelector('#settings-openalex-test-btn');
      const resultEl = container.querySelector('#settings-openalex-test-result');
      if (!btn || !resultEl) return;
      btn.disabled = true;
      const originalLabel = btn.textContent;
      btn.textContent = 'Testing…';
      resultEl.hidden = false;
      resultEl.className = 'scopus-test-result';
      resultEl.textContent = 'Contacting api.openalex.org…';
      try {
        const r = await SLRApp.testOpenAlexKey(
          container.querySelector('#settings-openalex-key').value.trim(),
          container.querySelector('#settings-openalex-email').value.trim());
        if (r.ok) {
          const used = [r.hasKey ? 'API key' : null, r.hasEmail ? 'contact email' : null].filter(Boolean);
          resultEl.innerHTML = `<div>&#10003; OpenAlex responded (HTTP ${esc(String(r.status))}).</div>` +
            (used.length
              ? `<div>Accepted with your ${esc(used.join(' and '))} — requests run outside the anonymous pool.</div>`
              : `<div>No key or contact email set, so this ran anonymously. That works, but is the first thing rate-limited under load.</div>`);
          resultEl.classList.add('scopus-test-ok');
        } else {
          resultEl.innerHTML = `<div>&#10007; OpenAlex refused the request (HTTP ${esc(String(r.status))}${r.detail ? `: ${esc(r.detail)}` : ''}).</div>`;
          resultEl.classList.add('scopus-test-fail');
        }
      } catch (err) {
        resultEl.textContent = `Test failed: ${err && err.message ? err.message : String(err)}`;
        resultEl.classList.add('scopus-test-fail');
      } finally {
        btn.disabled = false;
        btn.textContent = originalLabel;
      }
    });

    container.querySelector('#settings-privacy-link')?.addEventListener('click', () => {
      SLRApp.navigate('privacy');
    });

    wireReadAloudSection(container);
    wireCollapseSections(container);

    container.querySelectorAll('.secret-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = container.querySelector(`#${btn.dataset.target}`);
        if (!input) return;
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        btn.setAttribute('aria-pressed', visible ? 'false' : 'true');
        btn.setAttribute('aria-label', visible ? 'Show secret' : 'Hide secret');
        const icon = btn.querySelector('.secret-toggle-icon');
        const label = btn.querySelector('.secret-toggle-label');
        if (icon) icon.innerHTML = visible ? SLRIcons.eye : SLRIcons.eyeOff;
        if (label) label.textContent = visible ? 'Show' : 'Hide';
      });
    });
  }

  //  Privacy view
  // Everything below is drawn directly from what the code actually does —
  // every localStorage/IndexedDB key and every external endpoint named here
  // was verified by reading js/app.js, js/app-ui.js, js/data.js,
  // js/data-local.js, js/data-supabase.js, and supabase/schema.sql. Nothing
  // here is boilerplate — if a mechanism changes, this page has to change
  // with it.

  function renderPrivacy(container) {
    // English in every interface language: a half-translated privacy page would mislead.
    const english = !window.SLRLang || SLRLang.l === 'en';
    container.innerHTML = `
      ${english ? '' : '<p class="field-hint" style="margin:0 0 12px">This page is available in English only.</p>'}
      <div class="settings-view" lang="en" data-notr>
        <div class="view-head">
          <p class="view-subtitle">What this app stores, why, and how to remove it — based on what the code actually does, not a template.</p>
        </div>

        <div class="settings-section">
          <h3>Stored in this browser (<code>localStorage</code>)</h3>
          <p class="privacy-lead">Not cookies: <code>localStorage</code> is a
            different mechanism with different rules — it is scoped to this browser profile and
            this site's origin, no other site can read it, and unlike a cookie it is never
            attached to requests automatically. Only what you explicitly search or save is sent
            anywhere, covered further down.</p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.sun}</span><span><strong>Theme</strong> (<code>slr-theme</code>) &mdash; remembers dark/light mode. Optional; resets to dark if cleared.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.projects}</span><span><strong>Layout preferences</strong> (<code>slr-sidebar-collapsed</code>, <code>slr-actions-visible</code>, <code>slr-projects-sort</code>, <code>slr-pinned-projects</code>, <code>slr-library-tree</code>, <code>slr-detail-mode</code>, <code>slr-show-all</code>, <code>slr-reader</code>, <code>slr-charts</code>, <code>slr-globe-mode</code>, <code>slr-lit-sections</code>, <code>slr-lit-more</code>, <code>slr-lit-style</code>, <code>slr-language</code>, <code>slr-style</code>, <code>slr-navhide</code>, <code>slr-open-sections</code>, <code>slr-history-view</code>, <code>slr-db-view</code>, <code>slr-db-sort</code>, <code>slr-db-logos</code>, <code>slr-search-query-height</code>, <code>slr-search-drawer2-&hellip;</code>, <code>slr-tag-breakdown-visible</code>, <code>slr-viz-palette</code>, <code>slr-bars-row-height</code>, <code>slr-prisma-chart-height</code>, <code>slr-world-chart-height</code>, <code>slr-export-opt</code>, <code>slr-card-opt</code>) &mdash; sidebar and toolbar state, visual theme, hidden menu items, project sort order, pinned projects, open branches of the library tree, detail view, PDF reader zoom, last chart with its size and palette, export choices, citation style, interface language. Optional convenience only.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.history}</span><span><strong>Where you left off</strong> (<code>slr-last-active-folder</code>, <code>slr-last-active-view</code>, <code>slr-project-last-opened</code>, <code>slr-project-icons</code>, <code>slr-db-used</code>, <code>slr-query-builder</code>, <code>slr-aufbewahrung-tage</code>) &mdash; the last project and view, when each project was opened, its icon, databases used recently, how long the trash is kept, and the draft in the Query Creator, which contains your search terms. Optional.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Read-aloud choices</strong> (<code>slr-tts</code>) &mdash; voice engine, voice and speed. Optional.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span><strong>Guide state</strong> (<code>slr-guided-mode</code>, <code>slr-guided-muted</code>) &mdash; whether the guided cards are on, and which views you silenced. Optional.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.folder}</span><span><strong>Active workspace backend</strong> (<code>slr-backend</code>) &mdash; whether Local Folder or Cloud Sync is currently selected. Needed so the app knows which one to reconnect to on your next visit.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.refresh}</span><span><strong>Automation preferences</strong> (<code>slr-auto-fetch-enabled</code>, <code>slr-auto-tag-enabled</code>, <code>slr-auto-run-scope</code>, <code>slr-auto-tag-categories</code>, <code>slr-autotag-scheme</code>, <code>slr-fetch-mode</code>) &mdash; your chosen auto-enrichment/auto-tagging settings. Optional.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.settings}</span><span><strong>API credentials you enter</strong> (<code>slr-apikey</code>, <code>slr-insttoken</code>, <code>slr-openalex-key</code>, <code>slr-openalex-email</code>) &mdash; only stored if you type them into Settings, so you don't have to retype them. Optional &mdash; the app works without them, just with lower rate limits on Scopus/OpenAlex. In Local Folder mode, the same values are also written into that folder's own <code>slr_config.json</code> on your device (nowhere else), so they are there again when you open the folder in another browser.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.supabaseLogo}</span><span><strong>Cloud Sync connection override</strong> (<code>slr-supabase-url</code>, <code>slr-supabase-anon-key</code>) &mdash; only present if you've pointed Cloud Sync at a different Supabase project than the one built into the app (e.g. self-hosting). Not used otherwise.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span><strong>Cloud Sync sign-in session</strong> (Cloud Sync mode only) &mdash; Supabase's own client library stores your access/refresh tokens in <code>localStorage</code> under a key it manages itself (prefixed <code>sb-</code>) so you stay signed in between visits. The access token expires automatically (about an hour) and refreshes quietly while you use the app; after a long absence you'll simply be asked to sign in again.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>Stored in this browser (<code>IndexedDB</code>, <code>Cache Storage</code>)</h3>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.refresh}</span><span><strong>Offline copy of the app</strong> (Cache Storage, <code>slr-shell-v3</code>) &mdash; the app's own program files, kept by a service worker so the app also starts without a connection. Online, the current files are always fetched first. Contains no project data.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Voice engine files</strong> (Cache Storage, <code>slr-voice-engine-v1</code>) &mdash; only once natural voices have been used: the engine's WebAssembly and speech-sound data, so the voices work offline. Contains nothing about you or your projects. Clearing site data removes both caches.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.folderOpen}</span><span><strong>Local folder connection</strong> (Local Folder mode only; database <code>slr-harvester-web</code>, store <code>handles</code>) &mdash; the browser's own reference/permission handle to the folder you picked, so the app can reconnect without re-prompting the picker every visit. This holds a permission token, not file contents &mdash; your actual project files (search results, tags, etc.) live only inside the folder you chose on your own device, read and written live through the File System Access API. Nothing about them is copied into browser storage.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>Sent to external services</h3>
          <p class="privacy-lead">Only when you actively search or enrich
            articles &mdash; each request goes directly from your browser to that service, not
            through any server this app runs (there isn't one). Each is an independent third
            party with its own privacy policy; this app has no visibility into what they log.</p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>Scopus</strong> (api.elsevier.com) &mdash; your search query, and your API key / institutional token as request headers if you've configured one.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>PubMed</strong> (eutils.ncbi.nlm.nih.gov) &mdash; your search query. No key required or sent.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>OpenAlex</strong> (api.openalex.org) &mdash; your search query, and your OpenAlex key/contact email as a parameter, only if you've set them in Settings.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.refresh}</span><span><strong>Crossref</strong> (api.crossref.org) &mdash; your search query when you search Crossref, and DOI-based lookups when you use Fetch Abstracts/Authors/Types/Affiliations or the Crossref check in the reference library (the fetch functions also run automatically after a search if auto-fetch is on). A fixed placeholder contact address is sent as Crossref's polite-pool parameter, never your own email.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>DOAJ</strong> (doaj.org) &mdash; your search query when you search DOAJ. No key required or sent.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>Database logos</strong> (Google&rsquo;s favicon service, <code>t0.gstatic.com</code>) &mdash; only if you switch on <strong>Logos</strong> in the Databases view. The Databases and Search views then load each logo from there and keep none. The service sees your IP address and which database sites are listed; nothing about your searches or projects.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>Sending records to Zotero</h3>
          <p class="privacy-lead">Only if you use <strong>Send to Zotero</strong> from the export menu.
            Nothing goes there otherwise, and the file downloads (.ris, .bib, .csv) contact no one at all &mdash;
            they are written by this browser and never leave it until you hand them to something else.</p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.download}</span><span><strong>Zotero</strong> (api.zotero.org) &mdash;
              the records you chose to send: title, authors, abstract, journal or book title, date, DOI, the
              record's database identifier, and your own tag and comment if you made one. Your Zotero API key
              travels as a request header. Which collection you picked is read from the same account.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.settings}</span><span><strong>Where the key is kept</strong> &mdash;
              in this browser's local storage under <code>slr-zotero-key</code>, on this device only. It is
              never written into a project, never synced, and goes to no host other than api.zotero.org.
              Clearing site data removes it; so does deleting it in Zotero, which revokes it everywhere.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>Read aloud</h3>
          <p class="privacy-lead">Only if you use the <strong>Read aloud</strong> button. What
            leaves the device depends on the voice engine chosen in Settings.</p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Natural voices</strong> &mdash;
              the speech is computed inside this browser; <strong>the text being read is not sent anywhere</strong>.
              To do that, the browser downloads the engine and the voice from
              ${SLRTts.NEURAL_REMOTE_HOSTS.map(h => `<strong>${esc(h.host)}</strong> (${esc(h.what)})`).join(', ')}.
              Like any download, these services receive your IP address and browser identification, and may log them.
              The program code of the engine is served by this app itself; only binary engine files and voice data come from these hosts.
              Voice models (~63&nbsp;MB per language) are stored in this browser's private file storage (<code>OPFS</code>, folder <code>piper</code>)
              and can be removed under Settings &rarr; Read aloud.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>First use needs a connection</strong> &mdash;
              after that, the voice model and the engine files are kept on this device and the voice also works offline.
              A voice not yet used online, or any voice while a tracking or ad filter blocks these hosts, is unavailable;
              the app then reads with a device voice instead and says so.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Device voices</strong> &mdash;
              provided by your browser and operating system; this app sends nothing itself. Some of them, however, are
              generated on the browser vendor's servers &mdash; in Edge the voices named <em>Online (Natural)</em>, in Chrome
              the <em>Google</em> voices. With those, <strong>the text being read is sent to Microsoft or Google</strong>.
              The voice lists in Settings mark them <em>online</em>; a voice without that mark runs locally.</span></li>
          </ul>
          <details class="privacy-voice-licences">
            <summary>Voice licences</summary>
            <p class="privacy-lead">Each natural voice is trained on a speech dataset with its own terms (from the voice's
              model card at rhasspy/piper-voices). The app does not redistribute the models; your browser fetches them
              from Hugging Face. Only voices whose whole training lineage is openly licensed are offered &mdash; most
              other Piper voices are fine-tuned from a voice whose recordings are licensed for research only.</p>
            <ul class="about-feature-list">
              ${['de', 'en'].flatMap(lang => SLRTts.PIPER_VOICES[lang])
                .map(v => `<li><span><strong>${esc(v.label.split(' — ')[0])}</strong> (${esc(v.id)}${v.speaker != null ? ', speaker ' + esc(String(v.speaker)) : ''}) &mdash; ${esc(v.licence)}, ${esc(v.dataset)}</span></li>`)
                .join('')}
            </ul>
            <p class="privacy-lead">Engine code: piper-tts-web (MIT), ONNX Runtime Web (MIT, Microsoft), piper-wasm (MIT; includes eSpeak NG, GPL-3.0-or-later).</p>
          </details>
        </div>

        <div class="settings-section">
          <h3>Cloud Sync (Supabase) — if you Sign Up / Log In</h3>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.user}</span><span><strong>Account</strong> &mdash; your email and password go to Supabase's Auth service, which stores the password using standard industry hashing; this app itself never stores or sees your password.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.project}</span><span><strong>Project data</strong> &mdash; search results, tags, corpus/selected status, saved search terms, and the Scopus/OpenAlex credentials you entered are stored in this app's Supabase database, in rows tied to your account.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span><strong>Who can access it</strong> &mdash; Row Level Security policies restrict every row to your own account at the application layer, so no other signed-in user can read or write your data through the app. Worth stating plainly: this app currently uses one shared Supabase project (not one per user), so its administrator has the same underlying database access any hosted-service operator has via the Supabase dashboard — the same as for any backend service you sign up for, just not left unsaid here.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>What isn't here</h3>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span><strong>No cookies of any kind</strong> &mdash; not one is ever set. No session cookies, no tracking cookies, no third-party ad cookies. There is no server-side session to keep; what the app stores, it stores in this browser as listed at the top of this page.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span>No analytics, tracking, or fingerprinting scripts. The app currently loads zero third-party scripts at startup at all &mdash; even the Supabase SDK is vendored into this app's own files rather than pulled from a CDN.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.check}</span><span>No ad networks, no session-replay tools, no data brokers.</span></li>
          </ul>
        </div>

        <div class="settings-section">
          <h3>Deleting your data</h3>
          <p class="privacy-lead">
            <strong>In this browser</strong> — everything listed above (all <code>localStorage</code>
            keys and the IndexedDB entry) is scoped to this browser profile and this site's origin.
            Your browser's own <strong>"Clear site data" / "Clear browsing data"</strong> removes all
            of it in one step and resets the app to a first-visit state (Chrome/Edge: the padlock
            icon next to the address bar → Site settings → Clear data).
          </p>
          <p class="privacy-lead">
            <strong>Local Folder</strong> — your research data was never copied anywhere else. It is
            the files in the folder you chose, fully under your own control; delete them like any
            other files.
          </p>
          <p class="privacy-lead">
            <strong>Natural read-aloud voices</strong> — if you enabled them, the downloaded voice
            models sit in this browser's Origin Private File System. <em>Settings → Reading → Read
            aloud → Remove downloads</em> deletes them; so does clearing site data.
          </p>
        </div>

        <div class="settings-section">
          <h3>Deleting your Cloud Sync account</h3>
          <p class="privacy-lead">
            You can delete your account yourself, from
            <button type="button" class="link-btn" id="privacy-goto-settings">Settings → Cloud Sync</button>.
            Two things happen, and they happen on different timelines — deliberately, and worth
            being precise about:
          </p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.trash}</span><span><strong>Your data is deleted immediately.</strong> Every project, article, tag, comment and saved API key belonging to your account is removed from the database the moment you confirm. This is the part that actually matters for privacy, and it is not deferred.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.history}</span><span><strong>The login is removed after 30 days.</strong> A grace period, so an account deleted by mistake is recoverable: sign in again within those 30 days and Settings offers <em>Cancel deletion</em>. After that the login record is deleted for good and the email address is no longer held anywhere.</span></li>
          </ul>
          <p class="privacy-lead">
            To be straight about the mechanics: this app is a static site holding only a public
            anon key, which by design cannot delete a login record — that needs elevated database
            rights. So the app deletes what it is allowed to delete (all your rows) right away and
            records the account removal, which a scheduled job on the database carries out once the
            30 days are up. If you would rather not wait, or want written confirmation, ask via
            <a href="https://github.com/socresearcher/slr-harvester/issues" target="_blank" rel="noopener">GitHub</a>.
          </p>
          <p class="privacy-lead">
            <strong>Signing out</strong> is separate and harmless: it clears the session on this
            device only and leaves your account and data untouched.
          </p>
        </div>
      </div>`;

    container.querySelector('#privacy-goto-settings')?.addEventListener('click', () => SLRApp.navigate('settings'));
  }

  //  About view

  function renderAbout(container) {
    // Rebuilt around the questions people actually arrive with. What used to
    // be five prose sections (Integrated Databases, Data Enrichment, Scopus
    // API Notes, Compatibility, plus the mode explanation) is the same
    // information, re-cut as answers and collapsed by default — the page now
    // opens as a short list you can scan instead of a wall you have to read.
    const qa = [
      {
        id: 'qa-browsers',
        q: 'Which browsers and devices work?',
        a: `<p><strong>Cloud Sync works everywhere</strong> — any modern browser, desktop or
            mobile.</p>
           <p><strong>Local Folder needs Chrome 86+ or Edge 86+ on desktop.</strong> It relies on
            the File System Access API (<code>showDirectoryPicker</code>), which desktop Firefox
            and Safari don't implement — and which no mobile browser implements at all, whatever
            the vendor. On those, use Sign Up / Log In from the Home screen instead.</p>`,
      },
      {
        id: 'qa-mode',
        q: 'Local Folder or Cloud Sync — which should I pick?',
        a: `<p><strong>Local Folder</strong> keeps every project as plain JSON files in a folder
            you choose on your own device. Nothing about them is uploaded, the app works offline,
            and the files stay readable without this app. It also shares its format with the
            desktop version. Works on cloud-synced drives (OneDrive, Google Drive) too.</p>
           <p><strong>Cloud Sync</strong> stores the same data in this app's Supabase project
            under your account, so it follows you across browsers and devices — the only option
            on phones and in Firefox/Safari.</p>
           <p>You can switch between them in Settings; they are separate workspaces, not two
            views of the same one.</p>`,
      },
      {
        id: 'qa-databases',
        q: 'Which databases can I search?',
        a: `<ul>
              <li><strong>Scopus</strong> — requires an institutional API key (elsevier.com)</li>
              <li><strong>PubMed</strong> — free, no key required (NCBI E-utilities)</li>
              <li><strong>OpenAlex</strong> — free and open, no key required</li>
              <li><strong>Crossref</strong> — free, no key; relevance search over DOI metadata, no Boolean logic</li>
              <li><strong>DOAJ</strong> — free, no key; open-access journals, at most 1,000 records per query</li>
            </ul>
           <p>All five are searchable directly from the Search view.</p>`,
      },
      {
        id: 'qa-scopus-key',
        q: 'Do I need a Scopus API key?',
        a: `<p>No — PubMed, OpenAlex, Crossref and DOAJ work without any key, and you can run a
            complete review on those alone. A Scopus key only unlocks Scopus as an additional source.</p>
           <p>Free keys for academic institutions are available at
            <a href="https://dev.elsevier.com/" target="_blank" rel="noopener">dev.elsevier.com</a>.
            Enter it under <button class="link-btn" id="about-goto-settings">Settings</button>,
            where you can also test that it works.</p>`,
      },
      {
        id: 'qa-abstracts',
        q: 'Why are some abstracts empty, and why do I only see one author?',
        a: `<p>Both are Scopus API limits, not bugs here.</p>
           <p><strong>Abstracts:</strong> full text from the Abstract Retrieval API needs an
            institutional subscription <em>and</em> access from a subscribed network (campus or
            VPN); an InstToken may be required on top. Without that, abstracts can come back empty
            even with a valid personal key.</p>
           <p><strong>Authors:</strong> the Scopus Search API returns only the first author and
            truncates the rest.</p>
           <p>Both have the same fix: <strong>Fetch Abstracts</strong> and <strong>Fetch
            Authors</strong> in the Articles view pull the missing pieces from Crossref by DOI —
            free, no key, no subscription.</p>`,
      },
      {
        id: 'qa-fetch',
        q: 'What do the Fetch buttons do?',
        a: `<p>They fill in metadata the search results left out. All are free and need no key:</p>
            <ul>
              <li><strong>Fetch Abstracts</strong> — missing abstracts (Crossref, via DOI)</li>
              <li><strong>Fetch Authors</strong> — the complete author list (Crossref, via DOI)</li>
              <li><strong>Fetch Types</strong> — document type: Article, Chapter, Preprint, …</li>
              <li><strong>Fetch Affiliations</strong> — institution names and countries (DOI / OpenAlex / PMID)</li>
            </ul>
            <p><strong>Fetch Everything</strong> runs all four in one pass. Settings can run them
            automatically after each search.</p>`,
      },
      {
        id: 'qa-data',
        q: 'Where is my data stored?',
        a: `<p>In Local Folder mode: only in the folder you picked, on your device. No project
            data is sent anywhere — the only outbound requests are the searches themselves, going
            straight from your browser to the academic databases.</p>
           <p>In Cloud Sync mode: in this app's Supabase project, in rows tied to your account.</p>
           <p><button type="button" class="link-btn" id="databases-privacy-link">Privacy &amp;
            Cookies</button> has the full, key-by-key breakdown — including what is kept in
            browser storage and what is sent to which service.</p>`,
      },
      {
        id: 'qa-results',
        q: 'What are Initial, Selected and Corpus?',
        a: `<p>The three stages of screening, shown as tabs of the <strong>Results</strong> menu item.
            <strong>Initial</strong> is everything your searches returned (not all of it are articles: books,
            chapters, datasets &hellip;, which is why the cards carry a type icon). <strong>Selected</strong> are
            the records you picked after a first look, <strong>Corpus</strong> is the final set.
            Use the buttons on a card to move it; nothing happens when you swipe.</p>`,
      },
      {
        id: 'qa-trash',
        q: 'What happens to a query I delete or put in the trash?',
        a: `<p>A query in the <strong>trash</strong> is treated as deleted: its records disappear from the
            lists, the charts, the PRISMA counts and the author rankings, and come back when you restore the
            query. Archived queries stay part of the project. <em>Delete</em> in the trash removes a query for good.</p>`,
      },
      {
        id: 'qa-cited-authors',
        q: 'What do “Within this project” and “Everything cited” mean under Cited Authors?',
        a: `<p><strong>Within this project</strong> counts how often authors of the articles in the chosen list
            are cited by other articles of the same list. That needs reference lists, which are not stored
            (they would use up most of the space); they are loaded per visit with <em>Fetch &rarr; Citation
            network</em>, and only OpenAlex records have them &mdash; so it can be empty.</p>
           <p><strong>Everything cited</strong> asks OpenAlex who appears in the reference lists of your
            articles, also outside your project. OpenAlex answers up to 50 articles at a time (a
            &ldquo;batch&rdquo;); the answer is not saved, so it is gone when you leave the chart.</p>`,
      },
      {
        id: 'qa-search-in',
        q: 'What does “Search in” do?',
        a: `<p>It says <em>where</em> in a record your words must appear. Every source has its own list,
            because each database indexes different fields (Scopus: title, abstract, keywords, author &hellip;;
            PubMed: title/abstract, MeSH &hellip;; Crossref and DOAJ: title, author, journal &hellip;).
            For Scopus, PubMed and DOAJ the choice is written into the query for you &mdash; unless you
            typed your own field codes, in which case the query goes out exactly as written. History records
            the query that actually ran, so a search can be repeated and reported.</p>`,
      },
      {
        id: 'qa-query-creator',
        q: 'How does the Query Creator work?',
        a: `<p>Open it with the button above the query field in <strong>Search</strong>. Each box holds one concept of
            your question: add every synonym as its own term. Terms in a box are joined with OR, boxes with AND, and a box
            marked <em>Exclude</em> with NOT. On the right you see the same strategy in the syntax of each database,
            with a note wherever a database cannot do what you asked.</p>
           <p><em>Check hits</em> asks how many records match without retrieving them. <em>Search</em> runs the ticked
            databases one after another; each run lands in the Query History. <em>Copy strategy</em> gives you concepts, years
            and queries as text for your methods section. No AI service is involved, and your draft stays in this browser.</p>`,
      },
      {
        id: 'qa-offline',
        q: 'Does it work offline?',
        a: `<p>In Local Folder mode, yes — everything except searching and fetching, which need
            the databases. Reading, tagging, screening, exporting and the charts all run locally.</p>
           <p>One more exception: <strong>natural read-aloud voices</strong> need a connection the
            first time, because their engine and voice files come from outside hosts. After that they
            are kept on the device and work offline; a voice not yet used falls back to a device voice.</p>
           <p>In a browser served over <code>https</code> the app also <strong>starts offline</strong>
            once it has been opened online — its files are kept by a service worker.</p>
           <p>There is no build step and no framework: the app is plain HTML/CSS/JS and even opens
            straight from <code>index.html</code>. All program code is served by the app itself;
            the only remote files are the binary engine and voice data of the natural voices.</p>`,
      },
    ];

    const featureList = `
      <ul class="about-feature-list">
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>Multi-database search</strong> &mdash; Scopus, PubMed, OpenAlex, Crossref and DOAJ in one Search view</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.search}</span><span><strong>Query Creator</strong> &mdash; concepts and synonyms (PICO, PCC, PEO, SPIDER or free) become one query per database, with hit counts, one run over several databases and the whole strategy as text for the methods section</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.refresh}</span><span><strong>Crossref enrichment</strong> &mdash; abstracts, full author lists, document types and affiliations by DOI</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.corpus}</span><span><strong>Results in three lists</strong> &mdash; Initial &rarr; Selected &rarr; Corpus as tabs of one menu item, with per-article comments, document-type icons and one compact search and filter bar; move, tag or annotate many articles at once, with undo</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.tag}</span><span><strong>Tagging</strong> &mdash; keyword auto-tagging, editable rules, aliases, and ${COLOR_SCHEMES.length} colour palettes</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.search}</span><span><strong>Advanced list search</strong> &mdash; semicolon for AND, OR for alternatives, a leading minus to exclude, across title, abstract and journal</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.chart}</span><span><strong>Visualisations</strong> &mdash; 26 charts in six groups, among them years, tags, the PRISMA flow, a world map and globe, citations, terms and cross tables; export as SVG, PNG, CSV or to the clipboard</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.articles}</span><span><strong>Reference library</strong> &mdash; Local Folder mode: bibliographic details, collections, notes, attachments and a reader for PDFs with highlights; import and export as BibTeX, RIS, CSL-JSON and CSV, reference lists in APA, Chicago, Harvard and MLA, duplicate check</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.download}</span><span><strong>Projects as files</strong> &mdash; export a whole project as one file and import it in another browser, folder or account; queries and records are not stored twice</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.settings}</span><span><strong>Three languages</strong> &mdash; English, German and Spanish; your data and the privacy page stay as they are</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.network}</span><span><strong>Citation network</strong> &mdash; the whole selection as a network by year and citations, or the neighbours of one article; built from reference lists fetched on demand</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Read aloud</strong> &mdash; abstracts spoken in English or German, either with the voices already on your device or with neural voices that run entirely in the browser</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.share}</span><span><strong>Sharing</strong> &mdash; send a single article on as citation plus DOI link, through the device's own share sheet or by copy, email, messenger or file</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.history}</span><span><strong>Query history</strong> &mdash; past searches with the query that actually ran, result counts and previews; cards or list, bulk archive and delete; trashed queries stay out of every list and chart</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.palette}</span><span><strong>Themes &amp; layout</strong> &mdash; ten looks plus light/dark/automatic, a search box for the whole app, sidebar items you can hide, and a layout that works on phones</span></li>
        <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.supabaseLogo}</span><span><strong>Local folder or Cloud Sync</strong> &mdash; your files on your device, or synced across devices</span></li>
      </ul>`;

    const versionsBody = `
      <div class="about-v2-banner">
        <div class="about-v2-header">
          <span class="about-v2-badge">V2</span>
          <strong>Version 2 &mdash; Web App</strong>
        </div>
        <ul class="about-feature-list">
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.folderOpen}</span><span><strong>Browser-based</strong> &mdash; no installation, no build step, no CDN</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.githubLogo}</span><span><strong>Hosted on GitHub Pages</strong> &mdash; <a href="https://socresearcher.github.io/slr-harvester/" target="_blank" rel="noopener">socresearcher.github.io/slr-harvester</a></span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.supabaseLogo}</span><span><strong>Cloud Sync</strong> &mdash; optional Supabase-backed workspace, including mobile</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>PubMed and OpenAlex</strong> added alongside Scopus</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.network}</span><span><strong>Citation network</strong> &mdash; per article, and as a chart of the whole selection</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.articles}</span><span><strong>Results</strong> &mdash; Articles, Selected and Corpus merged into one menu item with Initial / Selected / Corpus tabs; swiping a card no longer changes anything</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.search}</span><span><strong>Search in, per source</strong> &mdash; every database has its own list of fields; years work for Scopus and PubMed too; the query that ran is what History keeps</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.databases}</span><span><strong>Databases</strong> &mdash; real logos, sorting (by type, A&ndash;Z, Z&ndash;A, recently used) and a list or card view</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.chart}</span><span><strong>Charts</strong> &mdash; country flags in legends, more cited authors on request, only the controls that fit the chart</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.palette}</span><span><strong>Ten themes</strong> (Glass, Aurora, Sunset, Gloss, Soft, Paper, Neon, Mono, Contour) with automatic light/dark, higher text contrast and a phone-friendly layout</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.settings}</span><span><strong>Settings with toggles</strong> &mdash; and sidebar items you can show or hide</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.speaker}</span><span><strong>Read aloud</strong> &mdash; device voices, or natural voices computed in the browser (first use needs an internet connection; afterwards they also work offline)</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.user}</span><span><strong>Account management</strong> &mdash; change email or password, and delete the account with a 30-day grace period</span></li>
          <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.sun}</span><span><strong>Dark &amp; light theme</strong> &mdash; full CSS custom property design system</span></li>
        </ul>
      </div>

      <p class="about-v1-note"><strong>Version 1</strong> was a desktop app written in Python, for Scopus only. It was removed
        from the repository in December 2026 and remains in its commit history. Project folders made with it still open here:
        both use the same files.</p>`;

    container.innerHTML = `
      <div class="settings-view">
        <div class="view-head">
          <h2 class="view-title">About SLR Harvester <span class="title-web">Web</span></h2>
        </div>

        <div class="about-links-row">
          <a class="about-link-btn" href="https://github.com/socresearcher" target="_blank" rel="noopener">
            ${SLRIcons.externalLink || ''}
            <span>GitHub</span>
          </a>
          <a class="about-link-btn" href="https://github.com/socresearcher/slr-harvester/issues" target="_blank" rel="noopener">
            ${SLRIcons.externalLink || ''}
            <span>Report an Issue</span>
          </a>
          <a class="about-link-btn about-link-btn--license" href="https://github.com/socresearcher/slr-harvester/blob/main/LICENSE.md" target="_blank" rel="noopener">
            ${SLRIcons.externalLink || ''}
            <span>License</span>
          </a>
          <button type="button" class="about-link-btn" id="about-privacy-btn">
            ${SLRIcons.info}
            <span>Privacy</span>
          </button>
        </div>

        <section class="about-beta" id="about-beta" aria-labelledby="about-beta-title">
          <h3 id="about-beta-title"><span class="beta-pill">Beta</span> A test project, not a finished product</h3>
          <p>SLR Harvester Web is a research prototype under trial. So far it has been used productively
            only by its author, and shown in person to a few others. There has been no field test, no
            feedback survey and no usage statistics &mdash; nothing here has yet been shown to work for
            anyone but the person who built it.</p>
          <ul class="about-feature-list">
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.warning}</span><span><strong>No automatic backups.</strong>
              With Local Folder, the files and their backups are yours. Cloud Sync lives in a free-tier
              database, and that tier makes none. Export your lists (<code>.ris</code>, <code>.bib</code>,
              <code>.csv</code>) and keep your own copies &mdash; do not let this app hold the only copy of
              work you cannot redo.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.warning}</span><span><strong>No guarantee of availability.</strong>
              The service can change, pause or stop; a free cloud project is paused after a week without
              use, and stored formats may change between versions.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.warning}</span><span><strong>Shared storage.</strong>
              Cloud Sync uses one free database of 500&nbsp;MB for all accounts together; limits per
              account may follow.</span></li>
            <li><span class="about-li-icon" aria-hidden="true">${SLRIcons.warning}</span><span><strong>No support and no warranty</strong>
              beyond what the <a href="https://github.com/socresearcher/slr-harvester/blob/main/LICENSE.md" target="_blank" rel="noopener">licence</a> says.</span></li>
          </ul>
          <p>Found something wrong or missing?
            <a href="https://github.com/socresearcher/slr-harvester/issues" target="_blank" rel="noopener">Report an issue</a>
            &mdash; that feedback is what this phase is for.</p>
        </section>

        <p class="settings-group-label">More</p>
        ${collapseSection({
          id: 'about-features',
          title: 'What the app does',
          meta: 'Feature overview',
          body: featureList,
          open: false,
        })}
        ${collapseSection({
          id: 'about-versions',
          title: 'Version history',
          meta: 'V2 web &middot; V1 desktop',
          body: versionsBody,
          open: false,
        })}

        <p class="settings-group-label">Questions &amp; Answers</p>
        <div class="qa-list">
          ${qa.map(item => collapseSection({
            id: item.id,
            title: esc(item.q),
            body: item.a,
            open: false,
          })).join('')}
        </div>

        <div class="about-colophon">
          <p data-notr>SLR Harvester Web ${VERSION} &middot; 2026</p>
          <p>&copy; 2026 Gregor Hobersdorfer &mdash; open source under the MIT licence.</p>
        </div>
      </div>`;

    wireCollapseSections(container);
    const gotoBtn = container.querySelector('#about-goto-settings');
    if (gotoBtn) gotoBtn.addEventListener('click', () => SLRApp.navigate('settings'));
    container.querySelector('#about-privacy-btn')?.addEventListener('click', () => SLRApp.navigate('privacy'));
    container.querySelector('#databases-privacy-link')?.addEventListener('click', () => SLRApp.navigate('privacy'));
  }

  //  Tags view 

  // Pre-defined color scheme metadata for the scheme panel
  const COLOR_SCHEMES = [
    { key: 'slr',       name: 'SLR Harvester', desc: 'Turquoise brand shades, light to deep teal' },
    { key: 'vivid',     name: 'Vivid',     desc: 'Saturated, evenly spread hues' },
    { key: 'pastel',    name: 'Pastel',     desc: 'Soft, light tones' },
    { key: 'warm',      name: 'Warm',       desc: 'Reds, oranges, warm yellows' },
    { key: 'cool',      name: 'Cool',       desc: 'Teals, blues, violets' },
    { key: 'mono',      name: 'Monochrome', desc: 'Single hue, light to dark' },
    { key: 'scaled',    name: 'Scaled',     desc: 'Most-used tags are darkest' },
    { key: 'earth',     name: 'Earth',      desc: 'Browns, ochres, forest greens' },
    { key: 'neon',      name: 'Neon',       desc: 'Full-spectrum high-saturation' },
    { key: 'sunset',    name: 'Sunset',     desc: 'Red  coral  magenta  purple' },
    { key: 'forest',    name: 'Forest',     desc: 'Deep to light green' },
    { key: 'midnight',  name: 'Midnight',   desc: 'Deep navy to pale sky' },
    { key: 'rose',      name: 'Rose',       desc: 'Deep rose to blush' },
    { key: 'grayscale', name: 'Grayscale',  desc: 'Black to white' },
    { key: 'ocean',     name: 'Ocean',      desc: 'Deep ocean to aqua foam' },
    { key: 'autumn',    name: 'Autumn',     desc: 'Amber, rust, burgundy' },
    { key: 'candy',     name: 'Candy',      desc: 'Hot-pink, violet, sky blue' },
    { key: 'citrus',    name: 'Citrus',     desc: 'Lime, yellow, orange' },
    { key: 'slate',     name: 'Slate',      desc: 'Cool blue-gray, light to dark' },
    { key: 'berry',     name: 'Berry',      desc: 'Magenta, plum, deep wine' },
    { key: 'meadow',    name: 'Meadow',     desc: 'Yellow-green to deep green' },
  ];

  // `optionen.eingebettet` zeichnet dieselbe Ansicht ohne eigenen Seitenkopf
  // und ohne Aussenabstand — fuer den Einbau in die Einstellungen, wo der Kopf
  // schon steht und die Gruppenueberschrift die Einordnung uebernimmt.
  function renderTags(container, articles, projectData, autoTagRules, isAutoTagCustomized, folderName, optionen) {
    const eingebettet = !!(optionen && optionen.eingebettet);
    if (!projectData) {
      container.innerHTML = `<div class="tags-view${eingebettet ? ' is-embedded' : ''}" style="padding:0">${renderNoProjectNotice()}</div>`;
      return;
    }

    const tagsConfig = projectData.tagsConfig || {};
    const aliases    = projectData.tagAliases  || {};

    // Count articles per color key
    const countMap = {};
    for (const a of (articles || [])) {
      if (a.color && a.color !== 'None') {
        countMap[a.color] = (countMap[a.color] || 0) + 1;
      }
    }

    // All color keys from tagsConfig, excluding 'None'
    const tagKeys = Object.keys(tagsConfig).filter(k => k !== 'None' && tagsConfig[k]);

    const tagCardsHTML = tagKeys.map(colorKey => {
      const hex   = tagsConfig[colorKey] || '#888';
      const alias = aliases[colorKey] || colorKey;
      const count = countMap[colorKey] || 0;
      return `
        <div class="tag-card" data-colorkey="${esc(colorKey)}">
          <div class="tag-card-swatch-wrap" title="Click to change colour">
            <div class="tag-card-swatch" style="background:${esc(hex)}"></div>
            <input type="color" class="tag-swatch-picker" value="${esc(hex)}" data-colorkey="${esc(colorKey)}">
          </div>
          <div class="tag-card-body">
            <div class="tag-card-name" id="tag-name-${esc(colorKey)}">${esc(alias)}</div>
            <div class="tag-card-count">${count} article${count !== 1 ? 's' : ''}</div>
          </div>
          <div class="tag-card-actions">
            <button class="tag-card-btn" data-rename="${esc(colorKey)}" title="Rename tag">${SLRIcons.pencil}</button>
            <button class="tag-card-btn tag-card-delete-btn" data-delete="${esc(colorKey)}" title="Delete tag">${SLRIcons.trash}</button>
          </div>
        </div>`;
    }).join('');

    const totalTagged   = (articles || []).filter(a => a.color && a.color !== 'None').length;
    const totalArticles = (articles || []).length;

    // Scheme preview: generate 5 evenly-spaced HSL dots for each scheme
    function schemeDots(scheme) {
      const n = 5;
      // For mono, read the current hue from app state so the preview matches the upcoming apply
      const monoH = (typeof SLRApp !== 'undefined' && SLRApp.state && SLRApp.state.monoHue != null)
        ? SLRApp.state.monoHue
        : 220;
      return Array.from({ length: n }, (_, i) => {
        const t = n > 1 ? i / (n - 1) : 0;
        let h, s, l;
        switch (scheme) {
          case 'vivid':     h = Math.round((i/n)*360); s=68; l=52; break;
          case 'pastel':    h = Math.round((i/n)*360); s=55; l=80; break;
          case 'warm':      h = Math.round(t*72);      s=72; l=50; break;
          case 'cool':      h = Math.round(180+t*105); s=62; l=52; break;
          case 'mono':      h = monoH; s=65; l=Math.round(70-t*38); break;
          case 'scaled':    h = Math.round((i/n)*360); s=Math.round(80-t*42); l=Math.round(42+t*24); break;
          case 'earth':     h = Math.round(20+(i/n)*120); s=55; l=38; break;
          case 'neon':      h = Math.round((i/n)*360); s=100; l=52; break;
          case 'sunset':    h = Math.round(((340-t*110)+360)%360); s=72; l=48; break;
          case 'forest':    h = Math.round(130+t*20); s=58; l=Math.round(22+t*38); break;
          case 'midnight':  h = Math.round(220+t*10); s=62; l=Math.round(18+t*52); break;
          case 'rose':      h = Math.round(330+t*20); s=68; l=Math.round(38+t*40); break;
          case 'grayscale': h=0; s=0; l=Math.round(10+t*80); break;
          case 'ocean':     h = Math.round(195-t*20); s=Math.round(75-t*30); l=Math.round(22+t*52); break;
          case 'autumn':    h = Math.round(40-t*40); s=75; l=Math.round(52-t*20); break;
          case 'candy':     h = Math.round(310-t*110); s=85; l=62; break;
          case 'citrus':    h = Math.round(80-t*55); s=82; l=48; break;
          case 'slr':       h = Math.round(169+t*10); s=Math.round(70+t*10); l=Math.round(60-t*38); break;
          case 'slate':     h = 212; s=Math.round(12+t*14); l=Math.round(74-t*42); break;
          case 'berry':     h = Math.round(300+t*40); s=Math.round(55+t*12); l=Math.round(52-t*20); break;
          case 'meadow':    h = Math.round(72+t*66); s=Math.round(58+t*10); l=Math.round(52-t*16); break;
          default:          h = Math.round((i/n)*360); s=60; l=55;
        }
        const hsl = `hsl(${h},${s}%,${l}%)`;
        return `<span style="background:${hsl}"></span>`;
      }).join('');
    }

    const schemeBtnsHTML = COLOR_SCHEMES.map(sc => `
      <button class="scheme-btn" data-scheme="${esc(sc.key)}" title="${esc(sc.desc)}">
        <div class="scheme-dots">${schemeDots(sc.key)}</div>
        <span class="scheme-name">${esc(sc.name)}</span>
        <span class="scheme-desc">${esc(sc.desc)}</span>
      </button>`).join('');

    // Tags itself opens by default — it is what this view is named after and
    // what people come here to do. The palette grid (21 schemes) and the
    // keyword rule editor are both long, and both are things you set up once
    // and rarely revisit, so they start closed.
    const tagsBody = `
      <div class="tags-section-actions">
        <button class="btn-secondary projects-add-btn tag-add-btn" id="tag-add-open">${SLRIcons.plus} Add Tag</button>
      </div>

      <div class="tag-add-form" id="tag-add-form" style="display:none">
        <div class="tag-add-form-inner">
          <input type="color" class="tag-color-input" id="tag-new-color" value="#64A8FF">
          <input type="text"  class="tag-name-input"  id="tag-new-name" placeholder="Tag name" maxlength="40">
          <button class="btn-primary btn-sm" id="tag-add-confirm">Add</button>
          <button class="btn-secondary btn-sm" id="tag-add-cancel">Cancel</button>
        </div>
      </div>

      ${tagKeys.length > 0
        ? `<div class="tags-grid">${tagCardsHTML}</div>`
        : `<p class="scheme-panel-intro" style="margin-bottom:0">No tags defined yet. Use Auto-tag in the Articles view or add tags manually.</p>`
      }`;

    const schemesBody = `
      <p class="scheme-panel-intro">Apply a preset colour scheme to all existing tags at once.</p>
      <div class="scheme-grid">${schemeBtnsHTML}</div>`;

    container.innerHTML = `
      <div class="tags-view${eingebettet ? ' is-embedded' : ''}">
        ${eingebettet ? '' : `<div class="view-head">
          <p class="view-subtitle">Colour schemes, tag names and the rules that assign them automatically.</p>
        </div>`}
        <div class="tags-header">
          <div class="tags-summary">
            ${SLRIcons.tag}
            <span>${tagKeys.length} tag${tagKeys.length !== 1 ? 's' : ''} defined &mdash;
            ${totalTagged} of ${totalArticles} articles tagged</span>
          </div>
        </div>

        <div class="tags-auto-note">
          ${SLRIcons.info}
          <span><strong>Auto-tag</strong> in Articles assigns tags to untagged records based on journal-title keywords and can be re-run anytime after you refine rules.</span>
        </div>

        ${collapseSection({
          id: 'tags-tags',
          title: 'Tags',
          meta: tagKeys.length ? `${tagKeys.length} tag${tagKeys.length !== 1 ? 's' : ''}` : 'None yet',
          metaSet: tagKeys.length > 0,
          open: true,
          body: tagsBody,
        })}

        ${collapseSection({
          id: 'tags-schemes',
          title: 'Colour Schemes',
          meta: `${COLOR_SCHEMES.length} palettes`,
          open: false,
          body: schemesBody,
        })}

        ${collapseSection({
          id: 'tags-autotag',
          title: 'Auto-Tag Rules',
          meta: isAutoTagCustomized ? 'Customised' : 'Defaults',
          metaSet: !!isAutoTagCustomized,
          open: false,
          body: '<div id="autotag-rules-mount"></div>',
        })}
      </div>`;

    // Wire: show/hide add form
    container.querySelector('#tag-add-open').addEventListener('click', () => {
      const f = container.querySelector('#tag-add-form');
      f.style.display = f.style.display === 'none' ? '' : 'none';
    });
    container.querySelector('#tag-add-cancel').addEventListener('click', () => {
      container.querySelector('#tag-add-form').style.display = 'none';
    });
    container.querySelector('#tag-add-confirm').addEventListener('click', () => {
      const hex  = container.querySelector('#tag-new-color').value;
      const name = container.querySelector('#tag-new-name').value.trim();
      if (!name) return;
      // Derive a safe color key from name
      const key = name.charAt(0).toUpperCase() + name.slice(1);
      SLRApp.addTag(key, hex, name);
    });

    // Wire: color picker (recolor)
    container.querySelectorAll('.tag-swatch-picker').forEach(picker => {
      picker.addEventListener('input', () => {
        const colorKey = picker.dataset.colorkey;
        const hex = picker.value;
        // Live-update the visible swatch
        const swatch = picker.previousElementSibling;
        if (swatch) swatch.style.background = hex;
      });
      picker.addEventListener('change', () => {
        SLRApp.recolorTag(picker.dataset.colorkey, picker.value);
      });
    });

    // Wire: rename buttons
    container.querySelectorAll('[data-rename]').forEach(btn => {
      btn.addEventListener('click', () => {
        const colorKey = btn.dataset.rename;
        const nameEl   = container.querySelector(`#tag-name-${CSS.escape(colorKey)}`);
        if (!nameEl) return;
        const current = nameEl.textContent;
        nameEl.innerHTML = `<input class="tag-inline-input" value="${esc(current)}" maxlength="40">`;
        const input = nameEl.querySelector('input');
        input.focus();
        input.select();
        const commit = () => {
          const newName = input.value.trim();
          if (newName && newName !== current) SLRApp.renameTag(colorKey, newName);
          else renderTags(container, articles, projectData);
        };
        input.addEventListener('blur',    commit);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter')  { commit(); }
          if (e.key === 'Escape') { renderTags(container, articles, projectData); }
        });
      });
    });

    // Wire: delete buttons
    container.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const colorKey = btn.dataset.delete;
        const alias    = (projectData.tagAliases || {})[colorKey] || colorKey;
        const count    = countMap[colorKey] || 0;
        const ok = await confirmDialog({
          title: `Delete tag "${alias}"?`,
          message: count > 0
            ? `The tag is removed from ${count} article${count !== 1 ? 's' : ''}. The articles themselves stay.`
            : 'No article carries this tag.',
          confirmLabel: 'Delete tag',
          danger: true,
        });
        if (ok) SLRApp.deleteTag(colorKey);
      });
    });

    // Wire: color scheme buttons
    container.querySelectorAll('.scheme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const scheme = btn.dataset.scheme;
        SLRApp.applyColorScheme(scheme);
      });
    });

    // Auto-Tag Rules lives in its own fully self-contained render function
    // (own markup + own event wiring) — mounted into a sub-container here
    // rather than merged line-by-line into this one, so it keeps working
    // exactly as before with zero risk of the two colliding.
    const autotagMount = container.querySelector('#autotag-rules-mount');
    if (autotagMount) renderAutoTagRules(autotagMount, autoTagRules || [], !!isAutoTagCustomized, folderName);
    if (autotagMount && folderName && window.SLRAutoTagPlus) window.SLRAutoTagPlus.einhaengen(autotagMount);   // scheme and precision above the rule list

    wireCollapseSections(container);
  }

  //  Auto-Tag Rules view

  // User-level (not per-project) editor for the keyword rules Auto-tag (in
  // Articles) matches journal names/titles/abstracts against. Every
  // category — built-in or user-created — is fully editable: rename,
  // recolor, delete, and add/remove individual keywords, mirroring the
  // Tags view's own card interactions. "Reset to Defaults" discards the
  // whole edited copy and goes back to the shipped rule set.
  function renderAutoTagRules(container, rules, isCustomized, folderName) {
    if (!folderName) {
      container.innerHTML = `
        <div class="autotag-view">
          <div class="no-project-notice">
            <p>Connect a workspace (open a local folder, or sign in to Cloud Sync) to manage Auto-Tag Rules — these categories and keywords apply across every project in your workspace/account, not just one.</p>
            <button class="btn-secondary" data-action="goto-projects">${SLRIcons.projects} Go to Projects</button>
          </div>
        </div>`;
      return;
    }

    // Cross-category duplicates are worth flagging (an article can only end
    // up in one category, so the same phrase pulling for two is a real
    // ambiguity) but not worth blocking — the user may want the overlap.
    const normKw = s => String(s || '').trim().toLowerCase();
    const keywordOwners = new Map(); // normalized keyword -> Set<tag>
    for (const rule of rules) {
      for (const kw of rule.keywords) {
        const key = normKw(kw);
        if (!key) continue;
        if (!keywordOwners.has(key)) keywordOwners.set(key, new Set());
        keywordOwners.get(key).add(rule.tag);
      }
    }

    const totalKeywords = rules.reduce((sum, r) => sum + r.keywords.length, 0);

    const cardsHTML = rules.map(rule => {
      const chipsHTML = rule.keywords.map(kw => {
        const owners = keywordOwners.get(normKw(kw));
        const otherTags = owners ? [...owners].filter(t => t !== rule.tag) : [];
        const conflictCls = otherTags.length ? ' autotag-kw-chip--conflict' : '';
        const conflictTitle = otherTags.length
          ? `Also used by: ${otherTags.join(', ')} — the same phrase pulling toward two categories can make matches ambiguous`
          : 'Remove this keyword';
        return `
          <span class="autotag-kw-chip${conflictCls}">
            ${otherTags.length ? SLRIcons.warning : ''}
            ${esc(kw)}
            <button type="button" class="autotag-kw-remove" data-color="${esc(rule.color)}" data-kw="${esc(kw)}" title="${esc(conflictTitle)}" aria-label="Remove keyword ${esc(kw)}">${SLRIcons.close}</button>
          </span>`;
      }).join('');

      const expanded = expandedAutoTagCards.has(rule.color);

      return `
        <div class="autotag-card${expanded ? ' is-expanded' : ''}" data-color="${esc(rule.color)}">
          <div class="autotag-card-header">
            <button type="button" class="autotag-card-expand-toggle" data-toggle-expand="${esc(rule.color)}"
                    aria-expanded="${expanded ? 'true' : 'false'}" title="${expanded ? 'Collapse' : 'Expand'} category">
              ${SLRIcons.chevronRight}
            </button>
            <div class="autotag-card-swatch-wrap" title="Click to change colour">
              <span class="autotag-card-swatch" style="background:${esc(rule.hex)}"></span>
              <input type="color" class="autotag-swatch-picker" value="${esc(rule.hex)}" data-color="${esc(rule.color)}">
            </div>
            <span class="autotag-card-name" id="autotag-name-${esc(rule.color)}">${esc(rule.tag)}</span>
            <span class="autotag-card-count">${rule.keywords.length} keyword${rule.keywords.length !== 1 ? 's' : ''}</span>
            <button type="button" class="tag-card-btn" data-rename="${esc(rule.color)}" title="Rename category">${SLRIcons.pencil}</button>
            <button type="button" class="tag-card-btn tag-card-delete-btn" data-delete="${esc(rule.color)}" title="Delete category">${SLRIcons.trash}</button>
          </div>
          ${expanded ? `
            <div class="autotag-kw-list">${chipsHTML || `<span class="autotag-kw-empty">No keywords yet.</span>`}</div>
            <div class="autotag-add-row">
              <input type="text" class="autotag-add-input" data-color="${esc(rule.color)}" placeholder="Add a keyword or phrase…" maxlength="60">
              <button type="button" class="btn-secondary btn-sm autotag-add-btn" data-color="${esc(rule.color)}">${SLRIcons.plus} Add</button>
            </div>
          ` : ''}
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="autotag-view">
        <div class="tags-header">
          <div class="tags-summary">
            ${SLRIcons.wand}
            <span>${rules.length} categor${rules.length !== 1 ? 'ies' : 'y'} &mdash; ${totalKeywords} keyword${totalKeywords !== 1 ? 's' : ''} total</span>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn-secondary projects-add-btn tag-add-btn" id="autotag-add-category-open">${SLRIcons.plus} Add Category</button>
            <button class="btn-secondary" id="autotag-reset-btn" ${isCustomized ? '' : 'disabled'}>${SLRIcons.refresh} Reset to Defaults</button>
          </div>
        </div>

        <div class="tags-auto-note">
          ${SLRIcons.info}
          <span>Auto-tag (in Articles) scores each article's journal name, title, and abstract against these keyword rules and assigns the highest-scoring category. Rename, recolour, delete, or add categories and keywords freely — changes apply across every project. Turn whole categories on/off per project from Settings &rarr; Auto-tag disciplines.</span>
        </div>

        <div class="tag-add-form" id="autotag-add-category-form" style="display:none">
          <div class="tag-add-form-inner">
            <input type="color" class="tag-color-input" id="autotag-new-color" value="#64A8FF">
            <input type="text"  class="tag-name-input"  id="autotag-new-name" placeholder="Category name" maxlength="40">
            <button class="btn-primary btn-sm" id="autotag-add-category-confirm">Add</button>
            <button class="btn-secondary btn-sm" id="autotag-add-category-cancel">Cancel</button>
          </div>
        </div>

        <!-- Kein .scheme-panel mehr um dieses Raster: die Kategoriekarten
             sassen damit in einer Karte, die ihrerseits in der aufklappbaren
             Karte "Auto-Tag Rules" steckte — drei Rahmen tief. Tags und
             Colour Schemes listen ihren Inhalt direkt, hier jetzt genauso. -->
        <div class="autotag-grid">${cardsHTML}</div>
      </div>`;

    container.querySelector('#autotag-reset-btn')?.addEventListener('click', () => {
      SLRApp.resetAutoTagRules();
    });

    // Add category
    container.querySelector('#autotag-add-category-open').addEventListener('click', () => {
      const f = container.querySelector('#autotag-add-category-form');
      f.style.display = f.style.display === 'none' ? '' : 'none';
    });
    container.querySelector('#autotag-add-category-cancel').addEventListener('click', () => {
      container.querySelector('#autotag-add-category-form').style.display = 'none';
    });
    container.querySelector('#autotag-add-category-confirm').addEventListener('click', () => {
      const hex  = container.querySelector('#autotag-new-color').value;
      const name = container.querySelector('#autotag-new-name').value.trim();
      if (!name) return;
      SLRApp.addAutoTagCategory(name, hex);
    });

    // Expand/collapse
    container.querySelectorAll('[data-toggle-expand]').forEach(btn => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.toggleExpand;
        if (expandedAutoTagCards.has(color)) expandedAutoTagCards.delete(color);
        else expandedAutoTagCards.add(color);
        renderAutoTagRules(container, rules, isCustomized, folderName);
      });
    });

    // Recolor
    container.querySelectorAll('.autotag-swatch-picker').forEach(picker => {
      picker.addEventListener('input', () => {
        const swatch = picker.previousElementSibling;
        if (swatch) swatch.style.background = picker.value;
      });
      picker.addEventListener('change', () => {
        SLRApp.recolorAutoTagCategory(picker.dataset.color, picker.value);
      });
    });

    // Rename
    container.querySelectorAll('[data-rename]').forEach(btn => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.rename;
        const nameEl = container.querySelector(`#autotag-name-${CSS.escape(color)}`);
        if (!nameEl) return;
        const current = nameEl.textContent;
        nameEl.innerHTML = `<input class="tag-inline-input" value="${esc(current)}" maxlength="40">`;
        const input = nameEl.querySelector('input');
        input.focus();
        input.select();
        const commit = () => {
          const newName = input.value.trim();
          if (newName && newName !== current) SLRApp.renameAutoTagCategory(color, newName);
          else renderAutoTagRules(container, rules, isCustomized, folderName);
        };
        input.addEventListener('blur', commit);
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') renderAutoTagRules(container, rules, isCustomized, folderName);
        });
      });
    });

    // Delete category
    container.querySelectorAll('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => {
        SLRApp.deleteAutoTagCategory(btn.dataset.delete);
      });
    });

    // Add/remove keywords
    const submitKeyword = color => {
      const input = container.querySelector(`.autotag-add-input[data-color="${CSS.escape(color)}"]`);
      const val = input ? input.value.trim() : '';
      if (!val) return;
      SLRApp.addAutoTagKeyword(color, val);
    };
    container.querySelectorAll('.autotag-add-btn').forEach(btn => {
      btn.addEventListener('click', () => submitKeyword(btn.dataset.color));
    });
    container.querySelectorAll('.autotag-add-input').forEach(input => {
      input.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        submitKeyword(input.dataset.color);
      });
    });
    container.querySelectorAll('.autotag-kw-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        SLRApp.removeAutoTagKeyword(btn.dataset.color, btn.dataset.kw);
      });
    });
  }

  // DOI/OpenAlex/PMID link for a node the user clicked that isn't in this
  // project — mirrors the eid-based link logic in articleItemHTML.
  function externalArticleHref(a) {
    if (a.doi) return `https://doi.org/${a.doi}`;
    const eid = a.eid || a._id || '';
    if (eid.startsWith('openalex:')) return `https://openalex.org/${eid.slice(9)}`;
    if (eid.startsWith('pmid:')) return `https://pubmed.ncbi.nlm.nih.gov/${eid.slice(5)}/`;
    return null;
  }

  const truncateLabel = (s, n) => {
    s = String(s || '').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };

  // Node label: first author's surname (2 authors: both; 3+: first + "et al."),
  // falling back to a truncated title when no author data is present at all.
  function formatAuthorLabel(a) {
    const raw = String((a && a.authors) || '').trim();
    if (!raw) return truncateLabel((a && a.title) || '(no title)', 18);
    const names = raw.split(',').map(s => s.trim()).filter(Boolean);
    const surname = full => {
      const parts = full.split(/\s+/).filter(Boolean);
      return parts.length ? parts[parts.length - 1] : full;
    };
    const label = names.length <= 1 ? surname(names[0] || raw)
      : names.length === 2 ? `${surname(names[0])} & ${surname(names[1])}`
      : `${surname(names[0])} et al.`;
    return truncateLabel(label, 24);
  }


  // ── Network export — same clone+resolve-CSS-vars approach as exportViz
  // above, and the same two output formats through the same surfaces.
  // Exports the FULL diagram (worldBBox, computed from every node's current
  // position including drags) regardless of the current pan/zoom —
  // "download" should always capture everything, not just whatever's
  // presently scrolled into view.
  async function exportNetwork(svgEl, worldBBox, title, format) {
    const gv = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    const bgC = gv('--bg') || '#0d1117', txtC = gv('--text') || '#e6edf3', mutC = gv('--text-muted') || '#8b949e';
    const FONT = 'system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    const SCALE = 2, PAD = 30, HDR = 44;
    const sw = worldBBox.width, sh = worldBBox.height;
    const W = sw + PAD * 2, H = sh + HDR + PAD * 2;
    const flaeche = format === 'svg' ? svgZeichenflaeche(W, H, bgC) : canvasZeichenflaeche(W, H, SCALE);
    const ctx = flaeche.ctx;
    ctx.fillStyle = bgC; ctx.fillRect(0, 0, W, H);
    ctx.font = `600 15px ${FONT}`; ctx.fillStyle = txtC;
    ctx.fillText(title, PAD, PAD + 6);
    ctx.font = `400 11px ${FONT}`; ctx.fillStyle = mutC;
    ctx.fillText(`SLR Harvester Web · ${new Date().toLocaleDateString()}`, PAD, PAD + 24);

    const resolveVarStr = s => s.replace(/var\(\s*([^,)]+)(?:,\s*([^)]*))?\s*\)/g, (_, k, fb) => gv(k.trim()) || fb || '#888');
    const origEls  = [svgEl, ...svgEl.querySelectorAll('*')];
    const clone    = svgEl.cloneNode(true);
    // Export the world bbox at 1:1, ignoring whatever pan/zoom the user is
    // currently looking at — reset the inner viewport group's transform and
    // point the clone's own viewBox at the full content instead.
    clone.setAttribute('viewBox', `${worldBBox.x} ${worldBBox.y} ${sw} ${sh}`);
    clone.setAttribute('width', sw); clone.setAttribute('height', sh);
    const innerGClone = clone.querySelector('.network-viewport');
    if (innerGClone) innerGClone.removeAttribute('transform');
    const cloneEls = [clone, ...clone.querySelectorAll('*')];
    origEls.forEach((orig, i) => {
      const cl = cloneEls[i]; if (!cl) return;
      cl.removeAttribute('class');
      ['fill', 'stroke'].forEach(attr => {
        const v = orig.getAttribute(attr);
        if (v !== null) { cl.setAttribute(attr, v.includes('var(') ? resolveVarStr(v) : v); return; }
        if (['text', 'circle', 'line', 'path'].includes(orig.tagName)) {
          const cs = getComputedStyle(orig)[attr];
          if (cs && cs !== 'none') cl.setAttribute(attr, cs);
        }
      });
    });
    await flaeche.zeichneSvgQuelle(new XMLSerializer().serializeToString(clone), PAD, PAD + HDR, sw, sh);
    const blob = await flaeche.blob();
    const a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u;
    a.download = `slr-network-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`
      + `-${new Date().toISOString().slice(0, 10)}.${flaeche.endung}`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(u); }, 1000);
  }

  //  Citation network modal — one article's direct citation neighbours,
  //  built on demand only for whichever article was clicked (never
  //  precomputed for the whole list). Two layers:
  //   1. In-project links — free, from buildCitationNetworkIndex (local
  //      data already on disk, no request).
  //   2. External links — fetched only when the user explicitly clicks
  //      "Load external references/citations", capped per click
  //      (SLRApp.loadExternalReferences/loadExternalCitations enforce the
  //      limits) with its own "load more" for the next capped batch.
  //  Clicking an in-project node re-centers the same modal on it; clicking
  //  an external node (no local data to recurse into) opens its DOI/
  //  OpenAlex page instead.
  function renderArticleNetworkModal(overlay, article, articles, projectData) {
    const networkIndex = buildCitationNetworkIndex(articles);
    const citing  = networkIndex.citesMap.get(article.eid) || [];
    const citedBy = networkIndex.citedByMap.get(article.eid) || [];

    const isOpenAlex = article.source === 'openalex' && !!article.eid;
    const canLoadRefs = isOpenAlex && refsVon(article).length > 0;
    const canLoadCites = isOpenAlex && (parseInt(article.citedby, 10) || 0) > citedBy.length;

    // Mutable across re-draws of THIS modal instance only — reset whenever
    // the user navigates to a different article (fresh renderArticleNetworkModal call).
    let extCiting = [], extCitedBy = [];
    let extRefsOffset = 0, extCitesPage = 1;
    let extRefsDone = !canLoadRefs, extCitesDone = !canLoadCites;
    let loadingRefs = false, loadingCites = false;
    let loadError = '';

    // Manual node positions (world coords) the user has dragged into place —
    // survive across re-draws (e.g. loading more external data) so
    // rearranging never gets undone by something unrelated; edges are
    // always recomputed from current positions on every draw, so a
    // relationship never breaks just because a node moved.
    const nodePositions = new Map();
    let pan = { x: 0, y: 0 };
    let zoomLevel = 1;
    let viewFitted = false; // true after the first auto-fit; later draws keep the user's own pan/zoom

    // Node geometry. GAP is deliberately generous — measured against real
    // rendered text bounding boxes, a font's ascent above its baseline runs
    // noticeably taller than font-size alone suggests, so a tight gap here
    // let the nearest label line's glyphs clip into the circle.
    const R = 13, CENTER_R = 20, GAP = 14, LINE_H = 13;
    const REF_W = 880, REF_H = 480; // fixed viewport (viewBox) — independent of world/content size
    const MIN_ZOOM = 0.2, MAX_ZOOM = 4;

    const keyOf = (a, fallback) => (a && (a.eid || a._id || a.doi)) || fallback;

    const tooltipAttrs = (a, roleText) => {
      const metaParts = [];
      if (a.authors) metaParts.push(a.authors);
      if (a.publicationName) metaParts.push(a.publicationName);
      const year = a.date ? a.date.slice(0, 4) : '';
      if (year) metaParts.push(year);
      const cb = parseInt(a.citedby, 10);
      if (!isNaN(cb)) metaParts.push(`${cb} citation${cb !== 1 ? 's' : ''}`);
      return `data-tt-title="${esc(a.title || '(untitled)')}" data-tt-meta="${esc(metaParts.join(' · '))}" data-tt-role="${esc(roleText)}"`;
    };

    const draw = () => {
      const MAX_IN_PROJECT_ROW = 10;
      const citingShown  = citing.slice(0, MAX_IN_PROJECT_ROW);
      const citedByShown = citedBy.slice(0, MAX_IN_PROJECT_ROW);

      const hasExtCiting  = extCiting.length > 0;
      const hasExtCitedBy = extCitedBy.length > 0;
      const ROW_EXTRA = 120;
      const topExtra    = hasExtCiting  ? ROW_EXTRA : 0;
      const bottomExtra = hasExtCitedBy ? ROW_EXTRA : 0;

      const maxRowCount = Math.max(citingShown.length, citedByShown.length, extCiting.length, extCitedBy.length, 1);
      const W = Math.max(860, maxRowCount * 110);
      const H = 560 + topExtra + bottomExtra;
      const centerDefX = W / 2, centerDefY = topExtra + 280;
      const rowYExtTop    = 56;
      const rowYInTop     = topExtra + 110;
      const rowYInBottom  = H - bottomExtra - 110;
      const rowYExtBottom = H - 56;

      // Resolve a node's actual position: a dragged override if the user
      // moved it, otherwise the auto-layout default.
      const resolvePos = (a, key, defX, defY) => {
        const p = nodePositions.get(key);
        return { article: a, key, x: p ? p.x : defX, y: p ? p.y : defY };
      };

      const layoutRow = (items, y, keyPrefix) => {
        const n = items.length;
        if (!n) return [];
        const margin = 110;
        const usable = W - margin * 2;
        return items.map((it, i) => {
          const defX = n === 1 ? W / 2 : margin + (usable * i) / (n - 1);
          return resolvePos(it, keyOf(it, `${keyPrefix}:${i}`), defX, y);
        });
      };

      const citingPos      = layoutRow(citingShown, rowYInTop, 'in-citing');
      const citedByPos      = layoutRow(citedByShown, rowYInBottom, 'in-citedby');
      const extCitingPos   = hasExtCiting  ? layoutRow(extCiting, rowYExtTop, 'ext-citing')     : [];
      const extCitedByPos  = hasExtCitedBy ? layoutRow(extCitedBy, rowYExtBottom, 'ext-citedby') : [];
      const centerPos = (() => {
        const p = nodePositions.get('center');
        return { x: p ? p.x : centerDefX, y: p ? p.y : centerDefY };
      })();

      const nodeHTML = (pos, roleClass, isTop, external) => {
        const a = pos.article;
        const hex = external ? 'var(--text-faint)' : (tagColor(projectData, a.color) || 'var(--text-faint)');
        const label = formatAuthorLabel(a);
        const year = a.date ? a.date.slice(0, 4) : '';
        const allLines = year ? [label, year] : [label];
        const n = allLines.length;
        const href = external ? externalArticleHref(a) : null;
        const roleText = external
          ? (roleClass === 'network-citing' ? 'External — the central article cites this work' : 'External — this work cites the central article')
          : (roleClass === 'network-citing' ? 'The central article cites this work' : 'This work cites the central article');

        // rank 0 = nearest the circle. For top nodes that's the LAST line
        // (the year) so reading top-to-bottom still hits the name before
        // the year; for bottom nodes it's the FIRST line, since the block
        // grows downward away from the circle.
        const textEls = allLines.map((line, i) => {
          const rank = isTop ? (n - 1 - i) : i;
          const yMag = (R + GAP) + rank * LINE_H;
          const y = isTop ? -yMag : yMag;
          const isYearLine = !!year && i === n - 1;
          const arrow = (!isYearLine && external) ? ' ↗' : '';
          return `<text class="${isYearLine ? 'network-node-year' : 'network-node-label'}" y="${y}" text-anchor="middle">${esc(line)}${arrow}</text>`;
        }).join('');

        return `
          <g class="network-node ${roleClass}${external ? ' network-external' : ''}" data-key="${esc(pos.key)}"
             ${external ? '' : `data-eid="${esc(a.eid || a._id || '')}"`}
             ${external && href ? `data-href="${esc(href)}"` : ''}
             ${tooltipAttrs(a, roleText)}
             transform="translate(${pos.x},${pos.y})">
            <circle class="network-node-hit" r="${R + 9}" fill="transparent"></circle>
            <circle r="${R}" fill="${esc(hex)}" stroke="var(--surface)" stroke-width="2"></circle>
            ${textEls}
          </g>`;
      };

      const edgeHTML = (fromKey, toKey, x1, y1, x2, y2, kind, external) =>
        `<line class="network-edge network-edge-${kind}${external ? ' network-edge-external' : ''}" data-from="${esc(fromKey)}" data-to="${esc(toKey)}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#network-arrow-${kind})"></line>`;

      const edgesHTML = [
        ...citingPos.map(pos => edgeHTML('center', pos.key, centerPos.x, centerPos.y, pos.x, pos.y, 'cites', false)),
        ...citedByPos.map(pos => edgeHTML(pos.key, 'center', pos.x, pos.y, centerPos.x, centerPos.y, 'citedby', false)),
        ...extCitingPos.map(pos => edgeHTML('center', pos.key, centerPos.x, centerPos.y, pos.x, pos.y, 'cites', true)),
        ...extCitedByPos.map(pos => edgeHTML(pos.key, 'center', pos.x, pos.y, centerPos.x, centerPos.y, 'citedby', true)),
      ].join('');

      const centerHex = tagColor(projectData, article.color) || 'var(--accent)';
      const centerLabel = formatAuthorLabel(article);
      const centerYear = article.date ? article.date.slice(0, 4) : '';
      const centerLines = centerYear ? [centerLabel, centerYear] : [centerLabel];
      const centerTextEls = centerLines.map((line, i) => {
        const y = (CENTER_R + GAP + 3) + i * (LINE_H + 3);
        const cls = (centerYear && i === centerLines.length - 1) ? 'network-node-year' : 'network-node-label network-center-label';
        return `<text class="${cls}" y="${y}" text-anchor="middle">${esc(line)}</text>`;
      }).join('');

      // Auto-fit once (first draw, or right after navigating to a
      // different article) so everything starts visible; afterward the
      // user's own pan/zoom/drag state is left alone by re-draws (loading
      // external data, etc.) — nothing snaps back underneath them.
      if (!viewFitted) {
        const PAD = 90;
        const allPos = [centerPos, ...citingPos, ...citedByPos, ...extCitingPos, ...extCitedByPos];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of allPos) {
          minX = Math.min(minX, p.x - PAD); maxX = Math.max(maxX, p.x + PAD);
          minY = Math.min(minY, p.y - PAD); maxY = Math.max(maxY, p.y + PAD);
        }
        const worldW = Math.max(1, maxX - minX), worldH = Math.max(1, maxY - minY);
        zoomLevel = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.min(REF_W / worldW, REF_H / worldH, 1.2)));
        pan = { x: REF_W / 2 - ((minX + maxX) / 2) * zoomLevel, y: REF_H / 2 - ((minY + maxY) / 2) * zoomLevel };
        viewFitted = true;
      }

      const svg = `
        <svg viewBox="0 0 ${REF_W} ${REF_H}" class="network-svg" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <marker id="network-arrow-cites" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" class="network-arrowhead-cites"></path>
            </marker>
            <marker id="network-arrow-citedby" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" class="network-arrowhead-citedby"></path>
            </marker>
          </defs>
          <g class="network-viewport" transform="translate(${pan.x},${pan.y}) scale(${zoomLevel})">
            ${edgesHTML}
            ${citingPos.map(pos => nodeHTML(pos, 'network-citing', true, false)).join('')}
            ${citedByPos.map(pos => nodeHTML(pos, 'network-citedby', false, false)).join('')}
            ${extCitingPos.map(pos => nodeHTML(pos, 'network-citing', true, true)).join('')}
            ${extCitedByPos.map(pos => nodeHTML(pos, 'network-citedby', false, true)).join('')}
            <g class="network-node network-center" data-key="center"
               ${tooltipAttrs(article, 'The central article')}
               transform="translate(${centerPos.x},${centerPos.y})">
              <circle class="network-node-hit" r="${CENTER_R + 9}" fill="transparent"></circle>
              <circle r="${CENTER_R}" fill="${esc(centerHex)}" stroke="var(--accent)" stroke-width="3"></circle>
              ${centerTextEls}
            </g>
          </g>
        </svg>`;

      // Always spelled out as "shown of total" — ambiguous bare counts were
      // the #1 point of confusion (no way to tell if e.g. "Cites (3)" was
      // everything or just the first page of a longer list).
      const citingLabel  = citingShown.length < citing.length  ? `${citingShown.length} of ${citing.length}`  : `${citing.length}`;
      const citedByLabel = citedByShown.length < citedBy.length ? `${citedByShown.length} of ${citedBy.length}` : `${citedBy.length}`;
      const legendHTML = `
        <div class="network-legend">
          <span class="network-legend-item"><span class="network-legend-dot network-legend-dot-citing"></span>Cites: ${citingLabel} in this project${hasExtCiting ? ` + ${extCiting.length} external` : ''}</span>
          <span class="network-legend-item"><span class="network-legend-dot network-legend-dot-citedby"></span>Cited by: ${citedByLabel} in this project${hasExtCitedBy ? ` + ${extCitedBy.length} external` : ''}</span>
        </div>`;

      const emptyNote = (!citing.length && !citedBy.length && !hasExtCiting && !hasExtCitedBy)
        ? `<p class="network-empty-note">No citation links to other articles in this project were found for this article.</p>`
        : '';

      const loadButtonsHTML = isOpenAlex ? `
        <div class="network-load-row">
          ${canLoadRefs ? `<button type="button" class="btn-secondary network-load-btn" id="network-load-refs" ${extRefsDone ? 'disabled' : ''}>${loadingRefs ? 'Loading…' : extRefsDone ? 'No more external references' : (hasExtCiting ? 'Load more external references' : 'Load external references')}</button>` : ''}
          ${canLoadCites ? `<button type="button" class="btn-secondary network-load-btn" id="network-load-cites" ${extCitesDone ? 'disabled' : ''}>${loadingCites ? 'Loading…' : extCitesDone ? 'No more external citations' : (hasExtCitedBy ? 'Load more external citations' : 'Load external citations')}</button>` : ''}
        </div>` : '';

      overlay.classList.remove('hidden');
      overlay.innerHTML = `
        <div class="modal modal-network" role="dialog" aria-modal="true" aria-labelledby="network-modal-title">
          <div class="modal-header">
            <div>
              <h3 id="network-modal-title">Citation Network</h3>
              <p class="modal-subtitle">${esc(truncateLabel(article.title, 80))}</p>
            </div>
            <div class="network-header-actions">
              <button class="icon-btn" id="network-fit-btn" title="Reset pan/zoom" aria-label="Reset pan/zoom">${SLRIcons.refresh}</button>
              <button class="icon-btn" id="network-download-btn" title="Download as PNG" aria-label="Download as PNG">${SLRIcons.download}</button>
              <button class="icon-btn" id="network-modal-close" aria-label="Close">${SLRIcons.close}</button>
            </div>
          </div>
          <div class="modal-body">
            ${legendHTML}
            <div class="network-canvas">${svg}</div>
            ${emptyNote}
            ${loadButtonsHTML}
            ${loadError ? `<p class="network-error-note">${esc(loadError)}</p>` : ''}
            ${!emptyNote ? `<p class="network-hint">Drag the background to pan, scroll/pinch to zoom, drag a node to rearrange it. Click a solid node to explore its network — dashed nodes are external, click to open. Hover (or tap and hold) a node for details.</p>` : ''}
          </div>
          <div class="network-tooltip hidden" id="network-tooltip"></div>
        </div>`;

      const closeModal = () => { overlay.classList.add('hidden'); overlay.innerHTML = ''; };
      overlay.querySelector('#network-modal-close').addEventListener('click', closeModal);
      overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

      const svgEl = overlay.querySelector('.network-svg');
      const viewportG = overlay.querySelector('.network-viewport');

      overlay.querySelector('#network-fit-btn')?.addEventListener('click', () => {
        viewFitted = false; // next draw() recomputes the fit from current (possibly dragged) positions
        draw();
      });

      overlay.querySelector('#network-download-btn')?.addEventListener('click', async () => {
        if (!svgEl) return;
        try {
          const PAD = 90;
          const allNodes = svgEl.querySelectorAll('.network-node');
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          allNodes.forEach(g => {
            const m = /translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
            if (!m) return;
            const x = parseFloat(m[1]), y = parseFloat(m[2]);
            minX = Math.min(minX, x - PAD); maxX = Math.max(maxX, x + PAD);
            minY = Math.min(minY, y - PAD); maxY = Math.max(maxY, y + PAD);
          });
          const worldBBox = { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
          const name = article.title || 'citation-network';
          openToolbarPopupMenu(overlay.querySelector('#network-download-btn'), [
            { icon: SLRIcons.download, label: 'Export as SVG (vector)',
              onClick: () => void exportNetwork(svgEl, worldBBox, name, 'svg')
                .catch(() => SLRApp.showToast('Could not export the network.', true)) },
            { icon: SLRIcons.download, label: 'Export as PNG (image)',
              onClick: () => void exportNetwork(svgEl, worldBBox, name, 'png')
                .catch(() => SLRApp.showToast('Could not export the network.', true)) },
          ]);
        } catch (_) { SLRApp.showToast('Could not export the network.', true); }
      });

      // ── Pan / zoom / node-drag — a single unified pointer-event pipeline.
      // A node click still navigates/opens a link, but only if the pointer
      // never moved past a small threshold; past that it's a drag instead,
      // which repositions the node (edges follow live) without touching
      // which nodes are connected to which — that never changes from this.
      if (svgEl && viewportG) {
        const screenToWorld = (clientX, clientY) => {
          const ctm = viewportG.getScreenCTM();
          if (!ctm) return { x: 0, y: 0 };
          const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
          return { x: p.x, y: p.y };
        };
        const applyViewportTransform = () => {
          viewportG.setAttribute('transform', `translate(${pan.x},${pan.y}) scale(${zoomLevel})`);
        };

        let nodeDrag = null;     // { key, el, startClientX, startClientY, moved, lastWorld }
        let panDrag = null;      // { startClientX, startClientY, startPan }
        const activePointers = new Map();
        let pinchStart = null;   // { dist, zoom, worldMid }
        const DRAG_THRESHOLD = 4;

        svgEl.addEventListener('pointerdown', e => {
          activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (activePointers.size === 2) {
            panDrag = null; nodeDrag = null;
            const pts = [...activePointers.values()];
            const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
            const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
            pinchStart = { dist: Math.max(1, dist), zoom: zoomLevel, worldMid: screenToWorld(midX, midY) };
            return;
          }
          const nodeEl = e.target.closest('.network-node');
          if (nodeEl) {
            nodeDrag = { key: nodeEl.dataset.key, el: nodeEl, startClientX: e.clientX, startClientY: e.clientY, moved: false, lastWorld: null };
          } else {
            panDrag = { startClientX: e.clientX, startClientY: e.clientY, startPan: { ...pan } };
            svgEl.classList.add('is-panning');
          }
          try { svgEl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        });

        svgEl.addEventListener('pointermove', e => {
          if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

          if (activePointers.size === 2 && pinchStart) {
            const pts = [...activePointers.values()];
            const dist = Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
            const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, pinchStart.zoom * (dist / pinchStart.dist)));
            pan.x += pinchStart.worldMid.x * zoomLevel - pinchStart.worldMid.x * newZoom;
            pan.y += pinchStart.worldMid.y * zoomLevel - pinchStart.worldMid.y * newZoom;
            zoomLevel = newZoom;
            applyViewportTransform();
            return;
          }

          if (nodeDrag) {
            const dx = e.clientX - nodeDrag.startClientX, dy = e.clientY - nodeDrag.startClientY;
            if (!nodeDrag.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) nodeDrag.moved = true;
            if (nodeDrag.moved) {
              const worldPt = screenToWorld(e.clientX, e.clientY);
              nodeDrag.el.setAttribute('transform', `translate(${worldPt.x},${worldPt.y})`);
              const k = CSS.escape(nodeDrag.key);
              svgEl.querySelectorAll(`[data-from="${k}"]`).forEach(edge => { edge.setAttribute('x1', worldPt.x); edge.setAttribute('y1', worldPt.y); });
              svgEl.querySelectorAll(`[data-to="${k}"]`).forEach(edge => { edge.setAttribute('x2', worldPt.x); edge.setAttribute('y2', worldPt.y); });
              nodeDrag.lastWorld = worldPt;
            }
            return;
          }

          if (panDrag) {
            pan.x = panDrag.startPan.x + (e.clientX - panDrag.startClientX);
            pan.y = panDrag.startPan.y + (e.clientY - panDrag.startClientY);
            applyViewportTransform();
          }
        });

        const endInteraction = e => {
          activePointers.delete(e.pointerId);
          if (activePointers.size < 2) pinchStart = null;

          if (nodeDrag) {
            if (nodeDrag.moved && nodeDrag.lastWorld) {
              nodePositions.set(nodeDrag.key, nodeDrag.lastWorld);
            } else {
              const eid = nodeDrag.el.dataset.eid;
              const href = nodeDrag.el.dataset.href;
              if (eid) {
                const next = articles.find(a => (a.eid || a._id) === eid);
                if (next) { try { svgEl.releasePointerCapture(e.pointerId); } catch (_) {} renderArticleNetworkModal(overlay, next, articles, projectData); return; }
              } else if (href) {
                window.open(href, '_blank', 'noopener');
              }
            }
            nodeDrag = null;
          }
          if (panDrag) { panDrag = null; svgEl.classList.remove('is-panning'); }
          try { svgEl.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        };
        svgEl.addEventListener('pointerup', endInteraction);
        svgEl.addEventListener('pointercancel', endInteraction);

        svgEl.addEventListener('wheel', e => {
          e.preventDefault();
          const worldPt = screenToWorld(e.clientX, e.clientY);
          const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
          const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoomLevel * factor));
          pan.x += worldPt.x * zoomLevel - worldPt.x * newZoom;
          pan.y += worldPt.y * zoomLevel - worldPt.y * newZoom;
          zoomLevel = newZoom;
          applyViewportTransform();
        }, { passive: false });
      }

      // Hover card — desktop mouse only (mouseenter/mouseleave don't fire
      // usefully for touch, and clicking/dragging a touch node already
      // navigates, opens its link, or repositions it, so touch users rely
      // on the always-visible author+year labels instead of a hover card).
      const tooltip = overlay.querySelector('#network-tooltip');
      if (tooltip && svgEl) {
        svgEl.querySelectorAll('.network-node').forEach(node => {
          node.addEventListener('mouseenter', () => {
            tooltip.innerHTML = `
              <div class="network-tooltip-title">${esc(node.dataset.ttTitle || '')}</div>
              ${node.dataset.ttMeta ? `<div class="network-tooltip-meta">${esc(node.dataset.ttMeta)}</div>` : ''}
              <div class="network-tooltip-role">${esc(node.dataset.ttRole || '')}</div>`;
            tooltip.classList.remove('hidden');
          });
          node.addEventListener('mousemove', e => {
            const modalRect = overlay.querySelector('.modal-network').getBoundingClientRect();
            const ttRect = tooltip.getBoundingClientRect();
            let left = e.clientX - modalRect.left + 16;
            let top  = e.clientY - modalRect.top + 16;
            if (left + ttRect.width > modalRect.width)  left = e.clientX - modalRect.left - ttRect.width - 16;
            if (top + ttRect.height > modalRect.height) top  = e.clientY - modalRect.top - ttRect.height - 16;
            tooltip.style.left = `${Math.max(4, left)}px`;
            tooltip.style.top  = `${Math.max(4, top)}px`;
          });
          node.addEventListener('mouseleave', () => tooltip.classList.add('hidden'));
        });
      }

      const refsBtn = overlay.querySelector('#network-load-refs');
      if (refsBtn) refsBtn.addEventListener('click', async () => {
        if (loadingRefs || extRefsDone) return;
        loadingRefs = true; loadError = ''; draw();
        try {
          const res = await SLRApp.loadExternalReferences(article.eid, extRefsOffset);
          extCiting = extCiting.concat(res.items);
          extRefsOffset = res.nextOffset;
          extRefsDone = res.nextOffset === null;
        } catch (_) {
          loadError = 'Could not load external references — please try again.';
        } finally {
          loadingRefs = false; draw();
        }
      });

      const citesBtn = overlay.querySelector('#network-load-cites');
      if (citesBtn) citesBtn.addEventListener('click', async () => {
        if (loadingCites || extCitesDone) return;
        loadingCites = true; loadError = ''; draw();
        try {
          const res = await SLRApp.loadExternalCitations(article.eid, extCitesPage);
          extCitedBy = extCitedBy.concat(res.items);
          extCitesPage += 1;
          extCitesDone = !res.hasMore;
        } catch (_) {
          loadError = 'Could not load external citations — please try again.';
        } finally {
          loadingCites = false; draw();
        }
      });
    };

    draw();
  }

  //  Generic read-only list modal — used by the PRISMA diagram to show which
  //  records sit behind a given box/connector (duplicates, excluded records,
  //  search queries) without needing a dedicated view for each.
  function renderPrismaDetailModal(overlay, { title, subtitle, bodyHTML }) {
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal modal-prisma-detail" role="dialog" aria-modal="true" aria-labelledby="prisma-modal-title">
        <div class="modal-header">
          <div>
            <h3 id="prisma-modal-title">${esc(title)}</h3>
            ${subtitle ? `<p class="modal-subtitle">${esc(subtitle)}</p>` : ''}
          </div>
          <button class="icon-btn" id="prisma-modal-close" aria-label="Close">${SLRIcons.close}</button>
        </div>
        <div class="modal-body modal-body-scroll">${bodyHTML}</div>
      </div>`;
    const closeModal = () => { overlay.classList.add('hidden'); overlay.innerHTML = ''; };
    overlay.querySelector('#prisma-modal-close').addEventListener('click', closeModal);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

    // Rows that carry data-expand toggle the panel named by the attribute.
    // Delegated rather than bound per row: these lists can hold hundreds of
    // records, and one listener on the body beats hundreds on the rows.
    const body = overlay.querySelector('.modal-body');
    if (body) {
      const toggle = (row) => {
        const panel = body.querySelector('#' + CSS.escape(row.dataset.expand));
        if (!panel) return;
        const open = panel.classList.toggle('hidden');
        row.setAttribute('aria-expanded', String(!open));
        row.classList.toggle('is-open', !open);
      };
      body.addEventListener('click', e => {
        const row = e.target.closest('[data-expand]');
        if (row && body.contains(row)) toggle(row);
      });
      body.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const row = e.target.closest('[data-expand]');
        if (row && body.contains(row)) { e.preventDefault(); toggle(row); }
      });
    }
  }

  //  New Project modal


  // ── Rueckfrage bei sehr grossen Trefferzahlen ────────────────────────
  //
  // Sobald die Datenbank ihre Gesamttrefferzahl genannt hat — nach der ersten
  // Seite — und diese ueber dem liegt, was der gewaehlte Arbeitsbereich
  // vertraegt, haelt der Lauf an und fragt. Vorher lief er stundenlang weiter
  // und liess sich am Ende nicht speichern; die ganze Arbeit war dann verloren,
  // weil der Eintrag erst nach erfolgreichem Schreiben entsteht.
  //
  // Drei Antworten: eine Obergrenze nachtraeglich setzen, ohne Grenze
  // weitermachen, oder abbrechen.
  // ── Eigener Bestaetigungsdialog ──────────────────────────────────────────
  // Ersetzt window.confirm(). Der Browserdialog passte nicht zum Aussehen der
  // Anwendung, blieb im Dunkelmodus hell und hielt die ganze Seite an.
  // Liefert ein Promise<boolean>. Eigenes Overlay statt #modal-overlay, damit
  // eine Rueckfrage nie einen gerade offenen Dialog ueberschreibt.
  // Bei destruktiven Aktionen (danger) liegt der Fokus auf "Abbrechen":
  // Ein versehentliches Enter loescht dann nichts.
  function confirmDialog(opts) {
    const o = opts || {};
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay confirm-dialog-overlay';
      const titelId = `confirm-title-${Date.now()}`;
      const text = esc(o.message || '').replace(/\n/g, '<br>');
      overlay.innerHTML = `
        <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="${titelId}">
          <div class="modal-header">
            <h3 id="${titelId}">${esc(o.title || 'Please confirm')}</h3>
          </div>
          <div class="modal-body">
            <p class="field-hint confirm-dialog-text" style="margin-top:0">${text}</p>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn-secondary" data-confirm="no">${esc(o.cancelLabel || 'Cancel')}</button>
            <button type="button" class="${o.danger ? 'btn-danger' : 'btn-primary'}" data-confirm="yes">${esc(o.confirmLabel || 'OK')}</button>
          </div>
        </div>`;
      const vorher = document.activeElement;
      let fertig = false;
      const ende = (wert) => {
        if (fertig) return;
        fertig = true;
        document.removeEventListener('keydown', onKey, true);
        overlay.remove();
        if (vorher && typeof vorher.focus === 'function') {
          try { vorher.focus({ preventScroll: true }); } catch (_) { /* Element weg */ }
        }
        resolve(wert);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ende(false); }
        else if (e.key === 'Enter' && e.target && e.target.dataset && e.target.dataset.confirm) {
          e.preventDefault(); e.stopPropagation(); ende(e.target.dataset.confirm === 'yes');
        } else if (e.key === 'Tab') {
          // Fokus im Dialog halten.
          const knoepfe = [...overlay.querySelectorAll('[data-confirm]')];
          const i = knoepfe.indexOf(document.activeElement);
          e.preventDefault();
          knoepfe[(i + (e.shiftKey ? knoepfe.length - 1 : 1)) % knoepfe.length].focus();
        }
      };
      overlay.addEventListener('click', e => {
        if (e.target === overlay) { ende(false); return; }
        const k = e.target.closest('[data-confirm]');
        if (k) ende(k.dataset.confirm === 'yes');
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(overlay);
      overlay.querySelector(`[data-confirm="${o.danger ? 'no' : 'yes'}"]`).focus();
    });
  }

  // ── Tastenkuerzel fuer das Screening ─────────────────────────────────────
  // Gilt in Articles, Selected und Corpus. Beim Sichten hunderter Treffer ist
  // die Maus der langsamste Weg; mit j/k und einem Buchstaben je
  // Entscheidung bleibt die Hand auf der Tastatur.
  //
  // Der markierte Artikel wird ueber seine Kennung gemerkt, nicht ueber das
  // DOM-Element: Jede Annotation zeichnet die Liste neu, und die Markierung
  // (samt aufgeklapptem Zustand) wird danach wiederhergestellt.
  const KBD_LISTS = ['#article-list', '#selected-list', '#corpus-list'];
  const KBD_SHORTCUTS = [
    ['j', 'Next article'],
    ['k', 'Previous article'],
    ['Enter / o', 'Open or close the article'],
    ['s', 'Selected on/off'],
    ['c', 'Corpus on/off'],
    ['t', 'Set tag'],
    ['r', 'Read the abstract aloud / stop'],
    ['Esc', 'Stop reading, clear the marker'],
    ['?', 'This overview'],
  ];
  let kbdEid = null;
  let kbdOffen = false;

  function kbdListe() {
    for (const sel of KBD_LISTS) {
      const el = document.querySelector(`#view-container ${sel}`);
      if (el) return el;
    }
    return null;
  }

  function kbdKarten(liste) {
    return [...liste.querySelectorAll('.article-item[data-eid]')];
  }

  function kbdMarkieren(karte, scrollen) {
    document.querySelectorAll('.article-item.kbd-focus').forEach(k => k.classList.remove('kbd-focus'));
    if (!karte) { kbdEid = null; return; }
    karte.classList.add('kbd-focus');
    kbdEid = karte.dataset.eid;
    kbdOffen = karte.classList.contains('expanded');
    if (scrollen) karte.scrollIntoView({ block: 'nearest' });
  }

  // Nach jedem Neuzeichnen einer Liste aufgerufen.
  function restoreKbdFocus(liste) {
    if (!liste || !kbdEid) return;
    const karte = kbdKarten(liste).find(k => k.dataset.eid === kbdEid);
    if (!karte) return;
    if (kbdOffen) karte.classList.add('expanded');
    karte.classList.add('kbd-focus');
  }

  function renderShortcutHelp() {
    const zeilen = KBD_SHORTCUTS.map(([k, t]) =>
      `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(t)}</td></tr>`).join('');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="kbd-help-title">
        <div class="modal-header">
          <h3 id="kbd-help-title">Keyboard shortcuts</h3>
          <button class="icon-btn" data-kbd-close aria-label="Close">${SLRIcons.close}</button>
        </div>
        <div class="modal-body">
          <p class="field-hint" style="margin-top:0">In Articles, Selected and Corpus. Not while typing in a field.</p>
          <table class="kbd-help-table">${zeilen}</table>
        </div>
      </div>`;
    const zu = () => { document.removeEventListener('keydown', onKey, true); overlay.remove(); };
    const onKey = (e) => { if (e.key === 'Escape' || e.key === '?') { e.preventDefault(); e.stopPropagation(); zu(); } };
    overlay.addEventListener('click', e => { if (e.target === overlay || e.target.closest('[data-kbd-close]')) zu(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(overlay);
    overlay.querySelector('[data-kbd-close]').focus();
  }

  function onScreeningKey(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const ziel = e.target;
    if (ziel && (ziel.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName))) return;
    if (document.querySelector('.modal-overlay:not(.hidden)')) return;
    const liste = kbdListe();
    if (!liste) return;
    const taste = e.key;

    if (taste === '?') { e.preventDefault(); renderShortcutHelp(); return; }

    const karten = kbdKarten(liste);
    if (!karten.length) return;
    let karte = karten.find(k => k.dataset.eid === kbdEid) || null;

    if (taste === 'j' || taste === 'k') {
      e.preventDefault();
      const i = karte ? karten.indexOf(karte) : -1;
      const neu = taste === 'j'
        ? karten[Math.min(karten.length - 1, i + 1)]
        : karten[Math.max(0, i === -1 ? 0 : i - 1)];
      kbdMarkieren(neu, true);
      return;
    }
    if (taste === 'Escape') {
      if (window.SLRTts) SLRTts.stop();
      kbdMarkieren(null);
      return;
    }
    if (!karte) return;

    if (taste === 'Enter' || taste === 'o') {
      e.preventDefault();
      karte.classList.toggle('expanded');
      kbdOffen = karte.classList.contains('expanded');
      karte.scrollIntoView({ block: 'nearest' });
    } else if (taste === 's' || taste === 'c' || taste === 't') {
      e.preventDefault();
      const aktion = { s: 'toggle-selected', c: 'toggle-corpus', t: 'open-tag-picker' }[taste];
      const knopf = karte.querySelector(`[data-action="${aktion}"]`);
      if (knopf) knopf.click();
    } else if (taste === 'r') {
      e.preventDefault();
      if (!karte.classList.contains('expanded')) {
        karte.classList.add('expanded');
        kbdOffen = true;
      }
      const knopf = karte.querySelector('[data-action="speak-abstract"]');
      if (knopf) knopf.click();
      else showToastSafe('This article has no abstract to read.');
    }
  }
  document.addEventListener('keydown', onScreeningKey);

  function renderSearchLimitModal(overlay, { gesamt, geholt, grenze, cloud }, entscheiden) {
    const zahl = (n) => Number(n).toLocaleString('en');
    // 713 Byte je Datensatz, an echten OpenAlex-Treffern gemessen — seit die
    // Verweislisten nicht mehr mitgespeichert werden.
    const mb = (n) => Math.round(n * 713 / 1048576);

    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="search-limit-title">
        <div class="modal-header">
          <h3 id="search-limit-title">That is a very large result list</h3>
        </div>
        <div class="modal-body">
          <p class="field-hint" style="margin-top:0">
            The database reports <strong>${zahl(gesamt)} matches</strong> for this query.
            Retrieving all of them comes to roughly <strong>${zahl(mb(gesamt))} MB</strong>
            in this project.
          </p>
          <p class="field-hint">
            ${cloud
              ? `This workspace is <strong>Cloud Sync</strong>, where a project is one database
                 row that is rewritten on every run. Past about
                 <strong>${zahl(grenze)} records</strong> the write gets slow, then fails — and a
                 failed write saves nothing at all.`
              : `This workspace is a <strong>local folder</strong>, so the only limit is your own
                 disk and memory. Past about <strong>${zahl(grenze)} records</strong> the browser
                 starts to struggle with a list this size.`}
          </p>
          <div class="form-field" style="margin-top:14px">
            <label for="search-limit-input">Stop after this many records</label>
            <input class="form-input" id="search-limit-input" type="number" inputmode="numeric"
                   min="${geholt || 1}" max="10000000" value="${grenze}">
            <p class="field-hint">Already retrieved: ${zahl(geholt)}. A limit below that
            simply ends the run and keeps what is there.</p>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" id="search-limit-cancel">Cancel the run</button>
          <button class="btn-secondary" id="search-limit-none">Continue without a limit</button>
          <button class="btn-primary"   id="search-limit-set">Use this limit</button>
        </div>
      </div>`;

    const schliessen = () => { overlay.classList.add('hidden'); overlay.innerHTML = ''; };
    const antwort = (a) => { schliessen(); entscheiden(a); };

    overlay.querySelector('#search-limit-cancel').addEventListener('click', () => antwort({ abbrechen: true }));
    overlay.querySelector('#search-limit-none').addEventListener('click', () => antwort({ ohneGrenze: true }));
    overlay.querySelector('#search-limit-set').addEventListener('click', () => {
      const roh = parseInt(overlay.querySelector('#search-limit-input').value, 10);
      antwort({ grenze: Number.isFinite(roh) && roh > 0 ? roh : grenze });
    });
    // Kein Schliessen durch Klick daneben und kein x: Der Lauf haengt an der
    // Antwort, und „weggeklickt" waere keine.
    const feld = overlay.querySelector('#search-limit-input');
    if (feld) { feld.focus(); feld.select(); }
  }

  function renderNewProjectModal(overlay) {
    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-header">
          <h3 id="modal-title">New Project</h3>
          <button class="icon-btn" id="modal-close" aria-label="Close">${SLRIcons.close}</button>
        </div>
        <div class="modal-body">
          <div class="form-field">
            <label for="new-proj-name">Project Name</label>
            <input class="form-input" id="new-proj-name" type="text" placeholder="My SLR" maxlength="80" autofocus>
          </div>
          <div class="form-field">
            <label for="new-proj-desc">Description (optional)</label>
            <input class="form-input" id="new-proj-desc" type="text" placeholder="Short description" maxlength="200">
          </div>
        </div>
        <div class="modal-error" id="modal-error"></div>
        <div class="modal-footer">
          <button class="btn-secondary" id="modal-cancel">Cancel</button>
          <button class="btn-primary"   id="modal-create">Create Project</button>
        </div>
      </div>`;

    const closeModal = () => {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    };

    overlay.querySelector('#modal-close').addEventListener('click',  closeModal);
    overlay.querySelector('#modal-cancel').addEventListener('click', closeModal);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

    overlay.querySelector('#modal-create').addEventListener('click', async () => {
      const name = overlay.querySelector('#new-proj-name').value.trim();
      const desc = overlay.querySelector('#new-proj-desc').value.trim();
      const err  = overlay.querySelector('#modal-error');
      if (!name) {
        err.textContent = 'Project name is required.';
        err.classList.add('visible');
        return;
      }
      err.classList.remove('visible');
      overlay.querySelector('#modal-create').disabled = true;
      try {
        await SLRApp.createProject(name, desc);
        closeModal();
      } catch (e) {
        err.textContent = e.message || String(e);
        err.classList.add('visible');
        overlay.querySelector('#modal-create').disabled = false;
      }
    });

    overlay.querySelector('#new-proj-name').addEventListener('keydown', e => {
      if (e.key === 'Enter') overlay.querySelector('#modal-create').click();
    });
  }

  //  Supabase sign-in modal

  // Reachable directly from the Welcome screen's Sign Up / Log In buttons,
  // so account creation and every later login happen on Home instead of
  // requiring a trip to Settings. Project URL/key are no longer entered
  // here — this app's own Supabase project is the default (see
  // data-supabase.js); Settings → Cloud Sync remains where that can be
  // overridden for anyone self-hosting against their own project instead.
  function renderSupabaseAuthModal(overlay, initialMode) {
    let mode = initialMode === 'signup' ? 'signup' : 'signin';
    const labelFor = m => m === 'signup' ? 'Sign Up' : 'Log In';

    overlay.classList.remove('hidden');
    overlay.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="supabase-modal-title">
        <div class="modal-header">
          <h3 id="supabase-modal-title">${labelFor(mode)}</h3>
          <button class="icon-btn" id="supabase-modal-close" aria-label="Close">${SLRIcons.close}</button>
        </div>
        <div class="modal-body">
          ${renderSupabaseDevNotice()}
          <p class="field-hint beta-signup-note" id="supabase-modal-beta" style="margin:0 0 14px" hidden>
            <span class="beta-pill">Beta</span> A test project. Cloud Sync keeps <strong>no automatic backups</strong> &mdash;
            export your lists and keep your own copies.</p>
          <form id="supabase-modal-form" autocomplete="on">
            <div class="form-field">
              <label for="supabase-modal-email">Email</label>
              <input class="form-input" id="supabase-modal-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" autofocus>
            </div>
            <div class="form-field">
              <label for="supabase-modal-password">Password</label>
              <div class="secret-input-row">
                <input class="form-input" id="supabase-modal-password" name="password" type="password"
                  placeholder="Password" autocomplete="current-password">
                <button class="btn-secondary secret-toggle-btn" type="button" data-target="supabase-modal-password" aria-label="Show password" aria-pressed="false">
                  <span class="secret-toggle-icon">${SLRIcons.eye}</span>
                  <span class="secret-toggle-label">Show</span>
                </button>
              </div>
            </div>
          </form>
          <button type="button" class="link-btn" id="supabase-modal-switch-mode"></button>
          <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:8px">
            <button type="button" class="link-btn" id="supabase-modal-magiclink-btn">Email me a magic link instead</button>
            <button type="button" class="link-btn" id="supabase-modal-resend-btn">Resend confirmation email</button>
          </div>
          <div id="supabase-modal-result" class="scopus-test-result" hidden></div>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" type="button" id="supabase-modal-cancel">Cancel</button>
          <button class="btn-primary" type="submit" form="supabase-modal-form" id="supabase-modal-submit">${labelFor(mode)}</button>
        </div>
      </div>`;

    const closeModal = () => {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    };

    overlay.querySelector('#supabase-modal-close').addEventListener('click', closeModal);
    overlay.querySelector('#supabase-modal-cancel').addEventListener('click', closeModal);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });

    overlay.querySelectorAll('.secret-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const input = overlay.querySelector(`#${btn.dataset.target}`);
        if (!input) return;
        const visible = input.type === 'text';
        input.type = visible ? 'password' : 'text';
        btn.setAttribute('aria-pressed', visible ? 'false' : 'true');
        btn.setAttribute('aria-label', visible ? 'Show' : 'Hide');
        const icon = btn.querySelector('.secret-toggle-icon');
        const label = btn.querySelector('.secret-toggle-label');
        if (icon) icon.innerHTML = visible ? SLRIcons.eye : SLRIcons.eyeOff;
        if (label) label.textContent = visible ? 'Show' : 'Hide';
      });
    });

    const resultEl  = overlay.querySelector('#supabase-modal-result');
    const resendBtn = overlay.querySelector('#supabase-modal-resend-btn');
    function showResult(message, isError) {
      resultEl.hidden = false;
      resultEl.textContent = message;
      resultEl.classList.toggle('scopus-test-fail', !!isError);
      resultEl.classList.toggle('scopus-test-ok', !isError);
    }

    const titleEl  = overlay.querySelector('#supabase-modal-title');
    const submitEl = overlay.querySelector('#supabase-modal-submit');
    const switchEl = overlay.querySelector('#supabase-modal-switch-mode');
    const betaNote = overlay.querySelector('#supabase-modal-beta');
    function updateModeUI() {
      if (betaNote) betaNote.hidden = mode !== 'signup';
      titleEl.textContent  = labelFor(mode);
      submitEl.textContent = labelFor(mode);
      switchEl.textContent = mode === 'signup' ? 'Already have an account? Log In' : "Don't have an account? Sign Up";
    }
    updateModeUI();
    switchEl.addEventListener('click', () => {
      mode = mode === 'signup' ? 'signin' : 'signup';
      updateModeUI();
      resultEl.hidden = true;
    });

    const allButtons = () => overlay.querySelectorAll('.modal-footer button, #supabase-modal-magiclink-btn, #supabase-modal-resend-btn');

    async function handleAuth(action) {
      const email = overlay.querySelector('#supabase-modal-email').value.trim();
      const password = overlay.querySelector('#supabase-modal-password').value;

      if (!email) { showResult('Enter an email.', true); return; }
      if (action !== 'magiclink' && !password) { showResult('Enter a password.', true); return; }

      const buttons = [...allButtons()];
      buttons.forEach(b => b.disabled = true);
      try {
        if (action === 'magiclink') {
          await SLRDataCloud.signInWithMagicLink(email);
          showResult('Magic link sent — check your email.', false);
        } else if (action === 'signup') {
          const result = await SLRApp.cloudAuth('signup', email, password);
          if (result && result.confirmed === false) {
            showResult('Account created — check your email to confirm it, then log in.', false);
          } else {
            closeModal();
            return;
          }
        } else {
          await SLRApp.cloudAuth('signin', email, password);
          closeModal();
          return;
        }
      } catch (err) {
        showResult(describeAuthError(err, action === 'signup' ? 'signup' : 'signin'), true);
      } finally {
        buttons.forEach(b => b.disabled = false);
      }
    }

    // Submit is type="submit" (associated via form="supabase-modal-form"),
    // so both a click and pressing Enter in the email/password fields route
    // through this one submit handler — which is also the signal password
    // managers watch for to offer saving the credentials just entered.
    overlay.querySelector('#supabase-modal-form').addEventListener('submit', e => {
      e.preventDefault();
      handleAuth(mode);
    });
    overlay.querySelector('#supabase-modal-magiclink-btn').addEventListener('click', () => handleAuth('magiclink'));

    resendBtn.addEventListener('click', async () => {
      const email = overlay.querySelector('#supabase-modal-email').value.trim();
      if (!email) { showResult('Enter an email first.', true); return; }
      resendBtn.disabled = true;
      try {
        await SLRDataCloud.resendConfirmation(email);
        showResult('Confirmation email resent — check your inbox.', false);
      } catch (err) {
        showResult(err.message || String(err), true);
      } finally {
        resendBtn.disabled = false;
      }
    });

  }

  //  Module export


  // ── Gefuehrte Einfuehrung ────────────────────────────────────────────
  //
  // Beim ersten Betreten einer Ansicht erscheint eine Sprechblase, die sagt,
  // wozu diese Seite da ist und was hier zuerst zu tun ist. Sie hat mehrere
  // Karten, durch die man mit < und > blaettert oder wischt; sie laesst sich
  // fuer diesmal schliessen (Skip), fuer diese Ansicht dauerhaft abstellen
  // (Mute) und im ganzen ausschalten (Einstellungen).
  //
  // Warum eine eigene Blase und nicht Text auf der Seite: Wer die Anwendung
  // kennt, will diesen Text nicht bei jedem Besuch wieder ueberlesen muessen.
  const FUEHRUNG_STUMM = 'slr-guided-muted';

  const FUEHRUNGEN = {
    welcome: {
      titel: 'Home',
      karten: [
        'This is the starting point. Before anything else you need a <strong>workspace</strong>: a local folder on this device, or a Cloud Sync account that follows you across browsers.',
        'A <strong>workspace</strong> holds projects; a <strong>project</strong> holds one review — its searches, its articles, its screening decisions. Nothing is stored outside the workspace you pick.',
        '<strong>Two workspaces, two ceilings.</strong> A local folder is limited only by your own disk. Cloud Sync keeps each project as a single database row and rewrites that row on every search, so it is the wrong place for very large sweeps.',
        'How large is large? One retrieved record costs about <strong>0.7 KB</strong> here. Ten thousand records is roughly 7 MB, a hundred and sixty thousand about 110 MB. Past that, a run pauses and asks whether to set a limit, continue, or stop.',
        '<strong>First time with a local folder?</strong> Click <strong>Continue with Local Folder</strong>, then create a new, empty folder in the picker (any name, e.g. <code>SLR-Harvester-Data</code>). Nothing is written until you create your first project.',
        '<strong>Already have local data?</strong> Pick the folder that holds <code>projects.json</code> and the <code>projects/</code> directory. Local folders and synced drives (OneDrive, Google Drive) both work.',
        '<strong>On mobile, or in Firefox / Safari?</strong> Local Folder needs the File System Access API, which those browsers lack. Use <strong>Sign Up</strong> or <strong>Log In</strong> instead — Cloud Sync works in any browser.',
        'Once a workspace is open, go to <strong>Projects</strong> and create your first project. Everything else in the sidebar works on the project that is currently open.',
      ],
    },
    projects: {
      titel: 'Projects',
      karten: [
        'Every review lives in its own project. A card shows how many articles it holds, how many are selected and when you last worked on it.',
        'Click a card to <strong>open</strong> the project — the sidebar then works on it. The <strong>i</strong> button opens the project’s details without switching to it.',
        'Pin the projects you work on often; the sort dropdown reorders the rest by date, name or last opened.',
      ],
    },
    search: {
      titel: 'Search',
      karten: [
        'Pick a <strong>source</strong> first — Scopus, PubMed, OpenAlex, Crossref or DOAJ. Each has its own query syntax; the grey text in the query box shows what that source expects, and the field codes on the left change with it.',
        '<strong>Crossref</strong> ranks by relevance and has no Boolean logic, so it returns very many loose matches — use it to check coverage, not as the main search. <strong>DOAJ</strong> takes Boolean syntax such as <code>bibjson.title:&quot;artificial intelligence&quot; AND labour</code> and returns at most 1,000 records per query.',
        '<strong>Scopus</strong> takes Boolean syntax with field codes: <code>TITLE-ABS-KEY(&quot;machine learning&quot;) AND PUBYEAR &gt; 2019</code>. <strong>PubMed</strong> takes bracket tags: <code>machine learning[Title] AND 2019:2024[PDAT]</code>.',
        '<strong>OpenAlex</strong> searches title, abstract and full text from plain keywords. For precision it also takes filter syntax: <code>title.search:&quot;deep learning&quot;,publication_year:&gt;2019</code> — a comma means AND.',
        'Click a <strong>field code</strong> to insert it at the cursor, and a <strong>saved term</strong> to insert it in quotes. Drag the bottom-right corner of the query box to make it taller.',
        '<strong>Narrow the question, not the list.</strong> Capping results is not a selection criterion: what falls away is whatever the database ranked lowest, which you cannot report or defend. <strong>Max results</strong> is empty by default — no limit — and that is the honest setting.',
        'Use criteria you can state instead: publication years, document type (article, review, book chapter), a narrower search field, language, or the topic itself. If you do set a limit, keep it above the total your query reports.',
        '<strong>Very large result lists have a limit.</strong> Measured: 0.7 KB per record, so 160,000 records is about 110 MB in one project. Once the database reports more matches than the workspace comfortably takes, the run <strong>pauses and asks</strong>: set a limit now, carry on without one, or stop.',
        'That question is worth taking seriously: a run that cannot be written saves nothing at all, not even what it already retrieved. For a genuinely large sweep, switch to a <strong>local folder</strong> first — there the only limit is your own disk.',
        'Results are saved to the open project and appear under <strong>Articles</strong>. Every run is recorded in <strong>History</strong> with its query, so it can be reported and repeated.',
      ],
    },
    articles: {
      titel: 'Results · Initial',
      karten: [
        'Everything the project has collected, from every search run. Duplicates across runs are merged.',
        'Use <strong>Fetch</strong> to fill in what the database left out — abstracts, authors, document types, affiliations — and <strong>Tag</strong> to sort articles into disciplines automatically.',
        'The filter row narrows the list by text, field, year or tag. What you filter here is what <strong>Export</strong> writes out.',
        'Each card carries three actions: put the article in the <strong>corpus</strong>, mark it <strong>selected</strong>, or record a screening decision.',
      ],
    },
    corpus: {
      titel: 'Results · Corpus',
      karten: [
        'The corpus is what survived your first pass: the articles you consider worth reading in full.',
        'The same filters as in Articles work here, and the tag breakdown at the top shows how the corpus is distributed across disciplines.',
      ],
    },
    selected: {
      titel: 'Results · Selected',
      karten: [
        'The articles you marked as belonging in the review itself — the ones your findings will rest on.',
        'Export from here when you need the final reference list.',
      ],
    },
    visualizations: {
      titel: 'Visualizations',
      karten: [
        'Pictures of what the project holds: publication years, sources, countries with their flags, disciplines, cited authors, the <strong>citation network</strong> of the whole selection — and the <strong>PRISMA</strong> screening flow.',
        'The PRISMA diagram is built from the actual search log and your screening decisions, so it is a report of what happened, not a drawing you fill in by hand.',
        'Every chart can be exported as an image for the paper itself.',
      ],
    },
    history: {
      titel: 'History',
      karten: [
        'Every search run with its query, source, date and result count. This is the record a systematic review has to publish.',
        'Click a run to see the articles it returned, restore its query into the search box, or archive it when it no longer belongs to the review.',
        'You can also <strong>import</strong> a result list from a file here; it becomes a run like any other.',
      ],
    },
    databases: {
      titel: 'Databases',
      karten: [
        'What each source covers, what it costs, and what it needs from you — Scopus wants an API key, PubMed, OpenAlex, Crossref and DOAJ do not.',
        'A review that uses only one database is hard to defend. This page is here to help you choose which ones to combine.',
      ],
    },
    settings: {
      titel: 'Settings',
      karten: [
        'API keys, what the app does on its own after a search, the reading voice, and your tags — all in one place.',
        'Changes take effect at once and survive a reload. The Save buttons are there for the keys, which are also written into the workspace folder.',
        '<strong>Auto-fetch</strong> and <strong>auto-tag</strong> run after every successful search. Worth switching off for very large result sets.',
      ],
    },
    workspace: {
      titel: 'Workspace',
      karten: [
        'Where this browser reads and writes your projects: a folder on this device, or your Cloud Sync account.',
        'These are <strong>separate</strong> workspaces, not two views of the same projects. Switching moves nothing; each side keeps what it has.',
        '<strong>Local Folder</strong> writes plain files to your own disk. There is no size quota beyond the device itself, nothing is shared with anyone, and a large project only costs you disk space. This is the place for sweeps past fifty thousand records.',
        '<strong>Cloud Sync</strong> keeps each project as one row in a shared database, and every new search run rewrites that whole row — over the network and again inside the database. Comfortable to roughly <strong>50,000 records</strong> per project; beyond that the write gets slow, then unreliable.',
        'Both are yours and both are safe. If a big query is refused or a run vanishes without appearing under History, that is the ceiling talking — open a local folder, run it there, and keep Cloud Sync for the projects you want on every device.',
      ],
    },
    account: {
      titel: 'Account',
      karten: [
        'Your Cloud Sync sign-in: email address, password, and deletion. It applies to Cloud Sync only — a local folder needs no account.',
      ],
    },
  };

  function fuehrungStumm() {
    try { return JSON.parse(localStorage.getItem(FUEHRUNG_STUMM) || '[]') || []; }
    catch (_) { return []; }
  }

  function fuehrungStummSetzen(liste) {
    try { localStorage.setItem(FUEHRUNG_STUMM, JSON.stringify(liste)); }
    catch (_) { /* privates Fenster */ }
  }

  // Fuer diese Sitzung weggeklickt — kommt beim naechsten Start wieder.
  const fuehrungUebersprungen = new Set();

  function fuehrungZuruecksetzen() {
    fuehrungStummSetzen([]);
    fuehrungUebersprungen.clear();
  }

  function fuehrungEntfernen() {
    document.getElementById('slr-guide')?.remove();
  }

  function renderGuide(ansicht, optionen) {
    const an = !!(optionen && optionen.aktiv);
    const eintrag = FUEHRUNGEN[ansicht];
    fuehrungEntfernen();
    if (!an || !eintrag) return;
    if (fuehrungUebersprungen.has(ansicht)) return;
    if (fuehrungStumm().includes(ansicht)) return;

    let karte = 0;
    const anzahl = eintrag.karten.length;

    const kasten = document.createElement('div');
    kasten.id = 'slr-guide';
    kasten.className = 'slr-guide';
    kasten.setAttribute('role', 'region');
    kasten.setAttribute('aria-label', `Guide: ${eintrag.titel}`);
    kasten.innerHTML = `
      <div class="slr-guide-head">
        <span class="slr-guide-icon" aria-hidden="true">${SLRIcons.info}</span>
        <span class="slr-guide-title">${esc(eintrag.titel)}</span>
        <span class="slr-guide-step" id="slr-guide-step"></span>
        <button type="button" class="slr-guide-close" id="slr-guide-skip"
                aria-label="Skip for now" title="Skip — back on the next visit">${SLRIcons.close}</button>
      </div>
      <div class="slr-guide-body" id="slr-guide-body"></div>
      <div class="slr-guide-dots" id="slr-guide-dots"></div>
      <div class="slr-guide-foot">
        <button type="button" class="slr-guide-mute" id="slr-guide-mute">Don’t show again</button>
        <div class="slr-guide-nav">
          <button type="button" class="slr-guide-arrow" id="slr-guide-prev"
                  aria-label="Previous">&lsaquo;</button>
          <button type="button" class="slr-guide-arrow" id="slr-guide-next"
                  aria-label="Next">&rsaquo;</button>
        </div>
      </div>`;
    document.body.appendChild(kasten);

    const koerper = kasten.querySelector('#slr-guide-body');
    const stand   = kasten.querySelector('#slr-guide-step');
    const punkte  = kasten.querySelector('#slr-guide-dots');
    const zurueck = kasten.querySelector('#slr-guide-prev');
    const vor     = kasten.querySelector('#slr-guide-next');

    function zeichne() {
      koerper.innerHTML = eintrag.karten[karte];
      stand.textContent = `${karte + 1} / ${anzahl}`;
      zurueck.disabled = karte === 0;
      // Auf der letzten Karte schliesst der Pfeil die Blase: Ein Knopf, der
      // nichts mehr tut, laesst offen, wie man hier wieder herauskommt.
      vor.innerHTML = karte === anzahl - 1 ? '&times;' : '&rsaquo;';
      vor.setAttribute('aria-label', karte === anzahl - 1 ? 'Done' : 'Next');
      punkte.innerHTML = eintrag.karten.map((_, i) =>
        `<button type="button" class="slr-guide-dot${i === karte ? ' is-current' : ''}"
                 data-karte="${i}" aria-label="Card ${i + 1} of ${anzahl}"></button>`).join('');
      punkte.querySelectorAll('.slr-guide-dot').forEach(p => {
        p.addEventListener('click', () => { karte = parseInt(p.dataset.karte, 10) || 0; zeichne(); });
      });
    }

    const schliessen = () => { fuehrungUebersprungen.add(ansicht); fuehrungEntfernen(); };

    kasten.querySelector('#slr-guide-skip').addEventListener('click', schliessen);
    kasten.querySelector('#slr-guide-mute').addEventListener('click', () => {
      const liste = fuehrungStumm();
      if (!liste.includes(ansicht)) liste.push(ansicht);
      fuehrungStummSetzen(liste);
      fuehrungEntfernen();
    });
    zurueck.addEventListener('click', () => { if (karte > 0) { karte--; zeichne(); } });
    vor.addEventListener('click', () => {
      if (karte < anzahl - 1) { karte++; zeichne(); } else schliessen();
    });

    // Wischen — mit dem Finger wie mit der Maus. 40 Pixel, damit ein
    // versehentliches Zittern nicht schon blaettert.
    let startX = null;
    kasten.addEventListener('pointerdown', ev => {
      if (ev.target.closest('button')) return;
      startX = ev.clientX;
    });
    kasten.addEventListener('pointerup', ev => {
      if (startX === null) return;
      const weg = ev.clientX - startX;
      startX = null;
      if (Math.abs(weg) < 40) return;
      if (weg < 0 && karte < anzahl - 1) { karte++; zeichne(); }
      if (weg > 0 && karte > 0) { karte--; zeichne(); }
    });

    zeichne();
  }

  return {
    speakAbstract,     // for the detail pane, js/lit-pane.js
    // Building blocks for js/charts.js
    exportViz, normalizeDocTypeKey, formatDocTypeLabel, getAffiliationCountries, tagColor, getArticleYear, hueColor,
    // Die Feldcode-Tafeln, damit app.js beim Merken neuer Begriffe erkennen
    // kann, was ein Feldcode ist und was ein Suchbegriff.
    FIELD_CODES_BY_DB,
    confirmDialog,
    // Fuer die Pruefung der Exporte offengelegt: Die Zuordnung der
    // Dokumenttypen ist die Stelle, an der ein Export still falsch wird, und
    // sie laesst sich nur pruefen, wenn man an sie herankommt.
    toRis,
    toBib,
    dokumentTyp,
    zoteroEintrag,
    renderGuide,
    fuehrungZuruecksetzen,
    fuehrungEntfernen,
    renderWelcome,
    renderProjects,
    litKarteHTML: a => articleItemHTML(a, SLRApp.state.projectData, buildCitationNetworkIndex(SLRApp.state.articles)),   // one card, redrawn after an edit
    renderArticles,
    renderHistory,
    parseImportFile,
    toImportedArticle,
    renderLoading,
    renderError,
    renderCorpus,
    renderSelected,
    renderVisualizations,
    renderDatabases,
    SEARCH_SCOPES,
    applySearchScope,
    applySearchYears,
    parseListSearch,
    VERSION,
    renderSearch,
    renderSettings,
    renderWorkspace,
    renderAccount,
    renderAbout,
    renderPrivacy,
    renderTags,
    renderAutoTagRules,
    rememberSectionOpen,
    renderNewProjectModal,
    renderSearchLimitModal,
    renderSupabaseAuthModal,
    renderArticleNetworkModal,
  };

})();
