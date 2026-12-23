/**
 * SLR Harvester Web — Detail pane on the right of the article lists, with the same sections as the
 * opened card. Mode "cards" opens the card in place, mode "pane" shows the article
 * on the right. Without a choice the width decides (pane from 1180 px).
 * Global: window.SLRLeiste
 */
(function () {
  'use strict';
  const L = window.SLRLit; if (!L || window.SLRLeiste) return;
  const { K, T, esc } = L;
  const KEY = 'slr-detail-mode';
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }, set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* ignore */ } } };
  const S = { id: null, offen: false };
  const breit = () => { try { return matchMedia('(min-width: 1100px)').matches; } catch (_) { return true; } };
  const autoLeiste = () => { try { return matchMedia('(min-width: 1180px)').matches; } catch (_) { return true; } };
  function modus() { const p = ls.get(KEY); return p === 'karte' || p === 'leiste' ? p : (autoLeiste() ? 'leiste' : 'karte'); }
  const IC = {
    zu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    auf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg>',
    ab: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    haken: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    stern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.2 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
    extern: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
  };
  const LISTE = ['autoren', 'info', 'quelle', 'tags', 'files', 'notes', 'ids', 'cite'];
  const artikel = id => (window.SLRApp && SLRApp.state.articles || []).find(a => a._id === id || a.eid === id) || null;
  const wurzel = () => document.querySelector('.articles-view.ln-layout');
  const lr = () => document.querySelector('.lit-leiste-r');
  const karteVon = id => [...document.querySelectorAll('.article-list .article-item')].find(e => e.dataset.eid === id);

  function kurzAutoren(s) {
    const ps = K.personen(s.authors); if (!ps.length) return T('Ohne Autor:innen', 'No authors');
    const f = p => p.literal ? p.family : (p.given ? p.family + ' ' + String(p.given).split(/[\s.-]+/).filter(Boolean).map(x => x[0].toUpperCase()).join('') : p.family);
    return ps.slice(0, 3).map(f).join(', ') + (ps.length > 3 ? ' ' + T(`+${ps.length - 3}`, `+${ps.length - 3}`) : '');
  }
  function kopfHtml(a) {
    const s = K.ausArtikel(a), jahr = String(s.date || '').slice(0, 4); const teile = [kurzAutoren(s), s.container ? `<i>${esc(s.container)}</i>` : '', jahr ? esc(jahr) : ''].filter(Boolean);
    const doi = K.normDoi(s.doi);
    return `<div class="lr2-art" data-lr2-kopf>${L.typSvg ? `<span class="lr2-typ" title="${esc(L.typName(s.type))}">${L.typSvg(s.type)}${esc(L.typName(s.type))}</span>` : ''}<h3 class="lr2-t">${esc(s.title || T('(ohne Titel)', '(untitled)'))}</h3><p class="lr2-m">${teile.join(' · ')}</p>
      <div class="lr2-aktion"><button type="button" class="lr2-chip${a.selected ? ' lr2-an' : ''}" data-lr2="sel" aria-pressed="${!!a.selected}" title="${esc(a.selected ? T('Aus Selected entfernen', 'Remove from Selected') : T('Zu Selected', 'Mark as Selected'))}">${IC.haken}<span>Selected</span></button><button type="button" class="lr2-chip${a.corpus ? ' lr2-an' : ''}" data-lr2="kor" aria-pressed="${!!a.corpus}" title="${esc(a.corpus ? T('Aus Corpus entfernen', 'Remove from Corpus') : T('Zum Corpus', 'Add to Corpus'))}">${IC.stern}<span>Corpus</span></button>${doi ? `<a class="lr2-chip" href="https://doi.org/${esc(doi)}" target="_blank" rel="noopener" title="${esc(T('Beim Verlag öffnen', 'Open at the publisher'))}">${IC.extern}<span>DOI</span></a>` : ''}<button type="button" class="lr2-chip" data-lr2="verwalten" title="${esc(T('Alle Angaben, Dateien und Annotationen im Dialog', 'All details, files and annotations in the dialog'))}">${esc(T('Dialog …', 'Dialog …'))}</button></div></div>`;
  }
  function koerperHtml(a) {
    return `<div class="article-item lit-leiste-karte expanded" data-eid="${esc(a.eid || a._id)}" data-leiste="1">${kopfHtml(a)}<div class="article-detail">${L.abstractBlock ? L.abstractBlock(a) : ''}${L.detail(a, { liste: LISTE })}</div></div>`;
  }
  function geruest() {
    return `<aside class="lit-leiste-r" aria-label="${esc(T('Details zum Artikel', 'Article details'))}"><div class="lr2-leiste"><span class="lr2-ti">${esc(T('Details', 'Details'))}</span><span class="lr2-nav"><button type="button" class="lr2-ik" data-lr2="vor" aria-label="${esc(T('Vorheriger Artikel', 'Previous article'))}" title="${esc(T('Vorheriger Artikel', 'Previous article'))}">${IC.auf}</button><button type="button" class="lr2-ik" data-lr2="weiter" aria-label="${esc(T('Nächster Artikel', 'Next article'))}" title="${esc(T('Nächster Artikel', 'Next article'))}">${IC.ab}</button><button type="button" class="lr2-ik" data-lr2="zu" aria-label="${esc(T('Details schließen', 'Close details'))}" title="${esc(T('Schließen', 'Close'))}">${IC.zu}</button></span></div><div class="lr2-koerper" data-lr2-koerper></div></aside><div class="lr2-schleier" data-lr2="zu" hidden></div>`;
  }
  function leer() { return `<div class="lr2-leer"><p><b>${esc(T('Noch nichts gewählt', 'Nothing selected yet'))}</b></p><p>${esc(T('Einen Artikel in der Liste anklicken: Hier erscheinen Autor:innen, Einrichtungen, Abstract, alle Angaben, Tags, Anhänge, Notizen und das Zitat.', 'Click an article in the list: authors, affiliations, abstract, all details, tags, attachments, notes and the citation appear here.'))}</p></div>`; }

  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.lit-leiste-r [data-action="speak-abstract"]'); if (b) { e.stopPropagation(); SLRViews.speakAbstract(b); } });

  // ── Anzeigen ────────────────────────────────────────────────────────────────────────────────────
  function zeichne() {
    const p = lr(); if (!p) return; const k = p.querySelector('[data-lr2-koerper]'); const a = S.id ? artikel(S.id) : null;
    if (!a) { k.innerHTML = leer(); S.id = null; markiere(); stand(); return; }
    k.innerHTML = koerperHtml(a); markiere(); stand(); try { L.scrollhilfe(k); } catch (_) { /* ignore */ }
  }
  function markiere() { document.querySelectorAll('.article-list .article-item.lit-aktiv').forEach(e => e.classList.remove('lit-aktiv')); if (S.id) { const c = karteVon(S.id); if (c) { c.classList.add('lit-aktiv'); c.setAttribute('aria-current', 'true'); } } document.querySelectorAll('.article-list .article-item:not(.lit-aktiv)[aria-current]').forEach(e => e.removeAttribute('aria-current')); }
  function stand() { const p = lr(), r = wurzel(); if (!p || !r) return; const cs = [...document.querySelectorAll('.article-list .article-item')]; const i = cs.findIndex(e => e.dataset.eid === S.id); const v = p.querySelector('[data-lr2="vor"]'), w = p.querySelector('[data-lr2="weiter"]'); if (v) v.disabled = i <= 0; if (w) w.disabled = i < 0 || i >= cs.length - 1; }
  function waehle(id, o) {
    const a = artikel(id); if (!a) return; S.id = a._id; zeichne();
    const r = wurzel(); if (r && !(o && o.oeffnen === false)) sheet(true);
    if (o && o.scroll) { const c = karteVon(a._id); if (c) c.scrollIntoView({ block: 'nearest' }); }
  }
  function kopfNeu(id) { if (S.id !== id) return; const k = lr() && lr().querySelector('[data-lr2-kopf]'); const a = artikel(id); if (!k || !a) return; const t = document.createElement('div'); t.innerHTML = kopfHtml(a); k.replaceWith(t.firstElementChild); }
  function sheet(an) { const r = wurzel(); if (!r || breit() || !r.classList.contains('lm-sheet')) { return; } r.classList.toggle('lr2-auf', an); const sc = r.querySelector('.lr2-schleier'); if (sc) sc.hidden = !an; S.offen = an; if (an) { const z = r.querySelector('[data-lr2="zu"]'); setTimeout(() => z && z.focus({ preventScroll: true }), 60); } }

  // ── Einhängen in die Listenansicht ──────────────────────────────────────────────────────────────
  function anwenden(root) {
    root = root || wurzel(); if (!root) return; const m = modus(); root.classList.toggle('lm-leiste', m === 'leiste' && breit()); root.classList.toggle('lm-sheet', m === 'leiste' && !breit()); root.classList.toggle('lm-karte', m !== 'leiste');
    root.querySelectorAll('[data-ln="modus"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
    if (m !== 'leiste') { root.classList.remove('lr2-auf'); const sc = root.querySelector('.lr2-schleier'); if (sc) sc.hidden = true; }
  }
  function einhaengen(root) {
    if (!root || root.querySelector('.lit-leiste-r')) return; root.insertAdjacentHTML('beforeend', geruest()); anwenden(root);
    if (S.id && !artikel(S.id)) S.id = null; zeichne();
  }
  function setzeModus(m) { ls.set(KEY, m); const r = wurzel(); if (!r) return; anwenden(r); if (m === 'leiste' && !S.id) { const c = document.querySelector('.article-list .article-item'); /* keine Vorauswahl: die Leiste zeigt den Hinweis */ void c; } if (m === 'karte') { sheet(false); } markiere(); }

  document.addEventListener('click', e => {
    const t = e.target; if (!t || !t.closest) return; const r = t.closest('.articles-view.ln-layout'); if (!r) return;
    const b = t.closest('[data-lr2]');
    if (b) { const w = b.dataset.lr2; e.preventDefault(); e.stopPropagation(); const a = S.id ? artikel(S.id) : null;
      if (w === 'zu') { if (breit()) { S.id = null; zeichne(); } else sheet(false); return; }
      if (w === 'vor' || w === 'weiter') { const cs = [...document.querySelectorAll('.article-list .article-item')], i = cs.findIndex(c => c.dataset.eid === S.id), n = cs[i + (w === 'weiter' ? 1 : -1)]; if (n) waehle(n.dataset.eid, { scroll: true, oeffnen: false }); return; }
      if (w === 'sel' || w === 'kor') { const c = a && karteVon(a._id); const k = c && c.querySelector(w === 'sel' ? '[data-action="toggle-selected"]' : '[data-action="toggle-corpus"]'); if (k) k.click(); return; }
      if (w === 'verwalten' && a && L.verwalten) { L.verwalten(a._id, 'details'); return; }
      return;
    }
    if (!r.classList.contains('lm-leiste') && !r.classList.contains('lm-sheet')) return;
    const card = t.closest('.article-list .article-item'); if (!card) return;
    if (t.closest('a,button,input,select,textarea,label,summary,[data-action],[data-kp],.dsel-ck,.article-id-copy,.lit-hash')) return;      // die Knöpfe der Karte behalten ihre Aufgabe
    e.preventDefault(); e.stopPropagation(); waehle(card.dataset.eid);
  }, true);
  document.addEventListener('keydown', e => {
    const r = wurzel(); if (!r) return;
    if (e.key === 'Escape' && r.classList.contains('lr2-auf') && !document.querySelector('.lit-overlay,.lit-leser')) { e.stopPropagation(); sheet(false); return; }
    const c = e.target && e.target.closest && e.target.closest('.article-list .article-item'); if (c && (e.key === 'Enter') && (r.classList.contains('lm-leiste') || r.classList.contains('lm-sheet')) && e.target === c) { e.preventDefault(); e.stopPropagation(); waehle(c.dataset.eid); }
  }, true);
  addEventListener('resize', () => { const r = wurzel(); if (r) anwenden(r); });
  document.addEventListener('slrlit:aktualisiert', () => { const p = lr(); if (!p || !S.id) return; const f = document.activeElement; if (f && p.contains(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)) return; markiere(); });

  const api = { einhaengen, anwenden, setzeModus, modus, waehle, kopfNeu, zeichne, auswahl: () => S.id, breit };
  window.SLRLeiste = api; L.leiste = api;
})();
