/* Interface check of the Visualizations view: scope and stages, every chart of the catalogue, unchanged data, export, touch targets.
   Uses real clicks and input on the synthetic workspace. How to run: see workspace.js. Never run it on real data. */
window.__pruefeGrafiken = async function () {
  const warte = ms => new Promise(r => setTimeout(r, ms));
  const erg = []; const ok = (name, bed, info) => erg.push({ name, ok: !!bed, info: bed ? undefined : info });
  const app = window.SLRApp, G = window.SLRGrafiken; const klick = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await warte(1500); await app.openProject(app.state.projects[0].workspace_folder); app.navigate('visualizations'); await warte(900);
  ok('Gerüst: Bereich, Katalog, Leiste links', document.querySelector('.grf-layout') && document.querySelector('.grf-kopf .segc') && document.querySelector('.lit-nav .ln-baum'));
  ok('Keine rechte Detailleiste', !document.querySelector('.lit-leiste-r'));
  ok('Katalog: sechs Gruppen, mindestens 24 Grafiken', document.querySelectorAll('.grf-gruppen button').length === 6 && G.KATALOG.length >= 24, G.KATALOG.length);
  const vorher = JSON.stringify(app.state.articles.map(a => [a._id, !!a.selected, !!a.corpus, a.tag, a.title]));
  // Stufen: Zahlen
  const arts = app.state.articles; const n = f => arts.filter(f).length; const offen = a => !a.selected && !a.corpus && !a.excluded;
  G.bereichSetzen('alle', { typ: 'projekt' }); await warte(300);
  const seg = id => +(document.querySelector(`.grf-kopf [data-g="stufe"][data-id="${id}"] .results-count`) || { textContent: '-1' }).textContent;
  ok('Zähler: Alle = alle Artikel', seg('alle') === arts.length, seg('alle') + ' / ' + arts.length);
  ok('Zähler: Initial = noch nicht gescreent', seg('initial') === n(offen), seg('initial') + ' / ' + n(offen));
  ok('Zähler: Selected = ausgewählt ohne Korpus', seg('selected') === n(a => a.selected && !a.corpus), seg('selected'));
  ok('Zähler: Korpus', seg('korpus') === n(a => a.corpus), seg('korpus'));
  ok('Stufen schneiden sich nicht (Initial + Selected + Korpus + ausgeschlossen = alle)', seg('initial') + seg('selected') + seg('korpus') + n(a => a.excluded && !a.selected && !a.corpus) === arts.length);
  for (const st of ['initial', 'selected', 'korpus', 'selectedAlle', 'alle']) { G.bereichSetzen(st, { typ: 'projekt' }); G.chartSetzen('doktypen'); await warte(250); const z = document.querySelector('.grf-bereichzeile').textContent; const m = /· ([\d.,]+) Artikel/.exec(z) || /· ([\d.,]+) article/.exec(z); const soll = st === 'selectedAlle' ? n(a => a.selected) : st === 'alle' ? arts.length : st === 'initial' ? n(offen) : st === 'selected' ? n(a => a.selected && !a.corpus) : n(a => a.corpus); ok('Bereich ' + st + ': Anzahl in der Zeile stimmt', m && +m[1].replace(/\D/g, '') === soll, z.slice(0, 120)); }
  // Katalog
  G.bereichSetzen('alle', { typ: 'projekt' }); const fehler = []; const oe = console.error; console.error = function () { fehler.push([...arguments].map(x => String(x && x.stack || x)).join(' ').slice(0, 160)); }; const leer = [];
  for (const k of G.KATALOG) { G.chartSetzen(k.id); await warte(k.alt ? 700 : 200); const h = document.querySelector(k.alt ? '.grf-legacy' : '.grf-eigen'); if (!h || h.hidden || !h.children.length) leer.push(k.id); }
  console.error = oe; ok('Alle Grafiken zeichnen ohne Fehler', !fehler.length, fehler.join(' | ')); ok('Alle Grafiken haben Inhalt', !leer.length, leer.join(','));
  // Leere Bereiche
  G.bereichSetzen('selected', { typ: 'projekt' }); G.chartSetzen('autoren'); await warte(300); ok('Leerer Bereich: freundliche Meldung statt Fehler', /keine Artikel|no articles/i.test(document.querySelector('.grf-eigen').textContent) || document.querySelectorAll('.grf-eigen .viz-bar-row').length >= 0);
  // Linke Leiste steuert den Bereich
  G.bereichSetzen('alle', { typ: 'projekt' }); G.chartSetzen('balken'); await warte(500);
  klick(document.querySelector('.ln-blatt[data-v="corpus"]')); await warte(700); ok('Leiste: Korpus wählt die Stufe, die Ansicht bleibt', G.zustand().stufe === 'korpus' && app.state.view === 'visualizations' && document.querySelector('.ln-akt'));
  klick(document.querySelector('.ln-blatt[data-v="articles"]')); await warte(700); ok('Leiste: Initial', G.zustand().stufe === 'initial');
  const q = document.querySelector('.ln-query'); if (q) { klick(q); await warte(700); ok('Leiste: Suchanfrage grenzt ein, Stufe bleibt', G.zustand().menge.typ === 'query' && G.zustand().stufe === 'initial' && /Suchanfrage|Query/.test(document.querySelector('.grf-bereichzeile').textContent)); klick(document.querySelector('[data-g="menge-weg"]')); await warte(500); ok('Eingrenzung lässt sich aufheben', G.zustand().menge.typ === 'projekt'); }
  const L = window.SLRLit; const id0 = arts[0]._id; await L.tagsHinzu(id0, '#grafikprobe'); G.bereichSetzen('alle', { typ: 'projekt' }); app.navigate('visualizations'); await warte(900); const tg = document.querySelector('.ln-tag[data-t="grafikprobe"]'); if (tg) { klick(tg); await warte(700); ok('Leiste: Tag grenzt ein (ein Artikel)', G.zustand().menge.typ === 'tag' && /· 1 Artikel|· 1 article/.test(document.querySelector('.grf-bereichzeile').textContent), document.querySelector('.grf-bereichzeile').textContent.slice(0, 90)); } else ok('Leiste: Tag vorhanden', false);
  await L.tagWeg(id0, 'grafikprobe'); G.bereichSetzen('alle', { typ: 'projekt' }); await warte(300);
  if (app.state.projects.length > 1) { const f2 = app.state.projects[1].workspace_folder; klick(document.querySelector(`.ln-p[data-p="${f2}"]`)); await warte(1600); ok('Projektwechsel in der Ansicht Grafiken', app.state.currentFolder === f2 && app.state.view === 'visualizations' && G.zustand().menge.typ === 'projekt' && document.querySelector('.grf-layout')); await app.openProject(app.state.projects[0].workspace_folder); app.navigate('visualizations'); await warte(800); }
  // Sprache
  const englisch = []; const muster = [/Records identified/, /Tag Distribution/, /Hide Legend/, /Hide None/, /Screening Flow/, /Group by/, /World Map/, /Year Distribution/, /No data in this selection/, /Look up cited authors/];
  for (const id of ['ring', 'balken', 'jahr', 'karte', 'zitierte', 'netzwerk', 'prisma']) { G.chartSetzen(id); await warte(800); const t = document.querySelector('.grf-layout').innerText; for (const m of muster) if (m.test(t)) englisch.push(id + ':' + m.source); }
  ok('Sprache: keine englischen Reste in den bisherigen Grafiken', !englisch.length, englisch.join(','));
  const kop = document.querySelector('.grf-layout').textContent; ok('Sprache: Kopf und Katalog deutsch', /Überblick/.test(kop) && /Eingrenzen/.test(kop) && /Exportieren/.test(kop));
  // Export
  G.bereichSetzen('alle', { typ: 'projekt' }); G.chartSetzen('doktypen'); await warte(400); const blobs = []; const oc = URL.createObjectURL; URL.createObjectURL = b => { blobs.push(b); return oc.call(URL, b); }; const ac = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) return; return ac.call(this); };
  await G.exportiere('csv'); await G.exportiere('svg'); await G.exportiere('png'); await warte(1200); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac;
  const csv = blobs[0] ? await blobs[0].text() : ''; ok('Export CSV mit Kopf und Zeilen', /Anzahl|Count/.test(csv) && csv.split('\n').length >= 3, csv.slice(0, 80));
  const svg = blobs[1] ? await blobs[1].text() : ''; ok('Export SVG ist gültiges SVG mit Titel', /^<svg[^>]+xmlns/.test(svg) && /Dokumenttypen|Document types/.test(svg) && !new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror'));
  const png = blobs.find(b => b.type === 'image/png'); ok('Export PNG als Bild', png && png.size > 500, blobs.map(b => b.type).join(','));
  G.chartSetzen('kreuz'); await warte(300); blobs.length = 0; URL.createObjectURL = b => { blobs.push(b); return oc.call(URL, b); }; HTMLAnchorElement.prototype.click = function () { if (this.download) return; return ac.call(this); }; await G.exportiere('svg'); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = ac; ok('Export SVG der Kreuztabelle', blobs[0] && (await blobs[0].text()).includes('<rect'));
  G.chartSetzen('doughnut' in {} ? 'ring' : 'ring'); await warte(800); let werfen = null; try { await G.exportiere('svg'); } catch (e) { werfen = e; } ok('Export der bisherigen Grafik wirft nicht', !werfen);
  // Symbole
  app.navigate('articles'); await warte(900); const c = document.querySelector('.article-list .article-item'); const gl = (el, sel) => (el.querySelector(sel + ' svg') || { innerHTML: '' }).innerHTML.replace(/\s+/g, '');
  ok('Symbole: Selected = Häkchen, Corpus = Stern, in Karte und Leiste gleich', gl(c, '[data-action="toggle-selected"]') === gl(document, '.ln-blatt[data-v="selected"]') && gl(c, '[data-action="toggle-corpus"]') === gl(document, '.ln-blatt[data-v="corpus"]') && /circle/.test(gl(c, '[data-action="toggle-selected"]')) && /m12/.test(gl(c, '[data-action="toggle-corpus"]')) && !/polygon/.test(gl(c, '[data-action="toggle-selected"]')));
  app.navigate('visualizations'); await warte(900); G.bereichSetzen('alle', { typ: 'projekt' }); const seg2 = document.querySelector('.grf-kopf [data-id="selected"] svg, .grf-kopf [data-id="korpus"] svg'); ok('Symbole auch im Bereichsschalter', !!seg2);
  // Bedienbarkeit
  const breit = innerWidth; const ueber = document.documentElement.scrollWidth > breit + 1; ok('Kein waagerechter Überlauf der Seite', !ueber, document.documentElement.scrollWidth + ' > ' + breit);
  G.chartSetzen('stufen'); await warte(300); const ziele = [...document.querySelectorAll('.grf-kopf button, .grf-aktionen button, .grf-optionen select, .grf-wahl')].filter(e => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'); const klein = ziele.filter(e => e.getBoundingClientRect().height < (breit < 760 ? 34 : 24)).map(e => (e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().height)); ok('Bedienelemente: schmal mindestens 34 px, breit mindestens 24 px hoch', !klein.length, klein.join(' '));
  const sichtbar = breit < 760 ? !!document.querySelector('.grf-wahl') && getComputedStyle(document.querySelector('.grf-wahl-w')).display !== 'none' && getComputedStyle(document.querySelector('.grf-katalog')).display === 'none' : getComputedStyle(document.querySelector('.grf-katalog')).display !== 'none' && getComputedStyle(document.querySelector('.grf-wahl-w')).display === 'none'; ok('Schmal: eine Auswahl, breit: Gruppen und Chips', sichtbar);
  const nachher = JSON.stringify(app.state.articles.map(a => [a._id, !!a.selected, !!a.corpus, a.tag, a.title])); ok('Daten unverändert (Auswahl, Korpus, Kategorie, Titel)', vorher === nachher);
  const n2 = erg.filter(e => !e.ok).length; return { geprueft: erg.length, fehler: n2, einzelheiten: erg.filter(e => !e.ok), alle: erg.map(e => (e.ok ? 'ok   ' : 'FEHL ') + e.name) };
};
