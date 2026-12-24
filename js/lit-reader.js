/**
 * SLR Harvester Web — Reader for attached PDFs and images (pdf.js from js/vendor/pdfjs, runs in the
 * browser, nothing is uploaded). Page by page or continuous, zoom, text selection;
 * a selection becomes an annotation with quote, page and position.
 * Opened with SLRLit.leser(articleId, fileId, { seite }).
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L || L.leser) return;
  const { T, esc, IC } = L;
  const FARBEN = { yellow: '#f5d142', green: '#5ec27a', blue: '#5aa7f0', pink: '#ee7fb0', orange: '#f29b4b' };
  const FARB_NAMEN = { yellow: T('Gelb', 'Yellow'), green: T('Grün', 'Green'), blue: T('Blau', 'Blue'), pink: T('Rosa', 'Pink'), orange: T('Orange', 'Orange') };
  const KEY = 'slr-reader';
  const pref = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { /* ignore */ } return o; };
  const prefSetzen = (k, v) => { try { const o = pref(); o[k] = v; localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) { /* ignore */ } };
  const grob = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (_) { return false; } };
  const ruhig = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const I = {
    zu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    links: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
    rechts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    minus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    einpassen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/></svg>',
    seite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="1.5"/></svg>',
    liste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="8" rx="1"/><rect x="7" y="14" width="10" height="8" rx="1"/></svg>',
    leiste: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>',
    laden: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14"/></svg>',
    stift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 20 4-1 11-11a2.1 2.1 0 0 0-3-3L5 16z"/></svg>'
  };

  // ── pdf.js laden (einmal) ─────────────────────────────────────────────────────────────────────────
  let pdfP = null;
  function pdfjs() {
    if (!pdfP) {
      pdfP = import(new URL('js/vendor/pdfjs/pdf.min.js', document.baseURI).href).then(m => { m.GlobalWorkerOptions.workerSrc = new URL('js/vendor/pdfjs/pdf.worker.min.js', document.baseURI).href; return m; });
      pdfP.catch(() => { pdfP = null; });
    }
    return pdfP;
  }
  const kb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB';
  const klemmen = (x, a, b) => Math.max(a, Math.min(b, x));
  function herunterladen(blob, name) { const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }

  let offen = null;

  async function leser(artId, fid, opt) {
    opt = opt || {}; const it = L.item(artId); const f = it && it.files.find(x => x.id === fid); if (!f) return;
    if (offen) offen.zu();
    const art = L.artikel(artId); const vorher = document.activeElement;
    const ov = document.createElement('div'); ov.className = 'lit-leser'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', f.name);
    const istPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name), istBild = /^image\//.test(f.type);
    ov.innerHTML = `
      <header class="lr-kopf">
        <button type="button" class="lr-knopf lr-zu" data-lr="zu" aria-label="${esc(T('Schließen', 'Close'))}" title="${esc(T('Schließen (Esc)', 'Close (Esc)'))}">${I.zu}</button>
        <div class="lr-titel"><b title="${esc(f.name)}">${esc(f.name)}</b><small>${esc((art && art.title) || '')}</small></div>
        <div class="lr-werk" role="toolbar" aria-label="${esc(T('Ansicht', 'View'))}">
          ${istPdf ? `<button type="button" class="lr-knopf lr-nur-breit" data-lr="leiste" aria-pressed="false" aria-label="${esc(T('Seitenleiste', 'Sidebar'))}" title="${esc(T('Seitenleiste: Seiten und Annotationen', 'Sidebar: pages and annotations'))}">${I.leiste}</button>
          <button type="button" class="lr-knopf" data-lr="modus" aria-label="${esc(T('Seite für Seite oder fortlaufend', 'Single page or continuous'))}" title="${esc(T('Seite für Seite / fortlaufend', 'Single page / continuous'))}"></button>` : ''}
          <button type="button" class="lr-knopf lr-nur-breit" data-lr="minus" aria-label="${esc(T('Verkleinern', 'Zoom out'))}" title="${esc(T('Verkleinern (−)', 'Zoom out (−)'))}">${I.minus}</button>
          <button type="button" class="lr-knopf lr-zoom lr-nur-breit" data-lr="einpassen" title="${esc(T('Einpassen', 'Fit'))}" aria-label="${esc(T('Einpassen', 'Fit'))}">100 %</button>
          <button type="button" class="lr-knopf lr-nur-breit" data-lr="plus" aria-label="${esc(T('Vergrößern', 'Zoom in'))}" title="${esc(T('Vergrößern (+)', 'Zoom in (+)'))}">${I.plus}</button>
          <button type="button" class="lr-knopf" data-lr="laden" aria-label="${esc(T('Herunterladen', 'Download'))}" title="${esc(T('Herunterladen', 'Download'))}">${I.laden}</button>
        </div>
      </header>
      <div class="lr-koerper">
        <aside class="lr-leiste" hidden>
          <div class="lr-leiste-tabs" role="tablist"><button type="button" role="tab" data-lr="tab-seiten" aria-selected="true">${esc(T('Seiten', 'Pages'))}</button><button type="button" role="tab" data-lr="tab-ann" aria-selected="false">${esc(T('Annotationen', 'Annotations'))}<span class="lr-n"></span></button></div>
          <div class="lr-leiste-inhalt" data-lr-inhalt></div>
        </aside>
        <div class="lr-buehne" tabindex="0" aria-label="${esc(T('Dokument', 'Document'))}"><div class="lr-seiten"></div><div class="lr-laden" role="status">${esc(T('Lade …', 'Loading …'))}</div></div>
      </div>
      <footer class="lr-fuss">
        <button type="button" class="lr-knopf" data-lr="zurueck" aria-label="${esc(T('Vorige Seite', 'Previous page'))}">${I.links}</button>
        <label class="lr-seitenwahl"><input type="number" min="1" value="1" inputmode="numeric" data-lr="nr" aria-label="${esc(T('Seite', 'Page'))}"><span class="lr-von">/ –</span></label>
        <button type="button" class="lr-knopf" data-lr="weiter" aria-label="${esc(T('Nächste Seite', 'Next page'))}">${I.rechts}</button>
        <span class="lr-fuss-ab"><button type="button" class="lr-knopf lr-nur-schmal" data-lr="minus" aria-label="${esc(T('Verkleinern', 'Zoom out'))}">${I.minus}</button><button type="button" class="lr-knopf lr-nur-schmal" data-lr="einpassen" aria-label="${esc(T('Einpassen', 'Fit'))}">${I.einpassen}</button><button type="button" class="lr-knopf lr-nur-schmal" data-lr="plus" aria-label="${esc(T('Vergrößern', 'Zoom in'))}">${I.plus}</button><button type="button" class="lr-knopf lr-nur-schmal" data-lr="leiste" aria-label="${esc(T('Seitenleiste', 'Sidebar'))}">${I.leiste}</button></span>
      </footer>`;
    document.body.appendChild(ov);
    const $ = s => ov.querySelector(s);
    const R = { artId, f, ov, doc: null, n: 0, seite: Math.max(1, parseInt(opt.seite, 10) || 1), modus: pref().modus || (grob() ? 'seite' : 'fortlaufend'), zoom: 1, vp: [], w: [], url: null, bytes: null, blob: null, tab: 'seiten', beendet: false };
    const buehne = $('.lr-buehne'), seiten = $('.lr-seiten'), leiste = $('.lr-leiste');
    let io = null, ro = null, pop = null, leisteFarb = null;
    R.zu = () => {
      if (R.beendet) return; R.beendet = true; document.removeEventListener('keydown', taste, true); document.removeEventListener('selectionchange', auswahl);
      try { ro && ro.disconnect(); } catch (_) { /* ignore */ } try { io && io.disconnect(); } catch (_) { /* ignore */ } try { if (R.doc) R.doc.destroy(); } catch (_) { /* ignore */ }
      if (R.url) URL.revokeObjectURL(R.url); ov.remove(); document.documentElement.classList.remove('lr-an'); if (offen === R) offen = null;
      if (vorher && vorher.focus && document.contains(vorher)) { try { vorher.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
      L.auffrischen(artId);
    };
    offen = R; document.documentElement.classList.add('lr-an'); document.addEventListener('keydown', taste, true);

    function fehler(text) { const l = $('.lr-laden'); if (l) { l.textContent = text; l.classList.add('lr-fehler'); } }
    async function start() {
    try { R.bytes = await L.dateiBytes(f); } catch (e) { fehler(String(e && e.message || e)); R.zuNachKlick = true; wire(); return; }
    R.blob = new Blob([R.bytes], { type: f.type || 'application/octet-stream' });
    if (istBild) { zeigeBild(); wire(); return; }
    if (!istPdf) { fehler(T('Diese Dateiart lässt sich hier nicht anzeigen. Bitte herunterladen.', 'This file type cannot be shown here. Please download it.')); wire(); return; }
    let P; try { P = await pdfjs(); } catch (e) { fehler(T('Der PDF-Leser konnte nicht geladen werden.', 'The PDF reader could not be loaded.')); wire(); return; }
    try { R.doc = await P.getDocument({ data: R.bytes.slice(), isEvalSupported: false, disableFontFace: true, standardFontDataUrl: new URL('js/vendor/pdfjs/standard_fonts/', document.baseURI).href, cMapUrl: new URL('js/vendor/pdfjs/cmaps/', document.baseURI).href, cMapPacked: true }).promise; }
    catch (e) { fehler((e && e.name === 'PasswordException') ? T('Diese PDF ist passwortgeschützt.', 'This PDF is password protected.') : T('Die PDF ist beschädigt oder lässt sich nicht lesen.', 'The PDF is damaged or cannot be read.')); wire(); return; }
    R.P = P; R.n = R.doc.numPages; R.seite = klemmen(R.seite, 1, R.n);
    const l = $('.lr-laden'); if (l) l.remove();
    $('.lr-von').textContent = '/ ' + R.n; $('[data-lr="nr"]').max = R.n;
    const p1 = await R.doc.getPage(1); R.vp[1] = p1.getViewport({ scale: 1 });
    aufbauen(); wire(); modusAnzeige(); gehe(R.seite, { sofort: true }); leisteZeichnen();
    if (R.n <= 40) vorladenMasse();
    }

    // ── Maße ────────────────────────────────────────────────────────────────────────────────────────
    function verfuegbar() { const cs = getComputedStyle(buehne); const px = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), py = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom); return { w: Math.max(80, buehne.clientWidth - px), h: Math.max(80, buehne.clientHeight - py) }; }
    // Measuring forces a layout. Loops over all pages measure once, otherwise a long PDF takes half a minute to open
    let platz = null;
    function einmalMessen(f) { platz = verfuegbar(); try { f(); } finally { platz = null; } }
    const vpVon = i => R.vp[i] || R.vp[1];
    function fitSkala(i) { const v = vpVon(i), a = platz || verfuegbar(); const sw = a.w / v.width; return R.modus === 'seite' ? Math.min(sw, a.h / v.height) : sw; }
    const cssSkala = i => fitSkala(i) * R.zoom;
    function groesse(i) { const w = R.w[i]; if (!w) return; const v = vpVon(i), s = cssSkala(i); w.el.style.width = (v.width * s).toFixed(2) + 'px'; w.el.style.height = (v.height * s).toFixed(2) + 'px'; }
    async function vorladenMasse() { for (let i = 2; i <= R.n && !R.beendet; i++) { try { const p = await R.doc.getPage(i); R.vp[i] = p.getViewport({ scale: 1 }); const w = R.w[i]; if (w) { const vorher = w.el.offsetHeight; groesse(i); if (R.modus !== 'seite' && w.el.offsetTop + vorher < buehne.scrollTop) buehne.scrollTop += w.el.offsetHeight - vorher; } } catch (_) { /* ignore */ } } }

    // ── Aufbau ──────────────────────────────────────────────────────────────────────────────────────
    function aufbauen() {
      seiten.innerHTML = ''; R.w = [];
      einmalMessen(() => { for (let i = 1; i <= R.n; i++) {
        const el = document.createElement('div'); el.className = 'lr-s'; el.dataset.s = i; el.innerHTML = '<div class="lr-hl"></div><div class="textLayer"></div>';
        seiten.appendChild(el); R.w[i] = { el, cv: null, hl: el.firstChild, tl: el.lastChild, gezeichnet: null, aufgabe: null, nr: 0 }; groesse(i);
      } });
      buehne.classList.toggle('lr-modus-seite', R.modus === 'seite'); seiten.classList.toggle('lr-modus-seite', R.modus === 'seite');
      try { io && io.disconnect(); } catch (_) { /* ignore */ }
      if (R.modus !== 'seite' && 'IntersectionObserver' in window) {
        io = new IntersectionObserver(es => { for (const e of es) { const i = +e.target.dataset.s; if (e.isIntersecting) zeichneSeite(i); else freigeben(i); } }, { root: buehne, rootMargin: '120% 0px' });
        for (let i = 1; i <= R.n; i++) io.observe(R.w[i].el);
      }
    }
    function modusAnzeige() {
      const b = $('[data-lr="modus"]'); if (b) { b.innerHTML = R.modus === 'seite' ? I.seite : I.liste; b.title = R.modus === 'seite' ? T('Seite für Seite (zu fortlaufend wechseln)', 'Single page (switch to continuous)') : T('Fortlaufend (zu Seite für Seite wechseln)', 'Continuous (switch to single page)'); }
      const z = $('.lr-zoom'); if (z) z.textContent = Math.round(R.zoom * 100) + ' %';
      ov.dataset.modus = R.modus; buehne.classList.toggle('lr-gezoomt', R.zoom > 1.02);
    }

    // ── Zeichnen ────────────────────────────────────────────────────────────────────────────────────
    async function zeichneSeite(i) {
      const w = R.w[i]; if (!w || R.beendet) return; if (R.modus === 'seite' && i !== R.seite && Math.abs(i - R.seite) > 1) return;
      const css = cssSkala(i), dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      if (w.gezeichnet && Math.abs(w.gezeichnet.css - css) < 0.0005 && w.gezeichnet.dpr === dpr) return;
      const nr = ++w.nr;
      try {
        const page = await R.doc.getPage(i); if (R.beendet || nr !== w.nr) return; R.vp[i] = page.getViewport({ scale: 1 }); groesse(i);
        const v1 = R.vp[i], cssFinal = cssSkala(i); let sc = cssFinal * dpr; const MAXPX = 14e6; if (v1.width * sc * v1.height * sc > MAXPX) sc = Math.sqrt(MAXPX / (v1.width * v1.height));
        const vp = page.getViewport({ scale: sc }); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height)); cv.className = 'lr-cv';
        if (w.aufgabe) { try { w.aufgabe.cancel(); } catch (_) { /* ignore */ } }
        const task = page.render({ canvasContext: cv.getContext('2d'), viewport: vp }); w.aufgabe = task; await task.promise; if (R.beendet || nr !== w.nr) return;
        if (w.cv) w.cv.remove(); w.el.insertBefore(cv, w.hl); w.cv = cv; w.gezeichnet = { css: cssFinal, dpr }; w.el.classList.add('lr-bereit');
        hervorhebungen(i); textEbene(page, i, cssFinal, nr);
      } catch (e) { if (e && e.name === 'RenderingCancelledException') return; if (nr === w.nr) w.el.classList.add('lr-fehler'); }
    }
    async function textEbene(page, i, css, nr) {
      const w = R.w[i]; try {
        w.tl.replaceChildren(); w.tl.style.setProperty('--scale-factor', String(css)); const vpc = page.getViewport({ scale: css });
        const tl = new R.P.TextLayer({ textContentSource: page.streamTextContent(), container: w.tl, viewport: vpc }); await tl.render(); if (nr !== w.nr) return;
        const ende = document.createElement('div'); ende.className = 'endOfContent'; w.tl.appendChild(ende);
      } catch (_) { /* ohne Textebene lesbar */ }
    }
    function freigeben(i) { const w = R.w[i]; if (!w || !w.cv) return; const a = Math.abs(i - R.seite); if (a < 4) return; w.nr++; if (w.aufgabe) { try { w.aufgabe.cancel(); } catch (_) { /* ignore */ } } w.cv.width = 1; w.cv.height = 1; w.cv.remove(); w.cv = null; w.gezeichnet = null; w.tl.replaceChildren(); w.el.classList.remove('lr-bereit'); }
    function alleNeu() { einmalMessen(() => { for (let i = 1; i <= R.n; i++) { groesse(i); R.w[i].gezeichnet = null; } }); sichtbare().forEach(zeichneSeite); modusAnzeige(); }
    function sichtbare() { if (R.modus === 'seite') return [R.seite, R.seite + 1, R.seite - 1].filter(i => i >= 1 && i <= R.n); const r = buehne.getBoundingClientRect(), o = []; for (let i = 1; i <= R.n; i++) { const b = R.w[i].el.getBoundingClientRect(); if (b.bottom > r.top - r.height * 1.2 && b.top < r.bottom + r.height * 1.2) o.push(i); } return o; }

    // ── Navigation ──────────────────────────────────────────────────────────────────────────────────
    function seiteAnzeigen() {
      const nr = $('[data-lr="nr"]'); if (nr && document.activeElement !== nr) nr.value = R.seite;
      $('[data-lr="zurueck"]').disabled = R.seite <= 1; $('[data-lr="weiter"]').disabled = R.seite >= R.n;
      leisteMarke();
    }
    function gehe(i, o) {
      o = o || {}; i = klemmen(Math.round(i) || 1, 1, R.n); const alt = R.seite; R.seite = i; seiteAnzeigen();
      if (R.modus === 'seite') {
        for (let k = 1; k <= R.n; k++) R.w[k].el.hidden = k !== i;
        buehne.scrollTop = 0; buehne.scrollLeft = 0; groesse(i); zeichneSeite(i); if (i < R.n) setTimeout(() => zeichneSeite(i + 1), 60); if (i > 1) setTimeout(() => zeichneSeite(i - 1), 120);
        if (o.richtung && !ruhig() && !o.sofort) { const el = R.w[i].el; el.style.transition = 'none'; el.style.transform = `translateX(${o.richtung * 48}px)`; el.style.opacity = '0'; requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform .18s ease-out, opacity .18s'; el.style.transform = ''; el.style.opacity = ''; })); }
      } else {
        const el = R.w[i].el; buehne.scrollTop = el.offsetTop - 12; sichtbare().forEach(zeichneSeite);
      }
      if (alt !== i) document.dispatchEvent(new CustomEvent('slrlit:leser-seite', { detail: { artId, fid, seite: i } }));
    }
    function umblaettern(d) { const ziel = R.seite + d; if (ziel < 1 || ziel > R.n) return; if (R.modus === 'seite' && !ruhig()) { const el = R.w[R.seite].el; el.style.transition = 'transform .12s ease-in, opacity .12s'; el.style.transform = `translateX(${-d * 40}px)`; el.style.opacity = '0'; setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; gehe(ziel, { richtung: d }); }, 110); } else gehe(ziel, { sofort: true }); }
    function setzeModus(m) { if (R.modus === m) return; const s = R.seite; R.modus = m; prefSetzen('modus', m); R.zoom = 1; aufbauen(); modusAnzeige(); gehe(s, { sofort: true }); }
    function setzeZoom(z, mx, my) {
      z = klemmen(z, 0.5, 5); if (Math.abs(z - R.zoom) < 0.001) return;
      const bx = (buehne.scrollLeft + (mx == null ? buehne.clientWidth / 2 : mx)) / Math.max(1, buehne.scrollWidth), by = (buehne.scrollTop + (my == null ? buehne.clientHeight / 2 : my)) / Math.max(1, buehne.scrollHeight);
      R.zoom = z; alleNeu();
      requestAnimationFrame(() => { buehne.scrollLeft = bx * buehne.scrollWidth - (mx == null ? buehne.clientWidth / 2 : mx); buehne.scrollTop = by * buehne.scrollHeight - (my == null ? buehne.clientHeight / 2 : my); });
    }
    // aktuelle Seite beim Rollen (fortlaufend)
    let rT = 0; buehne.addEventListener('scroll', () => {
      if (R.modus === 'seite') return; cancelAnimationFrame(rT); rT = requestAnimationFrame(() => {
        const ziel = buehne.scrollTop + buehne.clientHeight * 0.35; let best = 1; for (let i = 1; i <= R.n; i++) { const el = R.w[i].el; if (el.offsetTop <= ziel) best = i; else break; }
        if (best !== R.seite) { R.seite = best; seiteAnzeigen(); }
      });
    }, { passive: true });
    ro = new ResizeObserver(() => { clearTimeout(ro._t); ro._t = setTimeout(() => { if (R.doc && !R.beendet) { const s = R.seite, rel = R.modus === 'seite' ? 0 : (buehne.scrollTop - R.w[s].el.offsetTop) / Math.max(1, R.w[s].el.offsetHeight); alleNeu(); if (R.modus !== 'seite') requestAnimationFrame(() => { buehne.scrollTop = R.w[s].el.offsetTop + rel * R.w[s].el.offsetHeight; }); } }, 140); });
    ro.observe(buehne);

    // ── Wischen und Spreizen ────────────────────────────────────────────────────────────────────────
    const zeiger = new Map(); let wisch = null, spreiz = null, letzterTipp = 0, letzterTippX = 0, letzterTippY = 0;
    buehne.addEventListener('pointerdown', e => {
      if (e.target.closest('.lr-pop,.lr-farbleiste')) return; zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; spreiz = { d0: Math.hypot(a.x - b.x, a.y - b.y), z0: R.zoom, k: 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; wisch = null; seiten.style.transformOrigin = ''; }
      else if (zeiger.size === 1 && e.pointerType !== 'mouse') wisch = { x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, aktiv: false, abgebrochen: false };
    });
    buehne.addEventListener('pointermove', e => {
      if (!zeiger.has(e.pointerId)) return; zeiger.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (spreiz && zeiger.size >= 2) { const [a, b] = [...zeiger.values()]; const k = Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, spreiz.d0); spreiz.k = klemmen(k, 0.4 / spreiz.z0 * 0.5, 5 / spreiz.z0); const r = buehne.getBoundingClientRect(); seiten.style.transformOrigin = `${spreiz.mx - r.left + buehne.scrollLeft}px ${spreiz.my - r.top + buehne.scrollTop}px`; seiten.style.transform = `scale(${klemmen(spreiz.k, 0.3, 4)})`; return; }
      if (wisch && !wisch.abgebrochen && R.modus === 'seite' && R.zoom <= 1.02 && zeiger.size === 1) {
        const dx = e.clientX - wisch.x0, dy = e.clientY - wisch.y0;
        if (!wisch.aktiv) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { wisch.abgebrochen = true; return; } if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) { wisch.aktiv = true; try { buehne.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } } }
        if (wisch.aktiv) { wisch.dx = dx; const el = R.w[R.seite].el; el.style.transition = 'none'; const rand = (dx > 0 && R.seite <= 1) || (dx < 0 && R.seite >= R.n); el.style.transform = `translateX(${rand ? dx * 0.25 : dx}px)`; el.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / buehne.clientWidth)); e.preventDefault(); }
      }
    });
    function zeigerEnde(e) {
      const hatte = zeiger.delete(e.pointerId);
      if (spreiz && zeiger.size < 2) { const k = klemmen(spreiz.k, 0.3, 4), z = spreiz.z0 * k, mx = spreiz.mx - buehne.getBoundingClientRect().left, my = spreiz.my - buehne.getBoundingClientRect().top; seiten.style.transform = ''; seiten.style.transformOrigin = ''; spreiz = null; setzeZoom(z, mx, my); wisch = null; return; }
      if (wisch && hatte && zeiger.size === 0) {
        const w = wisch; wisch = null; const el = R.w[R.seite] && R.w[R.seite].el;
        if (w.aktiv && el) { const dt = performance.now() - w.t0; const schnell = Math.abs(w.dx) / Math.max(1, dt) > 0.35; const weit = Math.abs(w.dx) > buehne.clientWidth * 0.22; el.style.transition = 'transform .16s ease-out, opacity .16s'; if ((weit || schnell) && Math.abs(w.dx) > 40) { const d = w.dx < 0 ? 1 : -1; if (R.seite + d >= 1 && R.seite + d <= R.n) { el.style.transform = `translateX(${-d * 60}px)`; el.style.opacity = '0'; setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; gehe(R.seite + d, { richtung: d }); }, 120); return; } } el.style.transform = ''; el.style.opacity = ''; setTimeout(() => { if (el) el.style.transition = ''; }, 200); return; }
        // Doppeltippen
        if (!w.abgebrochen && Math.abs(e.clientX - w.x0) < 12 && Math.abs(e.clientY - w.y0) < 12 && performance.now() - w.t0 < 300) {
          const jetzt = performance.now(); if (jetzt - letzterTipp < 320 && Math.hypot(e.clientX - letzterTippX, e.clientY - letzterTippY) < 40) { letzterTipp = 0; const r = buehne.getBoundingClientRect(); setzeZoom(R.zoom > 1.1 ? 1 : 2.5, e.clientX - r.left, e.clientY - r.top); } else { letzterTipp = jetzt; letzterTippX = e.clientX; letzterTippY = e.clientY; }
        }
      }
    }
    buehne.addEventListener('pointerup', zeigerEnde); buehne.addEventListener('pointercancel', e => { zeiger.delete(e.pointerId); if (zeiger.size < 2) { if (spreiz) { seiten.style.transform = ''; seiten.style.transformOrigin = ''; spreiz = null; } } wisch = null; const el = R.w[R.seite] && R.w[R.seite].el; if (el) { el.style.transform = ''; el.style.opacity = ''; el.style.transition = ''; } });
    buehne.addEventListener('dblclick', e => { if (e.pointerType === 'touch' || window.getSelection().toString()) return; const r = buehne.getBoundingClientRect(); setzeZoom(R.zoom > 1.1 ? 1 : 2.2, e.clientX - r.left, e.clientY - r.top); });
    buehne.addEventListener('wheel', e => {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); const r = buehne.getBoundingClientRect(); setzeZoom(R.zoom * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top); return; }
      if (R.modus === 'seite' && R.zoom <= 1.02 && Math.abs(e.deltaY) > 24 && !R.radSperre) { R.radSperre = true; setTimeout(() => { R.radSperre = false; }, 380); umblaettern(e.deltaY > 0 ? 1 : -1); e.preventDefault(); }
    }, { passive: false });

    // ── Seitenleiste ────────────────────────────────────────────────────────────────────────────────
    let thumbIO = null;
    function leisteZeichnen() {
      const inh = $('[data-lr-inhalt]'); if (!inh) return; const nAnn = annots().length; const bn = $('[data-lr="tab-ann"] .lr-n'); if (bn) bn.textContent = nAnn ? String(nAnn) : '';
      try { thumbIO && thumbIO.disconnect(); } catch (_) { /* ignore */ }
      if (R.tab === 'seiten') {
        inh.innerHTML = `<div class="lr-thumbs">${Array.from({ length: R.n }, (_, k) => `<button type="button" class="lr-thumb${k + 1 === R.seite ? ' lr-aktiv' : ''}" data-lr="geh" data-s="${k + 1}" aria-label="${esc(T('Seite ', 'Page ')) + (k + 1)}"><span class="lr-thumb-r"><canvas></canvas></span><small>${k + 1}</small></button>`).join('')}</div>`;
        thumbIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { thumbIO.unobserve(e.target); thumb(e.target); } }, { root: inh, rootMargin: '200px' });
        inh.querySelectorAll('.lr-thumb').forEach(b => thumbIO.observe(b));
      } else {
        const as = annots(); inh.innerHTML = as.length ? `<ul class="lr-anns">${as.map(x => `<li><button type="button" class="lr-ann" data-lr="ann" data-aid="${esc(x.id)}" style="--ann:${FARBEN[x.color] || FARBEN.yellow}"><span class="lr-ann-k"><i></i>${esc(T('S. ', 'p. '))}${esc(x.page || '–')}</span>${x.quote ? `<q>${esc(x.quote)}</q>` : ''}${x.text ? `<span class="lr-ann-t">${esc(x.text)}</span>` : ''}</button></li>`).join('')}</ul>` : `<p class="lr-leer">${esc(T('Noch keine Annotationen. Text markieren und eine Farbe wählen.', 'No annotations yet. Select text and choose a colour.'))}</p>`;
      }
    }
    async function thumb(btn) { const i = +btn.dataset.s; try { const page = await R.doc.getPage(i); const v1 = page.getViewport({ scale: 1 }); const sc = 120 / v1.width * Math.min(2, window.devicePixelRatio || 1), vp = page.getViewport({ scale: sc }); const cv = btn.querySelector('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); btn.querySelector('.lr-thumb-r').style.aspectRatio = `${v1.width} / ${v1.height}`; await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; } catch (_) { /* ignore */ } }
    function leisteMarke() { const inh = $('[data-lr-inhalt]'); if (!inh || R.tab !== 'seiten') return; inh.querySelectorAll('.lr-thumb').forEach(b => b.classList.toggle('lr-aktiv', +b.dataset.s === R.seite)); const a = inh.querySelector('.lr-aktiv'); if (a && !leiste.hidden) { const r = a.getBoundingClientRect(), q = inh.getBoundingClientRect(); if (r.top < q.top || r.bottom > q.bottom) a.scrollIntoView({ block: 'nearest' }); } }
    function leisteUmschalten(an) { leiste.hidden = an == null ? !leiste.hidden : !an; ov.classList.toggle('lr-leiste-auf', !leiste.hidden); ov.querySelectorAll('[data-lr="leiste"]').forEach(b => b.setAttribute('aria-pressed', String(!leiste.hidden))); if (!leiste.hidden) { leisteZeichnen(); setTimeout(leisteMarke, 30); } }

    // ── Annotationen ────────────────────────────────────────────────────────────────────────────────
    const annots = () => (L.item(artId) || { annots: [] }).annots.filter(x => x.fid === fid);
    function hervorhebungen(i) {
      const w = R.w[i]; if (!w) return; w.hl.innerHTML = '';
      for (const x of annots()) { if (parseInt(x.page, 10) !== i || !Array.isArray(x.rects)) continue; for (const r of x.rects) { const d = document.createElement('i'); d.style.cssText = `left:${(r[0] * 100).toFixed(3)}%;top:${(r[1] * 100).toFixed(3)}%;width:${(r[2] * 100).toFixed(3)}%;height:${(r[3] * 100).toFixed(3)}%;background:${FARBEN[x.color] || FARBEN.yellow}`; d.dataset.aid = x.id; w.hl.appendChild(d); } }
    }
    function alleHervorhebungen() { for (let i = 1; i <= R.n; i++) hervorhebungen(i); leisteZeichnen(); }
    function farbleisteWeg() { if (leisteFarb) { leisteFarb.remove(); leisteFarb = null; } }
    function auswahlInfo() {
      const sel = window.getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return null; const rg = sel.getRangeAt(0); const start = rg.startContainer.nodeType === 3 ? rg.startContainer.parentElement : rg.startContainer;
      const tl = start && start.closest && start.closest('.textLayer'); if (!tl || !buehne.contains(tl)) return null; const el = tl.closest('.lr-s'); const i = +el.dataset.s; const pr = el.getBoundingClientRect();
      const rects = []; for (const r of rg.getClientRects()) { if (r.width < 1 || r.height < 1) continue; const x = (r.left - pr.left) / pr.width, y = (r.top - pr.top) / pr.height, w = r.width / pr.width, h = r.height / pr.height; if (x < -0.01 || x > 1.01) continue; rects.push([+x.toFixed(4), +y.toFixed(4), +w.toFixed(4), +h.toFixed(4)]); }
      const text = sel.toString().replace(/\s+/g, ' ').trim(); if (!text || !rects.length) return null; return { i, rects: mergeZeilen(rects), text, ende: rg.getBoundingClientRect() };
    }
    function mergeZeilen(rs) { const o = []; for (const r of rs.sort((a, b) => a[1] - b[1] || a[0] - b[0])) { const l = o[o.length - 1]; if (l && Math.abs(l[1] - r[1]) < 0.006 && Math.abs(l[3] - r[3]) < 0.01 && r[0] <= l[0] + l[2] + 0.01) { const x2 = Math.max(l[0] + l[2], r[0] + r[2]); l[0] = Math.min(l[0], r[0]); l[2] = +(x2 - l[0]).toFixed(4); } else if (!(l && r[0] >= l[0] && r[1] >= l[1] && r[0] + r[2] <= l[0] + l[2] + 0.002 && r[1] + r[3] <= l[1] + l[3] + 0.002)) o.push(r.slice()); } return o; }
    let auswT = 0;
    function auswahl() { clearTimeout(auswT); auswT = setTimeout(() => { if (R.beendet) return; const a = auswahlInfo(); if (!a) { if (!document.activeElement || !(leisteFarb && leisteFarb.contains(document.activeElement))) farbleisteWeg(); return; } farbleiste(a); }, 220); }
    document.addEventListener('selectionchange', auswahl);
    function farbleiste(a) {
      farbleisteWeg(); const d = document.createElement('div'); d.className = 'lr-farbleiste'; d.setAttribute('role', 'toolbar'); d.setAttribute('aria-label', T('Markierung', 'Highlight'));
      d.innerHTML = Object.keys(FARBEN).map(c => `<button type="button" class="lr-farbe" data-fa="${c}" style="--c:${FARBEN[c]}" title="${esc(T('Hervorheben: ', 'Highlight: ') + FARB_NAMEN[c])}" aria-label="${esc(FARB_NAMEN[c])}"></button>`).join('') + `<button type="button" class="lr-farbe-t" data-fa="notiz" title="${esc(T('Hervorheben und Notiz schreiben', 'Highlight and write a note'))}" aria-label="${esc(T('Mit Notiz', 'With note'))}">${I.stift}</button><button type="button" class="lr-farbe-t" data-fa="kopie" title="${esc(T('Kopieren', 'Copy'))}" aria-label="${esc(T('Kopieren', 'Copy'))}">${IC.clip ? '⧉' : '⧉'}</button>`;
      ov.appendChild(d); leisteFarb = d; const r = a.ende, w = d.offsetWidth, h = d.offsetHeight, ow = ov.getBoundingClientRect();
      let x = klemmen(r.left + r.width / 2 - w / 2, ow.left + 6, ow.right - w - 6), y = r.bottom + 10; if (y + h > ow.bottom - 70) y = Math.max(ow.top + 60, r.top - h - 10);
      d.style.left = (x - ow.left) + 'px'; d.style.top = (y - ow.top) + 'px'; d._a = a;
      d.addEventListener('pointerdown', e => e.preventDefault());      // Markierung bleibt bestehen
      d.addEventListener('click', async e => {
        const b = e.target.closest('[data-fa]'); if (!b) return; const w2 = b.dataset.fa; const inf = d._a;
        if (w2 === 'kopie') { try { await navigator.clipboard.writeText(inf.text); L.meldung(T('Kopiert.', 'Copied.'), false); } catch (_) { L.meldung(T('Kopieren nicht möglich.', 'Could not copy.'), true); } farbleisteWeg(); return; }
        const it = L.item(artId, true); const x2 = { id: L.neueId('a'), t: L.jetzt(), fid, page: String(inf.i), quote: inf.text.slice(0, 1200), text: '', color: w2 === 'notiz' ? 'yellow' : w2, rects: inf.rects }; it.annots.push(x2);
        window.getSelection().removeAllRanges(); farbleisteWeg(); try { await L.speichern(); } catch (_) { /* Meldung kommt aus speichern */ } L.litAktualisieren(L.artikel(artId)); alleHervorhebungen(); if (w2 === 'notiz') annPopup(x2.id, true);
      });
    }
    function popWeg() { if (pop) { pop.remove(); pop = null; } }
    function annPopup(aid, fokus) {
      popWeg(); const it = L.item(artId); const x = it && it.annots.find(q => q.id === aid); if (!x) return;
      const d = document.createElement('div'); d.className = 'lr-pop'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', T('Annotation', 'Annotation'));
      d.innerHTML = `<div class="lr-pop-k"><span>${esc(T('Seite ', 'Page '))}${esc(x.page || '–')}</span><button type="button" class="lr-knopf" data-pa="zu" aria-label="${esc(T('Schließen', 'Close'))}">${IC.close}</button></div>${x.quote ? `<blockquote>${esc(x.quote)}</blockquote>` : ''}<textarea class="form-input" rows="3" data-pa="text" placeholder="${esc(T('Kommentar …', 'Comment …'))}">${esc(x.text || '')}</textarea>
        <div class="lr-pop-f"><span class="lr-farben">${Object.keys(FARBEN).map(c => `<button type="button" class="lr-farbe${x.color === c ? ' lr-an' : ''}" data-pa="farbe" data-c="${c}" style="--c:${FARBEN[c]}" aria-label="${esc(FARB_NAMEN[c])}" aria-pressed="${x.color === c}"></button>`).join('')}</span><button type="button" class="btn-secondary lit-gefahr" data-pa="weg">${esc(T('Löschen', 'Delete'))}</button></div>`;
      ov.appendChild(d); pop = d; if (fokus) setTimeout(() => d.querySelector('textarea').focus(), 30);
      let t = 0; const sichern = async () => { clearTimeout(t); const v = d.querySelector('textarea').value; if (v !== (x.text || '')) { x.text = v; x.u = L.jetzt(); try { await L.speichern(); } catch (_) { /* ignore */ } leisteZeichnen(); } };
      d.addEventListener('input', e => { if (e.target.matches('textarea')) { clearTimeout(t); t = setTimeout(sichern, 700); } });
      d.addEventListener('focusout', sichern);
      d.addEventListener('click', async e => {
        const b = e.target.closest('[data-pa]'); if (!b) return; const w = b.dataset.pa;
        if (w === 'zu') { await sichern(); popWeg(); } else if (w === 'farbe') { x.color = b.dataset.c; await L.speichern(); d.querySelectorAll('.lr-farbe').forEach(q => { q.classList.toggle('lr-an', q === b); q.setAttribute('aria-pressed', String(q === b)); }); alleHervorhebungen(); }
        else if (w === 'weg') { if (!confirm(T('Diese Annotation löschen?', 'Delete this annotation?'))) return; it.annots = it.annots.filter(q => q.id !== aid); await L.speichern(); L.litAktualisieren(L.artikel(artId)); popWeg(); alleHervorhebungen(); }
      });
    }
    // Antippen einer Hervorhebung öffnet sie
    buehne.addEventListener('click', e => {
      if (window.getSelection().toString()) return; const el = e.target.closest('.lr-s'); if (!el) { popWeg(); return; } const i = +el.dataset.s, pr = el.getBoundingClientRect(); const px = (e.clientX - pr.left) / pr.width, py = (e.clientY - pr.top) / pr.height;
      const treffer = annots().filter(x => parseInt(x.page, 10) === i && (x.rects || []).some(r => px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3])).pop();
      if (treffer) annPopup(treffer.id); else popWeg();
    });

    // ── Bilder ──────────────────────────────────────────────────────────────────────────────────────
    function zeigeBild() {
      R.url = URL.createObjectURL(R.blob); const l = $('.lr-laden'); if (l) l.remove(); seiten.innerHTML = `<img class="lr-bild" src="${R.url}" alt="${esc(f.name)}">`; ov.dataset.modus = 'bild';
      const img = seiten.firstChild; img.addEventListener('click', () => img.classList.toggle('lr-voll')); $('.lr-footer, .lr-fuss').hidden = true;
    }

    // ── Bedienung ───────────────────────────────────────────────────────────────────────────────────
    function wire() {
      ov.addEventListener('click', async e => {
        const b = e.target.closest('[data-lr]'); if (!b) return; const w = b.dataset.lr;
        if (w === 'zu') R.zu(); else if (w === 'modus') setzeModus(R.modus === 'seite' ? 'fortlaufend' : 'seite');
        else if (w === 'plus') setzeZoom(R.zoom * 1.25); else if (w === 'minus') setzeZoom(R.zoom / 1.25); else if (w === 'einpassen') setzeZoom(1);
        else if (w === 'weiter') umblaettern(1); else if (w === 'zurueck') umblaettern(-1); else if (w === 'laden') herunterladen(R.blob, f.name);
        else if (w === 'leiste') leisteUmschalten(); else if (w === 'tab-seiten' || w === 'tab-ann') { R.tab = w === 'tab-ann' ? 'ann' : 'seiten'; ov.querySelectorAll('.lr-leiste-tabs [role="tab"]').forEach(t => t.setAttribute('aria-selected', String(t === b))); leisteZeichnen(); }
        else if (w === 'geh') { gehe(+b.dataset.s, { sofort: true }); if (window.innerWidth < 900) leisteUmschalten(false); }
        else if (w === 'ann') { const x = annots().find(q => q.id === b.dataset.aid); if (x) { gehe(parseInt(x.page, 10) || 1, { sofort: true }); if (window.innerWidth < 900) leisteUmschalten(false); setTimeout(() => annPopup(x.id), 120); } }
      });
      const nr = $('[data-lr="nr"]'); if (nr) { nr.addEventListener('change', () => gehe(+nr.value || 1, { sofort: true })); nr.addEventListener('keydown', e => { if (e.key === 'Enter') { gehe(+nr.value || 1, { sofort: true }); nr.blur(); } e.stopPropagation(); }); }
      if (R.zuNachKlick) $('.lr-laden').addEventListener('click', () => R.zu());
      if (window.innerWidth >= 900 && R.doc) { leisteUmschalten(!!pref().leiste); }
    }
    function taste(e) {
      if (R.beendet) return; const ziel = e.target; const tippt = ziel && /^(INPUT|TEXTAREA|SELECT)$/.test(ziel.tagName);
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (pop) popWeg(); else if (leisteFarb) farbleisteWeg(); else R.zu(); return; }
      if (tippt) { e.stopPropagation(); return; } if (!R.doc) return; e.stopPropagation();
      const k = e.key;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey && R.modus === 'seite')) { if (R.modus === 'seite') { e.preventDefault(); umblaettern(1); } else if (k !== ' ') { /* Seite scrollt von selbst */ } }
      else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey && R.modus === 'seite')) { if (R.modus === 'seite') { e.preventDefault(); umblaettern(-1); } }
      else if (k === 'Home') { e.preventDefault(); gehe(1, { sofort: true }); } else if (k === 'End') { e.preventDefault(); gehe(R.n, { sofort: true }); }
      else if (k === '+' || k === '=') { e.preventDefault(); setzeZoom(R.zoom * 1.25); } else if (k === '-') { e.preventDefault(); setzeZoom(R.zoom / 1.25); } else if (k === '0') { e.preventDefault(); setzeZoom(1); }
    }
    setTimeout(() => { buehne.focus({ preventScroll: true }); }, 40);
    await start();
    const leisteObs = new MutationObserver(() => { prefSetzen('leiste', !leiste.hidden && window.innerWidth >= 900); }); leisteObs.observe(leiste, { attributes: true, attributeFilter: ['hidden'] });
  }

  // Dateien aus dem Dialog und den Karten: PDFs und Bilder im Leser, alles andere wie bisher
  const alt = L.dateiOeffnen;
  function oeffnen(artId, fid, modus) {
    const it = L.item(artId); const f = it && it.files.find(x => x.id === fid); if (!f) return;
    const anzeigbar = f.type === 'application/pdf' || /\.pdf$/i.test(f.name) || /^image\//.test(f.type);
    if (anzeigbar && (!modus || modus === 'ansicht')) return leser(artId, fid);
    return alt ? alt(artId, fid, modus) : undefined;
  }
  L.leser = leser; L.dateiOeffnen = oeffnen; L.leserOffen = () => offen;
  // Der Dialog ruft L.dateiOeffnen erst nach dem Laden dieser Datei auf; ihre eigene Fassung wird beim Einhängen ersetzt (siehe lit-dialogs.js: Object.assign(L, …) läuft vorher)
})();
