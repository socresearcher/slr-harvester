/**
 * SLR Harvester Web — Document types of the reference library, after the item types of Zotero, each
 * with a name, a group and a line icon that shows the type on the card.
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L || L.typVersion) return; L.typVersion = 1;
  const { K, T, esc } = L;
  // [Name de, Name en, Pfad]
  const P = {
    'article-journal': ['Zeitschriftenartikel', 'Journal article', 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6'],
    'article-magazine': ['Magazinartikel', 'Magazine article', 'M5 4h14v16H5zM8 8h8M8 12h3M8 16h3M13 12h3v4h-3z'],
    'article-newspaper': ['Zeitungsartikel', 'Newspaper article', 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4'],
    preprint: ['Preprint', 'Preprint', 'M6 3h8l4 4v14H6zM14 3v4h4M12 17v-6M9.5 13.5 12 11l2.5 2.5'],
    book: ['Buch', 'Book', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11'],
    collection: ['Sammelband', 'Edited book', 'M4 5h4v15H4zM9 5h4v15H9zM14.5 6.5l3.8-1 3 14-3.8 1z'],
    proceedings: ['Tagungsband', 'Proceedings', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM12 7.5a1.6 1.6 0 1 0 .01 0M9.5 15c0-1.5 1.1-2.5 2.5-2.5s2.5 1 2.5 2.5'],
    chapter: ['Buchkapitel', 'Book chapter', 'M5 4h14v16H5zM9 4v16M12 9h4M12 13h4'],
    'entry-encyclopedia': ['Lexikonartikel', 'Encyclopedia entry', 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM9 16l2.5-7 2.5 7M10 14h3'],
    'entry-dictionary': ['Wörterbucheintrag', 'Dictionary entry', 'M6 3h12v18l-6-4-6 4zM9 8h6M9 11h4'],
    'paper-conference': ['Konferenzbeitrag', 'Conference paper', 'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12h5'],
    speech: ['Vortrag', 'Presentation', 'M12 3.5a2.5 2.5 0 1 0 .01 0M7 20v-5a5 5 0 0 1 10 0v5M5 20h14'],
    panel: ['Podiumsdiskussion', 'Panel discussion', 'M12 5a2 2 0 1 0 .01 0M5.5 8.5a1.6 1.6 0 1 0 .01 0M18.5 8.5a1.6 1.6 0 1 0 .01 0M8.5 19v-3a3.5 3.5 0 0 1 7 0v3M3 17v-2a2.5 2.5 0 0 1 3-2.4M21 17v-2a2.5 2.5 0 0 0-3-2.4'],
    thesis: ['Abschlussarbeit', 'Thesis', 'M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6'],
    report: ['Bericht', 'Report', 'M6 3h8l4 4v14H6zM14 3v4h4M9 17v-3M12 17v-6M15 17v-4'],
    standard: ['Norm', 'Standard', 'M6 3h8l4 4v14H6zM14 3v4h4M9 14l2 2 4-4'],
    patent: ['Patent', 'Patent', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
    manuscript: ['Manuskript', 'Manuscript', 'M5 20l1-4L17 5a2.1 2.1 0 0 1 3 3L9 19zM14 8l3 3'],
    letter: ['Brief', 'Letter', 'M3 6h18v12H3zM3 7l9 6 9-6'],
    email: ['E-Mail', 'Email', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1'],
    interview: ['Interview', 'Interview', 'M4 4h10v7H8l-3 3v-3H4zM10 13h6l3 3v-3h1V8h-5'],
    motion_picture: ['Film', 'Film', 'M4 9h16v11H4zM4 9l2-4h3L7 9M9 9l2-4h3l-2 4M14 9l2-4h3l-2 4'],
    'video-recording': ['Videoaufnahme', 'Video recording', 'M3 7h12v10H3zM15 11l6-3v8l-6-3'],
    'audio-recording': ['Audioaufnahme', 'Audio recording', 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z'],
    podcast: ['Podcast', 'Podcast', 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6'],
    broadcast: ['Radio-/Fernsehsendung', 'Radio/TV broadcast', 'M3 8h18v12H3zM8 3l4 5 4-5'],
    artwork: ['Kunstwerk', 'Artwork', 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9a1.2 1.2 0 1 0 .01 0'],
    map: ['Karte', 'Map', 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14'],
    dataset: ['Datensatz', 'Dataset', 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6'],
    software: ['Software', 'Software', 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14'],
    webpage: ['Webseite', 'Web page', 'M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'],
    blog: ['Blogbeitrag', 'Blog post', 'M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M6 19a1 1 0 1 0 .01 0'],
    forum: ['Forumsbeitrag', 'Forum post', 'M4 5h16v11H11l-4 4v-4H4zM8 10.5h.01M12 10.5h.01M16 10.5h.01'],
    legislation: ['Gesetz', 'Statute', 'M12 4v16M7 20h10M5 8h14M5 8l-2 6a3 3 0 0 0 4 0zM19 8l-2 6a3 3 0 0 0 4 0z'],
    legal_case: ['Gerichtsentscheidung', 'Court case', 'M14 4l6 6-3 3-6-6zM10 8l-6 6 3 3 6-6M5 20h8'],
    bill: ['Gesetzentwurf', 'Bill', 'M6 3h8l4 4v14H6zM14 3v4h4M11 17c-1.5 0-2-1-2-1.5S10 14 12 13.5 14.5 12 12.5 11c-1.5-.5-2.5.2-2.5 1'],
    hearing: ['Anhörung', 'Hearing', 'M3 9l9-5 9 5zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18'],
    document: ['Dokument', 'Document', 'M6 3h8l4 4v14H6zM14 3v4h4']
  };
  const G = { artikel: ['Artikel', 'Articles'], buch: ['Bücher und Beiträge', 'Books and contributions'], konferenz: ['Konferenz und Vortrag', 'Conference and talks'], bericht: ['Abschlussarbeiten, Berichte, Schriftstücke', 'Theses, reports, documents'], medien: ['Audiovisuelle Medien', 'Audiovisual media'], digital: ['Digital und Web', 'Digital and web'], recht: ['Recht', 'Law'], sonstiges: ['Sonstiges', 'Other'] };
  const info = id => P[id] || P.document;
  const typSvg = id => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${info(id)[2]}"/></svg>`;
  const typName = id => T(info(id)[0], info(id)[1]);
  const typGruppe = id => (K.TYP_TAB[id] || K.TYP_TAB.document)[6];
  const gruppeName = g => T(G[g][0], G[g][1]);
  function typOptionen(cur) {
    return K.GRUPPEN.map(g => { const ids = K.TYPEN.filter(t => typGruppe(t) === g); return ids.length ? `<optgroup label="${esc(gruppeName(g))}">${ids.map(t => `<option value="${t}"${t === cur ? ' selected' : ''}>${esc(typName(t))}</option>`).join('')}</optgroup>` : ''; }).join('');
  }
  // Der Indikator links in der Karte. Nur Anzeige: kein Knopf, kein Zähler; der Name steht im Hinweistext und für Screenreader.
  function typIcon(a) {
    let t = 'document'; try { t = K.ausArtikel(a).type || 'document'; } catch (_) { /* ignore */ }
    const n = typName(t), roh = a && a.docType ? ' (' + T('Quelle: ', 'source: ') + a.docType + ')' : '';
    return `<span class="lit-typ-ic" data-typ="${esc(t)}" data-grp="${esc(typGruppe(t))}" role="img" aria-label="${esc(T('Dokumenttyp: ', 'Document type: ') + n)}" title="${esc(n + roh)}">${typSvg(t)}</span>`;
  }
  Object.assign(L, { typIcon, typSvg, typName, typOptionen, typGruppe, gruppeName, TYP_INFO: P });
})();
