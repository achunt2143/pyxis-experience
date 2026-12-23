# Vela makeover: implementation plan

**Status:** deferred past alpha 7 (Files is the only redesign shipping there). It targets **Alpha 8,
"First impressions"**, the Sonic theme release. That release adds the boot animation and replaces the
temporary webOS sounds with Pyxis's own. The work fits its scope D, "The identity reaches the apps". See
the Alpha 8 section of `geckos/ROADMAP.md`. That scope names Vela's title bar (P6, held for this), per-app
accents (P2), waterdrop icons (P4) and Remochi's bracketed caps.

Decision E is settled: a live window signal from Nova (phase 0, in `geckos`). If phase 0 slips past
Alpha 8, the chrome phases still ship there on today's launcher with the fallback in D5. The live window
then follows in the next alpha. It is expected to be a big change.

Concept: [Vela Concept canvas](https://claude.ai/artifact/R2qNnLkmZjfkTRe3FCXene). Boards: wide light, wide dark,
narrow (places and the open page), the page pane and its menu, Just Type, History in Edit, opening, failing,
New Bookmark, clearing history, and the spec. Written 2026-12-03 against `claude/vela-redesign-7c2d82`
(Alpha 6, `org.pyxis.browser`). Refreshed for decision E (canvas version 43): live tab rows, Close Tab, "Online",
Gecko's failure reasons, and open tabs first in Just Type.

Vela the app shows no web pages. Opening an address asks Nova (`OpenExternalBrowser`) for the one Vela
window, and Evo draws that window like any app. In the concept, the three view pills become **places on
Remochi's time line**:
- a places pane on the left holds Just Type, the rows Top Sites, Bookmarks and History, and under
  "In the Vela window" **one row per open tab, live**;
- the chosen place is in front;
- the tab you pick, or the window's front tab, is a **page pane** that peeks from the right.

The chrome uses Remochi type and controls only. The emoji, the shield, the coloured squircles, the red
strip and the per-row icon buttons all go.

## What "smart" means here

Vela should feel like it always knows where you are, without feeling like AI. Every word on screen is a
fact: something the window reported, or something you did. Nothing on screen is a guess, a ranking or a
summary.

- **Where you are, at all times:** every tab in the Vela window is a row, with its title, address and
  state, and it updates as you browse. The front tab is marked "In front". When the window closes, the
  rows go.
- **No second copies:** typing an address that is already open offers that tab first ("In the Vela
  window"), so pressing Enter switches to it instead of opening it again. Tiles and bookmarks do the same.
- **Plain reasons:** a page that fails says why, in words mapped from Gecko's error code ("the address
  wasn't found", "its security certificate isn't valid"). A Spinner shows only while the page is
  actually loading.
- **History that's complete:** visits made in the window count too, even while the Vela app is closed.
  "Earlier on github.com" and visit counts include them.
- **Quiet:** nothing moves on its own except to follow the window. No suggestions appear unless you type,
  no "you might like" tiles, no badges asking for attention.

## Decision E: the web engine (settled)

**Rule (from the user):** Vela uses only the engine the system already ships: Vela's Gecko ESR build in
`geckos/gecko`. There is no custom engine, no second engine and no engine-like layer of our own. Every
fact comes from that Gecko's own APIs.

**Chosen:** E1. A privileged chrome module inside Vela's existing Gecko patch queue reports the window's
tabs to Nova. Nova re-emits them as a signal to `org.pyxis.browser` and takes a few tab actions back.
- No engine C++ changes.
- No WebExtension, so web pages get nothing new.
- No new process.

**How Vela embeds pages today:** it doesn't. The app calls `openExternalBrowser(url)`, which sends Nova
`OpenExternalBrowser {url}`. Nova starts or raises one single-instance Gecko window with its own profile.
In that profile, Nova's `user.js` sets the homepage and new-tab page to `public/start/`. When a session
is already live, a real URL goes to `vela --profile … <url>` as a remote command. What comes back is
`{sessionId, appId, url}` or an error, once. After that the app hears nothing from the window: no
title, address, load state, page error, favicon or close. Browsing inside the window never reaches
Vela's History.

**Why E1:**
- It answers every row of the table below.
- It fits **ROADMAP.md D9**: the engine stays on the current Gecko ESR and follows its security
  releases. The module is chrome JavaScript under `gecko/patches/pyxis/browser/modules`. That queue is
  already rebased onto each ESR, and JS listeners on `gBrowser` rarely conflict.
- The other options are bigger and fight D9:
  - E2, engine patches for native events or an embedded page view, is large and rebased on every ESR.
  - E3, a different engine embedded in the app, is very large and would reverse D9.
  - E0, the chrome only, stays the fallback (D5), not the plan.

**What the concept needs, and where E1 gets it:**

| Concept part | Source in the Vela window (chrome JS) |
|---|---|
| Tab rows, page pane address and title | `gBrowser.tabs`, `TabOpen` / `TabClose` / `TabSelect`, `onLocationChange` (top level only) |
| Loading Spinner and "Loading" | `onStateChange` `STATE_START` / `STATE_STOP` on the top-level document |
| Failed with a reason | the `about:neterror` / `about:certerror` code of the top-level load (`dnsNotFound`, `connectionFailure`, `netTimeout`, `netOffline`, `nssFailure2`, certificate errors, `redirectLoop`) |
| HTTP errors (404, 500) | the top-level channel's `responseStatus` when it's 400 or higher |
| History from real browsing | committed top-level navigations that are not reloads |
| Favicons on tab rows | `gBrowser.getIcon(tab)`, reduced to a 32px data URI |
| Show Window and switching tabs | `gBrowser.selectedTab = …` plus Nova raising the window |
| Reload, Stop, Close Tab | `gBrowser.reloadTab`, `browser.stop()`, `gBrowser.removeTab` |
| Window closed | the module's `unload`, plus Nova seeing the session end |

Thumbnails stay out (see Out of scope).

**Privacy and permission:**
- Private windows and tabs are never reported.
- The start page is reported as `kind: 'start'`, with no URL.
- Only the app holding the `browser` permission (`org.pyxis.browser`) gets the signal and may call the
  actions. Today that permission already gates `OpenExternalBrowser`.

## Where the code stands

| Piece | Today | Concept needs |
|---|---|---|
| `remochi` | 0.6.0 (hoisted) | nothing new: `RepanelStack` `upcoming`/`keepPast`, `Repanel` `hint`/`peekLabel`, `PopupPanel`, `Toggle`, `Spinner`, `Dialog` are all there |
| `@duyojs/duyo` remochi pack | 1.2.0; `kinds.gen.ts` has the 0.6 props and `remochi.Label` | nothing new |
| App SDK | `createPyxisPacks` writes only `--px-accent`, so Remochi's "on" stays amber; `withInnerAria` forwards `aria-*` to the inner button of `remochi.Button`/`Toggle`/`Slider`; `openExternalBrowser(url)` returns `{sessionId, appId, url}` or throws the native error | the browser-state calls, signal and mock (phase 1) |
| Nova / Echo (`geckos`) | `OpenExternalBrowser {url}` raises or starts the single "browser" window (`echo/src/services/nova.rs`); `Focus` is shell-tier only; Nova already `emit`s signals | the window signal, state call, visit journal and tab actions (phase 0) |
| Vela window (`geckos/gecko`) | ESR 153 with the `gecko/patches/pyxis` queue; the Echo bridge is compiled in; web pages in the browser window get no bridge | a chrome module that reports tabs (phase 0) |
| Vela app | one `remochi.Repanel` with everything stacked in it: the "Browser" Header with a shield or offline Badge; a toolbar with Home, Reload, the address field with a clear X and a star; the suggestions dropdown; the "Active Session" banner; the red error strip; ⚡⭐🕒 pills (`Browser.Pill`); and one scrolling body holding Top Sites, Bookmarks (with the add form card) and History. Rows are adapted React (`rows.tsx`, `pack.ts`) with Open and trash icon buttons; `rendered()` patches `aria-label`s onto inner buttons; 9 lucide icons plus a hand-drawn Vela icon | everything below |
| `model.ts` | storage keys `pyxis_browser_*_v2` (plus legacy migration), `buildSuggestions`, `resolveDirectUrl`, `normalizeUrl`, `recordVisit` (50 max), `formatRelativeTime`, `SITE_COLORS`/`getSiteColor` | kept, extended in phase 2; `getSiteColor` goes |
| Tests | `BrowserApp.test.tsx`, 32 cases in 6 groups | rewritten in phase 8 |
| `public/start/` | the Vela window's own start page (file://, no bridge) | untouched |

## Decisions

The concept is signed off. D1 to D3 follow the recommendations. D4 and D5 changed with decision E.

- **D1. Top Sites.** It stays the first place, built from the bookmarks (no separate pinned list).
- **D2. Removing one entry.** Edit, then Remove, takes effect at once, with no confirm and no Undo.
  Clear History keeps its Dialog. Undo would need a Remochi toast pattern, which is a Remochi change.
- **D3. "Web protection on".** Nothing backs that claim. The places Subheader says **"Online"** or
  **"Offline, pages may not load"**.
- **D4. Forget This Page becomes Close Tab.** With live rows, forgetting a tab that is still open would
  only bring it straight back. The Page menu's item is **Close Tab** (`BrowserTabAction close`). It
  needs no confirm, because Firefox's own Undo Close Tab (Ctrl+Shift+T in the window) covers it.
- **D5. The page pane follows the window.** It shows the tab's current address and title, as reported.
  **Fallback** (no phase 0 yet, or the signal is missing because of an old Vela build): the pane shows
  the address Vela last opened, with the Subheader "Opened from Vela", and no tab rows beyond that one.
  `GetBrowserState` answering "unknown method" is how the app tells.
- **D6. Theme.** Vela already follows `pyxis.theme`, light first. The accent `#0284c7` stays on
  `--px-accent` (title bar mark and rule) and never reaches `--mochi-accent`.
- **D7. Opening a page.** `OpenExternalBrowser` keeps its behaviour (a remote command opens the URL in
  the window). If a tab already shows that URL (same origin and path, ignoring the fragment), Vela
  selects that tab instead (D4's action `select`). This is the "no second copies" rule.
- **D8. Where History lives.** The app's localStorage History stays the list you see and edit, capped
  at 50 as now. Nova keeps a small visit journal so visits made while the app is closed aren't lost. The
  app merges it on start. Firefox's own Places history is not read: it would mean reading the profile's
  `places.sqlite` behind Gecko's back.

## Phases

Each phase lands as its own commit and keeps the app working and its tests passing.

### 0. The window signal (`geckos` repo)
1. **Chrome module** `PyxisTabReporter.sys.mjs` in `gecko/patches/pyxis/browser/modules`, loaded from
   `browser-init.js` for the "browser" window only. Shell and app profiles don't load it.
   - It listens to `gBrowser` (`addTabsProgressListener`, `TabOpen`, `TabClose`, `TabSelect`,
     `TabAttrModified` for title and icon).
   - It keeps a snapshot and sends it over the compiled-in Echo bridge as `nova.ReportBrowserTabs`,
     coalesced to at most one message every 150 ms.
   - It sends `nova.ReportBrowserVisit {url, title, at}` on each committed top-level navigation that
     isn't a reload, skipping private tabs.
   - It handles incoming `select` / `reload` / `stop` / `close` for a `tabId`.
   - **Check first:** that the browser window's process can reach `echo.sock` (the browser session is
     launched through `AppHost::launch_raw`, so it should get the same runtime links as apps), and that
     the bridge lets chrome code call Nova.
2. **Nova** (`echo/src/services/nova.rs`):
   - `ReportBrowserTabs` and `ReportBrowserVisit` are accepted only from the live "browser" session.
   - It re-emits the snapshot as the signal `BrowserTabs`.
   - It appends visits to a journal: the last 500, in the browser app's data directory, as JSON lines.
   - `GetBrowserState {visitsSince}` returns `{snapshot, visits, cursor}`.
   - `BrowserTabAction {tabId, action}` forwards to the module. For `select`, Nova also raises the
     window, since `Focus` is shell-tier and apps can't call it.
   - When the session ends, Nova emits a snapshot with `windowOpen: false`.
   - All of these require the `browser` permission.
3. **Payload:** `{windowOpen, selectedTabId, tabs: [{tabId, kind: 'page' | 'start', url, title, state:
   'loading' | 'loaded' | 'failed', error: {code} | null, httpStatus, favicon}]}`. The full snapshot is
   sent every time; tabs are few, and a snapshot can't drift the way deltas can.
4. **Tests:**
   - Rust: permission and session checks, the journal cap and cursor, and `windowOpen` on session end.
   - The module: a mochitest-style browser test in the patch queue's test dir, or a scripted run in
     `debug/` if that's what the queue uses.

### 1. SDK (`packages/app-sdk`)
- `getBrowserState(visitsSince)`, `browserTabAction(tabId, action)`, `BROWSER_SIGNALS.tabs` and the
  payload types, in `services.ts` / `useEcho.ts`.
- The mock in `EchoClient.ts` keeps a fake window. `OpenExternalBrowser` adds or selects a tab, emits
  loading, then loaded after 400 ms. `.invalid` hosts fail with `dnsNotFound`. So phases 2 to 7 can be
  built and tested before phase 0 lands.

### 2. Model (pure, unit-tested; `packages/apps/browser/src/model.ts`)
- **`Place = 'topSites' | 'bookmarks' | 'history'`** replaces `PillItem['id']`.
- **`WindowState`** is the payload above plus `source: 'live' | 'fallback'`. In fallback it holds one
  tab built from the last open (D5). It replaces `lastOpened`, `lastSession`, `opening` and `error`.
- **New pure functions:**
  - `tabState(tab)` gives the state word: "Loading", "In front", "Not loaded", "Not found (404)" or
    "Server error (500)". A loaded background tab gets no word.
  - `failSentence(tab)` maps error codes to sentences: "Vela couldn't load localhost:3000: the site
    refused the connection." An unknown code ends at the domain.
  - `findOpenTab(window, url)` implements D7's matching.
  - `mergeVisits(history, visits)` dedupes by url, keeps the newest, and keeps the cap.
  - `historyGroups(history, now)` gives Today, Yesterday and Earlier, with empty groups dropped.
  - `sameDomainVisits(history, url, limit = 3)`.
  - `pageFacts(tab, bookmarks, history)` gives `{opened, bookmarked, visits}`.
  - `placeCaption(place, counts)` gives "5 saved", "12 visits", "5 sites".
- **`buildSuggestions`** gains open tabs: up to 3 matching tabs come first, as "In the Vela window"
  options whose action is `select`. The rest is unchanged.
- **Delete** `SITE_COLORS` and `getSiteColor`. Keep the storage keys and the legacy migration.

### 3. The time line (`BrowserApp.view.json`, `BrowserApp.ts`)
Rebuild the root as a `remochi.RepanelStack` (`keepPast: true`), as Files and Terminal did.

- **Panel 0, places:**
  - Header "Vela"; Subheader "Online" or "Offline, pages may not load" (D3).
  - The Just Type field: a `remochi.Input`, search type, placeholder "Search or enter an address…".
  - Rows 01 to 03 for the places, with counts in their captions.
  - A Label "In the Vela window" with one row per tab, in the window's order. Each row shows the
    favicon (or the window glyph), the title, the domain and `tabState`. The Label and rows are hidden
    when the window is closed.
- **Panel 1, the place:**
  - Header and a Subheader count; tiles, bookmark rows, or history under group labels.
  - The foot: Bookmarks has `( New Bookmark )` and `( Edit )`; History has `( Edit )` and
    `( Clear History )` (warning).
- **Panel 2, one of:**
  - the page pane for the tab you picked;
  - New Bookmark.
- **`upcoming`:** while a place is in front, the window's front tab peeks from the right with
  `peekLabel` "Show github.com, in front in Vela". Nothing peeks when the window is closed.
- **When the window changes:**
  - If the pane's tab closes, the pane leaves to the right.
  - If the window closes, the tab rows go and the peek goes.
  - Nothing else moves on its own.
- **Signal handling:** subscribe on create and call `getBrowserState(cursor)` once. Store the cursor in
  localStorage so the journal merge only happens once.
- **Delete:**
  - views and code: `BrowserPill.*`, the toolbar, the banner and the error strip;
  - styles: the `.br-toolbar`, `.br-icon-btn`, `.br-add-tile`, `.br-add-grid` and pill styles;
  - icons: the Home and Reload buttons, the star and the clear X, with their `lucide-react` imports;
  - `rendered()`'s aria patch, since `withInnerAria` covers it.

### 4. Rows and tiles (`rows.tsx`, `pack.ts`)
They stay adapted React (a 50-visit history redrawn on every keystroke). Add `Browser.TabRow`.
- **Place and bookmark rows:** a numeral. **History rows:** the relative time on the right. **Tab
  rows:** the favicon in an 18px box, falling back to the window glyph.
- The name in bold italic; the caption is the address. The right side is a state word, never colour
  alone; "Loading" gets a `remochi.Spinner` with only `size` and `alt`.
- Rows are buttons: the whole row opens. The per-row Open and trash buttons go.
- **Edit mode:** an `editing` prop swaps the right side for a warning `( Remove )`. Rows stop opening
  while editing, and the foot button becomes a blue `( Done )`.
- **Tiles:** the initial in Mochi Light, the name and the domain. A tile whose site is open in a tab is
  tinted and selects that tab (D7). Add Shortcut is the last tile.
- `aria-current` marks the active place row, the pane's tab row and the front tab ("In front").

### 5. Just Type
- Suggestions go in a `remochi.PopupPanel` under the field, as Files' Page menu does.
- Open tabs come first under a small "In the Vela window" Label. Enter on one selects the tab.
- The field gets `role combobox`, `aria-expanded` and `aria-controls`; the list gets `role listbox`
  and its options `aria-selected`.
- Up and Down move the selection. Enter opens the selected option (the first by default), and Escape
  closes the list. Ctrl+L and F6 focus and select the field.
- An outside press closes the list (the PopupPanel's `onDismiss`).

### 6. The page pane, loading, failing, New Bookmark, Clear History
- **Page pane** (one tab):
  - Header is `extractDomain(url)`; the Subheader is the page title, then the full address.
  - A `( Page ⌄ )` dropdown opens a PopupPanel with Reload, Stop (only while loading) and Close Tab
    (D4).
  - Body: `.kv` facts (Opened, Bookmark, Visits) and "Earlier on {domain}".
  - Foot: `( Show Window )` (`select`, which raises the window on that tab) and a `remochi.Toggle`
    "Bookmark" (amber means on).
  - Fallback (D5): Reload and Show Window reuse `OpenExternalBrowser` as today, and Close Tab becomes
    "Forget This Page".
- **Loading:** driven by the tab's `state`, not by Nova's call.
  - The foot shows a Spinner and "Loading in Vela…" (`role status`).
  - The row says Loading.
  - While `OpenExternalBrowser` is in flight and no tab has reported yet, the pane already shows the
    domain and "Opening in Vela…".
- **Failed:**
  - The foot gets Remochi's 2px tone line, "Not loaded", the `failSentence` and `( Retry )`
    (`reload`), with `role alert`.
  - The row says "Not loaded" in error ink.
  - HTTP 4xx and 5xx aren't failures: the row and foot say "Not found (404)" or "Server error (500)" in
    the normal ink.
  - A window that didn't start at all keeps today's Nova error: "Vela couldn't open … : its window
    didn't start."
- **History:** failed loads aren't recorded, and neither are reloads.
- **New Bookmark pane:**
  - Header "New Bookmark"; Subheader "It shows in Top Sites too".
  - Title (optional) and Address fields, labelled above.
  - One `role alert` line: "Enter an address such as https://example.com or localhost:3000."
  - Foot: `( Cancel )` and `( Save Bookmark )`. Enter saves.
- **Clear History:** the `remochi.Dialog`: "Clear browsing history?" / "This removes all 12 visits from
  Vela's history. It can't be undone. Bookmarks stay." / `( Cancel )` `( Clear History )`. It also
  advances the journal cursor, so cleared visits don't come back. Firefox's own history is not touched,
  and the Dialog doesn't claim it is.

### 7. Widths, motion, theme, accessibility
- **Narrow:** under 768px (`matchMedia`, as `TerminalApp.ts` does), one pane at a time.
  - 20px slivers, each a named button ("Back to Vela", "Show github.com, in front in Vela").
  - Vela opens on the places pane, so Just Type comes first.
  - Top Sites drops to two columns.
- **Motion:** panes enter and leave from the right on `--mochi-ease-forward` / `--mochi-duration-stack`.
  - Tab rows that appear or go fade, with no slide, so a busy window doesn't make the list dance.
  - State words change without animation.
  - `data-motion` Reduced fades, and Off is instant.
- **Live region:** one polite `role status` per tab state change in the pane's tab only ("github.com
  loaded", "Not loaded"). Background tabs stay silent.
- **Theme:** dark error ink `#ff8a85` (5.0:1) as `--vela-error-ink`.
- **Check:** contrast in both themes, greyscale, and high contrast. Favicons sit on a neutral 18px box,
  so a dark favicon on a dark pane still reads.

### 8. Tests and docs
- **Model tests** in a new `model.test.ts`:
  - each new function;
  - the error-code table;
  - `findOpenTab` matching;
  - the journal merge and cursor;
  - URL normalization, moved here from the app tests.
- **`BrowserApp.test.tsx`**, against the SDK mock window:
  - Keep: loading and migration, the Nova open/search/empty/failure paths, the history cap, the network
    poll, and the storage-failure cases.
  - New:
    - tab rows appear, update and go;
    - the front tab peeks;
    - opening an open URL selects its tab;
    - Loading, then loaded, and the failure sentence;
    - 404 wording;
    - Close Tab, Reload and Stop;
    - visits from the journal merged once;
    - Clear History advancing the cursor;
    - fallback mode when `GetBrowserState` is unknown;
    - Edit/Remove/Done;
    - New Bookmark validation;
    - Just Type's tab options and keyboard;
    - narrow slivers.
  - Remove: the pill, star, clear-X, banner and red-strip cases.
- **Docs:**
  - CHANGELOG entries in both repos;
  - the signal and actions in the Nova service docs;
  - the module in `gecko/patches/README.md`;
  - Edit/Remove rows in `docs/remochi-component-guide.md`.

## Order and size

1. **Phase 0** (`geckos`, medium–large) runs in parallel with **phases 1 to 4** (this repo). The SDK
   mock stands in until 0 lands.
2. Phase 2 is small. Phases 3 and 4 are the bulk; land them together.
3. Phases 5 and 6.
4. Phase 7, then 8. Tests are updated in every phase; 8 is the sweep.
5. **Integration:** run the app against a real Vela ESR build. Check the reporter's message rate on a
   page with many tabs, and that private windows report nothing.

## Dependencies

- **Remochi, Duyo:** none (Remochi 0.6.0, Duyo 1.2.0).
- **SDK:** phase 1 (this repo).
- **Nova / Echo / Vela window:** phase 0 (`geckos`). It must keep to D9: chrome JS in the existing patch
  queue, re-checked on each ESR rebase like the rest of the queue.
- **Canvas gotcha** for whoever refreshes the concept: a `Remochi.Spinner` given `active` or
  `style-type` blanks its board silently. Pass only `size` and `alt`.

## Out of scope

- Showing pages inside the app, a custom or second engine, and engine patches beyond the chrome module (E2, E3): the system Gecko only.
- More than one Vela window: the module reports the browser window it runs in, and a second window
  would need a window level in the payload.
- Tab thumbnails or screenshots.
- Reading Firefox's Places history or bookmarks, and two-way bookmark sync with Firefox.
- Undo for Remove (D2).
- A separate pinned list for Top Sites.
- Import and export.
- The start page in `public/start/`.
