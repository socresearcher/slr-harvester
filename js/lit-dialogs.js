/**
 * SLR Harvester Web — Dialogs of the reference library (companion of lit-library.js, lit-core.js):
 * manage a record, attach files, import (BibTeX, RIS, CSV, CSL-JSON, ZIP, PDF),
 * export (data formats and finished bibliographies, optionally with full texts as
 * ZIP), duplicates, collections, filters and batch edits.
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L) return; const { K, T, esc, IC, app, st } = L;
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
  const datum = s => String(s || '').slice(0, 10);
  const $ = (el, s) => el.querySelector(s);
  const FELD_NAMEN = { title: T('Titel', 'Title'), authors: T('Autor:innen', 'Authors'), editors: T('Herausgeber:innen', 'Editors'), container: T('Zeitschrift / Sammelwerk / Reihe', 'Journal / book / series'), date: T('Datum (JJJJ oder JJJJ-MM-TT)', 'Date (YYYY or YYYY-MM-DD)'), volume: T('Band', 'Volume'), issue: T('Heft', 'Issue'), pages: T('Seiten', 'Pages'), publisher: T('Verlag / Institution', 'Publisher / institution'), place: T('Ort', 'Place'), edition: T('Auflage', 'Edition'), doi: 'DOI', url: 'URL', isbn: 'ISBN', issn: 'ISSN', language: T('Sprache', 'Language'), abstract: 'Abstract' };
  const FARBEN = { yellow: '#f5d142', green: '#5ec27a', blue: '#5aa7f0', pink: '#ee7fb0', orange: '#f29b4b' };
  const FARB_NAMEN = { yellow: T('Gelb', 'Yellow'), green: T('Grün', 'Green'), blue: T('Blau', 'Blue'), pink: T('Rosa', 'Pink'), orange: T('Orange', 'Orange') };
  const STIL_NAMEN = { apa: 'APA 7', chicago: 'Chicago (author-date)', harvard: 'Harvard', mla: 'MLA 9' };

  // ── Dialog-Gerüst ─────────────────────────────────────────────────────────────────────────────────
  let zaehler = 0;
  function modal(titel, klasse) {
    const n = ++zaehler, vorher = document.activeElement; const ov = document.createElement('div'); ov.className = 'modal-overlay confirm-dialog-overlay dx-overlay lit-overlay';
    ov.innerHTML = `<div class="modal dx-modal lit-modal ${klasse || ''}" role="dialog" aria-modal="true" aria-labelledby="lit-t${n}"><div class="modal-header lit-kopf"><h3 id="lit-t${n}"></h3><button type="button" class="lit-x" data-lit-zu aria-label="${esc(T('Schließen', 'Close'))}">${IC.close}</button></div><div class="modal-body lit-body"></div><div class="lit-fuss" hidden></div></div>`;
    document.body.appendChild(ov);
    const m = { ov, el: ov.firstChild, body: $(ov, '.lit-body'), fuss: $(ov, '.lit-fuss'), titel: t => { $(ov, 'h3').textContent = t; }, zu() { const f = this.beiZu; document.removeEventListener('keydown', taste, true); ov.remove(); if (vorher && vorher.focus && document.contains(vorher)) { try { vorher.focus(); } catch (_) { /* ignore */ } } if (f) f(); }, beiZu: null };
    const taste = e => { if (e.key === 'Escape' && ov === [...document.querySelectorAll('.lit-overlay')].pop() && !document.querySelector('.lit-pop')) { e.stopPropagation(); m.zu(); } };
    document.addEventListener('keydown', taste, true); m.titel(titel);
    ov.addEventListener('click', e => { if (e.target.closest('[data-lit-zu]')) m.zu(); });
    setTimeout(() => { const f = m.body.querySelector('input,textarea,select,button'); if (f) f.focus(); }, 30);
    return m;
  }
  // Hat attr schon ein type (type="submit"), darf kein zweites davorstehen: der Browser behielte das erste, und der Knopf löste nie ein Absenden aus.
  const knopf = (txt, art, attr) => `<button ${/(^|\s)type=/.test(attr || '') ? '' : 'type="button" '}class="${art || 'btn-secondary'}" ${attr || ''}>${txt}</button>`;
  function ladeAnzeige(m, text) { m.body.innerHTML = `<div class="lit-laden" role="status">${esc(text)}</div>`; }
  function herunterladen(daten, name, mime) { const blob = daten instanceof Blob ? daten : new Blob([daten], { type: mime || 'application/octet-stream' }); const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  async function kopieren(html, text) {
    try { if (html && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); return true; } await navigator.clipboard.writeText(text); return true; }
    catch (_) { try { const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch (e) { return false; } }
  }
  const dateiname = (scope, ext) => 'slr-' + (String(scope || 'references').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'references') + '-' + new Date().toISOString().slice(0, 10) + '.' + ext;

  // ── Dateien ansehen, anhängen ─────────────────────────────────────────────────────────────────────
  async function dateiOeffnen(artId, fid, modus) {
    const it = L.item(artId); const f = it && it.files.find(x => x.id === fid); if (!f) return;
    if (!modus) { const gross = /^(application\/pdf|image\/|text\/)/.test(f.type); modus = gross ? 'ansicht' : 'laden'; }
    try {
      const bytes = await L.dateiBytes(f); const blob = new Blob([bytes], { type: f.type || 'application/octet-stream' });
      if (modus === 'laden') { herunterladen(blob, f.name); return; }
      const url = URL.createObjectURL(blob);
      if (modus === 'tab') { const w = window.open(url, '_blank'); if (!w) herunterladen(blob, f.name); setTimeout(() => URL.revokeObjectURL(url), 60000); return; }
      const m = modal(f.name, 'lit-ansicht'); m.body.classList.add('lit-ansicht-koerper');
      let inhalt; if (f.type === 'application/pdf') inhalt = `<iframe class="lit-pdf" src="${url}" title="${esc(f.name)}"></iframe>`;
      else if (/^image\//.test(f.type)) inhalt = `<div class="lit-bild"><img src="${url}" alt="${esc(f.name)}"></div>`;
      else { const t = new TextDecoder().decode(bytes.subarray(0, 300000)); inhalt = `<pre class="lit-text">${esc(t)}</pre>`; }
      m.body.innerHTML = `<div class="lit-ansicht-leiste">${knopf(esc(T('In neuem Tab öffnen', 'Open in new tab')), 'btn-secondary', 'data-a="tab"')}${knopf(esc(T('Herunterladen', 'Download')), 'btn-secondary', 'data-a="laden"')}<span class="lit-meta">${esc(kb(f.size))}</span></div>${inhalt}`;
      m.body.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'laden') herunterladen(blob, f.name); else { const w = window.open(url, '_blank'); if (!w) herunterladen(blob, f.name); } });
      m.beiZu = () => URL.revokeObjectURL(url);
    } catch (e) { L.meldung(T('Die Datei konnte nicht geöffnet werden: ', 'Could not open the file: ') + (e && e.message || e), true); }
  }
  async function dateienAnhaengen(artId, files, still) {
    if (!files || !files.length) return { n: 0 };
    if (!L.verfuegbar()) { L.meldung(T('Anhänge brauchen einen lokalen Ordner (nicht Cloud Sync).', 'Attachments need a local folder (not Cloud Sync).'), true); return { n: 0 }; }
    let n = 0, dopp = 0; const fehler = [];
    for (const f of files) {
      try { if (!app().showFetchProgress) { /* ohne Fortschrittsleiste */ } const r = await L.dateiSpeichern(artId, f); if (r.doppelt) dopp++; else n++; }
      catch (e) { fehler.push(e && e.message || String(e)); }
    }
    if (!still) {
      if (n) L.meldung(T(`${n} Datei${n === 1 ? '' : 'en'} angehängt.`, `${n} file${n === 1 ? '' : 's'} attached.`));
      if (dopp) L.meldung(T(`${dopp} Datei${dopp === 1 ? ' war' : 'en waren'} schon angehängt.`, `${dopp} file${dopp === 1 ? ' was' : 's were'} already attached.`));
      for (const f of fehler) L.meldung(f, true);
    }
    if (still !== 'karte') await L.auffrischen(artId); return { n, dopp, fehler };
  }

  // ── Crossref ──────────────────────────────────────────────────────────────────────────────────────
  // Crossref: L.crossref (lit-data.js) liefert den Satz; es gibt nur diese eine Abbildung der Crossref-Felder.

  // ── Verwalten ─────────────────────────────────────────────────────────────────────────────────────
  function verwalten(id, tab) {
    const a0 = L.artikel(id); if (!a0) return;
    if (!L.verfuegbar()) { L.meldung(T('Die Literaturverwaltung braucht einen lokalen Ordner (nicht Cloud Sync).', 'Reference management needs a local folder (not Cloud Sync).'), true); return; }
    const m = modal(a0.title || '', 'lit-verwalten'); const S = { id: a0._id, tab: tab || 'details', annFilter: '', annEdit: null, noteEdit: null }; m.el.dataset.artikel = S.id;
    const TABS = [['details', T('Details', 'Details')], ['files', T('Dateien', 'Files')], ['notes', T('Notizen', 'Notes')], ['organize', T('Ordnen', 'Organize')], ['cite', T('Zitieren', 'Cite')]];
    const art = () => L.artikel(S.id);
    function zeichne() {
      const a = art(); if (!a) { m.zu(); return; } m.titel(a.title || T('(ohne Titel)', '(untitled)')); const it = L.item(S.id) || { files: [], notes: [], annots: [], kw: [], coll: [] };
      const zaehl = { files: it.files.length, notes: it.notes.length + it.annots.length + (a.comment ? 1 : 0), organize: it.kw.length + it.coll.length };
      const kopf = `<div class="lit-tabs" role="tablist">${TABS.map(([k, n]) => `<button type="button" role="tab" class="lit-tab" data-tab="${k}" aria-selected="${S.tab === k}" tabindex="${S.tab === k ? 0 : -1}">${esc(n)}${zaehl[k] ? `<span class="lit-tab-n">${zaehl[k]}</span>` : ''}</button>`).join('')}</div>`;
      const panel = { details: tabDetails, files: tabFiles, notes: tabNotes, organize: tabOrganize, cite: tabCite }[S.tab](a, it);
      m.body.innerHTML = kopf + `<div class="lit-panel" role="tabpanel">${panel}</div>`;
      if (S.tab === 'cite') setTimeout(() => {}, 0);
    }
    // Details
    function tabDetails(a) {
      const cur = K.ausArtikel(a), orig = K.ausArtikel(L.urspruenglich(a)); const geaendert = k => String(cur[k] || '') !== String(orig[k] || '');
      const f = (k, art2) => { const g = geaendert(k); const lbl = `<label class="lit-f${g ? ' lit-geaendert' : ''}${k === 'abstract' || k === 'title' || k === 'authors' ? ' lit-f-breit' : ''}"><span>${esc(FELD_NAMEN[k])}${g ? ` <em title="${esc(T('Weicht von der Quelle ab', 'Differs from the source'))}">●</em>` : ''}</span>`;
        if (art2 === 'area') return lbl + `<textarea class="form-input" data-f="${k}" rows="${k === 'abstract' ? 6 : 2}">${esc(cur[k])}</textarea></label>`; return lbl + `<input class="form-input" data-f="${k}" value="${esc(cur[k])}" ${k === 'authors' ? 'placeholder="Family, G.; Family2, G2."' : ''}></label>`; };
      const mod = Object.keys((a._lit && a._lit.meta) || {}).length;
      return `<form class="lit-form" data-form="meta" autocomplete="off"><label class="lit-f"><span>${esc(T('Typ', 'Type'))}</span><select class="filter-select" data-f="type">${L.typOptionen(cur.type)}</select></label>
        ${f('title', 'area')}${f('authors', 'area')}${['editors', 'container', 'date', 'volume', 'issue', 'pages', 'publisher', 'place', 'edition', 'doi', 'url', 'isbn', 'issn', 'language'].map(k => f(k)).join('')}${f('abstract', 'area')}
        <p class="lit-hinweis lit-f-breit">${esc(T('Personen mit Semikolon trennen („Familie, V.; Familie2, V2.“). Körperschaften in geschweifte Klammern. Änderungen werden in der Bibliothek gespeichert; die Treffer im Suchprotokoll bleiben unverändert und lassen sich jederzeit wiederherstellen.', 'Separate people with semicolons (“Family, G.; Family2, G2.”). Put organisations in curly braces. Changes are stored in the library; the hits in the search log stay unchanged and can always be restored.'))}</p>
        <div class="lit-knoepfe lit-f-breit">${knopf(esc(T('Speichern', 'Save')), 'btn-primary', 'type="submit"')}${knopf(esc(T('Aus Crossref ergänzen', 'Complete from Crossref')), 'btn-secondary', 'data-do="crossref"')}${knopf(esc(T('Auf Quellwerte zurücksetzen', 'Reset to source values')), 'btn-secondary', `data-do="meta-reset"${mod ? '' : ' disabled'}`)}<span class="lit-status" role="status" id="lit-st"></span></div></form>`;
    }
    // Dateien
    function tabFiles(a, it) {
      const zeilen = it.files.map(f => { const ansehen = /^(application\/pdf|image\/|text\/)/.test(f.type);
        return `<li class="lit-datei" data-fid="${esc(f.id)}"><span class="lit-datei-i">${IC.clip}</span><span class="lit-datei-n"><b title="${esc(f.name)}">${esc(f.name)}</b><small>${esc(kb(f.size))} · ${esc(datum(f.added))}${f.type === 'application/pdf' ? ' · PDF' : ''}</small></span>
        <span class="lit-datei-a">${ansehen ? knopf(esc(T('Ansehen', 'Preview')), 'btn-secondary', 'data-do="datei-ansicht"') : ''}${ansehen ? knopf(esc(T('Neuer Tab', 'New tab')), 'btn-secondary', 'data-do="datei-tab"') : ''}${knopf(esc(T('Laden', 'Download')), 'btn-secondary', 'data-do="datei-laden"')}${knopf(esc(T('Umbenennen', 'Rename')), 'btn-secondary', 'data-do="datei-name"')}${knopf(esc(T('Löschen', 'Delete')), 'btn-secondary lit-gefahr', 'data-do="datei-weg"')}</span></li>`; }).join('');
      return `<div class="lit-drop-zone" data-dropzone><p>${esc(T('Volltext (PDF), Notizen, Tabellen oder andere Dateien hierher ziehen oder', 'Drop full text (PDF), notes, tables or other files here, or'))}</p>${knopf(esc(T('Dateien auswählen …', 'Choose files …')), 'btn-primary', 'data-do="datei-wahl"')}<input type="file" multiple hidden data-datei-input><p class="lit-hinweis">${esc(T(`Höchstens ${L.MAX_DATEI / 1048576} MB je Datei. Die Dateien liegen in deinem Arbeitsordner (slr_files) und gehören zu dieser Referenz.`, `At most ${L.MAX_DATEI / 1048576} MB per file. Files are kept in your work folder (slr_files) and belong to this reference.`))}</p></div>
        ${it.files.length ? `<ul class="lit-dateien">${zeilen}</ul>` : `<p class="lit-leer">${esc(T('Noch keine Dateien angehängt.', 'No files attached yet.'))}</p>`}`;
    }
    // Notizen und Annotationen
    function tabNotes(a, it) {
      const ng = it.notes.map(n => S.noteEdit === n.id ? `<li class="lit-notiz" data-nid="${esc(n.id)}"><textarea class="form-input" rows="4" data-note-text>${esc(n.text)}</textarea><div class="lit-knoepfe">${knopf(esc(T('Speichern', 'Save')), 'btn-primary', 'data-do="note-save"')}${knopf(esc(T('Abbrechen', 'Cancel')), 'btn-secondary', 'data-do="note-cancel"')}</div></li>`
        : `<li class="lit-notiz" data-nid="${esc(n.id)}"><div class="lit-notiz-text" data-lit-box>${esc(n.text)}</div><div class="lit-notiz-fuss"><small>${esc(datum(n.u || n.t))}</small><span>${knopf(esc(T('Bearbeiten', 'Edit')), 'btn-secondary', 'data-do="note-edit"')}${knopf(esc(T('Löschen', 'Delete')), 'btn-secondary lit-gefahr', 'data-do="note-weg"')}</span></div></li>`).join('');
      const filt = S.annFilter; const as = it.annots.filter(x => !filt || x.color === filt).slice().sort((x, y) => (x.fid || '').localeCompare(y.fid || '') || (parseInt(x.page, 10) || 0) - (parseInt(y.page, 10) || 0) || String(x.t).localeCompare(String(y.t)));
      const e = S.annEdit ? it.annots.find(x => x.id === S.annEdit) : null;
      const dateiOpt = `<option value="">${esc(T('(keine Datei)', '(no file)'))}</option>` + it.files.map(f => `<option value="${esc(f.id)}"${e && e.fid === f.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
      const farbwahl = Object.keys(FARBEN).map((c, i) => `<label class="lit-farbe" title="${esc(FARB_NAMEN[c])}"><input type="radio" name="ann-farbe" value="${c}"${(e ? e.color === c : i === 0) ? ' checked' : ''}><span style="background:${FARBEN[c]}"></span></label>`).join('');
      const ag = as.map(x => { const f = it.files.find(q => q.id === x.fid); return `<li class="lit-ann" data-aid="${esc(x.id)}" style="--ann:${FARBEN[x.color] || FARBEN.yellow}">
        <div class="lit-ann-kopf"><span class="lit-ann-ort">${f ? esc(f.name) : esc(T('Referenz', 'Reference'))}${x.page ? ' · ' + esc(T('S. ', 'p. ')) + esc(x.page) : ''}</span><span>${knopf(esc(T('Bearbeiten', 'Edit')), 'btn-secondary', 'data-do="ann-edit"')}${knopf(esc(T('Löschen', 'Delete')), 'btn-secondary lit-gefahr', 'data-do="ann-weg"')}</span></div>
        ${x.quote ? `<blockquote class="lit-ann-zitat">${esc(x.quote)}</blockquote>` : ''}${x.text ? `<div class="lit-ann-text">${esc(x.text)}</div>` : ''}</li>`; }).join('');
      const filtChips = `<div class="lit-ann-filter" role="group" aria-label="${esc(T('Nach Farbe filtern', 'Filter by colour'))}"><button type="button" class="lit-chip${filt ? '' : ' lit-chip-aktiv'}" data-do="ann-filter" data-c="">${esc(T('Alle', 'All'))}</button>${Object.keys(FARBEN).map(c => `<button type="button" class="lit-chip${filt === c ? ' lit-chip-aktiv' : ''}" data-do="ann-filter" data-c="${c}"><span class="lit-punkt" style="background:${FARBEN[c]}"></span>${esc(FARB_NAMEN[c])}</button>`).join('')}</div>`;
      return `<section class="lit-abschnitt"><h4>${esc(T('Kurznotiz (wie in der Liste)', 'Quick note (as in the list)'))}</h4><textarea class="form-input" rows="3" data-quick placeholder="${esc(T('Notiz zu diesem Artikel …', 'Note on this article …'))}">${esc(a.comment || '')}</textarea><div class="lit-knoepfe">${knopf(esc(T('Kurznotiz speichern', 'Save quick note')), 'btn-secondary', 'data-do="quick-save"')}</div></section>
        <section class="lit-abschnitt"><h4>${esc(T('Notizen', 'Notes'))} <small>(${it.notes.length})</small></h4>${ng ? `<ul class="lit-liste">${ng}</ul>` : `<p class="lit-leer">${esc(T('Noch keine Notizen.', 'No notes yet.'))}</p>`}
          <textarea class="form-input" rows="3" data-note-neu placeholder="${esc(T('Neue Notiz …', 'New note …'))}"></textarea><div class="lit-knoepfe">${knopf(esc(T('Notiz hinzufügen', 'Add note')), 'btn-primary', 'data-do="note-add"')}</div></section>
        <section class="lit-abschnitt"><h4>${esc(T('Annotationen', 'Annotations'))} <small>(${it.annots.length})</small></h4>
          <form class="lit-ann-form" data-form="ann"><div class="lit-ann-zeile"><label class="lit-f"><span>${esc(T('Datei', 'File'))}</span><select class="filter-select" data-ann="fid">${dateiOpt}</select></label><label class="lit-f lit-f-schmal"><span>${esc(T('Seite', 'Page'))}</span><input class="form-input" data-ann="page" value="${esc(e ? e.page : '')}" inputmode="numeric"></label><div class="lit-farben" role="radiogroup" aria-label="${esc(T('Farbe', 'Colour'))}">${farbwahl}</div></div>
          <label class="lit-f lit-f-breit"><span>${esc(T('Zitat aus dem Text', 'Quote from the text'))}</span><textarea class="form-input" rows="2" data-ann="quote">${esc(e ? e.quote : '')}</textarea></label>
          <label class="lit-f lit-f-breit"><span>${esc(T('Eigener Kommentar', 'Your comment'))}</span><textarea class="form-input" rows="2" data-ann="text">${esc(e ? e.text : '')}</textarea></label>
          <div class="lit-knoepfe">${knopf(esc(e ? T('Änderung speichern', 'Save changes') : T('Annotation hinzufügen', 'Add annotation')), 'btn-primary', 'type="submit"')}${e ? knopf(esc(T('Abbrechen', 'Cancel')), 'btn-secondary', 'data-do="ann-cancel"') : ''}${it.annots.length ? knopf(esc(T('Alle als Markdown kopieren', 'Copy all as Markdown')), 'btn-secondary', 'data-do="ann-copy"') : ''}</div></form>
          ${it.annots.length ? filtChips : ''}${ag ? `<ul class="lit-liste lit-anns">${ag}</ul>` : (it.annots.length ? `<p class="lit-leer">${esc(T('Keine Annotation in dieser Farbe.', 'No annotation in this colour.'))}</p>` : '')}</section>`;
    }
    // Ordnen
    function tabOrganize(a, it) {
      const b = L.bib(); const alle = new Set(); for (const x of Object.values(b.items)) for (const k of (x.kw || [])) alle.add(k);
      const chips = it.kw.map(k => `<span class="lit-chip lit-chip-gross">${esc(k)}<button type="button" data-do="kw-weg" data-kw="${esc(k)}" aria-label="${esc(T('Tag entfernen: ', 'Remove tag: ') + k)}">${IC.close}</button></span>`).join('');
      const sam = b.collections.map(c => `<label class="lit-check"><input type="checkbox" data-coll="${esc(c.id)}"${it.coll.includes(c.id) ? ' checked' : ''}><span>${esc(c.name)}</span></label>`).join('');
      const pd = st().projectData || {}, al = pd.tagAliases || {}, tags = Object.entries(pd.tagsConfig || {});
      const tagOpt = `<option value="">${esc(T('Kein Tag', 'No tag'))}</option>` + tags.map(([k]) => `<option value="${esc(k)}"${a.color === k ? ' selected' : ''}>${esc(al[k] || k)}</option>`).join('');
      return `<section class="lit-abschnitt"><h4>${esc(T('Tags', 'Tags'))}</h4><div class="lit-chips">${chips || `<span class="lit-leer">${esc(T('Keine Tags.', 'No tags.'))}</span>`}</div>
          <form class="lit-inline" data-form="kw"><input class="form-input" list="lit-kwliste" data-kw-neu placeholder="${esc(T('Tag (mehrere mit Komma)', 'Tag (several with commas)'))}" aria-label="${esc(T('Tag', 'Tag'))}"><datalist id="lit-kwliste">${[...alle].sort().map(k => `<option value="${esc(k)}">`).join('')}</datalist>${knopf(esc(T('Hinzufügen', 'Add')), 'btn-primary', 'type="submit"')}</form></section>
        <section class="lit-abschnitt"><h4>${esc(T('Sammlungen', 'Collections'))}</h4>${sam ? `<div class="lit-checks">${sam}</div>` : `<p class="lit-leer">${esc(T('Noch keine Sammlung angelegt.', 'No collection created yet.'))}</p>`}
          <form class="lit-inline" data-form="coll"><input class="form-input" data-coll-neu placeholder="${esc(T('Neue Sammlung …', 'New collection …'))}" aria-label="${esc(T('Neue Sammlung', 'New collection'))}">${knopf(esc(T('Anlegen und zuordnen', 'Create and assign')), 'btn-primary', 'type="submit"')}</form></section>
        <section class="lit-abschnitt"><h4>${esc(T('Screening', 'Screening'))}</h4><div class="lit-checks"><label class="lit-check"><input type="checkbox" data-flag="selected"${a.selected ? ' checked' : ''}><span>${esc(T('In „Ausgewählt“ (Selected)', 'In Selected'))}</span></label><label class="lit-check"><input type="checkbox" data-flag="corpus"${a.corpus ? ' checked' : ''}><span>${esc(T('Im Korpus (Corpus)', 'In Corpus'))}</span></label></div>
          <label class="lit-f"><span>${esc(T('Tag (Farbe)', 'Tag (colour)'))}</span><select class="filter-select" data-tag>${tagOpt}</select></label></section>`;
    }
    // Zitieren
    function tabCite(a) {
      const satz = K.ausArtikel(a);
      const bloecke = K.STILE.map(s => { const seg = K.eintrag(s, satz); return `<section class="lit-abschnitt lit-zitat" data-stil="${s}"><h4>${esc(STIL_NAMEN[s])}</h4><div class="lit-zitat-text">${K.alsHtml(seg)}</div><div class="lit-knoepfe">${knopf(esc(T('Kopieren', 'Copy')), 'btn-secondary', 'data-do="cite-copy"')}</div></section>`; }).join('');
      const bibt = K.bibSchreiben([{ satz }]), ris = K.risSchreiben([{ satz }]);
      return `<p class="lit-hinweis">${esc(T('Aus den Angaben im Tab „Details“ erzeugt. Fehlende Angaben (Band, Heft, Seiten) dort ergänzen oder aus Crossref holen.', 'Built from the fields in the “Details” tab. Complete missing fields (volume, issue, pages) there or fetch them from Crossref.'))}</p>${bloecke}
        <section class="lit-abschnitt"><h4>BibTeX</h4><textarea class="form-input lit-code" readonly rows="8" data-code>${esc(bibt)}</textarea><div class="lit-knoepfe">${knopf(esc(T('Kopieren', 'Copy')), 'btn-secondary', 'data-do="code-copy"')}</div></section>
        <section class="lit-abschnitt"><h4>RIS</h4><textarea class="form-input lit-code" readonly rows="8" data-code>${esc(ris)}</textarea><div class="lit-knoepfe">${knopf(esc(T('Kopieren', 'Copy')), 'btn-secondary', 'data-do="code-copy"')}</div></section>`;
    }

    // Ereignisse
    async function speichereUndAktualisiere() { await L.speichern(); await L.auffrischen(); zeichne(); }
    const st2 = txt => { const s = $(m.body, '#lit-st'); if (s) s.textContent = txt; };
    m.body.addEventListener('click', async e => {
      const t = e.target.closest('.lit-tab'); if (t) { S.tab = t.dataset.tab; S.annEdit = null; S.noteEdit = null; zeichne(); return; }
      const b = e.target.closest('[data-do]'); if (!b) return; const w = b.dataset.do; const a = art(); const it = L.item(S.id, true); const fid = (b.closest('[data-fid]') || {}).dataset ? b.closest('[data-fid]').dataset.fid : '';
      try {
        if (w === 'datei-wahl') { $(m.body, '[data-datei-input]').click(); }
        else if (w === 'datei-ansicht') dateiOeffnen(S.id, fid, 'ansicht'); else if (w === 'datei-tab') dateiOeffnen(S.id, fid, 'tab'); else if (w === 'datei-laden') dateiOeffnen(S.id, fid, 'laden');
        else if (w === 'datei-name') { const f = it.files.find(x => x.id === fid); const n = prompt(T('Neuer Dateiname', 'New file name'), f.name); if (n && n.trim()) { f.name = K.dateiNameSicher(n); await speichereUndAktualisiere(); } }
        else if (w === 'datei-weg') { const f = it.files.find(x => x.id === fid); if (confirm(T(`„${f.name}“ endgültig aus dem Speicher löschen?`, `Permanently delete “${f.name}” from storage?`))) { await L.dateiLoeschen(S.id, fid); await L.auffrischen(); zeichne(); } }
        else if (w === 'crossref') { const doi = (m.body.querySelector('[data-f="doi"]') || {}).value; if (!doi || !doi.trim()) { st2(T('Bitte zuerst eine DOI eintragen.', 'Enter a DOI first.')); return; } st2(T('Frage Crossref …', 'Asking Crossref …')); const d = await L.crossref(doi); let n = 0; for (const k of K.META) { const el = m.body.querySelector(`[data-f="${k}"]`); if (el && d[k] && !String(el.value).trim()) { el.value = d[k]; n++; } } if (d.type && (m.body.querySelector('[data-f="type"]').value === 'document')) { m.body.querySelector('[data-f="type"]').value = d.type; n++; } st2(n ? T(`${n} leere Felder ergänzt. Zum Übernehmen „Speichern“ wählen.`, `${n} empty fields filled. Choose “Save” to keep them.`) : T('Crossref hatte nichts Neues für leere Felder.', 'Crossref had nothing new for the empty fields.')); }
        else if (w === 'meta-reset') { if (confirm(T('Alle Änderungen an den Angaben dieser Referenz verwerfen?', 'Discard all changes to this reference’s fields?'))) { it.meta = {}; await speichereUndAktualisiere(); } }
        else if (w === 'quick-save') { const v = $(m.body, '[data-quick]').value; await app().updateAnnotation(a.eid || a._id, { comment: v }); zeichne(); }
        else if (w === 'note-add') { const ta = $(m.body, '[data-note-neu]'); if (!ta.value.trim()) return; it.notes.push({ id: L.neueId('n'), text: ta.value.trim(), t: L.jetzt() }); await speichereUndAktualisiere(); }
        else if (w === 'note-edit') { S.noteEdit = b.closest('[data-nid]').dataset.nid; zeichne(); } else if (w === 'note-cancel') { S.noteEdit = null; zeichne(); }
        else if (w === 'note-save') { const n = it.notes.find(x => x.id === S.noteEdit); const v = $(m.body, '[data-note-text]').value.trim(); if (n && v) { n.text = v; n.u = L.jetzt(); } S.noteEdit = null; await speichereUndAktualisiere(); }
        else if (w === 'note-weg') { const nid = b.closest('[data-nid]').dataset.nid; if (confirm(T('Diese Notiz löschen?', 'Delete this note?'))) { it.notes = it.notes.filter(x => x.id !== nid); await speichereUndAktualisiere(); } }
        else if (w === 'ann-filter') { S.annFilter = b.dataset.c; zeichne(); }
        else if (w === 'ann-edit') { S.annEdit = b.closest('[data-aid]').dataset.aid; zeichne(); const f = $(m.body, '.lit-ann-form'); if (f) f.scrollIntoView({ block: 'nearest' }); } else if (w === 'ann-cancel') { S.annEdit = null; zeichne(); }
        else if (w === 'ann-weg') { const aid = b.closest('[data-aid]').dataset.aid; if (confirm(T('Diese Annotation löschen?', 'Delete this annotation?'))) { it.annots = it.annots.filter(x => x.id !== aid); await speichereUndAktualisiere(); } }
        else if (w === 'ann-copy') { const md = it.annots.slice().sort((x, y) => (parseInt(x.page, 10) || 0) - (parseInt(y.page, 10) || 0)).map(x => { const f = it.files.find(q => q.id === x.fid); return `- ${f ? f.name + ', ' : ''}${x.page ? (T('S. ', 'p. ') + x.page + ': ') : ''}${x.quote ? '“' + x.quote + '” ' : ''}${x.text ? '— ' + x.text : ''}`.trim(); }).join('\n'); L.meldung(await kopieren('', '# ' + (a.title || '') + '\n\n' + md + '\n') ? T('Annotationen kopiert.', 'Annotations copied.') : T('Kopieren nicht möglich.', 'Could not copy.'), false); }
        else if (w === 'kw-weg') { it.kw = it.kw.filter(x => x !== b.dataset.kw); await speichereUndAktualisiere(); }
        else if (w === 'cite-copy') { const s = b.closest('[data-stil]').dataset.stil; const seg = K.eintrag(s, K.ausArtikel(a)); L.meldung(await kopieren(K.alsHtml(seg), K.alsText(seg)) ? T('Zitat kopiert.', 'Citation copied.') : T('Kopieren nicht möglich.', 'Could not copy.'), false); }
        else if (w === 'code-copy') { L.meldung(await kopieren('', b.closest('section').querySelector('[data-code]').value) ? T('Kopiert.', 'Copied.') : T('Kopieren nicht möglich.', 'Could not copy.'), false); }
      } catch (err) { L.meldung(String(err && err.message || err), true); st2(String(err && err.message || err)); }
    });
    m.body.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target.dataset.form; const a = art(); const it = L.item(S.id, true);
      try {
        if (f === 'meta') { const form = {}; for (const el of m.body.querySelectorAll('[data-f]')) form[el.dataset.f] = el.value; form.doi = K.normDoi(form.doi); L.metaSetzen(S.id, form, a); await speichereUndAktualisiere(); L.meldung(T('Angaben gespeichert.', 'Details saved.'), false); }
        else if (f === 'ann') { const g = k => (m.body.querySelector(`[data-ann="${k}"]`) || {}).value || ''; const farbe = (m.body.querySelector('input[name="ann-farbe"]:checked') || {}).value || 'yellow'; if (!g('quote').trim() && !g('text').trim()) return; const daten = { fid: g('fid'), page: g('page').trim(), quote: g('quote').trim(), text: g('text').trim(), color: farbe };
          if (S.annEdit) { const x = it.annots.find(q => q.id === S.annEdit); if (x) Object.assign(x, daten, { u: L.jetzt() }); S.annEdit = null; } else it.annots.push(Object.assign({ id: L.neueId('a'), t: L.jetzt() }, daten)); await speichereUndAktualisiere(); }
        else if (f === 'kw') { const el = $(m.body, '[data-kw-neu]'); for (const k of L.tagsParse(el.value)) if (!it.kw.some(x => x.toLowerCase() === k.toLowerCase())) it.kw.push(k); await speichereUndAktualisiere(); }
        else if (f === 'coll') { const el = $(m.body, '[data-coll-neu]'); const n = el.value.trim(); if (!n) return; const b = L.bib(); let c = b.collections.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!c) { c = { id: L.neueId('c'), name: n }; b.collections.push(c); } if (!it.coll.includes(c.id)) it.coll.push(c.id); await speichereUndAktualisiere(); }
      } catch (err) { L.meldung(String(err && err.message || err), true); }
    });
    m.body.addEventListener('change', async e => {
      const t = e.target; const it = L.item(S.id, true); const a = art();
      try {
        if (t.matches('[data-datei-input]')) { const dateien = [...t.files]; t.value = ''; await dateienAnhaengen(S.id, dateien); zeichne(); }
        else if (t.matches('[data-coll]')) { const id = t.dataset.coll; if (t.checked) { if (!it.coll.includes(id)) it.coll.push(id); } else it.coll = it.coll.filter(x => x !== id); await L.speichern(); await L.auffrischen(); zeichne(); }
        else if (t.matches('[data-flag]')) { await app().updateAnnotation(a.eid || a._id, { [t.dataset.flag]: t.checked }); zeichne(); }
        else if (t.matches('[data-tag]')) { const k = t.value; const al = (st().projectData || {}).tagAliases || {}; await app().updateAnnotation(a.eid || a._id, k ? { color: k, tag: al[k] || k } : { color: 'None', tag: 'None' }); zeichne(); }
      } catch (err) { L.meldung(String(err && err.message || err), true); }
    });
    // Ablegen von Dateien auf die Fläche
    m.body.addEventListener('dragover', e => { const z = e.target.closest('[data-dropzone]'); if (z && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); z.classList.add('lit-drop'); } });
    m.body.addEventListener('dragleave', e => { const z = e.target.closest('[data-dropzone]'); if (z) z.classList.remove('lit-drop'); });
    m.body.addEventListener('drop', async e => { const z = e.target.closest('[data-dropzone]'); if (!z) return; e.preventDefault(); e.stopPropagation(); z.classList.remove('lit-drop'); await dateienAnhaengen(S.id, [...e.dataTransfer.files]); zeichne(); });
    m.body.addEventListener('keydown', e => { const t = e.target.closest('.lit-tab'); if (!t || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return; const ks = TABS.map(x => x[0]); const i = ks.indexOf(S.tab) + (e.key === 'ArrowRight' ? 1 : -1); S.tab = ks[(i + ks.length) % ks.length]; zeichne(); const n = m.body.querySelector('.lit-tab[aria-selected="true"]'); if (n) n.focus(); });
    const aktual = () => { if (document.contains(m.ov) && !m.busy) { const f = document.activeElement; const tippt = f && m.body.contains(f) && /^(INPUT|TEXTAREA)$/.test(f.tagName) && String(f.value || '').length; if (!tippt) zeichne(); } };
    document.addEventListener('slrlit:aktualisiert', aktual); m.beiZu = () => document.removeEventListener('slrlit:aktualisiert', aktual);
    zeichne();
  }

  // ── Filter-, Sammlungs- und Stapeldialoge ─────────────────────────────────────────────────────────
  function alleSchlagwoerter() { const s = new Set(); for (const x of Object.values(L.bib().items)) for (const k of (x.kw || [])) s.add(k); return [...s].sort((a, b) => a.localeCompare(b)); }
  function filterDialog() {
    const b = L.bib(); const m = modal(T('Nach Bibliothek filtern', 'Filter by library'), 'lit-klein');
    m.body.innerHTML = `<form class="lit-form lit-form-eins"><label class="lit-f"><span>${esc(T('Sammlung', 'Collection'))}</span><select class="filter-select" data-s><option value="">${esc(T('(alle)', '(all)'))}</option><option value="_none"${L.FILT.coll === '_none' ? ' selected' : ''}>${esc(T('Ohne Sammlung', 'No collection'))}</option>${b.collections.map(c => `<option value="${esc(c.id)}"${L.FILT.coll === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <label class="lit-f"><span>${esc(T('Tag', 'Tag'))}</span><select class="filter-select" data-k><option value="">${esc(T('(alle)', '(all)'))}</option>${alleSchlagwoerter().map(k => `<option value="${esc(k)}"${L.FILT.kw.toLowerCase() === k.toLowerCase() ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
      <label class="lit-check"><input type="checkbox" data-d${L.FILT.datei ? ' checked' : ''}><span>${esc(T('Nur mit Volltext', 'Only with full text'))}</span></label><label class="lit-check"><input type="checkbox" data-n${L.FILT.notiz ? ' checked' : ''}><span>${esc(T('Nur mit Notizen oder Annotationen', 'Only with notes or annotations'))}</span></label>
      <div class="lit-knoepfe">${knopf(esc(T('Anwenden', 'Apply')), 'btn-primary', 'type="submit"')}${knopf(esc(T('Abbrechen', 'Cancel')), 'btn-secondary', 'data-lit-zu')}</div></form>`;
    m.body.addEventListener('submit', e => { e.preventDefault(); L.FILT.coll = $(m.body, '[data-s]').value; L.FILT.kw = $(m.body, '[data-k]').value; L.FILT.datei = $(m.body, '[data-d]').checked; L.FILT.notiz = $(m.body, '[data-n]').checked; m.zu(); L.neuZeichnen(); });
  }
  function sammlungenDialog() {
    const m = modal(T('Sammlungen', 'Collections'), 'lit-klein');
    function z() { const b = L.bib(); const n = id => Object.values(b.items).filter(x => (x.coll || []).includes(id)).length;
      m.body.innerHTML = `<p class="lit-hinweis">${esc(T('Sammlungen ordnen Referenzen wie Ordner in Zotero oder Kategorien in Citavi. Eine Referenz kann in mehreren Sammlungen liegen. Löschen entfernt nur die Zuordnung, nie die Referenz.', 'Collections group references like folders in Zotero or categories in Citavi. A reference can be in several collections. Deleting only removes the assignment, never the reference.'))}</p>
        ${b.collections.length ? `<ul class="lit-liste">${b.collections.map(c => `<li class="lit-sam" data-c="${esc(c.id)}"><span class="lit-sam-n"><b>${esc(c.name)}</b><small>${n(c.id)}</small></span><span>${knopf(esc(T('Filtern', 'Filter')), 'btn-secondary', 'data-do="f"')}${knopf(esc(T('Umbenennen', 'Rename')), 'btn-secondary', 'data-do="r"')}${knopf(esc(T('Löschen', 'Delete')), 'btn-secondary lit-gefahr', 'data-do="d"')}</span></li>`).join('')}</ul>` : `<p class="lit-leer">${esc(T('Noch keine Sammlung.', 'No collections yet.'))}</p>`}
        <form class="lit-inline"><input class="form-input" data-neu placeholder="${esc(T('Neue Sammlung …', 'New collection …'))}" aria-label="${esc(T('Neue Sammlung', 'New collection'))}">${knopf(esc(T('Anlegen', 'Create')), 'btn-primary', 'type="submit"')}</form>`; }
    m.body.addEventListener('submit', async e => { e.preventDefault(); const v = $(m.body, '[data-neu]').value.trim(); if (!v) return; const b = L.bib(); if (!b.collections.some(c => c.name.toLowerCase() === v.toLowerCase())) b.collections.push({ id: L.neueId('c'), name: v }); await L.speichern(); z(); });
    m.body.addEventListener('click', async e => { const bt = e.target.closest('[data-do]'); if (!bt) return; const li = bt.closest('[data-c]'); const id = li.dataset.c, b = L.bib(), c = b.collections.find(x => x.id === id);
      if (bt.dataset.do === 'f') { L.FILT.coll = id; m.zu(); L.neuZeichnen(); return; }
      if (bt.dataset.do === 'r') { const v = prompt(T('Neuer Name', 'New name'), c.name); if (v && v.trim()) { c.name = v.trim(); await L.speichern(); await L.auffrischen(); z(); } }
      if (bt.dataset.do === 'd') { if (confirm(T(`Sammlung „${c.name}“ löschen? Die Referenzen bleiben erhalten.`, `Delete collection “${c.name}”? The references stay.`))) { b.collections = b.collections.filter(x => x.id !== id); for (const it of Object.values(b.items)) it.coll = (it.coll || []).filter(x => x !== id); if (L.FILT.coll === id) L.FILT.coll = ''; await L.speichern(); await L.auffrischen(); z(); } } });
    z();
  }
  function stapelDialog(modus, arts) {
    const b = L.bib(); const m = modal({ kw: T('Tag hinzufügen', 'Add tag'), 'kw-weg': T('Tag entfernen', 'Remove tag'), coll: T('Zu Sammlung hinzufügen', 'Add to collection'), 'coll-weg': T('Aus Sammlung entfernen', 'Remove from collection') }[modus], 'lit-klein');
    const vorh = new Set(); for (const a of arts) { const it = L.item(a._id); if (it) for (const k of (modus === 'kw-weg' ? it.kw : it.coll)) vorh.add(k); }
    let feld = '';
    if (modus === 'kw') feld = `<label class="lit-f"><span>${esc(T('Tags (mit Komma trennen)', 'Tags (separate with commas)'))}</span><input class="form-input" data-v list="lit-kwbulk"><datalist id="lit-kwbulk">${alleSchlagwoerter().map(k => `<option value="${esc(k)}">`).join('')}</datalist></label>`;
    else if (modus === 'kw-weg') feld = `<label class="lit-f"><span>${esc(T('Tag', 'Tag'))}</span><select class="filter-select" data-v>${[...vorh].sort().map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join('')}</select></label>`;
    else if (modus === 'coll') feld = `<label class="lit-f"><span>${esc(T('Sammlung', 'Collection'))}</span><select class="filter-select" data-v><option value="">${esc(T('(neue Sammlung anlegen)', '(create a new collection)'))}</option>${b.collections.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label class="lit-f"><span>${esc(T('Name der neuen Sammlung', 'Name of the new collection'))}</span><input class="form-input" data-neu></label>`;
    else feld = `<label class="lit-f"><span>${esc(T('Sammlung', 'Collection'))}</span><select class="filter-select" data-v>${[...vorh].map(id => `<option value="${esc(id)}">${esc(L.sammlungName(id))}</option>`).join('')}</select></label>`;
    if ((modus === 'kw-weg' || modus === 'coll-weg') && !vorh.size) { m.body.innerHTML = `<p class="lit-leer">${esc(T('Die gewählten Artikel haben dazu nichts.', 'The selected articles have nothing to remove.'))}</p>`; return; }
    m.body.innerHTML = `<form class="lit-form lit-form-eins"><p class="lit-hinweis">${esc(T(`${arts.length} Artikel`, `${arts.length} article${arts.length === 1 ? '' : 's'}`))}</p>${feld}<div class="lit-knoepfe">${knopf(esc(T('Anwenden', 'Apply')), 'btn-primary', 'type="submit"')}${knopf(esc(T('Abbrechen', 'Cancel')), 'btn-secondary', 'data-lit-zu')}</div></form>`;
    m.body.addEventListener('submit', async e => {
      e.preventDefault(); const v = $(m.body, '[data-v]').value; let n = 0;
      if (modus === 'kw') { const ks = L.tagsParse(v); if (!ks.length) return; for (const a of arts) { const it = L.item(a._id, true); let ok = false; for (const k of ks) if (!it.kw.some(x => x.toLowerCase() === k.toLowerCase())) { it.kw.push(k); ok = true; } if (ok) n++; } }
      else if (modus === 'kw-weg') { for (const a of arts) { const it = L.item(a._id); if (it && it.kw.includes(v)) { it.kw = it.kw.filter(x => x !== v); n++; } } }
      else if (modus === 'coll') { let id = v; if (!id) { const nm = $(m.body, '[data-neu]').value.trim(); if (!nm) return; let c = b.collections.find(x => x.name.toLowerCase() === nm.toLowerCase()); if (!c) { c = { id: L.neueId('c'), name: nm }; b.collections.push(c); } id = c.id; } for (const a of arts) { const it = L.item(a._id, true); if (!it.coll.includes(id)) { it.coll.push(id); n++; } } }
      else { for (const a of arts) { const it = L.item(a._id); if (it && it.coll.includes(v)) { it.coll = it.coll.filter(x => x !== v); n++; } } }
      await L.speichern(); m.zu(); await L.auffrischen(); L.meldung(T(`${n} Artikel geändert.`, `${n} article${n === 1 ? '' : 's'} changed.`), false);
    });
  }

  // ── Export ────────────────────────────────────────────────────────────────────────────────────────
  function notizText(a) { const it = L.item(a._id); const t = []; if (a.comment) t.push(a.comment); if (it) for (const n of it.notes) t.push(n.text); return t.join('\n\n'); }
  function aufnahme(a, mitDateien, dateiPfade) {
    const it = L.item(a._id) || { kw: [], coll: [], files: [], notes: [], annots: [] };
    return { id: a._id, satz: K.ausArtikel(a), kw: it.kw.slice(), coll: it.coll.map(L.sammlungName), note: notizText(a), dateien: mitDateien ? it.files.map(f => ({ name: f.name, pfad: dateiPfade[f.id], mime: f.type })) : [] };
  }
  function exportDialog(o) {
    const liste = (o && o.liste) || []; const name = (o && o.name) || 'references'; const m = modal(T('Exportieren und Literaturverzeichnis', 'Export and bibliography'), 'lit-export');
    const gew = L.ausgewaehlt(); const S = { scope: 'liste', format: 'bibliography', stil: 'apa', ausgabe: 'html', notizen: true, dateien: false };
    const menge = () => (S.scope === 'auswahl' ? gew : liste);
    function dateiInfo() { let n = 0, bytes = 0; for (const a of menge()) { const it = L.item(a._id); if (it) for (const f of it.files) { n++; bytes += f.size; } } return { n, bytes }; }
    function z() {
      const mg = menge(), di = dateiInfo(), bibl = S.format === 'bibliography';
      m.body.innerHTML = `<form class="lit-form lit-form-eins" autocomplete="off">
        <fieldset class="lit-fs"><legend>${esc(T('Was exportieren?', 'What to export?'))}</legend><label class="lit-check"><input type="radio" name="scope" value="liste"${S.scope === 'liste' ? ' checked' : ''}><span>${esc(T(`Aktuelle Liste (${liste.length})`, `Current list (${liste.length})`))}</span></label>${gew.length ? `<label class="lit-check"><input type="radio" name="scope" value="auswahl"${S.scope === 'auswahl' ? ' checked' : ''}><span>${esc(T(`Markierte Artikel (${gew.length})`, `Checked articles (${gew.length})`))}</span></label>` : ''}</fieldset>
        <label class="lit-f"><span>${esc(T('Format', 'Format'))}</span><select class="filter-select" data-fmt>${[['bibliography', T('Literaturverzeichnis (formatiert)', 'Bibliography (formatted)')], ['bib', 'BibTeX (.bib) – Zotero, Citavi, JabRef, LaTeX'], ['ris', 'RIS (.ris) – Zotero, Citavi, EndNote'], ['csl', 'CSL-JSON (.json) – Zotero, Pandoc'], ['csv', 'CSV (.csv)']].map(([k, n]) => `<option value="${k}"${S.format === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        ${bibl ? `<label class="lit-f"><span>${esc(T('Zitationsstil', 'Citation style'))}</span><select class="filter-select" data-stil>${K.STILE.map(s => `<option value="${s}"${S.stil === s ? ' selected' : ''}>${esc(STIL_NAMEN[s])}</option>`).join('')}</select></label>
          <label class="lit-f"><span>${esc(T('Datei', 'File'))}</span><select class="filter-select" data-aus>${[['html', T('Webseite (.html)', 'Web page (.html)')], ['rtf', T('Word-kompatibel (.rtf)', 'Word-compatible (.rtf)')], ['txt', T('Text (.txt)', 'Plain text (.txt)')], ['md', 'Markdown (.md)']].map(([k, n]) => `<option value="${k}"${S.ausgabe === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` :
          `<label class="lit-check"><input type="checkbox" data-notiz${S.notizen ? ' checked' : ''}><span>${esc(T('Tags und Notizen mitnehmen', 'Include tags and notes'))}</span></label>
          <label class="lit-check"><input type="checkbox" data-dat${S.dateien ? ' checked' : ''}${di.n ? '' : ' disabled'}><span>${esc(T(`Volltexte und Anhänge mitnehmen (ZIP) – ${di.n} Datei${di.n === 1 ? '' : 'en'}, ${kb(di.bytes)}`, `Include full texts and attachments (ZIP) – ${di.n} file${di.n === 1 ? '' : 's'}, ${kb(di.bytes)}`))}</span></label>`}
        <p class="lit-hinweis">${esc(bibl ? T('Sortiert nach Autor:in und Jahr. Kursivsetzung folgt dem Stil; mit „Kopieren“ lässt sich das Verzeichnis samt Formatierung in Word oder Google Docs einfügen. Titel stehen so, wie sie in den Angaben stehen (die Groß-/Kleinschreibung der Stile wird nicht umgeschrieben): bitte vor der Abgabe prüfen.', 'Sorted by author and year. Italics follow the style; “Copy” pastes the list with formatting into Word or Google Docs. Titles are used as stored (style-specific capitalisation is not rewritten): please check before submitting.') : T('Mit Volltexten entsteht ein Paket: Datensätze, Ordner „files“ und „slr-library.json“ (Notizen, Annotationen, Sammlungen). Dieses Paket lässt sich hier wieder importieren; Zotero liest die .bib-Datei samt Dateien.', 'With full texts you get a package: records, a “files” folder and “slr-library.json” (notes, annotations, collections). Import it here again; Zotero reads the .bib file together with the files.'))}</p>
        <div class="lit-knoepfe">${knopf(esc(T('Exportieren', 'Export')), 'btn-primary', 'type="submit"')}${bibl ? knopf(esc(T('Kopieren', 'Copy')), 'btn-secondary', 'data-do="kopie"') : ''}${knopf(esc(T('Schließen', 'Close')), 'btn-secondary', 'data-lit-zu')}<span class="lit-status" id="lit-st" role="status">${esc(T(`${mg.length} Referenzen`, `${mg.length} reference${mg.length === 1 ? '' : 's'}`))}</span></div></form>`;
    }
    m.body.addEventListener('change', e => { const t = e.target; if (t.name === 'scope') S.scope = t.value; else if (t.matches('[data-fmt]')) S.format = t.value; else if (t.matches('[data-stil]')) S.stil = t.value; else if (t.matches('[data-aus]')) S.ausgabe = t.value; else if (t.matches('[data-notiz]')) S.notizen = t.checked; else if (t.matches('[data-dat]')) S.dateien = t.checked; else return; z(); });
    m.body.addEventListener('click', async e => { if (!e.target.closest('[data-do="kopie"]')) return; const mg = menge(); if (!mg.length) return; const saetze = mg.map(a => K.ausArtikel(a)); const lit = K.literatur(S.stil, saetze); const ok = await kopieren(lit.map(x => '<p>' + K.alsHtml(x) + '</p>').join(''), lit.map(K.alsText).join('\n\n')); $(m.body, '#lit-st').textContent = ok ? T('Kopiert.', 'Copied.') : T('Kopieren nicht möglich.', 'Could not copy.'); });
    m.body.addEventListener('submit', async e => {
      e.preventDefault(); const mg = menge(); if (!mg.length) { L.meldung(T('Nichts zu exportieren.', 'Nothing to export.'), true); return; } const stat = $(m.body, '#lit-st'); const scope = name;
      try {
        if (S.format === 'bibliography') { const txt = K.literaturDatei(S.stil, mg.map(a => K.ausArtikel(a)), S.ausgabe, T('Literaturverzeichnis', 'References')); const mime = { html: 'text/html', rtf: 'application/rtf', txt: 'text/plain', md: 'text/markdown' }[S.ausgabe] + ';charset=utf-8'; herunterladen(new Blob([S.ausgabe === 'html' || S.ausgabe === 'txt' || S.ausgabe === 'md' ? '﻿' + txt : txt], { type: mime }), dateiname(scope + '-' + S.stil, S.ausgabe), mime); L.meldung(T(`${mg.length} Einträge exportiert (${STIL_NAMEN[S.stil]}).`, `Exported ${mg.length} entries (${STIL_NAMEN[S.stil]}).`), false); return; }
        const mitDat = S.dateien && dateiInfo().n > 0; const pfade = {}; const dateien = [];
        const rec = mg.map(a => { const it = L.item(a._id); if (mitDat && it) for (const f of it.files) pfade[f.id] = 'files/' + K.dateiNameSicher(a._id.replace(/[^A-Za-z0-9_.-]+/g, '_')).slice(0, 60) + '/' + f.name; return aufnahme(a, mitDat, pfade); });
        if (!S.notizen) for (const r of rec) { r.kw = []; r.note = ''; }
        const ext = S.format; const text = S.format === 'bib' ? K.bibSchreiben(rec) : S.format === 'ris' ? K.risSchreiben(rec) : S.format === 'csl' ? K.cslSchreiben(rec) : K.csvSchreiben(rec.map(r => Object.assign({}, r, { dateien: (r.dateien || []).map(d => d.pfad) })));
        const dateiExt = ext === 'csl' ? 'json' : ext;
        if (!mitDat) { herunterladen(new Blob([ext === 'csv' ? text : text], { type: 'text/plain;charset=utf-8' }), dateiname(scope, dateiExt)); L.meldung(T(`${mg.length} Referenzen exportiert (.${dateiExt}).`, `Exported ${mg.length} references (.${dateiExt}).`), false); return; }
        stat.textContent = T('Packe Dateien …', 'Packing files …'); dateien.push({ name: 'records.' + dateiExt, daten: text });
        const bundle = { format: 'slr-library-bundle', v: 1, exported: L.jetzt(), items: [] };
        let k = 0; for (const a of mg) { const it = L.item(a._id) || { files: [], notes: [], annots: [], kw: [], coll: [] }; const fs = [];
          for (const f of it.files) { stat.textContent = T(`Packe Datei ${++k} …`, `Packing file ${k} …`); dateien.push({ name: pfade[f.id], daten: await L.dateiBytes(f) }); fs.push({ path: pfade[f.id], name: f.name, type: f.type, size: f.size, added: f.added, fid: f.id }); }
          bundle.items.push({ id: a._id, record: K.ausArtikel(a), kw: it.kw, collections: it.coll.map(L.sammlungName), notes: it.notes, annotations: it.annots.map(x => Object.assign({}, x, { file: x.fid ? (fs.find(q => q.fid === x.fid) || {}).path || '' : '' })), files: fs, flags: { selected: !!a.selected, corpus: !!a.corpus, tag: a.tag && a.tag !== 'None' ? a.tag : '', color: a.color && a.color !== 'None' ? a.color : '', comment: a.comment || '' } }); }
        dateien.push({ name: 'slr-library.json', daten: JSON.stringify(bundle, null, 2) });
        herunterladen(new Blob([K.zipSchreiben(dateien)], { type: 'application/zip' }), dateiname(scope + '-bundle', 'zip')); L.meldung(T(`${mg.length} Referenzen mit ${k} Dateien exportiert (ZIP).`, `Exported ${mg.length} references with ${k} files (ZIP).`), false); stat.textContent = '';
      } catch (err) { L.meldung(T('Export fehlgeschlagen: ', 'Export failed: ') + (err && err.message || err), true); }
    });
    z();
  }

  // ── Import ────────────────────────────────────────────────────────────────────────────────────────
  function vorhandenIndex() {
    const doi = new Map(), id = new Map(), tj = new Map();
    for (const a of (st().articles || [])) { id.set(a._id, a); if (a.eid) id.set(a.eid, a); for (const al of (a._aliases || [])) id.set(al, a); const d = K.normDoi(a.doi); if (d) doi.set(d, a); const t = K.normTitel(a.title); if (t.length > 12) { const j = K.jahrVon(a.date); tj.set(t + '|' + j, a); tj.set(t + '|', a); } }
    return { finde(satz, eid) { if (eid && id.has(eid)) return id.get(eid); const d = K.normDoi(satz.doi); if (d && doi.has(d)) return doi.get(d); const t = K.normTitel(satz.title); if (t.length > 12) return tj.get(t + '|' + K.jahrVon(satz.date)) || null; return null; } };
  }
  function dateiTreffer(name, a) {   // schlichte Zuordnung eines Dateinamens zu einem Artikel (DOI im Namen oder Titel im Namen)
    const n = K.normTitel(name.replace(/\.[^.]+$/, '')), nr = name.toLowerCase().replace(/[_\s]+/g, '/');
    const d = K.normDoi(a.doi); if (d && (nr.includes(d) || n.replace(/ /g, '').includes(d.replace(/[^a-z0-9]/g, '')))) return 2;
    const t = K.normTitel(a.title); if (t.length > 20 && n.length > 8 && (n.includes(t.slice(0, 40)) || t.includes(n))) return 1.5;
    if (n.length > 12) { const w = new Set(t.split(' ').filter(x => x.length > 3)), nn = n.split(' ').filter(x => x.length > 3); if (nn.length >= 3 && w.size >= 3) { const g = nn.filter(x => w.has(x)).length / nn.length; if (g >= 0.8) return 1; } }
    return 0;
  }
  function importDialog() {
    if (!L.verfuegbar()) { L.meldung(T('Der Import braucht einen lokalen Ordner (nicht Cloud Sync).', 'Import needs a local folder (not Cloud Sync).'), true); return; }
    if (!st().currentFolder) { L.meldung(T('Zuerst ein Projekt öffnen.', 'Open a project first.'), true); return; }
    const m = modal(T('Importieren', 'Import'), 'lit-import'); const P = { records: [], pdfs: [], quellen: [], optionen: { dopp: 'skip', ziel: 'articles', sam: '', samNeu: '' } };
    function start() {
      m.body.innerHTML = `<div class="lit-drop-zone lit-drop-gross" data-dropzone><p><b>${esc(T('Dateien hierher ziehen oder auswählen', 'Drop files here or choose them'))}</b></p><p class="lit-hinweis">${esc(T('BibTeX, RIS, CSV, CSL-JSON (Zotero, Citavi, EndNote, Mendeley, Scopus, Web of Science …), ZIP (Zotero-Export mit Dateien oder ein Paket aus diesem Export) und PDF-Dateien. Mehrere Dateien gleichzeitig sind möglich.', 'BibTeX, RIS, CSV, CSL-JSON (Zotero, Citavi, EndNote, Mendeley, Scopus, Web of Science …), ZIP (Zotero export with files, or a package from this export) and PDF files. You can add several files at once.'))}</p>${knopf(esc(T('Dateien auswählen …', 'Choose files …')), 'btn-primary', 'data-do="wahl"')}<input type="file" multiple hidden data-in accept=".bib,.bibtex,.ris,.csv,.json,.txt,.zip,.pdf,application/pdf,application/zip,application/json"></div>`;
    }
    async function lesen(files) {
      ladeAnzeige(m, T('Lese Dateien …', 'Reading files …')); const fehler = [];
      for (const f of files) {
        try {
          const n = f.name.toLowerCase();
          if (n.endsWith('.pdf')) { P.pdfs.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()), ziel: '' }); continue; }
          if (n.endsWith('.zip')) { await zipLesen(new Uint8Array(await f.arrayBuffer()), f.name); continue; }
          const r = K.lesen(await f.text(), f.name); if (!r.saetze.length) { fehler.push(T(`In „${f.name}“ wurden keine Datensätze gefunden.`, `No records found in “${f.name}”.`)); continue; }
          P.quellen.push(`${f.name} (${r.format.toUpperCase()}, ${r.saetze.length})`); for (const s of r.saetze) P.records.push({ satz: s, eid: '', kw: s._kw || [], note: s._note || '', dateien: [], extra: null, quelle: f.name });
        } catch (e) { fehler.push(`${f.name}: ${e && e.message || e}`); }
      }
      vorschau(fehler);
    }
    async function zipLesen(bytes, zname) {
      const eintr = await K.zipLesen(bytes); const byName = new Map(eintr.map(x => [x.name, x]));
      const bund = eintr.find(x => x.name === 'slr-library.json');
      if (bund) { const j = JSON.parse(new TextDecoder().decode(await bund.daten())); if (j && j.format === 'slr-library-bundle') {
        P.quellen.push(`${zname} (${T('SLR-Paket', 'SLR package')}, ${j.items.length})`);
        for (const x of j.items) { const dat = (x.files || []).map(f => ({ name: f.name, mime: f.type, eintrag: byName.get(f.path), fid: f.fid, added: f.added })).filter(d => d.eintrag); const satz = K.datensatz(x.record); P.records.push({ satz, eid: x.id, kw: x.kw || [], note: '', dateien: dat, extra: { notes: x.notes || [], annots: x.annotations || [], colls: x.collections || [], flags: x.flags || {} }, quelle: zname }); }
        return; } }
      const rec = eintr.filter(x => /\.(bib|bibtex|ris|json|csv)$/i.test(x.name) && !/slr-library\.json$/i.test(x.name) && !/^__MACOSX/.test(x.name));
      let gefunden = 0; const pdfs = eintr.filter(x => /\.pdf$/i.test(x.name) || (/^files\//i.test(x.name)));
      for (const r of rec) { const t = new TextDecoder().decode(await r.daten()); const res = K.lesen(t, r.name); if (!res.saetze.length) continue; gefunden += res.saetze.length;
        for (const s of res.saetze) { const dat = []; for (const d of (s._dateien || [])) { const pf = d.pfad.replace(/\\/g, '/').replace(/^\.\//, ''); const e = byName.get(pf) || eintr.find(x => x.name.endsWith('/' + pf) || pf.endsWith('/' + x.name) || x.name.split('/').pop() === pf.split('/').pop() && pf.split('/').length > 0 && x.name.endsWith(pf.split('/').slice(-2).join('/'))); if (e) dat.push({ name: e.name.split('/').pop(), mime: d.mime || '', eintrag: e }); } P.records.push({ satz: s, eid: '', kw: s._kw || [], note: s._note || '', dateien: dat, extra: null, quelle: zname }); } }
      if (gefunden) P.quellen.push(`${zname} (ZIP, ${gefunden})`);
      else { // ZIP nur mit PDF-Dateien
        for (const e of pdfs.filter(x => /\.pdf$/i.test(x.name))) P.pdfs.push({ name: e.name.split('/').pop(), bytes: await e.daten(), ziel: '' }); P.quellen.push(`${zname} (ZIP, ${pdfs.length} PDF)`); }
    }
    function vorschau(fehler) {
      const idx = vorhandenIndex(), b = L.bib(); const seen = new Set();
      for (const r of P.records) { r.treffer = idx.finde(r.satz, r.eid); const k = r.eid || K.normDoi(r.satz.doi) || K.normTitel(r.satz.title) + '|' + K.jahrVon(r.satz.date); r.innen = seen.has(k); seen.add(k); }
      const neu = P.records.filter(r => !r.treffer && !r.innen).length, dopp = P.records.filter(r => r.treffer || r.innen).length;
      const alleA = (st().articles || []).slice().sort((a, c) => String(a.title).localeCompare(String(c.title)));
      for (const p of P.pdfs) { if (p.ziel !== '') continue; let best = null, bw = 0; for (const a of alleA) { const w = dateiTreffer(p.name, a); if (w > bw) { bw = w; best = a; } } p.ziel = best ? best._id : '-'; p.auto = !!best; }
      m.body.innerHTML = `<div class="lit-import-kopf"><b>${esc(P.quellen.join(' · ') || T('Nur PDF-Dateien', 'PDF files only'))}</b>${fehler.length ? `<ul class="lit-fehler">${fehler.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}</div>
        ${P.records.length ? `<section class="lit-abschnitt"><h4>${esc(T('Datensätze', 'Records'))}: ${P.records.length}</h4><p>${esc(T(`${neu} neu, ${dopp} schon vorhanden (oder doppelt in den Dateien).`, `${neu} new, ${dopp} already present (or duplicated within the files).`))}</p>
          <ul class="lit-vorschau">${P.records.slice(0, 6).map(r => `<li class="${r.treffer || r.innen ? 'lit-dopp' : ''}"><span>${esc(r.satz.title)}</span><small>${esc(K.personen(r.satz.authors).slice(0, 2).map(p => p.family).join(', '))}${r.satz.date ? ' · ' + esc(K.jahrVon(r.satz.date)) : ''}${r.treffer || r.innen ? ' · ' + esc(T('vorhanden', 'present')) : ''}${r.dateien.length ? ' · ' + r.dateien.length + ' ' + esc(T('Datei(en)', 'file(s)')) : ''}</small></li>`).join('')}${P.records.length > 6 ? `<li class="lit-mehr">… ${esc(T(`und ${P.records.length - 6} weitere`, `and ${P.records.length - 6} more`))}</li>` : ''}</ul>
          <div class="lit-optionen"><label class="lit-f"><span>${esc(T('Schon vorhandene', 'Already present'))}</span><select class="filter-select" data-o="dopp"><option value="skip"${P.optionen.dopp === 'skip' ? ' selected' : ''}>${esc(T('Überspringen (Dateien und Notizen werden an das Vorhandene angehängt)', 'Skip (files and notes are attached to the existing one)'))}</option><option value="all"${P.optionen.dopp === 'all' ? ' selected' : ''}>${esc(T('Trotzdem importieren', 'Import anyway'))}</option></select></label>
          <label class="lit-f"><span>${esc(T('Neue Datensätze kommen in', 'New records go to'))}</span><select class="filter-select" data-o="ziel"><option value="articles"${P.optionen.ziel === 'articles' ? ' selected' : ''}>Initial</option><option value="selected"${P.optionen.ziel === 'selected' ? ' selected' : ''}>Selected</option><option value="corpus"${P.optionen.ziel === 'corpus' ? ' selected' : ''}>Corpus</option></select></label>
          <label class="lit-f"><span>${esc(T('Sammlung', 'Collection'))}</span><select class="filter-select" data-o="sam"><option value="">${esc(T('(keine)', '(none)'))}</option>${b.collections.map(c => `<option value="${esc(c.id)}"${P.optionen.sam === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="_neu"${P.optionen.sam === '_neu' ? ' selected' : ''}>${esc(T('Neue Sammlung …', 'New collection …'))}</option></select></label>${P.optionen.sam === '_neu' ? `<label class="lit-f"><span>${esc(T('Name', 'Name'))}</span><input class="form-input" data-o="samNeu" value="${esc(P.optionen.samNeu)}"></label>` : ''}</div></section>` : ''}
        ${P.pdfs.length ? `<section class="lit-abschnitt"><h4>PDF: ${P.pdfs.length}</h4><p class="lit-hinweis">${esc(T('Die Zuordnung ist ein Vorschlag nach DOI oder Titel im Dateinamen. Bitte prüfen.', 'The match is a suggestion based on DOI or title in the file name. Please check.'))}</p><ul class="lit-pdfs">${P.pdfs.map((p, i) => `<li><span class="lit-pdf-n" title="${esc(p.name)}">${esc(p.name)} <small>${esc(kb(p.bytes.length))}</small></span><select class="filter-select" data-pdf="${i}" aria-label="${esc(T('Zuordnen zu', 'Attach to'))}"><option value="-">${esc(T('— überspringen —', '— skip —'))}</option>${alleA.map(a => `<option value="${esc(a._id)}"${p.ziel === a._id ? ' selected' : ''}>${esc((a.title || '').slice(0, 90))}${a.date ? ' (' + esc(K.jahrVon(a.date)) + ')' : ''}</option>`).join('')}</select></li>`).join('')}</ul></section>` : ''}
        <div class="lit-knoepfe">${knopf(esc(T('Importieren', 'Import')), 'btn-primary', `data-do="los"${P.records.length || P.pdfs.length ? '' : ' disabled'}`)}${knopf(esc(T('Andere Dateien wählen', 'Choose other files')), 'btn-secondary', 'data-do="neu"')}${knopf(esc(T('Abbrechen', 'Cancel')), 'btn-secondary', 'data-lit-zu')}<span class="lit-status" id="lit-st" role="status"></span></div>`;
    }
    async function ausfuehren() {
      const s = app().state, folder = s.currentFolder, O = P.optionen; const stat = $(m.body, '#lit-st'); const bt = $(m.body, '[data-do="los"]'); if (bt) bt.disabled = true; let anzahlNeu = 0, anzahlDateien = 0, angehaengt = 0;
      try {
        const idx = vorhandenIndex(); const neueRec = [], zuAnhaengen = [];
        for (const r of P.records) { const ex = idx.finde(r.satz, r.eid); if ((ex || r.innen) && O.dopp === 'skip') { if (ex) zuAnhaengen.push({ r, a: ex }); continue; } neueRec.push(r); }
        const toArt = SLRViews.toImportedArticle; const results = [], zuordnung = [];
        for (const r of neueRec) { const sa = r.satz; const art = toArt({ eid: r.eid || '', title: sa.title, authors: sa.authors, journal: sa.container, date: sa.date, year: K.jahrVon(sa.date), doi: sa.doi, abstract: sa.abstract, docType: K.DOC_VON_TYP[sa.type] || '', source: 'import' }); results.push(art); zuordnung.push({ r, id: art.eid }); }
        if (results.length) {
          const stamp = new Date(); const name = P.quellen.join(', ').slice(0, 120);
          await SLRData.appendSearchResult(folder, { timestamp: stamp.toISOString().slice(0, 19).replace('T', ' '), query: `Imported from ${name} (${results.length} record${results.length !== 1 ? 's' : ''})`, view: 'import', count: results.length, results, status: 'imported', imported: { filename: name, format: 'library', at: stamp.toISOString() } });
          const pd = await SLRData.loadProjectData(folder); s.projectData = pd; s.allProjectData[folder] = pd;      // lädt die Bibliothek mit; Änderungen unten gehen auf dieses Objekt
        }
        const b = L.bib(); let samId = O.sam; if (O.sam === '_neu') { const nm = String(O.samNeu || '').trim(); if (nm) { let c = b.collections.find(x => x.name.toLowerCase() === nm.toLowerCase()); if (!c) { c = { id: L.neueId('c'), name: nm }; b.collections.push(c); } samId = c.id; } else samId = ''; }
        const sammlungId = n => { let c = b.collections.find(x => x.name.toLowerCase() === String(n).toLowerCase()); if (!c) { c = { id: L.neueId('c'), name: n }; b.collections.push(c); } return c.id; };
        const anwenden = async (r, id, neu) => {
          const it = L.item(id, true); const sa = r.satz;
          if (neu) { for (const k of K.META) { if (['title', 'authors', 'container', 'date', 'doi', 'abstract'].includes(k)) continue; if (sa[k]) it.meta[k] = sa[k]; } }
          for (const k of (r.kw || [])) if (!it.kw.some(x => x.toLowerCase() === k.toLowerCase())) it.kw.push(k);
          if (samId && neu && !it.coll.includes(samId)) it.coll.push(samId);
          if (r.note && !it.notes.some(n => n.text === r.note)) it.notes.push({ id: L.neueId('n'), text: r.note, t: L.jetzt() });
          if (r.extra) { for (const n of r.extra.notes || []) if (!it.notes.some(x => x.text === n.text)) it.notes.push({ id: L.neueId('n'), text: n.text, t: n.t || L.jetzt(), u: n.u }); for (const c of r.extra.colls || []) { const cid = sammlungId(c); if (!it.coll.includes(cid)) it.coll.push(cid); } }
          const fidMap = {};
          for (const d of r.dateien || []) { const bytes = await d.eintrag.daten(); const res = await L.dateiBytesSpeichern(id, bytes, d.name, d.mime || '', {}); if (res.doppelt) fidMap[d.fid] = res.datei.id; else { fidMap[d.fid] = res.datei.id; anzahlDateien++; } }
          if (r.extra) for (const an of r.extra.annots || []) if (!it.annots.some(x => x.quote === an.quote && x.text === an.text && String(x.page) === String(an.page))) it.annots.push({ id: L.neueId('a'), fid: fidMap[an.fid] || '', page: an.page || '', quote: an.quote || '', text: an.text || '', color: an.color || 'yellow', t: an.t || L.jetzt() });
        };
        for (const z of zuordnung) { await anwenden(z.r, z.id, true); anzahlNeu++; }
        for (const z of zuAnhaengen) { await anwenden(z.r, z.a._id, false); angehaengt++; }
        for (const p of P.pdfs) { if (!p.ziel || p.ziel === '-') continue; stat.textContent = p.name; const res = await L.dateiBytesSpeichern(p.ziel, p.bytes, p.name, 'application/pdf', {}); if (!res.doppelt) anzahlDateien++; }
        await L.speichern();
        // Ziel: Selected oder Corpus, Flags aus einem SLR-Paket
        const flags = {}; for (const z of zuordnung) { const f = {}; if (O.ziel === 'selected') f.selected = true; if (O.ziel === 'corpus') f.corpus = true; const fl = z.r.extra && z.r.extra.flags; if (fl) { if (fl.selected) f.selected = true; if (fl.corpus) f.corpus = true; if (fl.color) { f.color = fl.color; f.tag = fl.tag || fl.color; } if (fl.comment) f.comment = fl.comment; } if (Object.keys(f).length) flags[z.id] = f; }
        if (Object.keys(flags).length) s.projectData.globalTags = await SLRData.bulkUpdateAnnotations(folder, flags);
        s.articles = SLRData.getArticles(s.projectData);
        m.zu(); app().navigate(O.ziel);      // die neuen Datensätze dort zeigen, wohin sie gelegt wurden (Initial, Selected oder Corpus)
        L.meldung(T(`${anzahlNeu} Datensätze importiert, ${angehaengt} vorhandenen Artikeln Material ergänzt, ${anzahlDateien} Dateien angehängt.`, `Imported ${anzahlNeu} records, added material to ${angehaengt} existing articles, attached ${anzahlDateien} files.`), false);
      } catch (e) { L.meldung(T('Import fehlgeschlagen: ', 'Import failed: ') + (e && e.message || e), true); if (bt) bt.disabled = false; stat.textContent = String(e && e.message || e); }
    }
    m.body.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (!b) return; if (b.dataset.do === 'wahl') $(m.body, '[data-in]').click(); else if (b.dataset.do === 'neu') { P.records = []; P.pdfs = []; P.quellen = []; start(); } else if (b.dataset.do === 'los') ausfuehren(); });
    m.body.addEventListener('change', e => { const t = e.target; if (t.matches('[data-in]')) { const f = [...t.files]; t.value = ''; lesen(f); } else if (t.dataset.o) { P.optionen[t.dataset.o] = t.value; if (t.dataset.o === 'sam') vorschau([]); } else if (t.dataset.pdf != null) P.pdfs[+t.dataset.pdf].ziel = t.value; });
    m.body.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.o === 'samNeu') P.optionen.samNeu = e.target.value; });
    m.body.addEventListener('dragover', e => { const z = e.target.closest('[data-dropzone]'); if (z) { e.preventDefault(); z.classList.add('lit-drop'); } });
    m.body.addEventListener('dragleave', e => { const z = e.target.closest('[data-dropzone]'); if (z) z.classList.remove('lit-drop'); });
    m.body.addEventListener('drop', e => { const z = e.target.closest('[data-dropzone]'); if (!z) return; e.preventDefault(); z.classList.remove('lit-drop'); lesen([...e.dataTransfer.files]); });
    start();
  }

  // ── Dubletten ─────────────────────────────────────────────────────────────────────────────────────
  const vollstaendig = a => { const it = L.item(a._id) || {}; return (K.normDoi(a.doi) ? 3 : 0) + (a.abstract ? 2 : 0) + (a.authors ? 1 : 0) + (a.publicationName ? 1 : 0) + (a.selected ? 2 : 0) + (a.corpus ? 2 : 0) + ((it.files || []).length ? 2 : 0) + ((it.notes || []).length ? 1 : 0) + (a.comment ? 1 : 0) + (a.tag && a.tag !== 'None' ? 1 : 0) + Math.min(2, (a.citedby || 0) / 100); };
  async function zusammenfuehren(primId, sekIds) {
    const b = L.bib(), s = app().state; const prim = L.artikel(primId); const p = L.item(primId, true); const upd = {};
    for (const sid of sekIds) {
      if (sid === primId) continue; const sec = L.artikel(sid); const si = L.item(sid); const sicherung = si ? JSON.parse(JSON.stringify(si)) : null;
      if (si) { for (const k of si.kw) if (!p.kw.some(x => x.toLowerCase() === k.toLowerCase())) p.kw.push(k); for (const c of si.coll) if (!p.coll.includes(c)) p.coll.push(c); p.notes.push(...si.notes); p.annots.push(...si.annots); p.files.push(...si.files); for (const [k, v] of Object.entries(si.meta || {})) if (!(k in p.meta)) p.meta[k] = v; delete b.items[sid]; }
      b.merged[sid] = { to: primId, at: L.jetzt(), backup: sicherung };
      if (sec) { const f = {}; if (sec.selected && !prim.selected) f.selected = true; if (sec.corpus && !prim.corpus) f.corpus = true; if (sec.comment && sec.comment !== prim.comment) f.comment = [prim.comment, sec.comment].filter(Boolean).join('\n—\n'); if ((!prim.tag || prim.tag === 'None') && sec.tag && sec.tag !== 'None') { f.tag = sec.tag; f.color = sec.color; } if (Object.keys(f).length) upd[primId] = Object.assign(upd[primId] || {}, f); }
    }
    await L.speichern(); if (Object.keys(upd).length) s.projectData.globalTags = await SLRData.bulkUpdateAnnotations(s.currentFolder, upd);
  }
  function dublettenDialog(opt) {
    const m = modal(T('Dubletten', 'Duplicates'), 'lit-dubletten'); const S = { zeig: 'offen' };
    const alle = () => (st().articles || []);
    function gruppen() {
      if (opt && opt.vorgabe && !S.vorgabeBenutzt) return [{ grund: 'manual', ids: opt.vorgabe.map(a => a._id) }];
      const b = L.bib(); return K.dubletten(alle().map(a => ({ id: a._id, satz: K.ausArtikel(a) })), b.ignoreDup);
    }
    const GRUND = { doi: T('gleiche DOI', 'same DOI'), title: T('gleicher Titel', 'same title'), fuzzy: T('sehr ähnlicher Titel (bitte prüfen)', 'very similar title (please check)'), manual: T('von Hand gewählt', 'chosen manually') };
    const sicher = g => g.grund !== 'manual' && !/(^|\+)fuzzy(\+|$)/.test(g.grund);
    function zeile(a, gi, checked) { const it = L.item(a._id) || { files: [], notes: [] }; return `<label class="lit-dz"><input type="radio" name="p${gi}" value="${esc(a._id)}"${checked ? ' checked' : ''}><span class="lit-dz-t"><b>${esc(a.title)}</b><small>${esc(K.personen(a.authors).slice(0, 3).map(p => p.family).join(', '))}${a.date ? ' · ' + esc(K.jahrVon(a.date)) : ''}${a.publicationName ? ' · ' + esc(a.publicationName) : ''}${a.doi ? ' · ' + esc(a.doi) : ''}</small><small class="lit-dz-f">${esc(a.source || '')}${a.selected ? ' · Selected' : ''}${a.corpus ? ' · Corpus' : ''}${a.tag && a.tag !== 'None' ? ' · ' + esc(a.tag) : ''}${it.files.length ? ' · ' + it.files.length + ' ' + esc(T('Datei(en)', 'file(s)')) : ''}${it.notes.length || a.comment ? ' · ' + esc(T('Notiz', 'note')) : ''}${a.abstract ? '' : ' · ' + esc(T('ohne Abstract', 'no abstract'))}</small></span></label>`; }
    function z() {
      const b = L.bib(); const gs = gruppen().map(g => ({ g, arts: g.ids.map(L.artikel).filter(Boolean) })).filter(x => x.arts.length > 1);
      const merged = Object.entries(b.merged || {});
      m.body.innerHTML = `<div class="lit-tabs" role="tablist"><button type="button" class="lit-tab" role="tab" data-z="offen" aria-selected="${S.zeig === 'offen'}">${esc(T('Gefunden', 'Found'))}<span class="lit-tab-n">${gs.length}</span></button><button type="button" class="lit-tab" role="tab" data-z="erledigt" aria-selected="${S.zeig === 'erledigt'}">${esc(T('Zusammengeführt', 'Merged'))}<span class="lit-tab-n">${merged.length}</span></button></div>` + (S.zeig === 'offen' ?
        `<p class="lit-hinweis">${esc(T('Erkannt werden gleiche DOI oder gleicher beziehungsweise sehr ähnlicher Titel (mit passendem Jahr und passender Erstautorschaft). Beim Zusammenführen bleibt der gewählte Datensatz sichtbar; Tags, Sammlungen, Notizen, Annotationen und Dateien der anderen wandern dorthin, Auswahl und Korpus werden vereinigt. Nichts wird aus dem Suchprotokoll gelöscht, und die Zusammenführung lässt sich rückgängig machen.', 'Detected: same DOI, or the same or a very similar title (with matching year and first author). When merging, the chosen record stays visible; the others’ tags, collections, notes, annotations and files move to it, Selected and Corpus are combined. Nothing is deleted from the search log, and a merge can be undone.'))}</p>
          ${gs.filter(x => sicher(x.g)).length ? `<div class="lit-knoepfe">${knopf(esc(T(`Alle sicheren zusammenführen (${gs.filter(x => sicher(x.g)).length}: gleiche DOI oder gleicher Titel)`, `Merge all certain ones (${gs.filter(x => sicher(x.g)).length}: same DOI or same title)`)), 'btn-secondary', 'data-do="alle"')}</div>` : ''}
          ${gs.length ? gs.map(({ g, arts }, gi) => { const best = arts.slice().sort((x, y) => vollstaendig(y) - vollstaendig(x))[0]; return `<section class="lit-dgruppe" data-gi="${gi}" data-sicher="${sicher(g) ? '1' : '0'}" data-ids="${esc(arts.map(a => a._id).join('\u0001'))}"><div class="lit-dgruppe-k"><span class="lit-chip lit-chip-plain">${esc(GRUND[g.grund.split('+')[0]] || g.grund)}</span><span>${esc(T('Behalten:', 'Keep:'))}</span></div>${arts.map(a => zeile(a, gi, a._id === best._id)).join('')}<div class="lit-knoepfe">${knopf(esc(T('Zusammenführen', 'Merge')), 'btn-primary', 'data-do="merge"')}${g.grund === 'manual' ? '' : knopf(esc(T('Keine Dubletten', 'Not duplicates')), 'btn-secondary', 'data-do="ignore"')}</div></section>`; }).join('') : `<p class="lit-leer">${esc(T('Keine Dubletten gefunden.', 'No duplicates found.'))}</p>`}`
        : (merged.length ? `<ul class="lit-liste">${merged.map(([sid, mm]) => { const sek = (mm.backup && mm.backup.meta ? '' : ''); const a = L.artikel(mm.to); return `<li class="lit-sam" data-sid="${esc(sid)}"><span class="lit-sam-n"><b>${esc(sid)}</b><small>${esc(T('zusammengeführt mit', 'merged into'))} ${esc(a ? a.title : mm.to)} · ${esc(datum(mm.at))}</small></span><span>${knopf(esc(T('Rückgängig', 'Undo')), 'btn-secondary', 'data-do="undo"')}</span></li>`; }).join('')}</ul><p class="lit-hinweis">${esc(T('„Rückgängig“ macht den Datensatz wieder sichtbar und stellt seine ursprünglichen Bibliotheksangaben wieder her. Was in der Zwischenzeit am behaltenen Datensatz ergänzt wurde, bleibt dort.', '“Undo” makes the record visible again and restores its original library data. Whatever was added to the kept record in the meantime stays there.'))}</p>` : `<p class="lit-leer">${esc(T('Noch nichts zusammengeführt.', 'Nothing merged yet.'))}</p>`));
    }
    m.body.addEventListener('click', async e => {
      const t = e.target.closest('.lit-tab'); if (t) { S.zeig = t.dataset.z; z(); return; }
      const bt = e.target.closest('[data-do]'); if (!bt) return; const w = bt.dataset.do; const b = L.bib();
      try {
        if (w === 'merge') { const sec = bt.closest('[data-gi]'); const ids = sec.dataset.ids.split('\u0001'); const prim = (sec.querySelector('input[type=radio]:checked') || {}).value; if (!prim) return; await zusammenfuehren(prim, ids.filter(x => x !== prim)); if (opt && opt.vorgabe) S.vorgabeBenutzt = true; await L.auffrischen(); L.meldung(T('Zusammengeführt.', 'Merged.'), false); z(); }
        else if (w === 'ignore') { const ids = bt.closest('[data-gi]').dataset.ids.split('\u0001'); for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) b.ignoreDup.push(K.paarKey(ids[i], ids[j])); await L.speichern(); z(); }
        else if (w === 'alle') { const secs = [...m.body.querySelectorAll('[data-gi][data-sicher="1"]')]; if (!secs.length || !confirm(T(`${secs.length} sichere Gruppen zusammenführen? Es wird jeweils der vollständigste Datensatz behalten. Unscharfe Treffer bleiben unberührt.`, `Merge ${secs.length} certain groups? The most complete record is kept in each. Fuzzy matches stay untouched.`))) return; for (const sec of secs) { const ids = sec.dataset.ids.split('\u0001'); const prim = (sec.querySelector('input[type=radio]:checked') || {}).value; if (prim) await zusammenfuehren(prim, ids.filter(x => x !== prim)); } await L.auffrischen(); L.meldung(T(`${secs.length} Gruppen zusammengeführt.`, `Merged ${secs.length} groups.`), false); z(); }
        else if (w === 'undo') { const sid = bt.closest('[data-sid]').dataset.sid; const mm = b.merged[sid]; if (mm && mm.backup) b.items[sid] = mm.backup; delete b.merged[sid]; await L.speichern(); await L.auffrischen(); L.meldung(T('Zusammenführung rückgängig gemacht.', 'Merge undone.'), false); z(); }
      } catch (err) { L.meldung(String(err && err.message || err), true); }
    });
    z();
  }

  Object.assign(L, { verwalten, dateiOeffnen, dateienAnhaengen, filterDialog, sammlungenDialog, stapelDialog, exportDialog, importDialog, dublettenDialog, modal, zusammenfuehren });
})();
