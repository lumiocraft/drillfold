# drillfold

Flashcards with real spaced repetition, in a browser tab. No account, no install, no server: your decks live in your own browser and the app works offline after the first load.

![Deck list](docs/decks.png)

Most flashcard apps are either heavy desktop programs you have to install and sync, or web apps that want an account before you can study. This one is a static page: open it, add cards, study. Close the tab and everything is still there next time.

## Start here

1. Download `drillfold.zip` from the [latest release](https://github.com/lumiocraft/drillfold/releases/latest) and unzip it.

2. Open `index.html` in a browser, or serve the folder with `python3 -m http.server` if you want to import your own cards.

3. Pick a deck and start. Nothing is uploaded; cards you import stay in the browser.

## What it does

- **Real spaced repetition.** An SM-2 style scheduler with learning steps, ease factors, lapses and relearning, not a fixed "see it again tomorrow" loop.
- **Import from anywhere.** Paste from Excel, a CSV/TSV file, or Anki's own *Notes in Plain Text* export. Front, back and an optional tags column.
- **Cram mode.** The night before an exam, go through the whole deck without touching the schedule.
- **Undo.** Answered too fast? Undo puts the card and its history back.
- **Progress you can read.** Reviews today, streak, share of good/easy answers, what is due in the next 24 hours, a 7-day chart and a per-deck table.
- **Backup and restore.** One JSON file with every deck, card and answer. Move it to another browser or keep it as a copy.
- **Keyboard first.** `space` flips, `1`-`4` grade, `u` undoes, `esc` leaves the session.
- **Phone friendly.** Same app at 390 px wide, with touch-sized buttons and no horizontal scrolling.

| Study | Progress |
| --- | --- |
| ![Study screen](docs/study.png) | ![Progress screen](docs/progress.png) |

Import preview shows what will be added and which lines could not be read:

![Import dialog](docs/import.png)

On a phone:

<img src="docs/mobile.png" alt="Study screen on a 390px wide phone" width="300">

## Colours

Warm charcoal with one orange accent, solid fills only, no gradients. Orange for momentum: it marks the review buttons and the streak, while the four grade buttons keep their own meaning (red again, amber hard, green good, lime easy).

## Try it

Open `index.html` in a browser. That is the whole install. Any static file server works too:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Press **Add the sample deck** to get 30 electrical-engineering basics and see how the scheduler behaves.

## Import your cards

1. **Anki**: *Browse, select notes, File, Export, Notes in Plain Text (.txt)*, then paste the file contents into **Add cards**. Front and back columns line up with this app's format.
2. **Excel / Google Sheets**: two columns (front, back) and an optional third for tags. Copy, paste, done.
3. **CSV/TSV file**: choose the file in the import dialog. Tabs, commas and semicolons are detected automatically, quoted fields are supported.

Rows with a missing front or back are listed with their line number instead of being silently dropped. Duplicate fronts inside one import are skipped.

## How the scheduling works

The numbers are visible in the code (`src/scheduler.js`) and covered by tests:

| Setting | Value |
| --- | --- |
| Learning steps | 1 minute, then 10 minutes |
| Graduating interval | 1 day |
| Easy on a new card | 4 days |
| Starting ease | 2.5 (clamped between 1.3 and 3.5) |
| Hard on a review card | ease -0.15, interval x 1.2 |
| Good on a review card | interval x ease |
| Easy on a review card | ease +0.15, interval x ease x 1.3 |
| Again on a review card | lapse counted, ease -0.2, interval x 0.5, back to relearning |
| Maximum interval | 3650 days |

Every answer button shows what it will do before you press it (`Again 1m`, `Good 10m`, `Easy 4d`). Cards that answer *Again* or *Hard* during learning come back later in the same session, up to twice, then wait for the next session.

## Your data

- Cards, decks and answer history are stored in `localStorage` under `drillfold-v1`, in this browser, on this device.
- The app makes no network requests. `app.js` and `src/` contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`, and CI fails if one appears. `sw.js` is a service worker that caches this app's own files so it opens offline; it does not talk to anything else.
- No analytics, no fonts or scripts from a CDN, no accounts.
- Clearing site data for the page deletes your decks. Download a backup first if that matters.

## Honest limits

- **No `.apkg` import.** Anki's binary collection format needs a SQLite reader in the browser; this app reads Anki's plain-text export instead. Images, audio and cloze cards are not supported, only text front/back.
- **No sync between devices.** Use the backup file to move decks. There is no server by design.
- **One profile per browser.** Two people sharing a browser share the decks.
- **Learning steps are fixed** at 1m/10m in this version. They are constants in `src/scheduler.js`, not a setting yet.
- **Statistics are basic**: today, streak, good-or-easy share, 24-hour due count and a 7-day chart. No forecast graph, no per-card history view.
- **Tested in Google Chrome only** (desktop 1280x820 and a 390x844 phone viewport) with real keyboard and touch input. Firefox and Safari were not tested. The offline cache needs a secure context, so it works on `https://` and `localhost`, not from a `file://` page.
- **No accessibility audit.** Keyboard navigation, focus outlines and an `aria-live` card region are in place, but no screen-reader testing has been done.

## Tests

```sh
npm test
```

44 tests over the scheduler, the importer and the statistics, using only `node --test` (Node 20 or newer). CI runs them on Node 20, 22 and 24, plus two guards: no network calls in app code, and every file the page loads must exist.

## License

MIT. No code copied from Anki or any other flashcard app; the scheduler is an original implementation of the published SM-2 idea.

---

Made by Lumiocraft - https://github.com/lumiocraft
