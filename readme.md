# Daily Devotional App

Lightweight SPA that renders a daily devotional, keeps plans in `localStorage`, and retrieves Scripture from the Berean Standard Bible (BSB) via https://bible.helloao.org.

## Scripture API (BSB)

1. Every reading entry that includes a `reference` string now hits `https://bible.helloao.org/api/BSB/{BOOK}/{CHAPTER}.json` to retrieve the canonical text for that book/chapter.
2. The app parses the reference (book name, chapter, verse range) and only renders the requested verses in the “BSB passage” panel; validated book and chapter JSON is cached locally when storage is available, and rendered results are cached in memory.
3. Since the API is the single source of truth for the BSB text, any Scripture passages that exist inside your CSV or JSON plan bodies are ignored (the parser strips them when it detects the reference text, leaving `body` available for reflections or devotionals).

## Plans & editing

- **Default study**: Daily Lite opens new users on Day 1 of Dwelling With God, bundled in `dwelling-with-god-whole-bible.json` (1,134 readings). The original `dwelling-with-god.json` remains available for local reader plans and safe reference-based migration. Use “Switch to default study” in the menu to return to it.
- **CSV import**: Drop a CSV (see the provided samples) onto the “Select CSV” button. The parser maps recognized columns (`day`, `date`, `title`, `reference`, `body`, `questions`, `prayer`, etc.) into plan entries, but the textual Scripture text in the CSV is discarded because the app fetches the BSB text online. Use the `body` column for reflections instead.
- **JSON editor**: Use the “Edit active plan (JSON)” modal to tweak your plan; once saved, it overwrites the active plan in `localStorage` and the UI refreshes.
- **Plan hook**: The `<select id="planSelect">` element keeps a `data-active-plan-id` attribute and dispatches a `planchange` `CustomEvent` whenever a new plan becomes active so other scripts can react.

## Offline reading

- Open the app while online once to install the versioned service worker and cache the reading plans, meditation data, and core interface. A successful visit to a Scripture chapter also saves its validated BSB JSON when Cache Storage is available.
- Without a connection the app can reopen, navigate the plan, display summaries, context notes, reflections, prayers and walks, and read chapters already saved on that device. Unvisited chapters and streaming audio require a connection; no fabricated or partial Scripture is shown. Browser storage may be cleared or evicted.
- The shell is cached as a coherent release. When changing shell files, bump the service worker cache version and corresponding asset URL(s). The waiting update activates after older open tabs close. Only this app's prior shell caches are removed; BSB and other apps' caches are preserved.

## Restoration checks

Run `node restoration-tests.cjs` and `node offline-tests.cjs` from the repository root. These exercise migration, navigation, data and offline behavior with deterministic storage/network mocks; a real browser check is also required before release.
