# Project file (`*.slr.json`)

One JSON file holds one search project: its queries with filters and dates, the
records they returned, and, if chosen, screening decisions, tags, notes and
library data. It moves a project between browsers, folders and accounts, and it
can be read and written by other programs.

- Export: **Projects** → download button on a card, or **Info** → **Export**
- Import: **Projects** → **Import**, as a new project or into an existing one
- Code: [`js/project-format.js`](../js/project-format.js) (conversion and checks, no
  browser needed), [`js/project-transfer.js`](../js/project-transfer.js) (dialogs)

## Structure, version 1

```json
{
  "format": "slr-harvester-project",
  "version": 1,
  "exportedAt": "2026-12-24T10:00:00.000Z",
  "app": "SLR Harvester Web 2.2.0",
  "contains": { "abstracts": true, "screening": true, "tags": true, "notes": false, "library": false },
  "project": { "name": "Social space", "description": "", "created": "2026-11-20", "icon": { "type": "emoji", "value": "📚", "color": "#22a05b" } },
  "queries": [{
    "id": "q1",
    "database": "openalex",
    "query": "\"social space\" OR habitus",
    "runAt": "2026-11-20 10:00:00",
    "status": "active",
    "count": 1,
    "filters": { "typed": "\"social space\" OR habitus", "scope": "titleabs", "yearFrom": "1990", "maxResults": 100, "totalMatches": 1 },
    "records": ["openalex:W1"]
  }],
  "records": [{ "id": "openalex:W1", "eid": "openalex:W1", "doi": "10.1234/example", "title": "…", "authors": "…", "date": "1989", "source": "openalex" }],
  "annotations": { "openalex:W1": { "selected": true, "tagKey": "Red", "tag": "Theory" } },
  "tags": [{ "key": "Red", "name": "Theory", "color": "#ef4444" }],
  "searchTerms": ["habitus"],
  "strategy": {},
  "library": { "items": {}, "collections": [], "merged": {}, "ignoreDup": [] }
}
```

| Field | Content |
|---|---|
| `queries[].query` | the query with its operators and field codes. For Scopus, PubMed and DOAJ the search scope is part of it, for Scopus and PubMed also the years; for the others they are separate parameters, see `filters` |
| `queries[].filters` | what was typed and set in the form; recorded since version 2.2.0, so older queries lack it |
| `queries[].database` | `scopus`, `pubmed`, `openalex`, `crossref`, `doaj`, or `import` for lists read from a file |
| `queries[].status` | `active`, `archived`, `trashed` or `imported` |
| `queries[].records` | ids of the hits in their order; a hit without a record keeps its id |
| `records[].id` | `eid`, else `doi`, else `noid:<n>`; every record appears once |
| `annotations` | screening decisions (`selected`, `corpus`, `excluded`), tag and notes by record id |
| `strategy` | the draft of the Query Creator: concepts, synonyms, databases, years |

Required are `format`, `version`, `project`, `queries` and `records`. Unknown
fields are ignored in `project` and `queries` and kept in `records`. A change that
older readers would misread raises `version`; the app refuses newer versions.

## What is left out

Never written: API keys, the account, the name of the project folder, attached
files and their names. Notes, comments and the names of imported files are off by
default, because they can contain personal remarks or names. Records contain the
names of authors as published. Abstracts can be protected by the publisher's
copyright: leave them out before you publish a file.

## Import

The file is treated as foreign data: unknown types, control characters, script
addresses and prototype keys are dropped, sizes are limited, and every loss is
named before anything is stored.

Adding to an existing project:

- A query with the same database, text and date is already there and is skipped.
- Records are matched by identifier, then by DOI.
- A screening decision or tag made in the target stays; open records take the
  imported one. Notes are kept side by side.
- Tags are matched by name.

Library data needs a local folder and is left out with Cloud Sync. If storing a new
project fails, the incomplete project is removed again.

## Working with other programs and AI agents

The app contains no AI functions and needs none for this: an agent or script can
write a project file with the fields above and have it imported, or read an
exported one. In local folder mode it can also read the project folder itself
(`projects.json` and `projects/<folder>/*.json`). Close the project in the app
before another program changes those files, otherwise the last write wins.
Check what a service does with your data before you hand it abstracts or notes.
