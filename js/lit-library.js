/**
 * SLR Harvester Web — Reference library for the Initial, Selected and Corpus lists.
 *
 * One layer on top of the existing lists; there is no second copy of the articles.
 * Library file   projects/<project>/slr_library.json (a file of its own; the
 *                search log and the annotations stay as they are)
 *                  items[id] = { meta: changed fields only, kw, coll, notes,
 *                                annots, files }
 *                  collections, merged (with backup, so it can be undone),
 *                  ignoreDup
 * Attachments    projects/<project>/slr_files/<id>.<n>.b64, base64 in pieces
 * Hooks          SLRData.loadProjectData also reads the library file;
 *                SLRData.getArticles lays the changed fields over the articles
 *                and hides merged duplicates
 * Needs the local folder. With Cloud Sync the library is not available.
 * Nothing leaves the browser except, on click, a Crossref request for a DOI.
 *
 * Global: window.SLRLit
 */
(function () {
  'use strict';
  if (window.SLRLit) return;
  const K = window.SLRLitKern; if (!K) return;
  const DE = (window.SLRLang ? SLRLang.de : false);
  const T = (de, en) => (DE ? de : en);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const app = () => window.SLRApp, st = () => (app() && app().state) || {};
  const jetzt = () => new Date().toISOString();
  const neueId = p => (p || 'x') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const MAX_DATEI = 20 * 1024 * 1024, STUECK = 1500000;
  const IC = {
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 11-8.6 8.6a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4L15 7"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/></svg>',
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'
  };
  const L = { K, DE, T, esc, IC, app, st, jetzt, neueId, MAX_DATEI };

  // ── Bibliothek im Speicher (hängt am projectData des geladenen Projekts) ─────────────────────────────
  const leereBib = () => ({ v: 1, items: {}, collections: [], merged: {}, ignoreDup: [] });
  const cloud = () => { try { return window.SLRData && SLRData.getBackend && SLRData.getBackend() === 'cloud'; } catch (_) { return false; } };
  const verfuegbar = () => !cloud() && !!(window.SLRDataLocal && SLRDataLocal.rootHandle);
  function bib() { const pd = st().projectData; if (!pd) return null; if (!pd.library) pd.library = leereBib(); return pd.library; }
  function item(id, anlegen) { const b = bib(); if (!b || !id) return null; let it = b.items[id]; if (!it && anlegen) it = b.items[id] = { meta: {}, kw: [], coll: [], notes: [], annots: [], files: [] }; if (it) { it.meta = it.meta || {}; it.kw = it.kw || []; it.coll = it.coll || []; it.notes = it.notes || []; it.annots = it.annots || []; it.files = it.files || []; } return it || null; }
  const leerItem = it => !(it.src && Object.keys(it.src).length) && !Object.keys(it.meta || {}).length && !(it.kw || []).length && !(it.coll || []).length && !(it.notes || []).length && !(it.annots || []).length && !(it.files || []).length;
  function bereinigt(b) { const o = { v: 1, items: {}, collections: b.collections || [], merged: b.merged || {}, ignoreDup: b.ignoreDup || [] }; for (const [k, it] of Object.entries(b.items || {})) if (!leerItem(it)) o.items[k] = it; return o; }

  // ── Dateien im Arbeitsordner ──────────────────────────────────────────────────────────────────────
  async function projDir(folder) {
    if (!verfuegbar()) throw new Error(T('Der Speicher ist nicht verfügbar (Cloud-Modus oder kein Arbeitsordner).', 'Storage is not available (cloud mode or no work folder).'));
    const root = SLRDataLocal.rootHandle; const pr = await root.getDirectoryHandle('projects'); return pr.getDirectoryHandle(folder);
  }
  async function lesenText(dir, name) { try { const fh = await dir.getFileHandle(name); const f = await fh.getFile(); return await f.text(); } catch (_) { return null; } }
  async function schreibenText(dir, name, text) { const fh = await dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(text); await w.close(); }
  let kette = Promise.resolve();
  // Schreibt die Bibliothek. Das Versprechen scheitert, wenn das Speichern scheitert (der Aufrufer zeigt es an und behält den Text); die Kette für weitere Schreibvorgänge bleibt davon unberührt.
  function speichern() {
    const folder = st().currentFolder, b = bib(); if (!b || !folder) return Promise.reject(new Error(T('Kein Projekt geöffnet.', 'No project is open.')));
    if (!verfuegbar()) return Promise.reject(new Error(T('Der Speicher ist nicht verfügbar (Cloud-Modus oder kein Arbeitsordner).', 'Storage is not available (cloud mode or no work folder).')));
    const json = JSON.stringify(bereinigt(b));
    const lauf = kette.then(async () => { const d = await projDir(folder); await schreibenText(d, 'slr_library.json', json); });
    kette = lauf.catch(e => { meldung(T('Die Bibliothek konnte nicht gespeichert werden: ', 'Could not save the library: ') + (e && e.message || e), true); });
    return lauf;
  }
  async function ladeBib(folder) {
    if (!verfuegbar()) return leereBib();
    try {
      const d = await projDir(folder); const t = await lesenText(d, 'slr_library.json'); if (!t) return leereBib();
      const j = JSON.parse(t); if (!j || typeof j !== 'object') return leereBib();
      return { v: 1, items: j.items && typeof j.items === 'object' ? j.items : {}, collections: Array.isArray(j.collections) ? j.collections : [], merged: j.merged && typeof j.merged === 'object' ? j.merged : {}, ignoreDup: Array.isArray(j.ignoreDup) ? j.ignoreDup : [] };
    } catch (_) { return leereBib(); }
  }
  function meldung(text, fehler) { try { app().showToast(text, !!fehler); } catch (_) { /* ignore */ } }

  // Anhänge: Base64-Stücke
  async function dateiSpeichern(artId, file, extra) {
    if (file.size > MAX_DATEI) throw new Error(T(`„${file.name}“ ist größer als ${MAX_DATEI / 1048576} MB.`, `“${file.name}” is larger than ${MAX_DATEI / 1048576} MB.`));
    const bytes = new Uint8Array(await file.arrayBuffer()); return dateiBytesSpeichern(artId, bytes, file.name, file.type, extra);
  }
  async function dateiBytesSpeichern(artId, bytes, name, typ, extra) {
    const it = item(artId, true); const crc = K.crc32(bytes);
    const gleich = it.files.find(f => f.crc === crc && f.size === bytes.length); if (gleich) return { doppelt: true, datei: gleich };
    const folder = st().currentFolder; const dir = await projDir(folder); const fdir = await dir.getDirectoryHandle('slr_files', { create: true });
    const id = neueId('f'); const b64 = K.inB64(bytes); let n = 0;
    for (let o = 0; o < b64.length || n === 0; o += STUECK, n++) await schreibenText(fdir, id + '.' + n + '.b64', b64.slice(o, o + STUECK));
    const typName = typ || (/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream');
    const f = Object.assign({ id, name: K.dateiNameSicher(name), size: bytes.length, type: typName, chunks: n, crc, added: jetzt() }, extra || {});
    it.files.push(f); { const art0 = artikel(artId); if (art0) litAktualisieren(art0, it); } await speichern(); return { datei: f };
  }
  async function dateiBytes(f) {
    const dir = await projDir(st().currentFolder); const fdir = await dir.getDirectoryHandle('slr_files'); let b64 = '';
    for (let i = 0; i < f.chunks; i++) { const t = await lesenText(fdir, f.id + '.' + i + '.b64'); if (t == null) throw new Error(T('Die Datei fehlt im Speicher: ', 'The file is missing from storage: ') + f.name); b64 += t; }
    return K.ausB64(b64);
  }
  async function dateiLoeschen(artId, fid) {
    const it = item(artId); if (!it) return; const f = it.files.find(x => x.id === fid); if (!f) return;
    try { const dir = await projDir(st().currentFolder); const fdir = await dir.getDirectoryHandle('slr_files'); for (let i = 0; i < f.chunks; i++) { try { await fdir.removeEntry(f.id + '.' + i + '.b64'); } catch (_) { /* schon weg */ } } } catch (_) { /* Ordner fehlt */ }
    it.files = it.files.filter(x => x.id !== fid); for (const a of it.annots) if (a.fid === fid) a.fid = ''; { const art0 = artikel(artId); if (art0) litAktualisieren(art0, it); } await speichern();      // Annotationen bleiben, nur ohne Dateibezug
  }

  // ── Einhängen in SLRData ──────────────────────────────────────────────────────────────────────────
  function urspruenglich(a) { const o = a._orig || {}; return Object.assign({}, a, { _lit: null }, { title: 'title' in o ? o.title : a.title, authors: 'authors' in o ? o.authors : a.authors, publicationName: 'publicationName' in o ? o.publicationName : a.publicationName, date: 'date' in o ? o.date : a.date, doi: 'doi' in o ? o.doi : a.doi, abstract: 'abstract' in o ? o.abstract : a.abstract, docType: 'docType' in o ? o.docType : a.docType }); }
  // Die geänderten Felder (it.meta) liegen über den Quellwerten. _orig hält die Quellwerte, damit sich eine Änderung auch an Ort und Stelle zurücknehmen lässt.
  const snap = a => ({ title: a.title, authors: a.authors, publicationName: a.publicationName, date: a.date, doi: a.doi, abstract: a.abstract, docType: a.docType, yearNum: a.yearNum });
  function litAktualisieren(a, it) {
    it = it || (bib() && bib().items[a._id]); if (!it) { a._lit = null; return; }
    a._lit = { meta: it.meta || {}, kw: it.kw || [], coll: it.coll || [], nf: (it.files || []).length, nn: (it.notes || []).length, na: (it.annots || []).length };
  }
  function metaAuf(a, m) {
    m = m || {}; if (!a._orig) { if (!Object.keys(m).length) return; a._orig = snap(a); } const o = a._orig;
    a.title = 'title' in m ? m.title : o.title; a.authors = 'authors' in m ? m.authors : o.authors; a.publicationName = 'container' in m ? m.container : o.publicationName;
    if ('date' in m) { a.date = m.date; a.yearNum = parseInt(String(m.date).slice(0, 4), 10) || 0; } else { a.date = o.date; if ('yearNum' in o) a.yearNum = o.yearNum; }
    a.doi = 'doi' in m ? m.doi : o.doi; a.abstract = 'abstract' in m ? m.abstract : o.abstract;
    a.docType = ('type' in m && K.DOC_VON_TYP[m.type] != null) ? K.DOC_VON_TYP[m.type] : o.docType;
  }
  function anwenden(list, pd) {
    const lib = pd && pd.library; if (!lib) return list;
    let out = list; const mg = lib.merged || {};
    if (Object.keys(mg).length) {
      const byId = new Map(list.map(a => [a._id, a])); const weg = new Set();
      for (const [sec, m] of Object.entries(mg)) {
        const s = byId.get(sec), p = byId.get(m && m.to); if (!s || !p || s === p) continue; weg.add(sec);
        p._aliases = p._aliases || []; if (!p._aliases.includes(sec)) p._aliases.push(sec); for (const al of (s._aliases || [])) if (!p._aliases.includes(al)) p._aliases.push(al);
        p.selected = !!(p.selected || s.selected); p.corpus = !!(p.corpus || s.corpus);
        if ((!p.tag || p.tag === 'None') && s.tag && s.tag !== 'None') { p.tag = s.tag; p.color = s.color; }
        if (!p.comment && s.comment) p.comment = s.comment; if (!p.abstract && s.abstract) p.abstract = s.abstract;
        p._runs = p._runs || []; for (const r of (s._runs || [])) if (!p._runs.includes(r)) p._runs.push(r);
      }
      if (weg.size) out = list.filter(a => !weg.has(a._id));
    }
    for (const a of out) {
      const it = lib.items[a._id]; if (!it) continue; litAktualisieren(a, it); metaAuf(a, it.meta || {});
    }
    return out;
  }
  function haken() {
    const D = window.SLRData; if (!D || D.__lit) return; D.__lit = 1;
    const lp = D.loadProjectData; D.loadProjectData = async function () { const pd = await lp.apply(this, arguments); try { pd.library = await ladeBib(arguments[0]); } catch (_) { pd.library = leereBib(); } return pd; };
    const ga = D.getArticles; D.getArticles = function (pd) { const l = ga.call(D, pd); try { return anwenden(l, pd); } catch (e) { console.warn('SLRLit', e); return l; } };
  }
  haken();

  // ── Metadaten ändern ──────────────────────────────────────────────────────────────────────────────
  function metaSetzen(artId, form, a) {
    const basis = K.ausArtikel(urspruenglich(a)); const it = item(artId, true); const neu = {};
    for (const k of K.META) { const v = String(form[k] == null ? '' : form[k]).trim(); if (v !== String(basis[k] || '')) neu[k] = v; }
    it.meta = neu; metaAuf(a, neu); litAktualisieren(a, it);     // am Artikel selbst, damit Liste, Auswahl und Export gleich den neuen Stand sehen
  }
  // Ein oder mehrere Felder einer Referenz ändern und sofort speichern (Bearbeiten in der Karte). Gibt das Versprechen des Speicherns zurück.
  function feldSetzen(artId, patch) {
    const a = artikel(artId); if (!a) return Promise.reject(new Error(T('Artikel nicht gefunden.', 'Article not found.')));
    const form = Object.assign({}, K.ausArtikel(a), patch); if ('doi' in patch) form.doi = K.normDoi(form.doi);
    metaSetzen(artId, form, a); return speichern();
  }
  const bibAbschreiben = () => { const b = bib(); return b ? b : null; };

  // ── Auffrischen der Liste ohne Verlust von Stellung und aufgeklappten Karten ──────────────────────
  function scroller(von) { let e = von || document.querySelector('.article-list'); while (e && e !== document.body) { const o = getComputedStyle(e).overflowY; if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 1) return e; e = e.parentElement; } return document.scrollingElement; }
  async function auffrischen(nurId) {
    if (nurId) { const a0 = artikel(nurId); if (a0) litAktualisieren(a0); }
    if (nurId && karteNeu(nurId)) { document.dispatchEvent(new CustomEvent('slrlit:aktualisiert')); return; }
    const a = app(), s = a.state; if (!s.projectData) return; s.articles = SLRData.getArticles(s.projectData);
    const offen = [...document.querySelectorAll('.article-item.expanded')].map(e => e.dataset.eid); const sc = document.querySelector('.article-list'); const top = sc ? sc.scrollTop : 0;
    a.navigate(s.view);
    requestAnimationFrame(() => { for (const id of offen) { const c = [...document.querySelectorAll('.article-item')].find(e => e.dataset.eid === id); if (c) c.classList.add('expanded'); } const n = document.querySelector('.article-list'); if (n) n.scrollTop = top; scrollhilfe(document); });
    document.dispatchEvent(new CustomEvent('slrlit:aktualisiert'));
  }
  // Eine einzelne Karte neu zeichnen (aufgeklappt bleibt aufgeklappt, Auswahl und Fokus bleiben), ohne die Liste zu erneuern.
  function karteNeu(id) {
    const alt = [...document.querySelectorAll('.article-list .article-item, .article-item:not([data-leiste])')].find(e => e.dataset.eid === id); const a = artikel(id); const V = window.SLRViews;
    if (!alt || !a || !V || !V.litKarteHTML) return false;
    const t = document.createElement('div'); t.innerHTML = V.litKarteHTML(a).trim(); const neu = t.firstElementChild; if (!neu) return false;
    for (const c of ['expanded', 'dsel-on', 'kbd-focus', 'lit-drop', 'lit-aktiv']) if (alt.classList.contains(c)) neu.classList.add(c); if (alt.hasAttribute('aria-current')) neu.setAttribute('aria-current', 'true');
    alt.replaceWith(neu); try { if (window.SLRAuswahl && SLRAuswahl.aktualisieren) SLRAuswahl.aktualisieren(); } catch (_) { /* ignore */ } scrollhilfe(neu); return true;
  }
  function artikel(id) { const s = st(); return (s.articles || []).find(a => a._id === id || a.eid === id) || null; }

  // ── Filter ────────────────────────────────────────────────────────────────────────────────────────
  // tags: eigene Tags (mehrere, ein Artikel muss alle tragen); kw ist der alte Einzelwert und bleibt als Alias auf den ersten Tag, damit älterer Code weiter funktioniert
  const FILT = { coll: '', tags: [], datei: false, notiz: false, get kw() { return this.tags[0] || ''; }, set kw(v) { this.tags = v ? [String(v)] : []; } }; let filterProjekt = null;
  const filterAktiv = () => !!(FILT.coll || FILT.tags.length || FILT.datei || FILT.notiz);
  function filter(list) {
    if (st().currentFolder !== filterProjekt) { filterProjekt = st().currentFolder; FILT.coll = ''; FILT.tags = []; FILT.datei = false; FILT.notiz = false; }
    if (!filterAktiv()) return list;
    const tg = FILT.tags.map(x => x.toLowerCase());
    return list.filter(a => { const l = a._lit;
      if (FILT.coll === '_none') { if (l && l.coll.length) return false; } else if (FILT.coll && (!l || !l.coll.includes(FILT.coll))) return false;
      if (tg.length && (!l || !tg.every(t => l.kw.some(x => x.toLowerCase() === t)))) return false;
      if (FILT.datei && !(l && l.nf)) return false;
      if (FILT.notiz && !((l && (l.nn || l.na)) || a.comment)) return false; return true; });
  }
  const sammlungName = id => { const b = bib(); const c = b && b.collections.find(x => x.id === id); return c ? c.name : id; };

  // ── Bausteine für die Karte ───────────────────────────────────────────────────────────────────────
  function knopf(a) {
    // Zähler = angehängte Dateien (Quellen). Er ist ein Merkmal oben rechts am Symbol und verschiebt es nicht; Notizen und Annotationen stehen im Dialog.
    const l = a._lit, n = l ? l.nf : 0; const t = (n ? T(`${n} angehängte Datei${n === 1 ? '' : 'en'} – Quellen und Dokumente verwalten`, `${n} attached file${n === 1 ? '' : 's'} – manage sources and documents`) : T('Quellen und Dokumente verwalten: Dateien, Notizen, Annotationen, Tags, Zitat', 'Manage sources and documents: files, notes, annotations, tags, citation'));
    return `<button type="button" class="badge badge-toggle ${n ? 'badge-lit' : 'badge-dim'}" data-action="lit-open" title="${esc(t)}" aria-label="${esc(t)}">${IC.clip}${n ? `<span class="lit-n" aria-hidden="true">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
  }
  function detail(a) {
    const it = item(a._id) || { files: [], notes: [], kw: [], coll: [], annots: [] };
    const dateien = it.files.map(f => `<button type="button" class="lit-chip lit-chip-file" data-action="lit-file" data-fid="${esc(f.id)}" title="${esc(f.name)}">${IC.clip}<span>${esc(f.name)}</span></button>`).join('');
    const kw = it.kw.map(k => `<button type="button" class="lit-chip" data-action="lit-kw" data-kw="${esc(k)}" title="${esc(T('Nach diesem Tag filtern', 'Filter by this tag'))}">${esc(k)}</button>`).join('');
    const co = it.coll.map(c => `<button type="button" class="lit-chip lit-chip-coll" data-action="lit-coll" data-coll="${esc(c)}" title="${esc(T('Nach dieser Sammlung filtern', 'Filter by this collection'))}">${IC.folder}<span>${esc(sammlungName(c))}</span></button>`).join('');
    const notizen = it.notes.length ? `<div class="lit-notes lit-box" data-lit-box>${it.notes.map(n => `<div class="lit-note"><div class="lit-note-text">${esc(n.text)}</div><div class="lit-note-t">${esc((n.u || n.t || '').slice(0, 10))}</div></div>`).join('')}</div>` : '';
    const ann = it.annots.length ? `<span class="lit-chip lit-chip-plain" title="${esc(T('Annotationen', 'Annotations'))}">${IC.note}<span>${it.annots.length} ${esc(T('Annotationen', it.annots.length === 1 ? 'annotation' : 'annotations'))}</span></span>` : '';
    return `<div class="article-detail-block lit-block">
      <div class="article-detail-head article-detail-head-inline"><span class="article-detail-title">${esc(T('Literatur', 'Library'))}</span>
        <button type="button" class="article-affiliations-toggle lit-manage" data-action="lit-open" aria-label="${esc(T('Literatur verwalten', 'Manage reference'))}">${esc(T('Verwalten …', 'Manage …'))}</button></div>
      ${dateien || kw || co || ann ? `<div class="lit-chips">${dateien}${ann}${co}${kw}</div>` : `<div class="lit-leer">${esc(T('Noch keine Dateien, Tags oder Sammlungen.', 'No files, tags or collections yet.'))}</div>`}
      ${notizen}</div>`;
  }

  // ── Popup-Menü ────────────────────────────────────────────────────────────────────────────────────
  function popup(anker, items, klasse) {
    document.querySelectorAll('.lit-pop').forEach(e => e.remove());
    const p = document.createElement('div'); p.className = 'toolbar-popup-menu lit-pop ' + (klasse || ''); p.setAttribute('role', 'menu');
    p.innerHTML = items.map((x, i) => x.trenner ? '<div class="lit-pop-sep" role="separator"></div>' : `<button type="button" role="menuitem" class="toolbar-popup-item${x.an ? ' lit-pop-an' : ''}" data-i="${i}"${x.aus ? ' disabled' : ''}><span>${esc(x.text)}</span>${x.an ? '<span aria-hidden="true">✓</span>' : ''}</button>`).join('');
    document.body.appendChild(p); const r = anker.getBoundingClientRect();
    p.style.position = 'fixed'; p.style.zIndex = 1400; const w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px'; p.style.top = (r.bottom + h + 12 > innerHeight && r.top > h + 12 ? Math.max(8, r.top - h - 6) : Math.min(r.bottom + 6, Math.max(8, innerHeight - h - 8))) + 'px';
    p.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b || b.disabled) return; p.remove(); const x = items[+b.dataset.i]; if (x && x.tun) x.tun(); });
    const zu = e => { if (!p.contains(e.target)) { p.remove(); document.removeEventListener('click', zu, true); document.removeEventListener('keydown', esc2, true); } };
    const esc2 = e => { if (e.key === 'Escape') { p.remove(); document.removeEventListener('click', zu, true); document.removeEventListener('keydown', esc2, true); } };
    setTimeout(() => { document.addEventListener('click', zu, true); document.addEventListener('keydown', esc2, true); }, 0);
    const erst = p.querySelector('button:not([disabled])'); if (erst) erst.focus();
    return p;
  }
  L.popup = popup;

  // ── Werkzeugleiste der Listen ─────────────────────────────────────────────────────────────────────
  let LISTE = { list: [], modus: 'articles' };
  function menue(anker) {
    const b = bib(); const items = [
      { text: T('Nach Sammlung filtern …', 'Filter by collection …'), tun: () => L.filterDialog && L.filterDialog() },
      { text: T('Nur mit Volltext', 'Only with full text'), an: FILT.datei, tun: () => { FILT.datei = !FILT.datei; neuZeichnen(); } },
      { text: T('Nur mit Notizen oder Annotationen', 'Only with notes or annotations'), an: FILT.notiz, tun: () => { FILT.notiz = !FILT.notiz; neuZeichnen(); } },
      { text: T('Bibliotheksfilter zurücksetzen', 'Clear library filters'), aus: !filterAktiv(), tun: () => { FILT.coll = ''; FILT.tags = []; FILT.datei = false; FILT.notiz = false; neuZeichnen(); } },
      { trenner: 1 },
      { text: T('Sammlungen verwalten …', 'Manage collections …'), tun: () => L.sammlungenDialog && L.sammlungenDialog() },
      { text: T('Tags verwalten …', 'Manage tags …'), tun: () => L.tagsDialog && L.tagsDialog() },
      { text: T('Dubletten suchen …', 'Find duplicates …'), tun: () => L.dublettenDialog && L.dublettenDialog() },
      { text: T('Daten prüfen und mit Crossref abgleichen …', 'Check data and compare with Crossref …'), tun: () => L.qualitaetDialog && L.qualitaetDialog({ liste: LISTE.list }) },
      { trenner: 1 },
      { text: T('Importieren (BibTeX, RIS, CSV, CSL-JSON, ZIP, PDF) …', 'Import (BibTeX, RIS, CSV, CSL-JSON, ZIP, PDF) …'), tun: () => L.importDialog && L.importDialog() },
      { text: T('Exportieren und Literaturverzeichnis …', 'Export and bibliography …'), tun: () => L.exportDialog && L.exportDialog({ liste: LISTE.list, name: LISTE.modus }) }
    ]; if (!b) return; popup(anker, items);
  }
  function neuZeichnen() { const a = app(), s = a.state; a.navigate(s.view); }
  function inLeiste(container, filtered, modus) {
    if (!container || !container.querySelector) return; LISTE = { list: filtered || [], modus: modus || 'articles' };
    const ex = container.querySelector('#export-list-btn');
    if (ex && !container.querySelector('#lit-menu-btn')) ex.insertAdjacentHTML('afterend', `<button class="articles-action-btn" id="lit-menu-btn" type="button" title="${esc(T('Bibliothek: Filter, Sammlungen, Import, Export, Dubletten', 'Library: filters, collections, import, export, duplicates'))}" aria-haspopup="menu">${IC.book}<span class="btn-label"> ${esc(T('Bibliothek', 'Library'))}</span></button>`);
    container.querySelectorAll('.lit-filterzeile').forEach(e => e.remove());
    if (filterAktiv()) {
      const chips = [];
      if (FILT.coll) chips.push(['coll', FILT.coll === '_none' ? T('Ohne Sammlung', 'No collection') : T('Sammlung: ', 'Collection: ') + sammlungName(FILT.coll)]);
      for (const t of FILT.tags) chips.push(['tag:' + t, '#' + t]); if (FILT.datei) chips.push(['datei', T('Mit Volltext', 'With full text')]); if (FILT.notiz) chips.push(['notiz', T('Mit Notizen', 'With notes')]);
      const z = document.createElement('div'); z.className = 'lit-filterzeile'; z.innerHTML = `<span class="lit-fz-l">${esc(T('Bibliotheksfilter', 'Library filters'))}</span>` + chips.map(c => `<button type="button" class="lit-chip lit-chip-aktiv" data-lit-fz="${c[0]}" title="${esc(T('Entfernen', 'Remove'))}"><span>${esc(c[1])}</span>${IC.close}</button>`).join('') + `<button type="button" class="lit-fz-alle" data-lit-fz="alle">${esc(T('Alle entfernen', 'Clear all'))}</button>`;
      const liste = container.querySelector('.article-list'); if (liste) liste.parentNode.insertBefore(z, liste);
    }
    scrollhilfe(container);
  }
  function einhaengen() {
    const A = window.SLRAuswahl; if (!A || A.__lit) return !!A; A.__lit = 1;
    const o = A.liste; A.liste = function (c, f, n) { o.apply(this, arguments); try { inLeiste(c, f, n); } catch (e) { console.warn('SLRLit', e); } try { if (window.SLRNav) window.SLRNav.einhaengen(c); } catch (e) { console.warn('SLRNav', e); } }; return true;
  }
  if (!einhaengen()) { let n = 0; const t = setInterval(() => { if (einhaengen() || ++n > 40) clearInterval(t); }, 250); }

  // Mehrfachauswahl-Leiste (selection.js) um die Bibliotheksaktionen ergänzen
  function leisteErgaenzen() {
    const akt = document.getElementById('dsel-akt'); if (!akt || akt.querySelector('[data-lit-bar]')) return;
    akt.insertAdjacentHTML('afterbegin', `<button type="button" class="btn-secondary" data-lit-bar="menu" aria-haspopup="menu">${esc(T('Bibliothek', 'Library'))} ▾</button>`);
  }
  setInterval(leisteErgaenzen, 700);
  function ausgewaehlt() { const m = new Map((st().articles || []).map(a => [a._id, a])); const aus = []; for (const k of (window.SLRAuswahl ? SLRAuswahl.auswahl() : [])) { const a = m.get(k) || (st().articles || []).find(x => x.eid === k); if (a) aus.push(a); } return aus; }
  function leistenMenue(anker) {
    const gew = ausgewaehlt(); if (!gew.length) return;
    popup(anker, [
      { text: T('Tag hinzufügen …', 'Add tag …'), tun: () => L.stapelDialog && L.stapelDialog('kw', gew) },
      { text: T('Tag entfernen …', 'Remove tag …'), tun: () => L.stapelDialog && L.stapelDialog('kw-weg', gew) },
      { text: T('Zu Sammlung hinzufügen …', 'Add to collection …'), tun: () => L.stapelDialog && L.stapelDialog('coll', gew) },
      { text: T('Aus Sammlung entfernen …', 'Remove from collection …'), tun: () => L.stapelDialog && L.stapelDialog('coll-weg', gew) },
      { trenner: 1 },
      { text: T('Zusammenführen (Dubletten) …', 'Merge (duplicates) …'), aus: gew.length < 2, tun: () => L.dublettenDialog && L.dublettenDialog({ vorgabe: gew }) },
      { trenner: 1 },
      { text: T('Auswahl exportieren und zitieren …', 'Export and cite selection …'), tun: () => L.exportDialog && L.exportDialog({ liste: gew, name: 'selection' }) }
    ]);
  }

  // ── Scrollen in der Karte ─────────────────────────────────────────────────────────────────────────
  // Abstract, Notiz und Bibliotheksnotizen haben eine Höchsthöhe und scrollen für sich. Am Anfang oder Ende läuft die Liste sofort weiter
  // (overscroll-behavior: auto, dazu ein Weiterreichen des Mausrads ohne Wartezeit); der Knopf „Alles zeigen“ hebt die Höchsthöhe auf.
  function scrollhilfe(wurzel) {
    for (const b of (wurzel || document).querySelectorAll('.article-detail .article-abstract:not(.no-abstract), .article-detail .article-comment, .article-detail [data-lit-box]')) {
      if (!b.hasAttribute('data-lit-box')) b.setAttribute('data-lit-box', '');
      const mehr = b.scrollHeight > b.clientHeight + 2 || b.classList.contains('lit-offen'); b.classList.toggle('lit-scrollt', mehr);
      if (mehr) { if (!b.hasAttribute('tabindex')) b.tabIndex = 0; b.setAttribute('role', 'region'); if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', b.classList.contains('article-abstract') ? 'Abstract' : b.classList.contains('article-comment') ? T('Notiz', 'Note') : T('Notizen', 'Notes')); }
      let k = b.nextElementSibling && b.nextElementSibling.classList.contains('lit-expand') ? b.nextElementSibling : null;
      if (mehr && !k) { b.insertAdjacentHTML('afterend', `<button type="button" class="lit-expand" data-lit-expand aria-expanded="${b.classList.contains('lit-offen')}">${esc(b.classList.contains('lit-offen') ? T('Weniger', 'Show less') : T('Alles zeigen', 'Show all'))}</button>`); }
      else if (!mehr && k) k.remove();
      hinweis(b);
    }
  }
  function hinweis(b) { const oben = b.scrollTop > 2, unten = b.scrollTop + b.clientHeight < b.scrollHeight - 2; b.classList.toggle('lit-mehr-oben', oben && !b.classList.contains('lit-offen')); b.classList.toggle('lit-mehr-unten', unten && !b.classList.contains('lit-offen')); }
  document.addEventListener('scroll', e => { const b = e.target; if (b && b.matches && b.matches('[data-lit-box]')) hinweis(b); }, true);
  document.addEventListener('wheel', e => {
    const b = e.target.closest && e.target.closest('[data-lit-box]'); if (!b || b.classList.contains('lit-offen') || e.ctrlKey || b.scrollHeight <= b.clientHeight + 1) return;
    const hoch = e.deltaY < 0, oben = b.scrollTop <= 0, unten = b.scrollTop + b.clientHeight >= b.scrollHeight - 1;
    if ((hoch && oben) || (!hoch && unten)) { const sc = scroller(b.parentElement); if (sc && sc !== b) { const f = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? sc.clientHeight : 1; sc.scrollTop += e.deltaY * f; e.preventDefault(); } }
  }, { passive: false });
  let rT = 0; const spaeter = () => { clearTimeout(rT); rT = setTimeout(() => scrollhilfe(document), 120); };
  addEventListener('resize', spaeter);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.article-item')) setTimeout(spaeter, 30); }, true);
  // Neue Karten und aufgeklappte Karten (Klasse "expanded"); Klassenwechsel der Scroll-Kästen selbst lösen nichts aus (sonst würde die Hilfe sich endlos selbst anstoßen)
  try { new MutationObserver(muts => { if (muts.some(m => m.type === 'childList' ? !(m.target.closest && m.target.closest('.lit-expand')) : !(m.target.hasAttribute && m.target.hasAttribute('data-lit-box')))) spaeter(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); } catch (_) { /* ignore */ }

  // ── Klicks ────────────────────────────────────────────────────────────────────────────────────────
  document.addEventListener('click', e => {
    const t = e.target; if (!t || !t.closest) return;
    const ex = t.closest('[data-lit-expand]'); if (ex) { e.stopImmediatePropagation(); e.preventDefault(); const b = ex.previousElementSibling; if (b) { const offen = b.classList.toggle('lit-offen'); ex.textContent = offen ? T('Weniger', 'Show less') : T('Alles zeigen', 'Show all'); ex.setAttribute('aria-expanded', String(offen)); hinweis(b); } return; }
    const fz = t.closest('[data-lit-fz]'); if (fz) { e.stopImmediatePropagation(); const k = fz.dataset.litFz; if (k === 'alle') { FILT.coll = ''; FILT.tags = []; FILT.datei = false; FILT.notiz = false; } else if (k === 'coll') FILT.coll = ''; else if (k.startsWith('tag:')) FILT.tags = FILT.tags.filter(x => x !== k.slice(4)); else if (k === 'kw') FILT.kw = ''; else if (k === 'datei') FILT.datei = false; else if (k === 'notiz') FILT.notiz = false; neuZeichnen(); return; }
    const mb = t.closest('#lit-menu-btn'); if (mb) { e.stopImmediatePropagation(); e.preventDefault(); menue(mb); return; }
    const lb = t.closest('[data-lit-bar]'); if (lb) { e.stopImmediatePropagation(); e.preventDefault(); leistenMenue(lb); return; }
    const ac = t.closest('[data-action^="lit-"]'); if (!ac) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const karte = ac.closest('.article-item'); const id = karte ? karte.dataset.eid : ''; const a = artikel(id); const act = ac.dataset.action;
    if (act === 'lit-kw') { const t = ac.dataset.kw || ''; if (t && !FILT.tags.includes(t)) FILT.tags = FILT.tags.concat(t); neuZeichnen(); return; }
    if (act === 'lit-coll') { FILT.coll = ac.dataset.coll || ''; neuZeichnen(); return; }
    if (!a) return;
    if (act === 'lit-open') { if (L.verwalten) L.verwalten(a._id, a._lit && a._lit.nf ? 'files' : undefined); return; }
    if (act === 'lit-file') { if (L.dateiOeffnen) L.dateiOeffnen(a._id, ac.dataset.fid); return; }
  }, true);

  // Dateien auf eine Karte ziehen
  let dragKarte = null;
  const hatDatei = e => e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  document.addEventListener('dragover', e => { if (!hatDatei(e)) return; const k = e.target.closest && e.target.closest('.article-item'); if (!k) return; e.preventDefault(); if (dragKarte !== k) { if (dragKarte) dragKarte.classList.remove('lit-drop'); dragKarte = k; k.classList.add('lit-drop'); } }, true);
  document.addEventListener('dragleave', e => { if (dragKarte && !dragKarte.contains(e.relatedTarget)) { dragKarte.classList.remove('lit-drop'); dragKarte = null; } }, true);
  document.addEventListener('drop', e => {
    if (!hatDatei(e)) return; const k = e.target.closest && e.target.closest('.article-item'); if (dragKarte) dragKarte.classList.remove('lit-drop'); dragKarte = null; if (!k) return;
    e.preventDefault(); e.stopImmediatePropagation(); const a = artikel(k.dataset.eid); if (a && L.dateienAnhaengen) L.dateienAnhaengen(a._id, [...e.dataTransfer.files]);
  }, true);

  // ── Exportmenü (views.js openExportMenu) ──────────────────────────────────────────────────────────
  function exportItems(articles, scopeLabel) {
    return [{ icon: IC.book, label: T('Mehr Formate und Literaturverzeichnis (APA 7, Chicago, Harvard, MLA) …', 'More formats and bibliography (APA 7, Chicago, Harvard, MLA) …'), onClick: () => L.exportDialog && L.exportDialog({ liste: articles, name: scopeLabel }) },
      { icon: IC.book, label: T('Importieren (auch Volltexte) …', 'Import (including full texts) …'), onClick: () => L.importDialog && L.importDialog() }];
  }

  Object.assign(L, { feldSetzen, karteNeu, metaAuf, litAktualisieren, snap, verfuegbar, cloud, bib, item, leerItem, speichern, projDir, lesenText, schreibenText, dateiSpeichern, dateiBytesSpeichern, dateiBytes, dateiLoeschen, metaSetzen, urspruenglich, auffrischen, artikel, ausgewaehlt, meldung, FILT, filterAktiv, neuZeichnen, sammlungName, scroller, leereBib, bibAbschreiben });
  window.SLRLit = Object.assign(L, { knopf, detail, filter, exportItems, scrollhilfe });
})();
