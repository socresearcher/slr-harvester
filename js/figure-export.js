/**
 * SLR Harvester Web — export of the charts for papers and slides.
 *
 * Opens a dialog with a live preview instead of writing a fixed picture:
 * background (transparent, white, dark, own colour), text colour and size,
 * title, number of rows, PNG width. The result is an SVG that can be edited in
 * PowerPoint, Word or Inkscape, a PNG made from the same SVG, or an image on
 * the clipboard. The drawing is cropped to its content, and interface colours
 * are replaced by neutral paper colours; data colours stay as they are.
 *
 * Attaches to the buttons #viz-export-btn and #network-download-btn.
 * Global: window.SLRExportKit
 */
(function () {
  'use strict';
  if (window.__slrFigureExport) return; window.__slrFigureExport = true;

  const FONT = 'Arial, Helvetica, sans-serif', LS = 'slr-export-opt';
  const STD = { bg: 'white', ink: 'dark', size: 'normal', title: false, rows: 25, custom: '#ffffff', breite: 2400 };
  const lade = () => { try { return Object.assign({}, STD, JSON.parse(localStorage.getItem(LS) || '{}')); } catch (_) { return Object.assign({}, STD); } };
  const merke = o => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (_) { /* ignore */ } };

  const SCHEMA = {
    dark: { ink: '#1b1f24', muted: '#586370', track: '#e6eaee', line: '#b7c0c9', neutral: '#aab3bc', box: '#ffffff' },
    light: { ink: '#f2f5f8', muted: '#aeb8c3', track: '#2c333b', line: '#4a545f', neutral: '#6c7782', box: '#1a1f26' }
  };
  const BG = { white: '#ffffff', dark: '#10141a' };

  const mctx = document.createElement('canvas').getContext('2d');
  const hex = c => { try { mctx.fillStyle = '#000'; mctx.fillStyle = String(c); return mctx.fillStyle; } catch (_) { return null; } };
  const lum = c => { const h = hex(c) || '#000000'; let r, g, b; if (h[0] === '#') { r = parseInt(h.slice(1, 3), 16); g = parseInt(h.slice(3, 5), 16); b = parseInt(h.slice(5, 7), 16); } else { const m = h.match(/[\d.]+/g) || [0, 0, 0]; [r, g, b] = m.map(Number); } return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
  const gv = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const z = n => Math.round((Number(n) || 0) * 100) / 100;

  function Farben(T) {
    const tok = n => hex(gv(n)) || '';
    const karte = new Map();
    const setze = (n, w) => { const h = tok(n); if (h) karte.set(h, w); };
    setze('--surface-3', T.neutral); setze('--surface-2', T.track); setze('--border', T.line); setze('--text-faint', T.neutral); setze('--text-muted', T.muted);
    setze('--text', T.ink); setze('--surface', T.bgc || 'none'); setze('--bg', T.bgc || 'none');
    const faint = tok('--text-faint'), muted = tok('--text-muted');
    return {
      f(c) {
        if (c == null || c === '' || c === 'none') return 'none';
        let s = String(c).trim();
        s = s.replace(/var\(\s*([^,)]+)(?:,\s*([^)]*))?\s*\)/g, (_, k, fb) => gv(k.trim()) || fb || '#888');
        if (s.startsWith('url(')) return 'none';
        const h = hex(s); if (!h) return '#888888';
        return karte.has(h) ? karte.get(h) : s;
      },
      text(c) { const h = hex(String(c || '')); return h && (h === muted || h === faint) ? T.muted : T.ink; }
    };
  }

  function Zeichner() {
    const teile = []; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y, w, h) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); };
    const Zr = {
      teile,
      mess(t, size, gew) { mctx.font = `${gew || 400} ${size}px ${FONT}`; return mctx.measureText(String(t)).width; },
      wrap(t, maxW, size, gew) {
        const w = String(t).trim().split(/\s+/).filter(Boolean), L = []; let cur = '';
        for (const x of w) { const probe = cur ? cur + ' ' + x : x; if (!cur || Zr.mess(probe, size, gew) <= maxW) cur = probe; else { L.push(cur); cur = x; } }
        if (cur) L.push(cur); return L;
      },
      text(x, y, t, o = {}) {
        const s = String(t == null ? '' : t); if (!s.trim()) return 0;
        const size = o.size || 12, gew = o.weight || 400, w = Zr.mess(s, size, gew) + (o.spacing ? o.spacing * s.length : 0), anker = o.anchor || 'start';
        const bx = anker === 'middle' ? x - w / 2 : anker === 'end' ? x - w : x;
        grow(bx, y - size * 0.8, w, size * 1.05);
        teile.push(`<text x="${z(x)}" y="${z(y)}" font-family="${FONT}" font-size="${z(size)}" font-weight="${gew}" fill="${o.fill || '#000'}" text-anchor="${anker}"${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}${o.opacity ? ` fill-opacity="${o.opacity}"` : ''}>${esc(s)}</text>`);
        return w;
      },
      drehText(cx, cy, t, o = {}) {
        const size = o.size || 12, gew = o.weight || 400, w = Zr.mess(t, size, gew);
        grow(cx - size * 0.9, cy - w / 2, size * 1.2, w);
        teile.push(`<text transform="translate(${z(cx + size * 0.35)},${z(cy)}) rotate(-90)" font-family="${FONT}" font-size="${z(size)}" font-weight="${gew}" fill="${o.fill || '#000'}" text-anchor="middle">${esc(t)}</text>`);
      },
      rect(x, y, w, h, o = {}) {
        if (!(w > 0 && h > 0)) return;
        const sw = o.stroke && o.stroke !== 'none' ? (o.sw || 1) : 0; grow(x - sw / 2, y - sw / 2, w + sw, h + sw);
        teile.push(`<rect x="${z(x)}" y="${z(y)}" width="${z(w)}" height="${z(h)}"${o.rx ? ` rx="${z(o.rx)}"` : ''} fill="${o.fill || 'none'}"${o.fillOpacity != null ? ` fill-opacity="${o.fillOpacity}"` : ''}${sw ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1}"` : ''}${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`);
      },
      line(xa, ya, xb, yb, o = {}) {
        const sw = o.sw || 1; grow(Math.min(xa, xb) - sw / 2, Math.min(ya, yb) - sw / 2, Math.abs(xb - xa) + sw, Math.abs(yb - ya) + sw);
        teile.push(`<line x1="${z(xa)}" y1="${z(ya)}" x2="${z(xb)}" y2="${z(yb)}" stroke="${o.stroke || '#000'}" stroke-width="${sw}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`);
      },
      pfeil(xa, ya, xb, yb, o = {}) {
        Zr.line(xa, ya, xb, yb, o);
        const a = Math.atan2(yb - ya, xb - xa), s = o.kopf || 6, bx = xb - Math.cos(a) * s, by = yb - Math.sin(a) * s, px = -Math.sin(a) * s * 0.5, py = Math.cos(a) * s * 0.5;
        const d = `M${z(xb)} ${z(yb)}L${z(bx + px)} ${z(by + py)}L${z(bx - px)} ${z(by - py)}Z`;
        grow(Math.min(xb, bx + px, bx - px), Math.min(yb, by + py, by - py), s, s);
        teile.push(`<path d="${d}" fill="${o.stroke || '#000'}"/>`);
      },
      roh(xml, x, y, w, h) { grow(x, y, w, h); teile.push(xml); },
      leer() { return x1 < x0; },
      fertig(bgc, rand) {
        if (Zr.leer()) { x0 = 0; y0 = 0; x1 = 10; y1 = 10; }
        const m = rand == null ? 8 : rand, vx = x0 - m, vy = y0 - m, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
        const kopf = `<svg xmlns="http://www.w3.org/2000/svg" width="${z(w)}" height="${z(h)}" viewBox="${z(vx)} ${z(vy)} ${z(w)} ${z(h)}">`;
        return { svg: kopf + (bgc ? `<rect x="${z(vx)}" y="${z(vy)}" width="${z(w)}" height="${z(h)}" fill="${bgc}"/>` : '') + teile.join('') + '</svg>', w, h };
      }
    };
    return Zr;
  }

  const txt = (el, sel) => { const e = sel ? el.querySelector(sel) : el; return e ? (e.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  const bgFarbe = e => getComputedStyle(e).backgroundColor;

  function legende(Zr, F, T, f, items, x, y, o = {}) {
    const size = 12 * f, zeile = 20 * f, dot = 10 * f; let maxN = 0, maxL = 0, maxP = 0;
    for (const it of items) { maxL = Math.max(maxL, Zr.mess(it.name, size)); maxN = Math.max(maxN, Zr.mess(it.zahl || '', size, 700)); maxP = Math.max(maxP, Zr.mess(it.pct || '', size)); }
    maxL = Math.min(maxL, o.maxLabel || 260 * f);
    let yy = y;
    for (const it of items) {
      Zr.rect(x, yy - dot * 0.85, dot, dot, { fill: it.farbe, rx: 2 * f });
      let name = it.name; while (name.length > 3 && Zr.mess(name, size) > maxL) name = name.slice(0, -2);
      if (name !== it.name) name = name.replace(/\s+$/, '') + '…';
      Zr.text(x + dot + 6 * f, yy, name, { size, fill: T.ink });
      let cx = x + dot + 6 * f + maxL + 14 * f + maxN;
      if (it.zahl) Zr.text(cx, yy, it.zahl, { size, weight: 700, fill: T.ink, anchor: 'end' });
      if (it.pct) { cx += 10 * f + maxP; Zr.text(cx, yy, it.pct, { size, fill: T.muted, anchor: 'end' }); }
      yy += zeile;
    }
    return { h: yy - y, w: dot + 6 * f + maxL + 14 * f + maxN + (maxP ? 10 * f + maxP : 0) };
  }

  function ring(Zr, el, T, F, f) {
    const svg = el.querySelector('svg.viz-doughnut-svg'); if (!svg) return false;
    const s = 0.8, ox = 0, oy = 0, vb = (svg.getAttribute('viewBox') || '0 0 340 340').split(/\s+/).map(Number), cx = vb[2] / 2, cy = vb[3] / 2;
    const r0 = +svg.querySelector('circle').getAttribute('r') || 130, sw0 = +svg.querySelector('circle').getAttribute('stroke-width') || 58;
    const aussen = (r0 + sw0 / 2) * s, mid = { x: ox + cx * s, y: oy + cy * s };
    let xml = `<g transform="translate(${z(ox)},${z(oy)}) scale(${s})">`;
    svg.querySelectorAll('circle').forEach((c, i) => {
      const dash = c.getAttribute('stroke-dasharray'), off = c.getAttribute('stroke-dashoffset'), tr = c.getAttribute('transform'), col = F.f(c.getAttribute('stroke'));
      xml += `<circle cx="${c.getAttribute('cx')}" cy="${c.getAttribute('cy')}" r="${c.getAttribute('r')}" fill="none" stroke="${i === 0 ? T.track : col}" stroke-width="${c.getAttribute('stroke-width')}"${dash ? ` stroke-dasharray="${dash}"` : ''}${off ? ` stroke-dashoffset="${off}"` : ''}${tr ? ` transform="${tr}"` : ''}/>`;
    });
    Zr.roh(xml + '</g>', mid.x - aussen, mid.y - aussen, aussen * 2, aussen * 2);
    const num = svg.querySelector('.viz-doughnut-num'), sub = svg.querySelector('.viz-doughnut-sub');
    if (num) Zr.text(mid.x, mid.y + 4 * f, txt(num), { size: 34 * f, weight: 700, fill: T.ink, anchor: 'middle' });
    if (sub) Zr.text(mid.x, mid.y + 26 * f, txt(sub).toUpperCase(), { size: 11 * f, fill: T.muted, anchor: 'middle', spacing: 1 });
    const items = [...el.querySelectorAll('.viz-legend-item')].map(it => ({ farbe: F.f(bgFarbe(it.querySelector('.viz-legend-dot'))), name: txt(it, '.viz-legend-label'), zahl: txt(it, '.viz-legend-count'), pct: txt(it, '.viz-bar-pct') }));
    const lx = mid.x + aussen + 32 * f, hoch = items.length * 20 * f, ly = mid.y - hoch / 2 + 14 * f;
    legende(Zr, F, T, f, items, lx, Math.max(ly, mid.y - aussen + 12 * f), { maxLabel: 240 * f });
    return true;
  }

  function balken(Zr, el, T, F, f, o) {
    const rows = [...el.querySelectorAll('.viz-bar-row')]; if (!rows.length) return false;
    const zeigen = o.rows > 0 ? rows.slice(0, o.rows) : rows, size = 12 * f, zh = 26 * f, bh = 14 * f;
    const daten = zeigen.map(r => {
      const rang = r.querySelector('.viz-rank'), lab = r.querySelector('.viz-bar-label'), fill = r.querySelector('.viz-bar-fill');
      const name = lab ? [...lab.childNodes].filter(n => !(n.nodeType === 1 && n.classList.contains('viz-rank'))).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim() : '';
      return { rang: rang ? txt(rang) : '', name, pct: parseFloat(fill && fill.style.width) || 0, farbe: fill ? F.f(bgFarbe(fill)) : T.neutral, zahl: txt(r, '.viz-bar-count') };
    });
    const hatRang = daten.some(d => d.rang), rangB = hatRang ? Math.max(...daten.map(d => Zr.mess(d.rang, size, 700))) + 8 * f : 0;
    const labB = Math.min(300 * f, Math.max(...daten.map(d => Zr.mess(d.name, size)))), barB = 300 * f;
    daten.forEach((d, i) => {
      const y = i * zh, base = y + bh * 0.9;
      if (d.rang) Zr.text(rangB - 8 * f, base, d.rang, { size, weight: 700, fill: T.muted, anchor: 'end' });
      let name = d.name; while (name.length > 3 && Zr.mess(name, size) > labB) name = name.slice(0, -2);
      if (name !== d.name) name = name.replace(/\s+$/, '') + '…';
      Zr.text(rangB, base, name, { size, fill: T.ink });
      const bx = rangB + labB + 12 * f;
      Zr.rect(bx, y, barB, bh, { fill: T.track, rx: 2 * f });
      if (d.pct > 0) Zr.rect(bx, y, Math.max(2, barB * d.pct / 100), bh, { fill: d.farbe, rx: 2 * f });
      Zr.text(bx + barB + 8 * f, base, d.zahl, { size, weight: 700, fill: T.ink });
    });
    if (zeigen.length < rows.length) Zr.text(rangB, zeigen.length * zh + 12 * f, `… and ${rows.length - zeigen.length} more`, { size: 11 * f, fill: T.muted });
    return true;
  }

  function jahre(Zr, el, T, F, f) {
    const wraps = [...el.querySelectorAll('.viz-col-bar-wrap')], labels = [...el.querySelectorAll('.viz-col-label')], counts = [...el.querySelectorAll('.viz-col-count')];
    if (!wraps.length) return false;
    const n = wraps.length, plotB = Math.max(320 * f, Math.min(n * 40 * f, 760 * f)), cw = plotB / n, plotH = 230 * f, size = 11 * f;
    const grid = [...el.querySelectorAll('.viz-year-grid-line')].map(l => ({ pct: parseFloat(l.style.bottom) || 0, t: txt(l, '.viz-year-grid-label') }));
    const ax = Math.max(0, ...grid.map(g => Zr.mess(g.t, size))) + 10 * f;
    grid.forEach(g => { const y = plotH - plotH * g.pct / 100; Zr.line(ax, y, ax + plotB, y, { stroke: g.pct === 0 ? T.line : T.track, sw: 1 }); Zr.text(ax - 6 * f, y + size * 0.35, g.t, { size, fill: T.muted, anchor: 'end' }); });
    const bw = Math.min(cw * 0.74, 36 * f), step = Math.max(1, Math.ceil((Zr.mess('2020', size) + 8 * f) / cw));
    wraps.forEach((w, i) => {
      const b = w.querySelector('.viz-col-bar'), h = plotH * (parseFloat(b && b.style.height) || 0) / 100, bx = ax + i * cw + (cw - bw) / 2, top = plotH - h;
      const segs = b ? [...b.querySelectorAll('.viz-col-seg')] : [], tot = segs.reduce((s, sg) => s + (parseFloat(sg.style.flex) || 1), 0) || 1; let sy = top;
      segs.forEach(sg => { const fl = parseFloat(sg.style.flex) || 1, sh = h * fl / tot; Zr.rect(bx, sy, bw, sh + 0.4, { fill: F.f(bgFarbe(sg)) }); sy += sh; });
      if (counts[i] && h > 0 && cw >= 22 * f) Zr.text(bx + bw / 2, top - 4 * f, txt(counts[i]), { size: 10 * f, weight: 700, fill: T.ink, anchor: 'middle' });
      if (labels[i] && i % step === 0) Zr.text(ax + i * cw + cw / 2, plotH + 16 * f, txt(labels[i]), { size, fill: T.muted, anchor: 'middle' });
    });
    const items = [...el.querySelectorAll('.viz-year-legend-item')].map(it => ({ farbe: F.f(bgFarbe(it.querySelector('.viz-legend-dot'))), name: txt(it, '.viz-legend-label') }));
    let lx = ax, ly = plotH + 44 * f; const ls = 11 * f;
    for (const it of items) {
      const w = 10 * f + 6 * f + Zr.mess(it.name, ls) + 18 * f; if (lx > ax && lx + w > ax + plotB) { lx = ax; ly += 18 * f; }
      Zr.rect(lx, ly - 9 * f, 10 * f, 10 * f, { fill: it.farbe, rx: 2 * f }); Zr.text(lx + 16 * f, ly, it.name, { size: ls, fill: T.ink }); lx += w;
    }
    return true;
  }

  function karte(Zr, el, T, F, f, dunkelAuf) {
    const svg = el.querySelector('svg.viz-world-svg'); if (!svg) return false;
    const bv = (svg.getAttribute('data-vb0') || '22 0 956 520').split(' ').map(Number), MB = 720, vb = bv.join(' '), MH = MB * bv[3] / bv[2], laender = [...svg.querySelectorAll('path.viz-world-country, path[data-country-key]')];
    const hist = new Map(); laender.forEach(p => { const k = hex(p.getAttribute('fill') || ''); hist.set(k, (hist.get(k) || 0) + 1); });
    const leer = [...hist.entries()].sort((a, b) => b[1] - a[1])[0];
    const sw = [...el.querySelectorAll('.viz-world-scale-swatch')].map(s => bgFarbe(s)), lumS = sw.map(lum);
    const ordnen = list => list.slice().sort((a, b) => dunkelAuf ? lum(a) - lum(b) : lum(b) - lum(a));
    const rampe = sw.length > 1 ? ordnen(sw) : null;
    const mix = (a, b, t) => { const pa = (hex(a).match(/[0-9a-f]{2}/gi) || []).map(x => parseInt(x, 16)), pb = (hex(b).match(/[0-9a-f]{2}/gi) || []).map(x => parseInt(x, 16)); return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
    const ramp = t => { if (!rampe) return null; const p = Math.max(0, Math.min(1, t)) * (rampe.length - 1), i = Math.min(rampe.length - 2, Math.floor(p)); return mix(rampe[i], rampe[i + 1], p - i); };
    const l0 = lumS[0], l1 = lumS[lumS.length - 1];
    const neu = c => { if (!rampe || l0 === l1) return F.f(c); const t = (lum(c) - l0) / (l1 - l0); return ramp(t); };
    let pfade = '';
    laender.forEach(p => {
      const fill = hex(p.getAttribute('fill') || ''), ist = leer && fill === leer[0];
      pfade += `<path d="${p.getAttribute('d')}" fill="${ist ? T.track : neu(p.getAttribute('fill'))}" stroke="${ist ? T.bgc || T.line : (T.bgc || T.line)}" stroke-width="${ist ? 0.5 : 0.6}"/>`;
    });
    Zr.roh(`<g transform="scale(${z(MB / bv[2])}) translate(${-bv[0]} ${-bv[1]})">${pfade}</g>`, 0, 0, MB, MH);
    let y = MH + 22 * f; const size = 11 * f;
    if (sw.length) {
      const lab = [...el.querySelectorAll('.viz-world-scale-label')].map(e => txt(e)), bw = 20 * f, x = 0;
      Zr.text(x, y, lab[0] || '', { size, fill: T.muted });
      let sx = x + Zr.mess(lab[0] || '', size) + 8 * f;
      const rs = ordnen(sw);
      rs.forEach((c, i) => Zr.rect(sx + i * bw, y - 10 * f, bw, 12 * f, { fill: c }));
      sx += rs.length * bw + 8 * f; Zr.text(sx, y, lab[1] || '', { size, fill: T.muted });
      y += 22 * f;
    }
    const items = [...el.querySelectorAll('.viz-world-legend-item')].map(it => ({ farbe: neu(bgFarbe(it.querySelector('.viz-legend-dot'))), name: txt(it, '.viz-legend-label'), zahl: txt(it, '.viz-legend-count'), pct: txt(it, '.viz-bar-pct') }));
    const top = items.slice(0, 18), spalten = 3, pro = Math.ceil(top.length / spalten);
    let cx = 0; for (let c = 0; c < spalten; c++) { const teil = top.slice(c * pro, (c + 1) * pro); if (teil.length) cx += legende(Zr, F, T, f, teil, cx, y + 6 * f, { maxLabel: 142 * f }).w + 28 * f; }
    if (items.length > top.length) Zr.text(0, y + 6 * f + pro * 20 * f + 4 * f, `… and ${items.length - top.length} more countries`, { size: 11 * f, fill: T.muted });
    return true;
  }

  function netz(Zr, svg, T, F, f) {
    if (!svg) return false;
    const vg = svg.querySelector('.network-viewport'); let bb;
    try { bb = (vg || svg).getBBox(); } catch (_) { return false; }
    if (!(bb.width > 0 && bb.height > 0)) return false;
    const m = 10, clone = svg.cloneNode(true), o = [svg, ...svg.querySelectorAll('*')], c = [clone, ...clone.querySelectorAll('*')];
    const cvg = clone.querySelector('.network-viewport'); if (cvg) cvg.removeAttribute('transform');
    o.forEach((e, i) => {
      const k = c[i]; if (!k || e === svg) return; const tag = e.tagName.toLowerCase(), cs = getComputedStyle(e);
      if (tag === 'title' || tag === 'desc') { k.remove(); return; }
      if (cs.display === 'none' || cs.visibility === 'hidden') { k.setAttribute('display', 'none'); return; }
      if (['circle', 'ellipse', 'rect', 'path', 'line', 'polygon', 'polyline'].includes(tag)) {
        k.setAttribute('fill', F.f(cs.fill)); k.setAttribute('stroke', F.f(cs.stroke)); if (cs.strokeWidth) k.setAttribute('stroke-width', parseFloat(cs.strokeWidth) || 0);
        if (cs.strokeDasharray && cs.strokeDasharray !== 'none') k.setAttribute('stroke-dasharray', cs.strokeDasharray);
        if (+cs.opacity < 1) k.setAttribute('opacity', cs.opacity); if (+cs.fillOpacity < 1) k.setAttribute('fill-opacity', cs.fillOpacity); if (+cs.strokeOpacity < 1) k.setAttribute('stroke-opacity', cs.strokeOpacity);
      } else if (tag === 'text' || tag === 'tspan') {
        k.setAttribute('fill', F.text(cs.fill)); k.setAttribute('stroke', 'none'); k.setAttribute('font-family', FONT); k.setAttribute('font-size', parseFloat(cs.fontSize) * f || 11); k.setAttribute('font-weight', cs.fontWeight);
        if (cs.textAnchor && cs.textAnchor !== 'start') k.setAttribute('text-anchor', cs.textAnchor); if (+cs.opacity < 1) k.setAttribute('opacity', cs.opacity);
      }
      ['class', 'style', 'pointer-events', 'cursor', 'tabindex', 'role', 'aria-label'].forEach(a => k.removeAttribute(a));
    });
    ['class', 'style', 'width', 'height', 'viewBox', 'aria-hidden', 'role'].forEach(a => clone.removeAttribute(a));
    const xml = `<g>${clone.innerHTML}</g>`;
    Zr.roh(xml, bb.x - m, bb.y - m, bb.width + 2 * m, bb.height + 2 * m);
    return true;
  }

  function prisma(Zr, el, T, F, f) {
    const steps = el.querySelector('.prisma-steps'); if (!steps) return false;
    const gross = 12.5 * f, klein = 11 * f, LB = 30 * f, MB = 300 * f, EB = 260 * f, LUECKE = 30 * f, PADY = 8 * f;
    const kids = [...steps.children], quellenZeile = steps.querySelector('.prisma-sources-row');
    const nQ = quellenZeile ? quellenZeile.querySelectorAll('.prisma-box').length : 0, qbB = 128 * f, gapQ = 10 * f, proZ = Math.max(1, Math.floor((MB + 120 * f + gapQ) / (qbB + gapQ))), reiheB = nQ ? Math.min(nQ, proZ) * (qbB + gapQ) - gapQ : 0;
    const mitte = LB + 16 * f + Math.max(MB, reiheB) / 2, MX = mitte - MB / 2, EX = MX + MB + 46 * f;
    const box = (x, y, w, zeilen, o = {}) => {
      const hs = zeilen.map(l => l.size * 1.32), h = hs.reduce((a, b) => a + b, 0) + PADY * 2;
      Zr.rect(x, y, w, h, { fill: T.bgc || 'none', stroke: o.stroke || T.ink, sw: 1.2 * Math.max(1, f * 0.8), dash: o.dash });
      let yy = y + PADY; zeilen.forEach((l, i) => { yy += hs[i]; Zr.text(x + w / 2, yy - l.size * 0.3, l.t, { size: l.size, weight: l.w, fill: l.fill, anchor: 'middle' }); });
      return h;
    };
    const zeilenVon = (w, teile) => { const out = []; for (const t of teile) { for (const ln of Zr.wrap(t.t, w - 16 * f, t.size, t.w)) out.push({ t: ln, w: t.w, size: t.size, fill: t.fill }); } return out; };
    let y = 0; const phasen = [];
    const phase = (name, farbe, y0, y1) => phasen.push({ name, farbe, y0, y1 });
    let yBlockStart = y, quellenUnten = null;
    if (quellenZeile) {
      const qs = [...quellenZeile.querySelectorAll('.prisma-box')].map(b => ({ name: txt(b, '.prisma-box-stage'), n: txt(b, '.prisma-box-n'), meta: txt(b, '.prisma-box-meta') }));
      const qb = qbB, gap = gapQ, proZeile = proZ; let maxBottom = y; const mitten = [];
      for (let r = 0; r * proZeile < qs.length; r++) {
        const teil = qs.slice(r * proZeile, (r + 1) * proZeile), gesamt = teil.length * qb + (teil.length - 1) * gap; let x = mitte - gesamt / 2, hMax = 0;
        const hs = teil.map(q => { const l = zeilenVon(qb, [{ t: q.name, size: klein, w: 700, fill: T.ink }, { t: `n = ${q.n}`, size: klein, w: 400, fill: T.ink }, { t: q.meta, size: 10 * f, w: 400, fill: T.muted }]); return { l, h: l.reduce((a, b) => a + b.size * 1.32, 0) + PADY * 2 }; });
        hMax = Math.max(...hs.map(h => h.h));
        teil.forEach((q, i) => { box(x, y, qb, hs[i].l); if (r === Math.ceil(qs.length / proZeile) - 1) mitten.push({ x: x + qb / 2, y: y + hs[i].h }); x += qb + gap; });
        y += hMax + (r < Math.ceil(qs.length / proZeile) - 1 ? gap : 0); maxBottom = y;
      }
      quellenUnten = { mitten, y: maxBottom };
      y = maxBottom + LUECKE;
      const bus = maxBottom + LUECKE / 2;
      mitten.forEach(m => Zr.line(m.x, m.y, m.x, bus, { stroke: T.ink, sw: 1 }));
      if (mitten.length > 1) Zr.line(mitten[0].x, bus, mitten[mitten.length - 1].x, bus, { stroke: T.ink, sw: 1 });
      Zr.pfeil(mitte, bus, mitte, y, { stroke: T.ink, sw: 1 });
    }
    let aktPhase = null, phaseStart = yBlockStart; const farbeVon = e => { const b = e.querySelector('.prisma-pbar-fill'), c = b && /(\d+), (\d+), (\d+)/.exec(getComputedStyle(b).backgroundColor); return c ? '#' + c.slice(1).map(v => (+v).toString(16).padStart(2, '0')).join('') : '#64A8FF'; };
    const hauptBoxen = kids.filter(k => k.classList.contains('prisma-box')), verb = kids.filter(k => k.classList.contains('prisma-step-connector'));
    kids.forEach((k, idx) => {
      if (k.classList.contains('prisma-box')) {
        const stage = txt(k, '.prisma-box-stage'), n = txt(k, '.prisma-box-n'), desc = txt(k, '.prisma-box-desc');
        const l = zeilenVon(MB, [{ t: desc, size: gross, w: 400, fill: T.ink }, { t: `(n = ${n})`, size: gross, w: 700, fill: T.ink }]);
        const h = box(MX, y, MB, l);
        phase(stage, F.f(farbeVon(k)), phaseStart, y + h); phaseStart = y + h + LUECKE;
        y += h;
        const naechst = kids.slice(idx + 1).find(x => x.classList.contains('prisma-box') || x.classList.contains('prisma-step-connector'));
        if (naechst) {
          const hatExcl = naechst.classList.contains('prisma-step-connector'), yy = y + LUECKE;
          Zr.pfeil(mitte, y, mitte, yy, { stroke: T.ink, sw: 1 });
          if (hatExcl) {
            const en = txt(naechst, '.prisma-excl-n'), el1 = txt(naechst, '.prisma-excl-label'), er = txt(naechst, '.prisma-excl-reason');
            const el = zeilenVon(EB, [{ t: el1, size: gross, w: 400, fill: T.ink }, { t: `(n = ${en})`, size: gross, w: 700, fill: T.ink }, { t: er, size: 10 * f, w: 400, fill: T.muted }]);
            const eh = el.reduce((a, b) => a + b.size * 1.32, 0) + PADY * 2, ey = y + LUECKE / 2 - eh / 2;
            Zr.pfeil(mitte, y + LUECKE / 2, EX, y + LUECKE / 2, { stroke: T.ink, sw: 1 });
            box(EX, ey, EB, el, { dash: '4 3' });
            const nach = kids.slice(idx + 2).find(x => x.classList.contains('prisma-box'));
            const abstand = Math.max(LUECKE, (ey + eh) - y + 14 * f);
            y += abstand - LUECKE; Zr.line(mitte, yy, mitte, y + LUECKE, { stroke: T.ink, sw: 1 });
            y += LUECKE;
          } else y = yy;
        }
      }
    });
    phasen.forEach(p => {
      const y0 = p.y0 - 4 * f, h = (p.y1 - p.y0) + 8 * f;
      Zr.rect(0, y0, LB, h, { fill: p.farbe, fillOpacity: 0.22, rx: 3 * f });
      Zr.drehText(LB / 2, y0 + h / 2, p.name.toUpperCase(), { size: 10 * f, weight: 700, fill: T.ink });
    });
    return true;
  }

  function themaVon(opt) {
    const ink = opt.ink === 'light' ? 'light' : 'dark', T = Object.assign({}, SCHEMA[ink]);
    T.bgc = opt.bg === 'transparent' ? null : opt.bg === 'custom' ? opt.custom : (BG[opt.bg] || '#ffffff'); return T;
  }
  function bauen(quelle, opt) {
    const T = themaVon(opt), F = Farben(T), f = opt.size === 'large' ? 1.3 : 1, Zr = Zeichner(), dunkelAuf = T.bgc ? lum(T.bgc) < 0.5 : opt.ink === 'light';
    let ok = false, yOff = 0;
    const kopf = opt.title && quelle.titel ? (() => { Zr.text(0, 0, quelle.titel, { size: 16 * f, weight: 700, fill: T.ink }); return 18 * f; })() : 0;
    const sub = Zeichner(); let sub2 = sub;
    switch (quelle.typ) {
      case 'doughnut': ok = ring(sub2, quelle.el, T, F, f); break;
      case 'bars': case 'authors': ok = balken(sub2, quelle.el, T, F, f, opt); break;
      case 'year': ok = jahre(sub2, quelle.el, T, F, f); break;
      case 'world': ok = karte(sub2, quelle.el, T, F, f, dunkelAuf); break;
      case 'network': ok = netz(sub2, quelle.svg || quelle.el.querySelector('svg.viz-network-svg'), T, F, f); break;
      case 'prisma': ok = prisma(sub2, quelle.el, T, F, f); break;
      default: ok = false;
    }
    if (!ok) return null;
    const inhalt = sub2.fertig(null, 0), m = 8;
    const ox = 0, oy = kopf ? 26 * f : 0, tit = opt.title && quelle.titel;
    const w = Math.max(inhalt.w, tit ? Zr.mess(quelle.titel, 16 * f, 700) : 0), h = inhalt.h + (tit ? oy : 0);
    const vbm = inhalt.svg.match(/viewBox="([-\d. ]+)"/)[1].split(/\s+/).map(Number);
    const innen = inhalt.svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
    const W = w + 2 * m, H = h + 2 * m, bg = T.bgc ? `<rect width="${z(W)}" height="${z(H)}" fill="${T.bgc}"/>` : '';
    const titelSvg = tit ? `<text x="${m}" y="${z(m + 16 * f)}" font-family="${FONT}" font-size="${z(16 * f)}" font-weight="700" fill="${T.ink}">${esc(quelle.titel)}</text>` : '';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${z(W)}" height="${z(H)}" viewBox="0 0 ${z(W)} ${z(H)}">${bg}${titelSvg}<g transform="translate(${z(m - vbm[0] - 0)},${z(m + (tit ? oy : 0) - vbm[1])})">${innen}</g></svg>`;
    return { svg, w: W, h: H };
  }

  const dataUri = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  async function pngVon(erg, breite) {
    const k = Math.max(1, Math.min(breite / erg.w, 6, Math.sqrt(64e6 / (erg.w * erg.h)), 14000 / Math.max(erg.w, erg.h)));
    const img = new Image(); img.decoding = 'sync';
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Image could not be drawn')); img.src = dataUri(erg.svg); });
    const cv = document.createElement('canvas'); cv.width = Math.round(erg.w * k); cv.height = Math.round(erg.h * k);
    const c = cv.getContext('2d'); c.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('PNG export failed')), 'image/png'));
  }
  const iOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const speichern = async (blob, name) => {
    if (iOS && navigator.share && navigator.canShare) {
      try { const f = new File([blob], name, { type: blob.type || 'image/png' }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } }
      catch (er) { if (er && (er.name === 'AbortError' || er.name === 'NotAllowedError')) return; }
    }
    const a = document.createElement('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); setTimeout(() => { a.remove(); URL.revokeObjectURL(u); }, 4000);
  };
  const toast = (t, fehler) => { try { if (window.SLRApp && SLRApp.showToast) SLRApp.showToast(t, !!fehler); } catch (_) { /* ignore */ } };

  function dialog(quelle) {
    const opt = lade(), ueberlagerung = document.createElement('div');
    ueberlagerung.className = 'modal-overlay confirm-dialog-overlay dx-overlay';
    const nurZeilen = quelle.typ === 'bars' || quelle.typ === 'authors';
    ueberlagerung.innerHTML = `<div class="modal dx-modal" role="dialog" aria-modal="true" aria-labelledby="dx-t">
      <div class="modal-header"><h3 id="dx-t">Export chart</h3></div>
      <div class="modal-body">
        <div class="dx-vorschau" id="dx-vorschau" aria-live="polite"></div>
        <p class="dx-info" id="dx-info"></p>
        <div class="dx-raster">
          <label>Background<select class="filter-select" id="dx-bg"><option value="transparent">Transparent</option><option value="white">White</option><option value="dark">Dark</option><option value="custom">Own colour …</option></select></label>
          <label class="dx-eigen" id="dx-eigen-w">Colour<input type="color" id="dx-eigen" value="${esc(opt.custom)}"></label>
          <label>Text<select class="filter-select" id="dx-ink"><option value="dark">Dark text</option><option value="light">Light text</option></select></label>
          <label>Text size<select class="filter-select" id="dx-size"><option value="normal">Normal (paper)</option><option value="large">Large (slides)</option></select></label>
          ${nurZeilen ? `<label>Rows<select class="filter-select" id="dx-rows"><option value="10">Top 10</option><option value="15">Top 15</option><option value="25">Top 25</option><option value="50">Top 50</option><option value="0">All</option></select></label>` : ''}
          <label>PNG width<select class="filter-select" id="dx-breite"><option value="1600">1600 px</option><option value="2400">2400 px</option><option value="3600">3600 px (print)</option></select></label>
          <label class="dx-haken"><input type="checkbox" id="dx-titel"> Title in the image</label>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-secondary" data-dx="zu">Close</button>
        <button type="button" class="btn-secondary" data-dx="kopie">Copy image</button>
        <button type="button" class="btn-secondary" data-dx="svg">Download SVG</button>
        <button type="button" class="btn-primary" data-dx="png">Download PNG</button>
      </div></div>`;
    document.body.appendChild(ueberlagerung);
    const q = s => ueberlagerung.querySelector(s);
    q('#dx-bg').value = opt.bg; q('#dx-ink').value = opt.ink; q('#dx-size').value = opt.size; q('#dx-titel').checked = !!opt.title; q('#dx-breite').value = String(opt.breite);
    if (q('#dx-rows')) q('#dx-rows').value = String(opt.rows);
    const eigenZeigen = () => { q('#dx-eigen-w').style.display = q('#dx-bg').value === 'custom' ? '' : 'none'; };
    let erg = null, timer = 0;
    const lesen = () => { opt.bg = q('#dx-bg').value; opt.custom = q('#dx-eigen').value; opt.ink = q('#dx-ink').value; opt.size = q('#dx-size').value; opt.title = q('#dx-titel').checked; opt.breite = +q('#dx-breite').value; if (q('#dx-rows')) opt.rows = +q('#dx-rows').value; };
    const zeichnen = () => {
      lesen(); merke(opt); eigenZeigen();
      try { erg = bauen(quelle, opt); } catch (e) { erg = null; console.error(e); }
      const v = q('#dx-vorschau');
      if (!erg) { v.innerHTML = '<p class="dx-fehler">This chart has nothing to export yet.</p>'; q('#dx-info').textContent = ''; return; }
      v.classList.toggle('dx-schach', opt.bg === 'transparent'); v.style.background = opt.bg === 'transparent' ? '' : (opt.bg === 'custom' ? opt.custom : BG[opt.bg]);
      v.innerHTML = `<img alt="Preview of the exported chart" src="${dataUri(erg.svg)}">`;
      const k = Math.max(1, Math.min(opt.breite / erg.w, 6));
      q('#dx-info').textContent = `${Math.round(erg.w)} × ${Math.round(erg.h)} pt as SVG, ${Math.round(erg.w * k)} × ${Math.round(erg.h * k)} px as PNG${opt.bg === 'transparent' ? ', transparent background' : ''}. Nothing else is added to the image.`;
    };
    const verzoegert = () => { clearTimeout(timer); timer = setTimeout(zeichnen, 120); };
    ueberlagerung.addEventListener('change', e => {
      if (e.target.id === 'dx-bg') { const b = q('#dx-bg').value; if (b === 'white') q('#dx-ink').value = 'dark'; else if (b === 'dark') q('#dx-ink').value = 'light'; else if (b === 'custom') q('#dx-ink').value = lum(q('#dx-eigen').value) < 0.5 ? 'light' : 'dark'; }
      if (e.target.id === 'dx-eigen' && q('#dx-bg').value === 'custom') q('#dx-ink').value = lum(q('#dx-eigen').value) < 0.5 ? 'light' : 'dark';
      verzoegert();
    });
    const zu = () => { document.removeEventListener('keydown', taste, true); ueberlagerung.remove(); };
    const taste = e => { if (e.key === 'Escape') { e.stopPropagation(); zu(); } };
    document.addEventListener('keydown', taste, true);
    const name = ext => `slr-${String(quelle.titel || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${new Date().toISOString().slice(0, 10)}.${ext}`;
    ueberlagerung.addEventListener('click', async e => {
      if (e.target === ueberlagerung) { zu(); return; }
      const b = e.target.closest('[data-dx]'); if (!b) return; const a = b.dataset.dx;
      if (a === 'zu') { zu(); return; }
      lesen(); if (!erg) return; b.disabled = true;
      try {
        if (a === 'svg') speichern(new Blob([erg.svg], { type: 'image/svg+xml;charset=utf-8' }), name('svg'));
        else if (a === 'png') speichern(await pngVon(erg, opt.breite), name('png'));
        else if (a === 'kopie') {
          const png = await pngVon(erg, opt.breite);
          if (!navigator.clipboard || !window.ClipboardItem) throw new Error('Copying images is not available here; use Download PNG.');
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); toast('Image copied: paste it into your slide or document.');
        }
      } catch (er) { toast('Export failed: ' + (er && er.message || er), true); }
      b.disabled = false;
    });
    eigenZeigen(); zeichnen();
  }

  window.SLRExportKit = { FONT, Zeichner, pngVon, dataUri, speichern, toast, lum, esc, z };

  document.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null; if (!t) return;
    const viz = t.closest('#viz-export-btn');
    if (viz) {
      e.stopImmediatePropagation(); e.preventDefault();
      const sel = document.getElementById('viz-chart-select'), el = document.getElementById('viz-chart'); if (!sel || !el) return;
      const titel = (sel.options[sel.selectedIndex].textContent || 'Chart').split(' — ')[0].trim();
      dialog({ typ: sel.value, el, titel }); return;
    }
    const nw = t.closest('#network-download-btn');
    if (nw) {
      const overlay = nw.closest('.modal-overlay') || document, svg = overlay.querySelector('svg.network-svg, svg[class*="network"]') || overlay.querySelector('svg');
      e.stopImmediatePropagation(); e.preventDefault();
      const titel = (overlay.querySelector('.modal-header h3, h3') || {}).textContent || 'Citation network';
      dialog({ typ: 'network', svg, el: overlay, titel: titel.replace(/\s+/g, ' ').trim().slice(0, 80) });
    }
  }, true);
})();
