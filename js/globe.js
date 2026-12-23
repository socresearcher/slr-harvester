/**
 * SLR Harvester Web — World map of the affiliation countries as a globe (3D) and as a flat map (2D,
 * Equal Earth projection). Counting, legend and scale still come from
 * world-map.js; its renderWorldMap is wrapped. The 2D map keeps the classes and
 * attributes that the legend, the country lock and the export rely on.
 */
(function () {
  'use strict';
  const SM = window.SLRWorldMap, DATA = window.SLRGlobeData, WD = window.SLRWorldMapData, GLX = window.GLX;
  if (!GLX ||!SM || !Array.isArray(DATA) || !Array.isArray(WD) || typeof SM.renderWorldMap !== 'function') return;
  const DE = (window.SLRLang ? SLRLang.de : false), T = (d, e) => DE ? d : e, RAD = Math.PI / 180, MODE = 'slr-world-mode', NS = 'http://www.w3.org/2000/svg';
  const modus = () => (window.GLX ? GLX.flachAn() : false) ? '2d' : 'globe';
  const merke = m => { if (window.GLX) GLX.flachMerke(m === '2d'); };
  const iso2von3 = new Map(WD.map(e => [e.iso3, e.iso2]));
  const gr = (a, b, c) => Math.max(a, Math.min(c, b));

  /* ---- Farben (gleiche Werte wie globus.js und lernwelt-globus.js) ---- */
  const rgb = c => { const m = /^#?([0-9a-f]{6})$/i.exec((c || '').trim()); if (m) { const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } const k = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c || ''); return k ? [+k[1], +k[2], +k[3]] : [128, 128, 128]; };
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return 'rgb(' + x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',') + ')'; };
  const themeDunkel = cs => {
    for (const k of ['--bg', '--surface']) {
      const v = cs.getPropertyValue(k).trim(); let r = null; const h = /^#([0-9a-f]{6})$/i.exec(v);
      if (h) { const n = parseInt(h[1], 16); r = [n >> 16 & 255, n >> 8 & 255, n & 255]; }
      else { const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?/.exec(v); if (m && (m[4] === undefined || parseFloat(m[4]) > 0)) r = [+m[1], +m[2], +m[3]]; }
      if (r) return (r[0] * .3 + r[1] * .59 + r[2] * .11) / 255 < .5;
    }
    return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  };
  function farben(el) {
    const cs = getComputedStyle(el), dunkel = themeDunkel(cs), accent = cs.getPropertyValue('--accent').trim() || (dunkel ? '#31e6d3' : '#0a7a6e');
    const F = { dunkel, accent, text: cs.getPropertyValue('--text').trim() || (dunkel ? '#e6edf3' : '#1f2328'),
      meer1: dunkel ? '#1c5a96' : '#9ad3f5', meer2: dunkel ? '#08203b' : '#55a0dc', land: dunkel ? '#415a74' : '#e9e4d3', eis: dunkel ? '#d6e6f2' : '#ffffff',
      rand: dunkel ? 'rgba(6,12,22,.7)' : 'rgba(60,70,80,.4)', netz: dunkel ? 'rgba(170,210,255,.14)' : 'rgba(255,255,255,.4)', limb: dunkel ? 'rgba(120,190,255,.45)' : 'rgba(30,90,150,.4)' };
    /* Heatmap-Skala aus der Akzentfarbe des Themes: wenig = zart (vom Land noch gut zu unterscheiden), mittel = Akzent, viel = kräftig (auf dunklem Grund hell, auf hellem Grund dunkel) */
    F.rampe = [mix(F.land, accent, dunkel ? .42 : .38), accent, dunkel ? mix(accent, '#ffffff', .62) : mix(accent, '#0b1a2a', .52)];
    return F;
  }
  const heat = (t, F) => { const r = F.rampe, p = gr(0, t, 1) * (r.length - 1), i = Math.min(r.length - 2, Math.floor(p)); return mix(r[i], r[i + 1], p - i); };

  /* ---- Länderformen ---- */
  let LAENDER = null;
  function laden() {
    if (LAENDER) return LAENDER;
    LAENDER = DATA.map(([iso3, de, en, mx, my, ringe]) => {
      const R = ringe.map(flach => {
        const n = flach.length / 2, lon = new Float32Array(n), lat = new Float32Array(n), sl = new Float32Array(n), cl = new Float32Array(n);
        let x = 0, y = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let i = 0; i < n; i++) { x += flach[2 * i]; y += flach[2 * i + 1]; lon[i] = x / 10; lat[i] = y / 10; sl[i] = Math.sin(lat[i] * RAD); cl[i] = Math.cos(lat[i] * RAD); if (lon[i] < x0) x0 = lon[i]; if (lon[i] > x1) x1 = lon[i]; if (lat[i] < y0) y0 = lat[i]; if (lat[i] > y1) y1 = lat[i]; }
        return { n, lon, lat, sl, cl, x0, x1, y0, y1 };
      });
      const g = R[0];
      return { iso3, iso2: iso2von3.get(iso3) || '', de, en, lon: mx / 10, lat: my / 10, R, ext: g ? Math.max(g.x1 - g.x0, g.y1 - g.y0) : 1 };
    });
    return LAENDER;
  }
  function imPolygon(r, lo, la) {
    if (lo < r.x0 || lo > r.x1 || la < r.y0 || la > r.y1) return false;
    let d = false;
    for (let i = 0, j = r.n - 1; i < r.n; j = i++) { const yi = r.lat[i], yj = r.lat[j]; if ((yi > la) !== (yj > la) && lo < (r.lon[j] - r.lon[i]) * (la - yi) / (yj - yi) + r.lon[i]) d = !d; }
    return d;
  }

  /* ---- Projektion „Equal Earth“ (Šavrič, Patterson, Jenny 2018) für die flache Karte ---- */
  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, SQ = Math.sqrt(3) / 2;
  const ee = (lon, lat) => { const th = Math.asin(SQ * Math.sin(lat * RAD)), t2 = th * th, t6 = t2 * t2 * t2; return [2 * Math.sqrt(3) * lon * RAD * Math.cos(th) / (3 * (9 * A4 * t6 * t2 + 7 * A3 * t6 + 3 * A2 * t2 + A1)), th * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))]; };
  const EW = 2 * ee(180, 0)[0], EH = 2 * ee(0, 90)[1], KW = 1000, KS = KW / EW, KH = Math.ceil(EH * KS), VB = `0 0 ${KW} ${KH}`;
  const kp = (lon, lat) => { const p = ee(lon, lat); return [KW / 2 + p[0] * KS, KH / 2 - p[1] * KS]; };
  let STATISCH = null;
  function statisch() {      // Pfade, die sich nie ändern: Länder, Umriss der Erde, Gradnetz
    if (STATISCH) return STATISCH;
    const f = v => Math.round(v * 10) / 10, laender = new Map();
    for (const n of laden()) {
      let d = '';
      for (const r of n.R) { for (let i = 0; i < r.n; i++) { const q = kp(r.lon[i], r.lat[i]); d += (i ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1]); } d += 'Z'; }
      laender.set(n.iso3, d);
    }
    let umriss = ''; for (let la = 90; la >= -90; la -= 3) { const q = kp(180, la); umriss += (umriss ? 'L' : 'M') + f(q[0]) + ' ' + f(q[1]); } for (let la = -90; la <= 90; la += 3) { const q = kp(-180, la); umriss += 'L' + f(q[0]) + ' ' + f(q[1]); } umriss += 'Z';
    let netz = ''; for (let lo = -150; lo <= 150; lo += 30) { for (let la = -90; la <= 90; la += 6) { const q = kp(lo, la); netz += (la === -90 ? 'M' : 'L') + f(q[0]) + ' ' + f(q[1]); } }
    for (let la = -60; la <= 60; la += 30) { for (let lo = -180; lo <= 180; lo += 6) { const q = kp(lo, la); netz += (lo === -180 ? 'M' : 'L') + f(q[0]) + ' ' + f(q[1]); } }
    STATISCH = { laender, umriss, netz }; return STATISCH;
  }

  /* ---- Render-Umhüllung ---- */
  const orig = SM.renderWorldMap.bind(SM), origWire = SM.wireZoomPan ? SM.wireZoomPan.bind(SM) : null;
  const escA = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  SM.renderWorldMap = function (articles, showLegend) {
    const html = orig(articles, showLegend);
    try {
      const tpl = document.createElement('template'); tpl.innerHTML = html;
      const stage = tpl.content.querySelector('.viz-world-stage'), alt = tpl.content.querySelector('svg.viz-world-svg'); if (!stage || !alt) return html;
      const items = [...tpl.content.querySelectorAll('path.viz-world-country-has-data[data-country-key]')].map(p => { const m = /:\s*(\d+)\s+article/.exec(p.getAttribute('aria-label') || ''); return { k: p.getAttribute('data-country-key'), n: m ? +m[1] : 0 }; });
      const wq = items.map(i => Math.sqrt(i.n)), mn = Math.min(...wq), mx = Math.max(...wq); items.forEach((it, i) => { it.t = mx === mn ? 1 : (wq[i] - mn) / (mx - mn); });
      const F = farben(document.documentElement), glb = modus() === 'globe', S = statisch(), heatBy = new Map(items.map(i => [i.k, i]));
      let pfade = '';
      for (const n of laden()) {
        const d = S.laender.get(n.iso3), it = n.iso2 && heatBy.get(n.iso2), name = DE ? n.de : n.en;
        const lab = it ? `${name}: ${it.n} ${it.n === 1 ? 'article' : 'articles'}` : name;
        pfade += `<path class="viz-world-country${it ? ' viz-world-country-has-data' : ''}" d="${d}" fill="${it ? heat(it.t, F) : n.iso3 === 'ATA' ? F.eis : F.land}" stroke="${F.rand}" stroke-width="0.6" vector-effect="non-scaling-stroke"${n.iso2 ? ` data-country-key="${n.iso2}"` : ''} role="${it ? 'button' : 'img'}"${it ? ' tabindex="0"' : ''} aria-label="${escA(lab)}"><title>${escA(lab)}</title></path>`;
      }
      alt.outerHTML = `<svg class="viz-world-svg" viewBox="${VB}" data-vb0="${VB}" role="img" aria-label="${T('Weltkarte mit Artikelzahlen je Land, nach Anzahl eingefärbt', 'World map showing article counts by affiliation country, shaded by count')}"><defs><linearGradient id="glbMeer" x1="0" y1="0" x2="0" y2="1"><stop class="glb-m1" offset="0" stop-color="${F.meer1}"/><stop class="glb-m2" offset="1" stop-color="${F.meer2}"/></linearGradient></defs><path class="viz-world-ocean" d="${S.umriss}" fill="url(#glbMeer)" stroke="${F.limb}" stroke-width="1" vector-effect="non-scaling-stroke"/><path class="viz-world-netz" d="${S.netz}" fill="none" stroke="${F.netz}" stroke-width="0.8" vector-effect="non-scaling-stroke"/><g class="viz-world-country-layer">${pfade}</g></svg>`;
      stage.className = 'viz-world-stage glb-stage ' + (glb ? 'glb' : 'glb-2d'); stage.setAttribute('data-glb', encodeURIComponent(JSON.stringify(items))); stage.setAttribute('data-dash-geste', '1');
      const cv = document.createElement('canvas'); cv.className = 'glb-cv'; cv.tabIndex = 0; cv.setAttribute('role', 'application'); cv.setAttribute('aria-label', T('Globus mit Artikelzahlen je Land. Pfeiltasten drehen, Plus und Minus zoomen.', 'Globe with article counts per country. Arrow keys rotate, plus and minus zoom.'));
      const inf = document.createElement('div'); inf.className = 'glb-info'; inf.setAttribute('aria-live', 'polite'); stage.prepend(inf); stage.prepend(cv);
      const alteRegler = stage.querySelector('.viz-world-zoom-controls');
      const neueRegler = document.createElement('div'); neueRegler.innerHTML = GLX.reglerHTML('', !glb);
      if (alteRegler) alteRegler.replaceWith(neueRegler.firstElementChild); else stage.append(neueRegler.firstElementChild);
      const notiz = tpl.content.querySelector('.viz-world-note'); if (notiz) notiz.textContent = notiz.textContent.replace(/\s*Scroll\/pinch to zoom, drag to pan\./, '').trim();
      /* Legendenpunkte und Skala in denselben Farben wie die Karte */
      tpl.content.querySelectorAll('.viz-world-legend-item[data-country-key]').forEach(li => { const it = heatBy.get(li.getAttribute('data-country-key')), dot = li.querySelector('.viz-legend-dot'); if (it && dot) dot.style.background = heat(it.t, F); });
      tpl.content.querySelectorAll('.viz-world-scale-swatch').forEach((sw, i, all) => { sw.style.background = heat(all.length > 1 ? i / (all.length - 1) : 1, F); });
      return tpl.innerHTML;
    } catch (e) { console.warn('Globus:', e); return html; }
  };
  /* SLRs Zoom und Verschieben der alten Karte entfällt: die neue Karte bringt ihr eigenes mit */
  SM.wireZoomPan = function (stage) { if (stage && stage.classList && stage.classList.contains('glb-stage')) { try { verdrahten(stage); } catch (e) { console.warn('Globus:', e); } } else if (origWire) origWire(stage); };

  /* ---- Bühne: 3D-Globus und 2D-Karte ---- */
  function verdrahten(stage) {
    if (stage.dataset.glbAn) return; stage.dataset.glbAn = '1';
    const cv = stage.querySelector('.glb-cv'), info = stage.querySelector('.glb-info'), ctx = cv.getContext('2d'), wrap = stage.closest('.viz-world-wrap'), svg = stage.querySelector('svg.viz-world-svg');
    let items = []; try { items = JSON.parse(decodeURIComponent(stage.dataset.glb || '[]')); } catch (_) { /* leer */ }
    const heatBy = new Map(items.map(i => [i.k, i])), summe = items.reduce((s, i) => s + i.n, 0), top = items.slice().sort((a, b) => b.n - a.n);
    const L = laden(), nachIso2 = new Map(L.filter(l => l.iso2).map(l => [l.iso2, l]));
    const reduziert = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const st = { lon: GLX.STANDARD.lon, lat: GLX.STANDARD.lat, zoom: GLX.STANDARD.zoom, sel: null, hover: null, hl: null, auto: !reduziert, w: 0, h: 0, dpr: 1, dirty: true, flug: null, pt: new Map(), v: { x: 0, y: 0 }, rot: false, pinch: 0, moved: false, tl: 0 };
    { const ab = stage.querySelector('[data-glx="auto"]'); if (ab) ab.setAttribute('aria-pressed', String(st.auto)); }
    let F = farben(stage); const dc = new Map();
    const faerbe = () => {
      F = farben(stage); dc.clear(); st.dirty = true;
      if (svg) {
        const g1 = svg.querySelector('.glb-m1'), g2 = svg.querySelector('.glb-m2'), oc = svg.querySelector('.viz-world-ocean'), nz = svg.querySelector('.viz-world-netz');
        if (g1) g1.setAttribute('stop-color', F.meer1); if (g2) g2.setAttribute('stop-color', F.meer2); if (oc) oc.setAttribute('stroke', F.limb); if (nz) nz.setAttribute('stroke', F.netz);
        svg.querySelectorAll('path.viz-world-country').forEach(p => { const k = p.getAttribute('data-country-key'), it = k && heatBy.get(k); p.setAttribute('stroke', F.rand); p.setAttribute('fill', it ? heat(it.t, F) : /Antarkti|Antarctica/.test(p.getAttribute('aria-label') || '') ? F.eis : F.land); });
      }
      if (wrap) { wrap.querySelectorAll('.viz-world-legend-item[data-country-key]').forEach(li => { const it = heatBy.get(li.dataset.countryKey), dot = li.querySelector('.viz-legend-dot'); if (it && dot) dot.style.background = heat(it.t, F); }); wrap.querySelectorAll('.viz-world-scale-swatch').forEach((sw, i, all) => { sw.style.background = heat(all.length > 1 ? i / (all.length - 1) : 1, F); }); }
    };
    const mo = new MutationObserver(() => { clearTimeout(mo.t); mo.t = setTimeout(faerbe, 30); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-stil', 'class', 'style'] });
    const mq = window.matchMedia && matchMedia('(prefers-color-scheme: dark)'); if (mq && mq.addEventListener) mq.addEventListener('change', faerbe);
    const sichtbar = n => hd => hd, R0 = () => Math.min(st.w, st.h) * .47, radius = () => R0() * st.zoom; void sichtbar;
    function groesse() { const r = stage.getBoundingClientRect(); if (!r.width || !r.height) return; const dpr = Math.min(window.devicePixelRatio || 1, 2.5); st.w = r.width; st.h = r.height; st.dpr = dpr; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); st.dirty = true; }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(groesse) : null; if (ro) ro.observe(stage); groesse();
    const name = l => DE ? l.de : (l.en || l.de);
    const zeile = l => { const h = l.iso2 && heatBy.get(l.iso2); return h ? `${name(l)} · ${h.n} ${h.n === 1 ? T('Artikel', 'article') : T('Artikel', 'articles')} (${summe ? (h.n / summe * 100).toFixed(1) : '0'} %)` : `${name(l)} · ${T('keine Artikel', 'no articles')}`; };
    const farbeVon = hd => heat(hd.t, F);

    /* ---- 3D zeichnen ---- */
    function zeichne() {
      const { w, h, dpr } = st; if (!w) return; const R = radius(), cx = w / 2, cy = h / 2, p0 = Math.sin(st.lat * RAD), c0 = Math.cos(st.lat * RAD), l0 = st.lon;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.clip();
      const g = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R); g.addColorStop(0, F.meer1); g.addColorStop(1, F.meer2); ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      const proj = (lo, la) => { const dl = (lo - l0) * RAD, sl = Math.sin(la * RAD), cl = Math.cos(la * RAD), cd = Math.cos(dl); return [cx + R * cl * Math.sin(dl), cy - R * (c0 * sl - p0 * cl * cd), p0 * sl + c0 * cl * cd]; };
      ctx.strokeStyle = F.netz; ctx.lineWidth = 1; ctx.beginPath();
      for (let lo = -180; lo < 180; lo += 30) { let an = false; for (let la = -90; la <= 90; la += 4) { const q = proj(lo, la); if (q[2] <= 0) { an = false; continue; } if (an) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); an = true; } } }
      for (let la = -60; la <= 60; la += 30) { let an = false; for (let lo = -180; lo <= 180; lo += 4) { const q = proj(lo, la); if (q[2] <= 0) { an = false; continue; } if (an) ctx.lineTo(q[0], q[1]); else { ctx.moveTo(q[0], q[1]); an = true; } } }
      ctx.stroke(); ctx.lineJoin = 'round';
      { const cap = new Path2D(); let an = 0; for (let lo = -180; lo <= 180; lo += 4) { const dl = (lo - l0) * RAD, la = 80 * RAD, cd = Math.cos(dl), cc = p0 * Math.sin(la) + c0 * Math.cos(la) * cd; let x = R * Math.cos(la) * Math.sin(dl), y = -R * (c0 * Math.sin(la) - p0 * Math.cos(la) * cd); if (cc > 0) an++; else { const l = Math.hypot(x, y) || 1; x = x / l * R; y = y / l * R; } if (lo === -180) cap.moveTo(cx + x, cy + y); else cap.lineTo(cx + x, cy + y); } if (an) { cap.closePath(); ctx.globalAlpha = .4; ctx.fillStyle = F.eis; ctx.fill(cap); ctx.globalAlpha = 1; } }
      const bahn = n => {
        const P = new Path2D(); let sicht = false;
        for (const r of n.R) {
          const rp = new Path2D(); let anz = 0;
          for (let i = 0; i < r.n; i++) {
            const dl = (r.lon[i] - l0) * RAD, cd = Math.cos(dl), cc = p0 * r.sl[i] + c0 * r.cl[i] * cd; let x = R * r.cl[i] * Math.sin(dl), y = -R * (c0 * r.sl[i] - p0 * r.cl[i] * cd);
            if (cc > 0) anz++; else { const l = Math.hypot(x, y) || 1; x = x / l * R; y = y / l * R; }
            if (i === 0) rp.moveTo(cx + x, cy + y); else rp.lineTo(cx + x, cy + y);
          }
          if (anz) { rp.closePath(); P.addPath(rp); sicht = true; }
        }
        return sicht ? P : null;
      };
      const dick = Math.max(.5, Math.min(1.1, R / 400)), aktiv = st.hl || st.sel;
      for (const n of L) {
        const dl = (n.lon - l0) * RAD, cc = p0 * Math.sin(n.lat * RAD) + c0 * Math.cos(n.lat * RAD) * Math.cos(dl); if (cc < -.55 && n.ext < 60) continue;
        if (aktiv && n.iso2 === aktiv) continue; const P = bahn(n); if (!P) continue;
        const hd = n.iso2 && heatBy.get(n.iso2); ctx.fillStyle = hd ? farbeVon(hd) : n.iso3 === 'ATA' ? F.eis : F.land; ctx.globalAlpha = aktiv && hd ? .62 : 1; ctx.fill(P); ctx.globalAlpha = 1; ctx.strokeStyle = F.rand; ctx.lineWidth = dick; ctx.stroke(P);
        if (hd && n.ext < 4 && R > 120) { const q = proj(n.lon, n.lat); if (q[2] > 0) { ctx.fillStyle = farbeVon(hd); ctx.beginPath(); ctx.arc(q[0], q[1], Math.max(2.5, Math.min(5, R / 110)), 0, 6.2832); ctx.fill(); ctx.stroke(); } }
      }
      const sn = aktiv && nachIso2.get(aktiv), SP = sn && bahn(sn);
      if (SP) { const hd = heatBy.get(aktiv); ctx.fillStyle = hd ? farbeVon(hd) : F.land; ctx.fill(SP); ctx.strokeStyle = F.dunkel ? '#fff' : '#10202f'; ctx.lineWidth = 2.2; ctx.stroke(SP); ctx.strokeStyle = F.accent; ctx.lineWidth = 1.2; ctx.stroke(SP); }
      if (R > 140) {      // Beschriftung der Länder mit Artikeln, größte zuerst, ohne Überlappung
        const fs = Math.round(gr(10, 9 + st.zoom * 1.1, 14)); ctx.font = `600 ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const belegt = [];
        const kand = L.filter(n => n.iso2 && heatBy.has(n.iso2) && (n.iso2 === aktiv || st.zoom >= 1.25)).sort((a, b) => (b.iso2 === aktiv) - (a.iso2 === aktiv) || heatBy.get(b.iso2).n - heatBy.get(a.iso2).n);
        for (const n of kand) {
          const q = proj(n.lon, n.lat); if (q[2] < .25) continue; const t = name(n) + ' ' + heatBy.get(n.iso2).n, tw = ctx.measureText(t).width + 6, rx = q[0] - tw / 2, ry = q[1] - fs / 2 - 1;
          if (rx < 4 || rx + tw > w - 4 || ry < 4 || ry + fs + 2 > h - 4 || belegt.some(b => rx < b[0] + b[2] && rx + tw > b[0] && ry < b[1] + b[3] && ry + fs + 2 > b[1])) continue; belegt.push([rx, ry, tw, fs + 2]);
          ctx.lineWidth = 3; ctx.strokeStyle = F.dunkel ? 'rgba(6,12,22,.85)' : 'rgba(255,255,255,.9)'; ctx.strokeText(t, q[0], q[1]); ctx.fillStyle = F.dunkel ? '#f3f7fb' : '#14212e'; ctx.fillText(t, q[0], q[1]);
        }
      }
      const sh = ctx.createRadialGradient(cx - R * .3, cy - R * .35, R * .45, cx, cy, R * 1.02); sh.addColorStop(0, 'rgba(255,255,255,.07)'); sh.addColorStop(.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, F.dunkel ? 'rgba(0,0,0,.55)' : 'rgba(10,30,60,.3)'); ctx.fillStyle = sh; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
      ctx.restore(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.lineWidth = 1.5; ctx.strokeStyle = F.limb; ctx.stroke();
    }
    function umkehr(px, py) {
      const R = radius(), x = (px - st.w / 2) / R, y = (st.h / 2 - py) / R, rho = Math.hypot(x, y); if (rho > 1) return null; if (rho < 1e-9) return [st.lon, st.lat];
      const c = Math.asin(rho), p0 = Math.sin(st.lat * RAD), c0 = Math.cos(st.lat * RAD), la = Math.asin(Math.cos(c) * p0 + y * Math.sin(c) * c0 / rho), lo = st.lon * RAD + Math.atan2(x * Math.sin(c), rho * c0 * Math.cos(c) - y * p0 * Math.sin(c));
      return [((lo / RAD + 540) % 360) - 180, la / RAD];
    }
    function treffer(px, py) {
      const g = umkehr(px, py); if (!g) return null; for (const n of L) if (n.R.some(r => imPolygon(r, g[0], g[1]))) return n;
      const R = radius(), p0 = Math.sin(st.lat * RAD), c0 = Math.cos(st.lat * RAD); let b = null, bd = 1e9;
      for (const n of L) { if (n.ext > 9 || !(n.iso2 && heatBy.has(n.iso2))) continue; const dl = (n.lon - st.lon) * RAD, sl = Math.sin(n.lat * RAD), cl = Math.cos(n.lat * RAD); if (p0 * sl + c0 * cl * Math.cos(dl) <= 0) continue; const d = Math.hypot(st.w / 2 + R * cl * Math.sin(dl) - px, st.h / 2 - R * (c0 * sl - p0 * cl * Math.cos(dl)) - py); if (d < bd) { bd = d; b = n; } }
      return b && bd <= 18 ? b : null;
    }
    const setze = (lo, la, z) => { st.lon = ((lo + 540) % 360) - 180; st.lat = gr(-86, la, 86); st.zoom = gr(.8, z, 14); st.dirty = true; };
    function flug(lo, la, z, dauer = 700) { if (reduziert) { setze(lo, la, z); return; } st.flug = { t0: performance.now(), dauer, lo0: st.lon, la0: st.lat, z0: st.zoom, dlo: ((lo - st.lon + 540) % 360) - 180, dla: la - st.lat, z1: z }; st.v.x = st.v.y = 0; st.dirty = true; }
    const stopAuto = () => { if (st.auto) { st.auto = false; const b = stage.querySelector('[data-glx="auto"]'); if (b) b.setAttribute('aria-pressed', 'false'); } };
    const legende = k => wrap && [...wrap.querySelectorAll('.viz-world-legend-item')].find(i => i.dataset.countryKey === k);
    function info_(n) { info.textContent = n ? zeile(n) : ''; info.classList.toggle('an', !!n); }
    function waehle(n, ausLegende) {
      const k = n && n.iso2; st.sel = k || null; info_(n); st.dirty = true;
      if (n) { stopAuto(); flug(n.lon, gr(-65, n.lat, 70), Math.max(st.zoom, Math.min(gr(1.3, 55 / Math.max(n.ext, 1), 6), 3))); }
      if (!ausLegende && k && heatBy.has(k)) { const it = legende(k); if (it) it.click(); }      // gleiche Sperre wie ein Klick in der Legende
    }
    const imGlobus = () => stage.classList.contains('glb');

    /* ---- 2D: Zoom und Verschieben über viewBox ---- */
    const base = { x: 0, y: 0, w: KW, h: KH }; let vw = { ...base };
    const anwenden = () => { if (svg) svg.setAttribute('viewBox', `${vw.x} ${vw.y} ${vw.w} ${vw.h}`); };
    const klemme = () => { vw.x = Math.min(Math.max(vw.x, base.x), base.x + base.w - vw.w); vw.y = Math.min(Math.max(vw.y, base.y), base.y + base.h - vw.h); };
    const zoom2 = (cx, cy, f) => {
      if (!svg) return; const r = svg.getBoundingClientRect(), sc = Math.min(r.width / vw.w, r.height / vw.h), ox = (r.width - vw.w * sc) / 2, oy = (r.height - vw.h * sc) / 2;
      const sx = vw.x + (cx - r.left - ox) / sc, sy = vw.y + (cy - r.top - oy) / sc, nw = gr(base.w * .06, vw.w * f, base.w), q = nw / vw.w;
      vw = { x: sx - (sx - vw.x) * q, y: sy - (sy - vw.y) * q, w: nw, h: vw.h * q }; klemme(); anwenden();
    };
    const pan2 = (dx, dy) => { if (!svg) return; const r = svg.getBoundingClientRect(), sc = Math.min(r.width / vw.w, r.height / vw.h); vw.x -= dx / sc; vw.y -= dy / sc; klemme(); anwenden(); };

    /* ---- Zeiger (Aufnahmephase an der Bühne: damit der Zoom aus world-map.js nicht dazwischenfunkt) ---- */
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const aufGlobus = e => imGlobus() && e.target === cv;
    const auf2d = e => !imGlobus() && !e.target.closest('.glx-ctl') && !!svg && (e.target === svg || svg.contains(e.target) || e.target === stage);
    const rot = (dx, dy) => { const R = radius(); st.lon = ((st.lon - dx / R / RAD + 540) % 360) - 180; st.lat = gr(-86, st.lat + dy / R / RAD, 86); st.dirty = true; };
    const p2 = { pt: new Map(), moved: false, pinch: 0, schluck: false };
    stage.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (aufGlobus(e)) {
        e.stopImmediatePropagation(); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        const [x, y] = pos(e); st.pt.set(e.pointerId, { x, y, x0: x, y0: y, t0: performance.now() }); st.flug = null; st.v.x = st.v.y = 0; st.rot = true; if (st.pt.size === 1) st.moved = false;
        if (st.pt.size === 2) { const [a, b] = [...st.pt.values()]; st.pinch = Math.hypot(a.x - b.x, a.y - b.y); st.moved = true; } stopAuto(); stage.classList.add('is-grab');
      } else if (auf2d(e)) {
        p2.pt.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); if (p2.pt.size === 1) { p2.moved = false; p2.schluck = false; }
        if (p2.pt.size === 2) { const [a, b] = [...p2.pt.values()]; p2.pinch = Math.hypot(a.x - b.x, a.y - b.y); p2.moved = true; p2.schluck = true; }
      }
    }, true);
    stage.addEventListener('pointermove', e => {
      if (imGlobus()) {
        if (st.pt.has(e.pointerId) || e.target === cv) e.stopImmediatePropagation(); const [x, y] = pos(e), p = st.pt.get(e.pointerId);
        if (!p) { if (e.pointerType === 'mouse' && e.target === cv && !st.rot) { const n = treffer(x, y), k = n && n.iso2 && heatBy.has(n.iso2) ? n.iso2 : null; if (k !== st.hover) { st.hover = k; cv.style.cursor = k ? 'pointer' : 'grab'; if (k) info_(n); else info_(st.sel ? nachIso2.get(st.sel) : null); st.dirty = true; } } return; }
        const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
        if (st.pt.size >= 2) { const [a, b] = [...st.pt.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (st.pinch > 0) st.zoom = gr(.8, st.zoom * d / st.pinch, 14); st.pinch = d; if (e.isPrimary) rot(dx / 2, dy / 2); st.dirty = true; return; }
        if (!st.moved && Math.hypot(x - p.x0, y - p.y0) > 6) st.moved = true;
        if (st.moved) { rot(dx, dy); const t = performance.now(), dt = Math.max(8, t - (st.tl || t - 16)); st.tl = t; st.v.x = .8 * st.v.x + .2 * (-dx / radius() / RAD / dt); st.v.y = .8 * st.v.y + .2 * (dy / radius() / RAD / dt); cv.style.cursor = 'grabbing'; }
      } else {
        const p = p2.pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
        if (p2.pt.size >= 2) { const [a, b] = [...p2.pt.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (p2.pinch > 0 && d > 0) zoom2((a.x + b.x) / 2, (a.y + b.y) / 2, p2.pinch / d); p2.pinch = d; e.stopImmediatePropagation(); return; }
        if (!p2.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) { p2.moved = true; stage.classList.add('is-panning'); }
        if (p2.moved) { pan2(dx, dy); e.stopImmediatePropagation(); }
      }
    }, true);
    const ende = e => {
      if (imGlobus()) {
        const p = st.pt.get(e.pointerId); if (!p) return; e.stopImmediatePropagation(); st.pt.delete(e.pointerId); try { cv.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        if (st.pt.size < 2) st.pinch = 0;
        if (e.type === 'pointerup' && !st.moved && st.pt.size === 0 && performance.now() - p.t0 < 700) { const n = treffer(p.x, p.y); if (n && n.iso2 && heatBy.has(n.iso2)) waehle(n, false); else { st.sel = null; info_(null); st.dirty = true; const gesperrt = wrap && wrap.querySelector('.viz-world-legend-item.viz-legend-active'); if (gesperrt) gesperrt.click(); } }
        else if (st.pt.size === 0 && st.moved && performance.now() - (st.tl || 0) > 90) st.v.x = st.v.y = 0;
        if (st.pt.size === 0) { st.rot = false; cv.style.cursor = 'grab'; st.tl = 0; stage.classList.remove('is-grab'); } st.dirty = true;
      } else {
        if (!p2.pt.has(e.pointerId)) return; p2.pt.delete(e.pointerId); if (p2.pt.size < 2) p2.pinch = 0; if (p2.pt.size === 0) { stage.classList.remove('is-panning'); }
      }
    };
    stage.addEventListener('pointerup', ende, true); stage.addEventListener('pointercancel', ende, true);
    stage.addEventListener('click', e => { if (!imGlobus() && p2.moved) { e.stopImmediatePropagation(); e.preventDefault(); p2.moved = false; } }, true);      // Ziehen soll kein Land sperren
    stage.addEventListener('wheel', e => {
      if (aufGlobus(e)) { e.preventDefault(); e.stopImmediatePropagation(); const f = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1; st.flug = null; stopAuto(); st.zoom = gr(.8, st.zoom * Math.exp(-e.deltaY * f * (e.ctrlKey ? .01 : .0016)), 14); st.dirty = true; }
      else if (auf2d(e)) { e.preventDefault(); e.stopImmediatePropagation(); zoom2(e.clientX, e.clientY, e.deltaY > 0 ? 1.18 : 1 / 1.18); }
    }, { passive: false, capture: true });
    stage.addEventListener('dblclick', e => { if (aufGlobus(e)) e.stopImmediatePropagation(); else if (auf2d(e)) { e.preventDefault(); e.stopImmediatePropagation(); zoom2(e.clientX, e.clientY, .5); } }, true);
    cv.addEventListener('keydown', e => {
      const k = e.key, s = 8 / st.zoom; let ok = true; stopAuto(); st.flug = null;
      if (k === 'ArrowLeft') st.lon = ((st.lon - s + 540) % 360) - 180; else if (k === 'ArrowRight') st.lon = ((st.lon + s + 540) % 360) - 180; else if (k === 'ArrowUp') st.lat = gr(-86, st.lat + s, 86); else if (k === 'ArrowDown') st.lat = gr(-86, st.lat - s, 86);
      else if (k === '+' || k === '=') st.zoom = gr(.8, st.zoom * 1.25, 14); else if (k === '-' || k === '_') st.zoom = gr(.8, st.zoom / 1.25, 14);
      else if (k === 'Enter' || k === ' ') { const n = treffer(st.w / 2, st.h / 2); if (n && n.iso2 && heatBy.has(n.iso2)) waehle(n, false); } else ok = false;
      if (ok) { e.preventDefault(); st.dirty = true; }
    });
    /* 2D: Land überfahren oder anfassen zeigt Name und Zahl */
    if (svg) svg.addEventListener('pointerover', e => { if (imGlobus()) return; const p = e.target.closest && e.target.closest('path.viz-world-country'); if (!p) return; const k = p.getAttribute('data-country-key'), n = k && nachIso2.get(k); info_(n && heatBy.has(k) ? n : null); });
    if (svg) svg.addEventListener('pointerleave', () => { if (!imGlobus()) info_(null); });
    /* Knöpfe und Legende */
    stage.addEventListener('click', e => {
      const b = e.target.closest('[data-glx]'); if (!b || !stage.contains(b)) return; const x = b.dataset.glx;
      if (x === 'modus') { const g = !imGlobus(); stage.classList.toggle('glb', g); stage.classList.toggle('glb-2d', !g); b.textContent = g ? '2D' : '3D'; b.title = b.ariaLabel = g ? GLX.TEXT.modus3 : GLX.TEXT.modus2; merke(g ? 'globe' : '2d'); st.dirty = true; info_(null); if (g) groesse(); return; }
      if (x === 'auto') { st.auto = !st.auto; b.setAttribute('aria-pressed', String(st.auto)); st.dirty = true; return; }
      if (!imGlobus()) { const r = svg.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; if (x === 'plus') zoom2(cx, cy, 1 / GLX.SCHRITT); else if (x === 'minus') zoom2(cx, cy, GLX.SCHRITT); else if (x === 'heim') { vw = { ...base }; anwenden(); info_(null); } return; }
      stopAuto();
      if (x === 'plus') flug(st.lon, st.lat, st.zoom * GLX.SCHRITT, 350); else if (x === 'minus') flug(st.lon, st.lat, st.zoom / GLX.SCHRITT, 350);
      else if (x === 'heim') { flug(GLX.STANDARD.lon, GLX.STANDARD.lat, GLX.STANDARD.zoom); st.sel = null; info_(null); }
    });
    if (wrap) wrap.querySelectorAll('.viz-world-legend-item[data-country-key]').forEach(it => {
      const k = it.dataset.countryKey, n = nachIso2.get(k);
      it.addEventListener('mouseenter', () => { st.hl = k; st.dirty = true; });
      it.addEventListener('mouseleave', () => { st.hl = null; st.dirty = true; });
      it.addEventListener('click', () => { if (!imGlobus() || !n) return; st.sel = k; info_(n); stopAuto(); flug(n.lon, gr(-65, n.lat, 70), Math.max(st.zoom, Math.min(gr(1.3, 55 / Math.max(n.ext, 1), 6), 3))); st.dirty = true; });
    });
    /* Zeichenschleife */
    let last = performance.now();
    function schritt(t) {
      if (!stage.isConnected) { mo.disconnect(); if (ro) ro.disconnect(); if (mq && mq.removeEventListener) mq.removeEventListener('change', faerbe); return; }
      const dt = Math.min(64, t - last); last = t;
      if (imGlobus()) {
        if (st.flug) { const f = st.flug, u = Math.min(1, (t - f.t0) / f.dauer), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; st.lon = ((f.lo0 + f.dlo * e + 540) % 360) - 180; st.lat = gr(-86, f.la0 + f.dla * e, 86); st.zoom = f.z0 * Math.pow(f.z1 / f.z0, e); if (u >= 1) st.flug = null; st.dirty = true; }
        else if (!st.rot && (Math.abs(st.v.x) > 2e-5 || Math.abs(st.v.y) > 2e-5)) { st.lon = ((st.lon + st.v.x * dt + 540) % 360) - 180; st.lat = gr(-86, st.lat + st.v.y * dt, 86); const f = Math.pow(.0016, dt / 1000 * .9); st.v.x *= f; st.v.y *= f; st.dirty = true; }
        else if (st.auto && !st.rot && !document.hidden) { st.lon = ((st.lon + GLX.TEMPO * dt + 540) % 360) - 180; st.dirty = true; }
        if (st.dirty) { st.dirty = false; zeichne(); }
      }
      requestAnimationFrame(schritt);
    }
    faerbe(); requestAnimationFrame(schritt);
  }
})();
