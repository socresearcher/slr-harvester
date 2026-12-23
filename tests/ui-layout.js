/**
 * Layout, consistency and accessibility check for the interface.
 *
 * Load tests/workspace.js first and open the synthetic workspace, then:
 *   await load('ui-layout.js');
 *   checkLayout();            // the view on screen at the current window size
 *   await checkAllViews();    // every view, one after the other
 *
 * Reported per view (an empty object means nothing was found):
 *   page       the page scrolls sideways
 *   outside    controls beyond the edge of the window
 *   overlap    two controls cover each other
 *   small      touch targets below 32 px (24 px on wide screens with a mouse)
 *   clipped    button text that does not fit
 *   uneven     controls of different height next to each other in one row
 *   nameless   controls without an accessible name
 *   contrast   text below 4.5:1 (large text 3:1)
 *   tiny       text below 11 px
 *   covered    text on screen with something else lying on top of it
 *   ids        ids used more than once
 */
(function () {
  'use strict';
  const WAIT = ms => new Promise(r => setTimeout(r, ms));
  // The two arrows inside a year field lie in the field on purpose (keyboard: arrow keys)
  const seen = e => !e.closest('.year-steps') && e.checkVisibility && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1 && e.getBoundingClientRect().height > 1;
  const name = e => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.getAttribute('class') || '').split(/\s+/).slice(0, 2).join('.')) + ' "' + (e.textContent || e.value || e.placeholder || '').replace(/\s+/g, ' ').trim().slice(0, 22) + '"';
  const px = v => parseFloat(v) || 0;
  // The part of the element that is not cut off by scrolling containers around it
  function shown(e) {
    let r = e.getBoundingClientRect(), b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
    if (getComputedStyle(e).position === 'fixed') return b;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (/(auto|scroll|hidden|clip)/.test(c.overflowX + c.overflowY)) { const q = p.getBoundingClientRect(); b = { l: Math.max(b.l, q.left), t: Math.max(b.t, q.top), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom) }; }
      if (c.position === 'fixed') break;
    }
    return b;
  }
  const scrollsX = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1; const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = c => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  function behind(e) { const layers = []; for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.backgroundImage !== 'none') return null; const b = rgba(c.backgroundColor); if (b[3] > 0) { layers.push(b); if (b[3] === 1) break; } } let out = [255, 255, 255, 1]; if (!layers.length || layers[layers.length - 1][3] < 1) out = rgba(getComputedStyle(document.body).backgroundColor); for (const l of layers.reverse()) out = over(l, out); return out; }
  function accessibleName(e) {
    if (e.getAttribute('aria-label') || e.title || e.getAttribute('aria-labelledby') || e.placeholder) return true;
    if ((e.textContent || '').trim() && !/^(SELECT|TEXTAREA)$/.test(e.tagName)) return true;
    if (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')) return true;
    return !!e.closest('label') || !!e.querySelector('img[alt]:not([alt=""]),svg title');
  }

  window.checkLayout = function (root) {
    const base = typeof root === 'string' ? document.querySelector(root) : root || document.body, W = document.documentElement.clientWidth, out = {};
    const add = (k, v) => { (out[k] = out[k] || new Set()).add(v); };
    if (document.documentElement.scrollWidth > W + 1) add('page', document.documentElement.scrollWidth + ' > ' + W);
    const controls = [...base.querySelectorAll('button,select,textarea,a[href],summary,[role=button],[role=switch],input:not([type=hidden])')].filter(e => seen(e) && !e.closest('[inert]'));
    const touch = matchMedia('(pointer:coarse)').matches || W <= 1100, min = touch ? 31.5 : 23.5, boxes = new Map();
    for (const e of controls) {
      const r = e.getBoundingClientRect(), b = shown(e); boxes.set(e, b);
      const inline = e.tagName === 'A' && getComputedStyle(e).display === 'inline' || e.matches('.link-btn'), check = /checkbox|radio/.test(e.type);
      if ((r.right > W + 1 || r.left < -1) && !scrollsX(e) && b.r > b.l) add('outside', name(e) + ' ' + Math.round(r.left) + '…' + Math.round(r.right));
      if (!inline && !check && (r.height < min || r.width < min)) add('small', name(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      if (check) { const l = e.closest('label') || (e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')), q = l && l.getBoundingClientRect(); if (Math.max(r.height, q ? q.height : 0) < min) add('small', name(e) + ' check ' + Math.round(q ? q.height : r.height)); }
      if (e.tagName === 'BUTTON' && ![...e.children].some(x => getComputedStyle(x).position === 'absolute') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis' && ![...e.querySelectorAll('*')].some(x => getComputedStyle(x).textOverflow === 'ellipsis')) add('clipped', name(e) + ' ' + e.scrollWidth + '>' + e.clientWidth);
      if (!accessibleName(e)) add('nameless', name(e) + ' ' + (e.type || ''));
    }
    for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i], b = controls[j]; if (a.contains(b) || b.contains(a) || a.closest('label') && a.closest('label') === b.closest('label')) continue;
      const p = boxes.get(a), q = boxes.get(b), x = Math.min(p.r, q.r) - Math.max(p.l, q.l), y = Math.min(p.b, q.b) - Math.max(p.t, q.t);
      if (x <= 2 || y <= 2) continue;
      const m = document.elementFromPoint((Math.max(p.l, q.l) + Math.min(p.r, q.r)) / 2, (Math.max(p.t, q.t) + Math.min(p.b, q.b)) / 2);
      const layer = e => { for (let n = e; n && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return n; return null; };
      if (m && layer(a) === layer(b)) add('overlap', name(a) + ' × ' + name(b));
    }
    // Neighbours in one row: buttons, selects and fields with the same parent and the same middle line
    const rows = new Map(); for (const e of controls) { if (/checkbox|radio|range|color/.test(e.type) || e.matches('.link-btn,a:not([class*=btn])') || e.tagName === 'TEXTAREA') continue; const k = e.parentElement; (rows.get(k) || rows.set(k, []).get(k)).push(e); }
    for (const g of rows.values()) for (let i = 1; i < g.length; i++) { const a = g[i - 1].getBoundingClientRect(), b = g[i].getBoundingClientRect(); if (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) * .5 && Math.abs(a.height - b.height) > 1.5) add('uneven', name(g[i - 1]) + ' ' + Math.round(a.height) + ' | ' + name(g[i]) + ' ' + Math.round(b.height)); }
    const walker = document.createTreeWalker(base, NodeFilter.SHOW_TEXT), done = new Set();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const e = n.parentElement; if (!n.nodeValue.trim() || !e || done.has(e) || e.closest('svg,script,style,option,[aria-hidden=true],[disabled],[aria-disabled=true]') || !seen(e)) continue; done.add(e);
      const c = getComputedStyle(e), size = px(c.fontSize); if (size && size < 10.9) add('tiny', name(e) + ' ' + size);
      const back = behind(e); if (!back || !size || !/[\p{L}\p{N}]/u.test(n.nodeValue)) continue; const f = rgba(c.color); let op = 1; for (let p = e; p; p = p.parentElement) op *= px(getComputedStyle(p).opacity); f[3] *= op;
      const front = over(f, back), a = lum(front), b = lum(back), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), big = size >= 24 || size >= 18.6 && px(c.fontWeight) >= 700;
      if (k < (big ? 3 : 4.45)) add('contrast', k.toFixed(2) + ' ' + name(e));
    }
    for (const e of done) {
      if (e.getClientRects().length > 1) continue; // text broken over several lines: its box also spans its neighbours
      const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), b = shown(e);
      const l = Math.max(r.left, b.l, 0), q = Math.min(r.right, b.r, W), t = Math.max(r.top, b.t), u = Math.min(r.bottom, b.b); if (q - l < 6 || u - t < 6 || t < 0 || u > innerHeight) continue;
      const line = Math.min(px(getComputedStyle(e).lineHeight) || u - t, u - t);
      for (const x of [l + 2, (l + q) / 2, q - 2]) { const h = document.elementFromPoint(x, t + line / 2); if (h && !h.contains(e) && !e.contains(h) && !h.closest('input,textarea,select,label')) { add('covered', name(e) + ' < ' + name(h)); break; } }
    }
    const ids = {}; document.querySelectorAll('[id]').forEach(e => { if (!e.closest('svg')) ids[e.id] = (ids[e.id] || 0) + 1; }); for (const k in ids) if (ids[k] > 1) add('ids', k + ' ' + ids[k] + '×');
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.size > 14 ? [...v].slice(0, 14).concat('+' + (v.size - 14)) : [...v]]));
  };

  window.checkLayout.views = ['welcome', 'databases', 'projects', 'search', 'history', 'articles', 'selected', 'corpus', 'visualizations', 'workspace', 'account', 'settings', 'about', 'privacy'];
  window.checkAllViews = async function (views) {
    const out = {};
    for (const v of views || window.checkLayout.views) {
      SLRApp.navigate(v); await WAIT(v === 'visualizations' ? 1200 : 500);
      const c = document.querySelector('#view-container'); if (c) c.scrollTop = 0;
      if (/^(settings|about)$/.test(v)) { document.querySelectorAll('#view-container details:not([open])').forEach(d => { d.open = true; }); await WAIT(300); }
      const r = window.checkLayout(); if (Object.keys(r).length) out[v] = r;
    }
    return { window: innerWidth + '×' + innerHeight, views: out };
  };
})();
