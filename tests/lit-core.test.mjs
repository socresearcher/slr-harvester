// Core functions of the reference library (js/lit-core.js), without a browser:  node tests/lit-core.test.mjs
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';
const require = createRequire(import.meta.url);
const K = require(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js', 'lit-core.js'));
let ok = 0, fehler = 0;
const gleich = (ist, soll, was) => { if (JSON.stringify(ist) === JSON.stringify(soll)) ok++; else { fehler++; console.log('FEHLER ' + was + '\n  ist : ' + JSON.stringify(ist) + '\n  soll: ' + JSON.stringify(soll)); } };
const wahr = (b, was) => { if (b) ok++; else { fehler++; console.log('FEHLER ' + was); } };
const T = s => K.alsText(s);

// ── Personen
gleich(K.personen('Bourdieu P., Wacquant L.').map(K.personText), ['Bourdieu, P.', 'Wacquant, L.'], 'Scopus-Form');
gleich(K.personen('Pierre Bourdieu; Loïc Wacquant').map(K.personText), ['Bourdieu, Pierre', 'Wacquant, Loïc'], 'Vorname Nachname');
gleich(K.personen('Smith, John A.; van der Berg, Anna').map(K.personText), ['Smith, John A.', 'van der Berg, Anna'], 'Komma-Form mit Partikel');
gleich(K.personen('Ludwig van Beethoven').map(K.personText), ['van Beethoven, Ludwig'], 'Partikel ohne Komma');
gleich(K.initialen('Jean-Paul'), 'J.-P.', 'Initialen Bindestrich');
gleich(K.initialen('John Adam'), 'J. A.', 'Initialen zwei Namen');
gleich(K.initialen('JA'), 'J. A.', 'Initialen ohne Punkt');

// ── Stile (bekannte Muster)
const art = K.datensatz({ type: 'article-journal', title: 'Social space and symbolic power', authors: 'Bourdieu, Pierre', container: 'Sociological Theory', date: '1989-03', volume: '7', issue: '1', pages: '14–25', doi: '10.2307/202060' });
gleich(T(K.eintrag('apa', art)), 'Bourdieu, P. (1989). Social space and symbolic power. Sociological Theory, 7(1), 14–25. https://doi.org/10.2307/202060', 'APA Artikel');
gleich(K.alsMarkdown(K.eintrag('apa', art)), 'Bourdieu, P. (1989). Social space and symbolic power. *Sociological Theory*, *7*(1), 14–25. https://doi.org/10.2307/202060', 'APA Kursiv');
gleich(T(K.eintrag('chicago', art)), 'Bourdieu, Pierre. 1989. “Social space and symbolic power.” Sociological Theory 7 (1): 14–25. https://doi.org/10.2307/202060.', 'Chicago Artikel');
gleich(T(K.eintrag('harvard', art)), 'Bourdieu, P. (1989) ‘Social space and symbolic power’, Sociological Theory, 7(1), pp. 14–25. Available at: https://doi.org/10.2307/202060.', 'Harvard Artikel');
gleich(T(K.eintrag('mla', art)), 'Bourdieu, Pierre. “Social space and symbolic power.” Sociological Theory, vol. 7, no. 1, 1989, pp. 14–25. https://doi.org/10.2307/202060.', 'MLA Artikel');
const zwei = K.datensatz({ type: 'article-journal', title: 'Two authors', authors: 'Smith, Jane; Doe, John', container: 'J', date: '2020', volume: '2', pages: '5' });
gleich(T(K.eintrag('apa', zwei)), 'Smith, J., & Doe, J. (2020). Two authors. J, 2, 5.', 'APA zwei Autoren');
gleich(T(K.eintrag('mla', zwei)), 'Smith, Jane, and John Doe. “Two authors.” J, vol. 2, 2020, p. 5.', 'MLA zwei Autoren');
const drei = K.datensatz({ type: 'article-journal', title: 'Many', authors: 'A, A; B, B; C, C', container: 'J', date: '2021' });
gleich(T(K.eintrag('apa', drei)), 'A, A., B, B., & C, C. (2021). Many. J.', 'APA drei Autoren');
gleich(T(K.eintrag('mla', drei)), 'A, A, et al. “Many.” J, 2021.', 'MLA drei Autoren (et al.)');
gleich(T(K.eintrag('harvard', drei)), 'A, A., B, B. and C, C. (2021) ‘Many’, J.', 'Harvard drei Autoren');
const buch = K.datensatz({ type: 'book', title: 'Distinction', authors: 'Bourdieu, Pierre', date: '1984', publisher: 'Harvard University Press', place: 'Cambridge, MA' });
gleich(T(K.eintrag('apa', buch)), 'Bourdieu, P. (1984). Distinction. Harvard University Press.', 'APA Buch');
gleich(K.alsMarkdown(K.eintrag('apa', buch)), 'Bourdieu, P. (1984). *Distinction*. Harvard University Press.', 'APA Buch kursiv');
gleich(T(K.eintrag('chicago', buch)), 'Bourdieu, Pierre. 1984. Distinction. Cambridge, MA: Harvard University Press.', 'Chicago Buch');
gleich(T(K.eintrag('mla', buch)), 'Bourdieu, Pierre. Distinction. Harvard University Press, 1984.', 'MLA Buch');
const kap = K.datensatz({ type: 'chapter', title: 'The forms of capital', authors: 'Bourdieu, Pierre', editors: 'Richardson, John G.', container: 'Handbook of theory and research for the sociology of education', date: '1986', pages: '241-258', publisher: 'Greenwood' });
gleich(T(K.eintrag('apa', kap)), 'Bourdieu, P. (1986). The forms of capital. In J. G. Richardson (Ed.), Handbook of theory and research for the sociology of education (pp. 241–258). Greenwood.', 'APA Kapitel');
const ohneAutor = K.datensatz({ type: 'webpage', title: 'A page', date: '2022', url: 'https://x.org/a' });
wahr(/^A page\b/.test(T(K.eintrag('apa', ohneAutor))) || /^A page/.test(T(K.eintrag('apa', ohneAutor))), 'APA ohne Autor beginnt mit Titel: ' + T(K.eintrag('apa', ohneAutor)));
const ohneDatum = K.datensatz({ type: 'article-journal', title: 'T', authors: 'X, Y', container: 'J' });
wahr(/\(n\.d\.\)/.test(T(K.eintrag('apa', ohneDatum))), 'APA n.d.');
const lit = K.literatur('apa', [zwei, art, buch]).map(T);
wahr(lit[0].startsWith('Bourdieu, P. (1984)') && lit[1].startsWith('Bourdieu, P. (1989)') && lit[2].startsWith('Smith'), 'Sortierung: ' + lit.map(x => x.slice(0, 20)).join(' | '));
wahr(K.literaturDatei('apa', [art], 'html').includes('<i>Sociological Theory</i>'), 'HTML kursiv');
wahr(K.literaturDatei('apa', [art], 'rtf').includes(String.fromCharCode(92) + 'i Sociological Theory'), 'RTF kursiv');

// ── BibTeX Rundlauf
const bibText = K.bibSchreiben([{ satz: art, kw: ['capital', 'class'], note: 'Wichtig & gut', dateien: [{ name: 'paper.pdf', pfad: 'files/paper.pdf', mime: 'application/pdf' }] }, { satz: buch }]);
const zurueck = K.bibLesen(bibText);
gleich(zurueck.length, 2, 'Bib: Anzahl');
gleich([zurueck[0].title, zurueck[0].authors, zurueck[0].container, zurueck[0].volume, zurueck[0].issue, zurueck[0].pages, zurueck[0].doi, zurueck[0].type], ['Social space and symbolic power', 'Bourdieu, Pierre', 'Sociological Theory', '7', '1', '14–25', '10.2307/202060', 'article-journal'], 'Bib: Rundlauf Artikel');
gleich(zurueck[0]._kw, ['capital', 'class'], 'Bib: Schlagwörter');
gleich(zurueck[0]._note, 'Wichtig & gut', 'Bib: Notiz (maskiertes &)');
gleich(zurueck[0]._dateien[0].pfad, 'files/paper.pdf', 'Bib: Dateiverweis');
gleich(zurueck[1].type, 'book', 'Bib: Buch');
// Fremde BibTeX-Datei (Zotero-Stil): Makros, Umlaute, Anführungszeichen, verschachtelte Klammern
const fremd = `@string{jsoc = "Journal of Sociology"}
@article{muller2020,
  author = {M{\\"u}ller, Hans and {World Health Organization} and Gro{\\ss}e, Anna},
  title = {The {B}ourdieu effect: a {\\"u}ber study},
  journal = jsoc,
  year = 2020, month = mar,
  volume = {12}, number = {3}, pages = {100--120},
  doi = {https://doi.org/10.1000/ABC.123},
  keywords = {class; field},
  file = {Full Text PDF:files/1/müller.pdf:application/pdf}
}
@inproceedings{k1, author = "Lee, Kim", title = "Conf paper", booktitle = {Proc. of X}, year = "2019"}
@comment{ignoriert}`;
const f = K.bibLesen(fremd);
gleich(f.length, 2, 'Fremde Bib: Anzahl');
gleich(f[0].title, 'The Bourdieu effect: a über study', 'Fremde Bib: Titel mit Latex');
gleich(f[0].authors, 'Müller, Hans; {World Health Organization}; Große, Anna', 'Fremde Bib: Autoren (Umlaut, Körperschaft, ß)');
gleich(f[0].container, 'Journal of Sociology', 'Fremde Bib: Makro');
gleich(f[0].date, '2020-03', 'Fremde Bib: Datum');
gleich(f[0].doi, '10.1000/abc.123', 'Fremde Bib: DOI normalisiert');
gleich(f[0]._dateien[0].pfad, 'files/1/müller.pdf', 'Fremde Bib: Zotero-Dateifeld');
gleich(f[1].type, 'paper-conference', 'Fremde Bib: Konferenz');

// ── RIS Rundlauf
const risText = K.risSchreiben([{ satz: art, kw: ['a', 'b'], note: 'Notiz' }, { satz: kap }]);
const r = K.risLesen(risText);
gleich(r.length, 2, 'RIS: Anzahl');
gleich([r[0].title, r[0].authors, r[0].container, r[0].volume, r[0].issue, r[0].pages, r[0].doi, r[0].date, r[0].type], ['Social space and symbolic power', 'Bourdieu, Pierre', 'Sociological Theory', '7', '1', '14–25', '10.2307/202060', '1989-03', 'article-journal'], 'RIS: Rundlauf');
gleich(r[0]._kw, ['a', 'b'], 'RIS: Schlagwörter');
gleich(r[1].type, 'chapter', 'RIS: Kapitel');
gleich(r[1].editors, 'Richardson, John G.', 'RIS: Herausgeber');
const risFremd = 'TY  - JOUR\nAU  - Doe, Jane\nAU  - Roe, R.\nT1  - Lines that wrap\n  onto the next line\nJF  - Journal X\nPY  - 2018///\nSP  - 5\nEP  - 9\nSN  - 1234-5678\nER  - \n';
const rf = K.risLesen(risFremd)[0];
gleich([rf.title, rf.pages, rf.issn, rf.authors, rf.date], ['Lines that wrap onto the next line', '5–9', '1234-5678', 'Doe, Jane; Roe, R.', '2018'], 'RIS fremd');

// ── CSL-JSON Rundlauf
const csl = K.cslSchreiben([{ id: 'x1', satz: art, kw: ['k'] }, { id: 'x2', satz: buch }]);
const c = K.cslLesen(csl);
gleich([c[0].title, c[0].authors, c[0].date, c[0].pages, c[0].doi, c[0].type], ['Social space and symbolic power', 'Bourdieu, Pierre', '1989-03', '14–25', '10.2307/202060', 'article-journal'], 'CSL: Rundlauf');
gleich(c[1].type, 'book', 'CSL: Buch');

// ── CSV Rundlauf (Semikolon und Komma, Anführungszeichen, Zeilenumbrüche)
const csv = K.csvSchreiben([{ id: 'e1', satz: K.datensatz({ type: 'article-journal', title: 'A, "quoted" title', authors: 'X, Y; Z, W', container: 'J', date: '2020', abstract: 'Zeile1\nZeile2' }), kw: ['k1', 'k2'] }]);
const cs = K.csvLesen(csv);
gleich([cs[0].title, cs[0].authors, cs[0].abstract, cs[0]._kw], ['A, "quoted" title', 'X, Y; Z, W', 'Zeile1 Zeile2', ['k1', 'k2']], 'CSV: Rundlauf');
gleich(K.csvLesen('Titel;Autoren;Jahr\nEin Titel;Müller, A.;2001\n').map(x => x.title + '|' + x.date), ['Ein Titel|2001'], 'CSV: deutsch mit Semikolon');

// ── Erkennen
gleich(K.lesen(bibText, 'x.txt').format, 'bib', 'Erkennen bib am Inhalt');
gleich(K.lesen(risText, 'x.txt').format, 'ris', 'Erkennen ris am Inhalt');
gleich(K.lesen(csl, 'x.json').format, 'csl', 'Erkennen csl');

// ── Dubletten
const e = [
  { id: 'a', satz: K.datensatz({ title: 'Social space and symbolic power', authors: 'Bourdieu, P.', date: '1989', doi: '10.2307/202060' }) },
  { id: 'b', satz: K.datensatz({ title: 'Social Space and Symbolic Power.', authors: 'Bourdieu, Pierre', date: '1989' }) },
  { id: 'c', satz: K.datensatz({ title: 'Something else entirely about fields', authors: 'Other, A', date: '2001', doi: 'https://doi.org/10.2307/202060' }) },
  { id: 'd', satz: K.datensatz({ title: 'The forms of capital in modern societies', authors: 'Bourdieu, P.', date: '1986' }) },
  { id: 'e', satz: K.datensatz({ title: 'The forms of capital in modern societies', authors: 'Smith, J.', date: '2010' }) },
  { id: 'f', satz: K.datensatz({ title: 'Short', authors: 'A', date: '2000' }) }, { id: 'g', satz: K.datensatz({ title: 'Short', authors: 'A', date: '2000' }) },
  { id: 'h', satz: K.datensatz({ title: 'The forms of capital in modern societies.', authors: 'Bourdieu, P.', date: '1987' }) },
];
const g = K.dubletten(e).map(x => x.ids.sort().join(','));
gleich(g.sort(), ['a,b,c', 'd,h'], 'Dubletten: Gruppen (DOI verbindet a und c, Titel verbindet a/b; Autor trennt d/e; kurze Titel ignoriert)');
gleich(K.dubletten(e, [K.paarKey('d', 'h')]).map(x => x.ids.sort().join(',')).sort(), ['a,b,c'], 'Dubletten: ignorierte Paare');

// ── ZIP (Schreiben, Lesen) incl. Umlautnamen und Binärdaten
const bin = new Uint8Array(70000); for (let i = 0; i < bin.length; i++) bin[i] = (i * 31 + (i >> 8)) & 255;
const zip = K.zipSchreiben([{ name: 'records.json', daten: '{"ä":1}' }, { name: 'files/müller 1.pdf', daten: bin }]);
const eintr = await K.zipLesen(zip);
gleich(eintr.map(x => x.name), ['records.json', 'files/müller 1.pdf'], 'ZIP: Namen');
gleich(new TextDecoder().decode(await eintr[0].daten()), '{"ä":1}', 'ZIP: Text');
const bin2 = await eintr[1].daten(); wahr(bin2.length === bin.length && bin2.every((v, i) => v === bin[i]), 'ZIP: Binärdaten identisch');
wahr(K.crc32(new TextEncoder().encode('123456789')) === 0xCBF43926, 'CRC32 Prüfwert');
// Fremdes ZIP mit Deflate (von Node zlib erzeugt, wie jedes Programm es schreibt)
const zlib = require('zlib');
const kompr = zlib.deflateRawSync(Buffer.from('Hallo Hallo Hallo Hallo'));
const nm = Buffer.from('a.txt'); const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(kompr.length, 18); lh.writeUInt32LE(23, 22); lh.writeUInt16LE(nm.length, 26);
const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(kompr.length, 20); ch.writeUInt32LE(23, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(0, 42);
const en = Buffer.alloc(22); en.writeUInt32LE(0x06054b50, 0); en.writeUInt16LE(1, 8); en.writeUInt16LE(1, 10); en.writeUInt32LE(46 + nm.length, 12); en.writeUInt32LE(30 + nm.length + kompr.length, 16);
const fz = await K.zipLesen(new Uint8Array(Buffer.concat([lh, nm, kompr, ch, nm, en])));
gleich(new TextDecoder().decode(await fz[0].daten()), 'Hallo Hallo Hallo Hallo', 'ZIP: Deflate gelesen');

// ── Base64
const b64 = K.inB64(bin); const zur = K.ausB64(b64); wahr(zur.length === bin.length && zur.every((v, i) => v === bin[i]), 'Base64 Rundlauf (70 kB)');

// ── Dokumenttypen (Zotero-Typologie)
{
  wahr(K.TYPEN.length >= 36, 'Dokumenttypen: mindestens 36 (' + K.TYPEN.length + ')');
  const kern = ['article-journal', 'article-magazine', 'article-newspaper', 'book', 'collection', 'proceedings', 'chapter', 'paper-conference', 'speech', 'panel', 'thesis', 'report', 'interview', 'motion_picture', 'video-recording', 'audio-recording', 'podcast', 'broadcast', 'webpage', 'blog', 'dataset', 'document'];
  wahr(kern.every(t => K.TYPEN.includes(t)), 'Dokumenttypen: Artikel, Bücher, Sammelband, Tagung, Abschlussarbeit, Interview, Podiumsdiskussion, Medien, Web vorhanden');
  let alleOk = true, schlecht = [];
  for (const t of K.TYPEN) {
    const satz = Object.assign(K.leer(), { type: t, title: 'Testtitel ' + t, authors: 'Muster, Anna; Beispiel, Bernd', container: 'Behälter', date: '2020-05-01', volume: '3', issue: '2', pages: '10–20', publisher: 'Verlag', place: 'Wien' });
    for (const st of K.STILE) { try { const x = K.alsText(K.eintrag(st, satz)); if (!/Testtitel/.test(x) || !/2020/.test(x)) { alleOk = false; schlecht.push(t + '/' + st); } } catch (e) { alleOk = false; schlecht.push(t + '/' + st + ': ' + e.message); } }
    const ris = K.risLesen(K.risSchreiben([{ satz, kw: [] }]))[0], bib = K.bibLesen(K.bibSchreiben([{ satz, kw: [] }]))[0], csl = K.cslLesen(K.cslSchreiben([{ satz, kw: [] }]))[0];
    for (const [n, r] of [['RIS', ris], ['BibTeX', bib], ['CSL', csl]]) { if (!r || r.title !== satz.title) { alleOk = false; schlecht.push(t + ' ' + n + ' Titel'); } else if (K.FAMILIE(r.type) !== K.FAMILIE(t) && r.type !== 'document' && r.type !== 'article-journal') { alleOk = false; schlecht.push(t + ' ' + n + ' → ' + r.type); } }
  }
  wahr(alleOk, 'Dokumenttypen: alle Typen in allen vier Stilen zitierbar, Rundlauf RIS, BibTeX, CSL erhält Titel und Familie ' + schlecht.slice(0, 6).join(' | '));
  gleich(K.cslLesen(K.cslSchreiben([{ satz: Object.assign(K.leer(), { type: 'interview', title: 'I' }), kw: [] }]))[0].type, 'interview', 'Dokumenttypen: Interview bleibt Interview (CSL)');
  gleich(K.risLesen(['TY  - EDBOOK', 'TI  - Sammelband', 'ER  - '].join(String.fromCharCode(10)))[0].type, 'collection', 'Dokumenttypen: RIS EDBOOK → Sammelband');
  gleich(K.risLesen(['TY  - MGZN', 'TI  - M', 'ER  - '].join(String.fromCharCode(10)))[0].type, 'article-magazine', 'Dokumenttypen: RIS MGZN → Magazinartikel');
  gleich(K.bibLesen('@proceedings{k, title={Tagungsband}, year={2020}}')[0].type, 'proceedings', 'Dokumenttypen: BibTeX proceedings → Tagungsband');
  gleich(K.typVon('Newspaper Article', false), 'article-newspaper', 'Dokumenttypen: typVon Zeitung');
}

console.log(`${ok} Prüfungen bestanden, ${fehler} Fehler.`);
process.exit(fehler ? 1 : 0);
