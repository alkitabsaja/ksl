# Vox Veritatis: JSON static API, plan and milestones

Goal: export `interlinear.sqlite` to plain JSON files that any static page can load and search with HTML + JS.
No server, no D1, no build step, no framework.

## Layout

```
web/
  index.html  license.html  base.js  app.js  license.js  style.css
  sw.js  manifest.webmanifest  icons/  _headers
  data/v1/
    manifest.json          schema, build id, counts, license, attribution
    books.json             [{code, name, abbr, testament, chapters}]
    morph.json             morphology code -> description
    text/GEN/1.json        {"book","chapter","verses":{"1":"¶ Pada mula{H7225} ..."},"gloss":[4]}
    words/GEN/1.json       {"verses":{"1":[[surface,translit,[strongs],morph,gloss]]}}
    lex/H4.json            entries H400-H499 (word, translit, gloss, id gloss, meaning)
    occ/H4.json            {"H430":["GEN.1.1", ...]}
    search/ot.json nt.json [[book,chapter,verse,"plain text"]]
    search/lemma.json      {"G3056":[lemma,translit,gloss,verse count]}
```

- A verse with no stage 4 translation gets its joined word glosses and its number in the chapter's `"gloss"` list, so the page can label it.
- `books.json` `verses` is the highest verse number per chapter; verse 0 (a Psalm title) is stored as `"0"`.
- H9000+ particle codes are not dictionary entries.
- Every data URL carries `?v=<build>` from `manifest.json`, so files can be cached for long and still update.
- `_headers`: `Access-Control-Allow-Origin: *` on `/data/*` if other sites may use the API.

## Search (all in the browser)

| Input | Example | Files loaded |
|---|---|---|
| Reference | `Yoh 1:1`, `Kej 1` | one chapter |
| Strong's | `G3056` λόγος (Jhn 1:1), `H430` אֱלֹהִים (Gen 1:1) | one `lex` + one `occ` |
| Greek or Hebrew lemma, transliteration | `ἀρχή` (G746), `ראשית` (H7225) | `lemma.json` |
| Indonesian words | `pada mula` | `ot.json` / `nt.json`, scanned in memory |

- Niqqud, cantillation and Greek accents are stripped before matching.
- Limit: the TR source is transliterated only, so inflected Greek in Greek script cannot be searched. Lemmas and Strong's work.
- No search library and no inverted index. Measured on 31,218 verses (desktop Node): scan 1-7 ms, index under 0.1 ms,
  parse 15 ms either way, and both files are 1.34 MB gzip, so an index saves no download. Store the search text
  already lowercased and accent-free. Add an index only if M4 times a scan above about 100 ms on a real phone.

## Size (measured 2026-12-15)

Method: stage 1 database built from the public sources (books, words, lexicon), and text extrapolated from
`exported/KSL.bbl.mybible` (9,006 of 31,218 verses). Estimates, not a real export.

| Part | Files | Raw | Gzip |
|---|---|---|---|
| words (English glosses) | 1,189 | 27 MB | 7.2 MB |
| text (extrapolated) | 1,189 | ~8 MB | ~3 MB |
| lex, with English meaning | 201 | 8 MB | 2.3 MB |
| occ | 144 | 4.4 MB | 1.1 MB |
| search ot + nt (extrapolated) | 2 | ~5 MB | ~1.4 MB |
| lemma.json | 1 | 1.1 MB | 0.34 MB |

Total about 2,730 files and 54 MB (estimate). The real stage 1 export measures 2,582 files, 39.2 MB raw, ~10.9 MB gzip (word glosses in English, fallback text); the natural Indonesian text adds a few MB. Cloudflare Pages free allows 20,000 files and 25 MiB per file
([limits](https://developers.cloudflare.com/pages/platform/limits/)).
A reader loads about 2 KB gzip to read a chapter, and about 6 KB more for the word view (medians).

## Data source, install and offline

- Data URL, in order: `?data=URL`, `<meta name="vox-data" content="URL">` in `index.html`, then `data/v1/` next to the page.
  Same site or https only. The CSP `connect-src` is the allow-list (now `'self'` and `https://cdn.jsdelivr.net`); a fork on another host adds it there and in `license.html`.
  Example: `https://cdn.jsdelivr.net/gh/USER/REPO@v1.0.0/web/data/v1/`. Pin a tag; a branch name is cached for hours.
- `license.html` reads `manifest.json` of the data in use and shows license, sources and which URL the data came from.
- Install: `manifest.webmanifest`, icons, `sw.js`. Page files: network first, cache offline. Data files (`?v=build`): cache first, so a chapter works offline once read. A new build id empties the data cache.
- jsDelivr limits: [packages over 50 MB or single GitHub files over 20 MB are not supported by default](https://github.com/ashitakaze/jsdelivr). The full export will be about 54 MB raw and still grows (M3), so it may not fit. Decide in M5: host only text, books and manifest on jsDelivr, or split the data.
- GitHub Releases files send no CORS headers, so they cannot host this data (reported by [pmndrs](https://pmndrs.github.io/denoiser/docs/getting-started/models-and-weights); not tested here).
- Idea for M5: a "save all for offline" button. All chapter text is only about 3 MB gzip.

## Client

- Words in the text are tappable (`<span class="w" data-s="H430">`); every verse number is a button that opens the verse word by word, which is also the keyboard path. The panel is a native `<dialog>`; a definition is copied node by node keeping only `<b>`, `<i>`, `<br>`.
- Vanilla JS and about 5 KB of own CSS. Flask and FlightPHP are not needed for static files. Pico CSS is left out,
  because its colours would need overriding and checking for AAA anyway.
- Hash routes: `#GEN.1`, `#G3056`, `#q=pada+mula`.
- AAA contrast (7:1) for reading text, AA for navigation; keyboard use, `lang="he" dir="rtl"` / `lang="grc"`,
  light and dark, 320 px width.
- JSON is inserted with `textContent`. Lexicon `meaning` HTML passes a tag allowlist. CSP allows same origin only.

## Milestones

One script or page file per step, tested on `testkit/mkdb.py` before sending.

| # | Deliverable | Done when | Status |
|---|---|---|---|
| M1 | `scripts/export_json.py` + `testkit/test_json.py`: manifest, books, text. `--book`/`--group`/`--testament` | Prints books, chapters, verses, translated vs gloss fallback, files, bytes, largest file. Full run: 66 / 1,189 / 31,218 | Done. Toy tests 18/18. Real stage 1 database: 66 / 1,189 / 31,218 verses (all fallback, no translations loaded), 1,191 files, 3.3 MB raw, ~1.4 MB gzip, largest PSA 119 (10 KB), 7.5 s. Not yet run on your full database |
| M2 | `web/index.html`, `app.js`, `style.css` + `testkit/test_web.js`: read a chapter | Works locally and on a phone; contrast checked | Done. jsdom tests 26/26 (page logic, safe text, no inline script, contrast, spacing). Real headless Chromium on 390 px and 1100 px, light and dark: axe (WCAG 2.2 A/AA/AAA rules + best practice) 0 violations, no horizontal scroll, no console errors. Not yet seen on a physical phone or screen reader. Later changes: renamed Vox Veritatis (web/ only); license on its own page (`license.html`); data URL setting; install and offline (`sw.js`). jsdom tests now 43/43. Real Chromium: Chrome reports no manifest or installability errors, visited chapters and the license page open with the web server stopped, an unvisited chapter shows the error message, and `?data=https://example.org/` is refused by the CSP |
| M3 | words, lex, morph export + tap-a-word panel (`export_json.py`, `panel.js`) | Words 446,154 (TR reading B); AI gloss coverage printed | Done. `test_json.py` 28/28, `test_web.js` 57/57. Real stage 1 database: 446,154 words (equals the database), 22,717 lexicon entries in 201 files, 2,582 files, 39.2 MB raw, ~10.9 MB gzip, 12 s. Gloss coverage is printed by source (stage 1 only: 99.8% English lexicon, so no AI glosses in that run). Morphology: 1,818 codes used by words, 32 with no description (125 words, the raw code is shown). Real Chromium, 390 px, light and dark: axe 0 violations with the page, the word panel and the verse panel open; Esc closes; focus moves to the panel title. Not yet run on your full database, not tried with a screen reader |
| M4 | occ, search files + search box | All four search types pass tests; real search time noted | Todo |
| M5 | `_headers`, README section with the API shapes, deploy | Live on Pages | Todo |

Run the export on your own machine, never in CI: CI builds stage 1 only, so it would publish English glosses.

```powershell
python scripts\export_json.py --db output\interlinear.sqlite --out web\data\v1
python -m http.server -d web 8000
npx wrangler pages deploy web
```

## Open decisions (default applies if you just say "go M1")

1. **License in `manifest.json`.** `README.md` says CC BY-NC-SA 4.0, `exported/LICENSE.md` says CC BY-NC-ND 4.0.
   ND stops API users from sharing adapted data. Default: BY-NC-SA, plus STEPBible CC BY 4.0 attribution.
2. **Untranslated verses.** Default: publish them as labelled word glosses.
3. **Cross-references and KBBI.** Default: left out (TSKe has its own distribution terms).

## Handoff

M1 to M3 done. Next: M4 (occurrences and search files, search box). The export is `python scripts\export_json.py --db output\interlinear.sqlite --out web\data\v1`; run it again after any gloss or translation change. Open the page with `python -m http.server -d web 8000` (not file://); `web/data/` is generated, keep it out of git. Reuse `bible_export_common.py` (book selection, gloss priority,
verse translation) and `book_names_id.py`. `README.md` describes a `functions/` read API that is not in the repo;
this static export can replace it for read access.
