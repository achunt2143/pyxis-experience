# Settings makeover: implementation plan

**Status:** Deferred past alpha 7; targets **Alpha 8, "First impressions"**, alongside the Sonic identity (Pyxis's own sounds replacing the temporary webOS ones) and the boot animation. See the Alpha 8 section of `ROADMAP.md` in the geckos repo. Before building, revisit the tokens and colours and D1–D5 against that release.

Alpha 8 overlap:
- **Scope D** settles Settings' accent (P2, in place of the hard-coded `--st-accent`) and remochi's bracketed button caps, which the "( Save )" / "( Power ⌄ )" buttons in this plan follow.
- **Scope F** moves every string in this plan into the message catalogue: captions, state words, message lines and Dialog copy.

Concept: [Settings Concept canvas](https://claude.ai/artifact/H5TAFyeRoP1XmShYQbpBdw) (wide light, wide dark, narrow,
Network, Date & Time, Users & Lock, Sound, About, Power with its confirm, and the spec). Signed off 2026-12-03.
Written against `claude/settings-redesign-498134` (Alpha 6, after the `org.pyxis.<app>` id migration).

The concept keeps the eight sections and every setting's behaviour and changes only how they're shown. It applies
the Terminal's ideas to Settings:
- **The rail** becomes rich rows: a numeral, the section name, and a caption with that section's state right now.
- **Cards go.** Group boxes and choice cards become uppercase Labels over flat 54px rows, 32px in.
- **Deeper content opens as panes** to the right on Remochi's time line: lists, forms and anything over six rows.
- **Actions** sit on the 32px bottom edge or in a PopupPanel menu.
- **Destructive actions** ask in a `remochi.Dialog`.
- **The right-hand peek** shows only when something is waiting on you.

## Where the code stands

| Piece | Today | Concept needs |
|---|---|---|
| `remochi` | 0.6.0 at the root and in `package.json` | nothing more |
| `@duyojs/duyo` remochi pack | 1.2.0: has `remochi.Label`, `remochi.PopupPanel`, and `upcoming` / `onUpcomingOpen` / `keepPast` / `peekLabel` (the Terminal already uses them) | nothing more |
| App SDK accent | `appAccentTokens` writes only `--px-accent`, so Remochi's "on" stays amber | nothing more; no SDK change in this plan |
| Shell (`SettingsApp.*`) | Two-panel `RepanelStack`. The rail has a Header, a Divider, a `ListHeader` "PREFERENCES" and `Settings.RailRow` with lucide icons, plus a footer "Pyxis OS x". The stage has a `← Sections` back button and a hidden `h1`. `powerDialog` uses "Are you sure…" copy. | A nameplate Header and Subheader on both panes, numeral rows with live captions, slivers instead of the back button, and a third pane for drills |
| Section views (15, in `sections/`) | `Settings.Groupbox` cards, `Settings.Choice` cards, `st-*` rows, `AlertBanner`s | Labels, setting / choice / drill / fact / field rows, message lines, the bottom edge |
| Islands (`IslandViews.tsx`, 1,731 lines) | Card-shaped React islands. `PowerBrightnessCard` and `NetworkConfigCard` each hold a whole section's worth of controls, and `AccountRoster` and the Reset button confirm inline. | The same logic split per pane, drawn with the shared row classes; confirms raised to the shell's Dialog |
| `settings.css` (417 lines) | Card, choice and banner styles; `@media (max-width: 768px)` shows the back button | The row patterns, the edge, the drill chevron, narrow slivers and motion |
| Tests | 2,800 lines. They select on `data-settings-section`, `data-settings-stage`, `data-settings-rail`, `data-settings-back`, `.mochi-item.selected` and many control `data-*` attributes. | Keep every `data-*` hook a control still has. Rewrite the rail, back-button, card and inline-confirm cases. |
| `.claude/launch.json` | No Settings entry | A `settings-dev` entry, so the browser preview can check light, dark and narrow |

## Decisions to make first

- **D1. What "Remove Maya?" says about files.** `deleteAccount` (`packages/app-sdk/src/accounts.ts:78`) calls `org.pyxis.accounts.delete`. Settings can't see whether Echo also removes the home folder. Recommendation: until Echo's behaviour is confirmed, the body says only what's certain: "Maya can no longer sign in on this device." Add the files sentence once someone checks the Echo service.
- **D2. Dark error colour.** Remochi's dark `--color-error` (#ef5350) is about 3.4:1 on the dark pane. Recommendation: Settings defines `--st-error` as `var(--color-error)` in light and #ff8a85 in dark (4.6:1), and every error message line uses it. Raise a note for Remochi to adopt it, the same way the Terminal's `--term-*` tokens are headed there. This needs no SDK change.
- **D3. Where the peek shows.** The concept earns the peek for three things: Access open, no password set, Network dropped. Recommendation: it shows in any section except the one it would open, the most urgent first (Access, then Network, then Password). It hides while a drill pane is open, because the third pane then owns the right edge.
- **D4. Islands stay islands.** Recommendation: keep React islands where they hold timers, async state or validation (wallpaper, scrubber, zone list, Wi-Fi, interfaces, displays, privileged access, app permissions, diagnostics). Split the two whole-section cards into one island per pane or group. Each island gets a new look; its logic and `data-*` hooks stay. Converting the islands to Duyo views is out of scope.
- **D5. `lucide-react`.** Once the rail icons and `glyph.tsx`'s uses go, Settings may no longer need lucide. Recommendation: drop the dependency in the last phase if nothing uses it, and keep it otherwise.

## Phases

Each phase lands as its own commit and keeps `npm test` and lint passing. Each commit is checked in the browser
preview in light, dark and narrow.

### 1. Shell and shared row patterns
1. **Preview:** add a `settings-dev` entry to `.claude/launch.json`.
2. **Tokens (`settings.css`):** keep `--st-accent` (#64748b) off `--mochi-accent`, add `--st-mono` and `--st-error` (D2), and delete the card, choice-card and banner styles as their last users go in later phases.
3. **Row classes:** add the concept's row patterns, taking sizes from the canvas `theme.css`:
   - setting row (`.st-set`, with `.txt` / `.val`)
   - choice (`.st-choice .opts`, plus the stacked form with hints)
   - drill row (`.st-drill`, with a chevron and an optional value)
   - fact (`.st-fact`)
   - field (`.st-field`, label above, error below)
   - message line (`.st-msg`, `.st-msg.err`)
   - bottom edge (`.st-edge`)
   - two columns (`.st-cols`), used only when the pane is wider than 900px
4. **Parts:**
   - `Settings.Groupbox` becomes a `remochi.Label` plus a plain container. Its name stays so the section views keep working until their own phase.
   - New `Settings.Setting` (text, caption, one control slot) and `Settings.Drill` (name, caption, value, `ontap`; a button with `aria-describedby` on the caption).
   - `Settings.Choice` turns into a radiogroup of `remochi.Radio`, inline or stacked by a `layout` prop. Its `data-*` values and `onPick` stay.
   - `Settings.Fact` and `Settings.Field` take the new classes.
   - `AlertBanner` becomes `MessageLine`: `role="alert"` for errors, `role="status"` otherwise.
5. **Rail:**
   - `Settings.RailRow` shows the numeral, a bold-italic name, a caption and an optional state word, and gets `aria-current="page"` when its section is open.
   - The lucide icons go.
   - The rail's Header keeps "Settings". The footer becomes the rail's Subheader (`footerText`), and the Divider and "PREFERENCES" `ListHeader` go.
6. **Captions:** add `railCaption(section, state)` and `railState(section, state)` to `model.ts`, pure and unit-tested. The shell keeps a small `RailState`, filled by the sections it already talks to: theme and wallpaper, volume and output, animation and text size, connection, time and zone, user and lock delay, brightness and displays, hostname and uptime. A section that hasn't answered yet shows no caption, never a guess.
7. **Stage:** the section's Header is its name as a nameplate, with a Subheader that each section sets (`setSubheader`). The `← Sections` button goes. On narrow and medium widths the rail's sliver is a named button, "Back to Settings", which does what `backToRail` does today, and `data-settings-back` moves onto it. The hidden `h1` goes, because the Header is now the heading.
8. **Drills:** the stack gains a third `remochi.Repanel`, `drillPanel`, hidden until used. A section calls `openDrill(kind, props)`. The shell creates that kind into the drill host, sets its Header, and moves the stack to index 2. The section then shrinks to its 320px column and the rail to a sliver. Going back, or opening another section, destroys the drill. Only one drill level exists; no drill opens another.
9. **Power dialog:** the copy moves to the concept's wording ("Shut down Pyxis?" / "Every app closes, and anything you haven't saved is lost."). `requestPower` grows into `confirm(kind, subject?)`, which the remove-person and reset confirms also use (phases 5 and 6). `pendingPower` keeps working as before, so the power tests stay valid.

### 2. Appearance and Accessibility
- **Appearance:**
  - Theme becomes inline Radios: Light, Dark, Auto. Under Auto, a caption gives the next switch time.
  - Launch Bar becomes inline Radios: "Along the bottom", "Down the left".
  - Wallpaper motion becomes a Toggle, "Flowing colours".
- **Wallpaper:** `WallpaperPreview` keeps its time pill and `WallpaperGrid` becomes thumbs. `Scrubber` uses a `remochi.Slider` with "( Back to Now )" and "( Back to Pinned )". "Follow the day" and "Pin …" become Radios.
- **Accessibility:** these become stacked Radios with hints:
  - Animations
  - Text size (75/100/125/150%)
  - Pointer size

  High contrast and Reduce transparency become Toggles. The revert-on-failure behaviour stays, now shown as a message line.
- **Subheaders and captions:** Appearance shows "Light · Daylight wallpaper"; Accessibility shows "Animations full · text 100%".

### 3. Sound and Network
- **Sound:**
  - Volume becomes a level row; Mute becomes a Toggle instead of an icon button.
  - Output and input devices become listbox rows (`role="option"`, `aria-selected`) with "In use".
  - The microphone gets a level row and a mute Toggle.
  - System sounds become setting rows, each with ( Play ) and a named `aria-label`.
  - ( Play Test Tone ) moves onto the edge.
  - Slider flushing on leave and the mute revert stay.
  - The System Sounds rows and the test tone follow the Sonic theme's sound set. Its names and captions replace the four webOS-era ones in the concept.
  - Alpha 8's scope B adds alert volume, a start-up sound switch and visual alerts to Settings → Sound. The redesigned section includes them: a level row and two Toggles.
- **Network:** split `NetworkConfigCard` into:
  - a **facts** group (status, network, interface)
  - **Interfaces**: one row per interface with an Up/Down word and a Toggle instead of Enable/Disable
  - **Name and DNS**: fields with ( Save ). Validation, Enter-to-submit and the `role="alert"` errors stay.
  - **Wi-Fi**: listbox rows. The selected network expands in place to a passphrase field and an affirmative ( Join ), and "Other network…" adds a name field. The list becomes a drill pane when there are more than six networks.
  - **The edge**: ( Scan ) and ( Disconnect ). "Found 4 wireless networks" is a message line.
- **Subheaders and captions:** "72% · Built-in Speakers"; "Connected to home-5g". The state word is "Offline" when disconnected.

### 4. Date & Time, Time Zone, Location
- **Date & Time:**
  - The time is shown in 64px Mochi Light.
  - The 24-hour clock becomes a Toggle.
  - Drill rows: "Time zone" (zone, UTC offset) and "Location" (place or coordinates), plus the existing privacy caption.
- **Time Zone (drill):**
  - The search field and grouped `ZoneList` become rows with "Current" on the selected one.
  - Choosing a zone gives a message line: "Time zone set to Tokyo (UTC+9)."
  - The `TimeZone` view moves from inline to the drill host.
- **Location (drill):** the existing fields and validation in the field pattern ("Latitude runs from 90 S to 90 N."). `Daylight` stays inside it.
- **Subheader and caption:** "3:42 PM · Los Angeles". The fallback "The time service hasn't answered…" becomes a message line.

### 5. Users & Lock
- **You:** an Avatar drill row (Profile) and a Password drill row. The Password row's caption reads "A password is set." or "No password is set.", as `UserPassword` says today.
- **People on This Device:** `AccountRoster` rows, each a drill, plus "Add a person…" as a drill.
  - A person's drill holds what the roster's row actions do today.
  - Remove goes through `confirm('remove', name)` and the shell Dialog (D1). The inline Confirm/Cancel goes.
- **Lock:**
  - "Lock after" becomes a Dropdown: `LOCK_NEVER` plus `LOCK_AFTER_MINUTES`.
  - "Lock when it sleeps" becomes a Toggle.
  - ( Lock Now ) and ( Log Out ) go on the edge, with no confirm, as today.
- **Password (drill):** current, new and confirm fields, the existing checks as field errors, and an affirmative ( Change Password ) or ( Set Password ) on the edge.
- **Profile (drill):** name, the avatar and accent swatches (`Settings.Swatch` restyled), and Save.
- **Caption:** "Andrew · locks after 10 min".

### 6. System and About
- **System:**
  - The Header gets a `( Power ⌄ )` dropdown Button on its baseline. It opens a `remochi.PopupPanel` with Sleep, Restart and Shut Down, and each one goes through the shell Dialog. The three power tiles go.
  - Split `PowerBrightnessCard` into **Screen** (a brightness level row and a Do Not Disturb Toggle), **Power Source** (a fact) and **Reset** (a setting row whose ( Reset ) calls `confirm('reset')`; the inline Confirm Reset goes).
  - Drill rows, each moving its card into the drill host: **Displays** (`DisplayCard`), **System access** (`PrivilegedAccessCard`, with its time left as the value) and **App permissions** (`AppPermissionsCard`, a Toggle per permission).
  - Subheader: "Brightness 80% · on battery, 64%".
- **About:**
  - The facts move to the fact pattern, with Kernel and Hostname in mono.
  - The Pyxis paragraph.
  - Storage gets a `ProgressBar` per partition with a named `aria-label`.
  - Echo Services become rows with Online, or Offline in `--st-error`.
  - The edge holds ( Refresh ) and "Checked 3:41 PM". It still refreshes when you open About.

### 7. Peek, widths, motion, accessibility
- **Peek (D3):**
  - The stack's `upcoming` is a Repanel with a `peekLabel`: "Open System access, 4:12 left", "Open Network, offline", or "Open Password, none set".
  - Opening it goes to that section and, for Access and Password, straight to its drill.
  - The pure `predictPeek(railState)` in `model.ts` decides which peek shows.
- **Widths:**
  - Wide (1280px and up): the rail and the section side by side.
  - Medium: the rail becomes a 125px sliver whenever a drill is open.
  - Narrow (under 768px): one pane at a time, with 20px named slivers either side and the Header at 30px.
  - The widths are read the way `TerminalApp.ts` reads them (`matchMedia('(max-width: 768px), (pointer: coarse)')`), and the old `@media` back-button rule goes.
- **Motion:** panes enter and leave to the right on `--mochi-ease-forward` / `--mochi-duration-stack`. Reduced motion becomes a fade of 150 ms at most; Off is instant (`[data-motion]`). The current `.st-section` fade is replaced.
- **Accessibility:**
  - Slivers, rows and drill rows are named buttons.
  - Radiogroups and listboxes carry labels.
  - Every icon-only control that's left has an `aria-label`.
  - Contrast is checked in both themes and with high contrast on.

### 8. Tests and docs
- **Tests:**
  - Rewrite the rail group in `SettingsApp.test.tsx` around `aria-current` and captions, the back-button test around the sliver, the inline-confirm tests (reset, remove person) around the Dialog, and the power tests for the new copy and the menu.
  - Add tests for drills (open, back, switching section closes the drill), for the peek, and for `railCaption` / `railState` / `predictPeek`.
  - Every `data-*` hook a control still has stays as it is.
- **Contrast test:** a contract test that `--st-error` and the state words reach 4.5:1 on `--mochi-panel-bg` in both themes.
- **Docs:** a CHANGELOG entry and the notes for Remochi (D2). Each phase also updates the notes in the shared notes folder.

## Order and size

1. Phase 1 (the bulk of the plumbing; every later phase depends on it).
2. Phases 2 to 6, one section group each. Each phase works against phase 1, so their order is flexible.
3. Phase 7, then phase 8. Tests are rewritten inside each phase as its cases change; phase 8 adds the new groups and the docs.

## Out of scope

Converting islands to Duyo views, new settings, SDK or Echo changes (including whatever D1 finds), a search box in
the rail, and Vela.
