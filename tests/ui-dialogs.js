/**
 * Keyboard check of dialogs and menus (js/dialog-keys.js).
 * Load tests/workspace.js first and open the synthetic workspace, then:
 *   await load('ui-dialogs.js'); await checkDialogs();
 * Returns the failures; an empty object means everything passed.
 */
(function () {
  'use strict';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const seen = e => !!e && e.isConnected && e.getClientRects().length > 0;
  const press = (key, shiftKey) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: !!shiftKey, bubbles: true, cancelable: true }));
  const open = () => [...document.querySelectorAll('.modal-overlay:not(.hidden), .toolbar-popup-menu')].filter(seen).pop();
  const button = re => [...document.querySelectorAll('#view-container button')].filter(seen).find(b => re.test(b.textContent));

  window.checkDialogs = async function () {
    const failures = {}; let checks = 0;
    const probe = async (name, find) => {
      const b = find(), no = (t, ok) => { checks++; if (!ok) (failures[name] = failures[name] || []).push(t); };
      no('button exists', seen(b)); if (!seen(b)) return;
      b.focus(); b.click(); await wait(350); const d = open(); no('opens', d); if (!d) return;
      const isMenu = d.matches('.toolbar-popup-menu');
      no('has a role', (d.getAttribute('role') || d.firstElementChild.getAttribute('role') || '').match(/dialog|menu|group/));
      no('focus moves in', d.contains(document.activeElement));
      const layout = window.checkLayout ? window.checkLayout(d) : {}; delete layout.ids; no('layout ' + JSON.stringify(layout), !Object.keys(layout).length);
      const items = [...d.querySelectorAll('button:not(:disabled), input:not(:disabled), select, textarea:not(:disabled), a[href], summary')].filter(seen);
      if (isMenu) { const now = document.activeElement; press('ArrowDown'); no('arrow key moves on', items.length < 2 || document.activeElement !== now && d.contains(document.activeElement)); }
      else { items[items.length - 1].focus(); press('Tab'); no('Tab stays inside', d.contains(document.activeElement) && document.activeElement !== items[items.length - 1]); }
      press('Escape'); await wait(300); no('Esc closes', !seen(d)); no('focus returns', document.activeElement === b);
      if (seen(d)) d.querySelector('.modal-header button')?.click();
      if (isMenu) { b.click(); await wait(200); b.click(); await wait(200); no('second click closes', !open()); }
      await wait(150);
    };
    const go = async v => { SLRApp.navigate(v); await wait(600); };
    await go('projects'); await probe('New project', () => button(/New Project|Neues Projekt|Nuevo proyecto/i));
    await go('search'); await probe('Query Creator', () => document.getElementById('search-qb-btn'));
    await go('articles'); for (const id of ['search-fields-toggle', 'fetch-menu-btn', 'tag-menu-btn', 'export-list-btn', 'lit-menu-btn']) await probe(id, () => document.getElementById(id));
    return { checks, failures };
  };
})();
