/**
 * SLR Harvester Web — The opened article card as a place to edit: abstract, details, attachments,
 * notes, tags and collections, citation. Saved in slr_library.json, never in the
 * search log. If saving fails the text stays in the field and a message says so.
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L || L.karteVersion) return; L.karteVersion = 2;
  const { K, T, esc, IC } = L;
  const STIL_NAMEN = { apa: 'APA 7', chicago: 'Chicago (author-date)', harvard: 'Harvard', mla: 'MLA 9' };
  const FARBEN = { yellow: '#f5d142', green: '#5ec27a', blue: '#5aa7f0', pink: '#ee7fb0', orange: '#f29b4b' };
  const typName = t => (L.typName ? L.typName(t) : t);
  const NAMEN = { title: T('Titel', 'Title'), authors: T('Autor:innen', 'Authors'), editors: T('Herausgeber:innen', 'Editors'), container: T('Zeitschrift / Buch', 'Journal / book'), date: T('Datum', 'Date'), volume: T('Band', 'Volume'), issue: T('Heft', 'Issue'), pages: T('Seiten', 'Pages'), publisher: T('Verlag', 'Publisher'), place: T('Ort', 'Place'), edition: T('Auflage', 'Edition'), doi: 'DOI', url: 'URL', isbn: 'ISBN', issn: 'ISSN', language: T('Sprache', 'Language') };
  const HINWEIS = { authors: 'Family, G.; Family2, G2.', date: T('JJJJ oder JJJJ-MM-TT', 'YYYY or YYYY-MM-DD'), pages: '12–34', doi: '10.1000/xyz', url: 'https://…', language: 'en' };
  const FELDER = ['title', 'authors', 'container', 'date', 'volume', 'issue', 'pages', 'publisher', 'place', 'edition', 'editors', 'doi', 'url', 'isbn', 'issn', 'language'];
  const IMMER = new Set(['title', 'authors', 'container', 'date', 'doi']);
  const MEHRZEILIG = new Set(['title', 'authors', 'editors']);
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
  const datum = s => String(s || '').slice(0, 10);
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* ignore */ } } };
  const SEC_KEY = 'slr-lit-sections';
  const secPref = () => { try { return JSON.parse(ls.get(SEC_KEY, '{}')) || {}; } catch (_) { return {}; } };
  const secOffen = (k, vorgabe) => { const p = secPref(); return k in p ? !!p[k] : vorgabe; };
  const st = () => (window.SLRApp && window.SLRApp.state) || {};
  const speicherOk = () => L.verfuegbar();
  const app2 = () => window.SLRApp;
  const leerItem = () => ({ files: [], notes: [], annots: [], kw: [], coll: [], meta: {} });
  const I = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    stift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 20 4-1 11-11a2.1 2.1 0 0 0-3-3L5 16z"/></svg>',
    mehr: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/></svg>',
    extern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
  };

  // ── Bausteine ───────────────────────────────────────────────────────────────────────────────────
  const sec = (key, titel, n, body, vorgabeOffen, aktion) => `<details class="lit-sec" data-sec="${key}"${secOffen(key, vorgabeOffen) ? ' open' : ''}><summary><span class="lit-sec-t">${esc(titel)}</span>${n ? `<span class="lit-sec-n">${n}</span>` : ''}${aktion || ''}</summary><div class="lit-sec-body">${body}</div></details>`;
  const aktion = (was, text, titel) => `<button type="button" class="lit-sec-a" data-kp="${was}" title="${esc(titel || text)}">${I.plus}<span>${esc(text)}</span></button>`;

  // Kürzungsvermerk: Der Datensatz war ausgedünnt und wurde später neu abgerufen (SLRData.markRestored)
  const vermerk = a => a._restored ? `<p class="article-restored">${esc(T(`Am ${a._pruned} ausgedünnt, am ${a._restored} neu abgerufen. Der Text kann vom ursprünglichen Suchergebnis abweichen.`, `Thinned out on ${a._pruned}, fetched again on ${a._restored}. The text may differ from the original search result.`))}</p>` : '';
  function abstractInnen(a) {
    return a.abstract
      ? `<div class="article-abstract">${esc(a.abstract)}</div>${vermerk(a)}`
      : `<div class="article-abstract no-abstract">${esc(T('Kein Abstract vorhanden.', 'No abstract available.'))}</div>`;
  }
  function abstractBlock(a) {
    const kann = speicherOk(), geaendert = !!(a._lit && a._lit.meta && 'abstract' in a._lit.meta);
    const knopf = kann ? `<button type="button" class="lit-sec-a lit-abs-a" data-kp="abs-edit" title="${esc(a.abstract ? T('Abstract bearbeiten', 'Edit abstract') : T('Abstract hinzufügen', 'Add abstract'))}">${a.abstract ? I.stift : I.plus}<span>${esc(a.abstract ? T('Bearbeiten', 'Edit') : T('Hinzufügen', 'Add'))}</span></button>` : '';
    return `<div class="article-detail-block lit-abs" data-lit-abs data-id="${esc(a._id)}">
      <div class="article-detail-head article-detail-head-inline"><span class="article-detail-title">Abstract${geaendert ? ` <em class="lit-eigen" title="${esc(T('Von dir ergänzt oder geändert (die Quelle bleibt unverändert)', 'Added or changed by you (the source stays unchanged)'))}">${esc(T('eigener Text', 'your text'))}</em>` : ''}</span>${a.abstract ? `<button type="button" class="article-speak-btn" data-action="speak-abstract" title="${esc(T('Abstract vorlesen', 'Read this abstract aloud'))}">${SLRIcons.speaker}<span class="article-speak-label">${esc(T('Vorlesen', 'Read aloud'))}</span></button>` : ''}${knopf}</div>
      <div data-abs-inhalt>${abstractInnen(a)}</div></div>`;
  }

  function zeile(k, a, cur, orig) {
    cur = cur || K.ausArtikel(a); orig = orig || K.ausArtikel(L.urspruenglich(a)); const v = cur[k] || '', g = String(v) !== String(orig[k] || ''), leer = !v;
    const ext = k === 'doi' && v ? `<a class="lit-ext" href="https://doi.org/${esc(K.normDoi(v))}" target="_blank" rel="noopener" aria-label="${esc(T('DOI öffnen', 'Open DOI'))}" title="${esc(T('DOI öffnen', 'Open DOI'))}">${I.extern}</a>` : (k === 'url' && /^https?:\/\//i.test(v) ? `<a class="lit-ext" href="${esc(v)}" target="_blank" rel="noopener" aria-label="${esc(T('Adresse öffnen', 'Open link'))}">${I.extern}</a>` : '');
    return `<div class="lit-row${g ? ' lit-geaendert' : ''}" data-k="${k}"><div class="lit-k">${esc(NAMEN[k])}${g ? ` <em title="${esc(T('Weicht von der Quelle ab', 'Differs from the source'))}">●</em>` : ''}</div><div class="lit-v${leer ? ' lit-v-leer' : ''}"><span class="lit-wert" role="button" tabindex="0" data-kp="edit" aria-label="${esc(T('Bearbeiten: ', 'Edit: ') + NAMEN[k])}">${leer ? `<span class="lit-plus">${esc(T('hinzufügen', 'add'))}</span>` : esc(v)}</span>${ext}</div></div>`;
  }
  function infoBody(a) {
    const cur = K.ausArtikel(a), orig = K.ausArtikel(L.urspruenglich(a)), mehr = ls.get('slr-lit-more', '0') === '1';
    const kann = speicherOk(), geaendert = !!(a._lit && Object.keys(a._lit.meta || {}).length);
    const typ = `<div class="lit-row" data-k="type"><div class="lit-k">${esc(T('Typ', 'Type'))}</div><div class="lit-v"><span class="lit-typ-vor">${L.typSvg(cur.type)}</span><select class="filter-select lit-typ" data-kp="typ" aria-label="${esc(T('Typ', 'Type'))}"${kann ? '' : ' disabled'}>${L.typOptionen(cur.type)}</select></div></div>`;
    const zs = FELDER.filter(k => IMMER.has(k) || cur[k] || mehr).map(k => zeile(k, a, cur, orig)).join('');
    const fuss = `<div class="lit-info-fuss">${kann ? `<button type="button" class="lit-sec-a" data-kp="mehr">${esc(mehr ? T('Weniger Felder', 'Fewer fields') : T('Alle Felder zeigen', 'Show all fields'))}</button>` : ''}${kann ? `<button type="button" class="lit-sec-a" data-kp="crossref">${esc(T('Aus Crossref ergänzen', 'Complete from Crossref'))}</button>` : ''}<button type="button" class="lit-sec-a" data-kp="dialog">${esc(T('Alles bearbeiten …', 'Edit everything …'))}</button>${kann && geaendert ? `<button type="button" class="lit-sec-a lit-sec-gefahr" data-kp="reset">${esc(T('Auf Quellwerte zurücksetzen', 'Reset to source values'))}</button>` : ''}</div>`;
    return `<div class="lit-info${kann ? '' : ' lit-nurlesen'}">${typ}${zs}</div>${fuss}${kann ? '' : `<p class="lit-hinweis">${esc(T('Bearbeiten braucht einen lokalen Ordner (nicht Cloud Sync).', 'Editing needs a local folder (not Cloud Sync).'))}</p>`}`;
  }
  function dateiZeile(f, it) {
    const na = it.annots.filter(x => x.fid === f.id).length, pdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    return `<li class="lit-f2" data-fid="${esc(f.id)}"><button type="button" class="lit-f2-open" data-kp="file-open" title="${esc(T('Öffnen', 'Open'))}: ${esc(f.name)}"><span class="lit-f2-i${pdf ? ' lit-f2-pdf' : ''}">${pdf ? 'PDF' : IC.clip}</span><span class="lit-f2-n"><b>${esc(f.name)}</b><small>${esc(kb(f.size))} · ${esc(datum(f.added))}${na ? ` · ${na} ${esc(na === 1 ? T('Annotation', 'annotation') : T('Annotationen', 'annotations'))}` : ''}</small></span></button><button type="button" class="lit-f2-m" data-kp="file-menu" aria-haspopup="menu" aria-label="${esc(T('Weitere Aktionen', 'More actions'))}">${I.mehr}</button></li>`;
  }
  function filesBody(a, it) {
    const kann = speicherOk();
    return `${it.files.length ? `<ul class="lit-files2">${it.files.map(f => dateiZeile(f, it)).join('')}</ul>` : `<p class="lit-leer">${esc(T('Noch keine Dateien angehängt.', 'No files attached yet.'))}</p>`}${kann ? `<div class="lit-dropzone2" data-kp-drop><button type="button" class="lit-sec-a" data-kp="file-add">${I.plus}<span>${esc(T('Datei anhängen', 'Attach file'))}</span></button><small>${esc(T(`PDF, Notizen, Tabellen … bis ${L.MAX_DATEI / 1048576} MB, oder hierher ziehen`, `PDF, notes, tables … up to ${L.MAX_DATEI / 1048576} MB, or drop here`))}</small><input type="file" multiple hidden data-kp-input></div>` : ''}`;
  }
  const notizHtml = n => `<li class="lit-n2" data-nid="${esc(n.id)}"><div class="lit-n2-text" data-lit-box data-kp="note-edit" tabindex="0" role="button" aria-label="${esc(T('Notiz bearbeiten', 'Edit note'))}">${esc(n.text)}</div><div class="lit-n2-fuss"><small>${esc(datum(n.u || n.t))}</small><button type="button" class="lit-sec-a lit-sec-gefahr" data-kp="note-weg" aria-label="${esc(T('Notiz löschen', 'Delete note'))}">${esc(T('Löschen', 'Delete'))}</button></div></li>`;
  function notesBody(a, it) {
    const kann = speicherOk();
    const ns = it.notes.map(notizHtml).join('');
    const as = it.annots.slice().sort((x, y) => (x.fid || '').localeCompare(y.fid || '') || (parseInt(x.page, 10) || 0) - (parseInt(y.page, 10) || 0)).map(x => { const f = it.files.find(q => q.id === x.fid);
      return `<li class="lit-a2" data-aid="${esc(x.id)}" style="--ann:${FARBEN[x.color] || FARBEN.yellow}">${x.quote ? `<blockquote>${esc(x.quote)}</blockquote>` : ''}${x.text ? `<div class="lit-a2-t">${esc(x.text)}</div>` : ''}<div class="lit-a2-f"><button type="button" class="lit-sec-a" data-kp="ann-open" ${f ? '' : 'disabled'} title="${esc(f ? f.name : '')}">${esc(f ? T('S. ', 'p. ') + (x.page || '–') + ' · ' + f.name : T('Ohne Datei', 'No file'))}</button><button type="button" class="lit-sec-a lit-sec-gefahr" data-kp="ann-weg" aria-label="${esc(T('Annotation löschen', 'Delete annotation'))}">${esc(T('Löschen', 'Delete'))}</button></div></li>`; }).join('');
    return `<ul class="lit-notes2" data-notes>${ns}</ul>${it.notes.length ? '' : `<p class="lit-leer" data-notes-leer>${esc(T('Noch keine Notizen.', 'No notes yet.'))}</p>`}${as ? `<h5 class="lit-h5">${esc(T('Annotationen', 'Annotations'))}</h5><ul class="lit-annots2">${as}</ul>` : ''}`;
  }
  const chip = (txt, was, wert, icon) => `<span class="lit-chip2">${icon || ''}<button type="button" class="lit-chip2-t" data-kp="${was}-filter" data-w="${esc(wert)}" title="${esc(T('Liste danach filtern', 'Filter the list by this'))}">${esc(txt)}</button><button type="button" class="lit-chip2-x" data-kp="${was}-weg" data-w="${esc(wert)}" aria-label="${esc(T('Entfernen: ', 'Remove: ') + txt)}">${IC.close}</button></span>`;
  const tagChip = k => `<span class="lit-chip2 lit-chip-tag"><button type="button" class="lit-chip2-t" data-kp="kw-filter" data-w="${esc(k)}" title="${esc(T('Liste danach filtern', 'Filter the list by this'))}">#${esc(k)}</button><button type="button" class="lit-chip2-x" data-kp="kw-weg" data-w="${esc(k)}" aria-label="${esc(T('Tag entfernen: ', 'Remove tag: ') + k)}">${IC.close}</button></span>`;
  const lc = s => String(s || '').toLowerCase();
  function kategorien() {
    const pd = st().projectData || {}, cfg = pd.tagsConfig || {}, al = pd.tagAliases || {}; return Object.keys(cfg).map(k => ({ k, name: k === 'None' ? T('Keine', 'None') : (al[k] || k) }));
  }
  // One suggestion list for all cards, filled when a tag field gets the focus
  let tagNames = [];
  document.addEventListener('focusin', e => {
    if (!e.target.matches || !e.target.matches('[data-kp-kw]')) return;
    let d = document.getElementById('lit-kwl'); if (!d) { d = document.createElement('datalist'); d.id = 'lit-kwl'; document.body.appendChild(d); }
    d.innerHTML = tagNames.map(n => `<option value="${esc(n)}"></option>`).join('');
  });
  function tagsBody(a, it) {
    const b = L.bib() || { collections: [] }, kann = speicherOk(); const alle = L.tagsAlle ? L.tagsAlle() : [];
    const eigene = it.kw.map(tagChip).join(''), samm = it.coll.map(c => chip(L.sammlungName(c), 'coll', c, IC.folder)).join('');
    const rest = b.collections.filter(c => !it.coll.includes(c.id)); const vorschlag = alle.filter(t => !it.kw.some(x => lc(x) === lc(t.name))).slice(0, 8);
    const kat = kategorien(), cur = (a.color && a.color !== 'None') ? a.color : 'None';
    return `<h5 class="lit-h5">${esc(T('Eigene Tags', 'Your tags'))}</h5>
      <div class="lit-chips2" data-tags>${eigene || `<span class="lit-leer">${esc(T('Noch keine Tags.', 'No tags yet.'))}</span>`}</div>
      ${kann ? (tagNames = alle.map(t => t.name), '') || `<form class="lit-tagform" data-kp-form="kw" autocomplete="off"><input class="form-input" list="lit-kwl" data-kp-kw placeholder="${esc(T('#tag hinzufügen (mehrere mit Komma oder #)', 'Add #tag (several with comma or #)'))}" aria-label="${esc(T('Tag', 'Tag'))}" enterkeyhint="done" autocapitalize="none"><button type="submit" class="btn-secondary">${esc(T('Hinzufügen', 'Add'))}</button></form>
      ${vorschlag.length ? `<div class="lit-vorschlag" aria-label="${esc(T('Vorhandene Tags', 'Existing tags'))}">${vorschlag.map(t => `<button type="button" class="lit-hash" data-kp="tag-q" data-w="${esc(t.name)}" title="${esc(T('Tag hinzufügen', 'Add tag'))} (${t.n})">#${esc(t.name)}</button>`).join('')}</div>` : ''}` : ''}
      <h5 class="lit-h5">${esc(T('Sammlungen', 'Collections'))}</h5>
      <div class="lit-chips2">${samm || `<span class="lit-leer">${esc(T('In keiner Sammlung.', 'In no collection.'))}</span>`}</div>${kann ? `
      <select class="filter-select lit-coll-sel" data-kp="coll-add" aria-label="${esc(T('Zu Sammlung hinzufügen', 'Add to collection'))}"><option value="">${esc(T('Zu Sammlung hinzufügen …', 'Add to collection …'))}</option>${rest.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="_neu">${esc(T('Neue Sammlung …', 'New collection …'))}</option></select>` : ''}
      ${kat.length ? `<h5 class="lit-h5">${esc(T('Kategorie (Auto-Tag)', 'Category (auto tag)'))}</h5><div class="lit-kat"><select class="filter-select" data-kp="kategorie" aria-label="${esc(T('Kategorie', 'Category'))}">${kat.map(c => `<option value="${esc(c.k)}"${c.k === cur ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select><p class="lit-hinweis">${esc(T('Die Kategorie gehört zum Auto-Tag und zu den Disziplinen von SLR. Deine eigenen Tags sind davon getrennt: Der Auto-Tag liest und ändert sie nie, und sie ändern die Kategorie nicht.', 'The category belongs to SLR’s auto tag and disciplines. Your own tags are separate: auto tagging never reads or changes them, and they never change the category.'))}</p></div>` : ''}`;
  }
  function citeBody(a) {
    const stil = ls.get('slr-lit-style', 'apa'); const s = K.STILE.includes(stil) ? stil : 'apa'; let html = '';
    try { html = K.alsHtml(K.eintrag(s, K.ausArtikel(a))); } catch (_) { html = ''; }
    return `<div class="lit-cite"><div class="lit-cite-k"><select class="filter-select" data-kp="stil" aria-label="${esc(T('Zitierstil', 'Citation style'))}">${K.STILE.map(x => `<option value="${x}"${x === s ? ' selected' : ''}>${esc(STIL_NAMEN[x])}</option>`).join('')}</select><button type="button" class="btn-secondary" data-kp="cite-copy">${esc(T('Kopieren', 'Copy'))}</button><button type="button" class="btn-secondary" data-kp="bib-copy">BibTeX</button><button type="button" class="btn-secondary" data-kp="ris-copy">RIS</button></div><div class="lit-cite-t" data-cite-text>${html}</div><p class="lit-hinweis">${esc(T('Das Zitat entsteht aus denselben gespeicherten Angaben wie die Felder oben, das Literaturverzeichnis und alle Exporte.', 'The citation is built from the same stored details as the fields above, the bibliography and every export.'))}</p></div>`;
  }

  // Autor:innen mit Vornamen, ORCID und Einrichtungen; Einrichtungen und Länder aus dem Abruf von SLR (Fetch Affiliations) und, wenn vorhanden, von Crossref
  const normN = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const landName = c => { const x = String(c || '').trim(); if (/^[A-Za-z]{2}$/.test(x)) { try { return new Intl.DisplayNames([DE() ? 'de' : 'en'], { type: 'region' }).of(x.toUpperCase()) || x; } catch (_) { return x; } } return x; };
  function autorenBody(a) {
    const s = K.ausArtikel(a), ps = K.personen(s.authors), eds = K.personen(s.editors), q = L.quelle ? L.quelle(a._id) : null; const affs = []; const nr = e => { let i = affs.indexOf(e); if (i < 0) { affs.push(e); i = affs.length - 1; } return i + 1; };
    const zeile = (p, i) => { const c = q && q.autoren ? q.autoren.find(x => normN(x.family) === normN(p.family) && (normN(x.given).slice(0, 1) === normN(p.given).slice(0, 1) || !p.given)) : null; const nrs = c ? c.aff.map(nr) : [];
      const voll = p.literal ? p.family : (p.given ? p.given + ' ' + p.family : p.family); const nurIni = !p.literal && L.initialen && L.initialen(p.given);
      return `<li class="lit-au"><span class="lit-au-n">${i + 1}</span><span class="lit-au-t"><b>${esc(voll)}</b>${nurIni ? ` <em class="lit-hinw" title="${esc(T('Nur Initialen in den gespeicherten Angaben', 'Initials only in the stored details'))}">${esc(T('Initialen', 'initials'))}</em>` : ''}${nrs.length ? `<sup class="lit-aff-n">${nrs.join(',')}</sup>` : ''}${c && c.orcid ? ` <a class="lit-orcid" href="https://orcid.org/${esc(c.orcid)}" target="_blank" rel="noopener" title="ORCID ${esc(c.orcid)}">ORCID</a>` : ''}</span></li>`; };
    const liste = ps.length ? `<ol class="lit-autoren">${ps.map(zeile).join('')}</ol>` : `<p class="lit-leer">${esc(T('Keine Autor:innen gespeichert.', 'No authors stored.'))}</p>`;
    const edl = eds.length ? `<h5 class="lit-h5">${esc(T('Herausgeber:innen', 'Editors'))}</h5><ol class="lit-autoren">${eds.map((p, i) => `<li class="lit-au"><span class="lit-au-n">${i + 1}</span><span class="lit-au-t"><b>${esc(p.literal ? p.family : (p.given ? p.given + ' ' + p.family : p.family))}</b></span></li>`).join('')}</ol>` : '';
    const roh = (Array.isArray(a.affiliations) ? a.affiliations : []).filter(Boolean); const mitNr = affs.length ? affs : roh; const laender = (Array.isArray(a.affiliationCountries) ? a.affiliationCountries : []).filter(Boolean);
    const aff = mitNr.length ? `<h5 class="lit-h5">${esc(T('Einrichtungen', 'Affiliations'))} <small>(${mitNr.length})</small></h5><ol class="lit-affs${affs.length ? '' : ' lit-affs-roh'}" data-lit-box>${mitNr.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${affs.length && roh.length && roh.length > affs.length ? `<p class="lit-hinweis">${esc(T(`Außerdem ${roh.length - affs.length} Einrichtungen aus dem Abruf von SLR (Fetch Affiliations) in der Liste „Kennungen und Herkunft“.`, `${roh.length - affs.length} more affiliations from SLR’s fetch are listed under “Identifiers and origin”.`))}</p>` : ''}` : `<p class="lit-leer">${esc(T('Keine Einrichtungen abgerufen. Fetch → Affiliations in SLR oder „Aus Crossref abrufen“ unter „Quelle und Qualität“.', 'No affiliations fetched. Use Fetch → Affiliations in SLR or “Fetch from Crossref” under “Source and quality”.'))}</p>`;
    const ld = laender.length ? `<h5 class="lit-h5">${esc(T('Länder', 'Countries'))}</h5><div class="lit-chips2">${laender.map(c => `<span class="lit-chip2 lit-chip-plain">${esc(landName(c))}</span>`).join('')}</div>` : '';
    const voll = (ps.length && ps.every(p => !p.literal && L.initialen && L.initialen(p.given)) && K.normDoi(s.doi)) ? `<div class="lit-info-fuss"><button type="button" class="lit-sec-a" data-kp="cr-empfohlen">${esc(T('Vornamen aus Crossref ergänzen', 'Add full first names from Crossref'))}</button></div>` : '';
    return liste + voll + edl + aff + ld;
  }

  // Quelle und Qualität: Vollständigkeit, Abgleich mit Crossref, Themen, Förderer, Disziplinen
  function quelleBody(a) {
    const s = K.ausArtikel(a), id = a._id, kann = speicherOk(), v = L.vollstaendigkeit(a), q = L.quelle(id), doi = K.normDoi(s.doi);
    const fehlt = v.fehlt.length ? `<p class="lit-fehlt">${esc(T('Fehlt: ', 'Missing: '))}${v.fehlt.map(k => `<span class="lit-fehlt-k">${esc(NAMEN[k] || k)}</span>`).join(' ')}</p>` : `<p class="lit-ok">${esc(T('Alle für diesen Typ nötigen Angaben sind da.', 'All details needed for this type are present.'))}</p>`;
    const hin = v.hinweise.length ? `<ul class="lit-hinw-liste">${v.hinweise.map(h => `<li>${esc(h.text)}</li>`).join('')}</ul>` : '';
    const balken = `<div class="lit-voll" role="img" aria-label="${v.prozent} %"><span style="width:${v.prozent}%"></span></div><p class="lit-voll-t">${esc(T(`Vollständigkeit für den Typ „${typName(s.type)}“: ${v.da} von ${v.soll} Angaben (${v.prozent} %)`, `Completeness for type “${typName(s.type)}”: ${v.da} of ${v.soll} details (${v.prozent} %)`))}</p>`;
    let cr = '';
    if (!doi) cr = `<p class="lit-hinweis">${esc(T('Ohne DOI ist kein Abruf bei Crossref möglich. DOI in den Angaben eintragen.', 'Without a DOI there is no Crossref lookup. Enter a DOI in the details.'))}</p>`;
    else if (!q) cr = `<p class="lit-hinweis">${esc(T('Noch nicht bei Crossref abgerufen. Der Abruf holt Vornamen, Einrichtungen, Themen, Band, Heft, Seiten und mehr und legt sie als Quelldaten ab; übernommen wird nur, was du bestätigst.', 'Not fetched from Crossref yet. The lookup brings first names, affiliations, subjects, volume, issue, pages and more and stores them as source data; only what you confirm is adopted.'))}</p>${kann ? `<div class="lit-info-fuss"><button type="button" class="lit-sec-a" data-kp="cr-abruf">${esc(T('Aus Crossref abrufen', 'Fetch from Crossref'))}</button><button type="button" class="lit-sec-a" data-kp="cr-empfohlen">${esc(T('Abrufen und Unstrittiges übernehmen', 'Fetch and adopt the undisputed'))}</button></div>` : ''}`;
    else {
      const z = L.abgleich(a, q) || [], rel = z.filter(r => r.status === 'leer' || r.status === 'anders' || r.status === 'voll'), emp = L.empfohlen(z);
      const lab = { leer: T('ergänzbar', 'can be added'), anders: T('abweichend', 'differs'), voll: T('Vornamen', 'first names') };
      cr = `<p class="lit-hinweis">${esc(T('Crossref-Stand ', 'Crossref as of '))}${esc(String(q.at || '').slice(0, 10))} · ${q.refs != null ? esc(T(`${q.refs} Literaturangaben`, `${q.refs} references`)) : ''}${q.zitiert != null ? ` · ${esc(T(`${q.zitiert}× zitiert`, `cited ${q.zitiert}×`))}` : ''}</p>
        ${rel.length ? `<table class="lit-abg"><thead><tr><th>${esc(T('Feld', 'Field'))}</th><th>${esc(T('Gespeichert', 'Stored'))}</th><th>Crossref</th><th></th></tr></thead><tbody>${rel.map(r => `<tr data-k="${r.k}" class="lit-abg-${r.status}"><th scope="row">${esc(NAMEN[r.k] || r.k)}<small>${esc(lab[r.status])}</small></th><td data-l1="${esc(T('Gespeichert', 'Stored'))}">${esc(kurz(r.aktuell)) || '–'}</td><td>${esc(kurz(r.quelle))}</td><td>${kann ? `<button type="button" class="lit-sec-a" data-kp="cr-nehmen" data-w="${r.k}">${esc(T('Übernehmen', 'Adopt'))}</button>` : ''}</td></tr>`).join('')}</tbody></table>` : `<p class="lit-ok">${esc(T('Die gespeicherten Angaben stimmen mit Crossref überein.', 'The stored details agree with Crossref.'))}</p>`}
        <div class="lit-info-fuss">${kann && emp.length ? `<button type="button" class="lit-sec-a" data-kp="cr-empfohlen">${esc(T(`Empfohlene übernehmen (${emp.length})`, `Adopt recommended (${emp.length})`))}</button>` : ''}${kann ? `<button type="button" class="lit-sec-a" data-kp="cr-neu">${esc(T('Neu abrufen', 'Fetch again'))}</button>` : ''}</div>
        ${q.themen && q.themen.length ? `<h5 class="lit-h5">${esc(T('Themen (Crossref)', 'Subjects (Crossref)'))}</h5><div class="lit-chips2">${q.themen.map(t => `<button type="button" class="lit-hash lit-hash-quelle" data-kp="thema-tag" data-w="${esc(t)}" title="${esc(T('Als eigenen Tag übernehmen', 'Adopt as your own tag'))}">${esc(t)}</button>`).join('')}</div>` : ''}
        ${q.funder && q.funder.length ? `<h5 class="lit-h5">${esc(T('Förderer', 'Funders'))}</h5><ul class="lit-plain">${q.funder.map(f => `<li>${esc(f.name)}${f.award ? ` <small>${esc(f.award)}</small>` : ''}</li>`).join('')}</ul>` : ''}
        ${q.lizenz ? `<p class="lit-hinweis">${esc(T('Lizenz: ', 'Licence: '))}<a href="${esc(q.lizenz)}" target="_blank" rel="noopener">${esc(kurz(q.lizenz, 60))}</a></p>` : ''}`;
    }
    const dis = [].concat(Array.isArray(a.openAlexFields) ? a.openAlexFields : [], Array.isArray(a.openAlexSubfields) ? a.openAlexSubfields : []).filter(Boolean); const disz = dis.length ? `<h5 class="lit-h5">${esc(T('Disziplinen (OpenAlex, nur lesen)', 'Disciplines (OpenAlex, read only)'))}</h5><div class="lit-chips2">${[...new Set(dis)].map(d => `<span class="lit-chip2 lit-chip-plain">${esc(typeof d === 'string' ? d : (d.name || d.display_name || ''))}</span>`).join('')}</div>` : '';
    return balken + fehlt + hin + `<h5 class="lit-h5">Crossref</h5>` + cr + disz;
  }
  const kurz = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); n = n || 140; return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  // Kennungen und Herkunft
  function idsBody(a) {
    const s = K.ausArtikel(a), rows = []; const add = (k, v, html) => { if (v != null && v !== '' && v !== 0) rows.push(`<div class="lit-row"><div class="lit-k">${esc(k)}</div><div class="lit-v"><span class="lit-wert lit-wert-ro">${html || esc(v)}</span></div></div>`); };
    const doi = K.normDoi(s.doi); add('DOI', doi, doi ? `<a href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener">${esc(doi)}</a>` : ''); add(T('Kennung', 'Record ID'), a.eid || a._id); add(T('Quelle', 'Source'), a.source);
    add(T('Dokumenttyp (SLR)', 'Document type (SLR)'), a.docType); add(T('Zitierungen (Quelle)', 'Citations (source)'), a.citedby);
    const runs = (Array.isArray(a._runs) ? a._runs : []).map(i => { const r = ((st().projectData || {}).searchLog || [])[i]; return r ? kurz(r.query, 70) : ''; }).filter(Boolean); if (runs.length) add(T('Gefunden durch', 'Found by'), runs.length, `<ul class="lit-plain">${runs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    const roh = (Array.isArray(a.affiliations) ? a.affiliations : []).filter(Boolean); if (roh.length) add(T('Einrichtungen (Fetch)', 'Affiliations (fetch)'), roh.length, `<ul class="lit-plain lit-plain-scroll" data-lit-box>${roh.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`);
    const refs = Array.isArray(a.referencedWorks) ? a.referencedWorks.length : 0; if (refs) add(T('Literaturangaben (OpenAlex)', 'References (OpenAlex)'), refs);
    return `<div class="lit-info lit-nurlesen">${rows.join('') || `<p class="lit-leer">–</p>`}</div>`;
  }

  // Abschnitte: eine Beschreibung je Schlüssel; Karte und Leiste setzen sich daraus ihre Reihenfolge zusammen
  const SEK = {
    autoren: { titel: () => T('Autor:innen und Einrichtungen', 'Authors and affiliations'), n: a => K.personen(K.ausArtikel(a).authors).length, body: autorenBody, offen: () => true },
    info: { titel: () => T('Angaben', 'Details'), body: a => infoBody(a), offen: () => true },
    quelle: { titel: () => T('Quelle und Qualität', 'Source and quality'), n: () => 0, body: a => quelleBody(a), offen: () => false },
    files: { titel: () => T('Anhänge', 'Attachments'), n: (a, it) => it.files.length, body: filesBody, offen: () => true, aktion: () => speicherOk() ? aktion('file-add', T('Datei', 'File'), T('Datei anhängen', 'Attach file')) : '' },
    notes: { titel: () => T('Notizen', 'Notes'), n: (a, it) => it.notes.length + it.annots.length, body: notesBody, offen: () => true, aktion: () => speicherOk() ? aktion('note-add', T('Notiz', 'Note'), T('Notiz hinzufügen', 'Add note')) : '' },
    tags: { titel: () => T('Tags und Sammlungen', 'Tags and collections'), n: (a, it) => it.kw.length + it.coll.length, body: tagsBody, offen: (a, it) => it.kw.length + it.coll.length > 0 },
    ids: { titel: () => T('Kennungen und Herkunft', 'Identifiers and origin'), body: a => idsBody(a), offen: () => false },
    cite: { titel: () => T('Zitieren', 'Cite'), body: a => citeBody(a), offen: () => false }
  };
  const KARTE_LISTE = ['info', 'files', 'notes', 'tags', 'quelle', 'cite'];
  function sektion(key, a, it) { const s = SEK[key]; it = it || L.item(a._id) || leerItem(); return sec(key, s.titel(), s.n ? s.n(a, it) : 0, s.body(a, it), s.offen(a, it), s.aktion ? s.aktion(a, it) : ''); }
  function detail(a, opt) {
    const it = L.item(a._id) || leerItem(); const liste = (opt && opt.liste) || KARTE_LISTE;
    return `<div class="lit-pane" data-lit-pane data-id="${esc(a._id)}">
      ${liste.map(k => sektion(k, a, it)).join('\n      ')}
      <div class="lit-status2" role="status" aria-live="polite" data-kp-status></div></div>`;
  }

  // ── Zustand ─────────────────────────────────────────────────────────────────────────────────────
  const art = pane => L.artikel(pane.dataset.id);
  function status(el, art2, text) {
    const s = (el.closest('[data-lit-pane],[data-lit-abs]') || el).querySelector('[data-kp-status]') || null; if (!s) return;
    s.className = (s.className.replace(/ lit-st-\w+/g, '')) + ' lit-st-' + art2; s.textContent = text;
    clearTimeout(s._t); if (art2 === 'ok') s._t = setTimeout(() => { if (s.textContent === text) { s.textContent = ''; s.className = s.className.replace(/ lit-st-\w+/g, ''); } }, 2600);
  }
  const hhmm = () => new Date().toLocaleTimeString(DE() ? 'de-DE' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const DE = () => L.DE;
  const gespeichert = () => T('Gespeichert ', 'Saved ') + hhmm();
  const fehlerText = e => T('Nicht gespeichert: ', 'Not saved: ') + String(e && e.message || e);
  const schmutzigIds = new Set();
  const flushT = new Map();
  function schmutzig(el) {
    const p = el.closest('[data-lit-pane],[data-lit-abs]'); const k = el.closest('.article-item'); if (k) k.dataset.litDirty = '1'; if (p) { p.dataset.dirty = '1'; if (p.dataset.id) schmutzigIds.add(p.dataset.id); }
    // Nach einer Eingabe mit Eingabetaste verschwindet das Feld, ohne dass ein Verlassen-Ereignis kommt: Kopf der Karte und der Leiste folgen deshalb auch von selbst, sobald nichts mehr bearbeitet wird
    const pid = p && p.dataset.id; if (!pid) return; const inLeiste = !!el.closest('.lit-leiste-r'); clearTimeout(flushT.get(pid));
    flushT.set(pid, setTimeout(() => { const f = document.activeElement; if (f && f.closest && f.closest('.lit-edit,.lit-abs-edit,.lit-note-edit')) return; if (inLeiste) nachBearbeiten(pid); else if (k && k.isConnected) karteNachBearbeiten(k); }, 900));
  }
  // Nach dem Bearbeiten (auch in der rechten Leiste): die Karte in der Liste und der Kopf der Leiste folgen den neuen Angaben
  function nachBearbeiten(id) { if (!id || !schmutzigIds.has(id)) return; schmutzigIds.delete(id); L.karteNeu(id); if (L.leiste && L.leiste.kopfNeu) L.leiste.kopfNeu(id); }
  function zeileNeu(rowEl, a) { const k = rowEl.dataset.k; const n = document.createElement('div'); n.innerHTML = zeile(k, a); const neu = n.firstElementChild; rowEl.replaceWith(neu); return neu; }
  function karteNachBearbeiten(karte) {
    if (!karte || !karte.dataset.litDirty) return; delete karte.dataset.litDirty; const id = karte.dataset.eid; const a = L.artikel(id); schmutzigIds.delete(a ? a._id : id); L.karteNeu(id); if (L.leiste && L.leiste.kopfNeu) L.leiste.kopfNeu(a ? a._id : id);
  }

  // ── Felder ──────────────────────────────────────────────────────────────────────────────────────
  function editStart(row, fokus) {
    const pane = row.closest('[data-lit-pane]'); if (!pane || !speicherOk()) return; const a = art(pane); if (!a) return; const k = row.dataset.k; if (row.querySelector('.lit-edit')) return;
    const cur = K.ausArtikel(a)[k] || ''; const v = row.querySelector('.lit-v'), multi = MEHRZEILIG.has(k);
    const el = document.createElement(multi ? 'textarea' : 'input'); el.className = 'form-input lit-edit'; el.value = cur; el.dataset.k = k; el.dataset.orig = cur; el.placeholder = HINWEIS[k] || ''; el.setAttribute('aria-label', NAMEN[k]); el.autocomplete = 'off'; el.spellcheck = k === 'title' || k === 'abstract';
    if (multi) { el.rows = Math.min(8, Math.max(2, Math.ceil(cur.length / 46))); } else { el.type = k === 'url' ? 'url' : 'text'; el.enterKeyHint = 'next'; }
    v.replaceChildren(el); row.classList.add('lit-editiert'); el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) { /* ignore */ }
  }
  async function editEnde(el, speichern, weiter) {
    if (el.dataset.beendet) return; el.dataset.beendet = '1'; const row = el.closest('.lit-row'), pane = el.closest('[data-lit-pane]'); const k = el.dataset.k; const neu = el.value.trim(), alt = el.dataset.orig;
    if (speichern && neu !== alt) {
      status(pane, 'bit', T('Speichert …', 'Saving …'));
      try { await L.feldSetzen(pane.dataset.id, { [k]: neu }); status(pane, 'ok', gespeichert()); schmutzig(pane); }
      catch (e) { delete el.dataset.beendet; status(pane, 'err', fehlerText(e)); L.meldung(fehlerText(e), true); el.focus(); return false; }
    }
    const a = art(pane); const neuRow = zeileNeu(row, a); if (weiter) { const next = weiter === 'zurueck' ? neuRow.previousElementSibling : neuRow.nextElementSibling; const n2 = next && next.classList.contains('lit-row') && next.querySelector('.lit-wert'); if (n2) editStart(next); else if (weiter) neuRow.querySelector('.lit-wert').focus(); } else { const w = neuRow.querySelector('.lit-wert'); if (w && document.activeElement === document.body) { /* Fokus bleibt frei */ } }
    return true;
  }

  // ── Abstract ────────────────────────────────────────────────────────────────────────────────────
  function absStart(blk) {
    const id = blk.dataset.id; const a = L.artikel(id); if (!a || !speicherOk() || blk.querySelector('.lit-abs-edit')) return; const inh = blk.querySelector('[data-abs-inhalt]');
    inh.innerHTML = `<textarea class="form-input lit-abs-edit" rows="8" aria-label="Abstract" placeholder="${esc(T('Abstract einfügen oder schreiben …', 'Paste or write the abstract …'))}">${esc(a.abstract || '')}</textarea><div class="lit-abs-fuss"><button type="button" class="btn-primary" data-kp="abs-fertig">${esc(T('Fertig', 'Done'))}</button><button type="button" class="btn-secondary" data-kp="abs-verwerfen">${esc(T('Änderungen verwerfen', 'Discard changes'))}</button><span class="lit-status2" role="status" aria-live="polite" data-kp-status></span></div>`;
    const ta = inh.querySelector('textarea'); ta.dataset.orig = a.abstract || ''; ta.dataset.gespeichert = a.abstract || ''; ta.focus(); try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (_) { /* ignore */ } const e = blk.querySelector('.lit-abs-a'); if (e) e.hidden = true;
    const k = blk.closest('.article-item'); if (k) k.classList.add('expanded');
  }
  const absTimer = new WeakMap();
  async function absSichern(ta) {
    clearTimeout(absTimer.get(ta)); const blk = ta.closest('[data-lit-abs]'); if (!blk || ta.dataset.gespeichert === ta.value) return true; const v = ta.value;
    status(blk, 'bit', T('Speichert …', 'Saving …'));
    try { await L.feldSetzen(blk.dataset.id, { abstract: v.trim() }); ta.dataset.gespeichert = v; status(blk, 'ok', gespeichert()); schmutzig(blk); return true; }
    catch (e) { status(blk, 'err', fehlerText(e)); L.meldung(fehlerText(e), true); return false; }
  }
  async function absEnde(blk, verwerfen) {
    const ta = blk.querySelector('.lit-abs-edit'); if (!ta) return; const id = blk.dataset.id;
    if (verwerfen) { clearTimeout(absTimer.get(ta)); if (ta.dataset.gespeichert !== ta.dataset.orig) { try { await L.feldSetzen(id, { abstract: ta.dataset.orig }); } catch (e) { status(blk, 'err', fehlerText(e)); return; } } }
    else if (!(await absSichern(ta))) return;
    const karte = blk.closest('.article-item'); if (karte) karte.dataset.litDirty = '1'; L.karteNeu(id);
  }

  // ── Notizen ─────────────────────────────────────────────────────────────────────────────────────
  function notizEditor(li, text) {
    const ta = document.createElement('textarea'); ta.className = 'form-input lit-note-edit'; ta.rows = 4; ta.value = text || ''; ta.placeholder = T('Notiz schreiben …', 'Write a note …'); ta.setAttribute('aria-label', T('Notiz', 'Note')); ta.dataset.gespeichert = text || ''; ta.dataset.nid = li.dataset.nid || ''; return ta;
  }
  const notizTimer = new WeakMap();
  async function notizSichern(ta, endgueltig) {
    clearTimeout(notizTimer.get(ta)); const li = ta.closest('li'), pane = ta.closest('[data-lit-pane]'), id = pane.dataset.id; const v = ta.value.trim(); if (v === ta.dataset.gespeichert.trim() && ta.dataset.nid) return true;
    const it = L.item(id, true);
    try {
      if (ta.dataset.nid) { const n = it.notes.find(x => x.id === ta.dataset.nid); if (n) { if (!v && endgueltig) { it.notes = it.notes.filter(x => x !== n); } else if (v) { n.text = v; n.u = L.jetzt(); } } }
      else if (v) { const n = { id: L.neueId('n'), text: v, t: L.jetzt() }; it.notes.push(n); ta.dataset.nid = n.id; li.dataset.nid = n.id; }
      else return true;
      status(pane, 'bit', T('Speichert …', 'Saving …')); await L.speichern(); ta.dataset.gespeichert = ta.value; L.litAktualisieren(L.artikel(id)); status(pane, 'ok', gespeichert()); schmutzig(pane); return true;
    } catch (e) { status(pane, 'err', fehlerText(e)); L.meldung(fehlerText(e), true); return false; }
  }
  async function notizEnde(ta) { if (ta.dataset.beendet) return; if (!(await notizSichern(ta, true))) return; ta.dataset.beendet = '1'; const pane = ta.closest('[data-lit-pane]'); const karte = ta.closest('.article-item'); if (karte) karte.dataset.litDirty = '1'; ersetzeAbschnitt(pane, 'notes'); }

  // einen Abschnitt neu zeichnen (die anderen, auch offene Eingaben darin, bleiben stehen)
  function ersetzeAbschnitt(pane, key) {
    const a = art(pane); if (!a) return; const it = L.item(a._id) || leerItem(); const alt = pane.querySelector(`[data-sec="${key}"]`); if (!alt) return;
    const t = document.createElement('div'); t.innerHTML = sektion(key, a, it);
    const neu = t.firstElementChild; neu.open = alt.open; alt.replaceWith(neu);
    const karte = pane.closest('.article-item'); if (karte) { L.litAktualisieren(a); const kn = karte.querySelector('.article-tag-row-actions [data-action="lit-open"]'); if (kn) kn.outerHTML = L.knopf(a); }     // Zähler am Knopf der Karte
    L.scrollhilfe(neu);
  }
  function ersetzeAlle(pane, keys) { for (const k of keys) if (pane.querySelector(`[data-sec="${k}"]`)) ersetzeAbschnitt(pane, k); }

  // ── Klicks ──────────────────────────────────────────────────────────────────────────────────────
  async function dateiAktion(w, pane, li) {
    const id = pane.dataset.id, it = L.item(id); const f = it && it.files.find(x => x.id === li.dataset.fid); if (!f) return;
    if (w === 'open') return L.leser ? L.leser(id, f.id) : L.dateiOeffnen(id, f.id);
    if (w === 'tab') return L.dateiOeffnen(id, f.id, 'tab'); if (w === 'laden') return L.dateiOeffnen(id, f.id, 'laden');
    if (w === 'name') { const n = prompt(T('Neuer Dateiname', 'New file name'), f.name); if (n && n.trim()) { f.name = K.dateiNameSicher(n); try { await L.speichern(); } catch (e) { L.meldung(fehlerText(e), true); return; } ersetzeAbschnitt(pane, 'files'); } return; }
    if (w === 'weg') { if (!confirm(T(`„${f.name}“ endgültig aus dem Speicher löschen?`, `Permanently delete “${f.name}” from storage?`))) return; try { await L.dateiLoeschen(id, f.id); } catch (e) { L.meldung(fehlerText(e), true); return; } L.litAktualisieren(L.artikel(id)); schmutzig(pane); ersetzeAbschnitt(pane, 'files'); ersetzeAbschnitt(pane, 'notes'); }
  }
  async function dateienDazu(pane, files) {
    const id = pane.dataset.id; if (!files || !files.length) return; status(pane, 'bit', T('Hängt an …', 'Attaching …'));
    const r = await L.dateienAnhaengen(id, files, 'karte'); const a = L.artikel(id); if (a) L.litAktualisieren(a);
    if (r && r.fehler && r.fehler.length) { for (const f of r.fehler) L.meldung(f, true); status(pane, 'err', r.fehler[0]); } else status(pane, 'ok', r.n ? T(`${r.n} Datei${r.n === 1 ? '' : 'en'} angehängt`, `${r.n} file${r.n === 1 ? '' : 's'} attached`) : (r.dopp ? T('War schon angehängt', 'Was already attached') : ''));
    schmutzig(pane); ersetzeAbschnitt(pane, 'files');
  }
  async function schlagwort(pane, text) {
    const id = pane.dataset.id; let n = 0; try { n = await L.tagsHinzu(id, text); } catch (e) { L.meldung(fehlerText(e), true); status(pane, 'err', fehlerText(e)); return; }
    if (!n) return; schmutzig(pane); ersetzeAbschnitt(pane, 'tags'); status(pane, 'ok', gespeichert());
  }

  document.addEventListener('click', async e => {
    const t = e.target; if (!t || !t.closest) return;
    const pane = t.closest('[data-lit-pane]'), abs = t.closest('[data-lit-abs]'); if (!pane && !abs) return;
    e.stopPropagation();       // Klicks in diesen Flächen klappen die Karte nicht zu und lösen nichts anderes aus
    const b = t.closest('[data-kp]'); if (!b) return; const w = b.dataset.kp;
    if (b.closest('summary')) e.preventDefault();     // Knöpfe in der Abschnittsleiste klappen den Abschnitt nicht
    const karte = (pane || abs).closest('.article-item'); const id = (pane || abs).dataset.id; const a = L.artikel(id);
    try {
      if (w === 'edit') { if (b.closest('.lit-v') && !b.closest('.lit-v').querySelector('.lit-edit')) editStart(b.closest('.lit-row')); return; }
      if (w === 'abs-edit') { absStart(abs); return; } if (w === 'abs-fertig') { await absEnde(abs, false); return; } if (w === 'abs-verwerfen') { await absEnde(abs, true); return; }
      if (w === 'mehr') { ls.set('slr-lit-more', ls.get('slr-lit-more', '0') === '1' ? '0' : '1'); ersetzeAbschnitt(pane, 'info'); return; }
      if (w === 'dialog') { if (L.verwalten) L.verwalten(id, 'details'); return; }
      if (w === 'crossref') {
        if (!a) return; const doi = K.normDoi(K.ausArtikel(a).doi); if (!doi) { status(pane, 'err', T('Bitte zuerst eine DOI eintragen.', 'Enter a DOI first.')); return; }
        status(pane, 'bit', T('Frage Crossref …', 'Asking Crossref …')); const d = await L.crossref(doi); const cur = K.ausArtikel(a); const patch = {}; for (const k of K.META) if (d[k] && !String(cur[k] || '').trim()) patch[k] = d[k]; if (d.type && cur.type === 'document') patch.type = d.type;
        if (!Object.keys(patch).length) { status(pane, 'ok', T('Crossref hatte nichts Neues für leere Felder.', 'Crossref had nothing new for the empty fields.')); return; }
        await L.feldSetzen(id, patch); schmutzig(pane); ersetzeAbschnitt(pane, 'info'); status(pane, 'ok', T(`${Object.keys(patch).length} Felder ergänzt – ${hhmm()}`, `${Object.keys(patch).length} fields filled – ${hhmm()}`)); return;
      }
      if (w === 'reset') { if (!confirm(T('Alle Änderungen an den Angaben dieser Referenz verwerfen?', 'Discard all changes to this reference’s fields?'))) return; const it = L.item(id, true); it.meta = {}; L.metaAuf(a, {}); L.litAktualisieren(a, it); await L.speichern(); schmutzig(pane); ersetzeAbschnitt(pane, 'info'); karteNachBearbeiten(karte); return; }
      if (w === 'file-open') { await dateiAktion('open', pane, b.closest('[data-fid]')); return; }
      if (w === 'file-add') { const inp = pane.querySelector('[data-kp-input]'); const sd = pane.querySelector('[data-sec="files"]'); if (sd && !sd.open) sd.open = true; (pane.querySelector('[data-kp-input]') || inp).click(); return; }
      if (w === 'file-menu') { const li = b.closest('[data-fid]'); L.popup(b, [{ text: T('Öffnen', 'Open'), tun: () => dateiAktion('open', pane, li) }, { text: T('In neuem Tab', 'Open in new tab'), tun: () => dateiAktion('tab', pane, li) }, { text: T('Herunterladen', 'Download'), tun: () => dateiAktion('laden', pane, li) }, { trenner: 1 }, { text: T('Umbenennen …', 'Rename …'), tun: () => dateiAktion('name', pane, li) }, { text: T('Löschen …', 'Delete …'), tun: () => dateiAktion('weg', pane, li) }]); return; }
      if (w === 'note-add') { const sd = pane.querySelector('[data-sec="notes"]'); if (sd && !sd.open) sd.open = true; const ul = pane.querySelector('[data-notes]'); const lee = pane.querySelector('[data-notes-leer]'); if (lee) lee.remove(); const li = document.createElement('li'); li.className = 'lit-n2 lit-n2-edit'; const ta = notizEditor(li, ''); li.appendChild(ta); li.insertAdjacentHTML('beforeend', `<div class="lit-n2-fuss"><button type="button" class="btn-primary" data-kp="note-fertig">${esc(T('Fertig', 'Done'))}</button></div>`); ul.prepend(li); ta.focus(); ta.scrollIntoView({ block: 'nearest' }); return; }
      if (w === 'note-edit') { const li = b.closest('[data-nid]'); if (li.querySelector('textarea')) return; const it = L.item(id); const n = it && it.notes.find(x => x.id === li.dataset.nid); if (!n) return; li.classList.add('lit-n2-edit'); const ta = notizEditor(li, n.text); li.innerHTML = ''; li.appendChild(ta); li.insertAdjacentHTML('beforeend', `<div class="lit-n2-fuss"><button type="button" class="btn-primary" data-kp="note-fertig">${esc(T('Fertig', 'Done'))}</button></div>`); ta.focus(); return; }
      if (w === 'note-fertig') { await notizEnde(b.closest('li').querySelector('textarea')); return; }
      if (w === 'note-weg') { const li = b.closest('[data-nid]'); if (!confirm(T('Diese Notiz löschen?', 'Delete this note?'))) return; const it = L.item(id, true); it.notes = it.notes.filter(x => x.id !== li.dataset.nid); await L.speichern(); L.litAktualisieren(a); schmutzig(pane); ersetzeAbschnitt(pane, 'notes'); return; }
      if (w === 'ann-open') { const aid = b.closest('[data-aid]').dataset.aid; const it = L.item(id); const x = it && it.annots.find(q => q.id === aid); if (x && x.fid && L.leser) L.leser(id, x.fid, { seite: parseInt(x.page, 10) || 1 }); return; }
      if (w === 'ann-weg') { const aid = b.closest('[data-aid]').dataset.aid; if (!confirm(T('Diese Annotation löschen?', 'Delete this annotation?'))) return; const it = L.item(id, true); it.annots = it.annots.filter(q => q.id !== aid); await L.speichern(); L.litAktualisieren(a); schmutzig(pane); ersetzeAbschnitt(pane, 'notes'); return; }
      if (w === 'kw-weg') { await L.tagWeg(id, b.dataset.w); schmutzig(pane); ersetzeAbschnitt(pane, 'tags'); return; }
      if (w === 'coll-weg') { const it = L.item(id, true); it.coll = it.coll.filter(x => x !== b.dataset.w); await L.speichern(); L.litAktualisieren(a); schmutzig(pane); ersetzeAbschnitt(pane, 'tags'); return; }
      if (w === 'kw-filter') { const F = L.FILT, t = b.dataset.w; F.tags = F.tags.includes(t) ? F.tags.filter(x => x !== t) : F.tags.concat(t); L.neuZeichnen(); return; } if (w === 'coll-filter') { L.FILT.coll = b.dataset.w; L.neuZeichnen(); return; }
      if (w === 'tag-q' || w === 'thema-tag') { await schlagwort(pane, w === 'thema-tag' ? [b.dataset.w] : b.dataset.w); return; }
      if (w === 'cr-abruf' || w === 'cr-neu' || w === 'cr-empfohlen' || w === 'cr-nehmen') {
        status(pane, 'bit', T('Frage Crossref …', 'Asking Crossref …')); let n = 0;
        try { if (w === 'cr-nehmen') n = await L.abgleichAnwenden(id, [b.dataset.w]); else if (w === 'cr-empfohlen') n = (await L.crossrefErgaenzen(id, {})).n; else await L.crossrefAbrufen(id); }
        catch (err) { status(pane, 'err', String(err && err.message || err)); L.meldung(String(err && err.message || err), true); ersetzeAlle(pane, ['quelle']); return; }
        schmutzig(pane); ersetzeAlle(pane, ['quelle', 'info', 'autoren']); status(pane, 'ok', w === 'cr-abruf' || w === 'cr-neu' ? T('Von Crossref abgerufen ', 'Fetched from Crossref ') + hhmm() : T(`${n} Angabe${n === 1 ? '' : 'n'} übernommen – ${hhmm()}`, `${n} detail${n === 1 ? '' : 's'} adopted – ${hhmm()}`)); return;
      }
      if (w === 'cite-copy' || w === 'bib-copy' || w === 'ris-copy') {
        const satz = K.ausArtikel(a); const stil = ls.get('slr-lit-style', 'apa'); let html = '', text = '';
        if (w === 'cite-copy') { const seg = K.eintrag(K.STILE.includes(stil) ? stil : 'apa', satz); html = K.alsHtml(seg); text = K.alsText(seg); } else if (w === 'bib-copy') text = K.bibSchreiben([{ satz }]); else text = K.risSchreiben([{ satz }]);
        let ok = false; try { if (html && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); ok = true; } else { await navigator.clipboard.writeText(text); ok = true; } } catch (_) { try { const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch (_2) { ok = false; } }
        L.meldung(ok ? T('Kopiert.', 'Copied.') : T('Kopieren nicht möglich.', 'Could not copy.'), !ok); return;
      }
    } catch (err) { L.meldung(String(err && err.message || err), true); status(pane || abs, 'err', String(err && err.message || err)); }
  }, true);

  document.addEventListener('change', async e => {
    const t = e.target; if (!t || !t.closest) return; const pane = t.closest('[data-lit-pane]'); if (!pane) return; e.stopPropagation(); const w = t.dataset.kp; const id = pane.dataset.id;
    try {
      if (w === 'typ') { status(pane, 'bit', T('Speichert …', 'Saving …')); await L.feldSetzen(id, { type: t.value }); status(pane, 'ok', gespeichert()); schmutzig(pane); }
      else if (w === 'kategorie') { const al = (st().projectData || {}).tagAliases || {}; const k = t.value; await app2().updateAnnotation(L.artikel(id).eid || id, k && k !== 'None' ? { color: k, tag: al[k] || k } : { color: 'None', tag: 'None' }); }
      else if (w === 'stil') { ls.set('slr-lit-style', t.value); ersetzeAbschnitt(pane, 'cite'); }
      else if (w === 'coll-add') {
        let cid = t.value; if (!cid) return; const b = L.bib();
        if (cid === '_neu') { const n = prompt(T('Name der neuen Sammlung', 'Name of the new collection')); if (!n || !n.trim()) { t.value = ''; return; } let c = b.collections.find(x => x.name.toLowerCase() === n.trim().toLowerCase()); if (!c) { c = { id: L.neueId('c'), name: n.trim() }; b.collections.push(c); } cid = c.id; }
        const it = L.item(id, true); if (!it.coll.includes(cid)) it.coll.push(cid); await L.speichern(); L.litAktualisieren(L.artikel(id)); schmutzig(pane); ersetzeAbschnitt(pane, 'tags'); status(pane, 'ok', gespeichert());
      } else if (t.matches('[data-kp-input]')) { const dateien = [...t.files]; t.value = ''; await dateienDazu(pane, dateien); }
    } catch (err) { status(pane, 'err', fehlerText(err)); L.meldung(fehlerText(err), true); ersetzeAbschnitt(pane, 'info'); }
  }, true);
  document.addEventListener('submit', async e => {
    const f = e.target; if (!f || !f.matches || !f.matches('[data-kp-form="kw"]')) return; e.preventDefault(); e.stopPropagation(); const pane = f.closest('[data-lit-pane]'); const inp = f.querySelector('[data-kp-kw]'); const v = inp.value; inp.value = ''; await schlagwort(pane, v);
    const n = pane.querySelector('[data-kp-kw]'); if (n) n.focus();
  }, true);

  // Tastatur: Eingaben in der Karte sollen keine Kurztasten der Liste auslösen
  document.addEventListener('keydown', e => {
    const t = e.target; if (!t || !t.closest) return; const inKarte = t.closest('[data-lit-pane],[data-lit-abs]'); if (!inKarte) return;
    e.stopPropagation();
    const ed = t.closest('.lit-edit');
    if (ed) {
      if (e.key === 'Escape') { e.preventDefault(); ed.dataset.orig = ed.value = ed.dataset.orig; editEnde(ed, false); return; }
      if (e.key === 'Enter' && (!ed.matches('textarea') || e.ctrlKey || e.metaKey || !MEHRZEILIG.has(ed.dataset.k))) { e.preventDefault(); editEnde(ed, true); return; }
      if (e.key === 'Enter' && ed.dataset.k === 'title') { e.preventDefault(); editEnde(ed, true); return; }
      if (e.key === 'Tab') { e.preventDefault(); editEnde(ed, true, e.shiftKey ? 'zurueck' : 'vor'); return; }
      return;
    }
    const ta = t.closest('.lit-abs-edit'); if (ta) { if (e.key === 'Escape') { e.preventDefault(); absEnde(ta.closest('[data-lit-abs]'), false); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); absEnde(ta.closest('[data-lit-abs]'), false); } return; }
    const nt = t.closest('.lit-note-edit'); if (nt) { if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); notizEnde(nt); } return; }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches('.lit-wert[data-kp="edit"]')) { e.preventDefault(); editStart(t.closest('.lit-row')); return; }
    if ((e.key === 'Enter' || e.key === ' ') && t.matches('.lit-n2-text[data-kp="note-edit"]')) { e.preventDefault(); t.click(); }
  }, true);
  document.addEventListener('input', e => {
    const t = e.target; if (!t || !t.matches) return;
    if (t.matches('.lit-abs-edit')) { clearTimeout(absTimer.get(t)); absTimer.set(t, setTimeout(() => absSichern(t), 800)); }
    else if (t.matches('.lit-note-edit')) { clearTimeout(notizTimer.get(t)); notizTimer.set(t, setTimeout(() => notizSichern(t, false), 800)); }
    else if (t.matches('.lit-edit') && t.matches('textarea')) { t.rows = Math.min(10, Math.max(2, Math.ceil(t.value.length / 46))); }
  }, true);
  // Verlassen eines Feldes speichert
  document.addEventListener('focusout', e => {
    const t = e.target; if (!t || !t.closest) return;
    if (t.matches('.lit-edit') && !t.dataset.beendet) { setTimeout(() => { if (document.contains(t)) editEnde(t, true); }, 0); }
    else if (t.matches('.lit-abs-edit')) { absSichern(t); }
    else if (t.matches('.lit-note-edit')) { notizSichern(t, false); }
    const lr = t.closest('.lit-leiste-r'); if (lr) { setTimeout(() => { const f = document.activeElement; if (f && lr.contains(f) && f.closest('.lit-edit,.lit-abs-edit,.lit-note-edit')) return; const pn = lr.querySelector('[data-lit-pane]'); if (pn) nachBearbeiten(pn.dataset.id); }, 350); return; }
    const karte = t.closest('.article-item'); if (!karte) return;
    setTimeout(() => { if (!karte.isConnected || !karte.dataset.litDirty) return; const f = document.activeElement; if (f && karte.contains(f) && f.closest('.lit-edit,.lit-abs-edit,.lit-note-edit')) return; if (f && f.closest && f.closest('.lit-pop')) return; karteNachBearbeiten(karte); }, 350);
  }, true);
  document.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details.lit-sec')) { const p = secPref(); p[d.dataset.sec] = d.open; ls.set(SEC_KEY, JSON.stringify(p)); L.scrollhilfe && L.scrollhilfe(d); } }, true);
  // Beim Verlassen der Seite: ausstehende Eingaben noch speichern
  const alleSichern = () => { document.querySelectorAll('.lit-abs-edit').forEach(absSichern); document.querySelectorAll('.lit-note-edit').forEach(t => notizSichern(t, false)); document.querySelectorAll('.lit-edit').forEach(t => { if (!t.dataset.beendet) editEnde(t, true); }); };
  addEventListener('pagehide', alleSichern); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') alleSichern(); });

  // Dateien auf die Anhänge oder die Karte ziehen: die Karte kennt das schon (lit-library.js); hier nur die Fläche im Abschnitt
  document.addEventListener('dragover', e => { const z = e.target.closest && e.target.closest('[data-kp-drop]'); if (z && e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); z.classList.add('lit-drop2'); } }, true);
  document.addEventListener('dragleave', e => { const z = e.target.closest && e.target.closest('[data-kp-drop]'); if (z) z.classList.remove('lit-drop2'); }, true);
  document.addEventListener('drop', e => { const z = e.target.closest && e.target.closest('[data-kp-drop]'); if (!z) return; z.classList.remove('lit-drop2'); e.preventDefault(); e.stopImmediatePropagation(); dateienDazu(z.closest('[data-lit-pane]'), [...e.dataTransfer.files]); }, true);

  // Ein Tipp auf die Kopfzeile der Karte klappt sie auf; ist sie danach zu, wird sie neu gezeichnet (Titel, Autoren und Jahr folgen den Änderungen)
  document.addEventListener('click', e => { const k = e.target.closest && e.target.closest('.article-item'); if (!k || !k.dataset.litDirty) return; setTimeout(() => { if (k.isConnected && !k.classList.contains('expanded')) karteNachBearbeiten(k); }, 0); }, false);

  L.detail = detail; L.abstractBlock = abstractBlock; L.ersetzeAbschnitt = ersetzeAbschnitt; L.sektion = sektion; L.SEK = SEK; L.nachBearbeiten = nachBearbeiten; L.schmutzigMarkieren = schmutzig;
})();
