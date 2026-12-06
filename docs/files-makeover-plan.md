# Files makeover: implementation plan

Alpha 7, roadmap item G. It carries the Terminal's redesign ([terminal-makeover-plan.md](terminal-makeover-plan.md))
to Files: **panes on Remochi's time line, actions in menus at the bottom, one pane at a time when narrow.**
Components are used as in the [Remochi component guide](remochi-component-guide.md). Written 2026-12-05
against `main` after Alpha 6; `remochi` 0.6.0, `@duyojs/duyo` 1.2.

This is a UI redesign. No filesystem call, scope or privilege rule changes: `fs.ts`, `model.ts`'s
`isReadOnly`, the unlock flow and every `fsCall` in `FilesApp.ts` stay as they are.

## Where the code stands

Files already runs on a `remochi.RepanelStack` (Places, Folder, and an Inspector panel created while a file is
previewed), but each pane still carries a toolbar:

| Piece | Today | After |
|---|---|---|
| Folder pane header | `New Folder` button in the Header | the Header is the folder name only |
| Folder pane toolbar | Places, Back, Forward, Up buttons; breadcrumbs; list/grid segmented control; Sort button; Search | breadcrumbs and Search stay as the pane's location row; every command moves to the bottom |
| Status bar | count, Unlock/Lock, Hidden toggle, Refresh | count and Unlock/Lock only |
| Places header | a `>` button (narrow only) | gone; `( Folder )` at the bottom (narrow only) |
| Inspector header | Badge and a close `x` | Badge only; `( Close )` at the bottom beside Rename and Delete |
| Narrow | `keepPast: false`; RepanelStack's own `narrowFit` already shows one pane | `keepPast: true`: the Places pane stays as a 20px sliver ("Back to Places"), as in Terminal |

## The bottom of each pane (the 32px edge, `.files-pane-foot`)

- **Folder:** `( Places )` (narrow only), `( Go ⌄ )`, `( View ⌄ )`, and on the right `( New Folder )`.
  - **Go menu:** Back, Forward, Parent Folder, Refresh. An item shows only when it applies (Back needs history, Parent Folder not at `/` or `~`), because Remochi's popup actions have no disabled state.
  - **View menu:** Show as Grid or List, Sort by Name / Size / Modified / Type (the current one carries its direction, and choosing it again flips it; a new key starts at the order the old Sort button gave it: name and type ascending, size and modified descending), Show or Hide Hidden Files.
- **Places:** the storage meter, then `( Folder )` (narrow only).
- **Inspector:** `( Close )` on the left, `( Rename )` and `( Delete )` on the right, as now.

The menus are `remochi.PopupPanel`s owned by `Files.Browser` and anchored to their buttons, opened a tick later
(Terminal's `openSessionMenu` does the same: the popup closes on any click outside it, the opening one included).
The per-entry context menu stays on `Files.App`.

## Keyboard

Unchanged: Ctrl+F, Ctrl+N, Ctrl+H, F5, Alt+←/→/↑, Backspace, Escape, and the listing's arrows, Home, End, Enter, F2, Delete,
Menu / Shift+F10. The menu buttons are ordinary buttons, so Tab and Enter reach every command that left the toolbar.

## Selectors

The on-device suites (`geckos/scripts/serial-tests/*.txt`) only name Files by app id; they use no Files DOM
selector. The unit tests do, and these change:

| Was | Is |
|---|---|
| `button[aria-label="Go Back"]`, `"Go Forward"`, `"Parent Directory"` | items `Back`, `Forward`, `Parent Folder` in the Go menu (button `aria-label="Go menu"`) |
| `[title^="Sort by"] button`, the ViewSelectButton | items in the View menu (button `aria-label="View menu"`) |
| `[data-files-hidden-toggle]` | the View menu's `Show Hidden Files` / `Hide Hidden Files` |
| the status bar's Refresh button | Go menu's `Refresh` (F5 unchanged) |
| `button[aria-label="Back to folder"]` | same label, now the `( Folder )` button at the bottom of Places |
| `button[aria-label="Places"]`, `"Close Inspector"`, `"Clear Search"`, `[data-files-unlock]`, `[data-files-lock]`, `New Folder`, `.files-entry`, `.files-crumb`, `input[placeholder="Search…"]` | unchanged |

## Tests

jsdom measures every element 0 wide, which Remochi's stack reads as narrow (one pane drawn, the past one inert).
`testUtils.tsx` stubs the stack's `getBoundingClientRect` to 1024 wide by default (`setWidth(400)` for narrow), so
the existing tests keep exercising the wide layout.

## Phases

Phases 1 and 2 landed as one commit (the views and the menus depend on each other); tests and docs follow.

1. **Panes and the foot.** The `.files-pane-foot` style; Folder, Places and Inspector views move their commands to it; `keepPast: true`.
2. **Menus.** Go and View popups in `FilesBrowser`; `sortChoice` in `model.ts` (pure, unit-tested) replaces `nextSort`.
3. **Tests.** Update the groups above; add a menu group (items follow state, Sort choices, Hidden, Refresh) and a narrow group (Places, Folder, sliver).
4. **Check.** `npm test`, `npx eslint .`, the dev server at a wide and a narrow width, light and dark.

## Out of scope

Multi-select, drag and drop, copy and paste of files, and anything that adds a filesystem call.
