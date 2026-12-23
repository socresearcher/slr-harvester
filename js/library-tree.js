/**
 * SLR Harvester Web — Library tree next to the article lists: projects, the three lists, queries,
 * collections and tags. It only reads what the app has loaded and navigates with
 * the existing calls. Wide screens show a fixed tree, narrow ones a path bar that
 * opens it as a drawer.
 * Global: window.SLRNav
 */
(function () {
  'use strict';
  if (window.SLRNav) return;
  const DE = (window.SLRLang ? SLRLang.de : false);
  const T = (de, en) => (DE ? de : en);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const app = () => window.SLRApp, st = () => (app() && app().state) || {};
  const L = () => window.SLRLit;
  const KEY = 'slr-library-tree';
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { return {}; } };
  const put = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) { /* ignore */ } };
  const breit = () => { try { return matchMedia('(min-width: 980px)').matches; } catch (_) { return true; } };
  const IC = {
    baum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    ordner: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    liste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
    haken: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    stern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
    lupe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    uhr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    zu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    karten: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/></svg>',
    leiste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/></svg>',
    komfort: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16M4 9h10M4 15h16M4 19h10"/></svg>',
    kompakt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 5h16M4 9h16M4 13h16M4 17h16M4 21h16"/></svg>'
  };
  const DB = { scopus: 'Scopus', standard: 'Scopus', complete: 'Scopus', refexpanded: 'Scopus', pubmed: 'PubMed', openalex: 'OpenAlex', crossref: 'Crossref', arxiv: 'arXiv', doaj: 'DOAJ', s2: 'Semantic Scholar', semanticscholar: 'Semantic Scholar', import: T('Import', 'Import'), imported: T('Import', 'Import') };
  const dbName = v => DB[String(v || 'scopus').toLowerCase()] || String(v || 'Scopus');
  const SUCH = { text: '' };

  // ── Zahlen ──────────────────────────────────────────────────────────────────────────────────────
  // Zahlen wie an den Reitern der Listen (screening-stages.js): Initial = noch offen, Selected = ohne Corpus, Corpus; „Alle zeigen“ zählt alles
  const alleZeigen = () => { try { return localStorage.getItem('slr-show-all') === '1'; } catch (_) { return false; } };
  function stufen(a) {
    const alle = alleZeigen(); let ini = 0, sel = 0, kor = 0;
    for (const x of a) { if (x.corpus) kor++; if (alle) { ini++; if (x.selected) sel++; } else { if (!x.selected && !x.corpus && !x.excluded) ini++; if (x.selected && !x.corpus) sel++; } }
    return { alle: ini, sel, kor, ges: a.length };
  }
  const cache = new WeakMap();
  function zahlen(folder) {
    const s = st(); const cur = s.currentFolder === folder;
    if (cur) return stufen(s.articles || []);
    const pd = (s.allProjectData || {})[folder]; if (!pd) return null; const key = alleZeigen() ? 'a' : 'o'; let c = cache.get(pd); if (c && c[key]) return c[key];
    let z = null; try { z = stufen(window.SLRData.getArticles(pd)); } catch (_) { z = null; } if (!c) { c = {}; cache.set(pd, c); } c[key] = z; return z;
  }
  function tagsVon(pd) {
    const lib = pd && pd.library; if (!lib || !lib.items) return []; const m = new Map();
    for (const it of Object.values(lib.items)) for (const k of (it.kw || [])) { const e = m.get(k.toLowerCase()) || { name: k, n: 0 }; e.n++; m.set(k.toLowerCase(), e); }
    return [...m.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }
  function laeufe(pd) { const log = (pd && pd.searchLog) || []; const o = []; log.forEach((run, i) => { if (run && run.status !== 'trashed') o.push({ i, run }); }); return o; }
  function sammlungen(pd) {
    const lib = pd && pd.library; if (!lib || !Array.isArray(lib.collections)) return { liste: [], ohne: 0 };
    const n = {}; let mit = 0; for (const it of Object.values(lib.items || {})) { const c = (it && it.coll) || []; if (c.length) mit++; for (const id of c) n[id] = (n[id] || 0) + 1; }
    return { liste: lib.collections.map(c => ({ id: c.id, name: c.name, n: n[c.id] || 0 })).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })), ohne: null, mit };
  }
  const kurz = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const symbol = p => { const i = p && p.icon; if (i && i.type === 'emoji' && i.value) return esc(i.value); if (i && i.type === 'text' && i.value) return esc(String(i.value).slice(0, 2).toUpperCase()); const w = String((p && p.name) || '?').split(/\s+/).filter(Boolean); return esc(((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase()); };

  // ── Zustand ─────────────────────────────────────────────────────────────────────────────────────
  function aktiv() {
    const s = st(), lit = L(); const view = s.view; const run = Number.isInteger((s.filter || {}).runIndex) ? s.filter.runIndex : null; const coll = lit && lit.FILT ? lit.FILT.coll : '';
    // Ansicht „Grafiken“: Bereich = Stufe und Menge der Grafiken (js/charts.js)
    if (view === 'visualizations' && window.SLRGrafiken && SLRGrafiken.aktiv()) {
      const z = SLRGrafiken.zustand(), m = z.menge || { typ: 'projekt' };
      return { folder: s.currentFolder, view: { initial: 'articles', selected: 'selected', korpus: 'corpus' }[z.stufe] || '_alle', run: m.typ === 'query' ? m.i : null, coll: m.typ === 'coll' ? m.id : '', tag: m.typ === 'tag' ? m.id : '', viz: true, z };
    }
    return { folder: s.currentFolder, view, run, coll, tag: '', viz: false };
  }
  const offen = (o, k, vorgabe) => (k in (o.offen || {}) ? !!o.offen[k] : vorgabe);
  function schalten(k, wert) { const o = get(); o.offen = o.offen || {}; o.offen[k] = wert; put(o); }

  // ── Baum ────────────────────────────────────────────────────────────────────────────────────────
  function baumHtml() {
    const s = st(), o = get(), A = aktiv(), such = SUCH.text.trim().toLowerCase(); const ps = s.projects || [];
    const trifft = t => !such || String(t || '').toLowerCase().includes(such);
    const projekte = ps.map(p => {
      const folder = p.workspace_folder, pd = (s.allProjectData || {})[folder], cur = folder === A.folder; const z = zahlen(folder);
      const rs = laeufe(pd), sc = sammlungen(pd);
      const rsT = rs.filter(({ run }) => trifft(run.query) || trifft(dbName(run.view))); const scT = sc.liste.filter(c => trifft(c.name));
      const nameT = trifft(p.name); if (such && !nameT && !rsT.length && !scT.length) return '';
      const offenP = such ? true : offen(o, 'p:' + folder, cur);
      const aktivP = cur && (A.view === 'articles' || A.view === 'selected' || A.view === 'corpus' || A.view === 'history');
      const liste = (v, label, n, ic) => `<li role="none"><button type="button" class="ln-zeile ln-blatt${cur && A.view === v && A.run == null && !A.coll && !A.tag ? ' ln-akt' : ''}" role="treeitem" aria-level="2" aria-selected="${cur && A.view === v && A.run == null && !A.coll && !A.tag}" data-ln="liste" data-p="${esc(folder)}" data-v="${v}" tabindex="-1"><span class="ln-ic">${ic}</span><span class="ln-t">${esc(label)}</span>${n != null ? `<span class="ln-n">${n}</span>` : ''}</button></li>`;
      const listen = (!such || nameT) ? liste('articles', T('Initial', 'Initial'), z ? z.alle : null, IC.liste) + liste('selected', T('Ausgewählt', 'Selected'), z ? z.sel : null, IC.haken) + liste('corpus', T('Korpus', 'Corpus'), z ? z.kor : null, IC.stern) : '';
      const gq = offen(o, 'q:' + folder, cur) || !!such;
      const queries = rs.length ? `<li role="none" class="ln-gruppe"><button type="button" class="ln-zeile ln-kopf-g" role="treeitem" aria-level="2" aria-expanded="${gq}" data-ln="gruppe" data-k="q:${esc(folder)}" tabindex="-1"><span class="ln-chev">${IC.chev}</span><span class="ln-t">${esc(T('Suchanfragen', 'Search queries'))}</span><span class="ln-n">${rs.length}</span></button>${gq ? `<ul role="group">${rsT.map(({ i, run }) => {
        const akt = cur && (A.viz || A.view === 'articles') && A.run === i; const n = Array.isArray(run.results) ? run.results.length : null; const q = kurz(run.query, 90) || T('(ohne Text)', '(no text)'); const wann = String(run.timestamp || '').slice(0, 10);
        return `<li role="none"><button type="button" class="ln-zeile ln-blatt ln-query${akt ? ' ln-akt' : ''}${run.status === 'archived' ? ' ln-gedaempft' : ''}" role="treeitem" aria-level="3" aria-selected="${akt}" data-ln="query" data-p="${esc(folder)}" data-i="${i}" title="${esc(String(run.query || ''))}" tabindex="-1"><span class="ln-ic">${IC.lupe}</span><span class="ln-t"><span class="ln-q">${esc(q)}</span><small>${esc(dbName(run.view || run.source))}${wann ? ' · ' + esc(wann) : ''}${run.status === 'archived' ? ' · ' + esc(T('archiviert', 'archived')) : ''}${run.status === 'imported' ? ' · ' + esc(T('importiert', 'imported')) : ''}</small></span>${n != null ? `<span class="ln-n">${n}</span>` : ''}</button></li>`; }).join('')}${rsT.length ? '' : `<li class="ln-leer" role="none">${esc(T('Keine Treffer', 'No matches'))}</li>`}<li role="none"><button type="button" class="ln-zeile ln-link" role="treeitem" aria-level="3" data-ln="verlauf" data-p="${esc(folder)}" tabindex="-1"><span class="ln-t">${esc(T('Suchverlauf verwalten …', 'Manage search history …'))}</span></button></li></ul>` : ''}</li>` : '';
      const gs = offen(o, 's:' + folder, cur) || !!such;
      const samm = (sc.liste.length || cur) ? `<li role="none" class="ln-gruppe"><button type="button" class="ln-zeile ln-kopf-g" role="treeitem" aria-level="2" aria-expanded="${gs}" data-ln="gruppe" data-k="s:${esc(folder)}" tabindex="-1"><span class="ln-chev">${IC.chev}</span><span class="ln-t">${esc(T('Sammlungen', 'Collections'))}</span><span class="ln-n">${sc.liste.length}</span></button>${gs ? `<ul role="group">${scT.map(c => { const akt = cur && A.coll === c.id; return `<li role="none"><button type="button" class="ln-zeile ln-blatt${akt ? ' ln-akt' : ''}" role="treeitem" aria-level="3" aria-selected="${akt}" data-ln="coll" data-p="${esc(folder)}" data-c="${esc(c.id)}" tabindex="-1"><span class="ln-ic">${IC.ordner}</span><span class="ln-t">${esc(c.name)}</span><span class="ln-n">${c.n}</span></button></li>`; }).join('')}${sc.liste.length && !such ? `<li role="none"><button type="button" class="ln-zeile ln-blatt${cur && A.coll === '_none' ? ' ln-akt' : ''}" role="treeitem" aria-level="3" data-ln="coll" data-p="${esc(folder)}" data-c="_none" tabindex="-1"><span class="ln-ic">${IC.ordner}</span><span class="ln-t"><i>${esc(T('Ohne Sammlung', 'No collection'))}</i></span></button></li>` : ''}${cur ? `<li role="none"><button type="button" class="ln-zeile ln-link" role="treeitem" aria-level="3" data-ln="sammlungen" tabindex="-1"><span class="ln-t">${esc(sc.liste.length ? T('Sammlungen verwalten …', 'Manage collections …') : T('Neue Sammlung anlegen …', 'Create a collection …'))}</span></button></li>` : ''}</ul>` : ''}</li>` : '';
      const tg = tagsVon(pd), tgT = tg.filter(t => trifft(t.name) || trifft('#' + t.name)); const gt = offen(o, 't:' + folder, cur && tg.length > 0) || !!such; const fT = (window.SLRLit && SLRLit.FILT && SLRLit.FILT.tags) || [];
      const tagsG = (tg.length || cur) ? `<li role="none" class="ln-gruppe"><button type="button" class="ln-zeile ln-kopf-g" role="treeitem" aria-level="2" aria-expanded="${gt}" data-ln="gruppe" data-k="t:${esc(folder)}" tabindex="-1"><span class="ln-chev">${IC.chev}</span><span class="ln-t">${esc(T('Tags', 'Tags'))}</span><span class="ln-n">${tg.length}</span></button>${gt ? `<ul role="group">${tgT.map(t => { const akt = cur && (A.viz ? A.tag && A.tag.toLowerCase() === t.name.toLowerCase() : fT.some(x => x.toLowerCase() === t.name.toLowerCase())); return `<li role="none"><button type="button" class="ln-zeile ln-blatt ln-tag${akt ? ' ln-akt' : ''}" role="treeitem" aria-level="3" aria-selected="${akt}" data-ln="tag" data-p="${esc(folder)}" data-t="${esc(t.name)}" title="${esc(T('Liste nach diesem Tag filtern (mehrere Tags: alle müssen passen)', 'Filter the list by this tag (several tags: all must match)'))}" tabindex="-1"><span class="ln-ic ln-hashic">#</span><span class="ln-t">${esc(t.name)}</span><span class="ln-n">${t.n}</span></button></li>`; }).join('')}${tg.length && !tgT.length ? `<li class="ln-leer" role="none">${esc(T('Keine Treffer', 'No matches'))}</li>` : ''}${cur ? `<li role="none"><button type="button" class="ln-zeile ln-link" role="treeitem" aria-level="3" data-ln="tagsverwalten" tabindex="-1"><span class="ln-t">${esc(tg.length ? T('Tags verwalten …', 'Manage tags …') : T('Noch keine Tags: an einem Artikel anlegen', 'No tags yet: add them on an article'))}</span></button></li>` : ''}</ul>` : ''}</li>` : '';
      const dran = !such || nameT || rsT.length || scT.length || tgT.length;
      return `<li role="none" class="ln-projekt${cur ? ' ln-cur' : ''}"><button type="button" class="ln-zeile ln-p${aktivP && !A.run && !A.coll && cur && false ? ' ln-akt' : ''}" role="treeitem" aria-level="1" aria-expanded="${offenP}" aria-current="${cur ? 'true' : 'false'}" data-ln="projekt" data-p="${esc(folder)}" tabindex="-1"><span class="ln-chev" data-ln="chev">${IC.chev}</span><span class="ln-sym">${symbol(p)}</span><span class="ln-t">${esc(p.name || folder)}</span>${z ? `<span class="ln-n" title="${esc(T('Artikel im Projekt', 'Articles in the project'))}">${z.ges}</span>` : ''}</button>${offenP && dran ? `<ul role="group">${listen}${queries}${samm}${tagsG}</ul>` : ''}</li>`;
    }).join('');
    return projekte || `<li class="ln-leer" role="none">${esc(such ? T('Keine Treffer', 'No matches') : T('Noch keine Projekte.', 'No projects yet.'))}</li>`;
  }
  function navHtml() {
    const ps = (st().projects || []).length, viele = ps > 6 || (st().projects || []).some(p => laeufe((st().allProjectData || {})[p.workspace_folder]).length > 8);
    return `<aside class="lit-nav" aria-label="${esc(T('Bibliothek', 'Library'))}" id="lit-nav">
      <div class="ln-kopf"><span class="ln-titel">${IC.baum}<span>${esc(T('Bibliothek', 'Library'))}</span></span><span class="ln-kopf-a"><button type="button" class="ln-ik" data-ln="neu" title="${esc(T('Neues Projekt', 'New project'))}" aria-label="${esc(T('Neues Projekt', 'New project'))}">${IC.plus}</button><button type="button" class="ln-ik ln-nur-schmal" data-ln="zu" title="${esc(T('Schließen', 'Close'))}" aria-label="${esc(T('Schließen', 'Close'))}">${IC.zu}</button></span></div>
      ${viele ? `<label class="ln-suche"><span class="ln-sr">${esc(T('Im Baum suchen', 'Search the tree'))}</span>${IC.lupe}<input type="search" data-ln="suche" placeholder="${esc(T('Projekte, Abfragen, Sammlungen …', 'Projects, queries, collections …'))}" value="${esc(SUCH.text)}" autocomplete="off" enterkeyhint="search"></label>` : ''}
      <ul class="ln-baum" role="tree" aria-label="${esc(T('Projekte und Suchanfragen', 'Projects and search queries'))}">${baumHtml()}</ul>
      <div class="ln-fuss"><button type="button" class="ln-link2" data-ln="projekte">${esc(T('Alle Projekte …', 'All projects …'))}</button></div>
    </aside>`;
  }
  function pfad() {
    const s = st(), A = aktiv(); const p = (s.projects || []).find(x => x.workspace_folder === A.folder); const teile = [];
    teile.push(p ? p.name : T('Bibliothek', 'Library'));
    if (A.viz) { teile.push(T('Grafiken', 'Charts')); teile.push(SLRGrafiken.stufenName(A.z.stufe)); if (A.z.menge.typ !== 'projekt') teile.push(SLRGrafiken.mengeName(s.projectData)); return teile.filter(Boolean); }
    teile.push({ articles: 'Initial', selected: T('Ausgewählt', 'Selected'), corpus: T('Korpus', 'Corpus') }[A.view] || '');
    if (A.run != null) { const run = (((s.projectData || {}).searchLog) || [])[A.run]; if (run) teile.push(kurz(run.query, 36)); }
    else if (A.coll) { const b = (s.projectData || {}).library; const c = b && (b.collections || []).find(x => x.id === A.coll); teile.push(A.coll === '_none' ? T('Ohne Sammlung', 'No collection') : (c ? c.name : '')); }
    return teile.filter(Boolean);
  }
  const schmal = () => { try { return matchMedia('(max-width: 640px)').matches; } catch (_) { return false; } };
  const dichte = () => { const d = get().dichte; return d === 'komfort' || d === 'kompakt' ? d : (schmal() ? 'kompakt' : 'komfort'); };
  function leisteHtml(zu) {
    const t = pfad(); const an = breit() ? !zu : false;
    const dd = dichte(), mm = window.SLRLeiste ? SLRLeiste.modus() : 'karte'; const viz = st().view === 'visualizations'; return `<div class="ln-leiste-w${viz ? ' ln-leiste-viz' : ''}"><button type="button" class="ln-leiste" data-ln="umschalten" aria-expanded="${an}" aria-controls="lit-nav" title="${esc(T('Bibliothek: Projekte, Suchanfragen, Sammlungen', 'Library: projects, search queries, collections'))}"><span class="ln-ik2">${IC.baum}</span><span class="ln-pfad">${t.map((x, i) => `<span class="ln-teil${i === t.length - 1 ? ' ln-letzt' : ''}">${esc(x)}</span>`).join('<span class="ln-sep" aria-hidden="true">›</span>')}</span><span class="ln-pfeil" aria-hidden="true">${IC.chev}</span></button><div class="ln-dichte ln-modus" role="group" aria-label="${esc(T('Darstellung der Details', 'Detail view'))}"><button type="button" data-ln="modus" data-m="karte" aria-pressed="${mm === 'karte'}" title="${esc(T('Karten: Tipp klappt die Karte mit dem Abstract auf', 'Cards: a tap opens the card with the abstract'))}" aria-label="${esc(T('Karten', 'Cards'))}">${IC.karten}</button><button type="button" data-ln="modus" data-m="leiste" aria-pressed="${mm === 'leiste'}" title="${esc(T('Detailleiste: Tipp zeigt alle Angaben rechts', 'Detail sidebar: a tap shows all details on the right'))}" aria-label="${esc(T('Detailleiste', 'Detail sidebar'))}">${IC.leiste}</button></div><div class="ln-dichte" role="group" aria-label="${esc(T('Dichte der Liste', 'List density'))}"><button type="button" data-ln="dichte" data-d="komfort" aria-pressed="${dd === 'komfort'}" title="${esc(T('Karten: ausführlich', 'Cards: comfortable'))}" aria-label="${esc(T('Ausführlich', 'Comfortable'))}">${IC.komfort}</button><button type="button" data-ln="dichte" data-d="kompakt" aria-pressed="${dd === 'kompakt'}" title="${esc(T('Karten: kompakt, wie die Liste in Zotero', 'Cards: compact, like the Zotero list'))}" aria-label="${esc(T('Kompakt', 'Compact'))}">${IC.kompakt}</button></div></div>`;
  }

  // ── Einhängen in die Listenansicht ──────────────────────────────────────────────────────────────
  function einhaengen(container) {
    if (!container || !container.querySelector) return; const root = container.querySelector('.articles-view'); if (!root || root.dataset.lnDa) return;
    const s = st(); if (!s.projects || !s.projects.length) return; root.dataset.lnDa = '1';
    const o = get(); const zu = !!o.zu;
    const haupt = document.createElement('div'); haupt.className = 'ln-main'; while (root.firstChild) haupt.appendChild(root.firstChild);
    haupt.insertAdjacentHTML('afterbegin', leisteHtml(zu));
    root.classList.add('ln-layout'); root.classList.toggle('ln-zu', zu); root.classList.toggle('ln-compact', dichte() === 'kompakt' && !root.hasAttribute('data-grf'));
    root.insertAdjacentHTML('afterbegin', navHtml() + '<div class="ln-schleier" data-ln="zu" hidden></div>'); root.appendChild(haupt);
    const tree = root.querySelector('.ln-baum'); const top = lastScroll; if (tree && top) tree.scrollTop = top; const ak = tree && tree.querySelector('.ln-akt'); if (ak && !top) ak.scrollIntoView({ block: 'nearest' });
    roving(root); if (window.SLRLeiste && !root.hasAttribute('data-grf')) SLRLeiste.einhaengen(root);
  }
  let lastScroll = 0;
  function aktualisieren() { const root = document.querySelector('.articles-view.ln-layout'); if (!root) return; const tree = root.querySelector('.ln-baum'); if (tree) { lastScroll = tree.scrollTop; tree.innerHTML = baumHtml(); tree.scrollTop = lastScroll; } roving(root); const l = root.querySelector('.ln-leiste-w'); if (l) l.outerHTML = leisteHtml(!!get().zu); if (window.SLRLeiste && !root.hasAttribute('data-grf')) SLRLeiste.anwenden(root); }
  function roving(root) { const rs = root.querySelectorAll('.ln-baum [role="treeitem"]'); rs.forEach(b => b.tabIndex = -1); const a = root.querySelector('.ln-baum .ln-akt') || rs[0]; if (a) a.tabIndex = 0; }
  const schublade = root => root.classList.contains('ln-auf');
  function schubladeAuf(root, an) {
    root.classList.toggle('ln-auf', an); const sc = root.querySelector('.ln-schleier'); if (sc) sc.hidden = !an; const b = root.querySelector('.ln-leiste'); if (b) b.setAttribute('aria-expanded', String(an));
    if (an) { const a = root.querySelector('.ln-baum [tabindex="0"]'); setTimeout(() => a && a.focus({ preventScroll: true }), 60); } else { const b2 = root.querySelector('.ln-leiste'); if (b2 && !breit()) b2.focus({ preventScroll: true }); }
  }
  async function projektOeffnen(folder) { const s = st(); if (s.currentFolder === folder) return true; s.filter = Object.assign({}, s.filter, { runIndex: null }); await app().openProject(folder); return st().currentFolder === folder; }
  function neuZeichnen() { const a = app(); a.navigate(st().view); }

  async function aktion(b, root) {
    const w = b.dataset.ln, folder = b.dataset.p; const a = app(), s = st(), lit = L(); const zuMachen = () => { if (!breit()) schubladeAuf(root, false); };
    if (w === 'umschalten') { if (breit()) { const o = get(); o.zu = !o.zu; put(o); root.classList.toggle('ln-zu', o.zu); b.setAttribute('aria-expanded', String(!o.zu)); } else schubladeAuf(root, !schublade(root)); return; }
    if (w === 'zu') { schubladeAuf(root, false); return; }
    if (w === 'modus') { if (window.SLRLeiste) SLRLeiste.setzeModus(b.dataset.m); return; }
    if (w === 'dichte') { const o = get(); o.dichte = b.dataset.d; put(o); root.classList.toggle('ln-compact', o.dichte === 'kompakt'); root.querySelectorAll('[data-ln="dichte"]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); return; }
    if (w === 'neu') { zuMachen(); if (a.showNewProjectModal) a.showNewProjectModal(); return; }
    if (w === 'projekte') { zuMachen(); a.navigate('projects'); return; }
    if (w === 'gruppe') { const k = b.dataset.k, o = get(); const jetzt = b.getAttribute('aria-expanded') === 'true'; schalten(k, !jetzt); aktualisieren(); return; }
    if (w === 'projekt') {
      const chev = b.querySelector('.ln-chev'); const k = 'p:' + folder; const jetzt = b.getAttribute('aria-expanded') === 'true';
      if (s.currentFolder === folder) { schalten(k, !jetzt); aktualisieren(); return; }
      schalten(k, true); const ok = await projektOeffnen(folder); if (!ok) return; return;     // openProject zeichnet neu
    }
    const viz = st().view === 'visualizations' && window.SLRGrafiken;
    if (viz && (w === 'liste' || w === 'query' || w === 'coll' || w === 'tag')) {
      if (!(await projektOeffnen(folder))) return; zuMachen(); const G = SLRGrafiken, z = G.zustand();
      if (w === 'liste') G.bereichSetzen({ articles: 'initial', selected: 'selected', corpus: 'korpus' }[b.dataset.v] || 'alle', { typ: 'projekt' });
      else if (w === 'query') G.bereichSetzen(null, { typ: 'query', i: parseInt(b.dataset.i, 10) });
      else if (w === 'coll') G.bereichSetzen(null, b.dataset.c === '_none' ? { typ: 'projekt' } : { typ: 'coll', id: b.dataset.c });
      else { const t = b.dataset.t; G.bereichSetzen(null, z.menge.typ === 'tag' && z.menge.id.toLowerCase() === t.toLowerCase() ? { typ: 'projekt' } : { typ: 'tag', id: t }); }
      return;
    }
    if (w === 'liste') {
      if (!(await projektOeffnen(folder))) return; if (lit && lit.FILT) { lit.FILT.coll = ''; lit.FILT.tags = []; }
      a.state.filter = Object.assign({}, a.state.filter, { runIndex: null }); zuMachen(); a.navigate(b.dataset.v); return;
    }
    if (w === 'query') {
      if (!(await projektOeffnen(folder))) return; if (lit && lit.FILT) { lit.FILT.coll = ''; lit.FILT.tags = []; } zuMachen(); a.showArticlesForQuery(parseInt(b.dataset.i, 10)); return;
    }
    if (w === 'coll') {
      if (!(await projektOeffnen(folder))) return; a.state.filter = Object.assign({}, a.state.filter, { runIndex: null }); if (lit && lit.FILT) { lit.FILT.coll = b.dataset.c; lit.FILT.kw = ''; }
      zuMachen(); const v = ['articles', 'selected', 'corpus'].includes(st().view) ? st().view : 'articles'; a.navigate(v); return;
    }
    if (w === 'tag') {
      if (!(await projektOeffnen(folder))) return; if (lit && lit.FILT) { const t = b.dataset.t, F = lit.FILT; F.tags = F.tags.some(x => x.toLowerCase() === t.toLowerCase()) ? F.tags.filter(x => x.toLowerCase() !== t.toLowerCase()) : F.tags.concat(t); }
      a.state.filter = Object.assign({}, a.state.filter, { runIndex: null }); zuMachen(); const v = ['articles', 'selected', 'corpus'].includes(st().view) ? st().view : 'articles'; a.navigate(v); return;
    }
    if (w === 'tagsverwalten') { zuMachen(); if (lit && lit.tagsDialog) lit.tagsDialog(); return; }
    if (w === 'verlauf') { if (!(await projektOeffnen(folder))) return; zuMachen(); a.navigate('history'); return; }
    if (w === 'sammlungen') { zuMachen(); if (lit && lit.sammlungenDialog) lit.sammlungenDialog(); return; }
  }

  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-ln]'); if (!b) return; const root = b.closest('.articles-view.ln-layout'); if (!root) return;
    if (b.matches('input')) return; e.preventDefault(); e.stopPropagation();
    if (b.dataset.ln === 'projekt' && e.target.closest('[data-ln="chev"]')) { const folder = b.dataset.p; const jetzt = b.getAttribute('aria-expanded') === 'true'; schalten('p:' + folder, !jetzt); aktualisieren(); return; }
    aktion(b, root).catch(err => { try { app().showToast(String(err && err.message || err), true); } catch (_) { /* ignore */ } });
  }, true);
  document.addEventListener('input', e => { const i = e.target; if (!i || !i.matches || !i.matches('[data-ln="suche"]')) return; SUCH.text = i.value; const root = i.closest('.articles-view.ln-layout'); const tree = root.querySelector('.ln-baum'); tree.innerHTML = baumHtml(); roving(root); });
  document.addEventListener('keydown', e => {
    const t = e.target; if (!t || !t.closest) return; const root = t.closest('.articles-view.ln-layout'); if (!root) return;
    if (e.key === 'Escape' && schublade(root) && !breit()) { e.stopPropagation(); schubladeAuf(root, false); return; }
    const z = t.closest('.ln-baum [role="treeitem"]'); if (!z) return;
    const alle = [...root.querySelectorAll('.ln-baum [role="treeitem"]')], i = alle.indexOf(z);
    const fok = x => { if (x) { alle.forEach(b => b.tabIndex = -1); x.tabIndex = 0; x.focus(); } };
    if (e.key === 'ArrowDown') { e.preventDefault(); fok(alle[Math.min(alle.length - 1, i + 1)]); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); fok(alle[Math.max(0, i - 1)]); }
    else if (e.key === 'Home') { e.preventDefault(); fok(alle[0]); } else if (e.key === 'End') { e.preventDefault(); fok(alle[alle.length - 1]); }
    else if (e.key === 'ArrowRight') { if (z.getAttribute('aria-expanded') === 'false') { e.preventDefault(); z.click(); } else if (z.getAttribute('aria-expanded') === 'true') { e.preventDefault(); fok(alle[i + 1]); } }
    else if (e.key === 'ArrowLeft') { if (z.getAttribute('aria-expanded') === 'true' && (z.dataset.ln === 'gruppe' || z.dataset.ln === 'projekt')) { e.preventDefault(); z.click(); } else { const lv = +z.getAttribute('aria-level'); for (let k = i - 1; k >= 0; k--) if (+alle[k].getAttribute('aria-level') < lv) { e.preventDefault(); fok(alle[k]); break; } } }
  }, true);
  window.addEventListener('resize', () => { const root = document.querySelector('.articles-view.ln-layout'); if (root && breit() && schublade(root)) schubladeAuf(root, false); const b = root && root.querySelector('.ln-leiste'); if (b) b.setAttribute('aria-expanded', String(breit() ? !get().zu : schublade(root))); });
  document.addEventListener('slrlit:aktualisiert', () => { try { aktualisieren(); } catch (_) { /* ignore */ } });

  window.SLRNav = { einhaengen, aktualisieren };
})();
