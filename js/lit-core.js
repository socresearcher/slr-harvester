/**
 * SLR Harvester Web — Reference library: core functions without DOM, storage or network, so they
 * also run in Node (tests/lit-core.test.mjs).
 *
 * Record       plain object with the fields in META; people as
 *              "Family, G.; Family2, G2." like everywhere else in the app
 * Import       BibTeX, RIS, CSL-JSON, CSV
 * Export       BibTeX, RIS, CSL-JSON, CSV
 * Styles       APA 7, Chicago (author-date), Harvard, MLA 9 as text, HTML, RTF
 * Duplicates   same DOI, same id, or a very similar title (with year, author)
 * Archive      write ZIP (stored, CRC32), read ZIP (stored and deflate)
 *
 * Global: window.SLRLitKern (module.exports in Node)
 */
(function (root) {
  'use strict';

  const META = ['type', 'title', 'authors', 'editors', 'container', 'date', 'volume', 'issue', 'pages', 'publisher', 'place', 'edition', 'doi', 'url', 'isbn', 'issn', 'language', 'abstract'];
  // Dokumenttypen: Zotero-Typen (Schema 42) in CSL-Namen. Spalten: Familie (nach welchem Muster die Zitierstile den Eintrag setzen; leer = eigenes Muster), RIS, BibTeX, CSL, Zotero,
  // docType, den der Rest von SLR kennt, Gruppe. Bestehende Kennungen bleiben unverändert (Daten in slr_library.json), neue kommen dazu.
  const TYP_TAB = {
    'article-journal': ['', 'JOUR', 'article', 'article-journal', 'journalArticle', 'article', 'artikel'],
    'article-magazine': ['article-journal', 'MGZN', 'article', 'article-magazine', 'magazineArticle', 'article', 'artikel'],
    'article-newspaper': ['article-journal', 'NEWS', 'article', 'article-newspaper', 'newspaperArticle', 'article', 'artikel'],
    preprint: ['', 'UNPB', 'misc', 'article', 'preprint', 'preprint', 'artikel'],
    book: ['', 'BOOK', 'book', 'book', 'book', 'book', 'buch'],
    collection: ['book', 'EDBOOK', 'book', 'book', 'book', 'book', 'buch'],
    proceedings: ['book', 'BOOK', 'proceedings', 'book', 'book', 'conference', 'buch'],
    chapter: ['', 'CHAP', 'incollection', 'chapter', 'bookSection', 'chapter', 'buch'],
    'entry-encyclopedia': ['chapter', 'ENCYC', 'incollection', 'entry-encyclopedia', 'encyclopediaArticle', 'chapter', 'buch'],
    'entry-dictionary': ['chapter', 'DICT', 'incollection', 'entry-dictionary', 'dictionaryEntry', 'chapter', 'buch'],
    'paper-conference': ['', 'CONF', 'inproceedings', 'paper-conference', 'conferencePaper', 'conference', 'konferenz'],
    speech: ['document', 'SLIDE', 'misc', 'speech', 'presentation', '', 'konferenz'],
    panel: ['document', 'GEN', 'misc', 'speech', 'presentation', '', 'konferenz'],
    thesis: ['', 'THES', 'phdthesis', 'thesis', 'thesis', 'dissertation', 'bericht'],
    report: ['', 'RPRT', 'techreport', 'report', 'report', 'report', 'bericht'],
    standard: ['report', 'STAND', 'techreport', 'standard', 'standard', 'report', 'bericht'],
    patent: ['document', 'PAT', 'misc', 'patent', 'patent', '', 'bericht'],
    manuscript: ['document', 'MANSCPT', 'unpublished', 'manuscript', 'manuscript', '', 'bericht'],
    letter: ['document', 'PCOMM', 'misc', 'personal_communication', 'letter', '', 'bericht'],
    email: ['document', 'PCOMM', 'misc', 'personal_communication', 'email', '', 'bericht'],
    interview: ['document', 'PCOMM', 'misc', 'interview', 'interview', '', 'medien'],
    motion_picture: ['document', 'MPCT', 'misc', 'motion_picture', 'film', '', 'medien'],
    'video-recording': ['document', 'VIDEO', 'misc', 'motion_picture', 'videoRecording', '', 'medien'],
    'audio-recording': ['document', 'SOUND', 'misc', 'song', 'audioRecording', '', 'medien'],
    podcast: ['document', 'SOUND', 'misc', 'broadcast', 'podcast', '', 'medien'],
    broadcast: ['document', 'ADVS', 'misc', 'broadcast', 'tvBroadcast', '', 'medien'],
    artwork: ['document', 'ART', 'misc', 'graphic', 'artwork', '', 'medien'],
    map: ['document', 'MAP', 'misc', 'map', 'map', '', 'medien'],
    dataset: ['', 'DATA', 'misc', 'dataset', 'dataset', 'dataset', 'digital'],
    software: ['document', 'COMP', 'misc', 'software', 'computerProgram', '', 'digital'],
    webpage: ['', 'ELEC', 'misc', 'webpage', 'webpage', '', 'digital'],
    blog: ['webpage', 'BLOG', 'misc', 'post-weblog', 'blogPost', '', 'digital'],
    forum: ['webpage', 'ELEC', 'misc', 'post', 'forumPost', '', 'digital'],
    legislation: ['document', 'STAT', 'misc', 'legislation', 'statute', '', 'recht'],
    legal_case: ['document', 'CASE', 'misc', 'legal_case', 'case', '', 'recht'],
    bill: ['document', 'BILL', 'misc', 'bill', 'bill', '', 'recht'],
    hearing: ['document', 'HEAR', 'misc', 'document', 'hearing', '', 'recht'],
    document: ['', 'GEN', 'misc', 'document', 'document', '', 'sonstiges']
  };
  const TYPEN = Object.keys(TYP_TAB);
  const GRUPPEN = ['artikel', 'buch', 'konferenz', 'bericht', 'medien', 'digital', 'recht', 'sonstiges'];
  const FAMILIE = id => (TYP_TAB[id] && TYP_TAB[id][0]) || id;
  const str = v => (v == null ? '' : String(v)).trim();
  const BS = String.fromCharCode(92);

  // ── Hilfen: Text ──────────────────────────────────────────────────────────────────────────────────
  const entlatex = s => {
    let t = String(s || '');
    const acc = { '"': { a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü', e: 'ë', i: 'ï', E: 'Ë' }, "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', c: 'ć', n: 'ń', s: 'ś', z: 'ź' }, '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È' }, '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û' }, '~': { a: 'ã', n: 'ñ', o: 'õ', A: 'Ã', N: 'Ñ', O: 'Õ' }, c: { c: 'ç', C: 'Ç', s: 'ş' }, v: { c: 'č', s: 'š', z: 'ž', C: 'Č', S: 'Š', Z: 'Ž', r: 'ř', e: 'ě' } };
    t = t.replace(new RegExp(BS + BS + '([\"\'`^~])\\s*\\{?' + BS + BS + '?([A-Za-z])\\}?', 'g'), (m, a, l) => (acc[a] && acc[a][l]) || m);
    t = t.replace(new RegExp(BS + BS + '([cv])\\s*\\{([A-Za-z])\\}', 'g'), (m, a, l) => (acc[a] && acc[a][l]) || m);
    t = t.replace(new RegExp(BS + BS + 'ss\\b\\s?', 'g'), 'ß').replace(new RegExp(BS + BS + 'o\\b\\s?', 'g'), 'ø').replace(new RegExp(BS + BS + 'aa\\b\\s?', 'g'), 'å').replace(new RegExp(BS + BS + '&', 'g'), '&').replace(new RegExp(BS + BS + '_', 'g'), '_').replace(new RegExp(BS + BS + '%', 'g'), '%');
    return t.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
  };
  const sauber = s => str(s).replace(/\s+/g, ' ');
  const normTitel = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/<[^>]*>/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const normDoi = d => String(d || '').trim().toLowerCase().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/, '');
  const jahrVon = d => { const m = String(d || '').match(/\b(1[5-9]|20)\d{2}\b/); return m ? m[0] : ''; };

  // ── Personen ──────────────────────────────────────────────────────────────────────────────────────
  const INITIALEN = /^(?:[A-ZÀ-Þ]\.?(?:-[A-ZÀ-Þ]\.?)?\s*){1,5}$/;
  function personen(roh) {
    const s = String(roh || '').trim(); if (!s) return [];
    let teile;
    if (s.includes(';')) teile = s.split(';');
    else if (/\sand\s/.test(s)) teile = s.split(/\s+and\s+/);
    else {
      const p = s.split(',').map(x => x.trim()).filter(Boolean); teile = [];
      // "Familie, Vorname" (genau zwei Teile, der erste ein einzelnes Wort) ist eine Person, keine Liste
      if (p.length === 2 && !/\s/.test(p[0]) && !/^(Jr|Sr)\.?$/i.test(p[1])) return [person(s)];
      for (let i = 0; i < p.length; i++) { if (p[i + 1] && INITIALEN.test(p[i + 1])) { teile.push(p[i] + ', ' + p[i + 1]); i++; } else teile.push(p[i]); }
    }
    return teile.map(x => x.trim()).filter(Boolean).map(person);
  }
  function person(x) {
    x = x.replace(/\s+/g, ' ').trim();
    if (/^\{.*\}$/.test(x)) return { family: x.slice(1, -1), given: '', literal: true };
    const k = x.indexOf(',');
    if (k > 0) {
      const rest = x.slice(k + 1).trim(), fam = x.slice(0, k).trim();
      const m = rest.match(/^(.*?),\s*(Jr\.?|Sr\.?|II|III)$/i);
      return { family: fam, given: m ? m[1].trim() : rest };
    }
    const t = x.split(' ');
    if (t.length === 1) return { family: x, given: '' };
    const letzt = t[t.length - 1];
    if (INITIALEN.test(letzt) && t.length > 1 && !INITIALEN.test(t[0])) return { family: t.slice(0, -1).join(' '), given: letzt };
    // Partikel wie "van", "de", "von" gehören zum Familiennamen
    let i = t.length - 1; while (i > 1 && /^(van|von|de|der|den|di|da|del|della|le|la|du|dos|das|bin|ibn|al|el|ter|ten)$/i.test(t[i - 1])) i--;
    return { family: t.slice(i).join(' '), given: t.slice(0, i).join(' ') };
  }
  const initialen = g => String(g || '').trim().split(/\s+/).filter(Boolean).map(w => w.split('-').map(z => { const c = z.replace(/\./g, ''); if (!c) return ''; return (c.length > 1 && c === c.toUpperCase() && /^[A-ZÀ-Þ]+$/.test(c) ? c.split('').join('. ') : c[0].toUpperCase()) + '.'; }).filter(Boolean).join('-')).join(' ');
  const personText = p => p.literal ? '{' + p.family + '}' : (p.given ? p.family + ', ' + p.given : p.family);
  const aufPersonText = liste => liste.map(personText).join('; ');
  const vorGegeben = p => p.literal ? p.family : ((p.given ? p.given + ' ' : '') + p.family).trim();

  // ── Typen ─────────────────────────────────────────────────────────────────────────────────────────
  function typVon(docType, hatBehaelter) {
    const t = String(docType || '').toLowerCase();
    if (/^(book-chapter|chapter)$/.test(t)) return 'chapter';
    if (/magazine/.test(t)) return 'article-magazine';
    if (/newspaper|news$/.test(t)) return 'article-newspaper';
    if (/encyclop/.test(t)) return 'entry-encyclopedia';
    if (/^proceedings$/.test(t)) return 'proceedings';
    if (TYP_TAB[t]) return t;
    if (/book$/.test(t) || t === 'monograph') return 'book';
    if (/conf|proceed/.test(t)) return 'paper-conference';
    if (/diss|thes/.test(t)) return 'thesis';
    if (/report/.test(t)) return 'report';
    if (/preprint|posted/.test(t)) return 'preprint';
    if (/dataset|data/.test(t)) return 'dataset';
    if (/web|site/.test(t)) return 'webpage';
    if (/article|review|editorial|letter|note|short/.test(t)) return 'article-journal';
    return hatBehaelter ? 'article-journal' : 'document';
  }
  // Rückweg: Typ des Datensatzes -> docType, den der Rest von SLR Harvester kennt (Zotero-/RIS-/BibTeX-Tabelle in views.js)
  const DOC_VON_TYP = {}; const RIS_TYP = {}; const BIB_TYP = {}; for (const k of TYPEN) { DOC_VON_TYP[k] = TYP_TAB[k][5]; RIS_TYP[k] = TYP_TAB[k][1]; BIB_TYP[k] = TYP_TAB[k][2]; }
  const RIS_ZU = { JOUR: 'article-journal', JFULL: 'article-journal', MGZN: 'article-magazine', NEWS: 'article-newspaper', BOOK: 'book', EBOOK: 'book', EDBOOK: 'collection', CHAP: 'chapter', ECHAP: 'chapter', CONF: 'paper-conference', CPAPER: 'paper-conference', THES: 'thesis', RPRT: 'report', UNPB: 'preprint', DATA: 'dataset', ELEC: 'webpage', ICOMM: 'webpage', BLOG: 'blog', GEN: 'document', UNBILL: 'document', ENCYC: 'entry-encyclopedia', DICT: 'entry-dictionary', SLIDE: 'speech', PCOMM: 'letter', INTV: 'interview', MPCT: 'motion_picture', VIDEO: 'video-recording', SOUND: 'audio-recording', ADVS: 'broadcast', ART: 'artwork', MAP: 'map', COMP: 'software', PAT: 'patent', MANSCPT: 'manuscript', STAT: 'legislation', CASE: 'legal_case', BILL: 'bill', HEAR: 'hearing', STAND: 'standard' };
  const BIB_ZU = { article: 'article-journal', book: 'book', inbook: 'chapter', incollection: 'chapter', inproceedings: 'paper-conference', conference: 'paper-conference', proceedings: 'proceedings', phdthesis: 'thesis', mastersthesis: 'thesis', thesis: 'thesis', techreport: 'report', report: 'report', unpublished: 'manuscript', online: 'webpage', electronic: 'webpage', misc: 'document', booklet: 'book', manual: 'report', collection: 'collection' };

  function leer() { const o = {}; for (const k of META) o[k] = ''; o.type = 'document'; return o; }
  function datensatz(teil) { const o = leer(); for (const k of META) if (teil && teil[k] != null) o[k] = str(teil[k]); if (!TYPEN.includes(o.type)) o.type = 'document'; return o; }
  // Aus einem Artikel von SLR Harvester (Felder title, authors, publicationName, date, doi, abstract, docType + Datensatz-Felder der Bibliothek)
  function ausArtikel(a) {
    const m = (a && a._lit && a._lit.meta) || {};
    const o = leer();
    o.title = str(a.title); o.authors = str(a.authors); o.container = str(a.publicationName); o.date = str(a.date); o.doi = str(a.doi); o.abstract = str(a.abstract);
    o.type = typVon(a.docType, !!a.publicationName);
    for (const k of META) if (m[k] != null && m[k] !== '') o[k] = str(m[k]);
    if (!o.url && o.doi) o.url = 'https://doi.org/' + normDoi(o.doi);
    return o;
  }

  // ── BibTeX lesen ──────────────────────────────────────────────────────────────────────────────────
  function bibLesen(text) {
    const t = String(text || '').replace(/\r\n?/g, '\n'); const aus = []; const makros = {};
    let i = 0;
    while ((i = t.indexOf('@', i)) !== -1) {
      const m = /^@\s*([A-Za-z]+)\s*([({])/.exec(t.slice(i, i + 60)); if (!m) { i++; continue; }
      const art = m[1].toLowerCase(), auf = m[2], zu = auf === '{' ? '}' : ')'; let start = i + m[0].length, tiefe = 1, j = start, inQ = false;
      for (; j < t.length && tiefe > 0; j++) { const c = t[j]; if (c === BS) { j++; continue; } if (c === '"' && tiefe === 1) inQ = !inQ; if (!inQ) { if (c === auf) tiefe++; else if (c === zu) tiefe--; } }
      const inhalt = t.slice(start, j - 1); i = j;
      if (art === 'comment' || art === 'preamble') continue;
      if (art === 'string') { const mm = /^\s*([^=\s]+)\s*=\s*([\s\S]*)$/.exec(inhalt); if (mm) makros[mm[1].toLowerCase()] = bibWert(mm[2], makros); continue; }
      const k = inhalt.indexOf(','); const schluessel = (k > -1 ? inhalt.slice(0, k) : inhalt).trim(); const felder = {};
      if (k > -1) bibFelder(inhalt.slice(k + 1), makros, felder);
      aus.push(bibZuSatz(art, schluessel, felder));
    }
    return aus;
  }
  function bibFelder(s, makros, aus) {
    let i = 0;
    while (i < s.length) {
      const m = /^[\s,]*([A-Za-z][A-Za-z0-9_\-:]*)\s*=\s*/.exec(s.slice(i)); if (!m) break; i += m[0].length;
      let j = i, tiefe = 0, inQ = false, ende = s.length;
      for (; j < s.length; j++) { const c = s[j]; if (c === BS) { j++; continue; } if (c === '"' && tiefe === 0) inQ = !inQ; else if (!inQ) { if (c === '{') tiefe++; else if (c === '}') tiefe--; else if (c === ',' && tiefe === 0) { ende = j; break; } } }
      aus[m[1].toLowerCase()] = bibWert(s.slice(i, ende), makros); i = ende + 1;
    }
  }
  function bibWert(roh, makros) {
    // Teile mit # verbinden; jedes Teil ist {…}, "…", eine Zahl oder ein Makroname
    const teile = []; let i = 0; const s = String(roh).trim();
    while (i < s.length) {
      while (i < s.length && /[\s#]/.test(s[i])) i++; if (i >= s.length) break;
      if (s[i] === '{') { let tiefe = 1, j = i + 1; for (; j < s.length && tiefe > 0; j++) { if (s[j] === BS) { j++; continue; } if (s[j] === '{') tiefe++; else if (s[j] === '}') tiefe--; } teile.push(s.slice(i + 1, j - 1)); i = j; }
      else if (s[i] === '"') { let j = i + 1; for (; j < s.length && s[j] !== '"'; j++) if (s[j] === BS) j++; teile.push(s.slice(i + 1, j)); i = j + 1; }
      else { const m = /^[A-Za-z0-9_:.\-]+/.exec(s.slice(i)); if (!m) { i++; continue; } teile.push(/^\d+$/.test(m[0]) ? m[0] : (makros[m[0].toLowerCase()] != null ? makros[m[0].toLowerCase()] : MONATE[m[0].toLowerCase()] || m[0])); i += m[0].length; }
    }
    return teile.join('');
  }
  const MONATE = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
  function bibZuSatz(art, schluessel, f) {
    const o = leer(); const g = k => entlatex(f[k] || '');
    o.type = BIB_ZU[art] || 'document';
    if (art === 'misc' && /dataset|data set/i.test(g('howpublished') + ' ' + g('type'))) o.type = 'dataset';
    if (art === 'misc' && /preprint|arxiv/i.test(g('howpublished') + ' ' + g('archiveprefix') + ' ' + g('journal') + ' ' + g('eprinttype'))) o.type = 'preprint';
    if (art === 'mastersthesis' || /master/i.test(g('type'))) o.type = 'thesis';
    o.title = g('title'); o.container = g('journal') || g('journaltitle') || g('booktitle') || g('series');
    if (!o.container && art === 'misc') o.container = g('howpublished');
    o.authors = aufPersonText(personen(entlatexNamen(f.author))); o.editors = aufPersonText(personen(entlatexNamen(f.editor)));
    const jahr = g('year'), mon = g('month'); const monN = MONATE[mon.toLowerCase().slice(0, 3)] || (/^\d{1,2}$/.test(mon) ? ('0' + mon).slice(-2) : '');
    o.date = g('date') || (jahr ? jahr + (monN && /^\d{4}$/.test(jahr) ? '-' + monN : '') : '');
    o.volume = g('volume'); o.issue = g('number') || g('issue'); o.pages = g('pages').replace(/\s*(--|—|–|-)\s*/g, '–'); o.publisher = g('publisher') || g('institution') || g('school') || g('organization'); o.place = g('address') || g('location');
    o.edition = g('edition'); o.doi = normDoi(g('doi')); o.url = g('url'); o.isbn = g('isbn'); o.issn = g('issn'); o.language = g('language') || g('langid'); o.abstract = g('abstract');
    if (!o.doi && o.url && /doi\.org\//i.test(o.url)) o.doi = normDoi(o.url);
    if (!o.doi && /^10\.\d{4,}/.test(g('eprint'))) o.doi = g('eprint');
    o._schluessel = schluessel; o._kw = (g('keywords') || g('keyword')).split(/\s*[;,]\s*/).filter(Boolean); o._note = g('note') || g('annote');
    o._dateien = bibDateien(f.file);
    return o;
  }
  const entlatexNamen = s => String(s || '').split(/\s+and\s+/).map(x => { x = x.replace(/\s+/g, ' ').trim(); const m = /^\{([^{}]*)\}$/.exec(x); return m ? '{' + entlatex(m[1]) + '}' : entlatex(x); }).join('; ');
  function bibDateien(file) { const aus = []; if (!file) return aus; for (const teil of String(file).split(';')) { const p = teil.split(':'); const pfad = p.length >= 3 ? p[1] : p[0]; if (pfad.trim()) aus.push({ pfad: pfad.trim(), mime: p.length >= 3 ? p[2].trim() : '' }); } return aus; }

  // ── RIS lesen ─────────────────────────────────────────────────────────────────────────────────────
  function risLesen(text) {
    const zeilen = String(text || '').replace(/^﻿/, '').split(/\r?\n/); const aus = []; let z = null, letzt = '';
    for (const zeile of zeilen) {
      const m = /^([A-Z][A-Z0-9])\s{2}-\s?(.*)$/.exec(zeile);
      if (!m) { if (z && letzt && zeile.trim()) z.f[letzt][z.f[letzt].length - 1] += ' ' + zeile.trim(); continue; }
      const [, tag, wert] = m;
      if (tag === 'TY') { z = { f: {} }; z.f.TY = [wert.trim()]; letzt = 'TY'; continue; }
      if (tag === 'ER') { if (z) aus.push(risZuSatz(z.f)); z = null; letzt = ''; continue; }
      if (!z) continue; (z.f[tag] = z.f[tag] || []).push(wert.trim()); letzt = tag;
    }
    if (z) aus.push(risZuSatz(z.f));
    return aus;
  }
  function risZuSatz(f) {
    const o = leer(), e = (...ks) => { for (const k of ks) if (f[k] && f[k].length) return f[k][0]; return ''; }, alle = (...ks) => { const r = []; for (const k of ks) if (f[k]) r.push(...f[k]); return r; };
    o.type = RIS_ZU[(f.TY || [''])[0]] || 'document';
    o.title = e('TI', 'T1', 'CT'); o.container = e('T2', 'JO', 'JF', 'JA', 'BT', 'J2', 'T3');
    o.authors = aufPersonText(alle('AU', 'A1').map(x => person(x.trim()))); o.editors = aufPersonText(alle('ED', 'A2').map(x => person(x.trim())));
    const da = e('DA', 'PY', 'Y1'); const dm = da.match(/(\d{4})(?:\/(\d{1,2}))?(?:\/(\d{1,2}))?/);
    o.date = dm ? dm[1] + (dm[2] ? '-' + ('0' + dm[2]).slice(-2) + (dm[3] ? '-' + ('0' + dm[3]).slice(-2) : '') : '') : da;
    o.volume = e('VL'); o.issue = e('IS'); const sp = e('SP'), ep = e('EP'); o.pages = sp && ep ? sp + '–' + ep : sp; o.publisher = e('PB'); o.place = e('CY'); o.edition = e('ET');
    const sn = e('SN'); if (/^[\dXx\-]{9,17}$/.test(sn)) { if (sn.replace(/-/g, '').length >= 10) o.isbn = sn; else o.issn = sn; } else o.issn = sn;
    o.doi = normDoi(e('DO', 'DI')); o.url = e('UR', 'L2'); o.language = e('LA'); o.abstract = e('AB', 'N2');
    if (!o.doi && /doi\.org\//i.test(o.url)) o.doi = normDoi(o.url);
    o._kw = alle('KW'); o._note = alle('N1').join('\n'); o._dateien = alle('L1').map(p => ({ pfad: p, mime: '' }));
    return o;
  }

  // ── CSL-JSON lesen und schreiben ──────────────────────────────────────────────────────────────────
  const CSL_ZU = { article: 'article-journal', 'post-weblog': 'blog', post: 'forum', manuscript: 'manuscript', collection: 'collection', 'entry-encyclopedia': 'entry-encyclopedia', 'entry-dictionary': 'entry-dictionary', entry: 'entry-encyclopedia', document: 'document' };
  const CSL_VON = {}; for (const k of TYPEN) { CSL_VON[k] = TYP_TAB[k][3]; const c = TYP_TAB[k][3]; if (!(c in CSL_ZU) && k !== 'collection' && k !== 'proceedings' && k !== 'preprint' && c !== 'document') CSL_ZU[c] = k; } CSL_ZU['article-journal'] = 'article-journal'; CSL_ZU.book = 'book'; CSL_ZU.chapter = 'chapter'; CSL_ZU.dataset = 'dataset'; CSL_ZU.webpage = 'webpage'; CSL_ZU.thesis = 'thesis'; CSL_ZU.report = 'report'; CSL_ZU['paper-conference'] = 'paper-conference';
  function cslNamen(arr) { return (arr || []).map(n => n.literal ? { family: n.literal, given: '', literal: true } : { family: str(n.family || n['non-dropping-particle'] ? ((n['non-dropping-particle'] ? n['non-dropping-particle'] + ' ' : '') + (n.family || '')) : n.family), given: str(n.given) }); }
  function cslLesen(text) {
    let d; try { d = JSON.parse(text); } catch (_) { return []; }
    if (d && Array.isArray(d.items)) d = d.items; if (d && !Array.isArray(d)) d = [d];
    return (d || []).filter(x => x && typeof x === 'object' && x.title).map(x => {
      const o = leer(); o.type = CSL_ZU[x.type] || 'document'; if (x.type === 'article' && /arxiv|preprint|ssrn|osf|biorxiv|medrxiv/i.test(str(x['container-title']) + ' ' + str(x.publisher) + ' ' + str(x.genre))) o.type = 'preprint';
      o.title = str(x.title); o.container = str(x['container-title']); o.authors = aufPersonText(cslNamen(x.author)); o.editors = aufPersonText(cslNamen(x.editor));
      const dp = x.issued && x.issued['date-parts'] && x.issued['date-parts'][0]; o.date = dp ? dp.filter(v => v != null).map((v, i) => i ? ('0' + v).slice(-2) : String(v)).join('-') : str(x.issued && (x.issued.literal || x.issued.raw));
      o.volume = str(x.volume); o.issue = str(x.issue); o.pages = str(x.page).replace(/-/g, '–'); o.publisher = str(x.publisher); o.place = str(x['publisher-place']); o.edition = str(x.edition);
      o.doi = normDoi(x.DOI); o.url = str(x.URL); o.isbn = str(x.ISBN); o.issn = str(x.ISSN); o.language = str(x.language); o.abstract = str(x.abstract);
      o._kw = String(x.keyword || '').split(/\s*[;,]\s*/).filter(Boolean); o._note = str(x.note); o._schluessel = str(x.id); o._dateien = []; return o;
    });
  }
  function cslSchreiben(liste) {
    return JSON.stringify(liste.map((r, i) => {
      const s = r.satz, o = { id: r.id || 'item' + (i + 1), type: CSL_VON[s.type] || 'document', title: s.title };
      const au = personen(s.authors), ed = personen(s.editors);
      const n = p => p.literal ? { literal: p.family } : { family: p.family, given: p.given };
      if (au.length) o.author = au.map(n); if (ed.length) o.editor = ed.map(n);
      if (s.container) o['container-title'] = s.container;
      const dm = String(s.date || '').match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/); if (dm) o.issued = { 'date-parts': [[+dm[1]].concat(dm[2] ? [+dm[2]] : []).concat(dm[3] ? [+dm[3]] : [])] };
      if (s.volume) o.volume = s.volume; if (s.issue) o.issue = s.issue; if (s.pages) o.page = s.pages.replace(/–/g, '-'); if (s.publisher) o.publisher = s.publisher; if (s.place) o['publisher-place'] = s.place; if (s.edition) o.edition = s.edition;
      if (s.doi) o.DOI = normDoi(s.doi); if (s.url) o.URL = s.url; if (s.isbn) o.ISBN = s.isbn; if (s.issn) o.ISSN = s.issn; if (s.language) o.language = s.language; if (s.abstract) o.abstract = s.abstract;
      if (r.kw && r.kw.length) o.keyword = r.kw.join(', '); if (r.note) o.note = r.note; return o;
    }), null, 2);
  }

  // ── CSV (Spalten wie der vorhandene CSV-Export von SLR Harvester, plus Bibliotheksfelder) ────────
  function csvZeile(felder) { return felder.map(v => { const t = String(v == null ? '' : v).replace(/\r?\n/g, ' ').trim(); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(','); }
  function csvSchreiben(liste) {
    const kopf = ['id', 'type', 'title', 'authors', 'editors', 'container', 'date', 'volume', 'issue', 'pages', 'publisher', 'place', 'edition', 'doi', 'url', 'isbn', 'issn', 'language', 'abstract', 'keywords', 'collections', 'notes', 'files'];
    const z = liste.map(r => csvZeile([r.id, r.satz.type, r.satz.title, r.satz.authors, r.satz.editors, r.satz.container, r.satz.date, r.satz.volume, r.satz.issue, r.satz.pages, r.satz.publisher, r.satz.place, r.satz.edition, r.satz.doi, r.satz.url, r.satz.isbn, r.satz.issn, r.satz.language, r.satz.abstract, (r.kw || []).join('; '), (r.coll || []).join('; '), r.note || '', (r.dateien || []).join('; ')]));
    return '﻿' + [csvZeile(kopf)].concat(z).join('\r\n') + '\r\n';
  }
  function csvZeilenLesen(text) {
    const t = String(text || '').replace(/^﻿/, ''); const zeilen = []; let z = [], f = '', q = false;
    const trenn = (t.split('\n')[0].match(/;/g) || []).length > (t.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === trenn) { z.push(f); f = ''; } else if (c === '\n') { z.push(f.replace(/\r$/, '')); zeilen.push(z); z = []; f = ''; } else f += c; }
    if (f || z.length) { z.push(f.replace(/\r$/, '')); zeilen.push(z); }
    return zeilen.filter(r => r.some(x => x !== ''));
  }
  const CSV_ALIAS = { title: ['title', 'titel', 'article title', 'ti'], authors: ['authors', 'author', 'autoren', 'autor', 'au'], container: ['container', 'journal', 'source', 'publicationname', 'publication', 'source title', 'zeitschrift', 'publication title'], date: ['date', 'year', 'jahr', 'publication year', 'py', 'datum'], doi: ['doi'], abstract: ['abstract', 'zusammenfassung', 'ab'], type: ['type', 'doctype', 'document type', 'typ', 'item type'], volume: ['volume', 'band'], issue: ['issue', 'number', 'heft'], pages: ['pages', 'page', 'seiten'], publisher: ['publisher', 'verlag'], url: ['url', 'link'], isbn: ['isbn'], issn: ['issn'], language: ['language', 'sprache'], place: ['place', 'ort'], editors: ['editors', 'editor', 'herausgeber'], edition: ['edition', 'auflage'], id: ['id', 'eid', 'key'], keywords: ['keywords', 'keyword', 'schlagwörter', 'tags', 'manual tags', 'author keywords'] };
  function csvLesen(text) {
    const zeilen = csvZeilenLesen(text); if (zeilen.length < 2) return [];
    const kopf = zeilen[0].map(h => h.trim().toLowerCase()); const idx = {};
    for (const [feld, namen] of Object.entries(CSV_ALIAS)) { const i = kopf.findIndex(h => namen.includes(h)); if (i > -1) idx[feld] = i; }
    if (idx.title == null) return [];
    return zeilen.slice(1).map(r => {
      const o = leer(), g = k => idx[k] == null ? '' : str(r[idx[k]]);
      for (const k of META) o[k] = g(k); o.type = TYPEN.includes(o.type) ? o.type : typVon(o.type, !!o.container); o.doi = normDoi(o.doi); o.authors = aufPersonText(personen(o.authors));
      o._kw = g('keywords').split(/\s*[;|]\s*/).filter(Boolean); o._schluessel = g('id'); o._note = ''; o._dateien = []; return o;
    }).filter(o => o.title);
  }

  // ── Erkennen und Lesen ────────────────────────────────────────────────────────────────────────────
  function lesen(text, dateiname) {
    const n = String(dateiname || '').toLowerCase(), t = String(text || '');
    const format = /\.bib(tex)?$/.test(n) ? 'bib' : /\.ris$/.test(n) || /\.txt$/.test(n) && /^\s*TY\s{2}-/m.test(t) ? 'ris' : /\.(csl\.)?json$/.test(n) ? 'csl' : /\.csv$/.test(n) ? 'csv'
      : /^\s*@[A-Za-z]+\s*[({]/.test(t) ? 'bib' : /^\s*TY\s{2}-/m.test(t) ? 'ris' : /^\s*[\[{]/.test(t) ? 'csl' : 'csv';
    const satz = format === 'bib' ? bibLesen(t) : format === 'ris' ? risLesen(t) : format === 'csl' ? cslLesen(t) : csvLesen(t);
    return { format, saetze: satz.filter(s => s.title) };
  }

  // ── Schreiben: BibTeX und RIS ─────────────────────────────────────────────────────────────────────
  const bibEsc = s => String(s || '').replace(/([&%$#_])/g, BS + '$1').replace(/\{|\}/g, m => BS + m);
  const bibNurText = s => String(s || '').replace(/\s+/g, ' ').trim();
  function bibSchluessel(r, benutzt) {
    const p = personen(r.satz.authors)[0]; const fam = p ? p.family.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '') : 'anon'; const j = jahrVon(r.satz.date);
    const w = (normTitel(r.satz.title).split(' ').find(x => x.length > 3) || 'x'); let k = (fam || 'anon') + j + w.charAt(0).toUpperCase() + w.slice(1, 6), n = 1; const basis = k;
    while (benutzt.has(k)) k = basis + (++n); benutzt.add(k); return k;
  }
  function bibSchreiben(liste, opt) {
    opt = opt || {}; const benutzt = new Set();
    return liste.map(r => {
      const s = r.satz, k = r.schluessel || bibSchluessel(r, benutzt), f = [];
      const add = (n, v) => { v = bibNurText(v); if (v) f.push('  ' + n + ' = {' + bibEsc(v) + '}'); };
      const au = personen(s.authors).map(p => p.literal ? '{' + p.family + '}' : (p.given ? p.family + ', ' + p.given : p.family)).join(' and ');
      const ed = personen(s.editors).map(p => p.given ? p.family + ', ' + p.given : p.family).join(' and ');
      if (au) f.push('  author = {' + au + '}'); if (ed) f.push('  editor = {' + ed + '}'); add('title', s.title);
      const bt = BIB_TYP[s.type] || 'misc';
      if (s.container) add(bt === 'article' ? 'journal' : bt === 'misc' ? 'howpublished' : 'booktitle', s.container);
      const dm = String(s.date || '').match(/^(\d{4})(?:-(\d{1,2}))?/); if (dm) { add('year', dm[1]); if (dm[2]) add('month', String(+dm[2])); }
      add('volume', s.volume); add('number', s.issue); add('pages', s.pages.replace(/–/g, '--')); add('publisher', s.publisher); add('address', s.place); add('edition', s.edition);
      add('doi', normDoi(s.doi)); add('url', s.url); add('isbn', s.isbn); add('issn', s.issn); add('language', s.language); add('abstract', s.abstract);
      if (r.kw && r.kw.length) add('keywords', r.kw.join(', ')); if (r.note) add('note', r.note);
      if (r.dateien && r.dateien.length) f.push('  file = {' + r.dateien.map(d => (d.name || d.pfad) + ':' + d.pfad.replace(/:/g, '') + ':' + (d.mime || 'application/octet-stream')).join(';') + '}');
      return '@' + bt + '{' + k + ',\n' + f.join(',\n') + '\n}';
    }).join('\n\n') + '\n';
  }
  function risSchreiben(liste) {
    return liste.map(r => {
      const s = r.satz, z = []; const add = (t, v) => { v = String(v || '').replace(/\r?\n/g, ' ').trim(); if (v) z.push(t + '  - ' + v); };
      z.push('TY  - ' + (RIS_TYP[s.type] || 'GEN'));
      for (const p of personen(s.authors)) add('AU', p.literal ? p.family : (p.given ? p.family + ', ' + p.given : p.family));
      for (const p of personen(s.editors)) add('ED', p.given ? p.family + ', ' + p.given : p.family);
      add('TI', s.title); add(FAMILIE(s.type) === 'chapter' || s.type === 'paper-conference' || s.type === 'proceedings' ? 'T2' : 'JO', s.container);
      const dm = String(s.date || '').match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/); if (dm) { add('PY', dm[1]); add('DA', dm[1] + '/' + (dm[2] ? ('0' + dm[2]).slice(-2) : '') + '/' + (dm[3] ? ('0' + dm[3]).slice(-2) : '') + '/'); }
      add('VL', s.volume); add('IS', s.issue); const pg = s.pages.split(/[–\-]/); add('SP', pg[0]); if (pg[1]) add('EP', pg[1]); add('PB', s.publisher); add('CY', s.place); add('ET', s.edition);
      add('SN', s.isbn || s.issn); add('DO', normDoi(s.doi)); add('UR', s.url); add('LA', s.language); add('AB', s.abstract);
      for (const k of (r.kw || [])) add('KW', k); if (r.note) add('N1', r.note);
      for (const d of (r.dateien || [])) add('L1', d.pfad);
      z.push('ER  - '); return z.join('\r\n');
    }).join('\r\n\r\n') + '\r\n';
  }

  // ── Zitationsstile ────────────────────────────────────────────────────────────────────────────────
  // Ein Eintrag ist eine Liste von Segmenten { t: Text, i: kursiv }; daraus entstehen Text, HTML und RTF.
  const sg = (t, i) => ({ t: String(t), i: !!i });
  const endPunkt = t => /[.?!…]["”')\]]?$/.test(t.trim()) ? '' : '.';
  const seiten = p => String(p || '').replace(/\s*[-–—]\s*/g, '–').replace(/^pp?\.\s*/i, '');
  const zahlSeiten = p => /[–,]/.test(seiten(p));
  const doiLink = s => s.doi ? 'https://doi.org/' + normDoi(s.doi) : '';
  function titelSatz(t) { return str(t).replace(/\s+/g, ' '); }

  const STIL = {
    apa: {
      name: 'APA 7',
      autoren(l) {
        const a = l.map(p => p.literal ? p.family : p.family + (p.given ? ', ' + initialen(p.given) : ''));
        if (!a.length) return ''; if (a.length === 1) return a[0]; if (a.length <= 20) return a.slice(0, -1).join(', ') + ', & ' + a[a.length - 1];
        return a.slice(0, 19).join(', ') + ', . . . ' + a[a.length - 1];
      },
      herausgeber(l) { const a = l.map(p => p.literal ? p.family : (p.given ? initialen(p.given) + ' ' : '') + p.family); const n = a.length; return (n === 1 ? a[0] : n === 2 ? a.join(' & ') : a.slice(0, -1).join(', ') + ', & ' + a[n - 1]) + ' (' + (n > 1 ? 'Eds.' : 'Ed.') + ')'; },
      eintrag(s) {
        const au = personen(s.authors), ed = personen(s.editors), j = jahrVon(s.date) || 'n.d.', o = [];
        const a = this.autoren(au); const url = doiLink(s) || s.url; const t = titelSatz(s.title);
        const kopf = a ? a + (endPunkt(a) ? '.' : '') + ' (' + j + ').' : '';
        const ohneAutor = !a;
        if (s.type === 'article-journal') {
          o.push(sg(ohneAutor ? t + '. (' + j + ').' : kopf + ' ' + t + endPunkt(t))); if (s.container) { o.push(sg(' ')); o.push(sg(s.container, true)); }
          if (s.volume) { o.push(sg(', ')); o.push(sg(s.volume, true)); } if (s.issue) o.push(sg('(' + s.issue + ')')); if (s.pages) o.push(sg(', ' + seiten(s.pages))); o.push(sg('.'));
        } else if (s.type === 'chapter' || s.type === 'paper-conference') {
          o.push(sg(ohneAutor ? t + '. (' + j + ').' : kopf + ' ' + t + endPunkt(t) + ''));
          if (s.container) { o.push(sg(' In ' + (ed.length && s.type === 'chapter' ? this.herausgeber(ed) + ', ' : ''))); o.push(sg(s.container, true)); if (s.edition) o.push(sg(' (' + s.edition + ' ed.)')); if (s.pages) o.push(sg(' (' + (zahlSeiten(s.pages) ? 'pp. ' : 'p. ') + seiten(s.pages) + ')')); o.push(sg('.')); if (s.publisher) o.push(sg(' ' + s.publisher + '.')); }
        } else if (s.type === 'thesis') {
          o.push(sg(ohneAutor ? '' : kopf + ' ')); o.push(sg(t, true)); o.push(sg(' [Doctoral dissertation' + (s.publisher ? ', ' + s.publisher : '') + '].' + (ohneAutor ? ' (' + j + ').' : '')));
        } else if (s.type === 'preprint') {
          o.push(sg(ohneAutor ? '' : kopf + ' ')); o.push(sg(t, true)); o.push(sg('. ' + (s.container || s.publisher || 'Preprint') + '.'));
        } else if (s.type === 'dataset') {
          o.push(sg(ohneAutor ? '' : kopf + ' ')); o.push(sg(t, true)); o.push(sg(' [Data set].' + (s.publisher ? ' ' + s.publisher + '.' : '')));
        } else if (s.type === 'webpage') {
          o.push(sg(ohneAutor ? '' : kopf + ' ')); o.push(sg(t, true)); o.push(sg('.' + (s.container ? ' ' + s.container + '.' : '')));
        } else { // Buch, Bericht, Sonstiges
          o.push(sg(ohneAutor ? '' : kopf + ' ')); o.push(sg(t, true)); if (s.edition) o.push(sg(' (' + s.edition + ' ed.)')); o.push(sg('.'));
          if (s.type === 'report' && s.container) o.push(sg(' ' + s.container + '.'));
          if (s.publisher && s.publisher !== a) o.push(sg(' ' + s.publisher + '.'));
        }
        if (url) o.push(sg(' ' + url));
        return o;
      }
    },
    chicago: {
      name: 'Chicago (author-date)',
      autoren(l) {
        const a = l.map((p, i) => p.literal ? p.family : (i === 0 ? p.family + (p.given ? ', ' + p.given : '') : (p.given ? p.given + ' ' : '') + p.family));
        if (!a.length) return ''; if (a.length === 1) return a[0]; if (a.length === 2) return a[0] + ', and ' + a[1];
        if (a.length <= 10) return a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]; return a.slice(0, 7).join(', ') + ', et al.';
      },
      eintrag(s) {
        const au = personen(s.authors), ed = personen(s.editors), j = jahrVon(s.date) || 'n.d.', o = []; const a = this.autoren(au); const url = doiLink(s) || s.url; const t = titelSatz(s.title);
        const kopf = a ? a + (endPunkt(a) ? '.' : '') + ' ' + j + '.' : '';
        const ed2 = l => l.map(p => (p.given ? p.given + ' ' : '') + p.family).join(' and ');
        if (s.type === 'article-journal') {
          o.push(sg((kopf ? kopf + ' ' : '') + '“' + t + endPunkt(t).replace('.', '') + (/[.?!]$/.test(t) ? '' : '.') + '”'));
          if (s.container) { o.push(sg(' ')); o.push(sg(s.container, true)); } if (s.volume) o.push(sg(' ' + s.volume)); if (s.issue) o.push(sg(' (' + s.issue + ')')); if (s.pages) o.push(sg(': ' + seiten(s.pages))); o.push(sg('.'));
        } else if (s.type === 'chapter' || s.type === 'paper-conference') {
          o.push(sg((kopf ? kopf + ' ' : '') + '“' + t + (/[.?!]$/.test(t) ? '' : '.') + '”'));
          if (s.container) { o.push(sg(' In ')); o.push(sg(s.container, true)); if (ed.length) o.push(sg(', edited by ' + ed2(ed))); if (s.pages) o.push(sg(', ' + seiten(s.pages))); o.push(sg('.')); if (s.place || s.publisher) o.push(sg(' ' + [s.place, s.publisher].filter(Boolean).join(': ') + '.')); }
        } else if (s.type === 'thesis') { o.push(sg(kopf ? kopf + ' ' : '')); o.push(sg('“' + t + (/[.?!]$/.test(t) ? '' : '.') + '”')); o.push(sg(' PhD diss.' + (s.publisher ? ', ' + s.publisher + '.' : ''))); }
        else { o.push(sg(kopf ? kopf + ' ' : '')); o.push(sg(t + (/[.?!]$/.test(t) ? '' : '.'), true)); if (s.edition) o.push(sg(' ' + s.edition + ' ed.')); if (s.place || s.publisher) o.push(sg(' ' + [s.place, s.publisher].filter(Boolean).join(': ') + '.')); else if (s.container) o.push(sg(' ' + s.container + '.')); }
        if (url) o.push(sg(' ' + url + '.'));
        return o;
      }
    },
    harvard: {
      name: 'Harvard',
      autoren(l) {
        const a = l.map(p => p.literal ? p.family : p.family + (p.given ? ', ' + initialen(p.given) : ''));
        if (!a.length) return ''; if (a.length === 1) return a[0]; if (a.length <= 3) return a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; return a[0] + ' et al.';
      },
      eintrag(s) {
        const au = personen(s.authors), ed = personen(s.editors), j = jahrVon(s.date) || 'n.d.', o = []; const a = this.autoren(au); const url = doiLink(s) || s.url; const t = titelSatz(s.title);
        const kopf = a ? a + (endPunkt(a) ? '' : '') + ' (' + j + ') ' : '';
        const edH = l => l.map(p => (p.given ? initialen(p.given) + ' ' : '') + p.family).join(', ');
        if (s.type === 'article-journal') {
          o.push(sg(kopf + '‘' + t + '’, ')); if (s.container) o.push(sg(s.container, true)); if (s.volume) o.push(sg(', ' + s.volume)); if (s.issue) o.push(sg('(' + s.issue + ')')); if (s.pages) o.push(sg(', ' + (zahlSeiten(s.pages) ? 'pp. ' : 'p. ') + seiten(s.pages))); o.push(sg('.'));
        } else if (s.type === 'chapter' || s.type === 'paper-conference') {
          o.push(sg(kopf + '‘' + t + '’, in ' + (ed.length ? edH(ed) + (ed.length > 1 ? ' (eds.) ' : ' (ed.) ') : ''))); if (s.container) o.push(sg(s.container, true)); if (s.place || s.publisher) o.push(sg('. ' + [s.place, s.publisher].filter(Boolean).join(': '))); if (s.pages) o.push(sg(', ' + (zahlSeiten(s.pages) ? 'pp. ' : 'p. ') + seiten(s.pages))); o.push(sg('.'));
        } else if (s.type === 'thesis') { o.push(sg(kopf)); o.push(sg(t, true)); o.push(sg('. PhD thesis.' + (s.publisher ? ' ' + s.publisher + '.' : ''))); }
        else { o.push(sg(kopf)); o.push(sg(t, true)); o.push(sg('.')); if (s.edition) o.push(sg(' ' + s.edition + ' edn.')); if (s.place || s.publisher) o.push(sg(' ' + [s.place, s.publisher].filter(Boolean).join(': ') + '.')); else if (s.container) o.push(sg(' ' + s.container + '.')); }
        if (url) o.push(sg(' Available at: ' + url + '.'));
        return o;
      }
    },
    mla: {
      name: 'MLA 9',
      autoren(l) {
        const a = l.map((p, i) => p.literal ? p.family : (i === 0 ? p.family + (p.given ? ', ' + p.given : '') : (p.given ? p.given + ' ' : '') + p.family));
        if (!a.length) return ''; if (a.length === 1) return a[0]; if (a.length === 2) return a[0] + ', and ' + a[1]; return a[0] + ', et al.';
      },
      eintrag(s) {
        const au = personen(s.authors), ed = personen(s.editors), j = jahrVon(s.date), o = []; const a = this.autoren(au); const url = s.doi ? 'https://doi.org/' + normDoi(s.doi) : s.url; const t = titelSatz(s.title);
        const kopf = a ? a + (/[.]$/.test(a) ? ' ' : '. ') : '';
        const edM = l => l.map(p => (p.given ? p.given + ' ' : '') + p.family).join(' and ');
        if (s.type === 'article-journal') {
          o.push(sg(kopf + '“' + t + (/[.?!]$/.test(t) ? '' : '.') + '” ')); if (s.container) o.push(sg(s.container, true)); const teile = []; if (s.volume) teile.push('vol. ' + s.volume); if (s.issue) teile.push('no. ' + s.issue); if (j) teile.push(j); if (s.pages) teile.push((zahlSeiten(s.pages) ? 'pp. ' : 'p. ') + seiten(s.pages));
          o.push(sg((s.container && teile.length ? ', ' : '') + teile.join(', ') + '.'));
        } else if (s.type === 'chapter' || s.type === 'paper-conference') {
          o.push(sg(kopf + '“' + t + (/[.?!]$/.test(t) ? '' : '.') + '” ')); if (s.container) { o.push(sg(s.container, true)); const tl = []; if (ed.length) tl.push('edited by ' + edM(ed)); if (s.publisher) tl.push(s.publisher); if (j) tl.push(j); if (s.pages) tl.push((zahlSeiten(s.pages) ? 'pp. ' : 'p. ') + seiten(s.pages)); o.push(sg(', ' + tl.join(', ') + '.')); }
        } else if (s.type === 'thesis') { o.push(sg(kopf)); o.push(sg(t + '.', true)); o.push(sg(' ' + (j ? j + '. ' : '') + (s.publisher ? s.publisher + ', ' : '') + 'PhD dissertation.')); }
        else { o.push(sg(kopf)); o.push(sg(t + '.', true)); const tl = []; if (s.edition) tl.push(s.edition + ' ed.'); if (s.publisher) tl.push(s.publisher); if (j) tl.push(j); if (tl.length) o.push(sg(' ' + tl.join(', ') + '.')); }
        if (url) o.push(sg(' ' + url + '.'));
        return o;
      }
    }
  };
  const STILE = Object.keys(STIL);

  function eintrag(stil, satz) { const st = STIL[stil] || STIL.apa; const fam = FAMILIE(satz.type); if (fam !== satz.type) satz = Object.assign({}, satz, { type: fam }); const seg = st.eintrag(satz).filter(x => x.t !== ''); return verbinde(seg); }
  function verbinde(seg) { const aus = []; for (const x of seg) { const l = aus[aus.length - 1]; if (l && l.i === x.i) l.t += x.t; else aus.push({ t: x.t, i: x.i }); } if (aus.length) aus[0].t = aus[0].t.replace(/^\s+/, ''); return aus.map(x => ({ t: x.t.replace(/\s{2,}/g, ' ').replace(/\.\.(?!\.)/g, '.').replace(/\s+([.,;:])/g, '$1'), i: x.i })); }
  const sortKey = s => { const p = personen(s.authors)[0]; return normTitel((p ? p.family + ' ' + p.given : '') + ' ' + (s.title || '').replace(/^(the|a|an|der|die|das|ein|eine)\s+/i, '')) + ' ' + (jahrVon(s.date) || '9999'); };
  function literatur(stil, saetze) {
    const l = saetze.slice().sort((a, b) => { const ka = sortKey(a), kb = sortKey(b); return ka < kb ? -1 : ka > kb ? 1 : 0; });
    return l.map(s => eintrag(stil, s));
  }
  const htmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const alsText = seg => seg.map(x => x.t).join('');
  const alsMarkdown = seg => seg.map(x => x.i && x.t.trim() ? x.t.replace(/^(\s*)(.*?)(\s*)$/, '$1*$2*$3') : x.t).join('');
  const alsHtml = seg => seg.map(x => { const t = htmlEsc(x.t).replace(/(https?:\/\/[^\s<]+?)([.,;]?)(\s|$)/g, '<a href="$1">$1</a>$2$3'); return x.i ? '<i>' + t + '</i>' : t; }).join('');
  function rtfEsc(s) { let o = ''; for (const c of String(s)) { const n = c.codePointAt(0); if (c === BS || c === '{' || c === '}') o += BS + c; else if (n > 126) o += BS + 'u' + (n > 32767 ? n - 65536 : n) + '?'; else o += c; } return o; }
  const alsRtf = seg => seg.map(x => x.i ? '{' + BS + 'i ' + rtfEsc(x.t) + '}' : rtfEsc(x.t)).join('');
  function literaturDatei(stil, saetze, format, titel) {
    const eintr = literatur(stil, saetze), kopf = (titel || 'References');
    if (format === 'html') return '<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>' + htmlEsc(kopf) + '</title><style>body{font:12pt/1.6 "Times New Roman",serif;max-width:42em;margin:2em auto;padding:0 1em}h1{font-size:14pt;text-align:center;font-weight:bold}p{margin:0 0 .6em;padding-left:2.5em;text-indent:-2.5em}</style></head><body>\n<h1>' + htmlEsc(kopf) + '</h1>\n' + eintr.map(e => '<p>' + alsHtml(e) + '</p>').join('\n') + '\n</body></html>\n';
    if (format === 'rtf') return '{' + BS + 'rtf1' + BS + 'ansi' + BS + 'ansicpg1252' + BS + 'deff0{' + BS + 'fonttbl{' + BS + 'f0 Times New Roman;}}' + BS + 'f0' + BS + 'fs24 ' + BS + 'pard' + BS + 'qc' + BS + 'b ' + rtfEsc(kopf) + BS + 'b0' + BS + 'par' + BS + 'pard' + BS + 'par\n' + eintr.map(e => BS + 'pard' + BS + 'fi-720' + BS + 'li720' + BS + 'sl360' + BS + 'slmult1 ' + alsRtf(e) + BS + 'par').join('\n') + '\n}';
    if (format === 'md') return '# ' + kopf + '\n\n' + eintr.map(e => alsMarkdown(e)).join('\n\n') + '\n';
    return kopf + '\n\n' + eintr.map(alsText).join('\n\n') + '\n';
  }

  // ── Dubletten ─────────────────────────────────────────────────────────────────────────────────────
  // Eingabe: [{ id, satz }]. Ausgabe: Gruppen [{ grund, ids[] }]. Grund: 'doi' | 'title' (identischer Titel) | 'fuzzy' (sehr ähnlicher Titel); mehrere mit + verbunden
  function dubletten(eintraege, ignoriert) {
    const ign = new Set(ignoriert || []); const gruppen = []; const parent = new Map(); const grund = new Map();
    const finde = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const vereine = (a, b, g) => { const ra = finde(a), rb = finde(b); if (ra === rb) return; if (ign.has(paarKey(a, b))) return; parent.set(ra, rb); if (!grund.has(rb)) grund.set(rb, new Set()); grund.get(rb).add(g); if (grund.has(ra)) for (const x of grund.get(ra)) grund.get(rb).add(x); };
    for (const e of eintraege) parent.set(e.id, e.id);
    const nachDoi = new Map(), nachTitel = new Map(), nachKurz = new Map();
    for (const e of eintraege) {
      const d = normDoi(e.satz.doi); if (d) { if (nachDoi.has(d)) vereine(e.id, nachDoi.get(d), 'doi'); else nachDoi.set(d, e.id); }
      const t = normTitel(e.satz.title); if (t.length < 12) continue; const j = +jahrVon(e.satz.date) || 0; const au = personen(e.satz.authors)[0]; const fam = au ? normTitel(au.family) : '';
      const k = t; const bucket = nachTitel.get(k) || []; for (const o of bucket) { if (Math.abs(o.j - j) <= 1 || !o.j || !j) { if (!fam || !o.fam || fam === o.fam) vereine(e.id, o.id, 'title'); } } bucket.push({ id: e.id, j, fam }); nachTitel.set(k, bucket);
      const kurz = t.slice(0, 24) + '|' + fam; const b2 = nachKurz.get(kurz) || [];
      for (const o of b2) { if ((Math.abs(o.j - j) <= 1 || !o.j || !j) && o.t !== t && aehnlich(o.t, t) >= 0.92) vereine(e.id, o.id, 'fuzzy'); } b2.push({ id: e.id, j, t }); nachKurz.set(kurz, b2);
    }
    const nachWurzel = new Map(); for (const e of eintraege) { const r = finde(e.id); if (!nachWurzel.has(r)) nachWurzel.set(r, []); nachWurzel.get(r).push(e.id); }
    for (const [r, ids] of nachWurzel) if (ids.length > 1) gruppen.push({ grund: [...(grund.get(r) || [])].sort().join('+') || 'title', ids });
    return gruppen;
  }
  const paarKey = (a, b) => a < b ? a + '||' + b : b + '||' + a;
  function aehnlich(a, b) { // Dice-Koeffizient auf Zeichen-Bigrammen
    if (a === b) return 1; if (a.length < 2 || b.length < 2) return 0; const m = new Map(); for (let i = 0; i < a.length - 1; i++) { const g = a.substr(i, 2); m.set(g, (m.get(g) || 0) + 1); }
    let treffer = 0; for (let i = 0; i < b.length - 1; i++) { const g = b.substr(i, 2); const n = m.get(g) || 0; if (n > 0) { m.set(g, n - 1); treffer++; } } return 2 * treffer / (a.length + b.length - 2);
  }

  // ── Archiv: ZIP ───────────────────────────────────────────────────────────────────────────────────
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  const utf8 = s => new TextEncoder().encode(s);
  function zipSchreiben(dateien) { // [{ name, daten: Uint8Array|string }]
    const teile = [], zentral = []; let pos = 0; const jetzt = new Date(); const zeit = (jetzt.getHours() << 11) | (jetzt.getMinutes() << 5) | (jetzt.getSeconds() >> 1), tag = ((Math.max(1980, jetzt.getFullYear()) - 1980) << 9) | ((jetzt.getMonth() + 1) << 5) | jetzt.getDate();
    for (const d of dateien) {
      const nm = utf8(d.name), b = typeof d.daten === 'string' ? utf8(d.daten) : d.daten, crc = crc32(b);
      const lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true); lh.setUint16(10, zeit, true); lh.setUint16(12, tag, true); lh.setUint32(14, crc, true); lh.setUint32(18, b.length, true); lh.setUint32(22, b.length, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
      teile.push(new Uint8Array(lh.buffer), nm, b);
      const ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, zeit, true); ch.setUint16(14, tag, true); ch.setUint32(16, crc, true); ch.setUint32(20, b.length, true); ch.setUint32(24, b.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, pos, true);
      zentral.push(new Uint8Array(ch.buffer), nm); pos += 30 + nm.length + b.length;
    }
    let zl = 0; for (const z of zentral) zl += z.length;
    const ende = new DataView(new ArrayBuffer(22)); ende.setUint32(0, 0x06054b50, true); ende.setUint16(8, dateien.length, true); ende.setUint16(10, dateien.length, true); ende.setUint32(12, zl, true); ende.setUint32(16, pos, true);
    const alle = teile.concat(zentral, [new Uint8Array(ende.buffer)]); let n = 0; for (const x of alle) n += x.length; const aus = new Uint8Array(n); let o = 0; for (const x of alle) { aus.set(x, o); o += x.length; } return aus;
  }
  async function inflate(b) { const s = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return new Uint8Array(await new Response(s).arrayBuffer()); }
  async function zipLesen(bytes) { // -> [{ name, daten() }]
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let e = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('Not a ZIP archive.');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const aus = [];
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('Damaged ZIP archive.');
      const methode = dv.getUint16(p + 10, true), gz = dv.getUint32(p + 20, true), ug = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl)); p += 46 + nl + el + cl;
      if (name.endsWith('/')) continue; if (ug > 60_000_000) throw new Error('A file in the archive is too large.');
      aus.push({ name, daten: async () => { const ln = dv.getUint16(lo + 26, true), le = dv.getUint16(lo + 28, true); const roh = bytes.subarray(lo + 30 + ln + le, lo + 30 + ln + le + gz); if (methode === 0) return roh.slice(); if (methode === 8) return await inflate(roh); throw new Error('Unsupported ZIP compression.'); } });
    }
    return aus;
  }

  // ── Base64 ────────────────────────────────────────────────────────────────────────────────────────
  function inB64(b) { let s = ''; const N = 0x8000; for (let i = 0; i < b.length; i += N) s += String.fromCharCode.apply(null, b.subarray(i, i + N)); return btoa(s); }
  function ausB64(t) { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  const dateiNameSicher = n => String(n || 'file').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120) || 'file';

  const api = { META, TYPEN, TYP_TAB, GRUPPEN, FAMILIE, DOC_VON_TYP, STILE, STIL, ausArtikel, datensatz, leer, typVon, personen, personText, aufPersonText, vorGegeben, initialen, normTitel, normDoi, jahrVon, lesen, bibLesen, risLesen, cslLesen, csvLesen, bibSchreiben, risSchreiben, cslSchreiben, csvSchreiben, eintrag, literatur, literaturDatei, alsText, alsHtml, alsMarkdown, dubletten, paarKey, aehnlich, zipSchreiben, zipLesen, crc32, inB64, ausB64, dateiNameSicher, entlatex, sauber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SLRLitKern = api;
})(typeof window !== 'undefined' ? window : globalThis);
