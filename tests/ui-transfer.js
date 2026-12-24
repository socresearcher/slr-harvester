/**
 * Export, import and deletion of projects through the real dialogs.
 * Load tests/workspace.js first and open the synthetic workspace, then:
 *   await load('ui-transfer.js'); await checkTransfer();
 * Works in any language. Returns the failures; an empty list means everything passed.
 * Creates and deletes projects, so it refuses to run outside the test workspace.
 */
(function () {
  'use strict';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms = 6000) => { for (let t = 0; t < ms; t += 50) { const v = f(); if (v) return v; await wait(50); } return null; };
  const st = () => SLRApp.state, dlg = () => document.querySelector('.pt-modal');
  const press = s => dlg().querySelector(s).click();
  const choose = (s, v) => { const e = dlg().querySelector(s); if (typeof v === 'boolean') e.checked = v; else e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
  const FOLDER = '20261120_100000';

  window.checkTransfer = async function () {
    if (!st().projects.some(p => p.workspace_folder === FOLDER && p.name === 'Test project')) throw new Error('Open the synthetic workspace first (tests/workspace.js)');
    if (window.testWorkspace && SLRData.getBackend() === 'local') await testWorkspace();      // start from the same data on every run
    const failures = []; let checks = 0;
    const yes = (ok, what) => { checks++; if (!ok) failures.push(what); };
    const layout = (what, root = dlg()) => {
      if (!window.checkLayout) return;
      const l = window.checkLayout(root); if (root) delete l.ids;
      yes(!Object.keys(l).length, what + ' layout ' + JSON.stringify(l));
      const r = root && root.getBoundingClientRect();
      if (r) yes(r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1, what + ' fits the window');
    };
    const view = pd => JSON.stringify(SLRData.getArticles(JSON.parse(JSON.stringify(pd))).map(a => [a._id, a.title, a.abstract || '', !!a.selected, !!a.corpus, a.color || 'None', a.tag || 'None', a.comment || '']).sort());

    // Catch the download instead of saving it
    let saved = null; const create = URL.createObjectURL, click = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = b => { saved = b; return 'blob:test'; };
    HTMLAnchorElement.prototype.click = function () { if (!this.download) click.call(this); };
    const exportFile = async set => { saved = null; SLRTransfer.exportProject(FOLDER); await wait(60); layout('export'); if (set) set(); press('[data-pt="go"]'); await wait(60); return new File([await saved.text()], 'x.slr.json'); };
    try {
      document.querySelectorAll('.slr-toast').forEach(t => t.remove());
      SLRApp.navigate('projects'); await wait(400);
      yes(document.querySelector('[data-transfer="import"]'), 'import button');
      yes(document.querySelectorAll('[data-transfer="export"]').length >= 2, 'export button on every card');
      layout('projects', null);

      // Colour of a project
      document.querySelector('.project-icon-frame').click(); await wait(100); layout('icon picker', document.querySelector('.project-icon-picker'));
      document.querySelector('.project-icon-picker [data-icon-color="#a855f7"]').click(); await wait(600);
      const coloured = st().projects.find(p => p.icon && p.icon.color === '#a855f7');
      yes(coloured && document.querySelector('.project-card.has-color'), 'colour is stored and shown');
      if (coloured) await SLRApp.setProjectIcon(coloured.workspace_folder, null);
      SLRApp.openProjectDetail(FOLDER); await wait(400); layout('project info', null);
      yes(document.querySelector('[data-transfer="delete"]'), 'delete button in the project info');
      SLRApp.navigate('projects'); await wait(400);

      const own = st().allProjectData[FOLDER], before = view(own), count = st().projects.length;
      const plain = JSON.parse(await (await exportFile()).text());
      yes(plain.contains.notes === false && !JSON.stringify(plain).includes(FOLDER), 'default export has no notes and no folder name');
      const file = await exportFile(() => { const n = dlg().querySelector('[data-opt="notes"]'); if (!n.disabled) choose('[data-opt="notes"]', true); });

      // Broken file
      await SLRTransfer.readFile(new File(['{"a":1}'], 'x.json')); await wait(60);
      yes(dlg() && dlg().querySelector('.pt-warn li') && !dlg().querySelector('[data-pt="go"]'), 'broken file is explained'); layout('error'); press('[data-pt="close"]');

      // As a new project
      await SLRTransfer.readFile(file); await until(dlg); layout('import');
      yes(dlg().querySelector('#pt-new-name').value === 'Test project (2)', 'free name proposed');
      yes(dlg().querySelector('#pt-effect').textContent.includes('Test project'), 'known queries are pointed out');
      press('[data-pt="go"]'); await until(() => !dlg());
      const copy = st().projects.find(p => p.name === 'Test project (2)');
      yes(copy && st().projects.length === count + 1, 'new project exists');
      yes(copy && await until(() => st().currentFolder === copy.workspace_folder), 'new project is open');
      if (copy) {
        const stored = await SLRData.loadProjectData(copy.workspace_folder);
        yes(view(stored) === before, 'same records, decisions, tags and comments');
        yes(stored.searchLog.map(r => r.query).join() === own.searchLog.map(r => r.query).join(), 'same queries');
      }

      // The same file into the same project changes nothing
      await SLRTransfer.readFile(file); await until(dlg);
      choose('[value="add"]', true); choose('#pt-target', FOLDER); layout('merge');
      const cells = [...dlg().querySelectorAll('.pt-table td')].map(x => x.textContent).filter(Boolean);
      yes(cells[0] === '0' && cells[2] === '0', 'preview: nothing new ' + cells.join('/'));
      press('[data-pt="go"]'); await until(() => !dlg());
      const after = await SLRData.loadProjectData(FOLDER);
      yes(view(after) === before && after.searchLog.length === own.searchLog.length, 'second import adds nothing');

      // Into another project
      const other = st().projects.find(p => ![FOLDER, copy && copy.workspace_folder].includes(p.workspace_folder)).workspace_folder;
      const n0 = (await SLRData.loadProjectData(other)).searchLog.length;
      await SLRTransfer.readFile(file); await until(dlg);
      choose('[value="add"]', true); choose('#pt-target', other); press('[data-pt="go"]'); await until(() => !dlg());
      const joined = await SLRData.loadProjectData(other);
      yes(joined.searchLog.length === n0 + own.searchLog.length, 'queries were added to the other project');

      // Delete
      if (copy) {
        document.querySelectorAll('.slr-toast').forEach(t => t.remove());
        SLRTransfer.deleteProject(copy.workspace_folder); await until(dlg); layout('delete');
        await wait(80); yes(dlg().contains(document.activeElement) && !document.activeElement.matches('.btn-danger'), 'focus is not on Delete');
        press('[data-pt="go"]'); await until(() => !dlg());
        yes(!st().projects.some(p => p.workspace_folder === copy.workspace_folder) && st().projects.length === count, 'project is gone from the list');
        const list = await SLRData.loadProjects(), items = Array.isArray(list) ? list : list.projects;
        yes(!items.some(p => p.workspace_folder === copy.workspace_folder), 'and from the storage');
      }
    } finally { URL.createObjectURL = create; HTMLAnchorElement.prototype.click = click; const d = dlg(); if (d) d.closest('.modal-overlay').remove(); }
    return { checks, failures };
  };
})();
