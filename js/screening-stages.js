/**
 * SLR Harvester Web — Screening stages in the three result lists.
 *
 * Initial shows what is still open, Selected what is not yet in the corpus. The
 * switch "Show all" brings the other entries back; the choice is kept in this
 * browser. The counts on the tabs follow the same rule. The PRISMA diagram is not
 * affected, it reads the full list. Annotations may carry "excluded" (screened
 * out); such entries do not count as open.
 *
 * Wraps SLRData.getArticles and the three list renderers of SLRViews.
 */
(function () {
  'use strict';
  const DE = (window.SLRLang ? SLRLang.de : false);
  const KEY = 'slr-show-all';
  const alle = () => { try { return localStorage.getItem(KEY) === '1'; } catch (_) { return false; } };
  const setze = an => { try { localStorage.setItem(KEY, an ? '1' : '0'); } catch (_) { /* ignore */ } };
  const zahl = n => Number(n || 0).toLocaleString(DE ? 'de' : 'en');
  const offen = a => !a.selected && !a.corpus && !a.excluded;

  // 1. getArticles: das Feld „excluded“ aus den Annotationen (auch unter einer Nebenkennung) als article.excluded
  const D = window.SLRData;
  if (D && !D.__stufen && typeof D.getArticles === 'function') {
    const orig = D.getArticles;
    D.getArticles = function (projectData) {
      const arts = orig.apply(this, arguments), g = (projectData && projectData.globalTags) || {};
      for (const a of arts) {
        let ex = !!(g[a._id] && g[a._id].excluded);
        if (!ex && Array.isArray(a._aliases)) for (const al of a._aliases) if (g[al] && g[al].excluded) { ex = true; break; }
        a.excluded = ex;
      }
      return arts;
    };
    D.__stufen = true;
  }

  // 2. Liste Initial: nur offene Einträge, außer „Alle zeigen“
  const V = window.SLRViews;
  if (V && !V.__stufen && typeof V.renderArticles === 'function') {
    const orig = V.renderArticles;
    V.renderArticles = function (container, articles, filter, projectData) {
      const voll = articles || [], rest = voll.filter(offen), zeigeAlle = alle() || !projectData;
      orig.call(this, container, zeigeAlle ? voll : rest, filter, projectData);
      try { leiste(container, voll, rest, zeigeAlle, 'articles'); } catch (e) { try { console.warn('[Stufen]', e); } catch (_) { /* ignore */ } }
    };
    V.__stufen = true;
  }

  if (V && typeof V.renderSelected === 'function' && !V.__stufenSel) {
    const origSel = V.renderSelected;
    V.renderSelected = function (container, articles, filter, projectData) {
      const voll = articles || [], zeigeAlle = alle() || !projectData;
      // aus: Selected ohne die schon im Corpus; an: auch die Corpus-Einträge (als gewählt geführt, damit die Liste sie zeigt)
      const liste = zeigeAlle ? voll.map(a => (a.corpus && !a.selected) ? Object.assign({}, a, { selected: true }) : a) : voll.filter(a => !a.corpus);
      origSel.call(this, container, liste, filter, projectData);
      try { leiste(container, voll, voll.filter(offen), zeigeAlle, 'selected'); } catch (e) { try { console.warn('[Stufen]', e); } catch (_) { /* ignore */ } }
    };
    V.__stufenSel = true;
  }

  if (V && typeof V.renderCorpus === 'function' && !V.__stufenCor) {      // Corpus bleibt, wie es ist; nur die Zahlen an den Reitern und der Schieberegler stehen auch hier
    const origCor = V.renderCorpus;
    V.renderCorpus = function (container, articles, filter, projectData) {
      origCor.apply(this, arguments);
      try { const voll = articles || []; leiste(container, voll, voll.filter(offen), alle() || !projectData, 'corpus'); } catch (e) { try { console.warn('[Stufen]', e); } catch (_) { /* ignore */ } }
    };
    V.__stufenCor = true;
  }

  function leiste(container, voll, rest, zeigeAlle, ansicht) {
    const tabs = container.querySelector('.results-tabs'); if (!tabs) return;
    const zaehl = (view, n) => { const c = tabs.querySelector(`[data-results-tab="${view}"] .results-count`); if (c) c.textContent = n; };
    const nSel = voll.filter(a => a.selected && !a.corpus).length, nCor = voll.filter(a => a.corpus).length;
    zaehl('articles', zeigeAlle ? voll.length : rest.length);
    zaehl('selected', zeigeAlle ? voll.filter(a => a.selected || a.corpus).length : nSel);
    zaehl('corpus', nCor);
    const nEx = voll.filter(a => a.excluded && !a.selected && !a.corpus).length;
    const el = document.createElement('label');
    el.className = 'stufen-alle';
    el.title = DE ? 'Aus: Initial zeigt nur Einträge, die noch nicht gescreent sind (nicht in Selected, Corpus oder ausgeschlossen), Selected nur die, die noch nicht im Corpus liegen. An: Initial zeigt auch die schon ausgewählten, Selected auch die schon dem Corpus zugeteilten Einträge.'
      : 'Off: Initial lists only entries that are not screened yet (not in Selected, Corpus or the excluded entries), Selected only those not yet in the Corpus. On: Initial also lists those already selected, Selected also those already assigned to the Corpus.';
    const info = ansicht === 'corpus' ? `${zahl(nCor)} ${DE ? 'im Corpus' : 'in corpus'}` : ansicht === 'selected' ? `${zahl(nSel)} ${DE ? 'ohne Corpus' : 'without corpus'} · ${zahl(nCor)} ${DE ? 'im Corpus' : 'in corpus'}` : `${zahl(rest.length)} ${DE ? 'offen von' : 'open of'} ${zahl(voll.length)}${nEx ? ` · ${zahl(nEx)} ${DE ? 'ausgeschlossen' : 'excluded'}` : ''}`;
    el.innerHTML = `<small>${info}</small><span>${DE ? 'Alle zeigen' : 'Show all'}</span><input type="checkbox" class="stufen-sw" role="switch" aria-checked="${zeigeAlle}"${zeigeAlle ? ' checked' : ''}>`;
    el.querySelector('input').addEventListener('change', e => { setze(e.target.checked); if (window.SLRApp) window.SLRApp.navigate(ansicht); });
    tabs.appendChild(el);
  }
})();
