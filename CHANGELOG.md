# Changelog

All notable changes to Pyxis Experience: Bloom (the desktop shell and its
overlay), the `@pyxis/app-sdk` package, and the eight built-in apps. Format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

The compositor, bus, Nova, vela patches and image live in the sibling repo; see
[`../geckos/CHANGELOG.md`](../geckos/CHANGELOG.md). Many shell features here
need the matching Evo, Echo and vela bridge entries from that changelog.

## [Unreleased]

## [0.8.0-alpha8] - 2026-12-29

Alpha 8 ("First impressions").

### Added

- Vela's start page: open tabs, bookmarks, history and search suggestions, in
  Remochi's components (`packages/apps/browser/src/start`). It follows the
  theme setting and shows the desktop's wallpaper.
- Now playing: a card in quick settings and on the lock screen (hidden there
  when notifications are), and `useNowPlaying`, `mediaCommand` in the SDK.
- `nameWindow` (`@pyxis/app-sdk/duyo`): the title bar and cards say what is open.
- The message catalogue (`words/en`, `npm run words`) and its lint.
- Settings → Sound: alert volume, start-up sound, visual alert, window sounds.
- The logo in Setup and Settings → About.

- Wi-Fi, the battery, the clock and the volume follow Echo's signals in the bar, quick
  settings, the lock screen and Settings (`useNetworkStatus`); they were read every 30 s.
- Settings → Updates: what is new in a version, its size and the download's progress.
- The power options, opened by holding the power button.

### Changed

- Notes, Contacts and Tasks as one family of panes: places, the list and the item
  (`packages/app-sdk/src/duyo/panes.ts`, `panes.css`).
- Settings: the rail says each section's state, and longer matters open in a pane
  beside their section (`data-settings-open`, `data-settings-drill`).
- The App Installer on Remochi's time line.
- Remochi 0.7.0, Duyo 1.4.0.

### Fixed

- The desktop's search finds notes, contacts and tasks again, and a note or task
  made from it lands in Notes or Tasks. It asked for them by names no app has had
  since alpha 6, so on a device it found none and what it made was never seen.
- A shell that restarts on a locked screen drew its bars and the newest
  notification until Echo had answered. It now draws nothing before that
  (`useSessionState`'s `known`), and starts on the lock page without its Veil.
- Notes no longer says "Saved" for a new note nothing has been written in.
- The Terminal on a device says when its shell didn't start, and Enter tries
  again; it used to show the development mock.
- `callMethodStrict` rejects on a device whose bridge never answered, so a save
  that didn't happen offers Retry.

## [0.7.0-alpha7] - 2026-12-13

Alpha 7 ("Install, update, recover"): the installer app, Settings → Updates,
Files redesigned, and a copy scrub across the shell and apps.

### Installer (Alpha 7)

#### Added
- `packages/apps/setup` (`org.pyxis.setup`, "Install Pyxis" in a live session,
  "Welcome to Pyxis" at first boot): Remochi's Wizard through language,
  keyboard, disk, encryption, account, time zone and a review that asks for the
  disk's model typed back; welcome, progress and done in the waterdrop
  FloatingPanel. Bloom opens it by itself when `setup.getMode` is `live` or
  `first-boot`.
- `@pyxis/app-sdk` `setup.ts`: the `org.pyxis.setup` client, dev mock and a
  contract test that reads `setup.rs`.

### Files (Alpha 7)

#### Changed
- Places and the folder as panes on a `RepanelStack`, commands in Go and View
  menus at the bottom, one pane at a time when narrow.

### Copy (Alpha 7)

#### Changed
- Instruction text that explained obvious actions, repeated titles or described
  internals was cut from the shell, Settings and the apps; the root-access
  prompt, empty states, lock screen and power dialogs are shorter. The App
  Installer says a failure once, and its phases match Echo's.

### System updates (Alpha 7)

#### Added
- `@pyxis/app-sdk` `update.ts`: `getUpdateState`, `checkForUpdate`, `downloadUpdate`, `getUpdateHistory`, `setUpdateChannel` and the `UpdateAvailable`/`UpdateProgress`/`UpdateReady`/`UpdateRolledBack` subscriptions for Echo's `org.pyxis.update`, on `callMethodStrict` so a refused or held call never reads as done. A dev mock (`updateMock.ts`) walks idle, checking, available, downloading, ready; `localStorage['pyxis.mock.update']` = `rolled-back` or `error` picks the other two states.
- Settings → Updates: version and channel, Check now, Download, Restart (through the power dialog), progress, a "Pyxis went back to <version> because <reason>" banner, the history and a dev/beta/stable channel picker. Settings declares `system:update`.

## [0.1.0-alpha.6] - 2026-11-28

Alpha 6 ("One name, firm ground") aligns Pyxis Experience with the `org.pyxis`
namespace, Apache-2.0 licensing, systemd service supervision, and Firefox ESR 153 Vela.

### Licensing & Identity

#### Added
- `LICENSE` (`Apache-2.0`), `NOTICE`, and `THIRD_PARTY_NOTICES.md`.

#### Changed
- Migrated all built-in app IDs to `org.pyxis.<app>` (`org.pyxis.bloom`, `org.pyxis.files`, `org.pyxis.notes`, `org.pyxis.contacts`, `org.pyxis.tasks`, `org.pyxis.settings`, `org.pyxis.terminal`, `org.pyxis.browser`, `org.pyxis.installer`) and renamed `"File Manager"` to `"Files"`.
- Migrated shell, SDK, and contract suites to `org.pyxis.*` bus names and `window.pyxis`, keeping a logged `window.geckoOS` alias in `EchoClient` through Beta 1.
- Updated `QuickSettingsMenu` to read the live OS name and version from `org.pyxis.system.getInfo`, and switched `useAppIdentity` icon SVG serialization to `renderToStaticMarkup` so all app waterdrop icons render in Evo title bars and Card Overview.

#### Removed
- Dead `LeftLauncher.tsx` and `pinned-item-overrides.css`.

### SDK (`@pyxis/app-sdk`)

#### Added
- Terminal session status: `TERMINAL_SIGNALS.status` (`TerminalStatus {terminalId, cwd, job}`), the `TerminalStatusPayload` and `TerminalClosedPayload` types (`exitCode` on `TerminalClosed`), and `openTerminal(cols, rows, { cwd })`. Needs the matching Echo change and a vela rebuild for the bridge allowlist.

#### Changed
- Amber means "on" in every app. `appAccentTokens` (so `createPyxisPacks` and `AppShell`) now sets `--px-accent` only, not `--mochi-accent` / `--mochi-accent-soft`; since Remochi 0.5 those had turned every app's Toggle, Radio and Checkbox "on" into the app's colour (Notes yellow, Tasks purple) instead of Remochi's amber `--mochi-selected`. Controls follow the design system's colours; the app colour stays available to shell-side code as `--px-accent`.

### Apps

#### Changed
- Terminal is rebuilt on Remochi (`docs/terminal-makeover-plan.md`) and declares `filesystem:read` and `filesystem:write` capabilities in its manifest for device sessions:
  - Sessions, not tabs. A `RepanelStack` holds a Sessions pane (a numbered row per shell with its folder, its job and a state word: Running after 2 s, Done, Exited N, a bell count; "Start In" recent folders; `( New Session )`), the active session's pane (its folder as the nameplate, a Subheader with folder, shell and size, the keys row and `( Session ⌄ )` at the bottom), and Profile.
  - A session whose job finished while you were elsewhere waits as the right-hand peek.
  - The shell's exit code decides: 0 closes the session, any other code keeps it ("The shell ended with code N. Press Enter to start it again.").
  - Closing a session with a running job asks first.
  - Mochi ANSI colours (`--term-*` in `terminal.css`, 4.5:1 or more on the pane in both themes) replace the Tokyo Night theme. The screen follows `pyxis.theme`; the forced dark default is gone. The cursor is filled with focus and an outline without, and the face is the system monospace.
  - A bell lights the pane edge in the Terminal green, plays the notification sound, or does nothing (Profile); in another session it counts on the row.
  - Profile (text size, cursor, bell, keys, start in the last folder, ask before closing) and recent folders are saved in the app's store.
  - The keys row is Remochi Buttons, shown on touch or narrow windows or from Profile. The mock shell gains `cd`, `sleep` and `exit N`.
  - Removed: the tab strip, the icon toolbar and the PTY / Mock badge.
- Remochi 0.6.0. Notes, Contacts, Files, Settings and Tasks set `keepPast: false` on their `RepanelStack` to keep today's single front panel (0.6 defaults it on, and the peeking panel then draws only a direct `Header`).

## [0.1.0-alpha.5] - 2026-11-16

### Shell (Bloom)

#### Added
- Shell overlay (`src/overlay/`, `src/components/ShellLayer.tsx`, `overlay.html`): all shell UI (bar, launch bar, panels, toasts) is a second Bloom window above apps; reports its input region, work area and keyboard need to Evo (`useOverlayRegion`, `useWorkArea`, `useOverlayKeyboard`); "just type" forwarded from the desktop.
- Alt+Tab and Super+Tab overview (`src/hooks/useSwitcher.ts`, `CardOverview.tsx`): cards fly between grid and each window's frame, real thumbnails from `evo.GetWindowThumbnails` (`overview/thumbnailStore.ts`, `useThumbnailPrefetch`), pure flight maths in `overview/flight.ts`.
- Global shortcut handling (`useGlobalShortcuts`) for launcher, overview, search and show desktop over running apps.
- Visual identity: status strip (`TopSystemBar.tsx`), launch bar at the bottom or left rail (`LaunchBar.tsx`, `launchBarState.ts`), notification dashboard (`NotificationDashboard.tsx`), waterdrop panels for cards, drawer and quick settings, Mochi type, `src/styles/identity.css`.
- `useShellTint` (tint derived from the wallpaper palette, with `--px-ink`, `--px-material`, `--px-edge-material` families) and `useAppIdentity` (sends `SetAppIdentity` to Evo, rasterizing each app's waterdrop icon).
- Lumen on the shell side: dock ripple and dip on `MinimizeLanded` (`DockLanding.tsx`, `useDockLandings.ts`), per-app accent on minimize targets, wallpaper drift on show desktop (`useWallpaperDrift.ts`).
- Daylight wallpaper (sun-elevation palette, WebGL shader with CSS fallback, 10 fps, pauses when covered), Aurora, Sunset, Forest and Mochi presets, and `useWallpaperExposure`.
- Lock screen (`src/lock/`, `useIdleLock`): lens clock, states rest/awake/verify/wrong/wait/unlocking/ambient/no-password, Lock in quick settings.
- Notification centre and toasts fed by `org.geckoOS.notification`, Do Not Disturb, quick-settings volume (`org.geckoOS.audio`).
- Dialogs (`ShellDialog.tsx`): shell scrim around remochi's dialog card for launch errors and Restart/Shut Down; `PrivilegePromptDialog.tsx` for the root-access password prompt.
- `VelaIcon.tsx`, `AppDropIcon.tsx`, `useAppName.ts`.

#### Changed
- App list is dynamic (`useApps`) from Nova's `List`, refreshed on `AppInstalled`/`AppUninstalled`/`RegistryChanged`; `PYXIS_APPS` is now only a presentation overlay.
- Clock uses Echo's `useClock` (zone from Echo, never `Intl`) and `pyxis.clock24h`.
- `AppShell` no longer remounts apps on a theme change.
- The dock/bar no longer shrinks or hides for a maximized app; a fullscreen app hides the shell.
- Contract tests moved to read Rust source (`novaContract`, `novaBridgeContract`, `identityContract`, `sessionContract`, `privilegeContract`).

#### Fixed
- `CompositorWindowsProvider` could lose a window for good when a stale `ListWindows` landed after `WindowCreated`, and kept full-screen windows as `vela-default`, pausing the wallpaper for the run; lists now keep signalled windows and relist while ids are unresolved.
- Settings picked in one app did not reach the shell on a device (BroadcastChannel is same-origin); they now travel on Echo's `SettingChanged`.

#### Removed
- `BottomDock.tsx` (replaced by `LaunchBar.tsx`) and the minimize-before-panel workaround.
- The status bar's Bell and Settings gear.

### SDK (`@pyxis/app-sdk`)

#### Added
- `EchoClient.callMethodStrict` and policy-refusal rethrow (`isPolicyRefusal`, `installErrorText`) so a refused call never falls back to the mock's success.
- New modules: `session`, `accounts`, `privilege`, `services`, `useSession`, `useSetting`/`useBooleanSetting`, `useAudio`, `audio`, `notifications`, `thumbnails`, `overlay`, `clock`/`useLocation`, `identity` (`CORNER`, `waterdrop`, `SPINNER`, `shellTint`), `localDate`.
- Daylight engine (`wallpaper/`, `sun.ts`), `onSettingChange` with de-dupe, and a TS copy of the settings schema (`settingsSchema.ts`).
- `@pyxis/app-sdk/duyo`: `mountDuyoApp`, `pyxis.*` kinds, binders, `wallpaper` kind, ARIA pack, `adaptIsland`.
- Stateful in-memory mocks for browser dev (time, session, settings).

#### Changed
- `useEcho` and `EchoClient` rewritten around the real `window.geckoOS` bridge with typed service helpers.
- Bridge calls that hold for a password get a 150 s timeout.
- Dependencies: `remochi` 0.5.1 (from 0.3), `@duyojs/duyo` 1.1.3.

#### Removed
- `duyo/kinds/events.ts`.

### Apps

#### Added
- Settings: Appearance (theme with Auto, wallpaper thumbnails, Daylight scrubber, launch bar position), Date & Time (zones, location, sunrise/sunset), Sound, Accessibility, Network (with input validation), Users & Lock (profile, password, accounts, lock settings, Lock now), System, and About from `system.getInfo`.
- Vela (Browser) start page, shipped in `packages/apps/browser/public/start/`.
- Installer: declared-permission review (see `README.md`).

#### Changed
- All eight apps (browser, contacts, files, installer, notes, settings, tasks, terminal) are Duyo views: `*.view.json` plus code-behind over `@pyxis/app-sdk/duyo`, with React islands only in an app's own pack.
- Files uses a home scope with an unlockable read-only system scope.

### Tests

#### Added
- Vitest suites for shell components (`src/components/__tests__/`), hooks (`useWindows`, `useAppWindows`), SDK, and every app; contract suites that parse Rust sources so drift fails at the desk.
- `npm run build:all` checks `.view.gen.ts` freshness and TypeScript; ESLint and `npm test` kept green.

#### Fixed
- README is no longer the stock Vite template.

## [0.1.0-alpha.4] - 2026-09-25

Alpha 4 (tag `alpha4`): the app list comes from Nova instead of a hardcoded
array (shared registry store, tolerance for absolute icon paths) and the first
UI test suite landed. See `git log alpha3..alpha4` for details; earlier
releases are in git history.
