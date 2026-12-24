/**
 * SLR Harvester Web — Data layer of the reference library: one record per work for everything that is
 * cited or exported (search log plus the changes made in the library).
 *
 * Source data    what Crossref knows about a DOI, fetched on request and kept in
 *                it.src.crossref; shown and compared, never cited until it is
 *                taken over
 * Quality        missing fields per document type, and hints
 * Exports        extra fields for BibTeX, RIS, CSV and Zotero
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L || L.datenVersion) return; L.datenVersion = 1;
  const { K, T, esc } = L;
  const app = () => window.SLRApp, st = () => (app() && app().state) || {};
  const lc = s => String(s || '').toLowerCase();

  // ── Tags ────────────────────────────────────────────────────────────────────────────────────────
  // „#bourdieu #habitus“, „bourdieu, habitus“ oder ein Tag je Zeile; führendes # und Leerraum fallen weg; Groß-/Kleinschreibung bleibt, doppelte (ohne Rücksicht darauf) auch.
  function tagsParse(text) {
    const t = String(text || ''); const teile = t.split(/[#,;\n]+/); const aus = [];
    for (let x of teile) { x = x.replace(/\s+/g, ' ').trim().replace(/^[#,;]+|[#,;]+$/g, '').trim(); if (x && x.length <= 80 && !aus.some(y => lc(y) === lc(x))) aus.push(x); }
    return aus;
  }
  function tagsAlle() {
    const b = L.bib(), m = new Map(); if (!b) return [];
    for (const it of Object.values(b.items || {})) for (const k of (it.kw || [])) { const e = m.get(lc(k)) || { name: k, n: 0 }; e.n++; m.set(lc(k), e); }
    return [...m.values()].sort((a, b2) => b2.n - a.n || a.name.localeCompare(b2.name, undefined, { sensitivity: 'base' }));
  }
  async function tagsHinzu(artId, texte) {
    const neu = Array.isArray(texte) ? texte : tagsParse(texte); const it = L.item(artId, true); let n = 0;
    for (const k of neu) if (!it.kw.some(x => lc(x) === lc(k))) { it.kw.push(k); n++; }
    if (n) { await L.speichern(); const a = L.artikel(artId); if (a) L.litAktualisieren(a, it); }
    return n;
  }
  async function tagWeg(artId, tag) {
    const it = L.item(artId, true); const vor = it.kw.length; it.kw = it.kw.filter(x => lc(x) !== lc(tag));
    if (it.kw.length !== vor) { await L.speichern(); const a = L.artikel(artId); if (a) L.litAktualisieren(a, it); }
  }
  // Umbenennen führt zusammen, wenn es den neuen Namen schon gibt. Betrifft nur it.kw; Kategorien und Disziplinen bleiben unberührt.
  async function tagUmbenennen(alt, neu) {
    neu = tagsParse(neu)[0]; if (!neu) return 0; const b = L.bib(); let n = 0;
    for (const [id, it] of Object.entries(b.items || {})) { if (!(it.kw || []).some(x => lc(x) === lc(alt))) continue; const rest = it.kw.filter(x => lc(x) !== lc(alt)); if (!rest.some(x => lc(x) === lc(neu))) rest.push(neu); it.kw = rest; n++; const a = L.artikel(id); if (a) L.litAktualisieren(a, it); }
    if (n) await L.speichern(); return n;
  }
  async function tagLoeschen(tag) {
    const b = L.bib(); let n = 0;
    for (const [id, it] of Object.entries(b.items || {})) { if (!(it.kw || []).some(x => lc(x) === lc(tag))) continue; it.kw = it.kw.filter(x => lc(x) !== lc(tag)); n++; const a = L.artikel(id); if (a) L.litAktualisieren(a, it); }
    if (n) await L.speichern(); return n;
  }
  // Kleine Zeile unter den Angaben der Karte: bis zu drei Tags, ein Tipp filtert danach
  function tagZeile(a) {
    const l = a._lit; if (!l || !l.kw || !l.kw.length) return '';
    const sicht = l.kw.slice(0, 3), rest = l.kw.length - sicht.length;
    return `<div class="article-meta-line lit-tagzeile">${sicht.map(k => `<button type="button" class="lit-hash" data-action="lit-kw" data-kw="${esc(k)}" title="${esc(T('Nach diesem Tag filtern', 'Filter by this tag'))}">#${esc(k)}</button>`).join('')}${rest > 0 ? `<span class="lit-hash lit-hash-mehr" title="${esc(l.kw.slice(3).map(x => '#' + x).join(' '))}">+${rest}</span>` : ''}</div>`;
  }

  // ── Crossref: Quelldaten ────────────────────────────────────────────────────────────────────────
  const CR_TYP = { 'journal-article': 'article-journal', book: 'book', 'edited-book': 'book', monograph: 'book', 'reference-book': 'book', 'book-chapter': 'chapter', 'book-section': 'chapter', 'proceedings-article': 'paper-conference', dissertation: 'thesis', report: 'report', 'posted-content': 'preprint', dataset: 'dataset' };
  const sauber = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const crName = p => p.name ? '{' + p.name + '}' : (p.family ? p.family + (p.given ? ', ' + p.given : '') : '');
  function crParse(w) {
    const nm = l => (l || []).map(crName).filter(Boolean).join('; ');
    const dp = (w.issued || w['published-print'] || w['published-online'] || {})['date-parts']; const d = dp && dp[0] ? dp[0].filter(x => x != null).map((v, i) => i ? ('0' + v).slice(-2) : String(v)).join('-') : '';
    const satz = { type: CR_TYP[w.type] || '', title: sauber((w.title || [])[0]), authors: nm(w.author), editors: nm(w.editor), container: sauber((w['container-title'] || [])[0]), date: d, volume: w.volume || '', issue: w.issue || '', pages: String(w.page || w['article-number'] || '').replace(/-/g, '–'), publisher: w.publisher || '', place: w['publisher-location'] || '', edition: String(w['edition-number'] || ''), url: w.URL || '', isbn: (w.ISBN || [])[0] || '', issn: (w.ISSN || [])[0] || '', language: w.language || '', abstract: sauber(w.abstract) };
    const autoren = (w.author || []).map(p => ({ family: p.family || '', given: p.given || '', literal: p.name || '', orcid: String(p.ORCID || '').replace(/^https?:\/\/orcid\.org\//, ''), aff: (p.affiliation || []).map(x => sauber(x && x.name)).filter(Boolean) }));
    return { satz, autoren, themen: (w.subject || []).map(sauber).filter(Boolean), funder: (w.funder || []).map(f => ({ name: sauber(f.name), award: (f.award || []).join(', ') })).filter(f => f.name), lizenz: ((w.license || [])[0] || {}).URL || '', refs: w['references-count'] != null ? w['references-count'] : null, zitiert: w['is-referenced-by-count'] != null ? w['is-referenced-by-count'] : null, typRoh: w.type || '', titelKurz: sauber((w['short-container-title'] || [])[0]) };
  }
  async function crossrefQuelle(doi) {
    const d = K.normDoi(doi); if (!d) throw new Error(T('Keine DOI.', 'No DOI.'));
    const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(d) + '?mailto=slr-harvester-web@example.invalid', { headers: { Accept: 'application/json' } });
    if (r.status === 404) throw new Error(T('Crossref kennt diese DOI nicht.', 'Crossref does not know this DOI.')); if (r.status === 429) throw new Error(T('Crossref bremst gerade (zu viele Anfragen). Bitte später erneut.', 'Crossref is rate limiting. Please try again later.')); if (!r.ok) throw new Error('Crossref ' + r.status);
    return crParse((await r.json()).message || {});
  }
  // Dasselbe für den Dialog („Aus Crossref ergänzen“): nur die Felder des Satzes
  async function crossref(doi) { return (await crossrefQuelle(doi)).satz; }
  async function crossrefAbrufen(artId) {
    const a = L.artikel(artId); if (!a) throw new Error(T('Artikel nicht gefunden.', 'Article not found.'));
    const doi = K.normDoi(K.ausArtikel(a).doi); if (!doi) throw new Error(T('Dieser Artikel hat keine DOI.', 'This article has no DOI.'));
    const q = await crossrefQuelle(doi); const it = L.item(artId, true); it.src = it.src || {};
    it.src.crossref = Object.assign({ at: L.jetzt(), doi }, q); await L.speichern(); L.litAktualisieren(a, it); return it.src.crossref;
  }
  const quelle = artId => { const it = L.item(artId); return it && it.src && it.src.crossref || null; };

  // Abgleich: Satz im Besitz ↔ Satz aus Crossref (Quelldaten). Status je Feld: leer (nur Crossref hat es), gleich, anders, lokal (nur wir), voll (gleiche Personen, Crossref mit ausgeschriebenen Vornamen)
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const initialen = g => /^(?:[A-ZÀ-Þ]\.?[\s-]*)+$/.test(String(g || '').trim());
  function personenVergleich(cur, qu) {
    const a = K.personen(cur), b = K.personen(qu); if (!a.length || !b.length || a.length !== b.length) return null;
    let besser = false; for (let i = 0; i < a.length; i++) { if (norm(a[i].family) !== norm(b[i].family)) return null; const ga = a[i].given || '', gb = b[i].given || ''; if (norm(ga) === norm(gb)) continue; const ia = norm(ga).slice(0, 1), ib = norm(gb).slice(0, 1); if (initialen(ga) && ia && ia === ib && gb.length > ga.length) { besser = true; continue; } return null; }
    return besser ? 'voll' : 'gleich';
  }
  function abgleich(a, q) {
    q = q || quelle(a._id); if (!q) return null; const cur = K.ausArtikel(a), zeilen = [];
    for (const k of K.META) {
      if (k === 'type' && !q.satz.type) continue; const c = String(cur[k] || ''), s = String(q.satz[k] || ''); let status;
      if (!s) status = c ? 'lokal' : 'beide-leer'; else if (!c || (k === 'type' && c === 'document')) status = 'leer';
      else if (k === 'authors' || k === 'editors') { const v = personenVergleich(c, s); status = v === 'gleich' ? 'gleich' : v === 'voll' ? 'voll' : (norm(c) === norm(s) ? 'gleich' : 'anders'); }
      else if (k === 'url') { const nu = x => String(x || '').toLowerCase().replace(/^https?:\/\/(dx\.)?/, '').replace(/\/+$/, ''); status = (nu(c) === nu(s) || (/doi\.org\//.test(c) && /doi\.org\//.test(s) && norm(K.normDoi(c)) === norm(K.normDoi(s)))) ? 'gleich' : 'anders'; }
      else if (k === 'doi') status = norm(K.normDoi(c)) === norm(K.normDoi(s)) ? 'gleich' : 'anders';
      else if (k === 'pages') status = norm(c) === norm(s) ? 'gleich' : 'anders';
      else status = norm(c) === norm(s) ? 'gleich' : 'anders';
      if (status !== 'beide-leer') zeilen.push({ k, aktuell: c, quelle: s, status });
    }
    return zeilen;
  }
  async function abgleichAnwenden(artId, keys) {
    const q = quelle(artId); if (!q) throw new Error(T('Noch nicht aus Crossref abgerufen.', 'Not fetched from Crossref yet.')); const patch = {};
    for (const k of keys) if (q.satz[k] != null && String(q.satz[k]) !== '') patch[k] = q.satz[k];
    if (!Object.keys(patch).length) return 0; await L.feldSetzen(artId, patch); return Object.keys(patch).length;
  }
  const empfohlen = z => (z || []).filter(r => r.status === 'leer' || r.status === 'voll').map(r => r.k);
  // Alles in einem: abrufen (falls nötig) und das Unstrittige übernehmen (leere Felder, ausgeschriebene Vornamen). Abweichende Angaben bleiben, wie sie sind.
  async function crossrefErgaenzen(artId, opt) {
    opt = opt || {}; let q = quelle(artId); if (!q || opt.neu) q = await crossrefAbrufen(artId); const a = L.artikel(artId); const keys = empfohlen(abgleich(a, q)); const n = keys.length ? await abgleichAnwenden(artId, keys) : 0; return { n, keys };
  }

  // ── Vollständigkeit und Qualität ────────────────────────────────────────────────────────────────
  const PFLICHT = {
    'article-journal': ['title', 'authors', 'date', 'container', 'volume', 'pages', 'doi'], book: ['title', 'authors', 'date', 'publisher', 'place'], chapter: ['title', 'authors', 'date', 'container', 'editors', 'pages', 'publisher'],
    'paper-conference': ['title', 'authors', 'date', 'container', 'pages'], thesis: ['title', 'authors', 'date', 'publisher'], report: ['title', 'authors', 'date', 'publisher'], preprint: ['title', 'authors', 'date', 'container', 'doi'], dataset: ['title', 'authors', 'date', 'publisher', 'doi'], webpage: ['title', 'date', 'url'], document: ['title', 'authors', 'date']
  };
  function vollstaendigkeit(a) {
    const s = K.ausArtikel(a), soll = PFLICHT[s.type] || PFLICHT[K.FAMILIE(s.type)] || PFLICHT.document; const fehlt = soll.filter(k => !String(s[k] || '').trim() && !(k === 'authors' && String(s.editors || '').trim()));
    const hin = []; const p = K.personen(s.authors);
    if (p.length && p.every(x => !x.literal && initialen(x.given))) hin.push({ k: 'authors', text: T('Autor:innen nur mit Initialen (Chicago und MLA zeigen sie so)', 'Authors with initials only (Chicago and MLA print them that way)') });
    if (s.title && s.title === s.title.toUpperCase() && /[A-Z]{6}/.test(s.title)) hin.push({ k: 'title', text: T('Titel in Versalien', 'Title in capitals') });
    if (s.date && !/^\d{4}/.test(s.date)) hin.push({ k: 'date', text: T('Datum ohne vierstelliges Jahr', 'Date without a four-digit year') });
    if (s.doi && !/^10\.\d{4,9}\/\S+$/.test(K.normDoi(s.doi))) hin.push({ k: 'doi', text: T('DOI hat kein gültiges Format', 'DOI has no valid format') });
    if (s.type === 'article-journal' && s.container && !s.pages && !s.volume) hin.push({ k: 'pages', text: T('Band und Seiten fehlen (Zitat bleibt unvollständig)', 'Volume and pages are missing (the citation stays incomplete)') });
    const n = soll.length; return { soll: n, da: n - fehlt.length, fehlt, hinweise: hin, prozent: n ? Math.round((n - fehlt.length) / n * 100) : 100 };
  }

  // ── Ergänzungen der bisherigen Exporte (views.js) ───────────────────────────────────────────────
  const bibEsc = v => String(v || '').replace(/\\/g, '\\\\').replace(/[{}]/g, '\\$&').replace(/\r?\n+/g, ' ').trim();
  const risSafe = v => String(v || '').replace(/\r?\n+/g, ' ').trim();
  const rec = a => K.ausArtikel(a);
  const tagsVon = a => ((L.item(a._id) || {}).kw || []).slice();
  const personBib = p => p.literal ? '{' + p.family + '}' : (p.given ? p.family + ', ' + p.given : p.family);
  function bibPlus(a) {
    const s = rec(a), f = []; const add = (n, v) => { v = bibEsc(v); if (v) f.push(`  ${n} = {${v}}`); };
    const ed = K.personen(s.editors).map(personBib).join(' and '); if (ed) add('editor', ed);
    add('volume', s.volume); add('number', s.issue); add('pages', String(s.pages || '').replace(/–/g, '--')); add('publisher', s.publisher); add('address', s.place); add('edition', s.edition);
    add('isbn', s.isbn); add('issn', s.issn); add('language', s.language); if (s.url && !(s.doi && s.url === 'https://doi.org/' + K.normDoi(s.doi))) add('url', s.url);
    const t = tagsVon(a); if (t.length) add('keywords', t.join(', ')); return f;
  }
  function risPlus(a) {
    const s = rec(a), z = []; const add = (t, v) => { v = risSafe(v); if (v) z.push(`${t}  - ${v}`); };
    for (const p of K.personen(s.editors)) add('ED', p.given ? p.family + ', ' + p.given : p.family);
    add('VL', s.volume); add('IS', s.issue); const pg = String(s.pages || '').split(/[–-]/); add('SP', pg[0]); if (pg[1]) add('EP', pg[1]); add('PB', s.publisher); add('CY', s.place); add('ET', s.edition); add('SN', s.isbn || s.issn); add('LA', s.language);
    for (const k of tagsVon(a)) add('KW', k); return z;
  }
  const CSV_PLUS = ['type', 'editors', 'volume', 'issue', 'pages', 'publisher', 'place', 'edition', 'isbn', 'issn', 'language', 'url'];
  const csvPlus = { kopf: CSV_PLUS.map(k => k === 'type' ? 'itemType' : k).concat('tags'), werte: a => { const s = rec(a); return CSV_PLUS.map(k => s[k] || '').concat(tagsVon(a).join('; ')); } };
  // Zotero (Schema 42): welche Felder ein Eintragstyp kennt
  const ZOT = {
    journalArticle: { volume: 'volume', issue: 'issue', pages: 'pages', issn: 'ISSN', language: 'language' }, book: { publisher: 'publisher', place: 'place', edition: 'edition', isbn: 'ISBN', language: 'language', volume: 'volume' },
    bookSection: { volume: 'volume', pages: 'pages', publisher: 'publisher', place: 'place', edition: 'edition', isbn: 'ISBN', language: 'language' }, conferencePaper: { volume: 'volume', pages: 'pages', publisher: 'publisher', place: 'place', isbn: 'ISBN', issn: 'ISSN', language: 'language' },
    thesis: { publisher: 'university', place: 'place', language: 'language' }, report: { publisher: 'institution', place: 'place', pages: 'pages', language: 'language' }, preprint: { publisher: 'repository', language: 'language' }, dataset: { publisher: 'repository', language: 'language' }
  };
  // Container-Feld je Zotero-Typ (wohin „Zeitschrift / Buch“ gehört)
  const ZOT_CONT = { journalArticle: 'publicationTitle', magazineArticle: 'publicationTitle', newspaperArticle: 'publicationTitle', bookSection: 'bookTitle', encyclopediaArticle: 'encyclopediaTitle', dictionaryEntry: 'dictionaryTitle', conferencePaper: 'proceedingsTitle', blogPost: 'blogTitle', forumPost: 'forumTitle', podcast: 'seriesTitle', radioBroadcast: 'programTitle', tvBroadcast: 'programTitle', videoRecording: 'seriesTitle', audioRecording: 'seriesTitle', presentation: 'meetingName', preprint: 'repository' };
  const ZOT_MIT_DOI = new Set(['journalArticle', 'magazineArticle', 'conferencePaper', 'bookSection', 'book', 'preprint', 'dataset', 'report', 'thesis', 'standard', 'patent']);
  // Some types name the author, the title or the date differently, and Zotero refuses the whole item over one wrong name
  const ZOT_PERSON = { artwork: 'artist', audioRecording: 'performer', bill: 'sponsor', computerProgram: 'programmer', film: 'director', hearing: 'contributor', interview: 'interviewee', map: 'cartographer', patent: 'inventor', podcast: 'podcaster', presentation: 'presenter', radioBroadcast: 'director', tvBroadcast: 'director', videoRecording: 'director' };
  const ZOT_FELD = { patent: { date: 'issueDate' }, case: { title: 'caseName', date: 'dateDecided' }, statute: { title: 'nameOfAct', date: 'dateEnacted' }, email: { title: 'subject' } };
  function zoteroNamen(e) {
    const person = ZOT_PERSON[e.itemType];
    if (person) for (const c of e.creators || []) if (c.creatorType === 'author') c.creatorType = person;
    for (const [von, nach] of Object.entries(ZOT_FELD[e.itemType] || {})) if (von in e) { e[nach] = e[von]; delete e[von]; }
    return e;
  }
  function zoteroPlus(e, a) {
    const s = rec(a), soll = (K.TYP_TAB[s.type] || [])[4];
    // Der Typ des Datensatzes entscheidet: stimmt der Zotero-Typ der Liste nicht damit überein, wird er umgestellt (Container-Feld und DOI folgen)
    if (soll && soll !== e.itemType) {
      const altC = ZOT_CONT[e.itemType], neuC = ZOT_CONT[soll]; const cont = altC ? e[altC] : ''; if (altC) delete e[altC];
      e.itemType = soll; if (neuC && (cont || s.container)) e[neuC] = cont || s.container;
      if (e.DOI && !ZOT_MIT_DOI.has(soll)) { e.extra = (e.extra ? e.extra + '\n' : '') + 'DOI: ' + e.DOI; delete e.DOI; }
    }
    const map = ZOT[e.itemType] || {};
    for (const [k, z] of Object.entries(map)) if (s[k] && !e[z]) e[z] = k === 'pages' ? String(s[k]).replace(/–/g, '-') : s[k];
    const ed = K.personen(s.editors).map(p => p.literal ? { creatorType: 'editor', name: p.family } : { creatorType: 'editor', lastName: p.family, firstName: p.given || '' });
    if (ed.length && (e.itemType === 'bookSection' || e.itemType === 'book')) e.creators = (e.creators || []).concat(ed);
    const t = tagsVon(a); if (t.length) e.tags = (e.tags || []).concat(t.map(x => ({ tag: x, type: 0 })));
    return zoteroNamen(e);
  }

  // ── Datenqualität und Speicher der Bibliothek ───────────────────────────────────────────────────
  async function speicherPruefen() {
    const b = L.bib(), aus = { dateien: 0, fehlend: [], waisen: [], json: true, groesse: 0 }; if (!b) return aus;
    try { aus.groesse = JSON.stringify(b).length; } catch (_) { aus.json = false; }
    const bekannt = new Set(); for (const [id, it] of Object.entries(b.items || {})) for (const f of (it.files || [])) { aus.dateien++; for (let i = 0; i < f.chunks; i++) bekannt.add(f.id + '.' + i + '.b64'); }
    let fdir = null; try { const d = await L.projDir(st().currentFolder); fdir = await d.getDirectoryHandle('slr_files'); } catch (_) { fdir = null; }
    if (fdir) { const da = new Set(); for await (const [name] of fdir.entries ? fdir.entries() : []) da.add(name); for (const n of bekannt) if (!da.has(n)) aus.fehlend.push(n); for (const n of da) if (!bekannt.has(n)) aus.waisen.push(n); }
    else if (bekannt.size) aus.fehlend = [...bekannt];
    return aus;
  }
  function qualitaet(list) {
    const z = { n: list.length, doi: 0, abstract: 0, vollnamen: 0, vollstaendig: 0, crossref: 0, tags: 0, files: 0, hinweise: 0, ohneDoi: 0 };
    for (const a of list) { const s = K.ausArtikel(a), v = vollstaendigkeit(a); if (s.doi) z.doi++; else z.ohneDoi++; if (s.abstract) z.abstract++; const p = K.personen(s.authors); if (p.length && p.some(x => x.literal || !initialen(x.given))) z.vollnamen++; if (!v.fehlt.length) z.vollstaendig++; if (v.hinweise.length) z.hinweise++; if (quelle(a._id)) z.crossref++; const l = a._lit; if (l && l.kw.length) z.tags++; if (l && l.nf) z.files++; }
    return z;
  }

  // ── Dialoge: Tags verwalten, Daten prüfen und abgleichen ────────────────────────────────────────
  const btn = (txt, attr, kl) => `<button type="button" class="${kl || 'btn-secondary'}" ${attr || ''}>${txt}</button>`;
  function tagsDialog() {
    if (!L.modal) return; const m = L.modal(T('Tags verwalten', 'Manage tags'), 'lit-klein');
    const neu = () => { if (document.contains(m.ov)) z(); try { L.neuZeichnen(); } catch (_) { /* ignore */ } };
    function z() {
      const ts = tagsAlle();
      m.body.innerHTML = `<p class="lit-hinweis">${esc(T('Das sind deine eigenen Tags in diesem Projekt. Umbenennen auf einen vorhandenen Namen führt beide zusammen. Die Kategorie des Auto-Tags und die Disziplinen bleiben bei allem unberührt.', 'These are your own tags in this project. Renaming to an existing name merges the two. The auto tag’s category and the disciplines stay untouched by everything here.'))}</p>
        ${ts.length ? `<ul class="lit-tagliste">${ts.map(t => `<li data-t="${esc(t.name)}"><span class="lit-hash">#${esc(t.name)}</span><span class="lit-tn">${t.n}</span>${btn(esc(T('Umbenennen', 'Rename')), 'data-do="tag-um"')}${btn(esc(T('Löschen', 'Delete')), 'data-do="tag-weg"', 'btn-secondary lit-gefahr')}</li>`).join('')}</ul>` : `<p class="lit-leer">${esc(T('Noch keine Tags.', 'No tags yet.'))}</p>`}
        <div class="lit-knoepfe">${btn(esc(T('Schließen', 'Close')), 'data-lit-zu', 'btn-primary')}<span class="lit-status" id="lit-st" role="status"></span></div>`;
    }
    m.body.addEventListener('click', async e => {
      const b = e.target.closest('[data-do]'); if (!b) return; const li = b.closest('[data-t]'); if (!li) return; const t = li.dataset.t; const st2 = m.body.querySelector('#lit-st');
      try {
        if (b.dataset.do === 'tag-um') { const n = prompt(T('Neuer Name für den Tag', 'New name for the tag'), t); if (n == null || !n.trim() || lc(tagsParse(n)[0]) === lc(t) && tagsParse(n)[0] === t) return; const k = await tagUmbenennen(t, n); st2.textContent = T(`${k} Artikel geändert.`, `${k} article${k === 1 ? '' : 's'} changed.`); neu(); }
        else if (b.dataset.do === 'tag-weg') { const c = tagsAlle().find(x => lc(x.name) === lc(t)); if (!confirm(T(`Den Tag „#${t}“ von ${c ? c.n : 0} Artikeln entfernen?`, `Remove the tag “#${t}” from ${c ? c.n : 0} articles?`))) return; const k = await tagLoeschen(t); st2.textContent = T(`${k} Artikel geändert.`, `${k} article${k === 1 ? '' : 's'} changed.`); neu(); }
      } catch (err) { L.meldung(String(err && err.message || err), true); }
    });
    z();
  }

  function qualitaetDialog(o) {
    if (!L.modal) return; const liste = (o && o.liste) || (st().articles || []); const m = L.modal(T('Daten prüfen und mit Crossref abgleichen', 'Check data and compare with Crossref'), 'lit-export');
    let abbruch = false, laeuft = false; const S = { sp: null };
    async function z() {
      const q = qualitaet(liste), offen = liste.filter(a => K.normDoi(K.ausArtikel(a).doi) && !quelle(a._id)); if (!S.sp) { try { S.sp = await speicherPruefen(); } catch (_) { S.sp = { dateien: 0, fehlend: [], waisen: [], json: true, groesse: 0 }; } }
      const sp = S.sp, p = (n, g) => g ? Math.round(n / g * 100) + ' %' : '–';
      m.body.innerHTML = `<p class="lit-hinweis">${esc(T(`${q.n} Artikel in dieser Liste.`, `${q.n} articles in this list.`))}</p>
        <table class="lit-qt"><tbody>
          <tr><th>${esc(T('Mit DOI', 'With DOI'))}</th><td>${q.doi}</td><td>${p(q.doi, q.n)}</td></tr><tr><th>${esc(T('Mit Abstract', 'With abstract'))}</th><td>${q.abstract}</td><td>${p(q.abstract, q.n)}</td></tr>
          <tr><th>${esc(T('Mit ausgeschriebenen Vornamen', 'With full first names'))}</th><td>${q.vollnamen}</td><td>${p(q.vollnamen, q.n)}</td></tr><tr><th>${esc(T('Alle nötigen Angaben für den Typ', 'All details needed for the type'))}</th><td>${q.vollstaendig}</td><td>${p(q.vollstaendig, q.n)}</td></tr>
          <tr><th>${esc(T('Mit Hinweisen zur Qualität', 'With quality hints'))}</th><td>${q.hinweise}</td><td>${p(q.hinweise, q.n)}</td></tr><tr><th>${esc(T('Schon bei Crossref abgerufen', 'Already fetched from Crossref'))}</th><td>${q.crossref}</td><td>${p(q.crossref, q.doi)}</td></tr>
          <tr><th>${esc(T('Mit Tags', 'With tags'))}</th><td>${q.tags}</td><td>${p(q.tags, q.n)}</td></tr><tr><th>${esc(T('Mit Dateien', 'With files'))}</th><td>${q.files}</td><td>${p(q.files, q.n)}</td></tr></tbody></table>
        <section class="lit-abschnitt"><h4>${esc(T('Crossref-Abgleich', 'Crossref comparison'))}</h4><p class="lit-hinweis">${esc(T(`${offen.length} Artikel mit DOI sind noch nicht abgerufen. Der Abgleich holt je DOI einmal die Metadaten (drei gleichzeitig, mit Pause), legt sie als Quelldaten ab und übernimmt auf Wunsch nur das Unstrittige: leere Felder und ausgeschriebene Vornamen. Abweichende Angaben bleiben, wie sie sind.`, `${offen.length} articles with a DOI are not fetched yet. The comparison fetches each DOI once (three at a time, with pauses), stores the metadata as source data and, if you wish, adopts only the undisputed: empty fields and full first names. Differing details stay as they are.`))}</p>
          <label class="lit-check"><input type="checkbox" data-uebernehmen checked><span>${esc(T('Leere Felder und Vornamen übernehmen', 'Adopt empty fields and first names'))}</span></label>
          <div class="lit-knoepfe">${btn(esc(T(`Abgleich starten (${offen.length})`, `Start comparison (${offen.length})`)), `data-do="start"${offen.length ? '' : ' disabled'}`, 'btn-primary')}${btn(esc(T('Abbrechen', 'Cancel')), 'data-do="stop" hidden')}<span class="lit-status" id="lit-st" role="status" aria-live="polite"></span></div></section>
        <section class="lit-abschnitt"><h4>${esc(T('Speicher', 'Storage'))}</h4><ul class="lit-plain"><li>${esc(T('Bibliotheksdatei', 'Library file'))}: ${sp.json ? esc(T('in Ordnung', 'fine')) : esc(T('nicht lesbar', 'unreadable'))} (${Math.round(sp.groesse / 1024)} kB)</li><li>${esc(T('Angehängte Dateien', 'Attached files'))}: ${sp.dateien}${sp.fehlend.length ? ` – <b class="lit-st-err">${esc(T(`${sp.fehlend.length} Teile fehlen im Speicher`, `${sp.fehlend.length} parts are missing in storage`))}</b>` : ` – ${esc(T('vollständig', 'complete'))}`}</li><li>${esc(T('Verwaiste Dateiteile', 'Orphaned file parts'))}: ${sp.waisen.length}${sp.waisen.length ? ' ' + btn(esc(T('Löschen', 'Delete')), 'data-do="waisen"') : ''}</li></ul></section>
        <div class="lit-knoepfe">${btn(esc(T('Schließen', 'Close')), 'data-lit-zu', 'btn-secondary')}</div>`;
    }
    m.body.addEventListener('click', async e => {
      const b = e.target.closest('[data-do]'); if (!b) return; const w = b.dataset.do; const st2 = () => m.body.querySelector('#lit-st');
      if (w === 'stop') { abbruch = true; return; }
      if (w === 'waisen') { try { const d = await L.projDir(st().currentFolder), f = await d.getDirectoryHandle('slr_files'); for (const n of S.sp.waisen) { try { await f.removeEntry(n); } catch (_) { /* weg */ } } S.sp = null; await z(); } catch (err) { L.meldung(String(err && err.message || err), true); } return; }
      if (w !== 'start' || laeuft) return; laeuft = true; abbruch = false; const nehmen = m.body.querySelector('[data-uebernehmen]').checked; const todo = liste.filter(a => K.normDoi(K.ausArtikel(a).doi) && !quelle(a._id)); const stopp = m.body.querySelector('[data-do="stop"]'); stopp.hidden = false; b.disabled = true;
      let i = 0, ok = 0, uebern = 0, fehler = 0, keine = 0;
      const arbeiter = async () => { while (!abbruch) { const a = todo[i++]; if (!a) return; try { const r = nehmen ? await crossrefErgaenzen(a._id, {}) : (await crossrefAbrufen(a._id), { n: 0 }); ok++; uebern += r.n; } catch (err) { if (/kennt diese DOI|does not know/.test(String(err && err.message))) keine++; else fehler++; } const s = st2(); if (s) s.textContent = T(`${ok + fehler + keine} von ${todo.length} …`, `${ok + fehler + keine} of ${todo.length} …`); await new Promise(r => setTimeout(r, 150)); } };
      await Promise.all([arbeiter(), arbeiter(), arbeiter()]); laeuft = false;
      try { L.neuZeichnen(); } catch (_) { /* ignore */ } S.sp = null; await z(); const s = st2(); if (s) s.textContent = T(`Fertig: ${ok} abgerufen, ${uebern} Angaben übernommen, ${keine} DOI unbekannt, ${fehler} Fehler${abbruch ? ' (abgebrochen)' : ''}.`, `Done: ${ok} fetched, ${uebern} details adopted, ${keine} unknown DOIs, ${fehler} errors${abbruch ? ' (cancelled)' : ''}.`);
    });
    z();
  }

  Object.assign(L, { tagsParse, tagsAlle, tagsHinzu, tagWeg, tagUmbenennen, tagLoeschen, tagZeile, crossref, crossrefQuelle, crossrefAbrufen, crossrefErgaenzen, quelle, abgleich, abgleichAnwenden, empfohlen, vollstaendigkeit, bibPlus, risPlus, csvPlus, zoteroPlus, speicherPruefen, qualitaet, initialen, personenVergleich, crParse, tagsDialog, qualitaetDialog });
})();
