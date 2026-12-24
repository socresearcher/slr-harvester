# Changelog

Version numbers follow `major.minor.patch`: a new function raises the minor
number, a correction the patch number, a change that makes existing project
folders unreadable the major number. A number is given once per publication,
and the commit carries the tag `v<number>`.

## 2.2.0 — 24 December 2026

### Added

- **Projects as files**: export a project with its queries, filters, records, tags and
  screening decisions as one JSON file and import it elsewhere, as a new project or into
  an existing one. The import checks the file, shows what is new and stores nothing twice.
  Notes are only included on request. Format: `docs/PROJECT-FORMAT.md`.
- **Delete a project**, with the option to export it first.
- **Project colours**, next to the project icons.
- **List search**: ` OR ` for alternatives and a leading `-` to exclude, next to `;` for AND.
- Each new search also records what was typed, the search scope, the years and the total
  number of matches. The years were so far missing from the log for OpenAlex, Crossref and DOAJ.

### Changed

- **Fetch** works on the records the list shows, and the menu says how many these are.

### Fixed

- **Send to Zotero**: patents, films, talks, interviews, maps, laws, court cases, encyclopedia
  entries and other types were sent with field names Zotero refuses.
- **PDF reader**: a document with 1,200 pages took half a minute to open and longer to zoom.
- **BibTeX import** reads LaTeX spellings (`{\"o}`, `{\textendash}`) and years before 1900;
  RIS dates lose their padding slashes.
- **Cloud Sync**: after switching to another database the app asks again which storage format it knows.
- Larger buttons on the introduction cards, which no longer lie over the PDF reader.

## 2.1.0 — 24 December 2026

### Added

- **Reference library** in local folder mode: details per record with document
  types, collections, tags, notes and attachments, a check against Crossref, a
  duplicate check, import and export as BibTeX, RIS, CSL-JSON and CSV, reference
  lists in APA 7, Chicago (author-date), Harvard and MLA 9.
- **PDF reader** with text selection, highlights and notes (pdf.js).
- **Library tree** next to the lists: projects, lists, searches, collections, tags.
- **Visualisations** rebuilt as a catalogue of 26 charts in six groups, for the
  whole project or for one collection, search or tag.
- **Globe** as an alternative to the flat world map.
- **Article card as an image** or slide.
- **Auto-tag schemes**: disciplines, methods, and themes proposed from the open
  project, each with a balanced and a strict setting.
- **Screening stages**: the lists show what is still open; "Show all" brings the
  rest back.
- **Languages**: English, German and Spanish.
- **Keyboard**: dialogs and menus take the focus, keep it, close with Escape and give
  it back; arrow keys in menus; a link that skips to the content.
- A note on records whose abstract, authors or affiliations were removed to save space
  and fetched again later, with both dates.
- Checks in `tests/`: core functions, library, charts, layout in any window size, dialogs.

### Changed

- Phones: tabs and tools share fewer rows; touch targets are at least 32 px high.
- Search on phones: the Search button follows the query directly, and the search field
  in the header opens to the full width.
- Contrast of at least 4.5:1 in all ten themes, light and dark; no text below 11 px.
- Logos of the databases come from Google's favicon service and are therefore off until
  switched on in the Databases view. Flags are part of the app; no request leaves for them.
- Licence: MIT.
- The Privacy page lists every storage key and is shown in English in all languages.
- `serve.py` only serves the app. The unused proxies for arXiv and Semantic
  Scholar are gone.

### Fixed

- OpenAlex: the field codes for document type, field of research and author name used filters
  that the API rejects.
- PRISMA diagram: the bars follow the chosen colours, on screen and in the exported file.
- Tablets: turning to landscape and back no longer leaves the reference lists of the search open.
- Texts that ran under the label "In-app" in longer languages.
- A malformed CSS rule that kept the read-aloud button on article cards from getting
  its own style.

### Removed

- `deploy.ps1`. Commits and pushes are made with Git directly.

## 2.0 — August to December 2026

The web app: search in Scopus, PubMed, OpenAlex, Crossref and DOAJ, screening in
three lists, tags, PRISMA diagram, charts, read aloud, Zotero, optional Cloud
Sync, ten themes, Query Creator (19 December 2026). No separate numbers or tags
were given during this time; the commit history shows the steps.

## 1.0 — February 2026

Desktop app in Python for Scopus. Removed on 19 December 2026; it remains in the
commit history.
