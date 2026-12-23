/**
 * SLR Harvester Web — The Visualizations view: choose a scope (project, collection, query or tag) and
 * a stage, then a chart from a catalogue in six groups. The existing charts of
 * views.js are used unchanged and receive the filtered list; the others are drawn
 * here. Global: window.SLRGrafiken
 */
(function () {
  'use strict';
  if (window.SLRGrafiken) return;
  const DE = (window.SLRLang ? SLRLang.de : false);
  const T = (de, en) => (DE ? de : en);
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const app = () => window.SLRApp, V = () => window.SLRViews, LIT = () => window.SLRLit;
  const KEY = 'slr-charts';
  const lc = s => String(s || '').toLowerCase();
  const zahl = n => Number(n || 0).toLocaleString(DE ? 'de' : 'en');
  const prozent = (n, g) => g ? (n / g * 100).toLocaleString(DE ? 'de' : 'en', { maximumFractionDigits: 1 }) + ' %' : '–';
  const FARBE = ['#4e9bd8', '#e69f00', '#22a05b', '#c0687d', '#7f8fe0', '#3fb6b0', '#d36aa2', '#b8a032', '#8d93a0', '#d9822b'];
  const STUFE_NAME = { initial: 'Initial', selected: 'Selected', korpus: T('Korpus', 'Corpus'), ausgeschlossen: T('Ausgeschlossen', 'Excluded') };
  const STUFE_F = { initial: '#8fa0b8', selected: '#e69f00', korpus: '#22a05b', ausgeschlossen: '#6b7280' };
  const STUFE_ORDER = ['initial', 'selected', 'korpus', 'ausgeschlossen'];

  // ── Zustand ─────────────────────────────────────────────────────────────────────────────────────
  const S = (() => { let o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { /* ignore */ } return Object.assign({ chart: 'ring', stufe: 'alle', menge: { typ: 'projekt' }, gruppe: 'tag', top: 15, dimX: 'doctype', dimY: 'stufe', dimS: 'doctype', dimV: 'doctype', mitAbstract: false, ohneKeine: false, nachStufe: true, folder: '' }, o); })();
  const sichern = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (_) { /* ignore */ } };

  // ── Bereich ─────────────────────────────────────────────────────────────────────────────────────
  const stufeVon = a => a.corpus ? 'korpus' : a.selected ? 'selected' : a.excluded ? 'ausgeschlossen' : 'initial';
  const STUFEN = {
    alle: { name: T('Alle', 'All'), f: () => true, def: T('Alle Treffer des Bereichs, unabhängig vom Stand des Screenings.', 'All hits of the scope, whatever the screening state.') },
    initial: { name: 'Initial', f: a => stufeVon(a) === 'initial', def: T('Noch nicht gescreent: weder Selected noch Korpus noch ausgeschlossen.', 'Not screened yet: neither selected, corpus nor excluded.') },
    selected: { name: 'Selected', f: a => a.selected && !a.corpus, def: T('Ausgewählt, aber noch nicht im Korpus (nach dem Titel-/Abstract-Screening).', 'Selected, but not yet in the corpus (after title/abstract screening).') },
    selectedAlle: { name: T('Selected + Korpus', 'Selected + corpus'), f: a => !!a.selected, def: T('Alle ausgewählten Arbeiten, einschließlich derer im Korpus.', 'All selected works, including those in the corpus.') },
    korpus: { name: T('Korpus', 'Corpus'), f: a => !!a.corpus, def: T('Die Endmenge der Übersicht.', 'The final set of the review.') }
  };
  function mengeListe(artikel, pd) {
    const m = S.menge || { typ: 'projekt' };
    if (m.typ === 'coll') return artikel.filter(a => a._lit && a._lit.coll && a._lit.coll.includes(m.id));
    if (m.typ === 'query') return artikel.filter(a => Array.isArray(a._runs) && a._runs.includes(m.i));
    if (m.typ === 'tag') return artikel.filter(a => a._lit && a._lit.kw && a._lit.kw.some(x => lc(x) === lc(m.id)));
    return artikel;
  }
  const bereichListe = (artikel, pd) => mengeListe(artikel, pd).filter((STUFEN[S.stufe] || STUFEN.alle).f);
  function mengeName(pd) {
    const m = S.menge || { typ: 'projekt' };
    if (m.typ === 'coll') { const b = pd && pd.library; const c = b && (b.collections || []).find(x => x.id === m.id); return T('Sammlung ', 'Collection ') + (c ? c.name : m.id); }
    if (m.typ === 'query') { const r = ((pd && pd.searchLog) || [])[m.i]; return T('Suchanfrage ', 'Query ') + (r ? kurz(r.query, 48) : m.i); }
    if (m.typ === 'tag') return 'Tag #' + m.id;
    return T('Ganzes Projekt', 'Whole project');
  }
  const kurz = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

  // ── Dimensionen: wonach sich Artikel einteilen lassen ────────────────────────────────────────────
  const jahrVon = a => { const y = a.yearNum || parseInt(String(a.date || '').slice(0, 4), 10) || 0; return y >= 1000 && y <= 2200 ? y : 0; };
  const personen = a => { try { const K = LIT().K; return K.personen(K.ausArtikel(a).authors); } catch (_) { return String(a.authors || '').split(/;|,(?=\s*[A-Z])/).map(x => ({ family: x.trim(), given: '' })).filter(x => x.family); } };
  const BINS_ZIT = [[0, 0, '0'], [1, 4, '1–4'], [5, 9, '5–9'], [10, 24, '10–24'], [25, 49, '25–49'], [50, 99, '50–99'], [100, 249, '100–249'], [250, 1e9, '250+']];
  const BINS_AUT = [[1, 1, '1'], [2, 2, '2'], [3, 3, '3'], [4, 4, '4'], [5, 7, '5–7'], [8, 1e9, '8+']];
  const bin = (bins, n) => { const b = bins.find(x => n >= x[0] && n <= x[1]) || bins[bins.length - 1]; return [{ k: b[2], l: b[2] }]; };
  const STOP = new Set(('the of and in to a an for on with by from as at is are was were be been this that these those it its into than then their they we our us can may not or but also which who whom whose has have had using use used based study studies paper article review analysis results result approach new between within through about over under after before more most other such only both each how what when where while during among across via per et al one two three de la le les des du et en un une pour par sur dans avec est sont der die das und oder von zu mit für auf ist sind den dem des ein eine einer eines im am an als auch bei nach über unter zwischen wie wird werden wurde nicht sich zur zum aus bis nur noch sehr el los las del con por una para como se su sus es').split(/\s+/));
  const begriffe = (a, mitAbstract) => { const t = (a.title || '') + (mitAbstract ? ' ' + (a.abstract || '') : ''); const out = new Set(); for (const w of t.toLowerCase().match(/[\p{L}][\p{L}-]{2,}/gu) || []) if (!STOP.has(w) && !/^\d/.test(w)) out.add(w); return [...out]; };
  function docKey(a) { const V0 = V(); return V0 && V0.normalizeDocTypeKey ? V0.normalizeDocTypeKey(a.docType, a.source) : (a.docType || ''); }
  const DB_NAME = { scopus: 'Scopus', openalex: 'OpenAlex', pubmed: 'PubMed', crossref: 'Crossref', arxiv: 'arXiv', doaj: 'DOAJ', s2: 'Semantic Scholar', import: T('Import', 'Import') };
  const quelleVon = a => { const s = a.source || (/^openalex:/.test(a.eid || '') ? 'openalex' : /^pmid:|^pubmed:/.test(a.eid || '') ? 'pubmed' : /^crossref:/.test(a.eid || '') ? 'crossref' : 'scopus'); return s; };
  const DIMS = {
    stufe: { n: T('Stufe', 'Stage'), reihe: STUFE_ORDER, w: a => [{ k: stufeVon(a), l: STUFE_NAME[stufeVon(a)] }], gruppe: 'stufe' },
    jahr: { n: T('Jahr', 'Year'), reihe: 'zahl', w: a => { const y = jahrVon(a); return y ? [{ k: String(y), l: String(y) }] : []; }, leer: T('Ohne Jahr', 'No year') },
    dekade: { n: T('Jahrzehnt', 'Decade'), reihe: 'zahl', w: a => { const y = jahrVon(a); return y ? [{ k: String(Math.floor(y / 10) * 10), l: Math.floor(y / 10) * 10 + 'er' }] : []; }, leer: T('Ohne Jahr', 'No year') },
    doctype: { n: T('Dokumenttyp (Quelle)', 'Document type (source)'), w: a => { const k = docKey(a), V0 = V(); return k ? [{ k, l: V0 && V0.formatDocTypeLabel ? V0.formatDocTypeLabel(k) : k }] : []; }, leer: T('Unbekannter Typ', 'Unknown type') },
    typ: { n: T('Dokumenttyp (Literaturmanager)', 'Document type (library)'), w: a => { try { const t = LIT().K.ausArtikel(a).type; return [{ k: t, l: LIT().typName ? LIT().typName(t) : t }]; } catch (_) { return []; } } },
    tag: { n: T('Kategorie (Auto-Tag)', 'Category (auto tag)'), w: a => (a.tag && a.tag !== 'None') ? [{ k: a.tag, l: a.tag, hex: (V() && V().tagColor && V().tagColor(app().state.projectData, a.color)) || '' }] : [], leer: T('Ohne Kategorie', 'No category') },
    eigene: { n: T('Eigene Tags', 'Own tags'), w: a => ((a._lit && a._lit.kw) || []).map(k => ({ k: lc(k), l: '#' + k })), leer: T('Ohne Tag', 'No tag') },
    sammlung: { n: T('Sammlung', 'Collection'), w: a => ((a._lit && a._lit.coll) || []).map(id => { const b = (app().state.projectData || {}).library; const c = b && (b.collections || []).find(x => x.id === id); return { k: id, l: c ? c.name : id }; }), leer: T('In keiner Sammlung', 'In no collection') },
    land: { n: T('Land (Einrichtungen)', 'Country (affiliations)'), w: a => { const V0 = V(); return V0 && V0.getAffiliationCountries ? V0.getAffiliationCountries(a).map(c => ({ k: c.code, l: c.name })) : []; }, leer: T('Ohne Länderangabe', 'No country data') },
    quelle: { n: T('Datenbank', 'Database'), w: a => { const s = quelleVon(a); return [{ k: s, l: DB_NAME[s] || s }]; } },
    suchlauf: { n: T('Suchanfrage', 'Query'), w: a => (Array.isArray(a._runs) ? a._runs : []).map(i => { const r = ((app().state.projectData || {}).searchLog || [])[i]; return { k: String(i), l: r ? kurz(r.query, 60) + ' · ' + (DB_NAME[quelleVon({ source: r.source, eid: '' })] || r.source || '') : String(i) }; }), leer: T('Ohne Suchlauf', 'No query') },
    zeitschrift: { n: T('Zeitschrift / Quelle', 'Journal / source'), w: a => a.publicationName ? [{ k: lc(a.publicationName), l: a.publicationName }] : [], leer: T('Ohne Angabe', 'Not given') },
    autor: { n: T('Autor:in', 'Author'), w: a => personen(a).map(p => { const n = p.literal ? p.family : p.family + (p.given ? ' ' + String(p.given).split(/[\s.-]+/).filter(Boolean).map(x => x[0].toUpperCase()).join('') : ''); return { k: lc(n), l: n }; }), leer: T('Ohne Autor:innen', 'No authors') },
    disziplin: { n: T('Disziplin (OpenAlex)', 'Discipline (OpenAlex)'), w: a => (Array.isArray(a.openAlexFields) ? a.openAlexFields : []).map(x => ({ k: lc(x), l: x })), leer: T('Ohne Fachangabe', 'No field data') },
    teilgebiet: { n: T('Teilgebiet (OpenAlex)', 'Subfield (OpenAlex)'), w: a => (Array.isArray(a.openAlexSubfields) ? a.openAlexSubfields : []).map(x => ({ k: lc(x), l: x })), leer: T('Ohne Fachangabe', 'No field data') },
    sprache: { n: T('Sprache', 'Language'), w: a => { try { const l = LIT().K.ausArtikel(a).language; return l ? [{ k: lc(l), l: l }] : []; } catch (_) { return []; } }, leer: T('Ohne Angabe', 'Not given') },
    zitate: { n: T('Zitierungen', 'Citations'), reihe: BINS_ZIT.map(b => b[2]), w: a => bin(BINS_ZIT, a.citedby || 0) },
    autorenzahl: { n: T('Zahl der Autor:innen', 'Number of authors'), reihe: BINS_AUT.map(b => b[2]), w: a => { const n = personen(a).length; return n ? bin(BINS_AUT, n) : []; }, leer: T('Ohne Autor:innen', 'No authors') },
    begriff: { n: T('Begriff (Titel)', 'Term (title)'), w: a => begriffe(a, S.mitAbstract).map(w => ({ k: w, l: w })), leer: '' }
  };
  const DIM_AUSWAHL = ['stufe', 'jahr', 'dekade', 'doctype', 'typ', 'tag', 'eigene', 'sammlung', 'land', 'quelle', 'suchlauf', 'zeitschrift', 'autor', 'disziplin', 'teilgebiet', 'sprache', 'zitate', 'autorenzahl', 'begriff'];
  function zaehle(list, dimId, o) {
    o = o || {}; const D = DIMS[dimId], m = new Map();
    for (const a of list) { const st = stufeVon(a); let ws = D.w(a); if (!ws.length) { if (o.ohneKeine || !D.leer) continue; ws = [{ k: '_keine', l: D.leer }]; }
      for (const v of ws) { let e = m.get(v.k); if (!e) { e = { k: v.k, l: v.l, hex: v.hex || '', n: 0, s: { initial: 0, selected: 0, korpus: 0, ausgeschlossen: 0 }, zit: 0, arts: [] }; m.set(v.k, e); } e.n++; e.s[st]++; e.zit += a.citedby || 0; e.arts.push(a); } }
    let arr = [...m.values()];
    if (D.reihe === 'zahl') arr.sort((x, y) => (x.k === '_keine') - (y.k === '_keine') || (+x.k - +y.k));
    else if (Array.isArray(D.reihe)) arr.sort((x, y) => { const i = D.reihe.indexOf(x.k), j = D.reihe.indexOf(y.k); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j); });
    else arr.sort((x, y) => (x.k === '_keine') - (y.k === '_keine') || y.n - x.n || String(x.l).localeCompare(String(y.l), undefined, { sensitivity: 'base' }));
    return arr;
  }

  // ── Zeichner: Balken (HTML, wie die bisherigen), Kreuztabelle, Zeitreihen (SVG) ───────────────────
  function balken(arr, o) {
    o = o || {}; if (!arr.length) return { html: `<div class="viz-empty-bars">${esc(T('Keine Daten in diesem Bereich.', 'No data in this scope.'))}</div>`, csv: () => [], svg: null };
    const max = Math.max(...arr.map(e => e.n), 1), gesamt = o.gesamt || arr.reduce((s, e) => s + e.n, 0), lw = Math.min(38, Math.max(10, ...arr.map(e => String(e.l).length)) + (o.rang ? 4 : 1));
    const zeilen = arr.map((e, i) => { const breite = e.n / max * 100; const bar = o.stufen ? STUFE_ORDER.filter(s => e.s[s]).map(s => `<span class="grf-seg" style="width:${(e.s[s] / e.n * breite).toFixed(2)}%;background:${STUFE_F[s]}" title="${esc(STUFE_NAME[s])}: ${e.s[s]}"></span>`).join('') : `<span class="grf-seg" style="width:${breite.toFixed(2)}%;background:${esc(e.hex || o.farbe || 'var(--accent)')}"></span>`;
      return `<div class="viz-bar-row"><div class="viz-bar-label" title="${esc(e.l)}">${o.rang ? `<span class="viz-rank">${i + 1}</span>` : ''}${esc(e.l)}</div><div class="viz-bar-track grf-track">${bar}</div><div class="viz-bar-count"><strong>${zahl(e.n)}</strong> <span class="viz-bar-pct">${prozent(e.n, gesamt)}</span></div></div>`; }).join('');
    const legende = o.stufen ? `<div class="grf-legende">${STUFE_ORDER.filter(s => arr.some(e => e.s[s])).map(s => `<span><i style="background:${STUFE_F[s]}"></i>${esc(STUFE_NAME[s])}</span>`).join('')}</div>` : '';
    return { html: `${legende}<div class="viz-bars-scroll grf-bars" style="--bar-label-w:${lw}ch;--bar-track-h:18px">${zeilen}</div>`, csv: () => [[o.dimName || T('Wert', 'Value'), T('Anzahl', 'Count'), T('Anteil', 'Share')].concat(o.stufen ? STUFE_ORDER.map(s => STUFE_NAME[s]) : [])].concat(arr.map(e => [e.l, e.n, prozent(e.n, gesamt)].concat(o.stufen ? STUFE_ORDER.map(s => e.s[s]) : []))), svg: c => svgBalken(arr, o, c, gesamt, max) };
  }
  const palette = ex => ex ? { bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#0d1117', text: getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#e6edf3', muted: getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim() || '#8b949e', grid: getComputedStyle(document.documentElement).getPropertyValue('--border').trim() || '#30363d', accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#31e6d3' } : { bg: 'transparent', text: 'var(--text)', muted: 'var(--text-muted)', grid: 'var(--border)', accent: 'var(--accent)' };
  function svgBalken(arr, o, c, gesamt, max) {
    c = c || palette(false); const LW = 220, BW = 520, H = 22, W = LW + BW + 90, hoch = arr.length * H + 12;
    const zl = arr.map((e, i) => { const y = 6 + i * H, w = e.n / max * BW; let x = LW; const seg = o.stufen ? STUFE_ORDER.filter(s => e.s[s]).map(s => { const sw = e.s[s] / e.n * w; const r = `<rect x="${x.toFixed(1)}" y="${y + 3}" width="${sw.toFixed(1)}" height="${H - 8}" fill="${STUFE_F[s]}"/>`; x += sw; return r; }).join('') : `<rect x="${LW}" y="${y + 3}" width="${w.toFixed(1)}" height="${H - 8}" fill="${esc(e.hex || c.accent)}"/>`;
      return `<text x="${LW - 8}" y="${y + 15}" text-anchor="end" font-size="12" fill="${c.text}">${esc(kurz(e.l, 34))}</text>${seg}<text x="${LW + w + 6}" y="${y + 15}" font-size="12" fill="${c.muted}">${e.n} · ${prozent(e.n, gesamt)}</text>`; }).join('');
    return { w: W, h: hoch, inhalt: zl };
  }
  function kreuz(list, dx, dy, o) {
    const X = zaehle(list, dx, { ohneKeine: o.ohneKeine }), Y = zaehle(list, dy, { ohneKeine: o.ohneKeine }); const tx = Array.isArray(DIMS[dx].reihe) || DIMS[dx].reihe === 'zahl' ? X.slice(0, 14) : X.sort((a, b) => b.n - a.n).slice(0, 10), ty = (Array.isArray(DIMS[dy].reihe) || DIMS[dy].reihe === 'zahl') ? Y.slice(0, 16) : Y.sort((a, b) => b.n - a.n).slice(0, 14);
    if (!tx.length || !ty.length) return { html: `<div class="viz-empty-bars">${esc(T('Keine Daten in diesem Bereich.', 'No data in this scope.'))}</div>`, csv: () => [], svg: null };
    const kx = new Set(tx.map(e => e.k)), cell = new Map(); let max = 1, DX = DIMS[dx];
    for (const e of ty) { const r = new Map(); for (const a of e.arts) { let ws = DX.w(a); if (!ws.length) ws = (o.ohneKeine || !DX.leer) ? [] : [{ k: '_keine' }]; for (const v of ws) if (kx.has(v.k)) r.set(v.k, (r.get(v.k) || 0) + 1); } for (const n of r.values()) max = Math.max(max, n); cell.set(e.k, r); }
    const kopf = tx.map(e => `<th scope="col" title="${esc(e.l)}"><span>${esc(kurz(e.l, 16))}</span></th>`).join('');
    const zeilen = ty.map(e => `<tr><th scope="row" title="${esc(e.l)}">${esc(kurz(e.l, 34))}</th>${tx.map(x => { const n = cell.get(e.k).get(x.k) || 0; return `<td${n ? ` style="--w:${(Math.max(.08, n / max) * 100).toFixed(0)}%"` : ' class="grf-null"'} title="${esc(e.l + ' × ' + x.l + ': ' + n)}">${n || ''}</td>`; }).join('')}<td class="grf-sum">${e.n}</td></tr>`).join('');
    return { html: `<div class="grf-heat-wrap"><table class="grf-heat"><thead><tr><th></th>${kopf}<th class="grf-sum">∑</th></tr></thead><tbody>${zeilen}</tbody></table></div>`, csv: () => [[DIMS[dy].n + ' \\ ' + DIMS[dx].n].concat(tx.map(e => e.l), ['∑'])].concat(ty.map(e => [e.l].concat(tx.map(x => cell.get(e.k).get(x.k) || 0), [e.n]))), svg: c => svgKreuz(tx, ty, cell, max, c) };
  }
  function svgKreuz(tx, ty, cell, max, c) {
    c = c || palette(false); const LW = 200, CW = 54, CH = 22, KH = 90; const W = LW + tx.length * CW + 10, H = KH + ty.length * CH + 10;
    const kopf = tx.map((e, i) => `<text transform="translate(${LW + i * CW + CW / 2},${KH - 6}) rotate(-45)" font-size="11" fill="${c.muted}">${esc(kurz(e.l, 18))}</text>`).join('');
    const zl = ty.map((e, j) => `<text x="${LW - 6}" y="${KH + j * CH + 15}" text-anchor="end" font-size="12" fill="${c.text}">${esc(kurz(e.l, 30))}</text>` + tx.map((x, i) => { const n = cell.get(e.k).get(x.k) || 0; return `<rect x="${LW + i * CW}" y="${KH + j * CH}" width="${CW - 2}" height="${CH - 2}" fill="${n ? c.accent : c.grid}" fill-opacity="${n ? Math.max(.12, n / max).toFixed(2) : .12}"/>${n ? `<text x="${LW + i * CW + CW / 2 - 1}" y="${KH + j * CH + 15}" text-anchor="middle" font-size="11" fill="${c.text}">${n}</text>` : ''}`; }).join('')).join('');
    return { w: W, h: H, inhalt: kopf + zl };
  }
  // Zeitreihen als SVG in Pixelmaßen (rollbar), damit die Schrift auf dem Telefon lesbar bleibt
  function zeit(spalten, serien, o) {
    o = o || {}; const n = spalten.length; if (!n) return { html: `<div class="viz-empty-bars">${esc(T('Keine Daten in diesem Bereich.', 'No data in this scope.'))}</div>`, csv: () => [], svg: null };
    const L0 = 46, R0 = 16, T0 = 14, B0 = 38, SW = o.schritt || 26, H = 260; const W = L0 + R0 + n * SW; const gesamt = spalten.map((_, i) => serien.reduce((s, x) => s + (x.w[i] || 0), 0)); const stapel = !!o.stapel;
    const max = Math.max(1, stapel ? Math.max(...gesamt) : Math.max(...serien.map(x => Math.max(...x.w.map(v => v || 0)))));
    const stufe = Math.pow(10, Math.floor(Math.log10(max))); const schritt = [1, 2, 5, 10].map(f => f * stufe).find(s => max / s <= 5) || stufe * 10; const top = Math.ceil(max / schritt) * schritt;
    const y = v => T0 + (H - T0 - B0) * (1 - v / top); const x = i => L0 + i * SW + SW / 2;
    const bild = c => {
      let g = ''; for (let v = 0; v <= top; v += schritt) g += `<line x1="${L0}" x2="${W - R0}" y1="${y(v)}" y2="${y(v)}" stroke="${c.grid}" stroke-opacity=".6"/><text x="${L0 - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="${c.muted}">${v}</text>`;
      const ticks = spalten.map((s, i) => (n <= 20 || i % Math.ceil(n / 20) === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - B0 + 16}" text-anchor="middle" font-size="11" fill="${c.muted}">${esc(s)}</text>` : '').join('');
      let d = '';
      if (stapel) { const unten = spalten.map(() => 0); serien.forEach(sr => { sr.w.forEach((v, i) => { if (!v) return; const h = (H - T0 - B0) * v / top; d += `<rect x="${L0 + i * SW + 3}" y="${(y(0) - unten[i] - h).toFixed(1)}" width="${SW - 6}" height="${h.toFixed(1)}" fill="${sr.f}"><title>${esc(spalten[i] + ' · ' + sr.l + ': ' + v)}</title></rect>`; unten[i] += h; }); }); }
      else serien.forEach(sr => { const pts = sr.w.map((v, i) => `${x(i).toFixed(1)},${y(v || 0).toFixed(1)}`).join(' '); d += `<polyline points="${pts}" fill="none" stroke="${sr.f}" stroke-width="2.2" stroke-linejoin="round"/>` + (n <= 40 ? sr.w.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v || 0).toFixed(1)}" r="2.6" fill="${sr.f}"><title>${esc(spalten[i] + ' · ' + sr.l + ': ' + (Math.round((v || 0) * 10) / 10))}</title></circle>`).join('') : ''); });
      return { w: W, h: H, inhalt: g + ticks + d };
    };
    const leg = `<div class="grf-legende">${serien.map(s => `<span><i style="background:${s.f}"></i>${esc(s.l)}</span>`).join('')}</div>`;
    const sv = bild(palette(false));
    return { html: `${leg}<div class="grf-zeit-wrap"><svg class="grf-zeit" viewBox="0 0 ${sv.w} ${sv.h}" width="${sv.w}" height="${sv.h}" role="img" aria-label="${esc(o.titel || '')}">${sv.inhalt}</svg></div>`, csv: () => [[o.spalte || T('Zeitraum', 'Period')].concat(serien.map(s => s.l))].concat(spalten.map((s, i) => [s].concat(serien.map(x => Math.round((x.w[i] || 0) * 100) / 100)))), svg: c => bild(c || palette(false)), legende: serien };
  }
  const jahrSpanne = list => { const ys = list.map(jahrVon).filter(Boolean); if (!ys.length) return []; const a = Math.min(...ys), b = Math.max(...ys); return Array.from({ length: b - a + 1 }, (_, i) => a + i); };
  const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0, median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  // ── Katalog ─────────────────────────────────────────────────────────────────────────────────────
  const GRUPPEN = [['uebersicht', T('Überblick', 'Overview')], ['zeit', T('Zeit', 'Time')], ['biblio', T('Bibliometrie', 'Bibliometrics')], ['inhalt', T('Inhalt', 'Content')], ['fach', T('Fach und Methode', 'Field and method')], ['herkunft', T('Herkunft und Suche', 'Origin and search')]];
  function haeufig(dim, o) { return ctx => { const arr = zaehle(ctx.liste, dim, { ohneKeine: S.ohneKeine || o.ohneKeine }); const top = S.top === 'alle' ? arr.length : S.top; const bleib = o.nachZahl ? arr.slice().sort((a, b) => b.n - a.n).slice(0, top) : (DIMS[dim].reihe ? arr : arr.slice(0, top)); return balken(bleib, Object.assign({ gesamt: ctx.liste.length, rang: !DIMS[dim].reihe, stufen: ctx.stufenFarbe, dimName: DIMS[dim].n }, o.bar || {})); }; }
  const KATALOG = [
    { id: 'ring', g: 'uebersicht', alt: 'doughnut', n: T('Verteilung (Ring)', 'Distribution (ring)'), b: T('Anteile der Kategorien, Dokumenttypen oder Länder als Ring.', 'Shares of categories, document types or countries as a ring.'), gruppier: true },
    { id: 'balken', g: 'uebersicht', alt: 'bars', n: T('Verteilung (Balken)', 'Distribution (bars)'), b: T('Dieselbe Verteilung als Balken, sortiert nach Häufigkeit.', 'The same distribution as bars, sorted by frequency.'), gruppier: true },
    { id: 'stufen', g: 'uebersicht', n: T('Stufenvergleich', 'Stage comparison'), b: T('Wie sich Initial, Selected und Korpus je Merkmal zusammensetzen: wo wird ausgewählt, wo ausgesiebt?', 'How Initial, Selected and corpus are made up per feature: where is selected, where sifted out?'), dim: 'dimS', stufenFarbe: true, eig: ctx => haeufig(ctx.dimS, { nachZahl: false })(ctx), top: true },
    { id: 'prisma', g: 'uebersicht', alt: 'prisma', n: T('Screening-Ablauf (PRISMA)', 'Screening flow (PRISMA)'), b: T('Der Ablauf von der Suche bis zum Korpus; gilt immer für das ganze Projekt.', 'The flow from search to corpus; always for the whole project.'), ganz: true },
    { id: 'jahr', g: 'zeit', alt: 'year', n: T('Publikationen je Jahr', 'Publications per year'), b: T('Zahl der Arbeiten je Erscheinungsjahr, gestapelt nach Kategorie, Typ oder Land.', 'Number of works per year of publication, stacked by category, type or country.'), gruppier: true },
    { id: 'kumulativ', g: 'zeit', n: T('Wachstum der Literatur', 'Growth of the literature'), b: T('Kumulierte Zahl der Arbeiten je Jahr, getrennt nach Stufe: wie schnell wächst das Feld, wie viel davon bleibt übrig?', 'Cumulative number of works per year, by stage: how fast does the field grow, how much is left?'), eig: ctx => { const ys = jahrSpanne(ctx.liste); const mk = f => { let c = 0; return ys.map(y => { c += ctx.liste.filter(a => jahrVon(a) === y && f(a)).length; return c; }); }; return zeit(ys.map(String), [{ l: T('Alle im Bereich', 'All in scope'), f: '#8fa0b8', w: mk(() => true) }, { l: 'Selected + ' + T('Korpus', 'corpus'), f: STUFE_F.selected, w: mk(a => a.selected) }, { l: T('Korpus', 'Corpus'), f: STUFE_F.korpus, w: mk(a => a.corpus) }], { titel: T('Wachstum der Literatur', 'Growth of the literature') }); } },
    { id: 'verlauf', g: 'zeit', n: T('Zusammensetzung im Zeitverlauf', 'Composition over time'), b: T('Je Zeitraum gestapelt nach einem Merkmal: Verschiebt sich das Feld (Typen, Disziplinen, Länder, Datenbanken)?', 'Stacked by a feature per period: does the field shift (types, disciplines, countries, databases)?'), dim: 'dimV', eig: ctx => { const ys = jahrSpanne(ctx.liste); if (!ys.length) return zeit([], []); const fuenf = ys.length > 30, per = y => fuenf ? Math.floor(y / 5) * 5 : y, sp = [...new Set(ys.map(per))], D = DIMS[ctx.dimV]; const arr = zaehle(ctx.liste, ctx.dimV, { ohneKeine: true }); const top = Array.isArray(D.reihe) ? arr : arr.sort((a, b) => b.n - a.n).slice(0, 7); const tk = new Set(top.map(e => e.k)); const serien = top.map((e, i) => ({ l: e.l, f: ctx.dimV === 'stufe' ? STUFE_F[e.k] : FARBE[i % FARBE.length], w: sp.map(p => e.arts.filter(a => per(jahrVon(a)) === p).length) })); const rest = sp.map((p, i) => ctx.liste.filter(a => per(jahrVon(a)) === p && !D.w(a).some(v => tk.has(v.k))).length); if (rest.some(Boolean)) serien.push({ l: T('Übrige', 'Other'), f: '#6b7280', w: rest }); return zeit(sp.map(p => fuenf ? p + '–' + (p + 4) : String(p)), serien, { stapel: true, schritt: fuenf ? 54 : 26, titel: T('Zeitverlauf', 'Over time'), spalte: fuenf ? T('Fünfjahreszeitraum', 'Five-year period') : T('Jahr', 'Year') }); } },
    { id: 'zitate-jahr', g: 'zeit', n: T('Zitierungen je Erscheinungsjahr', 'Citations by year of publication'), b: T('Mittelwert und Median der Zitierungen je Jahrgang (ältere Arbeiten hatten mehr Zeit, zitiert zu werden).', 'Mean and median citations per publication year (older works had more time to be cited).'), eig: ctx => { const ys = jahrSpanne(ctx.liste); return zeit(ys.map(String), [{ l: T('Mittelwert', 'Mean'), f: '#4e9bd8', w: ys.map(y => mean(ctx.liste.filter(a => jahrVon(a) === y).map(a => a.citedby || 0))) }, { l: 'Median', f: '#e69f00', w: ys.map(y => median(ctx.liste.filter(a => jahrVon(a) === y).map(a => a.citedby || 0))) }], { titel: T('Zitierungen je Jahrgang', 'Citations per cohort') }); } },
    { id: 'autoren', g: 'biblio', n: T('Produktivste Autor:innen', 'Most productive authors'), b: T('Wer hat im Bereich die meisten Arbeiten? (Namen wie gespeichert: Nachname und Initialen.)', 'Who has the most works in the scope? (Names as stored: surname and initials.)'), eig: haeufig('autor', { nachZahl: true }), top: true, stufenOpt: true },
    { id: 'zeitschriften', g: 'biblio', n: T('Zeitschriften und Quellen', 'Journals and sources'), b: T('Wo erscheint die Literatur? Wenige Zeitschriften tragen meist den Kern (Bradford).', 'Where does the literature appear? A few journals usually carry the core (Bradford).'), eig: ctx => { const r = haeufig('zeitschrift', { nachZahl: true })(ctx); const arr = zaehle(ctx.liste, 'zeitschrift', { ohneKeine: true }).sort((a, b) => b.n - a.n); const sum = arr.reduce((s, e) => s + e.n, 0); let c = 0, k = 0; for (const e of arr) { c += e.n; k++; if (c >= sum / 3) break; } r.hinweis = sum ? T(`${k} von ${arr.length} Zeitschriften liefern das erste Drittel der Arbeiten (Bradford-Kern).`, `${k} of ${arr.length} journals supply the first third of the works (Bradford core).`) : ''; return r; }, top: true, stufenOpt: true },
    { id: 'zitatverteilung', g: 'biblio', n: T('Verteilung der Zitierungen', 'Distribution of citations'), b: T('Wenige Arbeiten sammeln die meisten Zitierungen: Klassen der Zitierungszahl und Zahl der Arbeiten darin.', 'Few works collect most citations: classes of citation counts and the number of works in them.'), eig: haeufig('zitate', { bar: { rang: false } }), stufenOpt: true },
    { id: 'topzitiert', g: 'biblio', n: T('Meistzitierte Arbeiten', 'Most cited works'), b: T('Die Arbeiten mit den meisten Zitierungen laut Quelle (Zahl zum Zeitpunkt des Abrufs).', 'The works with the most citations according to the source (count at the time of the fetch).'), eig: ctx => { const l = ctx.liste.slice().sort((a, b) => (b.citedby || 0) - (a.citedby || 0)).slice(0, S.top === 'alle' ? 200 : S.top); const rows = l.map((a, i) => `<tr><td class="grf-r">${i + 1}</td><td><span class="grf-ti">${esc(a.title)}</span><small>${esc(kurz(a.authors, 70))}${a.publicationName ? ' · ' + esc(a.publicationName) : ''}</small></td><td class="grf-r">${jahrVon(a) || '–'}</td><td class="grf-r"><strong>${zahl(a.citedby || 0)}</strong></td><td><span class="grf-stufe" style="--c:${STUFE_F[stufeVon(a)]}">${esc(STUFE_NAME[stufeVon(a)])}</span></td></tr>`).join(''); return { html: l.length ? `<div class="grf-heat-wrap"><table class="grf-tab"><thead><tr><th>#</th><th>${esc(T('Arbeit', 'Work'))}</th><th>${esc(T('Jahr', 'Year'))}</th><th>${esc(T('Zitierungen', 'Citations'))}</th><th>${esc(T('Stufe', 'Stage'))}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="viz-empty-bars">${esc(T('Keine Daten in diesem Bereich.', 'No data in this scope.'))}</div>`, csv: () => [['#', T('Titel', 'Title'), T('Autor:innen', 'Authors'), T('Zeitschrift', 'Journal'), T('Jahr', 'Year'), T('Zitierungen', 'Citations'), T('Stufe', 'Stage'), 'DOI']].concat(l.map((a, i) => [i + 1, a.title, a.authors, a.publicationName, jahrVon(a), a.citedby || 0, STUFE_NAME[stufeVon(a)], a.doi || ''])), svg: null }; }, top: true },
    { id: 'autorenzahl', g: 'biblio', n: T('Zusammenarbeit (Autor:innenzahl)', 'Collaboration (number of authors)'), b: T('Wie viele Autor:innen hat eine Arbeit? Ein Maß für Einzelforschung und Teamarbeit.', 'How many authors does a work have? A measure of solo research versus teamwork.'), eig: haeufig('autorenzahl', { bar: { rang: false } }), stufenOpt: true },
    { id: 'zitierte', g: 'biblio', alt: 'authors', n: T('Zitierte Autor:innen', 'Cited authors'), b: T('Welche Autor:innen die Arbeiten im Bereich am häufigsten zitieren (aus den Literaturlisten).', 'Which authors the works in the scope cite most often (from the reference lists).') },
    { id: 'netzwerk', g: 'biblio', alt: 'network', n: T('Zitationsnetz', 'Citation network'), b: T('Wer zitiert wen innerhalb des Bereichs; Knoten sind Arbeiten, Kanten Zitierungen.', 'Who cites whom within the scope; nodes are works, edges are citations.') },
    { id: 'begriffe', g: 'inhalt', n: T('Häufige Begriffe', 'Frequent terms'), b: T('Die häufigsten inhaltstragenden Wörter in den Titeln (optional auch in den Abstracts); Füllwörter sind ausgesiebt.', 'The most frequent content words in the titles (optionally in the abstracts too); function words are filtered out.'), eig: haeufig('begriff', { nachZahl: true, ohneKeine: true }), top: true, stufenOpt: true, abstractOpt: true },
    { id: 'begriffe-zeit', g: 'inhalt', n: T('Begriffe im Zeitverlauf', 'Terms over time'), b: T('Anteil der sechs häufigsten Begriffe an den Arbeiten je Fünfjahreszeitraum: welche Themen kommen auf, welche gehen?', 'Share of the six most frequent terms among the works per five-year period: which topics rise, which fade?'), abstractOpt: true, eig: ctx => { const arr = zaehle(ctx.liste, 'begriff', { ohneKeine: true }).sort((a, b) => b.n - a.n).slice(0, 6); const ys = jahrSpanne(ctx.liste); const sp = [...new Set(ys.map(y => Math.floor(y / 5) * 5))]; return zeit(sp.map(p => p + '–' + (p + 4)), arr.map((e, i) => ({ l: e.l, f: FARBE[i], w: sp.map(p => { const im = ctx.liste.filter(a => Math.floor(jahrVon(a) / 5) * 5 === p); return im.length ? e.arts.filter(a => Math.floor(jahrVon(a) / 5) * 5 === p).length / im.length * 100 : 0; }) })), { titel: T('Begriffe im Zeitverlauf', 'Terms over time'), spalte: T('Fünfjahreszeitraum', 'Five-year period'), schritt: 60 }); } },
    { id: 'tags', g: 'inhalt', n: T('Eigene Tags', 'Own tags'), b: T('Deine eigenen Tags (getrennt von der Kategorie des Auto-Tags) und wie viele Arbeiten sie tragen.', 'Your own tags (separate from the auto tag’s category) and how many works carry them.'), eig: haeufig('eigene', { nachZahl: true }), top: true, stufenOpt: true },
    { id: 'kategorien', g: 'fach', n: T('Kategorien (Auto-Tag)', 'Categories (auto tag)'), b: T('Die Kategorien des Auto-Tags oder von Hand: je nach Schema Disziplinen, Methoden oder Themen (Einstellungen › Auto-Tag).', 'The auto tag’s or hand-set categories: disciplines, methods or topics depending on the scheme (Settings › Auto tag).'), eig: haeufig('tag', { nachZahl: true }), top: true, stufenOpt: true },
    { id: 'doktypen', g: 'fach', n: T('Dokumenttypen', 'Document types'), b: T('Zeitschriftenartikel, Bücher, Reviews, Preprints …: ein erstes methodisches Profil der Literatur.', 'Journal articles, books, reviews, preprints …: a first methodological profile of the literature.'), eig: haeufig('doctype', { nachZahl: true }), top: true, stufenOpt: true },
    { id: 'disziplinen', g: 'fach', n: T('Disziplinen und Teilgebiete', 'Disciplines and subfields'), b: T('Fachzuordnung der Arbeiten nach OpenAlex (nur wo abgerufen: Fetch › Fields).', 'Field assignment of the works according to OpenAlex (only where fetched: Fetch › Fields).'), eig: ctx => haeufig(S.teil ? 'teilgebiet' : 'disziplin', { nachZahl: true })(ctx), top: true, stufenOpt: true, teilOpt: true },
    { id: 'kreuz', g: 'fach', n: T('Kreuzauswertung', 'Cross tabulation'), b: T('Zwei Merkmale gegeneinander, z. B. Disziplin nach Jahrzehnt, Dokumenttyp nach Stufe oder Kategorie nach Land.', 'Two features against each other, e.g. discipline by decade, document type by stage or category by country.'), dim2: true, eig: ctx => kreuz(ctx.liste, ctx.dimX, ctx.dimY, { ohneKeine: S.ohneKeine }) },
    { id: 'karte', g: 'herkunft', alt: 'world', n: T('Weltkarte und Globus', 'World map and globe'), b: T('Länder der Einrichtungen der Autor:innen (nur wo abgerufen: Fetch › Affiliations).', 'Countries of the authors’ institutions (only where fetched: Fetch › Affiliations).') },
    { id: 'laender', g: 'herkunft', n: T('Länder', 'Countries'), b: T('Wie viele Arbeiten haben Autor:innen aus welchem Land? (Mehrfachzählung bei mehreren Ländern.)', 'How many works have authors from which country? (Counted once per country.)'), eig: haeufig('land', { nachZahl: true }), top: true, stufenOpt: true },
    { id: 'datenbanken', g: 'herkunft', n: T('Datenbanken', 'Databases'), b: T('Aus welcher Datenbank stammen die Treffer?', 'Which database do the hits come from?'), eig: haeufig('quelle', { nachZahl: true, bar: { rang: false } }), stufenOpt: true },
    { id: 'suchlaeufe', g: 'herkunft', n: T('Suchanfragen und Überschneidung', 'Queries and overlap'), b: T('Treffer je Suchanfrage, davon nur dort gefundene und von mehreren Suchen gefundene: wie viel Neues bringt jede Suche?', 'Hits per query, of which found only there and found by several searches: how much new does each search bring?'), eig: ctx => { const pd = app().state.projectData, runs = ((pd && pd.searchLog) || []); const zeilen = []; runs.forEach((r, i) => { if (!r || r.status === 'trashed') return; const arr = ctx.liste.filter(a => Array.isArray(a._runs) && a._runs.includes(i)); if (!arr.length) return; const nur = arr.filter(a => a._runs.length === 1).length; zeilen.push({ k: String(i), l: kurz(r.query, 60) + ' · ' + (DB_NAME[quelleVon({ source: r.source, eid: '' })] || r.source || ''), n: arr.length, nur, geteilt: arr.length - nur, s: { initial: 0, selected: 0, korpus: 0, ausgeschlossen: 0 } }); }); if (!zeilen.length) return balken([]); const max = Math.max(...zeilen.map(z => z.n)); const rows = zeilen.map(z => `<div class="viz-bar-row"><div class="viz-bar-label" title="${esc(z.l)}">${esc(z.l)}</div><div class="viz-bar-track grf-track"><span class="grf-seg" style="width:${(z.nur / max * 100).toFixed(2)}%;background:#4e9bd8" title="${esc(T('Nur hier', 'Only here'))}: ${z.nur}"></span><span class="grf-seg" style="width:${(z.geteilt / max * 100).toFixed(2)}%;background:#8fa0b8" title="${esc(T('Auch in anderen Suchen', 'Also in other searches'))}: ${z.geteilt}"></span></div><div class="viz-bar-count"><strong>${zahl(z.n)}</strong> <span class="viz-bar-pct">${zahl(z.nur)} ${esc(T('neu', 'new'))}</span></div></div>`).join(''); return { html: `<div class="grf-legende"><span><i style="background:#4e9bd8"></i>${esc(T('Nur in dieser Suche', 'Only in this search'))}</span><span><i style="background:#8fa0b8"></i>${esc(T('Auch in anderen Suchen', 'Also in other searches'))}</span></div><div class="viz-bars-scroll grf-bars" style="--bar-label-w:34ch;--bar-track-h:18px">${rows}</div>`, csv: () => [[T('Suchanfrage', 'Query'), T('Treffer', 'Hits'), T('Nur hier', 'Only here'), T('Auch anderswo', 'Also elsewhere')]].concat(zeilen.map(z => [z.l, z.n, z.nur, z.geteilt])), svg: null }; } }
  ];
  const byId = id => KATALOG.find(k => k.id === id) || KATALOG[0];

  // ── Gerüst ──────────────────────────────────────────────────────────────────────────────────────
  const ORIG = window.SLRViews && window.SLRViews.renderVisualizations;
  let aktuell = null;       // { root, container, pd, artikel, ergebnis }
  function zaehlen(artikel, pd) { const m = mengeListe(artikel, pd); const c = { alle: m.length }; for (const k of ['initial', 'selected', 'selectedAlle', 'korpus']) c[k] = m.filter(STUFEN[k].f).length; return c; }
  function dimOptionen(sel, ausser) { return DIM_AUSWAHL.filter(d => d !== ausser).map(d => `<option value="${d}"${d === sel ? ' selected' : ''}>${esc(DIMS[d].n)}</option>`).join(''); }
  function kopfHtml(k, c) {
    const IK = { selected: (window.SLRIcons && SLRIcons.selected) || '', korpus: (window.SLRIcons && SLRIcons.corpus) || '' }; const seg = [['alle', STUFEN.alle.name], ['initial', 'Initial'], ['selected', 'Selected'], ['korpus', T('Korpus', 'Corpus')]].map(([id, n]) => `<button type="button" role="tab" data-g="stufe" data-id="${id}" aria-selected="${S.stufe === id}" aria-pressed="${S.stufe === id}" title="${esc(STUFEN[id].def)}">${IK[id] ? `<span class="grf-ik2">${IK[id]}</span>` : ''}${esc(n)}<span class="results-count">${c[id]}</span></button>`).join('');
    const extra = S.stufe === 'selectedAlle' ? `<button type="button" role="tab" data-g="stufe" data-id="selectedAlle" aria-selected="true" aria-pressed="true" title="${esc(STUFEN.selectedAlle.def)}">${esc(STUFEN.selectedAlle.name)}<span class="results-count">${c.selectedAlle}</span></button>` : '';
    const chips = GRUPPEN.map(([g, n]) => `<button type="button" role="tab" data-g="gruppe" data-id="${g}" aria-selected="${k.g === g}" aria-pressed="${k.g === g}">${esc(n)}</button>`).join('');
    const kat = KATALOG.filter(x => x.g === k.g).map(x => `<button type="button" class="grf-chip" data-g="chart" data-id="${x.id}" aria-pressed="${x.id === k.id}" title="${esc(x.b)}">${esc(x.n)}</button>`).join('');
    return `<div class="grf-bereich"><div class="results-tabs"><div class="segc" role="tablist" aria-label="${esc(T('Stufe', 'Stage'))}">${seg}${extra}</div></div><button type="button" class="grf-knopf" data-g="menge-menue" aria-haspopup="menu" title="${esc(T('Bereich eingrenzen: Selected + Korpus, Sammlung, Suchanfrage, Tag', 'Narrow the scope: Selected + corpus, collection, query, tag'))}">${esc(T('Eingrenzen', 'Narrow'))} ▾</button></div>
      ${S.menge.typ !== 'projekt' ? `<div class="grf-menge"><span class="lit-hash">${esc(mengeName(aktuell && aktuell.pd))}</span><button type="button" class="grf-x" data-g="menge-weg" aria-label="${esc(T('Eingrenzung aufheben', 'Remove the narrowing'))}">✕</button></div>` : ''}
      ${`<label class="grf-wahl-w"><span class="grf-sr">${esc(T('Grafik wählen', 'Choose chart'))}</span><select class="filter-select grf-wahl" data-g="wahl" aria-label="${esc(T('Grafik wählen', 'Choose chart'))}">${GRUPPEN.map(([g, n]) => `<optgroup label="${esc(n)}">${KATALOG.filter(x => x.g === g).map(x => `<option value="${x.id}"${x.id === k.id ? ' selected' : ''}>${esc(x.n)}</option>`).join('')}</optgroup>`).join('')}</select></label>`}
      <div class="grf-katalog"><div class="segc grf-gruppen" role="tablist" aria-label="${esc(T('Gruppe der Grafiken', 'Chart group'))}">${chips}</div><div class="grf-chips" role="group" aria-label="${esc(T('Grafik', 'Chart'))}">${kat}</div></div>
      <div class="grf-optionen" data-g-opt></div>`;
  }
  function optionenHtml(k) {
    const o = [];
    if (k.dim === 'dimS') o.push(`<label class="grf-opt"><span>${esc(T('Vergleichen nach', 'Compare by'))}</span><select class="filter-select" data-g="dimS">${dimOptionen(S.dimS, 'stufe')}</select></label>`);
    if (k.dim === 'dimV') o.push(`<label class="grf-opt"><span>${esc(T('Gestapelt nach', 'Stacked by'))}</span><select class="filter-select" data-g="dimV">${dimOptionen(S.dimV, 'jahr').replace('<option value="dekade">' + esc(DIMS.dekade.n) + '</option>', '')}</select></label>`);
    if (k.dim2) o.push(`<label class="grf-opt"><span>${esc(T('Spalten', 'Columns'))}</span><select class="filter-select" data-g="dimX">${dimOptionen(S.dimX)}</select></label><label class="grf-opt"><span>${esc(T('Zeilen', 'Rows'))}</span><select class="filter-select" data-g="dimY">${dimOptionen(S.dimY)}</select></label>`);
    if (k.top) o.push(`<label class="grf-opt"><span>${esc(T('Anzahl', 'Show'))}</span><select class="filter-select" data-g="top">${[10, 15, 25, 50, 'alle'].map(n => `<option value="${n}"${String(S.top) === String(n) ? ' selected' : ''}>${n === 'alle' ? esc(T('Alle', 'All')) : n}</option>`).join('')}</select></label>`);
    if (k.stufenOpt) o.push(`<label class="grf-check"><input type="checkbox" data-g="nachStufe"${S.nachStufe ? ' checked' : ''}><span>${esc(T('Nach Stufe färben', 'Colour by stage'))}</span></label>`);
    if (k.abstractOpt) o.push(`<label class="grf-check"><input type="checkbox" data-g="mitAbstract"${S.mitAbstract ? ' checked' : ''}><span>${esc(T('Auch Abstracts', 'Include abstracts'))}</span></label>`);
    if (k.teilOpt) o.push(`<label class="grf-check"><input type="checkbox" data-g="teil"${S.teil ? ' checked' : ''}><span>${esc(T('Teilgebiete', 'Subfields'))}</span></label>`);
    if (k.gruppier) o.push(`<span class="grf-opt grf-legacy-opt" data-g-legacy-opt></span>`);
    return o.join('');
  }
  function menueDarst() { return `<div class="grf-aktionen"><button type="button" class="grf-knopf" data-g="export" aria-haspopup="menu">${(window.SLRIcons && SLRIcons.download) || ''}<span>${esc(T('Exportieren', 'Export'))}</span></button><button type="button" class="grf-knopf grf-ik" data-g="mehr" aria-haspopup="menu" aria-label="${esc(T('Darstellung', 'Display'))}" title="${esc(T('Darstellung: Farben, Legende, Tags', 'Display: colours, legend, tags'))}">⋯</button></div>`; }

  function render(container, artikel, pd) {
    const k0 = byId(S.chart); S.chart = k0.id;
    if (S.folder !== (app().state.currentFolder || '')) { S.folder = app().state.currentFolder || ''; if (S.menge.typ !== 'projekt') S.menge = { typ: 'projekt' }; }
    if (app().state.vizChart) { const w = KATALOG.find(x => x.alt === app().state.vizChart); if (w) { S.chart = w.id; } app().state.vizChart = null; }
    const k = byId(S.chart);
    container.innerHTML = `<div class="articles-view ln-layout grf-layout" data-grf><div class="grf-kopf"></div><div class="grf-inhalt"><div class="grf-titelzeile"><div><h3 class="grf-titel"></h3><p class="grf-beschr"></p></div>${menueDarst()}</div><div class="grf-bereichzeile"></div><div class="grf-legacy" hidden></div><div class="grf-eigen" hidden></div></div></div>`;
    const root = container.querySelector('.grf-layout'); aktuell = { root, container, pd, artikel };
    zeichne();
    if (window.SLRNav) { try { window.SLRNav.einhaengen(container); } catch (e) { console.warn('SLRNav', e); } }
  }
  function zeichne() {
    const A = aktuell; if (!A || !A.root.isConnected) return; const { root, pd, artikel } = A; const k = byId(S.chart); const c = zaehlen(artikel, pd);
    root.querySelector('.grf-kopf').innerHTML = kopfHtml(k, c);
    if (window.SLRNav && window.SLRNav.aktualisieren) { try { window.SLRNav.aktualisieren(); } catch (_) { /* ignore */ } }      // Baum und Pfad zeigen den gewählten Bereich
    root.querySelector('.grf-optionen').innerHTML = optionenHtml(k);
    root.querySelector('.grf-titel').textContent = k.n; root.querySelector('.grf-beschr').textContent = k.b;
    const liste = k.ganz ? artikel : bereichListe(artikel, pd);
    root.querySelector('.grf-bereichzeile').textContent = k.ganz ? T('Gilt für das ganze Projekt (PRISMA zeigt immer alle Stufen).', 'Applies to the whole project (PRISMA always shows all stages).') : `${mengeName(pd)} · ${STUFEN[S.stufe].name} · ${zahl(liste.length)} ${T(liste.length === 1 ? 'Artikel' : 'Artikel', liste.length === 1 ? 'article' : 'articles')} — ${STUFEN[S.stufe].def}`;
    const hostL = root.querySelector('.grf-legacy'), hostE = root.querySelector('.grf-eigen');
    A.ergebnis = null; A.legacy = null;
    if (!liste.length && !k.ganz) { hostL.hidden = true; hostE.hidden = false; hostE.innerHTML = `<div class="viz-empty-bars">${esc(T('In diesem Bereich liegen keine Artikel. Andere Stufe oder Menge wählen.', 'There are no articles in this scope. Choose another stage or set.'))}</div>`; return; }
    if (k.alt) { hostE.hidden = true; hostL.hidden = false; legacyZeichnen(hostL, k, liste, pd); }
    else { hostL.hidden = true; hostL.innerHTML = ''; hostE.hidden = false; const ctx = { liste, pd, dimS: S.dimS, dimV: S.dimV, dimX: S.dimX, dimY: S.dimY, stufenFarbe: k.stufenFarbe || (k.stufenOpt && S.nachStufe && S.stufe === 'alle') }; let r; try { r = k.eig(ctx); } catch (e) { console.error('SLRGrafiken', e); r = { html: `<div class="viz-empty-bars">${esc(String(e && e.message || e))}</div>`, csv: () => [], svg: null }; } A.ergebnis = r; hostE.innerHTML = (r.hinweis ? `<p class="grf-hinweis">${esc(r.hinweis)}</p>` : '') + r.html; }
  }
  function legacyZeichnen(host, k, liste, pd) {
    const st = app().state; st.vizChart = k.alt; const nimm = k.ganz ? A_alle() : liste;
    ORIG(host, nimm, pd);
    const ctrl = host.querySelector('.viz-section-controls'); const optHost = aktuell.root.querySelector('[data-g-legacy-opt]'); const menue = aktuell.legacyMenue = [];
    const g = host.querySelector('#viz-groupby-select'); if (g) { g.value = S.gruppe; g.dispatchEvent(new Event('change', { bubbles: true })); const nm = { tag: T('Kategorie', 'Category'), doctype: T('Dokumenttyp', 'Document type'), country: T('Land', 'Country') }; for (const o of g.options) o.textContent = T('Gruppiert nach ', 'Grouped by ') + (nm[o.value] || o.value); if (optHost) { g.classList.add('grf-sel'); g.dataset.g = 'gruppeSel'; optHost.appendChild(g); } }
    for (const id of ['viz-palette-select', 'viz-legend-toggle', 'viz-none-toggle', 'viz-tags-btn']) { const e = host.querySelector('#' + id); if (e) menue.push(e); }
    const pal = host.querySelector('#viz-palette-select'); if (pal) for (const o of pal.options) o.textContent = o.textContent.replace(/^Colours\s*[—-]\s*/, T('Farben: ', 'Colours: ')).replace('Theme', T('Thema', 'Theme')).replace('Blue', T('Blau', 'Blue')).replace('Red', T('Rot', 'Red')).replace('Amber', T('Bernstein', 'Amber')).replace('Violet', T('Violett', 'Violet')).replace('Grey (print)', T('Grau (Druck)', 'Grey (print)'));
    if (ctrl) ctrl.classList.add('grf-verborgen');
    const t = host.querySelector('#viz-chart-title'); if (t) t.hidden = true;
    aktuell.legacy = { host, typ: k.alt, titel: k.n };
  }
  const A_alle = () => app().state.articles;

  // ── Bedienung ───────────────────────────────────────────────────────────────────────────────────
  function popupAn(anker, items) { const L0 = LIT(); return L0 && L0.popup ? L0.popup(anker, items) : null; }
  function laden(blob, name) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
  const csvText = zeilen => '﻿' + zeilen.map(r => r.map(v => { const t = String(v == null ? '' : v).replace(/\r?\n/g, ' '); return /[",;\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n') + '\r\n';
  const dateiName = ext => 'slr-' + (byId(S.chart).id) + '-' + new Date().toISOString().slice(0, 10) + '.' + ext;
  function svgDatei(sv, titel, unter, c) { const kopf = 56, W = Math.max(sv.w + 40, 640), H = sv.h + kopf + 20; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,-apple-system,Segoe UI,sans-serif"><rect width="${W}" height="${H}" fill="${c.bg}"/><text x="20" y="26" font-size="16" font-weight="600" fill="${c.text}">${esc(titel)}</text><text x="20" y="44" font-size="11" fill="${c.muted}">${esc(unter)}</text><g transform="translate(20,${kopf})">${sv.inhalt}</g></svg>`; }
  async function exportiere(fmt) {
    const A = aktuell; if (!A) return; const k = byId(S.chart);
    try {
      if (A.legacy) { if (fmt === 'csv') return; await V().exportViz(A.legacy.host.querySelector('#viz-chart'), k.n, A.legacy.typ, fmt); return; }
      const r = A.ergebnis; if (!r) return;
      if (fmt === 'csv') { laden(new Blob([csvText(r.csv())], { type: 'text/csv;charset=utf-8' }), dateiName('csv')); return; }
      if (!r.svg) { app().showToast(T('Diese Grafik lässt sich nur als Tabelle (CSV) exportieren.', 'This chart can only be exported as a table (CSV).'), true); return; }
      const c = palette(true); const sv = r.svg(c); const txt = svgDatei(sv, k.n, mengeName(A.pd) + ' · ' + STUFEN[S.stufe].name, c);
      if (fmt === 'svg') { laden(new Blob([txt], { type: 'image/svg+xml' }), dateiName('svg')); return; }
      const url = URL.createObjectURL(new Blob([txt], { type: 'image/svg+xml' })); const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const f = Math.min(2, Math.max(1, 12000 / Math.max(img.width, img.height))), cv = document.createElement('canvas'); cv.width = Math.round(img.width * f); cv.height = Math.round(img.height * f); const x = cv.getContext('2d'); x.scale(f, f); x.drawImage(img, 0, 0); URL.revokeObjectURL(url);
      cv.toBlob(b => laden(b, dateiName('png')), 'image/png');
    } catch (e) { app().showToast(T('Export nicht möglich: ', 'Export failed: ') + (e && e.message || e), true); }
  }
  function neuWaehlen() { zeichne(); }
  function bereichSetzen(stufe, menge) { if (stufe) S.stufe = STUFEN[stufe] ? stufe : 'alle'; if (menge) S.menge = menge; sichern(); zeichne(); }
  function stufeSetzen(id) { S.stufe = STUFEN[id] ? id : 'alle'; sichern(); zeichne(); }
  function mengeSetzen(m) { S.menge = m || { typ: 'projekt' }; sichern(); zeichne(); }
  function chartSetzen(id) { S.chart = byId(id).id; sichern(); zeichne(); }

  document.addEventListener('click', e => {
    const t = e.target; if (!t || !t.closest) return; const root = t.closest('.grf-layout'); if (!root || !aktuell || aktuell.root !== root) return;
    const b = t.closest('[data-g]'); if (!b || b.matches('select,input')) return; const w = b.dataset.g;
    if (w === 'stufe') { e.preventDefault(); stufeSetzen(b.dataset.id); return; }
    if (w === 'gruppe') { e.preventDefault(); const erste = KATALOG.find(x => x.g === b.dataset.id); chartSetzen(erste.id); return; }
    if (w === 'chart') { e.preventDefault(); chartSetzen(b.dataset.id); return; }
    if (w === 'menge-weg') { e.preventDefault(); mengeSetzen(null); return; }
    if (w === 'menge-menue') { e.preventDefault(); const pd = aktuell.pd, lib = pd.library || { collections: [] }; const items = [{ text: STUFEN.selectedAlle.name, an: S.stufe === 'selectedAlle', tun: () => stufeSetzen(S.stufe === 'selectedAlle' ? 'alle' : 'selectedAlle') }, { trenner: 1 }];
      const colls = (lib.collections || []); items.push(...(colls.length ? colls.map(c => ({ text: T('Sammlung: ', 'Collection: ') + c.name, an: S.menge.typ === 'coll' && S.menge.id === c.id, tun: () => mengeSetzen({ typ: 'coll', id: c.id }) })) : [{ text: T('Keine Sammlungen im Projekt', 'No collections in the project'), aus: true }]));
      items.push({ trenner: 1 }); const runs = (pd.searchLog || []).map((r, i) => ({ r, i })).filter(x => x.r && x.r.status !== 'trashed').slice(0, 12); items.push(...runs.map(({ r, i }) => ({ text: T('Suchanfrage: ', 'Query: ') + kurz(r.query, 44), an: S.menge.typ === 'query' && S.menge.i === i, tun: () => mengeSetzen({ typ: 'query', i }) })));
      const tg = LIT() && LIT().tagsAlle ? LIT().tagsAlle().slice(0, 10) : []; if (tg.length) { items.push({ trenner: 1 }); items.push(...tg.map(x => ({ text: 'Tag: #' + x.name, an: S.menge.typ === 'tag' && lc(S.menge.id) === lc(x.name), tun: () => mengeSetzen({ typ: 'tag', id: x.name }) }))); }
      popupAn(b, items); return; }
    if (w === 'export') { e.preventDefault(); const legacy = !!aktuell.legacy; const pop = popupAn(b, [{ text: T('Grafik als Bild (PNG)', 'Chart as image (PNG)'), tun: () => exportiere('png') }, { text: T('Grafik als Vektor (SVG)', 'Chart as vector (SVG)'), tun: () => exportiere('svg') }, { text: T('Daten als Tabelle (CSV)', 'Data as table (CSV)'), aus: legacy, tun: () => exportiere('csv') }]);
      return; }
    if (w === 'mehr') { e.preventDefault(); const items = [{ text: T('„Ohne Angabe“ ausblenden', 'Hide “not given”'), an: S.ohneKeine, tun: () => { S.ohneKeine = !S.ohneKeine; sichern(); zeichne(); } }];
      for (const el of (aktuell.legacyMenue || [])) { if (el.tagName === 'SELECT') for (const o of el.options) items.push({ text: o.textContent, an: el.value === o.value, aus: el.disabled || el.hidden, tun: () => { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); } }); else if (el.id === 'viz-tags-btn') { items.push({ trenner: 1 }); items.push({ text: T('Tags und Farben der Kategorien …', 'Tags and category colours …'), tun: () => el.click() }); } else if (!el.hidden) items.push({ text: el.textContent.trim().replace(/^Hide Legend$/, T('Legende ausblenden', 'Hide legend')).replace(/^Hide None$/, T('„Keine“ ausblenden', 'Hide “none”')), tun: () => el.click() }); }
      popupAn(b, items); return; }
  }, true);
  document.addEventListener('change', e => {
    const t = e.target; if (!t || !t.closest || !aktuell || !aktuell.root.contains(t)) return; const w = t.dataset && t.dataset.g; if (!w) return;
    if (t.classList.contains('grf-sel')) { S.gruppe = t.value; sichern(); return; }        // die bisherige Auswahl „Gruppieren nach“ zeichnet sich selbst
    e.stopPropagation(); if (w === 'wahl') { chartSetzen(t.value); return; } if (w === 'top') S.top = t.value === 'alle' ? 'alle' : +t.value; else if (['dimS', 'dimV', 'dimX', 'dimY'].includes(w)) S[w] = t.value; else if (['nachStufe', 'mitAbstract', 'teil'].includes(w)) S[w] = t.checked; else return; sichern(); zeichne();
  }, true);
  window.addEventListener('keydown', e => { /* Pfeiltasten in den Segmenten: Standardverhalten der Schaltflächen genügt */ void e; }, true);

  // ── Einhängen ───────────────────────────────────────────────────────────────────────────────────
  if (ORIG) {
    window.SLRViews.renderVisualizations = function (container, artikel, pd) {
      if (!pd || !artikel || !artikel.length) return ORIG.apply(this, arguments);
      try { render(container, artikel, pd); } catch (e) { console.error('SLRGrafiken', e); aktuell = null; return ORIG.apply(this, arguments); }
    };
  }
  window.SLRGrafiken = { aktiv: () => !!(aktuell && aktuell.root && aktuell.root.isConnected), zustand: () => ({ stufe: S.stufe, menge: S.menge, chart: S.chart }), bereichSetzen, stufeSetzen, mengeSetzen, chartSetzen, KATALOG, DIMS, STUFEN, zaehle, bereichListe, mengeName, stufenName: id => (STUFEN[id] || STUFEN.alle).name, chartName: () => byId(S.chart).n, exportiere };
})();
