/**
 * SLR Harvester Web — export, import and deletion of whole projects.
 *
 * The dialogs around js/project-format.js. Export writes one JSON file; import
 * shows what the file contains and what it would change before anything is
 * stored. Works in a local folder and with Cloud Sync, so a project can move
 * between browsers, folders and accounts. Nothing is sent anywhere.
 *
 * Global: window.SLRTransfer
 */
window.SLRTransfer = (() => {
  'use strict';
  const F = window.SLRProjectFormat;
  const app = () => window.SLRApp, st = () => app().state, I = window.SLRIcons;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const num = n => Number(n || 0).toLocaleString((window.SLRLang && SLRLang.l) || 'en');
  const DB = { scopus: 'Scopus', pubmed: 'PubMed', openalex: 'OpenAlex', crossref: 'Crossref', doaj: 'DOAJ', import: 'Imported lists' };
  const cloud = () => SLRData.getBackend() === 'cloud';
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ── Dialog frame ──────────────────────────────────────────────────────────
  function dialog(title, body, foot) {
    const el = document.createElement('div');
    el.className = 'modal-overlay';
    el.innerHTML = `
      <div class="modal pt-modal" role="dialog" aria-modal="true" aria-labelledby="pt-title">
        <div class="modal-header"><h3 id="pt-title">${title}</h3>
          <button type="button" class="icon-btn" data-pt="close" aria-label="Close">${I.close}</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-error" role="alert"></div>
        <div class="modal-footer">${foot}</div>
      </div>`;
    document.body.appendChild(el);
    const d = {
      el, busy: false, $: s => el.querySelector(s),
      close() { if (d.busy) return; el.remove(); document.removeEventListener('keydown', key, true); },
      error(m) { const e = el.querySelector('.modal-error'); e.textContent = m || ''; e.classList.toggle('visible', !!m); },
      work(on) { d.busy = on; el.querySelectorAll('button, input, select').forEach(x => { x.disabled = on; }); },
    };
    // dialog-keys.js handles Escape by clicking the close button; this one only
    // keeps a running import from being closed by it
    const key = e => { if (e.key === 'Escape' && d.busy) { e.stopImmediatePropagation(); e.preventDefault(); } };
    document.addEventListener('keydown', key, true);
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-pt="close"]')) d.close(); });
    return d;
  }
  const check = (key, on, label, count, hint, off) => `
    <label class="pt-check${off ? ' is-off' : ''}"><input type="checkbox" data-opt="${key}"${on && !off ? ' checked' : ''}${off ? ' disabled' : ''}>
      <span><span class="pt-check-l"><b>${label}</b> <span class="pt-n">${num(count)}</span></span>${hint ? `<small>${hint}</small>` : ''}</span></label>`;
  const options = d => Object.fromEntries([...d.el.querySelectorAll('[data-opt]')].map(x => [x.dataset.opt, x.checked]));
  const projectOf = folder => st().projects.find(p => p.workspace_folder === folder);

  // ── Export ────────────────────────────────────────────────────────────────
  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function fileName(name) {
    const base = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).toLowerCase() || 'project';
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${base}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.slr.json`;
  }

  function exportProject(folder) {
    const project = projectOf(folder), data = folder === st().currentFolder && st().projectData || st().allProjectData[folder];
    if (!project || !data) { app().showToast('The project is still loading. Try again in a moment.', true); return; }
    const n = F.inventory(data);
    const d = dialog('Export project', `
      <p class="pt-name" data-notr>${esc(project.name)}</p>
      <p class="pt-lead">One file with all queries, filters and hits, for another browser, folder or account.</p>
      <div class="pt-counts"><span><b>${num(n.queries)}</b> <span>Queries</span></span><span><b>${num(n.records)}</b> <span>Records</span></span></div>
      <fieldset class="pt-set"><legend>Also include</legend>
        ${check('abstracts', true, 'Abstracts', n.abstracts, 'Publishers may hold rights to them. Leave them out if you publish the file.', !n.abstracts)}
        ${check('screening', true, 'Screening decisions', n.screening, '', !n.screening)}
        ${check('tags', true, 'Tags', n.tags, '', !n.tags && !Object.keys(data.tagsConfig || {}).some(k => k !== 'None'))}
        ${check('library', true, 'Library data', n.library, 'Your corrections, keywords and collections.', !n.library)}
        ${check('notes', false, 'Notes and comments', n.notes, 'Off by default, because they may contain personal remarks.', !n.notes)}
      </fieldset>
      <p class="pt-hint">Never included: API keys, your account, attached files.</p>`,
      `<button type="button" class="btn-secondary" data-pt="close">Cancel</button>
       <button type="button" class="btn-primary" data-pt="go">${I.download} Download file</button>`);
    d.$('[data-pt="go"]').addEventListener('click', () => {
      try {
        const doc = F.build({ project, data, strategy: SLRQueryBuilder.getDraft(folder), app: 'SLR Harvester Web ' + SLRViews.VERSION }, options(d));
        download(fileName(project.name), JSON.stringify(doc, null, 1));
        d.close(); app().showToast('Project exported.', false);
      } catch (e) { d.error(e && e.message || String(e)); }
    });
  }

  // ── Import ────────────────────────────────────────────────────────────────
  async function importProject() {
    if (!SLRData.hasWorkspace()) { await app().connectWorkspace(); if (!SLRData.hasWorkspace()) return; }
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json';
    input.addEventListener('change', () => { if (input.files && input.files[0]) void readFile(input.files[0]); });
    input.click();
  }

  async function readFile(file) {
    let r;
    try { r = file.size > F.MAX_BYTES ? { errors: ['The file is larger than 200 MB.'] } : F.parse(await file.text()); }
    catch (e) { r = { errors: [e && e.message || String(e)] }; }
    if (!r.project) {
      dialog('Import project', `<p class="pt-lead">This file cannot be imported.</p><ul class="pt-warn">${r.errors.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`,
        '<button type="button" class="btn-primary" data-pt="close">Close</button>');
      return;
    }
    preview(r);
  }

  /** The project as chosen in the dialog: parts that are switched off are left out. */
  function reduce(project, o) {
    const p = Object.assign({}, project, { annotations: {} });
    for (const [id, a] of Object.entries(project.annotations)) {
      const b = {};
      for (const k of Object.keys(a)) {
        if (['selected', 'corpus', 'excluded'].includes(k)) { if (o.screening) b[k] = a[k]; }
        else if (k === 'color' || k === 'tag') { if (o.tags) b[k] = a[k]; }
        else if (o.notes) b[k] = a[k];
      }
      if (Object.keys(b).length) p.annotations[id] = b;
    }
    if (!o.tags) { p.tagsConfig = { None: '' }; p.tagAliases = {}; }
    if (!o.library && !o.notes || cloud()) p.library = null;
    else if (p.library) {
      const items = {};
      for (const [id, it] of Object.entries(p.library.items)) items[id] = { meta: o.library ? it.meta : {}, kw: o.library ? it.kw : [], coll: o.library ? it.coll : [], notes: o.notes ? it.notes : [], annots: o.notes ? it.annots : [], files: [], ...(o.library && it.src ? { src: it.src } : {}) };
      const strip = m => { const x = Object.assign({}, m); if (x.backup && !o.notes) x.backup = Object.assign({}, x.backup, { notes: [], annots: [] }); return x; };
      p.library = { v: 1, items, collections: o.library ? p.library.collections : [], merged: o.library ? Object.fromEntries(Object.entries(p.library.merged).map(([k, m]) => [k, strip(m)])) : {}, ignoreDup: o.library ? p.library.ignoreDup : [] };
    }
    return p;
  }

  function freeName(name) {
    const have = new Set(st().projects.map(p => String(p.name).trim().toLowerCase()));
    if (!have.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!have.has(`${name} (${i})`.toLowerCase())) return `${name} (${i})`;
  }

  function preview({ project, summary: s, warnings }) {
    const targets = st().projects.filter(p => st().allProjectData[p.workspace_folder])
      .map(p => ({ p, same: F.similar(st().allProjectData[p.workspace_folder], project) }))
      .sort((a, b) => b.same - a.same || (b.p.workspace_folder === st().currentFolder) - (a.p.workspace_folder === st().currentFolder));
    const twin = targets.find(t => t.same);
    const date = project.exportedAt && !isNaN(Date.parse(project.exportedAt)) ? new Date(project.exportedAt).toLocaleDateString((window.SLRLang && SLRLang.l) || 'en') : '';
    const noLibrary = cloud() && project.library;
    const d = dialog('Import project', `
      <p class="pt-name" data-notr>${esc(project.name)}</p>
      <p class="pt-lead"><span>From the file:</span> <span data-notr>${esc(s.databases.map(x => DB[x] || x).join(', '))}${date ? ` · ${esc(date)}` : ''}</span></p>
      <div class="pt-counts"><span><b>${num(s.queries)}</b> <span>Queries</span></span><span><b>${num(s.records)}</b> <span>Records</span></span></div>
      ${warnings.length ? `<ul class="pt-warn">${warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      <fieldset class="pt-set"><legend>Take over</legend>
        ${check('screening', true, 'Screening decisions', s.screening, '', !s.screening)}
        ${check('tags', true, 'Tags', s.tags, '', !s.tags)}
        ${check('library', true, 'Library data', s.library, noLibrary ? 'Needs a local folder. With Cloud Sync it is left out.' : '', !s.library || noLibrary)}
        ${check('notes', true, 'Notes and comments', s.notes, '', !s.notes)}
      </fieldset>
      <fieldset class="pt-set"><legend>Destination</legend>
        <label class="pt-check"><input type="radio" name="pt-to" value="new" checked><span><span class="pt-check-l"><b>New project</b></span></span></label>
        <input class="form-input" id="pt-new-name" type="text" maxlength="80" aria-label="Project title" value="${esc(freeName(project.name))}">
        ${targets.length ? `
        <label class="pt-check"><input type="radio" name="pt-to" value="add"><span><span class="pt-check-l"><b>Add to an existing project</b></span></span></label>
        <select class="filter-select" id="pt-target" aria-label="Existing project" data-notr>${targets.map(t => `<option value="${esc(t.p.workspace_folder)}">${esc(t.p.name)}</option>`).join('')}</select>` : ''}
      </fieldset>
      <p class="pt-hint" id="pt-effect" role="status"></p>`,
      `<button type="button" class="btn-secondary" data-pt="close">Cancel</button>
       <button type="button" class="btn-primary" data-pt="go">Import</button>`);

    const mode = () => d.$('[name="pt-to"]:checked').value;
    const plan = () => F.merge(st().allProjectData[d.$('#pt-target').value], reduce(project, options(d)));
    const effect = () => {
      const add = mode() === 'add', out = d.$('#pt-effect');
      d.$('#pt-new-name').hidden = add; if (d.$('#pt-target')) d.$('#pt-target').hidden = !add;
      if (!add) {
        out.innerHTML = twin ? `<span>${twin.same === s.queries ? 'All queries of this file are already in this project:' : 'Some queries of this file are already in this project:'}</span> <b data-notr>${esc(twin.p.name)}</b>` : '';
        return;
      }
      const r = plan().report;
      const row = (label, a, b) => `<tr><th scope="row">${label}</th><td>${num(a)}</td><td>${num(b)}</td></tr>`;
      out.innerHTML = `<table class="pt-table"><thead><tr><td></td><th scope="col">New</th><th scope="col">Already there</th></tr></thead><tbody>${row('Queries', r.queriesNew, r.queriesKnown)}${row('Records', r.recordsNew, r.recordsKnown)}</tbody></table>
        <span>Nothing is stored twice. Your own decisions and tags stay as they are; only open records take over the imported ones.</span>`;
    };
    d.el.addEventListener('change', effect);
    d.$('#pt-new-name').addEventListener('keydown', e => { if (e.key === 'Enter') d.$('[data-pt="go"]').click(); });
    effect();

    d.$('[data-pt="go"]').addEventListener('click', async () => {
      const add = mode() === 'add', name = d.$('#pt-new-name').value.trim(), folder = add ? d.$('#pt-target').value : '';
      if (!add && !name) { d.error('Project name is required.'); return; }
      const chosen = reduce(project, options(d));
      d.error(''); d.work(true);
      try {
        const done = add ? await storeInto(folder, chosen) : await storeNew(name, chosen);
        await app().reloadProjects();
        d.busy = false; d.close();
        await app().openProject(done.folder);
        app().showToast(add && !done.report.queriesNew ? 'All queries were already there. Decisions, tags and notes were added where they were missing.' : 'Project imported.', false);
      } catch (e) {
        d.work(false); effect();
        d.error(`${e && e.message || e}`);
      }
    });
  }

  async function writeLibrary(folder, lib) {
    if (!lib || cloud() || !window.SLRLit) return;
    await SLRLit.schreibenText(await SLRLit.projDir(folder), 'slr_library.json', JSON.stringify(lib));
  }

  /** The search log comes last: until it is written, a failed import shows no records. */
  async function write(folder, m, icon) {
    await SLRData.saveTagsConfig(folder, m.tagsConfig);
    if (Object.keys(m.tagAliases).length) await SLRData.saveTagAliases(folder, m.tagAliases);
    if (Object.keys(m.annotations).length) await SLRData.bulkUpdateAnnotations(folder, m.annotations);
    if (m.terms.length) await SLRData.saveQueryTerms(folder, m.terms);
    await writeLibrary(folder, m.library);
    if (icon) { try { await SLRData.saveProjectIcon(folder, icon); } catch (_) { /* cloud database without the icon column */ } }
    await SLRData.rewriteSearchLog(folder, m.runs);
  }

  async function storeNew(name, project) {
    // Folders are named by the second; two projects must not share one
    const d = new Date(), p = n => String(n).padStart(2, '0');
    const now = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    if (st().projects.some(x => x.workspace_folder >= now)) await wait(1100);
    const folder = await SLRData.createProject(name, project.description);
    try { await write(folder, F.merge({ tagsConfig: { None: '' } }, project), project.icon); }
    catch (e) { try { await SLRData.deleteProject(folder); } catch (_) { /* the first error counts */ } throw e; }
    if (project.strategy) SLRQueryBuilder.setDraft(folder, project.strategy);
    return { folder, report: { queriesNew: project.runs.length } };
  }

  async function storeInto(folder, project) {
    // Read the target again: another tab may have changed it since the preview
    const fresh = await SLRData.loadProjectData(folder), m = F.merge(fresh, project);
    await write(folder, m, null);
    if (project.strategy && !SLRQueryBuilder.getDraft(folder)) SLRQueryBuilder.setDraft(folder, project.strategy);
    return { folder, report: m.report };
  }

  // ── Delete ────────────────────────────────────────────────────────────────
  function deleteProject(folder) {
    const project = projectOf(folder); if (!project) return;
    const n = F.inventory(st().allProjectData[folder]);
    const d = dialog('Delete project', `
      <p class="pt-name" data-notr>${esc(project.name)}</p>
      <div class="pt-counts"><span><b>${num(n.queries)}</b> <span>Queries</span></span><span><b>${num(n.records)}</b> <span>Records</span></span><span><b>${num(n.notes)}</b> <span>Notes</span></span>${n.files ? `<span><b>${num(n.files)}</b> <span>Attached files</span></span>` : ''}</div>
      <p class="pt-lead">${cloud() ? 'The project is deleted from your account.' : 'The project folder is deleted from your disk, including attached files. It does not go to the recycle bin.'} <b>This cannot be undone.</b></p>`,
      `<button type="button" class="btn-secondary pt-left" data-pt="export">Export first</button>
       <button type="button" class="btn-secondary" data-pt="close">Cancel</button>
       <button type="button" class="btn-danger" data-pt="go">Delete</button>`);
    d.$('[data-pt="export"]').addEventListener('click', () => { d.close(); exportProject(folder); });
    d.$('[data-pt="go"]').addEventListener('click', async () => {
      d.error(''); d.work(true);
      try { await app().deleteProject(folder); d.busy = false; d.close(); app().showToast('Project deleted.', false); }
      catch (e) { d.work(false); d.error(e && e.message || String(e)); }
    });
    setTimeout(() => { const b = d.$('.modal-footer [data-pt="close"]'); if (b) b.focus(); }, 30);
  }

  // One listener for the buttons the Projects view draws
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-transfer]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const w = b.dataset.transfer, folder = b.dataset.transferFolder;
    if (w === 'import') void importProject(); else if (w === 'export') exportProject(folder); else if (w === 'delete') deleteProject(folder);
  }, true);

  return { exportProject, importProject, deleteProject, readFile };
})();
