# PIM makeover (Notes, Contacts, Tasks): implementation plan

**Status:** Deferred to **Alpha 8, "First impressions"**. It ships alongside the Sonic identity (Pyxis's own sounds in place of the temporary webOS ones) and the boot animation. It belongs under scope D, "The identity reaches the apps". See the Alpha 8 section of `~/geckos/geckos/ROADMAP.md`. Revisit the tokens and colours against that release before building.

How Alpha 8 bears on this plan:
- **Bracketed caps (D):** the buttons written `( New Note )` here take whatever form replaces remochi's bracketed caps.
- **Accents (D, P2):** the app accents (D3) come from the manifests and `appinfo.json`. They stay in the title bar only.
- **Strings (F):** every new string goes into the message catalogue rather than a literal. That covers "Saved", "Not saved", "4 open · 2 done", the menu items and the dialog text.

Concept: [PIM Apps Concept canvas](https://claude.ai/artifact/Gq1mhekZsJEk7ALvSnyUgq) (per app: wide light,
wide dark, narrow, empty, search, editing, delete confirm, save error; Tasks also clear done; plus the shared
patterns board). Signed off 2026-12-03. Written against `main` at `12116c1`, on `claude/pim-redesign-82c04a`.

The concept makes the three apps one family on **Remochi's time line**. Each app has the same three panes:
**places** (what to look at, with counts), the **list** of items, and the **item** in front. The filter
pills, colour-coded categories, avatar gradients, priority colours and the red save strip go. Words, Labels
and Remochi controls replace them. Each app's accent (Notes #eab308, Contacts #0d9488, Tasks #7c3aed)
stays in the title bar only.

## Where the code stands

| Piece | Today | Concept needs |
|---|---|---|
| `remochi` | 0.6.0 in all three apps | the same. `Label`, `PopupPanel`, `Avatar`, `Checkbox`, `ViewSelectButton`, `DateInput`, `upcoming` / `peekLabel` are all there |
| `@duyojs/duyo` remochi pack | 1.2.0, includes every kind above (the Terminal makeover added them) | nothing new |
| App SDK accent | `appAccentTokens` writes `--px-accent` only (`identity.ts:369`), so "on" is amber already | nothing. **No SDK change is needed** |
| Notes | 2 panes (list with pills, editor). Header `( + Note )`. Red `saveErrorBanner`. `CATEGORY_COLORS`. 7 `lucide` icons in the editor | 3 panes: places, list, editor. Note menu. Save state in the foot |
| Contacts | 2 panes (list with pills and the A–Z `Directory` island, detail card). Gradient avatars (`getAvatarGradient`). 14 icons in the 656-line `ContactDetail.view.json` | places pane (with Import / Export All), `remochi.Avatar` rows, letter Labels, detail sections Reach / Work / Details / Notes, Contact menu |
| Tasks | 3 panes (lists with the "List progress" bar, stream, inspector). Coloured priority chips (`TaskPill`, `PRIORITY_CONFIG`), lucide icons in `ViewRow` | places with counts and a Today Badge, Checkbox rows with priority words, ViewSelectButtons for drafting and priority, right peek of the next open task |
| Stores | `notes`, `contacts`, `tasks` and their document shapes | **unchanged** (Bloom's desktop search reads them) |

## Decisions (as signed off on the canvas)

- **D1. Places pane.** The filter pill rows become the first pane: rows with counts. In Notes these are All Notes, Pinned, then Label "Categories". In Contacts, All, Starred, then Label "Groups". In Tasks, the views, then Label "Lists". The category values themselves don't change.
- **D2. Save state lives in the front pane's foot.** One slot says "Saved", Spinner "Saving…", or copy feedback (`role=status`). A failure puts Remochi's 2px `--mochi-error` tone line on the foot, with "Not saved", one sentence and `( Retry )` (`role=alert`). The red banner and its `AlertCircle` go.
- **D3. Words instead of colour.** `CATEGORY_COLORS`, `getAvatarGradient`, `PRIORITY_CONFIG`'s colours and `chipStyle` go. Category and priority are written as words in captions and on the right of rows. Contacts uses `remochi.Avatar` (initials, neutral).
- **D4. Item actions.** The everyday ones sit in the foot on the 32px edge: `( New Note )`, `( Email )` `( Call )`, `( Add )`. The rarer ones go in one dropdown Button opening a `remochi.PopupPanel`:
  - `( Note ⌄ )`: Copy, Export as Markdown, Delete Note…
  - `( Contact ⌄ )`: Copy Email, Copy Phone, Export vCard, Delete Contact…
  - Tasks keeps `( Delete Task )` in the inspector.
- **D5. Icons.** The three apps drop `lucide-react` and `pyxis.Icon`. Search shows a text "×" clear button, and the star is an amber glyph. The tests that check every named icon draws are removed with the icons.
- **D6. Delete and clear.** `remochi.Dialog`, `tone: warning`. The title names the item ("Delete “Alpha 6 release checklist”?"), the body is one sentence, and the confirm button repeats the verb (`Delete Note`, `Delete Contact`, `Delete Task`, `Clear Done`). The canvas showed a bottom sheet under 768px. If `remochi.Dialog` doesn't do that itself, we keep its centred form, because a sheet would need a Remochi change.
- **D7. Tasks' right peek.** The stack's `upcoming` is the next open task after the selected one, with `peekLabel` ("02 Next"). Tapping it opens that task. The "List progress" bar goes; the Subheader says "4 open · 2 done".
- **D8. Narrow (<768px).** One pane at a time with 20px slivers. Contacts peeks the selected contact as the right sliver. Tasks keeps quick add in the stream with the field focused (an existing test).

## Phases

Each phase lands as its own commit, with tests and lint passing. Each app is checked in the browser preview in light, dark and narrow before it's committed.

### 1. Models (pure, unit-tested; each app's `model.ts`)
- **Notes:**
  - Add `placeCounts(notes)` for All, Pinned and each category.
  - Add `groupNotes(list)`, which returns the Labels "Pinned" and "Notes".
  - Add `subline(note)`, which returns "Work · edited 2h ago · 312 words", built from the existing `formatRelativeDate` and the word count.
  - Remove `CATEGORY_COLORS`.
- **Contacts:**
  - `categoryCounts` already exists; add the All and Starred counts beside it.
  - Add `caption(contact)`, which returns the company, else the email, else the phone.
  - Keep `groupByLetter` and `getInitials`.
  - Remove `getAvatarGradient` and `pillStyle`.
- **Tasks:**
  - Add `nextOpen(tasks, selectedId, view)` for the peek.
  - Add `summary(tasks, view)`, which returns "4 open · 2 done".
  - Add `priorityWord(p)` (blank for none) and `dueWord(task, today)`, which returns "Today", "Tomorrow", "Overdue · 28 Nov" or "3 Dec".
  - Remove `PRIORITY_CONFIG`'s colours and `chipStyle`, and replace `chipItems` / `priorityPills` with ViewSelectButton option lists.
- **Shared:** a `saveWord(status)` in each app, returning "Saved", "Saving…" or "Not saved". The function is duplicated rather than shared, because only these three folders may change.

### 2. Notes (`packages/apps/notes`)
- **`NotesApp.view.json`:**
  - A `remochi.RepanelStack` of three Repanels: `Notes.Places` (new), `Notes.List` and `Notes.Editor`. `keepPast` stays false and `peek` is retuned for three panes.
  - Remove `saveErrorBanner`.
  - The Dialog follows D6.
- **`Notes.Places` (new kind):**
  - Header "Notes" and Subheader "7 notes".
  - Rows for All Notes and Pinned, then Label "Categories" and a row for each category, each with its count on the right. `aria-current` marks the active row.
- **`Notes.List`:**
  - Header with the place's name, then search (`remochi.Input`) with a text "×" clear button.
  - Rows grouped under Labels "Pinned" and "Notes". `NoteRow` shows the title, a caption snippet and the date on the right.
  - The foot holds `( New Note )`.
  - Remove `Notes.Pill` and the `NotePill.*` files.
- **`Notes.Editor`:**
  - Header with the title and Subheader `subline`.
  - Fields: Title `Input`, Category `Dropdown`, Pinned `Toggle`, and the body `TextArea`.
  - Foot: `( Note ⌄ )` with its PopupPanel, and the save/feedback slot (D2).
- **`notes.css`:** rewritten on Remochi tokens. The canvas `theme.css` classes it keeps are `.pane`, `.row`, `.cap`, `.foot`, `.alert` and `.count`, with Remochi spacing.
- **Keys:** Ctrl+N, Ctrl+F and Escape keep their behaviour. Back moves the stack one pane left.

### 3. Contacts (`packages/apps/contacts`)
- **`ContactsApp.view.json`:** three panes, `Contacts.Places` (new), `Contacts.List` and `Contacts.Detail`. Banner and Dialog as in Notes.
- **`Contacts.Places`:**
  - Rows for All and Starred, then Label "Groups" with Personal, Work, Family and Other.
  - The foot holds `( Import )` and `( Export All )`. Export All is hidden when there are no contacts, as now.
- **`Directory.tsx` (island):**
  - Each row shows `remochi.Avatar`, the name, the caption, and an amber ★ when starred.
  - Letter `Label`s replace the coloured headers.
  - The A–Z rail stays above 5 contacts, with empty letters disabled.
  - Remove the `lucide` Star.
- **`ContactDetail.view.json`:**
  - Rebuilt with Avatar lg and the name as the Header, with the company and job title in the Subheader.
  - Sections: Label Reach (email, phone, address), Work (company, title), Details (Category `Dropdown`, Starred `Toggle`, Birthday `DateInput` with Clear) and Notes (`TextArea`).
  - Email and phone stay `mailto:` / `tel:` links.
  - Foot: `( Email )` `( Call )` `( Contact ⌄ )`, plus the save slot.
  - This should roughly halve the file's 656 lines.
- **Titles:** the test for "the title wrappers the old app had" pins `New Contact`, `Export all contacts (.vcf)`, `Star Contact`, `Export vCard (.vcf)` and `Delete Contact`. Those `title`s move onto the new controls so the test stays as is.

### 4. Tasks (`packages/apps/tasks`)
- **`Tasks.Lists`:**
  - Header "Tasks" and Subheader `summary`.
  - View rows (All Tasks, Today with a `remochi.Badge` count, Upcoming, Completed), then Label "Lists" (Inbox, Work, Personal, Shopping) with counts.
  - `ViewRow.tsx` loses its lucide icons, or becomes a Duyo view if the island is no longer needed.
  - Remove the progress bar.
- **`Tasks.Stream`:**
  - Search at the top.
  - `TaskRow` shows a `remochi.Checkbox`, the text, a caption (due word, list) and the priority word on the right. Overdue reads "Overdue" in the caption rather than red.
  - Done tasks go under a Label "Done".
  - Foot, top to bottom:
    - drafting `ViewSelectButton`s (No Date / Today / Tomorrow; None / Low / Medium / High)
    - the "Add a task…" `Input` and `( Add )`
    - `( Clear Done )` and the Sort `Dropdown`
  - Remove `TaskPill.*`.
- **`Tasks.Inspector`:**
  - Done `Checkbox` with the name as the Header.
  - Priority `ViewSelectButton`, Due `DateInput` with Clear, List `Dropdown` and Notes `TextArea`.
  - `( Delete Task )`, and a foot reading "Created 30 Nov · Saved".
  - The close button keeps its `aria-label`.
- **Peek:** `upcoming` and `onUpcomingOpen` on the stack (D7), as the Terminal does.
- **Dialogs:** Clear Done and Delete follow D6.

### 5. Widths, motion, accessibility, docs
- **Narrow:** checked against the canvas's narrow boards for all three apps. Slivers are named buttons.
- **Motion:** panes move on `--mochi-ease-forward` / `--mochi-duration-stack` and honour `data-motion`. Typing and autosave never animate.
- **Contrast:** checked in both themes. The app accents appear only in the title bar.
- **Docs:** a CHANGELOG entry under `[Unreleased]`, and a status line in this plan.

## Tests

Each app's test file is updated in its phase.

- **Kept as they are (behaviour doesn't change):**
  - loading, the spinner and empty states
  - autosave timing (500 / 600 ms, one save per burst)
  - flushes on pagehide, beforeunload and destroy
  - search and Escape, Ctrl+N and Ctrl+F
  - vCard import and export, and local-day dates
  - the narrow quick add
  - Notes' `rerenderCost` test
- **Rewritten:**
  - The pill tests become places rows, with the same counts and filters.
  - The save-error tests look for `role=alert`, "Not saved" and Retry in the foot instead of the banner.
  - Copy feedback is read from the foot's status slot.
  - Delete and clear check the new titles and confirm words.
  - The Tasks chip tests drive the ViewSelectButtons.
  - "flags overdue and due-today rows" checks the words, not the colours.
- **New:**
  - Notes' three-pane navigation (Back from the editor goes to the list).
  - The Note and Contact menus.
  - Tasks' peek: it shows the next open task, opening it selects that task, and there's no peek on the last task.
  - Pure tests for the new model functions.
- **Removed:** the "draws every icon it names" tests, since D5 removes the icons.

Every phase runs `npm test` and lint. `duyo-views --check` keeps the generated views in step.

## Order and size

1. Phase 1 (small; lands with each app's commit rather than on its own, since it removes code the old views use).
2. Phase 2, Notes (medium).
3. Phase 3, Contacts (the largest, because of the detail view).
4. Phase 4, Tasks (medium; the structure is already three panes).
5. Phase 5 (small).

That gives three app commits, plus one for the CHANGELOG and docs.

## Out of scope

- Changing the store names or document shapes.
- Shared SDK or Remochi changes, including a bottom-sheet Dialog (see D6).
- User-defined categories or lists.
- Rich text or Markdown preview in Notes.
- Contact photos.
- Recurring tasks.
- Sync between apps (for example, a contact's birthday appearing as a task).
- Vela.
