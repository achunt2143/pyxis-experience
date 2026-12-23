# App Installer makeover: implementation plan

**Status:** Deferred to Alpha 8, "First impressions" (alongside the Sonic identity and the boot animation); see
the Alpha 8 section of `geckos/ROADMAP.md`. Revisit the tokens and colours against that release first.

- **Scope D (the identity reaches the apps):** take `--inst-accent` from the manifest accent (P2) instead of
  hard-coding `#ea580c`; use `waterdrop(size)` icons (P4) for the title-bar mark and any package glyph; and
  restyle the foot buttons, which the concept draws as remochi's bracketed caps ("( Install )"), however that
  item resolves.
- **Scope F (words):** the state words, peek labels and error text in phase 1 go into the message catalogue,
  not literals in `model.ts`.
- **Alpha 11 ("Open ecosystem")** turns the Installer into the store (browse, categories, screenshots, updates,
  Flatpak). Keep the Packages pane and the package pane general enough to take those, and don't build
  scan-only assumptions into them.

Concept: [App Installer Concept canvas](https://claude.ai/artifact/VBxGnKNE9pgCFghGkAVkjq) (wide light, wide dark,
narrow, each wizard step, permissions, install failed, launch error, the installed list and the remove confirm).
Written 2026-12-03 against `main` at `12116c1`.

The concept replaces the Wizard and Installed tabs with **one Packages pane and the wizard as a sequence on
Remochi's time line**: Packages (01) → the package (02) → Install (03) → Done (04). The past stays on the left as
a column and a sliver; on Review, the Install step peeks from the right. The chrome is Remochi type and controls
only; the Installer's orange (`#ea580c`) stays on the title-bar mark and its own `--inst-accent`.

Everything here lives in `packages/apps/installer`. No SDK, Duyo, Remochi or Echo change is needed.

## Where the code stands

| Piece | Today | Concept needs |
|---|---|---|
| `remochi` | 0.6.0 | nothing more: `Label`, `RepanelStack` `upcoming` / `keepPast`, `Repanel` `sequence` / `peekLabel` / `hint`, `Dialog`, `ProgressBar` |
| `@duyojs/duyo` remochi pack | 1.2.0, exposes all of the above (the Terminal already uses them) | nothing more |
| App SDK `bindInstaller` | `packages`, `progress {phase, message, package}`, `result`, `installError`, `install`, `remove`, `refresh`, `reset` | nothing more; per-phase messages are remembered in the app (D3) |
| App SDK accent | no longer writes `--mochi-accent` | nothing more |
| Installer app | one `remochi.Repanel`; Header with Rescan; two tab Buttons; a `remochi.Wizard` (Choose / Review / Install / Done, Next and Back); an Installed tab with inline Confirm / Cancel; tinted alert boxes; `pyxis.Icon` throughout; a MutationObserver that locks the Wizard's Back | everything below |

## Decisions to make first

The concept made these; they're listed so they can be overruled before the build.

- **D1. One list, two sections.** The Installed tab is `installedOf(packages)`, the same scan filtered. The
  Packages pane shows **Available** and **Installed** sections; search filters both (today it filters only the
  installed list). Ctrl+F and Escape keep working.
- **D2. Done arrives on its own.** When the install finishes, the stack moves to Done; no Next press. While an
  install runs, the Packages sliver and the Review column are locked (dimmed, `inert`) until it finishes or fails.
- **D3. Install steps as rows.** Verifying, Installing and Registering each show Done, Running or Waiting (and
  Failed on the step that broke) with that phase's message. The SDK gives only the current message, so the app
  keeps the ones it has seen.
- **D4. Remove confirms in a `remochi.Dialog`**: "Remove Notes?" / "Notes and its data are removed from this
  device." / `( Cancel )` `( Remove )` (`warning`). It replaces the inline Confirm / Cancel.
- **D5. Dropped:** the "N applications registered" line (`registeredApps` counts the whole registry, not this
  package) and any display of `signed`. Done shows a Launcher row instead ("Listed as an app" / "Not listed").
- **D6. Permission names.** Apps declare `filesystem.read`; `ENFORCED_PERMISSIONS` uses `filesystem:read`. The
  Installer keeps telling the truth ("Recorded") and the mismatch is left for a separate change across manifests
  and the bridge. Alternative: normalise `.` to `:` in `model.ts` only for the label, which would make the
  Installer claim enforcement the bridge may not do. Recommendation: leave it.

## Phases

Each phase lands as its own commit and keeps the app working and its tests passing.

### 1. Model (pure, unit-tested; `src/model.ts`)
- **`StepRow {phase, word, message}`** and `stepRows(progress, seen)`: `word` is `'Done' | 'Running' | 'Waiting' |
  'Failed'`; `seen` is the per-phase message map kept by the app.
- **`listSections(packages, query)`** → `{available, installed}`, each filtered by name, title, vendor and
  description. Replaces `filterInstalled`.
- **`rowCaption(pkg)`** ("1.0.0 · Example Corp", "0.1.0 installed · Pyxis Project") and **`rowState(pkg)`**
  ("Update", "Older", or nothing) from `upgradeKindOf`.
- **`actionWord(pkg)`**: Install, Upgrade, Reinstall or Downgrade. **`peekLabel(pkg)`**: "Install Weather 1.0.0".
- **`permissionWord(perm)`**: Enforced or Recorded, with the one-line note the concept uses.
- **`sequenceNumber(i)`**: "01".."04", as the Terminal's `sessions.ts` does.
- Keep `formatSize`, `compareVersions`, `phasePercent`, `isInstallingPhase`, `plural`. Tests in `model.test.ts`.

### 2. The stack (Duyo views)
- **`InstallerApp.view.json`**, rebuilt as a `remochi.RepanelStack` with `keepPast`, `peek: 320`, `upcoming`,
  `onUpcomingOpen` and `onActiveIndexChange`:
  - **Panel 0, Packages:** Header "Packages", Subheader ("3 packages found · 1 installed"), a `remochi.Input`
    search, `remochi.Label` "Available" and "Installed" over two Repeaters of `Installer.PackageRow`, and
    `( Rescan )` on the 32px foot. Empty and scan-error states are plain text in the body.
  - **Panel 1, the package (Review):** Header is the title, Subheader "1.0.0 · Example Corp · 42 KB". Fact rows
    (package, version, architecture, type, maintainer, size), the description, `remochi.Label` "Permissions" over
    permission rows, and the downgrade sentence with a `remochi.Badge` when it applies. The foot holds
    `( actionWord )`, and for an installed package `( Open )` and `( Remove )`.
  - **`upcoming`:** an Install Repanel with `sequence {index: 3, label: actionWord}` and `peekLabel`. Opening the
    peek runs the install, the same as the foot button.
  - **Panel 2, Install:** Header "Install", Subheader (the package), `remochi.ProgressBar`, the step rows, the error
    text and `( Retry )` on failure, and the install log once it exists.
  - **Panel 3, Done:** Header "Done", Subheader "Weather 1.0.0 installed", fact rows (Launcher, type), the log, and
    the foot `( Open Weather )` `( Install Another )`. The launch error shows under the Subheader.
- **`Installer.PackageRow`**, rewritten: numeral, bold-italic name, caption, state word on the right; a button with
  `aria-label` "Weather 1.0.0, available" / "Notes, installed 0.1.0, update 0.2.0" and `aria-current` on the open one.
- **New `Installer.StepRow`** and **`Installer.PermRow`** (the second replaces `PermBadge`).
- **Delete:** `ChooseStep`, `ReviewStep`, `InstallStep`, `DoneStep`, `InstalledPane`, `InstalledRow`, `PermBadge`,
  the tab and toolbar markup, every `pyxis.Icon` and the `lucide-react` import and dependency.

### 3. Behaviour (`InstallerApp.ts`)
- **Moving on the line:** picking a row sets `selected` and moves to panel 1; a sliver moves back. `push()` still
  diffs before writing.
- **Install:** the foot button or the peek calls `install(pkg, force)` once (the existing double-start guard
  stays), moves to panel 2 and locks panels 0 and 1. On `done`, move to panel 3 (D2); on `failed`, unlock and show
  Retry. Arriving back at Packages after Done or a failure resets and rescans, as `startOver` does today.
- **Seen messages:** a `Map<phase, message>` filled from `progress`, cleared on each new install.
- **Remove:** `( Remove )` opens the Dialog (D4); confirming calls `remove`, returns to Packages and rescans;
  failure shows "Failed to remove Notes." under the Subheader.
- **Open:** `launchFromDone` / `launchInstalled` keep their guards and the "Could not launch X." error.
- **Delete:** the MutationObserver, `inst-wizard-locked`, `guardNext` and `wizardStepped`.

### 4. Style (`installer.css`)
- Port the concept's `theme.css` classes onto Remochi tokens: pane body and foot, rows (`.num .cap .state`),
  fact rows (`.kv`), step rows, log (`--font-mono`, `--mochi-surface`), `.locked` (opacity and `pointer-events`).
- **`--inst-error`:** `--color-error` in light; `#ff8a85` in dark (4.5:1 on the dark panel). Errors are text in
  that colour, never tinted boxes. `--inst-accent: #ea580c` for the title-bar mark only.
- Follows `pyxis.theme`; nothing forces a theme.

### 5. Widths, motion, accessibility
- **Narrow:** under 768px (`useWidthClass` or the stack's own narrow mode), one pane at a time with 20px slivers
  named "Back to Packages" and, on Review, "Install Weather 1.0.0". The foot buttons stay.
- **Motion:** panes move on `--mochi-ease-forward` / `--mochi-duration-stack`; the ProgressBar fills without easing
  under `data-motion="off"`.
- **Accessibility:** slivers and rows are named buttons; the install error is `role="alert"`; the step rows are a
  list with `aria-live="polite"`; focus goes to the front pane's Header when the stack moves.
- **Check:** contrast in both themes (including `--inst-error`), greyscale, and high contrast.

### 6. Tests and docs
- **App tests** (`InstallerApp.test.tsx`), rewritten for the stack and keeping each behaviour the current suite
  covers:
  - lists packages in two sections and carries the window id;
  - picking a row opens its pane; the peek and the foot button install;
  - the phases run to Done with no Next, showing each step row;
  - panels behind are locked during an install and only one `install` call is made;
  - failure shows `[data-install-error][role=alert]` and Retry; returning to Packages rescans;
  - `[data-launch-error]`, and a guard against a double launch;
  - search with Ctrl+F / Escape across both sections;
  - Remove opens the Dialog; Cancel keeps it; confirming removes; `[data-installed-error]` on failure.
- **Model tests** for the new functions.
- **Browser check** in the preview (`.claude/launch.json`): light, dark and narrow.
- **Docs:** a CHANGELOG entry under the current alpha.

## Order and size

1. Phase 1 (small).
2. Phases 2 and 3 together (the bulk; the old views go in the same commit so nothing half-works).
3. Phase 4.
4. Phase 5.
5. Phase 6, with tests also kept green in every commit before it.

## Out of scope

Fixing the permission-name mismatch (D6), showing signatures, installing from a file picker or URL (the
Installer still lists what the scan finds), multiple installs at once, and Vela.
