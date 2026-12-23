/**
 * SLR Harvester Web — interface language (English, German, Spanish).
 *
 * The app is written in English. For the other languages this script replaces
 * whole texts, titles, placeholders and labels as they appear on the page,
 * using the table in js/i18n-<language>.js, which is only loaded when it is
 * needed. Project data is not translated: article titles, abstracts, notes and
 * anything inside [data-notr] stay as they are.
 *
 * The language is read in js/theme-early.js (window.SLRLang, localStorage
 * "slr-language") because some modules carry their own German texts. Changing it
 * reloads the page.
 *
 * SLRI18n.missing() lists the texts seen so far that have no translation.
 * Global: window.SLRI18n
 */
(function () {
  'use strict';
  const L = (window.SLRLang && SLRLang.l) || 'en';
  const missing = new Map(), memo = new Map();
  let text = {}, patterns = [], cards = {};
  window.SLRI18n = { t: s => (typeof s === 'string' ? tr(s) : s), missing: () => [...missing.keys()] };
  if (L === 'en') return;

  const norm = s => s.replace(/\s+/g, ' ').trim();
  function lookup(k) {
    if (Object.prototype.hasOwnProperty.call(text, k)) return text[k];
    for (const [re, tpl] of patterns) {
      const m = re.exec(k);
      if (m) return k.replace(re, (...a) => tpl.replace(/\$(\d)/g, (x, n) => { const g = a[+n]; return g === undefined ? '' : (text[g] !== undefined ? text[g] : g); }));
    }
    missing.set(k, 1);
    return null;
  }
  function tr(s) {
    if (L === 'en') return s;
    const k = norm(s);
    if (!k || !/[A-Za-z]/.test(k)) return s;
    let c = memo.get(k);
    if (c === undefined) { if (memo.size > 40000) memo.clear(); c = lookup(k); memo.set(k, c); }
    return c === null ? s : s.match(/^\s*/)[0] + c + s.match(/\s*$/)[0];
  }

  // Not translated: code, input, data. Cards of the guide are replaced as a whole.
  const SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, CODE: 1, PRE: 1 }, ATTR = ['title', 'placeholder', 'aria-label', 'alt'];
  const DATA = 'script,style,textarea,noscript,code,pre,[contenteditable="true"],[data-notr],.article-title,.article-abstract,.article-comment';
  const doneText = new WeakMap(), doneAttr = new WeakMap();
  const skip = el => { if (!el || !el.closest) return !el; if (el.closest(DATA)) return true; const g = el.closest('#slr-guide-body'); return !!(g && g.__done); };
  function textNode(n) {
    const v = n.nodeValue;
    if (doneText.get(n) === v || skip(n.parentElement)) return;
    const t = tr(v);
    if (t !== v) n.nodeValue = t;
    doneText.set(n, t);
  }
  function attributes(el) {
    let m = doneAttr.get(el);
    for (const a of ATTR) {
      const v = el.getAttribute(a);
      if (!v || (m && m[a] === v)) continue;
      const t = tr(v);
      if (t !== v) el.setAttribute(a, t);
      if (!m) { m = {}; doneAttr.set(el, m); }
      m[a] = t;
    }
  }
  function tree(w) {
    if (w.nodeType === 3) { textNode(w); return; }
    if (w.nodeType !== 1 || SKIP[w.tagName]) return;
    if (w.closest('[data-notr],[contenteditable="true"]')) return;
    attributes(w);
    if (w.tagName === 'TEXTAREA') return;
    const tw = document.createTreeWalker(w, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: n => n.nodeType === 1 && (SKIP[n.tagName] || n.hasAttribute('data-notr') || n.getAttribute('contenteditable') === 'true') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === 3) textNode(n); else attributes(n); }
  }
  function guideCard() {
    const el = document.getElementById('slr-guide-body');
    if (!el || el.__html === el.innerHTML) return;
    const t = cards[norm(el.textContent || '')];
    el.__done = t !== undefined;
    if (t !== undefined) el.innerHTML = t;
    el.__html = el.innerHTML;
  }
  let title = null;
  function pageTitle() { if (document.title === title) return; title = tr(document.title); if (title !== document.title) document.title = title; }

  // The observer runs before the browser paints, so no English text flashes up.
  const observer = new MutationObserver(list => {
    const nodes = new Set();
    for (const m of list) { if (m.type === 'childList') m.addedNodes.forEach(n => nodes.add(n)); else nodes.add(m.target); }
    guideCard();
    nodes.forEach(n => { if (n.isConnected) tree(n); });
    pageTitle();
    observer.takeRecords();
  });
  function start() {
    text = SLRTexts.text; patterns = SLRTexts.patterns; cards = SLRTexts.cards;
    guideCard(); tree(document.body); pageTitle();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  }
  const s = document.createElement('script');
  s.src = 'js/i18n-' + L + '.js' + (document.currentScript ? new URL(document.currentScript.src).search : '');
  s.onload = start;
  document.head.appendChild(s);
})();
