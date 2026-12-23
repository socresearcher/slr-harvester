/**
 * SLR Harvester Web — keyboard use of dialogs and menus.
 *
 * One place for what every dialog (.modal-overlay) and every pop-up menu
 * (.toolbar-popup-menu) needs, whichever module opens it:
 *   - the focus moves in when it opens and back to the opener when it closes
 *   - Tab stays inside a dialog
 *   - Esc closes; arrow keys, Home and End move through a menu
 *   - a second click on the button that opened a menu closes it again
 * Loaded before the modules that open dialogs, so its key handler runs first.
 */
(function () {
  'use strict';
  const FOCUS = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';
  const seen = e => !!e && e.isConnected && e.getClientRects().length > 0;
  const inside = root => [...root.querySelectorAll(FOCUS)].filter(e => seen(e) && !e.closest('[inert]'));
  const focus = e => { try { e.focus({ preventScroll: true }); } catch (_) { /* not focusable */ } };

  let last = null;                     // the control used last: Safari does not focus a clicked button
  const openers = new Map();           // dialog or menu -> the control that opened it
  document.addEventListener('focusin', e => { last = e.target; }, true);
  const used = e => { const b = e.target.closest && e.target.closest(FOCUS); if (b) last = b; };
  window.addEventListener('pointerdown', used, true);
  window.addEventListener('click', used, true);

  const dialogs = () => [...document.querySelectorAll('.modal-overlay:not(.hidden)')].filter(seen);
  const topDialog = () => dialogs().pop() || null;
  const menu = () => { const m = [...document.querySelectorAll('.toolbar-popup-menu')].filter(seen); return m.pop() || null; };

  function opened(el) {
    const isMenu = el.matches('.toolbar-popup-menu');
    const opener = last && !el.contains(last) ? last : null;
    openers.set(el, opener);
    if (isMenu) {
      const items = [...el.querySelectorAll('button')], choice = !items.length;
      if (!el.hasAttribute('role')) el.setAttribute('role', choice ? 'group' : 'menu');
      if (!choice) items.forEach(b => { if (!b.hasAttribute('role')) b.setAttribute('role', 'menuitem'); });
      if (opener) {
        if (choice && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', opener.title || opener.textContent.trim());
        opener.setAttribute('aria-haspopup', choice ? 'true' : 'menu'); opener.setAttribute('aria-expanded', 'true');
      }
    }
    // Later than the module's own focus call, which then keeps its choice
    setTimeout(() => {
      if (!seen(el) || el.contains(document.activeElement)) return;
      const list = inside(el), field = el.querySelector('[autofocus]') || (!isMenu && list.find(e => e.matches('input, select, textarea')));
      const target = field || list.find(e => !e.matches('.modal-header *')) || list[0];
      if (target) focus(target);
    }, 60);
  }
  function closed(el) {
    const opener = openers.get(el); openers.delete(el);
    if (opener && el.matches('.toolbar-popup-menu')) opener.setAttribute('aria-expanded', 'false');
    const now = document.activeElement;
    if (seen(opener) && (!now || now === document.body || !seen(now))) focus(opener);
  }
  function check() {
    const open = [...dialogs(), ...[...document.querySelectorAll('.toolbar-popup-menu')].filter(seen)];
    for (const el of [...openers.keys()]) if (!open.includes(el)) closed(el);
    for (const el of open) if (!openers.has(el)) opened(el);
  }
  function closeMenu(m) { m.remove(); check(); }

  function onKey(e) {
    const m = menu();
    if (m) {
      const items = inside(m), at = items.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const o = openers.get(m); closeMenu(m); if (seen(o)) focus(o); return; }
      if (e.key === 'Tab') { const o = openers.get(m); closeMenu(m); if (seen(o)) focus(o); return; }
      const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? items.length - 1 : at - 1, Home: 0, End: items.length - 1 }[e.key];
      if (to !== undefined && items.length) { e.preventDefault(); e.stopPropagation(); focus(items[(to + items.length) % items.length]); }
      return;
    }
    const d = topDialog(); if (!d) return;
    if (e.key === 'Tab') {
      const items = inside(d); if (!items.length) { e.preventDefault(); return; }
      const first = items[0], end = items[items.length - 1], now = document.activeElement;
      if (!d.contains(now)) { e.preventDefault(); focus(first); }
      else if (e.shiftKey && now === first) { e.preventDefault(); focus(end); }
      else if (!e.shiftKey && now === end) { e.preventDefault(); focus(first); }
    } else if (e.key === 'Escape' && d.id === 'modal-overlay') {
      // The other dialogs close themselves. A dialog without a close button wants an answer and stays.
      const x = d.querySelector('.modal-header button[aria-label]');
      e.preventDefault(); e.stopPropagation(); if (x) x.click();
    }
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('click', e => {
    const m = menu(); if (!m) return; const o = openers.get(m);
    if (o && o.contains(e.target) && !m.contains(e.target)) { e.preventDefault(); e.stopPropagation(); closeMenu(m); }
  }, true);

  const start = () => {
    const w = new MutationObserver(check); w.observe(document.body, { childList: true });
    const main = document.getElementById('modal-overlay'); if (main) w.observe(main, { attributes: true, attributeFilter: ['class'], childList: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
