# SLR Harvester

**SLR Harvester Web** helps you conduct structured, reproducible Systematic Literature Reviews (SLRs): build a search strategy, query five academic databases, screen and tag the results, keep PDFs and notes with them, and export lists, figures and a PRISMA diagram for your methods section. It runs entirely in the browser, with no installation, in English, German or Spanish.

> **Beta — a test project, not a finished product.** SLR Harvester Web is a research prototype under trial. So far it has been used productively only by its author, and shown in person to a few others; there has been no field test and no feedback survey. **There are no automatic backups** — export your lists and keep your own copies. Availability is not guaranteed and stored formats may change between versions. Found something wrong? [Report an issue](https://github.com/socresearcher/slr-harvester/issues).

---

## Open it

- **Hosted**: **[socresearcher.github.io/slr-harvester](https://socresearcher.github.io/slr-harvester/)**, or
- **Local**: download this repository, run `python serve.py` and open <http://localhost:8765> in Chrome or Edge. Opening [`index.html`](index.html) directly also works, but browsers may block the PDF reader and the natural voices on `file://` pages.

Your project data stays in the local folder you select. It leaves your device only if you sign in to the optional Cloud Sync.

## Getting started

1. **Open the app** at the link above (or locally).
2. Click **Open SLR Harvester Folder**.
   - **First time?** Create a new, empty folder (any name, e.g. `SLR-Harvester-Data`) in the picker dialog and select it. Nothing is written until you create your first project.
   - **Already have data** (e.g. from the former desktop app)? Select that folder instead — it's read and used as-is.
3. Click **New Project**, give it a name and description.
4. Go to **Search**, pick a database (Scopus, PubMed, OpenAlex, Crossref or DOAJ), enter a query, and run it.
   - **Query Creator** builds the query for you: collect synonyms for each concept (free, PICO, PCC, PEO or SPIDER), see the result in the syntax of every database, check the number of hits, and search several databases in one go. It also copies the complete strategy as text for your methods section.
   - Scopus needs a free API key from the [Elsevier Developer Portal](https://dev.elsevier.com/) — add it under **Settings**. The other four need no key.
   - Crossref ranks by relevance and has no Boolean logic; DOAJ returns at most 1,000 records per query.
   - Use **Settings → Test API Key** to verify a Scopus key before relying on it.
5. Review results in **Articles** — tag them, mark **Selected** (candidates) and **Corpus** (final inclusion) as you screen.
   - **Tick several articles** to move, tag or annotate them together, with undo.
   - **Auto-tag** applies discipline tags from journal-name keywords in one click.
   - **Fetch All** enriches missing abstracts, full author lists, document types, and affiliation/country data via Crossref/OpenAlex.
6. Keep your literature together (local folder mode): the **library tree** next to the lists holds projects, searches, collections and tags. Open a record to edit its details, attach files, write notes, and read and highlight PDFs in the app.
7. Check **Visualisations**: 26 charts in six groups, among them years, tags, a world map and globe of affiliations, citations, terms, and a **PRISMA 2020** screening-flow diagram for your methods section.
8. Export your **Selected** or **Corpus** list as `.bib`, `.ris`, or `.csv` from the export menu in those views, or export a chart as `.svg` or `.png`, with a transparent, white or dark background. The library adds CSL-JSON and reference lists in APA, Chicago, Harvard and MLA.

9. Pass a project on or move it: **Export** on the project card saves everything in one JSON file, **Import** reads it again, as a new project or into an existing one. The format is described in [docs/PROJECT-FORMAT.md](docs/PROJECT-FORMAT.md).

Full feature list, architecture, and browser compatibility: see [ABOUT.md](ABOUT.md).

## Notes

- The local folder mode requires Chrome or Edge on **desktop** — the File System Access API this app relies on isn't available on any mobile browser yet (Android or iOS, any vendor), nor on desktop Firefox/Safari. A clear in-app message explains this if detected. Cloud Sync works in every modern browser, including phones.
- API keys and settings are stored per-folder (in `slr_config.json`, created automatically the first time you save one), and sent only to the service they belong to. With Cloud Sync they are stored with your account.
- The reference library (details, collections, notes, attachments, PDF reader) needs the local folder mode. In Cloud Sync it is switched off.
- The interface texts in German and Spanish were not checked by native-speaking reviewers; the Privacy page exists in English only.
- There are no built-in AI functions: they would need a paid token for every user. Your own agent or script can read and write [project files](docs/PROJECT-FORMAT.md) instead.

## Repository

| Path | Content |
|---|---|
| `index.html`, `css/`, `js/`, `sw.js` | the app: plain HTML, CSS and JavaScript, no build step |
| `js/vendor/` | third-party code with versions and hashes |
| `docs/PROJECT-FORMAT.md` | the file format for exporting and importing projects |
| `tests/` | checks of the reference library, the charts and the layout, see below |
| `supabase/schema.sql` | database schema of the optional Cloud Sync |
| `serve.py`, `serve.bat` | optional local server on `http://localhost:8765` |
| `.github/workflows/` | deployment to GitHub Pages, and a daily query that keeps the free Supabase project from being paused |

### Checks

The app has no dependencies to install. `node tests/lit-core.test.mjs` checks import, export, citation styles and duplicate detection, `node tests/project-format.test.mjs` the project file. The interface checks run in the browser against `serve.py`; the comments at the top of [`tests/workspace.js`](tests/workspace.js) describe how.

The app was preceded by a desktop version in Python for Scopus. It was removed in December 2026 and remains in the commit history; project folders made with it still open in the web app.

Changes: [CHANGELOG.md](CHANGELOG.md). Licence: [MIT](LICENSE.md). Security reports: [SECURITY.md](SECURITY.md). Third-party material: [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
