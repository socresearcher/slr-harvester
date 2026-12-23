/**
 * SLR Harvester Web — Auto-tag schemes, precision and extra keywords.
 *
 * Schemes      Disciplines (the built-in rule list), Method (study design) and
 *              Themes (proposed from the articles of the open project). Each
 *              scheme keeps its own rule list in the settings (AutoTagSchemes);
 *              the rules of the active one stay in AutoTagRules, as before.
 * Precision    Balanced always assigns the best-scoring category. Strict leaves
 *              an article untagged when the score is low or a second category is
 *              almost as strong; the message after tagging gives their number.
 * Switching the scheme never changes existing tags.
 *
 * Hooks: app.js (rules, scoring) and views.js (panel above the rule list).
 * Global: window.SLRAutoTagPlus
 */
(function () {
  'use strict';

  const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

  /* Zusätzliche, bewusst eindeutige Schlagwörter für die eingebauten Disziplinen (nur die Standardliste; selbst bearbeitete Listen bleiben unberührt).
     Anlass: „Software Engineering“ als Zeitschrift ging an Engineering, weil „engineering“ stärker zählte als „software“. */
  const ZUSATZ = {
    'Computer Science': ['software engineering', 'source code', 'program repair', 'large language model', 'neural network', 'natural language processing', 'computer vision', 'data mining'],
    'Medicine & Health': ['clinical trial', 'oncolog', 'cardiolog', 'cardiovascular', 'surgical', 'epidemiolog'],
    'Psychology & Psychotherapy': ['psychiatr', 'mindfulness', 'anxiety disorder'],
    'Business & Economics': ['accounting', 'supply chain', 'human resource', 'consumer'],
    'Natural Sciences': ['quantum', 'astronomy', 'genom'],
    'Law & Policy': ['court', 'judicial', 'litigation', 'constitutional'],
    'Philosophy': ['moral philosophy', 'normative theory'],
    'Social Sciences': ['inequality', 'demograph']
  };
  function ergaenzen(regeln) {
    regeln.forEach(r => { const z = ZUSATZ[r.tag]; if (z) z.forEach(k => { if (!r.keywords.includes(k)) r.keywords.push(k); }); });
  }

  /* ---- Schemata ---- */
  const STRENGE = { balanced: 'Balanced', strict: 'Strict' };
  const hier = { schema: 'disziplinen', strenge: 'balanced', regeln: {}, unsicher: 0 };

  const R = (tag, hex, keywords) => ({ tag, color: tag, hex, keywords });
  const METHODE = () => [
    R('Systematic Review', '#4C78A8', ['systematic review', 'systematic literature', 'meta analysis', 'meta analytic', 'scoping review', 'umbrella review', 'literature review', 'review of the literature', 'mapping study', 'bibliometric', 'research agenda', 'state of the art', 'evidence synthesis', 'narrative review', 'integrative review']),
    R('Qualitative Study', '#F58518', ['qualitative', 'interview', 'grounded theory', 'ethnograph', 'thematic analysis', 'focus group', 'phenomenolog', 'lived experience', 'discourse analysis', 'content analysis', 'narrative inquiry', 'semi structured', 'participant observation']),
    R('Quantitative Study', '#54A24B', ['quantitative', 'survey', 'questionnaire', 'regression', 'panel data', 'cross sectional', 'longitudinal', 'structural equation', 'econometric', 'statistical analysis', 'respondents', 'cohort', 'sample of', 'empirical evidence', 'correlation']),
    R('Experiment / Trial', '#E45756', ['randomized', 'randomised', 'controlled trial', 'experiment', 'field experiment', 'quasi experiment', 'a b test', 'user study', 'participants were', 'intervention']),
    R('Case Study', '#B279A2', ['case study', 'case studies', 'action research', 'multiple case', 'single case', 'comparative case', 'in depth case']),
    R('Modelling / Simulation', '#72B7B2', ['simulation', 'agent based', 'computational model', 'system dynamics', 'numerical', 'monte carlo', 'mathematical model', 'optimization', 'optimisation', 'stochastic', 'forecasting model']),
    R('Conceptual / Theoretical', '#9D755D', ['conceptual', 'theoretical framework', 'we argue', 'essay', 'position paper', 'commentary', 'viewpoint', 'critical analysis', 'theory building', 'perspective', 'propose a framework', 'conceptual framework', 'this paper argues', 'reflection on']),
    R('Technical Method / Tool', '#BAB0AC', ['we propose', 'novel method', 'novel approach', 'algorithm', 'prototype', 'implementation', 'architecture', 'deep learning', 'benchmark', 'we present a', 'toolkit', 'we develop', 'proof of concept'])
  ];
  const PALETTE = ['#4C78A8', '#F58518', '#54A24B', '#E45756', '#B279A2', '#72B7B2', '#9D755D', '#EECA3B', '#FF9DA6', '#79706E', '#86BCB6', '#D67195', '#8CD17D', '#B6992D'];

  /* ---- Themen aus dem Korpus ---- */
  const STOP = new Set(('a about above across after again against all almost also although always among an and any are as at be because been before being between both but by can could did do does doing done during each either else even every few for from further had has have having he her here how however if in into is it its itself just may might more most much must no nor not of on one only or other our out over own per rather same shall she should since so some such than that the their them then there these they this those through thus to too toward towards under until up upon us use used uses using very via was we well were what when where whether which while who whom why will with within without would yet you your ' +
    'study studies paper papers article articles research researchers analysis analyses analyze analyse results result findings finding approach approaches based method methods methodology review literature data work works present presents presented propose proposed show shows shown found find new novel several various important role case effect effects impact impacts different significant significantly potential increasingly increase high higher low lower large two three first second three also including include includes provide provides provided examine examines examined investigate investigates investigated explore explores explored discuss discusses discussed development develop developed process processes level levels factor factors context contexts implications implication practical theoretical empirical evidence overall focus focuses focused identify identifies identified understanding understand related relationship relationships type types ways way part order terms term number set sets key main current existing recent literature purpose aim aims objective objectives conclusion conclusions background introduction abstract design designed paper')
    .split(/\s+/).filter(Boolean));
  const stamm = w => (w.length > 4 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) ? w.replace(/(ies)$/, 'y').replace(/s$/, '') : w;

  function themenVorschlag(artikel, anzahl) {
    const N = artikel.length; if (N < 8) return { fehler: 'Too few articles (at least 8) to find themes.' };
    const kandidaten = new Map();     // stamm -> { text, docs:Set, titel:Set, anz:int, freq:Map(originalform -> n), gram }
    const vermerke = (key, gram, original, d, imTitel) => {
      let k = kandidaten.get(key); if (!k) kandidaten.set(key, k = { key, gram, docs: new Set(), titel: new Set(), freq: new Map() });
      k.docs.add(d); if (imTitel) k.titel.add(d); k.freq.set(original, (k.freq.get(original) || 0) + 1);
    };
    artikel.forEach((a, d) => {
      [[a.title, true], [a.abstract, false]].forEach(([text, imTitel]) => {
        const tok = norm(text).split(' ').filter(Boolean);
        for (let i = 0; i < tok.length; i++) {
          const w = tok[i], ok = x => x.length >= 3 && !STOP.has(x) && !/^\d+$/.test(x);
          if (!ok(w)) continue;
          vermerke(stamm(w), 1, w, d, imTitel);
          const v = tok[i + 1]; if (v && ok(v)) vermerke(stamm(w) + ' ' + stamm(v), 2, w + ' ' + v, d, imTitel);
        }
      });
    });
    const unten = Math.max(3, Math.round(N * 0.03)), oben = N * 0.4;
    const liste = [...kandidaten.values()].filter(k => k.docs.size >= unten && k.docs.size <= oben).map(k => ({ ...k, idf: Math.log(N / k.docs.size), gew: (k.gram === 2 ? 1.5 : 1) }));
    const abgedeckt = new Set(), gewaehlt = [];
    const max = Math.max(3, Math.min(14, anzahl || 8));
    while (gewaehlt.length < max) {
      let best = null, bg = 0;
      for (const k of liste) {
        if (gewaehlt.includes(k)) continue;
        let neu = 0, neuT = 0; k.docs.forEach(d => { if (!abgedeckt.has(d)) { neu++; if (k.titel.has(d)) neuT++; } });
        if (neu < 2) continue;                                            // ein Thema muss mindestens zwei bisher nicht abgedeckte Artikel gewinnen
        const g = (neu + neuT * 0.5) * k.idf * k.gew;
        // Überschneidung mit schon gewählten Themen (Kernwort in Wortgruppe) vermeiden
        if (gewaehlt.some(x => x.key.includes(k.key) || k.key.includes(x.key))) continue;
        if (g > bg) { bg = g; best = k; }
      }
      if (!best || bg < 3) break;
      gewaehlt.push(best); best.docs.forEach(d => abgedeckt.add(d));
    }
    if (!gewaehlt.length) return { fehler: 'No distinct themes found in these articles.' };
    const schoen = k => { const f = [...k.freq.entries()].sort((a, b) => b[1] - a[1])[0][0]; return f.replace(/\b\w/g, c => c.toUpperCase()); };
    const regeln = gewaehlt.map((k, i) => {
      const name = schoen(k), begleiter = [];
      // Begleitbegriffe: Wörter, die in mindestens 60 % der Artikel des Themas vorkommen, aber nicht überall
      liste.filter(x => x !== k && x.gram === 1 && x.docs.size <= k.docs.size * 2.2).forEach(x => { let ueber = 0; x.docs.forEach(d => { if (k.docs.has(d)) ueber++; }); if (ueber / k.docs.size >= 0.6 && ueber / x.docs.size >= 0.5) begleiter.push([x.key, ueber / x.docs.size]); });
      begleiter.sort((a, b) => b[1] - a[1]);
      const kw = [k.key, ...begleiter.slice(0, 3).map(b => b[0])];
      return { tag: name, color: name, hex: PALETTE[i % PALETTE.length], keywords: kw };
    });
    return { regeln, abgedeckt: abgedeckt.size, gesamt: N };
  }

  /* ---- Entscheidung: Balanced oder Strict ---- */
  function entscheide(best, alle) {
    if (!best) return null;
    if (hier.strenge !== 'strict') return { color: best.color, tag: best.tag };
    const rest = (alle || []).filter(x => x.color !== best.color).map(x => x.score).sort((a, b) => b - a), zweit = rest[0] || 0;
    if (best.score < 6 || best.score < zweit * 1.35) { hier.unsicher++; return null; }
    return { color: best.color, tag: best.tag };
  }

  /* ---- Laden und Speichern: im Konfigurationsspeicher der App. Cloud Sync hat dafür keine Spalten; dort merkt sich der Browser Schema und Strenge. ---- */
  const LOKAL = 'slr-autotag-scheme';
  const cloud = () => { try { return SLRData.getBackend() === 'cloud'; } catch (_) { return false; } };
  function laden(config) {
    let c = config || {};
    if (cloud()) { try { c = Object.assign({}, c, JSON.parse(localStorage.getItem(LOKAL) || '{}')); } catch (_) { /* Vorgabe */ } }
    hier.schema = ['disziplinen', 'methode', 'themen'].includes(c.AutoTagScheme) ? c.AutoTagScheme : 'disziplinen';
    hier.strenge = c.AutoTagPrecision === 'strict' ? 'strict' : 'balanced';
    hier.regeln = c.AutoTagSchemes && typeof c.AutoTagSchemes === 'object' ? { ...c.AutoTagSchemes } : {};
  }
  const app = () => window.SLRApp;
  async function sichere(extra) {
    const st = app().state;
    if (cloud()) { try { localStorage.setItem(LOKAL, JSON.stringify({ AutoTagScheme: hier.schema, AutoTagPrecision: hier.strenge, AutoTagSchemes: hier.regeln })); } catch (_) { /* voll oder gesperrt */ } }
    try { await SLRData.saveConfig({ AutoTagRules: Array.isArray(st.autoTagRules) ? st.autoTagRules : null, AutoTagScheme: hier.schema, AutoTagPrecision: hier.strenge, AutoTagSchemes: hier.regeln, ...(extra || {}) }); }
    catch (e) { app().showToast && app().showToast('Could not save the auto-tag settings: ' + (e.message || e), true); }
  }
  const neuZeichnen = () => {
    const mount = document.querySelector('#autotag-rules-mount'), st = app().state;
    if (mount && window.SLRViews && SLRViews.renderAutoTagRules) SLRViews.renderAutoTagRules(mount, app().getAutoTagRules(), Array.isArray(st.autoTagRules), st.folderName);
    const p = document.querySelector('#autotag-schema'); if (p) p.replaceWith(panel());
  };
  async function wechsle(neu) {
    if (neu === hier.schema) return;
    const st = app().state;
    hier.regeln[hier.schema] = Array.isArray(st.autoTagRules) ? st.autoTagRules : null;
    hier.schema = neu;
    const gespeichert = hier.regeln[neu];
    st.autoTagRules = Array.isArray(gespeichert) ? gespeichert : (neu === 'methode' ? METHODE() : neu === 'themen' ? [] : null);
    await sichere(); neuZeichnen();
  }
  async function themenErzeugen() {
    const st = app().state, n = +(document.querySelector('#autotag-themen-n') || { value: 8 }).value;
    const erg = themenVorschlag(st.articles || [], n);
    if (erg.fehler) { app().showToast(erg.fehler, true); return; }
    const alt = (hier.regeln.themen && hier.regeln.themen.length) || (hier.schema === 'themen' && Array.isArray(st.autoTagRules) && st.autoTagRules.length);
    if (alt && window.SLRViews && SLRViews.confirmDialog) {
      const ok = await SLRViews.confirmDialog({ title: 'Replace the theme list?', message: 'The current themes and any keywords you edited are replaced by a new proposal from the articles now in this project.', confirmLabel: 'Replace', danger: true });
      if (!ok) return;
    }
    hier.schema = 'themen'; hier.regeln.themen = erg.regeln; st.autoTagRules = erg.regeln;
    await sichere(); neuZeichnen();
    app().showToast(`${erg.regeln.length} themes proposed from ${erg.gesamt} articles (${erg.abgedeckt} covered). Rename or edit them below, then run Tag.`, false);
  }
  async function strengeSetzen(s) { hier.strenge = s; await sichere(); const p = document.querySelector('#autotag-schema'); if (p) p.replaceWith(panel()); }

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAME = { disziplinen: 'Disciplines', methode: 'Method', themen: 'Themes' };
  const INFO = {
    disziplinen: 'Sorts articles into academic disciplines by journal name, title and abstract (the built-in rule list).',
    methode: 'Sorts articles by study design: review, qualitative, quantitative, experiment, case study, modelling, conceptual, technical. Works best when abstracts are loaded (Fetch).',
    themen: 'Finds the recurring topics in the articles of this project and uses them as categories. Propose, check the names, edit the keywords, then tag.'
  };
  function panel() {
    const d = document.createElement('div'); d.id = 'autotag-schema'; d.className = 'autotag-schema';
    const knopf = (k, t, an) => `<button type="button" class="btn-secondary btn-sm autotag-sw${an ? ' on' : ''}" data-s="${k}" aria-pressed="${an}">${esc(t)}</button>`;
    d.innerHTML = `
      <div class="autotag-schema-row"><b>Tagging scheme</b><div class="autotag-sw-g">${['disziplinen', 'methode', 'themen'].map(k => knopf(k, NAME[k], hier.schema === k)).join('')}</div></div>
      <p class="autotag-schema-note">${esc(INFO[hier.schema])}</p>
      <div class="autotag-schema-row"><b>Precision</b><div class="autotag-sw-g">${Object.keys(STRENGE).map(k => knopf('p:' + k, STRENGE[k], hier.strenge === k)).join('')}</div></div>
      <p class="autotag-schema-note">${hier.strenge === 'strict' ? 'Strict: an article is left untagged when the best category scores low or a second category is almost as strong. Fewer wrong tags, more articles to sort by hand.' : 'Balanced: the best-scoring category is always assigned.'}</p>
      ${hier.schema === 'themen' ? `<div class="autotag-schema-row"><b>Themes</b><span><select id="autotag-themen-n" class="autotag-themen-n" aria-label="Number of themes">${[5, 6, 8, 10, 12].map(n => `<option value="${n}"${n === 8 ? ' selected' : ''}>${n} themes</option>`).join('')}</select> <button type="button" class="btn-secondary btn-sm" id="autotag-themen-go">Propose themes from articles</button></span></div>` : ''}
      <p class="autotag-schema-note">An article carries one tag. Switching the scheme does not change existing tags; “Re-tag All” applies the active scheme to every article. Each scheme keeps its own category list.</p>`;
    d.querySelectorAll('.autotag-sw').forEach(b => b.addEventListener('click', () => b.dataset.s.startsWith('p:') ? strengeSetzen(b.dataset.s.slice(2)) : wechsle(b.dataset.s)));
    const g = d.querySelector('#autotag-themen-go'); if (g) g.addEventListener('click', themenErzeugen);
    return d;
  }
  function einhaengen(mount) {
    if (!mount || !mount.parentNode || document.querySelector('#autotag-schema')) return;
    mount.parentNode.insertBefore(panel(), mount);
  }

  window.SLRAutoTagPlus = {
    entscheide, laden, ergaenzen, einhaengen, themenVorschlag, METHODE,
    schema: () => hier.schema,
    zaehlerNull: () => { hier.unsicher = 0; },
    hinweis: () => hier.unsicher ? ` ${hier.unsicher} uncertain article${hier.unsicher !== 1 ? 's' : ''} left untagged (Strict precision).` : ''
  };
})();
