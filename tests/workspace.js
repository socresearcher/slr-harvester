/**
 * Synthetic workspace for trying out and checking the interface.
 *
 * Creates a work folder with two invented projects in the private file system
 * of the browser (OPFS), so neither a folder picker nor real data is involved,
 * and opens it. Everything in it is made up.
 *
 *   python serve.py, open http://localhost:8765, then in the browser console:
 *     const load = f => new Promise(r => { const s = document.createElement('script'); s.src = 'tests/' + f; s.onload = r; document.head.append(s); });
 *     await load('workspace.js');  await testWorkspace();
 *     await load('ui-library.js'); await __pruefeBibliothek();
 *     await load('ui-charts.js');  await __pruefeGrafiken();
 *     await load('ui-layout.js');  await checkAllViews();   // any language, any window size
 *     await load('ui-dialogs.js'); await checkDialogs();
 *     await load('ui-transfer.js'); await checkTransfer();
 *     await load('ui-cloud.js');    await checkCloud();      // Cloud Sync against a stand-in server
 *   Afterwards: await testWorkspace.remove();
 *
 * The two ui-* checks compare German texts: choose Deutsch in Settings first.
 */
(function () {
const WORTE = ["social", "space", "class", "Bourdieu", "correspondence", "analysis", "inequality", "capital", "habitus", "stratification", "milieu", "lifestyle", "mobility", "education", "labour", "gender", "culture", "taste", "field", "positions"];
const art = (i, quelle) => { const t = Array.from({ length: 6 + (i % 7) }, (_, k) => WORTE[(i * 7 + k * 3) % WORTE.length]).join(" "); return { source: quelle, eid: quelle === "scopus" ? `2-s2.0-${85000000 + i}` : `openalex:W${3000000 + i}`, title: (t[0].toUpperCase() + t.slice(1)) + (i % 5 === 0 ? ": a lengthy subtitle that wraps over several lines on narrow screens to test the layout" : ""), authors: ["Muster, A.", "Beispiel, B.", "Test, C.", "Probe, D."].slice(0, 1 + (i % 4)).join(", "), date: `${2005 + (i % 20)}-0${1 + (i % 9)}-15`, citedby: String((i * 37) % 400), doi: `10.1000/test.${i}`, publicationName: ["Sociology", "Poetics", "Social Forces", "Current Sociology"][i % 4], abstract: "Erfundener Beispieltext. ".repeat(12 + (i % 5)), affiliationCountries: [["Austria", "Germany", "France", "United Kingdom"][i % 4]], affiliations: [], openAlexFields: [], openAlexSubfields: [], docType: i % 3 ? "Article" : "Review" }; };
const lauf = (q, quelle, von, n) => ({ query: q, timestamp: "2026-11-20 10:00:00", source: quelle, maxResults: 100, results: Array.from({ length: n }, (_, k) => art(von + k, quelle)) });
const tags = {}; for (let i = 0; i < 80; i += 3) { const quelle = i % 2 ? "openalex" : "scopus"; const eid = quelle === "scopus" ? `2-s2.0-${85000000 + i}` : `openalex:W${3000000 + i}`; tags[eid] = { color: ["#4f8cff", "#2fb344", "#f59f00"][i % 3], tag: ["Theory", "Method", "Case"][i % 3], comment: i % 6 ? "" : "Note", selected: i % 4 === 0, corpus: i % 12 === 0 }; }
const DATEN = {
  "projects.json": { projects: [{ name: "Test project", description: "Invented sample data", created: "2026-11-20", workspace_folder: "20261120_100000" }, { name: "Second project on urban sociology and neighbourhood research", description: "Second invented project", created: "2026-11-21", workspace_folder: "20261121_090000" }] },
  "slr_config.json": { APIKey: "00000000000000000000000000000000", InstToken: "", View: "STANDARD" },
  "projects/20261120_100000/search_log.json": [lauf('TITLE-ABS-KEY(Bourdieu AND "social space" AND "correspondence analysis")', "scopus", 0, 40), lauf('Bourdieu social space', "openalex", 40, 40)],
  "projects/20261120_100000/slr_global_tags.json": tags,
  "projects/20261120_100000/tags_config.json": { None: "", Theory: "#4f8cff", Method: "#2fb344", Case: "#f59f00" },
  "projects/20261120_100000/query_history.json": { terms: ["Bourdieu", "social space"] },
  "projects/20261120_100000/tag_aliases.json": {},
  "projects/20261121_090000/search_log.json": [lauf('urban sociology neighbourhood effects', "pubmed", 100, 30), lauf('quartiersforschung segregation', "crossref", 130, 25), lauf('TITLE-ABS-KEY(segregation AND "social mix" AND neighbourhood AND (poverty OR deprivation OR inequality))', "scopus", 155, 20)],
  "projects/20261121_090000/slr_global_tags.json": {},
  "projects/20261121_090000/tags_config.json": { None: "" },
  "projects/20261121_090000/query_history.json": { terms: [] },
  "projects/20261121_090000/tag_aliases.json": {},
};

const NAME = 'slr-test-workspace';
window.testWorkspace = async function () {
  const opfs = await navigator.storage.getDirectory();
  try { await opfs.removeEntry(NAME, { recursive: true }); } catch (_) { /* first run */ }
  const root = await opfs.getDirectoryHandle(NAME, { create: true });
  for (const [path, value] of Object.entries(DATEN)) {
    const parts = path.split('/'); const file = parts.pop(); let dir = root;
    for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(file, { create: true })).createWritable();
    await w.write(JSON.stringify(value)); await w.close();
  }
  window.showDirectoryPicker = async () => root;
  await SLRApp.openFolder();
  await SLRApp.openProject('20261120_100000');
  return SLRApp.state.articles.length;
};
testWorkspace.data = DATEN;
testWorkspace.remove = async () => { const opfs = await navigator.storage.getDirectory(); await opfs.removeEntry(NAME, { recursive: true }); };
})();
