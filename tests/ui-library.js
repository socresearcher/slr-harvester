/* Interface check of the reference library: tree and path bar, editing details and abstract down to the stored file, notes, keywords,
   collections, attaching a PDF, the reader (page proportions, paging, marking text), dialogs, detail pane.
   Uses real clicks and input on the synthetic workspace. How to run: see workspace.js. Never run it on real data. */
window.__pruefeBibliothek = async function () {
  const warte = ms => new Promise(r => setTimeout(r, ms));
  const erg = []; const ok = (name, bed, info) => erg.push({ name, ok: !!bed, info: bed ? undefined : info });
  const L = window.SLRLit, app = window.SLRApp, K = L.K;
  const speicher = async () => JSON.parse(await (await (await (await (await SLRDataLocal.rootHandle.getDirectoryHandle('projects')).getDirectoryHandle(app.state.currentFolder)).getFileHandle('slr_library.json')).getFile()).text());
  const klick = el => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); };
  const tippe = (el, text) => { el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const taste = (el, key, o) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, o || {})));
  const karte = id => [...document.querySelectorAll('.article-list .article-item')].find(e => e.dataset.eid === id);

  await warte(1500);
  if (window.SLRLeiste) window.SLRLeiste.setzeModus('karte');      // die ersten Prüfungen arbeiten in der aufgeklappten Karte
  await app.openProject(app.state.projects[0].workspace_folder); app.navigate('articles'); await warte(900);
  const id = app.state.articles[7]._id;

  // Baum und Pfadleiste
  ok('Baum vorhanden', document.querySelector('.lit-nav .ln-baum') && document.querySelectorAll('.ln-zeile').length > 5, 'keine Zeilen');
  ok('Pfadleiste vorhanden', document.querySelector('.ln-leiste .ln-pfad'));
  const q = document.querySelector('.ln-query'); if (q) { const i = +q.dataset.i; klick(q); await warte(800); ok('Abfrage filtert die Liste', app.state.filter.runIndex === i && document.querySelector('.query-filter-banner'), 'runIndex ' + app.state.filter.runIndex); klick(document.querySelector('.ln-blatt[data-v="articles"]')); await warte(700); ok('„Initial“ hebt den Abfragefilter auf', app.state.filter.runIndex == null); }
  if (app.state.projects.length > 1) { const f2 = app.state.projects[1].workspace_folder; klick(document.querySelector(`.ln-p[data-p="${f2}"]`)); await warte(1500); ok('Projektwechsel über den Baum', app.state.currentFolder === f2 && app.state.filter.runIndex == null, app.state.currentFolder); await app.openProject(app.state.projects[0].workspace_folder); app.navigate('articles'); await warte(800); }

  // Angaben bearbeiten
  let c = karte(id); c.classList.add('expanded'); const zeile = () => karte(id).querySelector('.lit-row[data-k="container"] .lit-wert');
  klick(zeile()); await warte(100); let ed = karte(id).querySelector('.lit-edit'); ok('Feld öffnet sich zum Bearbeiten', ed);
  if (ed) { tippe(ed, 'Prüfzeitschrift'); taste(ed, 'Enter'); await warte(900); }
  ok('Angabe in der Bibliotheksdatei gespeichert', (await speicher()).items[id] && (await speicher()).items[id].meta.container === 'Prüfzeitschrift', JSON.stringify((await speicher()).items[id]));
  await warte(600); ok('Kopfzeile der Karte folgt der Änderung', karte(id).textContent.includes('Prüfzeitschrift'));

  // Abstract
  c = karte(id); c.classList.add('expanded'); klick(c.querySelector('[data-kp="abs-edit"]')); await warte(150); const ta = karte(id).querySelector('.lit-abs-edit'); ok('Abstract-Editor öffnet sich', ta);
  if (ta) { tippe(ta, 'Manuell ergänzter Abstract für die Prüfung.'); await warte(1300); ok('Abstract speichert beim Schreiben', (await speicher()).items[id].meta.abstract === 'Manuell ergänzter Abstract für die Prüfung.'); klick(karte(id).querySelector('[data-kp="abs-fertig"]')); await warte(400); ok('Abstract steht nach „Fertig“ in der Karte', karte(id).querySelector('.article-abstract').textContent.includes('Manuell ergänzter')); }

  // Notizen, Schlagwörter, Sammlung
  c = karte(id); klick(c.querySelector('[data-kp="note-add"]')); await warte(150); const nt = karte(id).querySelector('.lit-note-edit'); if (nt) { tippe(nt, 'Prüfnotiz'); await warte(1200); }
  ok('Notiz gespeichert', ((await speicher()).items[id].notes || []).some(n => n.text === 'Prüfnotiz'));
  const kw = karte(id).querySelector('[data-kp-kw]'); tippe(kw, 'prüf1, prüf2'); karte(id).querySelector('[data-kp-form="kw"]').requestSubmit(); await warte(800);
  ok('Schlagwörter gespeichert', (await speicher()).items[id].kw.length === 2);
  const sel = karte(id).querySelector('[data-kp="coll-add"]'); if (sel) { const b = L.bib(); if (!b.collections.length) { b.collections.push({ id: 'cpruef', name: 'Prüfsammlung' }); await L.speichern(); L.karteNeu(id); } const s2 = karte(id).querySelector('[data-kp="coll-add"]'); s2.value = s2.options[1].value; s2.dispatchEvent(new Event('change', { bubbles: true })); await warte(800); ok('Sammlung zugeordnet', (await speicher()).items[id].coll.length >= 1); }

  // Anhang, Leser
  const buf = await (await fetch('tests/testpaper.pdf')).arrayBuffer(); const inp = karte(id).querySelector('[data-kp-input]'); const dt = new DataTransfer(); dt.items.add(new File([buf], 'prüf.pdf', { type: 'application/pdf' })); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); await warte(1500);
  ok('PDF angehängt', karte(id).querySelectorAll('.lit-f2').length === 1);
  klick(karte(id).querySelector('.lit-f2-open')); await warte(2500); const ov = document.querySelector('.lit-leser'); ok('Leser öffnet', ov);
  if (ov) {
    if (ov.dataset.modus !== 'fortlaufend') { klick(ov.querySelector('[data-lr="modus"]')); await warte(1000); }      // der Leser merkt sich den Modus
    ok('Sechs Seiten', ov.querySelectorAll('.lr-s').length === 6);
    const ratio = e => e.offsetWidth / e.offsetHeight; const r = [...ov.querySelectorAll('.lr-s')].map(ratio); const soll = [595 / 842, 595 / 842, 842 / 595, 1, 595 / 842, 842 / 595];
    ok('Seitenverhältnis bleibt im Scrollmodus erhalten', r.every((x, i) => Math.abs(x - soll[i]) < 0.01), JSON.stringify(r));
    klick(ov.querySelector('[data-lr="modus"]')); await warte(1000); const b = ov.querySelector('.lr-buehne'); const s0 = [...ov.querySelectorAll('.lr-s')].find(e => !e.hidden);
    ok('Seitenmodus: ganze Seite im Bild, Verhältnis erhalten', s0 && s0.offsetHeight <= b.clientHeight && s0.offsetWidth <= b.clientWidth && Math.abs(ratio(s0) - 595 / 842) < 0.01);
    const ev = (t, x, y) => b.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1 }));
    const nr = () => ov.querySelector('[data-lr="nr"]').value; const wisch = async dx => { ev('pointerdown', 500, 300); for (let i = 1; i <= 6; i++) { ev('pointermove', 500 + dx * i / 6, 300); await warte(16); } ev('pointerup', 500 + dx, 300); await warte(700); };
    await wisch(-300); ok('Wischen nach links blättert vor', nr() === '2', nr()); await wisch(-300); await wisch(300); ok('Wischen nach rechts blättert zurück', nr() === '2', nr()); await wisch(40); ok('Kurzes Wischen blättert nicht', nr() === '2', nr());
    klick(ov.querySelector('[data-lr="zurueck"]')); await warte(700); const sp = [...ov.querySelectorAll('.lr-s:not([hidden]) .textLayer span')].find(s => /Bourdieu/.test(s.textContent));
    if (sp) { const rg = document.createRange(); rg.selectNodeContents(sp); const se = getSelection(); se.removeAllRanges(); se.addRange(rg); await warte(700); const fb = ov.querySelector('.lr-farbleiste'); ok('Farbleiste bei Markierung', fb); if (fb) { klick(fb.querySelector('[data-fa="yellow"]')); await warte(900); ok('Annotation mit Rechtecken gespeichert', (await speicher()).items[id].annots.some(a => a.rects && a.rects.length && a.fid && a.page === '1')); } } else ok('Textebene vorhanden', false, 'kein Text');
    taste(document.body, 'Escape'); await warte(500); ok('Leser schließt mit Esc', !document.querySelector('.lit-leser'));
  }

  // Dialog: Speichern-Knopf löst ein Absenden aus (früher stand type="submit" hinter type="button")
  L.verwalten(id, 'details'); await warte(300); const sb = [...document.querySelectorAll('.lit-modal button')].find(x => x.textContent.trim() === 'Speichern'); ok('Dialog: Speichern-Knopf ist ein Absende-Knopf', sb && sb.type === 'submit', sb && sb.type);
  const dta = document.querySelector('.lit-modal [data-f="volume"]'); if (dta && sb) { dta.value = '77'; klick(sb); await warte(800); ok('Dialog speichert', (await speicher()).items[id].meta.volume === '77'); }
  document.querySelector('.lit-x') && klick(document.querySelector('.lit-x'));


  // ── Detailleiste, Tags, Crossref, eine Datenstruktur (Auftrag vom 21.11.2026) ──────────────────────
  const R = window.SLRLeiste; ok('Detailleiste vorhanden', R && document.querySelector('.lit-leiste-r'));
  ok('Schalter Karten/Leiste in der Pfadleiste', document.querySelectorAll('[data-ln="modus"]').length === 2);
  R.setzeModus('leiste'); await warte(300); const ro = document.querySelector('.articles-view');
  ok('Modus „Leiste“ gesetzt', ro.classList.contains('lm-leiste') || ro.classList.contains('lm-sheet'), ro.className);
  const idL = app.state.articles[11]._id; const zl = [...document.querySelectorAll('.article-list .article-item')].find(e => e.dataset.eid === idL);
  zl.querySelector('.article-title').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); await warte(500);
  ok('Klick auf den Artikel zeigt ihn in der Leiste', R.auswahl() === idL && document.querySelector('.lit-leiste-r [data-lit-pane]'), R.auswahl());
  ok('Karte klappt in der Leiste nicht auf', !zl.classList.contains('expanded'));
  const sek = [...document.querySelectorAll('.lit-leiste-r .lit-sec')].map(d => d.dataset.sec); ok('Abschnitte der Leiste', ['autoren', 'info', 'quelle', 'tags', 'files', 'notes', 'ids', 'cite'].every(k => sek.includes(k)), sek.join(','));
  const lei = () => document.querySelector('.lit-leiste-r');
  // Angabe in der Leiste bearbeiten
  klick(lei().querySelector('.lit-row[data-k="container"] .lit-wert')); await warte(100); const edl = lei().querySelector('.lit-edit'); if (edl) { tippe(edl, 'Leistenjournal'); taste(edl, 'Enter'); await warte(900); }
  ok('Angabe aus der Leiste gespeichert', (await speicher()).items[idL] && (await speicher()).items[idL].meta.container === 'Leistenjournal');
  await warte(1100); ok('Kopf der Leiste und Karte in der Liste folgen', lei().querySelector('.lr2-m').textContent.includes('Leistenjournal') && zl.isConnected === false || [...document.querySelectorAll('.article-list .article-item')].find(e => e.dataset.eid === idL).textContent.includes('Leistenjournal'));
  // Tags
  const tf = lei().querySelector('[data-kp-form="kw"]'); tippe(tf.querySelector('[data-kp-kw]'), '#prüfa #prüfb, prüf c d'); tf.requestSubmit(); await warte(800);
  ok('Mehrere Tags auf einmal (Hashtag, Komma, Leerzeichen im Tag)', JSON.stringify((await speicher()).items[idL].kw) === JSON.stringify(['prüfa', 'prüfb', 'prüf c d']), JSON.stringify((await speicher()).items[idL].kw));
  const vorKw = JSON.stringify(L.item(idL).kw); const vorKat = app.state.articles.find(a => a._id === idL).color;
  await app.autoTagByJournal(true); await warte(1200);
  ok('Auto-Tag lässt eigene Tags unberührt', JSON.stringify(L.item(idL).kw) === vorKw && JSON.stringify((await speicher()).items[idL].kw) === vorKw);
  app.navigate('articles'); await warte(800); const tn = document.querySelector('.ln-tag[data-t="prüfa"]'); ok('Tag steht im Baum', tn);
  if (tn) { klick(tn); await warte(900); ok('Tag im Baum filtert die Liste', L.FILT.tags.includes('prüfa') && document.querySelectorAll('.article-list .article-item').length === 1); const tn2 = document.querySelector('.ln-tag[data-t="prüfb"]'); klick(tn2); await warte(900); ok('Zwei Tags filtern mit UND', L.FILT.tags.length === 2 && document.querySelectorAll('.article-list .article-item').length === 1); L.FILT.tags = []; }
  // Crossref (mit nachgebauter Antwort) und eine Datenstruktur für Zitate und Exporte
  const fetchAlt = window.fetch; let crAnfragen = 0; window.fetch = function (u, o) { if (String(u).includes('api.crossref.org/works/')) { crAnfragen++; const msg = { type: 'journal-article', title: ['Prüftitel'], author: [{ given: 'Anna', family: 'Muster', ORCID: 'http://orcid.org/0000-0001-2345-6789', affiliation: [{ name: 'Universität Wien, Österreich' }] }, { given: 'Bernd', family: 'Beispiel' }], 'container-title': ['Leistenjournal'], issued: { 'date-parts': [[2021, 3, 1]] }, volume: '14', issue: '2', page: '55-70', publisher: 'Prüfverlag', ISSN: ['1234-5678'], subject: ['Soziologie'], language: 'de', 'references-count': 40, 'is-referenced-by-count': 3 }; return Promise.resolve(new Response(JSON.stringify({ message: msg }), { status: 200, headers: { 'Content-Type': 'application/json' } })); } return fetchAlt.apply(this, arguments); };
  try {
    const idC = app.state.articles[11]._id; const a0 = L.artikel(idC);
    const it0 = L.item(idC, true); delete it0.src; it0.meta = {}; L.metaAuf(a0, {}); L.litAktualisieren(a0, it0);      // wiederholbar: Stand ohne frühere Abrufe
    await L.feldSetzen(idC, { doi: '10.5555/pruef.1', authors: 'Muster, A.; Beispiel, B.' }); await warte(300); R.waehle(idC, { oeffnen: false }); await warte(300);
    const bq = lei().querySelector('[data-kp="cr-abruf"], [data-kp="cr-empfohlen"]'); ok('Crossref-Abruf in „Quelle und Qualität“ angeboten', bq);
    klick(lei().querySelector('[data-kp="cr-abruf"]')); await warte(1200);
    ok('Crossref abgerufen und als Quelldaten abgelegt', crAnfragen === 1 && (await speicher()).items[idC].src && (await speicher()).items[idC].src.crossref && (await speicher()).items[idC].src.crossref.autoren.length === 2, 'Anfragen ' + crAnfragen);
    ok('Abgleich zeigt Unterschiede', lei().querySelectorAll('.lit-abg tbody tr').length >= 4, lei().querySelectorAll('.lit-abg tbody tr').length);
    ok('Vor dem Übernehmen steht nichts davon im gespeicherten Satz', !(L.item(idC).meta.volume));
    klick(lei().querySelector('[data-kp="cr-empfohlen"]')); await warte(1200);
    const m = (await speicher()).items[idC].meta;
    ok('Empfohlenes übernommen (leere Felder, Vornamen), Abweichendes nicht', m.volume === '14' && m.pages === '55–70' && /Anna/.test(m.authors) && m.title === undefined, JSON.stringify(m));
    ok('Autor:innen mit ORCID und Einrichtung in der Leiste', /ORCID/.test(lei().querySelector('[data-sec="autoren"]').textContent) && /Wien/.test(lei().querySelector('[data-sec="autoren"]').textContent));
    // Eine Datenstruktur: Karte, Zitate, Literaturverzeichnis, BibTeX, RIS, CSV, CSL, Zotero lesen denselben Satz
    const a1 = L.artikel(idC), S = K.ausArtikel(a1); const apa = K.alsText(K.eintrag('apa', S)), chi = K.alsText(K.eintrag('chicago', S)), har = K.alsText(K.eintrag('harvard', S)), mla = K.alsText(K.eintrag('mla', S));
    ok('Zitate enthalten Band, Heft und Seiten aus dem Satz', [apa, chi, har, mla].every(t => /14/.test(t) && /55/.test(t) && /70/.test(t)), apa);
    const bib = window.SLRViews.toBib([a1]), ris = window.SLRViews.toRis([a1]), zot = window.SLRViews.zoteroEintrag(a1);
    ok('BibTeX der Liste hat Band, Heft, Seiten, Verlag und Vornamen', ['volume = {14}', 'number = {2}', 'pages = {55--70}', 'publisher = {Prüfverlag}', 'Muster, Anna'].every(x => bib.includes(x)));
    ok('RIS der Liste hat VL, IS, SP, EP, PB und Vornamen', ['VL  - 14', 'IS  - 2', 'SP  - 55', 'EP  - 70', 'PB  - Prüfverlag', 'AU  - Muster, Anna'].every(x => ris.includes(x)));
    ok('Zotero-Eintrag hat Band, Heft, Seiten', zot.volume === '14' && zot.issue === '2' && zot.pages === '55-70' && zot.creators[0].firstName === 'Anna', JSON.stringify(zot));
    const dialogBib = K.bibSchreiben([{ id: idC, satz: S, kw: [] }]), dialogRis = K.risSchreiben([{ id: idC, satz: S, kw: [] }]);
    const feld = (t, f) => (new RegExp('\\b' + f + ' = \\{([^}]*)\\}').exec(t) || [])[1]; ok('Dialog-Export und Listen-Export stimmen in Band, Heft, Seiten, Autor:innen überein', ['volume', 'number', 'pages', 'author', 'publisher'].every(f => feld(dialogBib, f) === feld(bib, f)), ['volume', 'number', 'pages', 'author'].map(f => feld(dialogBib, f) + '|' + feld(bib, f)).join(' ; '));
    // CSV der Liste über das Exportmenü
    const blobs = []; const oc = URL.createObjectURL; URL.createObjectURL = b => { blobs.push(b); return oc.call(URL, b); }; const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) return; return ac.call(this); };
    app.navigate('articles'); await warte(800); klick(document.querySelector('#export-list-btn')); await warte(300); const mi = [...document.querySelectorAll('.toolbar-popup-item')].find(x => /\.csv/.test(x.textContent)); if (mi) { klick(mi); await warte(400); }
    URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac; const csv = blobs.length ? await blobs[blobs.length - 1].text() : ''; const kopf = csv.split('\n')[0]; ok('CSV der Liste: bisherige Spalten bleiben, neue kommen am Ende', /^eid,title,authors,journal,date,year,citedby,doi,abstract,tag,color,selected,corpus,source,docType,itemType,editors,volume,issue,pages,publisher/.test(kopf), kopf.slice(0, 200));
  } finally { window.fetch = fetchAlt; }
  // Dialoge: Tags verwalten und Datenprüfung (mit echten Klicks)
  L.tagsDialog(); await warte(300); const tl = document.querySelectorAll('.lit-modal .lit-tagliste li'); ok('Dialog „Tags verwalten“ listet die Tags', tl.length >= 3, tl.length); klick(document.querySelector('.lit-x')); await warte(200);
  L.qualitaetDialog({ liste: app.state.articles }); await warte(700); ok('Dialog „Daten prüfen“ zeigt Zahlen und Speicher', document.querySelectorAll('.lit-modal .lit-qt tr').length >= 6 && /Speicher|Storage/.test(document.querySelector('.lit-modal').textContent)); klick(document.querySelector('.lit-x')); await warte(200);

  // ── Dokumenttypen, Symbol links, Zähler am Knopf (Auftrag vom 21.11.2026, dritter Durchgang) ──────────
  R.setzeModus('karte'); app.navigate('articles'); await warte(800);
  const kartenListe = () => [...document.querySelectorAll('.article-list .article-item')];
  const idT = app.state.articles[13]._id; const kt = () => kartenListe().find(e => e.dataset.eid === idT);
  ok('Typ-Symbol links in jeder Karte', kartenListe().length > 0 && kartenListe().every(e => e.querySelector('.lit-typ-ic svg')));
  ok('Typ-Symbol ist keine Schaltfläche und trägt den Namen', (() => { const s = kt().querySelector('.lit-typ-ic'); return s && s.tagName === 'SPAN' && !s.closest('button') && /Dokumenttyp|Document type/.test(s.getAttribute('aria-label')) && s.title; })());
  ok('Alle Typen haben ein eigenes Symbol', new Set(Object.values(L.TYP_INFO).map(x => x[2])).size === K.TYPEN.length && K.TYPEN.every(t => L.TYP_INFO[t]), K.TYPEN.length);
  ok('Typ-Auswahl in Gruppen', document.createElement('select') && /optgroup/.test(L.typOptionen('book')) && (L.typOptionen('book').match(/<option/g) || []).length === K.TYPEN.length);
  for (const t of ['interview', 'collection', 'podcast', 'legislation']) { await L.feldSetzen(idT, { type: t }); L.nachBearbeiten(idT); L.karteNeu(idT); await warte(150); if (kt().querySelector('.lit-typ-ic').dataset.typ !== t) { ok('Symbol folgt dem Typ ' + t, false, kt().querySelector('.lit-typ-ic').dataset.typ); } }
  ok('Symbol folgt dem Typ (Interview, Sammelband, Podcast, Gesetz)', kt().querySelector('.lit-typ-ic').dataset.typ === 'legislation');
  const zi = window.SLRViews.zoteroEintrag(L.artikel(idT)); ok('Zotero-Typ folgt dem Datensatz (Gesetz → statute)', zi.itemType === 'statute', zi.itemType);
  await L.feldSetzen(idT, { type: 'article-magazine', container: 'Magazinname' }); const zm = window.SLRViews.zoteroEintrag(L.artikel(idT)); ok('Magazinartikel: Zotero magazineArticle mit publicationTitle', zm.itemType === 'magazineArticle' && zm.publicationTitle === 'Magazinname', JSON.stringify(zm).slice(0, 160));
  await L.feldSetzen(idT, { type: 'article-journal' }); L.karteNeu(idT); await warte(200);
  // Zähler: Symbol bleibt mittig, Zähler oben rechts, nichts überlagert
  for (const f0 of ((L.item(idT) || {}).files || []).slice()) await L.dateiLoeschen(idT, f0.id); L.karteNeu(idT); await warte(150);      // wiederholbar
  const dateiK = () => kt().querySelector('[data-action="lit-open"]'); const zentrum = b => { const s = b.querySelector('svg').getBoundingClientRect(), q = b.getBoundingClientRect(); return Math.hypot((s.left + s.width / 2) - (q.left + q.width / 2), (s.top + s.height / 2) - (q.top + q.height / 2)); };
  kt().classList.add('expanded'); await warte(100); const vorZ = zentrum(dateiK()); ok('Knopf ohne Zähler: Symbol exakt mittig', vorZ < 0.6, vorZ); const posVor = dateiK().querySelector('svg').getBoundingClientRect();
  const dtn = new DataTransfer(); for (let i = 0; i < 3; i++) dtn.items.add(new File(['x' + i + Math.random()], 'z' + i + '.txt', { type: 'text/plain' })); const inpZ = kt().querySelector('[data-kp-input]'); kt().classList.add('expanded'); inpZ.files = dtn.files; inpZ.dispatchEvent(new Event('change', { bubbles: true })); await warte(1500);
  const zb = dateiK(), zn = zb.querySelector('.lit-n'); ok('Zähler zeigt die Zahl der Dateien', zn && zn.textContent === '3', zn && zn.textContent);
  const posNach = zb.querySelector('svg').getBoundingClientRect(); ok('Zähler verschiebt das Symbol nicht', Math.abs(posNach.left - posVor.left) < 0.6 && Math.abs(posNach.top - posVor.top) < 0.6 && zentrum(zb) < 0.6, JSON.stringify([posVor.left, posNach.left]));
  const kb = zb.getBoundingClientRect(), nb = zn.getBoundingClientRect(); ok('Zähler sitzt oben rechts am Knopf', nb.top < kb.top + 4 && nb.right > kb.right - 6 && nb.left > kb.left + kb.width / 2, JSON.stringify([nb.top - kb.top, kb.right - nb.right]));
  const nachbar = [...kt().querySelectorAll('.article-tag-row-actions .badge')].filter(x => x !== zb).map(x => x.getBoundingClientRect()); const txt = [...kt().querySelectorAll('.article-title, .article-meta-line')].map(x => x.getBoundingClientRect());
  ok('Zähler überdeckt weder Nachbarknöpfe noch Text', ![...nachbar, ...txt].some(q => !(nb.right <= q.left || nb.left >= q.right || nb.bottom <= q.top || nb.top >= q.bottom)));
  ok('Alle Knöpfe der Zeile gleich groß und mittig', (() => { const bs = [...kt().querySelectorAll('.article-tag-row-actions .badge')].filter(b => b.querySelector('svg') && b.getBoundingClientRect().width); const w0 = bs[0].getBoundingClientRect().width; return bs.length >= 3 && bs.every(b => Math.abs(b.getBoundingClientRect().width - w0) < 1.5 && Math.abs(b.getBoundingClientRect().height - w0) < 1.5 && zentrum(b) < 0.8); })());
  ok('Zähler hat keine Aufgabe (Klick darauf öffnet die Verwaltung)', !!zn.closest('[data-action="lit-open"]') && getComputedStyle(zn).pointerEvents === 'none');
  ok('Zähler ab 100 als 99+', L.knopf({ _lit: { nf: 105, kw: [], coll: [], nn: 0, na: 0 } }).includes('99+'));
  const fidZ = L.item(idT).files[0].id; await L.dateiLoeschen(idT, fidZ); L.karteNeu(idT); ok('Zähler folgt dem Löschen (2)', dateiK().querySelector('.lit-n') && dateiK().querySelector('.lit-n').textContent === '2');
  R.setzeModus('karte'); localStorage.removeItem('slr-detail-mode');

  const n = erg.filter(e => !e.ok).length; return { geprueft: erg.length, fehler: n, einzelheiten: erg.filter(e => !e.ok), alle: erg.map(e => (e.ok ? 'ok   ' : 'FEHL ') + e.name) };
};
