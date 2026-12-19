/**
 * SLR Harvester Web — multi-select and notes in the three screening lists
 * (Initial, Selected, Corpus).
 *
 * Every card has a checkbox; the selection spans all three lists, survives a
 * change of tab and ends when another project is opened. Shift-click selects a
 * range, "Select all" takes everything the current filter matches, including
 * cards that are not drawn yet. A floating bar then moves or removes the
 * selected articles, tags them, or writes a note to all of them, and offers
 * Undo after each change.
 *
 * Hooks in views.js: ck() and noteBtn() while a card is built, liste() after a
 * list is drawn. Writes go through SLRData.bulkUpdateAnnotations, so both
 * storage backends behave the same.
 *
 * Global: window.SLRAuswahl
 */
(function () {
  'use strict';
  const app = () => window.SLRApp, st = () => (app() && app().state) || {};
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const key = a => a.eid || a._id || '';
  const SEL = new Set(), LISTEN = new Set(['articles', 'selected', 'corpus']);
  let LIST = [], projekt = null, letzter = null, msg = null, msgT = 0, shift = false;
  const IC = {
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h14v11l-5 5H5z"/><path d="M14 20v-5h5"/><line x1="8.5" y1="9" x2="15.5" y2="9"/><line x1="8.5" y1="12.5" x2="12" y2="12.5"/></svg>'
  };
  const nachKey = () => { const m = new Map(); for (const a of (st().articles || [])) { m.set(key(a), a); m.set(a._id, a); } return m; };
  function pruefeProjekt() { const p = st().currentFolder || null; if (p !== projekt) { projekt = p; SEL.clear(); msg = null; } }

  function ck(a) {
    pruefeProjekt(); const k = key(a);
    return `<label class="dsel-ck" title="Select this article"><input type="checkbox" data-dsel="${esc(k)}"${SEL.has(k) ? ' checked' : ''} aria-label="Select this article"></label>`;
  }
  function noteBtn(a) {
    const c = String(a.comment || '').trim(), kurz = c.length > 220 ? c.slice(0, 220) + '…' : c, t = c ? 'Note: ' + kurz : 'Add a note';
    return `<button type="button" class="badge badge-toggle ${c ? 'badge-note' : 'badge-dim'}" data-action="edit-note" title="${esc(t)}" aria-label="${esc(t)}">${IC.note}</button>`;
  }

  function leiste() {
    let b = document.getElementById('dsel-bar'); if (b) return b;
    b = document.createElement('div'); b.id = 'dsel-bar'; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Selected articles'); b.hidden = true;
    b.innerHTML = '<span class="dsel-info" id="dsel-info" aria-live="polite"></span>'
      + '<span class="dsel-akt" id="dsel-akt">'
      + '<button type="button" class="btn-secondary" data-dsel-act="menu">Move or remove</button>'
      + '<button type="button" class="btn-secondary" data-dsel-act="note">Note …</button>'
      + '<button type="button" class="btn-secondary" data-dsel-act="tag">Tag</button>'
      + '<button type="button" class="btn-secondary" data-dsel-act="clear">Deselect all</button></span>'
      + '<span class="dsel-msg" id="dsel-msg" hidden></span>';
    document.body.appendChild(b); return b;
  }
  function aktualisieren() {
    pruefeProjekt();
    const v = st().view, inListe = LISTEN.has(v), n = SEL.size, m = nachKey();
    for (const c of document.querySelectorAll('.article-item[data-eid]')) {
      const an = SEL.has(c.dataset.eid); c.classList.toggle('dsel-on', an);
      const i = c.querySelector('.dsel-ck input'); if (i && i.checked !== an) i.checked = an;
    }
    const all = document.getElementById('dsel-all'), at = document.getElementById('dsel-all-t');
    if (all) { const k = LIST.filter(x => SEL.has(x)).length; all.checked = LIST.length > 0 && k === LIST.length; all.indeterminate = k > 0 && k < LIST.length; all.disabled = !LIST.length; }
    if (at) at.textContent = `Select all ${LIST.length}`;
    const b = leiste(), zeigen = inListe && (n > 0 || msg);
    b.hidden = !zeigen; if (!zeigen) return;
    let sel = 0, kor = 0; for (const k of SEL) { const a = m.get(k); if (a) { if (a.selected) sel++; if (a.corpus) kor++; } }
    const info = document.getElementById('dsel-info');
    info.innerHTML = n ? `<b>${n}</b> selected<small>${`${sel} in Selected, ${kor} in Corpus`}</small>` : '';
    document.getElementById('dsel-akt').hidden = !n;
    const me = document.getElementById('dsel-msg'); me.hidden = !msg;
    if (msg) { me.innerHTML = `<span>${esc(msg.text)}</span>${msg.prev ? `<button type="button" class="btn-secondary" data-dsel-act="undo">Undo</button>` : ''}`; }
  }
  function liste(container, filtered) {
    pruefeProjekt(); LIST = (filtered || []).map(key);
    const stats = container.querySelector('.articles-stats');
    if (stats && !stats.querySelector('.dsel-all')) stats.insertAdjacentHTML('afterbegin', '<label class="dsel-all"><input type="checkbox" id="dsel-all"><span id="dsel-all-t"></span></label><span class="stats-sep">|</span>');
    aktualisieren();
  }
  function meldung(text, prev) { clearTimeout(msgT); msg = { text, prev }; aktualisieren(); msgT = setTimeout(() => { msg = null; aktualisieren(); }, 14000); }

  async function speichern(fn) {
    const a = app(), s = a.state, m = nachKey(), upd = {}, prev = {}; let n = 0;
    for (const k of SEL) {
      const art = m.get(k); if (!art) continue; const f = fn(art); if (!f) continue;
      const p = {}; for (const fk of Object.keys(f)) p[fk] = (fk === 'selected' || fk === 'corpus') ? !!art[fk] : (art[fk] == null ? '' : art[fk]);
      n++; for (const id of [art._id, ...(art._aliases || [])]) { upd[id] = f; prev[id] = p; }
    }
    if (!n) return null;
    s.projectData.globalTags = await SLRData.bulkUpdateAnnotations(s.currentFolder, upd);
    s.articles = SLRData.getArticles(s.projectData); a.navigate(s.view);
    return { n, prev };
  }
  async function rueckgaengig(prev) {
    const a = app(), s = a.state; msg = null;
    try { s.projectData.globalTags = await SLRData.bulkUpdateAnnotations(s.currentFolder, prev); s.articles = SLRData.getArticles(s.projectData); a.navigate(s.view); meldung('Undone.'); }
    catch (e) { a.showToast('Could not undo: ' + (e && e.message || e), true); }
  }
  const OPS = {
    addSel: { f: { selected: true }, en: 'Add to Selected', tEn: 'added to Selected' },
    addCor: { f: { corpus: true }, en: 'Add to Corpus', tEn: 'added to the Corpus' },
    moveSel: { f: { selected: true, corpus: false }, en: 'Move to Selected (out of Corpus)', tEn: 'moved to Selected' },
    moveCor: { f: { corpus: true, selected: false }, en: 'Move to Corpus (out of Selected)', tEn: 'moved to the Corpus' },
    remSel: { f: { selected: false }, en: 'Remove from Selected', tEn: 'removed from Selected' },
    remCor: { f: { corpus: false }, en: 'Remove from Corpus', tEn: 'removed from the Corpus' }
  };
  async function ausfuehren(op) {
    const o = OPS[op]; if (!o) return;
    try {
      const r = await speichern(() => o.f); if (!r) return;
      SEL.clear(); const dt = `${r.n} article${r.n === 1 ? '' : 's'} ${o.tEn}.`; meldung(dt, r.prev);
    } catch (e) { app().showToast('Could not save: ' + (e && e.message || e), true); }
  }

  function popup(anker, html, klasse, bei) {
    document.querySelectorAll('.dsel-pop').forEach(e => e.remove());
    const p = document.createElement('div'); p.className = klasse + ' dsel-pop'; p.innerHTML = html; document.body.appendChild(p);
    const r = anker.getBoundingClientRect(), h = p.offsetHeight; p.style.position = 'fixed'; p.style.left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8)) + 'px'; p.style.top = Math.max(8, r.top - h - 6) + 'px';
    p.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; p.remove(); bei(b.dataset.i); });
    setTimeout(() => { const zu = e => { if (!p.contains(e.target)) { p.remove(); document.removeEventListener('click', zu, true); } }; document.addEventListener('click', zu, true); }, 0);
  }
  function menue(anker) {
    const ids = Object.keys(OPS);
    popup(anker, ids.map(i => `<button type="button" class="toolbar-popup-item" data-i="${i}"><span>${esc(OPS[i].en)}</span></button>`).join(''), 'toolbar-popup-menu', ausfuehren);
  }
  function tagMenue(anker) {
    const pd = st().projectData || {}, al = pd.tagAliases || {}, tags = Object.entries(pd.tagsConfig || {});
    const items = tags.map(([k, hex]) => ({ tag: al[k] || k, color: k, hex })).concat([{ tag: 'None', color: 'None', hex: '', leer: true }]);
    popup(anker, items.map((t, i) => `<button type="button" class="tag-picker-item" data-i="${i}"><span class="tag-picker-dot"${t.hex ? ` style="background:${esc(t.hex)}"` : ''}></span><span>${esc(t.leer ? 'No tag' : t.tag)}</span></button>`).join(''), 'tag-picker-popup', async i => {
      const t = items[+i]; try { const r = await speichern(() => ({ tag: t.tag, color: t.color })); if (r) meldung(`Tag “${t.leer ? 'no tag' : t.tag}” set on ${r.n} article${r.n === 1 ? '' : 's'}.`, r.prev); }
      catch (e) { app().showToast('Could not save: ' + (e && e.message || e), true); }
    });
  }

  function notizDialog(o) {
    document.querySelectorAll('.dsel-overlay').forEach(e => e.remove());
    const ue = document.createElement('div'); ue.className = 'modal-overlay confirm-dialog-overlay dx-overlay dsel-overlay';
    ue.innerHTML = `<div class="modal dx-modal dsel-modal" role="dialog" aria-modal="true" aria-labelledby="dsel-nt">
      <div class="modal-header"><h3 id="dsel-nt">${esc(o.titel)}</h3></div>
      <div class="modal-body">
        ${o.hinweis ? `<p class="dx-info">${esc(o.hinweis)}</p>` : ''}
        <textarea class="form-input dsel-text" id="dsel-text" rows="6" placeholder="Your note …" aria-label="Note">${esc(o.text || '')}</textarea>
        ${o.modus ? `<label class="dsel-modus">Apply to the selected articles<select class="filter-select" id="dsel-modus"><option value="replace">Replace existing notes</option><option value="append">Add to existing notes</option><option value="clear">Remove the notes</option></select></label>` : ''}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn-secondary" data-dn="zu">Cancel</button>
        ${o.loeschen ? '<button type="button" class="btn-secondary" data-dn="weg">Remove note</button>' : ''}
        <button type="button" class="btn-primary" data-dn="ok">Save</button>
      </div></div>`;
    document.body.appendChild(ue); const q = s => ue.querySelector(s); const t = q('#dsel-text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
    const zu = () => { document.removeEventListener('keydown', taste, true); ue.remove(); };
    const taste = e => { if (e.key === 'Escape') { e.stopPropagation(); zu(); } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ok(); } };
    document.addEventListener('keydown', taste, true);
    const modus = q('#dsel-modus'); if (modus) modus.addEventListener('change', () => { t.disabled = modus.value === 'clear'; });
    const ok = async () => { const m = modus ? modus.value : 'replace', text = t.value.trim(); if (m !== 'clear' && !text && o.modus) { t.focus(); return; } zu(); await o.bei(m === 'clear' ? '' : text, m); };
    ue.addEventListener('click', async e => {
      if (e.target === ue) { zu(); return; } const b = e.target.closest('[data-dn]'); if (!b) return;
      if (b.dataset.dn === 'zu') zu(); else if (b.dataset.dn === 'weg') { zu(); await o.bei('', 'clear'); } else ok();
    });
  }
  function notizEinzel(card) {
    const k = card.dataset.eid, a = nachKey().get(k); if (!a) return;
    notizDialog({ titel: 'Note on this article', hinweis: a.title, text: a.comment || '', loeschen: !!a.comment, bei: (text) => app().updateAnnotation(k, { comment: text }) });
  }
  function notizAlle() {
    const n = SEL.size; if (!n) return;
    notizDialog({ titel: `Note for ${n} article${n === 1 ? '' : 's'}`, hinweis: 'Applies to all selected articles, in every list.', text: '', modus: true,
      bei: async (text, modus) => {
        try {
          const r = await speichern(a => ({ comment: modus === 'clear' ? '' : modus === 'append' && a.comment ? String(a.comment).trimEnd() + '\n' + text : text }));
          if (r) meldung(modus === 'clear' ? `Notes removed from ${r.n} article${r.n === 1 ? '' : 's'}.` : `Note saved on ${r.n} article${r.n === 1 ? '' : 's'}.`, r.prev);
        } catch (e) { app().showToast('Could not save: ' + (e && e.message || e), true); }
      } });
  }

  document.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null; if (!t) return;
    // The card keeps its open or closed state when only the checkbox is used
    if (t.closest('.dsel-ck')) { shift = !!e.shiftKey; e.stopImmediatePropagation(); return; }
    const nb = t.closest('[data-action="edit-note"]');
    if (nb) { e.stopImmediatePropagation(); e.preventDefault(); const c = nb.closest('.article-item'); if (c) notizEinzel(c); return; }
    const b = t.closest('[data-dsel-act]');
    if (b) {
      e.stopImmediatePropagation(); const a = b.dataset.dselAct;
      if (a === 'menu') menue(b); else if (a === 'tag') tagMenue(b); else if (a === 'note') notizAlle();
      else if (a === 'clear') { SEL.clear(); aktualisieren(); } else if (a === 'undo' && msg && msg.prev) rueckgaengig(msg.prev);
    }
  }, true);
  document.addEventListener('change', e => {
    const t = e.target; if (!t || !t.matches) return;
    if (t.matches('input[data-dsel]')) {
      const k = t.dataset.dsel, karten = [...document.querySelectorAll('.article-item[data-eid]')].map(c => c.dataset.eid);
      if (shift && letzter && karten.includes(letzter) && karten.includes(k)) { const i = karten.indexOf(letzter), j = karten.indexOf(k); for (const x of karten.slice(Math.min(i, j), Math.max(i, j) + 1)) { if (t.checked) SEL.add(x); else SEL.delete(x); } }
      else if (t.checked) SEL.add(k); else SEL.delete(k);
      letzter = k; shift = false; aktualisieren(); return;
    }
    if (t.id === 'dsel-all') { if (t.checked) for (const k of LIST) SEL.add(k); else for (const k of LIST) SEL.delete(k); aktualisieren(); }
  }, true);
  // The bar belongs to the three lists only; hide it in every other view
  setInterval(() => { const b = document.getElementById('dsel-bar'); if (b && !b.hidden && !LISTEN.has(st().view)) b.hidden = true; else if (b && b.hidden && LISTEN.has(st().view) && (SEL.size || msg)) aktualisieren(); }, 500);

  window.SLRAuswahl = { ck, noteBtn, liste, aktualisieren, auswahl: () => [...SEL], leeren: () => { SEL.clear(); aktualisieren(); } };
})();
