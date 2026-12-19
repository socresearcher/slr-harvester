/**
 * SLR Harvester Web — Query History as cards or as a list.
 *
 * Replaces the body of SLRViews.renderHistory. Archiving, moving to the trash,
 * restoring and deleting permanently have visible buttons for every query (the
 * original view only offered swiping and dragging), several queries can be
 * handled at once, and the trash can be emptied in one step. Deleting
 * permanently always asks first.
 *
 * Each query shows how far its results are tagged or screened: as a ring, bar,
 * frame or mosaic, or not at all. The choice is kept in this browser
 * (localStorage "slr-history-view"). If drawing fails, the original view is
 * used.
 */
(function () {
  'use strict';
  const KEY = 'slr-history-view';
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cfg = () => { let o = {}; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) { /* ignore */ } return Object.assign({ layout: 'karten', ind: 'ring', dim: 'tags' }, o); };
  const sichern = c => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (_) { /* ignore */ } };
  const DB = { scopus: ['scopus', 'Scopus'], standard: ['scopus', 'Scopus'], complete: ['scopus', 'Scopus'], refexpanded: ['scopus', 'Scopus'], pubmed: ['pubmed', 'PubMed'], openalex: ['openalex', 'OpenAlex'], crossref: ['crossref', 'Crossref'], doaj: ['doaj', 'DOAJ'] };
  const FARBE = { offen: '#aab4c3', ausgewaehlt: '#e69f00', corpus: '#22a05b', kasten: '#6b7280', ohne: '#aab4c3' };
  const SEL = new Set(); let selFor = '', busy = false;
  const I = n => (window.SLRIcons && window.SLRIcons[n]) || '';

  function verteilung(run, pd, dim) {
    const res = Array.isArray(run.results) ? run.results : [], g = (pd && pd.globalTags) || {}, al = (pd && pd.tagAliases) || {}, cf = (pd && pd.tagsConfig) || {};
    const map = new Map(), add = (key, label, color, n = 1) => { const e = map.get(key) || { label, color, n: 0 }; e.n += n; map.set(key, e); };
    let fertig = 0;
    for (const r of res) {
      const a = g[r.eid] || {};
      if (dim === 'screening') {
        if (a.corpus) { add('c', 'In corpus', FARBE.corpus); fertig++; }
        else if (a.selected) { add('s', 'Selected', FARBE.ausgewaehlt); fertig++; }
        else if (a.excluded) { add('x', 'Excluded', FARBE.kasten); fertig++; }
        else add('o', 'Open', FARBE.offen);
      } else if (a.color && a.color !== 'None') { add('t:' + a.color, al[a.color] || a.color, cf[a.color] || '#888'); fertig++; }
      else add('o', 'Untagged', FARBE.ohne);
    }
    const order = ['c', 's', 'x'];
    const segs = [...map.entries()].sort((x, y) => dim === 'screening' ? (order.indexOf(x[0]) < 0 ? 9 : order.indexOf(x[0])) - (order.indexOf(y[0]) < 0 ? 9 : order.indexOf(y[0])) : (x[0] === 'o') - (y[0] === 'o') || y[1].n - x[1].n).map(e => e[1]);
    return { segs, total: res.length, fertig };
  }
  const pct = v => v.total ? Math.round(v.fertig / v.total * 100) : 0;

  function ring(v, size) {
    if (!v.total) return '';
    let off = 25; const R = 15.9155;
    const kreise = v.segs.map(s => { const p = s.n / v.total * 100; const c = `<circle cx="18" cy="18" r="${R}" fill="none" stroke="${esc(s.color)}" stroke-width="4.2" stroke-dasharray="${p.toFixed(3)} ${(100 - p).toFixed(3)}" stroke-dashoffset="${off.toFixed(3)}"><title>${esc(s.label)}: ${s.n}</title></circle>`; off -= p; return c; }).join('');
    return `<svg class="hv2-ring" viewBox="0 0 36 36" width="${size}" height="${size}" role="img" aria-label="${pct(v)} %"><circle cx="18" cy="18" r="${R}" fill="none" stroke="var(--border, #ccc)" stroke-width="4.2" opacity=".35"/>${kreise}<text x="18" y="20.4" text-anchor="middle" font-size="8.4" font-weight="700" fill="currentColor">${pct(v)}%</text></svg>`;
  }
  const balken = v => v.total ? `<div class="hv2-bar" role="img" aria-label="${pct(v)} %">${v.segs.map(s => `<span style="flex:${s.n};background:${esc(s.color)}" title="${esc(s.label)}: ${s.n}"></span>`).join('')}</div>` : '';
  function mosaik(v) {
    if (!v.total) return '';
    const cells = Math.min(v.total, 100); let z = []; let rest = cells;
    v.segs.forEach((s, i) => { const n = i === v.segs.length - 1 ? rest : Math.max(s.n ? 1 : 0, Math.round(s.n / v.total * cells)); const k = Math.min(n, rest); rest -= k; for (let j = 0; j < k; j++) z.push(s); });
    return `<div class="hv2-mosaik" role="img" aria-label="${pct(v)} %">${z.map(s => `<i style="background:${esc(s.color)}" title="${esc(s.label)}"></i>`).join('')}</div>`;
  }
  function rahmenStil(v) {
    if (!v.total) return '';
    let a = 0; const st = v.segs.map(s => { const p = s.n / v.total * 100, x = `${esc(s.color)} ${a.toFixed(2)}% ${(a + p).toFixed(2)}%`; a += p; return x; }).join(',');
    return `--rahmen:conic-gradient(from 0deg,${st})`;
  }
  const legende = v => v.segs.slice(0, 4).map(s => `<span class="hv2-leg"><i style="background:${esc(s.color)}"></i>${esc(s.label)} <b>${s.n}</b></span>`).join('');

  const V = window.SLRViews; if (!V || V.__verlauf || typeof V.renderHistory !== 'function') return;
  const orig = V.renderHistory;
  V.renderHistory = function (container, searchLog, projectData, hs) {
    if (!projectData) return orig.apply(this, arguments);
    if (busy) return; // a bulk action is running: redraw once at its end, not after every step
    try { zeichne(container, searchLog || [], projectData, hs || {}); } catch (e) { try { console.warn('[History]', e); } catch (_) { /* ignore */ } orig.apply(this, arguments); }
  };
  V.__verlauf = true;

  function zeichne(container, searchLog, pd, hs) {
    const c = cfg(), status = hs.statusFilter || 'active', sortDir = hs.sortDir || 'desc', folder = (window.SLRApp && SLRApp.state && SLRApp.state.currentFolder) || '';
    if (selFor !== folder + '|' + status) { SEL.clear(); selFor = folder + '|' + status; }
    const tagged = searchLog.map((run, rawIndex) => ({ run, rawIndex })), counts = { active: 0, imported: 0, archived: 0, trashed: 0 };
    for (const { run } of tagged) { const s = run.status || 'active'; if (counts[s] !== undefined) counts[s]++; }
    const list = tagged.filter(({ run }) => (run.status || 'active') === status).sort((a, b) => sortDir === 'asc' ? b.rawIndex - a.rawIndex : a.rawIndex - b.rawIndex);
    for (const i of [...SEL]) if (!list.some(x => x.rawIndex === i)) SEL.delete(i);
    const tab = (k, ic, lab) => `<button class="hist-tab${status === k ? ' active' : ''}" data-tab="${k}" role="tab" aria-selected="${status === k}">${ic}${lab}<span class="hist-tab-count">${counts[k]}</span></button>`;
    const akt = { trashed: [['restore', 'restore', 'Restore'], ['delete-forever', 'trash', 'Delete permanently', 'gef']], archived: [['restore', 'restore', 'Restore'], ['trash', 'trash', 'Move to trash']], imported: [['archive', 'archive', 'Archive'], ['trash', 'trash', 'Move to trash']], active: [['archive', 'archive', 'Archive'], ['trash', 'trash', 'Move to trash']] }[status];
    const knopf = (a, i) => `<button type="button" class="hv2-b${a[3] ? ' ' + a[3] : ''}" data-a="${a[0]}" data-i="${i}" title="${esc(a[2])}" aria-label="${esc(a[2])}">${I(a[1])}</button>`;
    const kopf = `<div class="history-toolbar"><div class="hist-tabs" role="tablist">${tab('active', '', 'Active')}${tab('imported', I('upload'), 'Imported')}${tab('archived', I('archive'), 'Archived')}${tab('trashed', I('trash'), 'Trash')}</div>
      <div class="history-toolbar-right"><button type="button" class="articles-action-btn" id="history-import-btn" title="Read a .bib, .ris or .csv list into this project">${I('upload')} Import list</button><input type="file" id="history-import-input" accept=".bib,.ris,.csv,.txt" hidden>
        <select class="filter-select" id="history-sort" title="Sort by date"><option value="desc"${sortDir === 'desc' ? ' selected' : ''}>Newest first</option><option value="asc"${sortDir === 'asc' ? ' selected' : ''}>Oldest first</option></select></div></div>
      <div class="hv2-werk"><label class="hv2-alle"><input type="checkbox" data-selall${list.length && list.every(x => SEL.has(x.rawIndex)) ? ' checked' : ''}${list.length ? '' : ' disabled'}><span>${SEL.size ? `${SEL.size} selected` : 'Select all'}</span></label>
        ${akt.map(a => `<button type="button" class="hv2-bulk${a[3] ? ' gef' : ''}" data-bulk="${a[0]}"${SEL.size ? '' : ' disabled'}>${esc(a[2])}</button>`).join('')}${status === 'trashed' && list.length ? `<button type="button" class="hv2-bulk gef" data-bulk="leeren">Empty trash</button>` : ''}<span class="hv2-grow"></span>
        <span class="hv2-opt" role="group" aria-label="View"><button type="button" class="hv2-t${c.layout === 'karten' ? ' an' : ''}" data-layout="karten" title="Cards" aria-pressed="${c.layout === 'karten'}"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></svg></button><button type="button" class="hv2-t${c.layout === 'liste' ? ' an' : ''}" data-layout="liste" title="List" aria-pressed="${c.layout === 'liste'}"><svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button></span>
        <select class="filter-select hv2-sel" id="hv2-ind" title="Indicator per query"><option value="ring"${c.ind === 'ring' ? ' selected' : ''}>Ring</option><option value="balken"${c.ind === 'balken' ? ' selected' : ''}>Bar</option><option value="rahmen"${c.ind === 'rahmen' ? ' selected' : ''}>Frame</option><option value="mosaik"${c.ind === 'mosaik' ? ' selected' : ''}>Mosaic</option><option value="aus"${c.ind === 'aus' ? ' selected' : ''}>No indicator</option></select>
        <select class="filter-select hv2-sel" id="hv2-dim" title="Colouring"><option value="tags"${c.dim === 'tags' ? ' selected' : ''}>by tags</option><option value="screening"${c.dim === 'screening' ? ' selected' : ''}>by screening</option></select></div>`;
    let koerper;
    if (!list.length) {
      const m = status === 'active' ? 'No query history found for this project.' : status === 'imported' ? 'Nothing imported yet. Use "Import list" above to read a .bib, .ris or .csv file into this project.' : status === 'archived' ? 'No archived queries.' : 'Trash is empty.';
      koerper = `<p style="color:var(--text-faint)">${esc(m)}</p>`;
    } else {
      koerper = `<div class="hv2-list">${list.map(({ run, rawIndex }) => {
        const v = verteilung(run, pd, c.dim), count = run.count || (run.results ? run.results.length : 0), dbk = DB[(run.view || 'scopus').toLowerCase()] || ['scopus', run.view || 'Scopus'];
        const q = (run.query || '').replace(/\s+/g, ' '), res = Array.isArray(run.results) ? run.results : [];
        const ind = c.ind === 'ring' ? `<div class="hv2-ind">${ring(v, c.layout === 'liste' ? 44 : 76)}</div>` : c.ind === 'mosaik' ? `<div class="hv2-ind">${mosaik(v)}</div>` : '';
        const stil = c.ind === 'rahmen' ? ` style="${esc(rahmenStil(v))}"` : '';
        const vorschau = res.slice(0, 30).map(r => { const a = ((pd.globalTags || {})[r.eid]) || {}, hex = (pd.tagsConfig || {})[a.color] || ''; return `<div class="history-result-item"><div class="history-result-dot"${hex ? ` style="background:${esc(hex)}"` : ''}></div><div class="history-result-title">${esc(r.title)}</div><div class="history-result-year">${esc(r.date ? r.date.slice(0, 4) : '')}</div></div>`; }).join('');
        return `<article class="hv2-item${SEL.has(rawIndex) ? ' sel' : ''}" data-index="${rawIndex}" data-imported="${run.imported ? 'true' : 'false'}" draggable="true"${stil}>
          <label class="hv2-ck"><input type="checkbox" data-sel="${rawIndex}"${SEL.has(rawIndex) ? ' checked' : ''} aria-label="Select"></label>${ind}
          <div class="hv2-main" data-hist="${rawIndex}"><div class="hv2-top"><span class="hv2-zeit">${esc(run.timestamp)}</span><span class="badge badge-source badge-source-${esc(dbk[0])}">${esc(dbk[1])}</span><span class="history-count">${count} result${count !== 1 ? 's' : ''}</span></div>
            <div class="hv2-q">${esc(q) || '<i>—</i>'}</div>${c.ind === 'balken' ? balken(v) : ''}<div class="hv2-legs">${c.ind === 'aus' ? '' : legende(v)}</div></div>
          <div class="hv2-akt"><button type="button" class="hv2-b" data-a="show" data-i="${rawIndex}" title="${`Show these ${count} in Articles`}" aria-label="Show in Articles">${I('articles')}</button><button type="button" class="hv2-b" data-a="copy" data-i="${rawIndex}" data-query="${esc(run.query || '')}" title="Copy query" aria-label="Copy query">${I('copy')}</button>${akt.map(a => knopf(a, rawIndex)).join('')}</div>
          <div class="hv2-det"><pre>${esc(run.query)}</pre><div class="history-results-list">${vorschau}${res.length > 30 ? `<div class="hv2-mehr">${`and ${res.length - 30} more`}</div>` : ''}</div></div></article>`;
      }).join('')}</div>`;
    }
    container.innerHTML = `<div class="history-view hv2" data-layout="${c.layout}" data-ind="${c.ind}">${kopf}${koerper}</div>`;
    binden(container, status, c);
  }

  const bestaetige = (titel, text, ok, gef) => (V.confirmDialog ? V.confirmDialog({ title: titel, message: text, confirmLabel: ok, danger: !!gef }) : Promise.resolve(window.confirm(titel + '\n' + text)));
  const fn = { trash: 'trashHistoryQuery', archive: 'archiveHistoryQuery', restore: 'restoreHistoryQuery', 'delete-forever': 'permanentlyDeleteHistoryQuery' };
  async function stapel(aktion, indizes, status) {
    if (!indizes.length) return;
    if (aktion === 'delete-forever') {
      const ok = await bestaetige('Delete permanently?', `${indizes.length === 1 ? 'This query and its' : `${indizes.length} queries and their`} saved results are removed.\nThis cannot be undone.`, 'Delete permanently', true);
      if (!ok) return;
    }
    busy = true; let fehler = 0;
    try { const reihe = aktion === 'delete-forever' ? [...indizes].sort((a, b) => b - a) : indizes; for (const i of reihe) { try { await SLRApp[fn[aktion]](i); } catch (e) { fehler++; } } }
    finally { busy = false; SEL.clear(); }
    if (SLRApp.showToast && indizes.length > 1) SLRApp.showToast(fehler ? `${indizes.length - fehler} of ${indizes.length} done.` : `${indizes.length} queries done.`, !!fehler);
    SLRApp.setHistoryStatusFilter(status);
  }
  function binden(container, status, c) {
    const wurzel = container.querySelector('.hv2'), neu = () => SLRApp.setHistoryStatusFilter(status);
    container.querySelectorAll('.hist-tab').forEach(b => b.addEventListener('click', () => SLRApp.setHistoryStatusFilter(b.dataset.tab)));
    const sort = container.querySelector('#history-sort'); if (sort) sort.addEventListener('change', e => SLRApp.setHistorySortDir(e.target.value));
    const ib = container.querySelector('#history-import-btn'), ii = container.querySelector('#history-import-input');
    if (ib && ii) { ib.addEventListener('click', () => ii.click()); ii.addEventListener('change', () => { const f = ii.files && ii.files[0]; ii.value = ''; if (f) SLRApp.importQueryFile(f); }); }
    container.querySelector('#hv2-ind').addEventListener('change', e => { const o = cfg(); o.ind = e.target.value; sichern(o); neu(); });
    container.querySelector('#hv2-dim').addEventListener('change', e => { const o = cfg(); o.dim = e.target.value; sichern(o); neu(); });
    wurzel.addEventListener('click', async e => {
      const t = e.target;
      const lay = t.closest('.hv2-t'); if (lay) { const o = cfg(); o.layout = lay.dataset.layout; sichern(o); neu(); return; }
      if (t.closest('[data-selall]')) { const an = t.closest('[data-selall]').checked; wurzel.querySelectorAll('[data-sel]').forEach(b => { const i = +b.dataset.sel; if (an) SEL.add(i); else SEL.delete(i); }); neu(); return; }
      const ck = t.closest('[data-sel]'); if (ck) { const i = +ck.dataset.sel; if (ck.checked) SEL.add(i); else SEL.delete(i); neu(); return; }
      const bulk = t.closest('[data-bulk]'); if (bulk) { const a = bulk.dataset.bulk; if (a === 'leeren') { const all = [...wurzel.querySelectorAll('.hv2-item')].map(x => +x.dataset.index); stapel('delete-forever', all, status); } else stapel(a, [...SEL], status); return; }
      const b = t.closest('[data-a]');
      if (b) {
        e.stopPropagation(); const a = b.dataset.a, i = +b.dataset.i;
        if (a === 'show') SLRApp.showArticlesForQuery(i);
        else if (a === 'copy') { try { if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.query || ''); } catch (_) { /* ignore */ } const v = b.innerHTML; b.innerHTML = I('check'); setTimeout(() => { b.innerHTML = v; }, 1200); }
        else if (a === 'delete-forever') stapel('delete-forever', [i], status);
        else { SEL.delete(i); SLRApp[fn[a]](i); }
        return;
      }
      const m = t.closest('[data-hist]'); if (m && !t.closest('a,button,label')) m.closest('.hv2-item').classList.toggle('offen');
    });
    const MOVE = { active: 'restoreHistoryQuery', archived: 'archiveHistoryQuery', trashed: 'trashHistoryQuery' }; let drag = null, dragImp = false;
    wurzel.querySelectorAll('.hv2-item[draggable="true"]').forEach(k => { k.addEventListener('dragstart', ev => { drag = +k.dataset.index; dragImp = k.dataset.imported === 'true'; k.classList.add('is-dragging'); try { ev.dataTransfer.setData('text/plain', String(drag)); } catch (_) { /* ignore */ } if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'; }); k.addEventListener('dragend', () => { drag = null; k.classList.remove('is-dragging'); container.querySelectorAll('.hist-tab').forEach(x => x.classList.remove('drop-target')); }); });
    container.querySelectorAll('.hist-tab').forEach(tb => { const f = MOVE[tb.dataset.tab], ok = () => drag !== null && f && tb.dataset.tab !== status && !(dragImp && tb.dataset.tab === 'active'); tb.addEventListener('dragover', ev => { if (!ok()) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; tb.classList.add('drop-target'); }); tb.addEventListener('dragleave', () => tb.classList.remove('drop-target')); tb.addEventListener('drop', ev => { if (!ok()) return; ev.preventDefault(); tb.classList.remove('drop-target'); const i = drag; drag = null; SLRApp[f](i); }); });
  }
})();
