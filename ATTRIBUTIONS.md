# Third-party material

SLR Harvester Web itself is under the [MIT licence](LICENSE.md). The parts below belong to
others and keep their own licences.

## Contained in this repository

| Component | Where | Licence |
|---|---|---|
| Supabase JS SDK 2.112.3, Copyright (c) 2020 Supabase | `js/vendor/supabase.js` | MIT, text below |
| piper-tts-web 1.0.5, Mintplex Labs | `js/vendor/piper/` | MIT, as declared in its package.json |
| ONNX Runtime Web 1.18.0, Microsoft | `js/vendor/onnxruntime/` | MIT, text in the folder |
| pdf.js 4.10.38, Mozilla | `js/vendor/pdfjs/` | Apache-2.0, text in the folder; substitute fonts Foxit and Liberation Sans: `standard_fonts/LICENSE_*` |
| Country flags: flag-icons, Copyright (c) 2013 Panayiotis Lipiridis | `js/card-flags.js` | MIT, text below |
| About 20 interface icons: [Feather](https://feathericons.com), Copyright (c) 2013-2023 Cole Bemis | `js/icons.js` | MIT, text below |
| A few interface icons: [Lucide](https://lucide.dev), Copyright (c) Lucide Contributors 2022 | `js/icons.js` | ISC, text below |
| Country shapes: [Natural Earth](https://www.naturalearthdata.com/) | world map and globe | public domain |

The code under `js/vendor/` is unmodified; versions and SHA-256 hashes are in `js/vendor/README.md`.

The Supabase and GitHub marks are trademarks of their owners and only label the links to
these services.

### MIT licence text

> Permission is hereby granted, free of charge, to any person obtaining a copy of this
> software and associated documentation files (the "Software"), to deal in the Software
> without restriction, including without limitation the rights to use, copy, modify, merge,
> publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons
> to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
> INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
> PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
> FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
> OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
> DEALINGS IN THE SOFTWARE.

### ISC licence text

> Permission to use, copy, modify, and/or distribute this software for any purpose with or
> without fee is hereby granted, provided that the above copyright notice and this permission
> notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
> SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL
> THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY
> DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF
> CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE
> OR PERFORMANCE OF THIS SOFTWARE.

## Loaded by the browser at run time, not contained here

Only when a natural read-aloud voice is used:

- ONNX Runtime WebAssembly binary 1.18.0 (cdnjs.cloudflare.com): MIT
- `@diffusionstudio/piper-wasm` 1.0.0 (cdn.jsdelivr.net): the package declares MIT; it is a build
  of piper-phonemize (MIT) that includes [eSpeak NG](https://github.com/espeak-ng/espeak-ng) and its
  data, which are under GPL-3.0-or-later. The app neither contains nor redistributes these files.
- the voice models, see below

Only when **Logos** is switched on in the Databases view: logos of the databases from Google's
favicon service. They are trademarks of their owners, shown to identify the linked databases,
and are not stored.

## Read-aloud voices (natural voices)

Piper voice models from `diffusionstudio/piper-voices` on Hugging Face, a
mirror of `rhasspy/piper-voices`. The app does not redistribute them; the
user's browser downloads them. Terms follow each model's training dataset as
stated in its MODEL_CARD (checked 2026-09-16):

| Voice | Model | Dataset | Training | Licence |
|---|---|---|---|---|
| Konrad, Lukas, Marlene, Ines, Rieke, Susanne | de_DE-mls-medium (speakers 0, 1, 2, 4, 5, 10) | Multilingual LibriSpeech, OpenSLR 94 | from scratch | CC BY 4.0 |
| LJ | en_US-ljspeech-medium | LJ Speech (LibriVox) | from scratch | public domain |
| Kristin | en_US-kristin-medium | LibriVox | from scratch | public domain |
| Cori | en_GB-cori-medium | LibriVox | from scratch | public domain |
| Norman | en_US-norman-medium | LibriVox | from scratch | public domain |
| John | en_US-john-medium | LibriVox | fine-tuned from Kristin | public domain |

Rule: a voice is offered only if its whole lineage is openly licensed — its
own dataset and the dataset of every model it was fine-tuned from.

Most Piper voices are fine-tuned from `en_US-lessac`, whose dataset
(Blizzard 2013, Lessac Technologies / Voice Factory) is licensed for research
purposes only, to a named licensee, non-transferable and not for use by third
parties. Voices derived from it were removed on 2026-09-16: lessac, amy,
hfc_female, hfc_male, ryan (medium), alba, northern_english_male and the
Thorsten voices (medium, high, emotional).

