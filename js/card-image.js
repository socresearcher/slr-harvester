/**
 * SLR Harvester Web — Share an article card as an image (SVG drawn from the card, saved as PNG). The
 * image has its own light or dark look, independent of the theme of the app.
 * Drawing helpers come from figure-export.js. Global: window.SLRCardImage
 */
(function () {
  'use strict';
  const K = () => window.SLRExportKit;
  const DE = (window.SLRLang ? SLRLang.de : false);
  const LS = 'slr-card-opt', STD = { thema: 'light', breite: 1800, format: 'karte', transp: false };
  const lade = () => { try { return Object.assign({}, STD, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (_) { return Object.assign({}, STD); } };
  const merke = o => { try { localStorage.setItem(LS, JSON.stringify({ thema: o.thema, breite: o.breite, format: o.format, transp: o.transp })); } catch (_) { /* ignore */ } };

  // ── feste Farben (unabhängig vom Theme) ────────────────────────────────────────────────────────────
  const THEMA = {
    light: { aussen: '#eef1f4', karte: '#ffffff', rand: '#d0d7de', ink: '#1f2328', body: '#3d4650', muted: '#59636e', faint: '#8b949e', trenn: '#e3e8ed', link: '#0b6f9e',
             acc: '#0f766e', accBg: 'rgba(15,118,110,.12)', accRand: 'rgba(15,118,110,.4)', gruen: '#1a7f37', gruenBg: 'rgba(26,127,55,.12)', gruenRand: 'rgba(26,127,55,.4)',
             komm: 'rgba(212,167,44,.14)', kommBalken: '#d4a72c', neutral: [139, 148, 158] },
    dark:  { aussen: '#0d1117', karte: '#161b22', rand: '#30363d', ink: '#e6edf3', body: '#c3ccd5', muted: '#9aa7b4', faint: '#6e7a87', trenn: '#262d36', link: '#6cb6ff',
             acc: '#4ee0cf', accBg: 'rgba(78,224,207,.14)', accRand: 'rgba(78,224,207,.45)', gruen: '#3fb950', gruenBg: 'rgba(63,185,80,.14)', gruenRand: 'rgba(63,185,80,.45)',
             komm: 'rgba(210,153,34,.16)', kommBalken: '#d29922', neutral: [139, 148, 158] }
  };
  // Quelle und Dokumenttyp: Grundfarbe (RGB) und Textfarbe je Thema
  const QUELLE = {
    scopus: [[230, 115, 0], '#b85a00', '#f08a3c'], arxiv: [[179, 27, 27], '#b31b1b', '#ee6b6b'], pubmed: [[50, 101, 153], '#2c5f94', '#7db4dd'], s2: [[24, 87, 164], '#1857a4', '#80b0ee'],
    openalex: [[58, 176, 158], '#17796b', '#4ec7b3'], crossref: [[62, 177, 200], '#137a91', '#5cc6dc'], doaj: [[245, 130, 32], '#b85f0a', '#f79a46']
  };
  const TYP = {
    review: [[100, 168, 255], '#1f6fd1', '#64a8ff'], preprint: [[180, 148, 247], '#7a4dc9', '#b494f7'], book: [[139, 115, 85], '#7a5a35', '#b08d63'], chapter: [[139, 115, 85], '#7a5a35', '#b08d63'],
    dataset: [[0, 170, 85], '#0b7d44', '#2ecb7e'], dissertation: [[244, 162, 97], '#b0601a', '#f4a261'], 'journal-issue': [[122, 166, 217], '#3b78b8', '#87b5e6']
  };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const farbeVon = (tab, key, dunkel, T) => { const e = tab[key]; return e ? { base: e[0], text: dunkel ? e[2] : e[1] } : { base: T.neutral, text: T.muted }; };

  // ── Karte lesen (so wie sie gerade angezeigt wird) ─────────────────────────────────────────────────
  const t1 = (el, sel) => { const e = sel ? el.querySelector(sel) : el; return e ? (e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  const klasse = (el, pre) => { if (!el) return ''; for (const c of el.classList) if (c.startsWith(pre)) return c.slice(pre.length); return ''; };
  // Flaggen-Emoji sind nicht überall zeichenbar (Windows zeigt zwei Buchstaben): aus dem Emoji wird der Ländercode gelesen und die Flagge als Vektorgrafik gezeichnet (card-flags.js, wird beim ersten Export geladen)
  const BASIS = (() => { try { return document.currentScript && document.currentScript.src ? document.currentScript.src : ''; } catch (_) { return ''; } })();
  let flaggenP = null;
  const flaggenLaden = () => {
    if (window.SLRFlaggen) return Promise.resolve(true);
    if (!flaggenP) flaggenP = new Promise(ok => {
      const s = document.createElement('script'); s.src = BASIS ? new URL('card-flags.js', BASIS).href : 'js/card-flags.js';
      s.onload = () => ok(!!window.SLRFlaggen); s.onerror = () => { flaggenP = null; ok(false); }; document.head.appendChild(s);
    });
    return flaggenP;
  };
  const landCode = f => { const c = [...String(f || '')].map(ch => ch.codePointAt(0) - 0x1F1E6 + 65).filter(n => n >= 65 && n <= 90); return c.length === 2 ? String.fromCharCode(c[0], c[1]) : ''; };
  function lesen(card) {
    const M = { karte: card, aufgeklappt: card.classList.contains('expanded') };
    const q = card.querySelector('.badge-source'); M.quelle = q ? { label: t1(q), key: klasse(q, 'badge-source-') } : null;
    const d = card.querySelector('.badge-doctype'); M.typ = d ? { label: t1(d), key: klasse(d, 'badge-doctype-') } : null;
    const tp = card.querySelector('.article-tag-pill'); M.tag = null;
    if (tp && !tp.classList.contains('tag-pill-unset')) { const dot = tp.querySelector('.tag-dot'); M.tag = { name: t1(tp), farbe: dot && dot.style.background ? dot.style.background : '' }; }
    M.titel = t1(card, '.article-title');
    const au = card.querySelector('.article-meta-authors');
    if (au) {
      const kurz = t1(au, '.article-authors-shown'), rest = au.querySelector('.article-authors-rest'), mehr = au.querySelector('.article-authors-more');
      const offen = rest && !rest.hidden && rest.offsetParent !== null;
      M.autoren = kurz ? (kurz + (offen ? '; ' + t1(rest) : '') + (mehr && !offen ? '  ' + t1(mehr) : '')) : t1(au);
    } else M.autoren = '';
    const wert = s => { const e = card.querySelector(s + ' .article-meta-value'); return e ? t1(e) : ''; };
    M.journal = wert('.article-meta-journal'); M.jahr = wert('.article-meta-year'); M.zit = wert('.article-meta-cited');
    M.ind = {
      abstract: !!card.querySelector('.abstract-indicator.has-abstract'),
      affil: !!card.querySelector('.affiliation-indicator.available'),
      netz: !!card.querySelector('.network-indicator.available')
    };
    M.sel = card.dataset.selected === 'true'; M.corpus = card.dataset.corpus === 'true';
    // Einzelheiten (nur sichtbar, wenn die Karte aufgeklappt ist)
    const det = card.querySelector('.article-detail'), D = { abstract: '', leerAbstract: false, laender: [], laenderTitel: '', einr: [], einrTitel: '', ids: [], komm: '', abstractTitel: '' };
    if (det) {
      for (const blk of det.querySelectorAll('.article-detail-block')) {
        const titel = t1(blk, '.article-detail-title'), ab = blk.querySelector('.article-abstract');
        if (ab) { D.abstract = t1(ab); D.leerAbstract = ab.classList.contains('no-abstract'); D.abstractTitel = titel || 'Abstract'; continue; }
        const lc = blk.querySelectorAll('.article-country-item');
        if (lc.length) { D.laenderTitel = titel; D.laender = [...lc].map(e => ({ code: landCode(t1(e, '.article-country-flag')), name: t1(e.lastElementChild || e) })); continue; }
        const li = blk.querySelector('.article-affiliations-list');      // die Liste ist meist eingeklappt (hidden): ihr Text ist trotzdem im Dokument und gehört ins Bild
        if (li) { D.einrTitel = titel; D.einr = [...li.querySelectorAll('li')].map(e => t1(e)).filter(Boolean); }
      }
      D.ids = [...det.querySelectorAll('.article-id-item')].map(e => ({ label: t1(e, '.article-id-label'), wert: t1(e, 'a') })).filter(x => x.wert);
      D.komm = t1(det, '.article-comment');
    }
    M.det = D;
    const a = card.querySelector('.article-id-item a'); M.link = a ? a.getAttribute('href') || '' : '';
    return M;
  }

  // ── Zeichnen ──────────────────────────────────────────────────────────────────────────────────────
  const WGES = 680, AUSSEN = 1, PAD = 22;      // AUSSEN: nur Platz für die Randlinie, kein Hintergrund um die Karte (das PNG ist ringsum durchsichtig)
  const alsGruppe = (name, x, y, groesse, farbe) => {
    const s = (window.SLRIcons && window.SLRIcons[name]) || ''; if (!s) return '';
    const inner = s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    return `<g transform="translate(${x} ${y}) scale(${groesse / 24})" color="${farbe}" fill="none" stroke="${farbe}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  };
  function umbruch(Zr, text, breite, size, gew) {      // Zeilen; zu lange Wörter (DOI, Adressen) werden hart getrennt
    const z = []; for (const l of Zr.wrap(text, breite, size, gew)) {
      if (Zr.mess(l, size, gew) <= breite) { z.push(l); continue; }
      let cur = ''; for (const ch of l) { if (cur && Zr.mess(cur + ch, size, gew) > breite) { z.push(cur); cur = ch; } else cur += ch; }
      if (cur) z.push(cur);
    } return z;
  }
  const kuerze = (Zr, t, breite, size, gew) => { if (Zr.mess(t, size, gew) <= breite) return t; let s = t; while (s.length > 1 && Zr.mess(s + '…', size, gew) > breite) s = s.slice(0, -1); return s.trimEnd() + '…'; };

  // Zeichnet die Karte; mit H wird auch Hintergrund und Rahmen gezeichnet. Rückgabe: Unterkante des Inhalts.
  function zeichne(Zr, M, T, mitDetails, H) {
    const dunkel = T === THEMA.dark, CW = WGES - 2 * AUSSEN, cx = AUSSEN + PAD + 3, cr = AUSSEN + CW - PAD;
    const D = M.det;
    if (H) {
      Zr.rect(AUSSEN, AUSSEN, CW, H, { fill: T.karte, stroke: T.rand, sw: 1, rx: 10 });
    }
    // rechte Spalte: Quelle und Typ nebeneinander, Tag darunter
    const chipB = (label, size) => Zr.mess(label, size, 700) + 18;
    const q = M.quelle && farbeVon(QUELLE, M.quelle.key, dunkel, T), ty = M.typ && farbeVon(TYP, M.typ.key, dunkel, T);
    const qB = M.quelle ? chipB(M.quelle.label, 11) : 0, tB = M.typ ? chipB(M.typ.label, 11) : 0;
    const tagB = M.tag ? Zr.mess(M.tag.name, 11, 600) + 18 + 12 : 0;
    const zeile1 = qB + (qB && tB ? 5 : 0) + tB, rw = Math.max(zeile1, tagB, 0), lw = CW - 2 * PAD - 3 - (rw ? rw + 16 : 0);
    let y = AUSSEN + PAD, yl = y;
    for (const l of umbruch(Zr, M.titel, lw, 17, 700)) { Zr.text(cx, yl + 15, l, { size: 17, weight: 700, fill: T.ink }); yl += 22; }
    yl += 5;
    if (M.autoren) {
      const zl = umbruch(Zr, M.autoren, lw - 20, 13, 400);
      Zr.roh(alsGruppe('user', cx, yl + 2, 13, T.faint), cx, yl + 2, 13, 13);
      for (const l of zl) { Zr.text(cx + 20, yl + 13, l, { size: 13, fill: T.muted }); yl += 18; }
      yl += 2;
    }
    // Zeitschrift · Jahr · zitiert (eine Zeile, die Zeitschrift wird bei Platzmangel gekürzt)
    {
      const seg = []; if (M.journal) seg.push(['articles', M.journal, true]); if (M.jahr) seg.push(['calendar', M.jahr]); if (M.zit) seg.push(['quote', M.zit]);
      const fix = seg.reduce((s, e) => s + (e[2] ? 0 : 19 + Zr.mess(e[1], 13, 400)), 0) + (seg.length - 1) * 22 + (seg.some(e => e[2]) ? 19 : 0);
      let x = cx;
      seg.forEach((e, i) => {
        if (i) { Zr.text(x + 6, yl + 13, '·', { size: 13, fill: T.faint }); x += 22; }
        Zr.roh(alsGruppe(e[0], x, yl + 1, 13, T.faint), x, yl + 1, 13, 13);
        const txt = e[2] ? kuerze(Zr, e[1], Math.max(60, lw - fix), 13, 400) : e[1];
        x += 19 + Zr.text(x + 19, yl + 13, txt, { size: 13, fill: T.muted });
      });
      yl += 20;
    }
    // Chips rechts
    let yr = y;
    if (M.quelle || M.typ) {
      let x = cr; const h = 20;
      if (M.typ) { const w = tB; x -= w; Zr.rect(x, yr, w, h, { fill: rgba(ty.base, .13), stroke: rgba(ty.base, .45), sw: 1, rx: 10 }); Zr.text(x + w / 2, yr + 14, M.typ.label, { size: 11, weight: 700, fill: ty.text, anchor: 'middle' }); x -= 5; }
      if (M.quelle) { const w = qB; x -= w; Zr.rect(x, yr, w, h, { fill: rgba(q.base, .13), stroke: rgba(q.base, .45), sw: 1, rx: 10 }); Zr.text(x + w / 2, yr + 14, M.quelle.label, { size: 11, weight: 700, fill: q.text, anchor: 'middle' }); }
      yr += h + 6;
    }
    if (M.tag) {
      const w = tagB, x = cr - w; Zr.rect(x, yr, w, 20, { fill: rgba(T.neutral, .1), stroke: rgba(T.neutral, .4), sw: 1, rx: 10 });
      if (M.tag.farbe) Zr.roh(`<circle cx="${x + 11}" cy="${yr + 10}" r="3.5" fill="${M.tag.farbe}"/>`, x + 7.5, yr + 6.5, 7, 7);
      Zr.text(x + (M.tag.farbe ? 20 : 9), yr + 14, M.tag.name, { size: 11, weight: 600, fill: T.muted }); yr += 26;
    }
    y = Math.max(yl, yr) + 6;
    // Fußzeile: Hinweise (Abstract, Einrichtungen, Zitationsnetz) und Stufen
    {
      let x = cx; for (const [n, an] of [[M.ind.abstract ? 'eye' : 'eyeOff', M.ind.abstract], ['globe', M.ind.affil], ['network', M.ind.netz]]) { Zr.roh(alsGruppe(n, x, y + 2, 14, an ? T.acc : T.faint), x, y + 2, 14, 14); x += 22; }
      let xr = cr;
      for (const [an, label, ico, f, bg, rd] of [[M.corpus, DE ? 'Korpus' : 'Corpus', 'corpus', T.gruen, T.gruenBg, T.gruenRand], [M.sel, DE ? 'Ausgewählt' : 'Selected', 'selected', T.acc, T.accBg, T.accRand]]) {
        if (!an) continue; const w = Zr.mess(label, 11, 700) + 34; xr -= w; Zr.rect(xr, y, w, 20, { fill: bg, stroke: rd, sw: 1, rx: 6 });
        Zr.roh(alsGruppe(ico, xr + 8, y + 4, 12, f), xr + 8, y + 4, 12, 12); Zr.text(xr + 25, y + 14, label, { size: 11, weight: 700, fill: f }); xr -= 6;
      }
      y += 22;
    }
    const brt = cr - cx;
    if (mitDetails) {
      const label = (t, yy) => { Zr.text(cx, yy + 9, String(t).toLocaleUpperCase(), { size: 10.5, weight: 700, fill: T.faint, spacing: 1 }); return yy + 20; };
      let hat = false;
      const sep = () => { if (!hat) { Zr.line(AUSSEN + PAD, y + 8, cr, y + 8, { stroke: T.trenn, sw: 1 }); y += 20; hat = true; } else y += 14; };
      if (D.abstract) {
        sep(); y = label(D.abstractTitel || 'Abstract', y);
        for (const l of umbruch(Zr, D.abstract, brt, 13.5, 400)) { Zr.text(cx, y + 14, l, { size: 13.5, fill: D.leerAbstract ? T.faint : T.body }); y += 21; }
      }
      if (D.laender.length) {
        sep(); y = label(D.laenderTitel || 'Affiliation countries', y);
        let x = cx; y += 1;
        for (const c of D.laender) {
          const fl = !!(window.SLRFlaggen && c.code && window.SLRFlaggen.gibt(c.code));      // wirkliche Flagge; ohne Zeichnung (oder ohne Code) ein Feld mit dem Kürzel
          const wc = fl ? window.SLRFlaggen.breite(15) : c.code ? Zr.mess(c.code, 9.5, 700) + 10 : 0, wn = Zr.mess(c.name, 13, 400), gesamt = wc + (wc ? 6 : 0) + wn;
          if (x > cx && x + gesamt > cx + brt) { x = cx; y += 22; }
          if (fl) Zr.roh(window.SLRFlaggen.zeichne(c.code, x, y + .5, 15), x, y + .5, wc, 15);
          else if (wc) { Zr.rect(x, y, wc, 16, { fill: rgba(T.neutral, .16), rx: 3 }); Zr.text(x + wc / 2, y + 12, c.code, { size: 9.5, weight: 700, fill: T.muted, anchor: 'middle' }); }
          Zr.text(x + wc + (wc ? 6 : 0), y + 12.5, c.name, { size: 13, fill: T.body }); x += gesamt + 16;
        }
        y += 22;
      }
      if (D.einr.length) {
        sep(); y = label(D.einrTitel || 'Affiliations', y);
        for (const e of D.einr) umbruch(Zr, e, brt - 14, 12.5, 400).forEach((l, i) => { if (!i) Zr.text(cx, y + 13, '•', { size: 12.5, fill: T.faint }); Zr.text(cx + 14, y + 13, l, { size: 12.5, fill: T.body }); y += 18; });
      }
      if (D.ids.length) {
        sep();
        for (const e of D.ids) {
          Zr.text(cx, y + 12, e.label.toLocaleUpperCase(), { size: 10.5, weight: 700, fill: T.faint, spacing: .6 });
          const zl = umbruch(Zr, e.wert, brt - 44, 13, 400); zl.forEach((l, i) => { Zr.text(cx + 44, y + 13 + i * 18, l, { size: 13, fill: T.link }); }); y += 4 + Math.max(1, zl.length) * 18;
        }
      }
      if (D.komm) {
        sep(); const zl = umbruch(Zr, D.komm, brt - 22, 13, 400), h = zl.length * 18 + 14;
        Zr.rect(cx, y, brt, h, { fill: T.komm, rx: 5 }); Zr.rect(cx, y, 3, h, { fill: T.kommBalken });
        zl.forEach((l, i) => Zr.text(cx + 14, y + 20 + i * 18, l, { size: 13, fill: T.ink })); y += h;
      }
    }
    return y + PAD - AUSSEN + 2;
  }

  // ── Folie (16:9, immer 1920 × 1080): Titel, Autorinnen und Autoren, Zeitschrift, Jahr, Trennstrich, Abstract, Schlagwörter und Angaben, wie es bei Papern in Präsentationen üblich ist ──
  const FW = 1920, FH = 1080;
  function artikelZu(card) { try { const id = card && card.dataset && card.dataset.eid, l = (window.SLRApp && SLRApp.state && SLRApp.state.articles) || []; return l.find(a => (a.eid || a._id) === id) || null; } catch (_) { return null; } }
  function folie(Zr, M, A, T, o) {
    const dunkel = T === THEMA.dark, PX = 110, accent = (M.tag && M.tag.farbe) || T.acc, L = (de, en) => (DE ? de : en);
    Zr.rect(0, 0, FW, FH, { fill: o.transp ? 'none' : T.karte });      // durchsichtig: nur der Umriss (1920 × 1080) bleibt, damit die Größe immer gleich ist
    Zr.rect(0, 0, 22, FH, { fill: accent });
    const chip = (x, y, label, c, size = 22) => { const w = Zr.mess(label, size, 700) + 34; Zr.rect(x, y, w, 40, { fill: rgba(c.base, .14), stroke: rgba(c.base, .5), sw: 1.5, rx: 20 }); Zr.text(x + w / 2, y + 27.5, label, { size, weight: 700, fill: c.text, anchor: 'middle' }); return w; };
    // Kopfzeile: Typ, Jahr, Quelle links; Status rechts
    let x = PX, y = 64;
    if (M.typ) x += chip(x, y, M.typ.label.toLocaleUpperCase(), farbeVon(TYP, M.typ.key, dunkel, T)) + 14;
    if (M.jahr) x += chip(x, y, M.jahr, { base: T.neutral, text: T.muted }) + 14;
    if (M.quelle) x += chip(x, y, M.quelle.label, farbeVon(QUELLE, M.quelle.key, dunkel, T)) + 14;
    let xr = FW - PX;
    if (M.corpus) { const w = Zr.mess('CORPUS', 22, 700) + 34; xr -= w; chip(xr, y, 'CORPUS', { base: [26, 127, 55], text: T.gruen }); xr -= 14; }
    else if (M.sel) { const w = Zr.mess('SELECTED', 22, 700) + 34; xr -= w; chip(xr, y, 'SELECTED', { base: [15, 118, 110], text: T.acc }); xr -= 14; }
    // Titel: so groß wie möglich (höchstens drei Zeilen)
    y = 138; const TW = FW - 2 * PX; let tz = [], ts = 70;
    for (const sz of [72, 66, 60, 54, 50, 46]) { ts = sz; tz = umbruch(Zr, M.titel || '', TW, sz, 800); if (tz.length <= 2) break; }      // möglichst zwei Zeilen, damit dem Abstract Platz bleibt
    if (tz.length > 2) { ts = 44; tz = umbruch(Zr, M.titel || '', TW, ts, 800); }
    if (tz.length > 3) tz = [...tz.slice(0, 2), kuerze(Zr, tz.slice(2).join(' '), TW, ts, 800)];
    for (const l of tz) { Zr.text(PX, y + ts * 0.8, l, { size: ts, weight: 800, fill: T.ink }); y += ts * 1.18; }
    y += 16;
    // Autorinnen und Autoren (höchstens zwei Zeilen)
    let az = umbruch(Zr, M.autoren || '', TW, 32, 500); if (az.length > 2) az = [az[0], kuerze(Zr, az.slice(1).join(' '), TW, 32, 500)];
    for (const l of az) { Zr.text(PX, y + 26, l, { size: 32, weight: 500, fill: T.body }); y += 44; }
    // Zeitschrift · Jahr · Zitationen
    const meta = [M.journal, M.jahr, M.zit].filter(Boolean).join('   ·   ');
    if (meta) { y += 6; Zr.text(PX, y + 24, kuerze(Zr, meta, TW, 28, 600), { size: 28, weight: 600, fill: T.link }); y += 40; }
    // Trennstrich: kurzer kräftiger Balken in der Akzentfarbe, danach feine Linie über die Breite
    y += 20; Zr.rect(PX, y, 130, 8, { fill: accent, rx: 4 }); Zr.line(PX + 150, y + 4, FW - PX, y + 4, { stroke: T.trenn, sw: 2 });
    const body0 = y + 44, foot = FH - 84, bodyH = foot - body0 - 16, LW = 1120, RX = PX + LW + 70, RW = FW - PX - RX;
    // Abstract links
    Zr.text(PX, body0 + 18, (M.det && M.det.abstractTitel ? M.det.abstractTitel : 'Abstract').toLocaleUpperCase(), { size: 22, weight: 700, fill: T.faint, spacing: 3 });
    const ab = M.det && M.det.abstract && !M.det.leerAbstract ? M.det.abstract : ''; const aY = body0 + 52, aH = bodyH - 52;
    if (!ab) Zr.text(PX, aY + 30, L('(Kein Abstract vorhanden)', '(No abstract available)'), { size: 30, fill: T.faint });
    else {
      let sz = 34, lz = []; for (; sz >= 22; sz -= 2) { lz = umbruch(Zr, ab, LW, sz, 400); if (lz.length * sz * 1.5 <= aH) break; }
      const max = Math.max(1, Math.floor(aH / (sz * 1.5))); if (lz.length > max) { lz = lz.slice(0, max); lz[max - 1] = kuerze(Zr, lz[max - 1] + ' …', LW, sz, 400).replace(/…?$/, '…'); }
      lz.forEach((l, i) => Zr.text(PX, aY + sz + i * sz * 1.5, l, { size: sz, fill: T.body }));
    }
    // Rechte Spalte: Schlagwörter und Angaben
    Zr.rect(RX - 36, body0 - 6, RW + 36, bodyH + 6, { fill: rgba(T.neutral, dunkel ? .09 : .07), rx: 18 });
    let ry = body0 + 22; const rx0 = RX;
    const kw = [...new Set([M.tag && M.tag.name, ...(A && Array.isArray(A.openAlexFields) ? A.openAlexFields : []), ...(A && Array.isArray(A.openAlexSubfields) ? A.openAlexSubfields : [])].filter(Boolean))].slice(0, 12);
    if (kw.length) {
      Zr.text(rx0, ry, L('SCHLAGWÖRTER', 'KEYWORDS'), { size: 20, weight: 700, fill: T.faint, spacing: 3 }); ry += 24; let cx = rx0, cy = ry;
      for (const k of kw) { const sz = 24, w = Zr.mess(k, sz, 600) + 30; if (cx + w > rx0 + RW - 20) { cx = rx0; cy += 52; } if (cy + 40 > body0 + bodyH * 0.55) break; Zr.rect(cx, cy, w, 40, { fill: T.accBg, stroke: T.accRand, sw: 1.5, rx: 20 }); Zr.text(cx + w / 2, cy + 27, k, { size: sz, weight: 600, fill: T.acc, anchor: 'middle' }); cx += w + 10; }
      ry = cy + 84;
    }
    const zeilen = [];
    const doi = (M.det && M.det.ids || []).find(e => /doi/i.test(e.label)) || (M.det && M.det.ids || [])[0];
    if (doi) zeilen.push([doi.label || 'DOI', doi.wert]);
    if (M.zit) zeilen.push([L('Zitationen', 'Citations'), M.zit]);
    if (M.typ) zeilen.push([L('Typ', 'Type'), M.typ.label]);
    if (M.quelle) zeilen.push([L('Quelle', 'Source'), M.quelle.label]);
    if (M.det && M.det.laender && M.det.laender.length) zeilen.push([L('Länder', 'Countries'), M.det.laender.map(l => l.name).filter(Boolean).slice(0, 6).join(', ')]);
    if (zeilen.length) {
      Zr.text(rx0, ry, L('ANGABEN', 'DETAILS'), { size: 20, weight: 700, fill: T.faint, spacing: 3 }); ry += 14;
      ry += 8; for (const [lb, wt] of zeilen) { const wz = umbruch(Zr, wt, RW - 160, 23, 500).slice(0, 2); if (ry + wz.length * 29 > body0 + bodyH - 12) break; Zr.text(rx0, ry + 22, lb.toLocaleUpperCase(), { size: 16, weight: 700, fill: T.faint, spacing: 1.2 }); wz.forEach((l, i) => Zr.text(rx0 + 150, ry + 22 + i * 29, l, { size: 23, weight: 500, fill: T.ink })); ry += wz.length * 29 + 10; }
    }
    // Fuß: feine Linie, links Adresse, rechts Typ und Quelle
    Zr.line(PX, foot, FW - PX, foot, { stroke: T.trenn, sw: 2 });
    const link = M.link || (doi ? doi.wert : ''); if (link) Zr.text(PX, foot + 48, kuerze(Zr, link, TW * 0.7, 24, 500), { size: 24, fill: T.faint });
    const fr = [M.typ && M.typ.label, M.quelle && M.quelle.label].filter(Boolean).join('  ·  '); if (fr) Zr.text(FW - PX, foot + 48, fr, { size: 24, fill: T.faint, anchor: 'end' });
  }
  function bauenFolie(M, opt) {
    const kit = K(), T = THEMA[opt.thema] || THEMA.light, Zr = kit.Zeichner(); folie(Zr, M, artikelZu(M.karte), T, opt);
    return Zr.fertig(null, 0);
  }
  function bauen(M, opt, mitDetails) {
    if (opt.format === 'folie') return bauenFolie(M, opt);
    const kit = K(), T = THEMA[opt.thema] || THEMA.light;
    const trocken = kit.Zeichner(), H = Math.ceil(zeichne(trocken, M, T, mitDetails, 0));
    const Zr = kit.Zeichner(); zeichne(Zr, M, T, mitDetails, H);
    const e = Zr.fertig(null, 0); return e;
  }

  // ── Dialog ────────────────────────────────────────────────────────────────────────────────────────
  function dialog(card) {
    const kit = K(); if (!kit) return;
    const opt = lade(), M = lesen(card), hatDetails = !!(M.det.abstract || M.det.laender.length || M.det.einr.length || M.det.ids.length || M.det.komm);      // Einzelheiten gibt es immer im Dokument, sichtbar sind sie nur bei aufgeklappter Karte: so steht der Haken anfangs
    const ue = document.createElement('div'); ue.className = 'modal-overlay confirm-dialog-overlay dx-overlay';
    ue.innerHTML = `<div class="modal dx-modal" role="dialog" aria-modal="true" aria-labelledby="kb-t">
      <div class="modal-header"><h3 id="kb-t">Share article as image</h3></div>
      <div class="modal-body">
        <div class="dx-vorschau" id="kb-vorschau" aria-live="polite"></div>
        <p class="dx-info" id="kb-info"></p>
        <div class="dx-raster">
          <label>Format<select class="filter-select" id="kb-format"><option value="karte">Card (as shown)</option><option value="folie">Slide 16:9 (1920 × 1080 px)</option></select></label>
          <label>Appearance<select class="filter-select" id="kb-thema"><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <label>Resolution<select class="filter-select" id="kb-breite"><option value="1200">1200 px</option><option value="1800">1800 px</option><option value="2400">2400 px (print)</option></select></label>
          <label class="dx-haken"><input type="checkbox" id="kb-details"> Abstract and details</label>
          <label class="dx-haken" id="kb-transp-l"><input type="checkbox" id="kb-transp"> Transparent background</label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-secondary" data-kb="zu">Close</button>
        <button type="button" class="btn-secondary" data-kb="kopie">Copy image</button>
        <button type="button" class="btn-secondary" data-kb="png">Download PNG</button>
        <button type="button" class="btn-primary" data-kb="teilen" hidden>Share …</button>
      </div></div>`;
    document.body.appendChild(ue);
    const q = s => ue.querySelector(s);
    q('#kb-format').value = opt.format === 'folie' ? 'folie' : 'karte'; q('#kb-transp').checked = !!opt.transp; q('#kb-thema').value = opt.thema; q('#kb-breite').value = String(opt.breite); q('#kb-details').checked = M.aufgeklappt && hatDetails; q('#kb-details').disabled = !hatDetails;
    let erg = null, png = null, timer = 0;
    const px = () => (opt.format === 'folie' ? FW : opt.breite);
    const lies = () => { opt.thema = q('#kb-thema').value; opt.breite = +q('#kb-breite').value; opt.format = q('#kb-format').value; opt.transp = q('#kb-transp').checked; const f = opt.format === 'folie'; q('#kb-breite').disabled = f; q('#kb-details').disabled = f || !hatDetails; q('#kb-transp-l').hidden = !f; };
    const name = () => `slr-${String(M.titel || 'article').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)}${opt.format === 'folie' ? '-slide' : ''}.png`;
    const dateiTeilen = async () => { if (!png) return null; const f = new File([png], name(), { type: 'image/png' }); return navigator.canShare && navigator.canShare({ files: [f] }) ? f : null; };
    const zeichnen = async () => {
      lies(); merke(opt); png = null;
      await flaggenLaden();
      try { erg = bauen(M, opt, q('#kb-details').checked); } catch (e) { erg = null; console.error(e); }
      const v = q('#kb-vorschau'); if (!erg) { v.innerHTML = '<p class="dx-fehler">This card has nothing to export.</p>'; return; }
      v.classList.add('dx-schach'); v.style.background = '';      // durchsichtiger Hintergrund: Schachbrett als Vorschau
      v.innerHTML = `<img alt="Preview of the article card" src="${kit.dataUri(erg.svg)}">`;
      const k = Math.max(1, Math.min(px() / erg.w, 6));
      if (opt.format === 'folie') q('#kb-info').textContent = DE ? `${Math.round(erg.w * k)} × ${Math.round(erg.h * k)} px: immer dieselbe Größe (16:9). Titel, Autor:innen, Zeitschrift, Jahr, Abstract, Schlagwörter und Angaben stehen wie auf einer Präsentationsfolie.${opt.transp ? ' Der Hintergrund ist durchsichtig.' : ''}` : `${Math.round(erg.w * k)} × ${Math.round(erg.h * k)} px: always the same size (16:9). Title, authors, journal, year, abstract, keywords and details laid out like a presentation slide.${opt.transp ? ' The background is transparent.' : ''}`;
      else q('#kb-info').textContent = DE ? `${Math.round(erg.w * k)} × ${Math.round(erg.h * k)} px als PNG. Das Bild hat keinen Hintergrund (durchsichtig, die Ecken bleiben rund), so lässt es sich in Präsentationen einfügen.`
                                     : `${Math.round(erg.w * k)} × ${Math.round(erg.h * k)} px as PNG. The image has no background (transparent, corners stay rounded), so it can be placed into presentations.`;
      try { png = await kit.pngVon(erg, px()); const f = await dateiTeilen(); q('[data-kb="teilen"]').hidden = !f; } catch (e) { console.error(e); }
    };
    const verz = () => { clearTimeout(timer); timer = setTimeout(zeichnen, 100); };
    ue.addEventListener('change', verz);
    const zu = () => { document.removeEventListener('keydown', taste, true); ue.remove(); };
    const taste = e => { if (e.key === 'Escape') { e.stopPropagation(); zu(); } };
    document.addEventListener('keydown', taste, true);
    ue.addEventListener('click', async e => {
      if (e.target === ue) { zu(); return; }
      const b = e.target.closest('[data-kb]'); if (!b) return; const a = b.dataset.kb;
      if (a === 'zu') { zu(); return; }
      lies(); if (!erg) return; b.disabled = true;
      try {
        const bild = png || await kit.pngVon(erg, px());
        if (a === 'png') { await kit.speichern(bild, name()); kit.toast(DE ? 'Bild gespeichert (Ordner „Downloads“ bzw. im Teilen-Blatt „Bild sichern“).' : 'Image saved (Downloads folder, or “Save Image” in the share sheet).'); }
        else if (a === 'kopie') {
          if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Copying images is not available here; use Download PNG.');
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': bild })]); kit.toast('Image copied: paste it into your message or document.');
        } else if (a === 'teilen') {
          const f = new File([bild], name(), { type: 'image/png' });
          try { await navigator.share({ files: [f], title: M.titel, text: M.link ? M.titel + '\n' + M.link : M.titel }); }
          catch (er) { if (!er || (er.name !== 'AbortError' && er.name !== 'NotAllowedError')) throw er; }
        }
      } catch (er) { kit.toast('Export failed: ' + (er && er.message || er), true); }
      b.disabled = false;
    });
    zeichnen();
  }

  window.SLRCardImage = { open: dialog, lesen, bauen: (M, opt, d) => bauen(M, Object.assign({}, STD, opt), d),
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/></svg>' };
})();
