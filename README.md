# `@effect/ui-emacs`

An Emacs-native rendering backend, element vocabulary, and headless component kit for [Effect UI](https://ui.effect.website).

## Highlights

- **Truly Emacs-native:** Renders Effect UI component trees into propertized Emacs buffers, `header-line-format` / `mode-line-format` / `tab-line-format`, side windows, and child frames using a tree-aware three-marker DOM engine (`effect-ui-dom.el`) that preserves point, `window-start`, user themes (faces), variable-pitch fonts, `isearch`, kill-ring, and standard `special-mode` conventions (with clean extension seams for optional modal layers).
- **All three Emacs editing paradigms:**
  1. **Inline editable buffer fields** (`h.input`, `h.textarea`) with `field` bounds, sentinel guards, placeholder overlays, and controlled `value` sync.
  2. **Native minibuffer & completion RPC Commands** (`EmacsCommand.completingRead`, `readString`, `completingReadMultiple`, `yOrNP`, `readFileName`) — works automatically with Vertico, Orderless, Marginalia, and Consult, with `C-g` mapped to `Option.none()` and fiber interruption sending `cmdCancel`.
  3. **Dedicated major-mode edit buffers** (`EmacsCommand.editBuffer`) with `C-c C-c` commit and `C-c C-k` cancel.
- **Complete Headless & Emacs-native Kit (`@effect/ui-emacs/kit` & `@effect/ui-emacs/kit/*`):** Full 52-module parity with `@effect/ui-kit`, adapted idiomatically for Emacs — including `Accordion`, `AlertDialog`, `Autocomplete`, `Avatar`, `Button`, `Calendar`, `Checkbox`, `CheckboxGroup`, `Collapsible`, `Combobox`, `ContextMenu`, `DateField`, `DatePicker`, `Dialog`, `DirectionProvider`, `Dismissal`, `Drawer`, `Field`, `Fieldset`, `FileDrop`, `Form`, `Input`, `ListNavigation`, `Menu`, `Menubar`, `Meter`, `NavigationLinks`, `NavigationMenu`, `NumberField`, `OTPField`, `Popover`, `Positioning`, `PreviewCard`, `Progress`, `RadioGroup`, `RangeCalendar`, `ScrollArea`, `Select`, `Separator`, `Slider`, `SortableList`, `Switch`, `Tabs`, `Toast`/`Toaster`, `Toggle`, `ToggleGroup`, `Toolbar`, `Tooltip`, `Typeahead`, `VirtualKeyboard`, and `VirtualList`.
- **Two Process Models, One Protocol:** Multiplexed NDJSON wire protocol supporting both subprocess stdio (`EmacsBridge.stdioLayer` + `effect-ui-start-process`) and shared Unix-socket daemons (`EmacsDaemon.listen` + `effect-ui-connect-daemon`), plus 1-line `DevToolsHeadless.layer()` browser inspector & MCP support.
- **Compatibility:** Targets **Emacs 29.1+** as the baseline floor with progressive feature detection via the `hello` capability handshake for Emacs 30/31/32+ features, and supports both **Node (22+/24+)** and **Bun (1.3+)**.

## Packages & Directories

- `packages/ui-emacs` (`@effect/ui-emacs`, `@effect/ui-emacs/kit`, `@effect/ui-emacs/tui`, `@effect/ui-emacs/testing`): TypeScript vocabulary, batched host, protocol codecs, bridge/daemon transports, commands, subscriptions, headless kit, theme-adaptive 2D TUI primitives (`Theme`, `Layout`, `Components`), and test doubles.
- `elisp/`: `effect-ui.el`, `effect-ui-protocol.el`, `effect-ui-dom.el`, `effect-ui-input.el`, `effect-ui-commands.el`, `effect-ui-layout.el`, `effect-ui-composer.el`, `effect-ui-board.el`, plus ERT suites in `elisp/test/`.
- `examples/`:
  - `examples/playground` — **Effect UI Studio** (Storybook-like interactive gallery of all 52 kit primitives, live Knobs, Actions event log, syntax-highlighted source snippets, and `filenotify` hot-reload on save)
  - `examples/counter` — Counter with `DelayReset` Command & `Stream.tick` Subscription
  - `examples/tasks` — Full task dashboard (`headerLine`, `Accordion`, inline filter, `completingRead`, `editBuffer`, `yOrNP`, `Toaster`)
  - `examples/daemon-demo` — Multi-buffer shared-state Unix-socket daemon
- [docs/design-spec.md](docs/design-spec.md) — Architecture & wire protocol v0.1 specification.

## Quick Start: Live Component Playground (Storybook-like)

Launch the interactive component playground directly inside Emacs:

```elisp
(add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
(require 'effect-ui-playground)
;; Then run:
;;   M-x effect-ui-playground            — open *Effect UI Playground*
;;   M-x effect-ui-playground-edit-story — edit a story side-by-side (auto-reloads on save!)
```

Or try it immediately in a clean Emacs frame from your terminal:

```sh
emacs -Q -L ~/Work/effect-ui-emacs/elisp -l effect-ui-playground -f effect-ui-playground
```

Inside `*Effect UI Playground*`: `TAB`/`S-TAB` cycles interactive widgets, `s` jumps stories via `completing-read`, `[`/`]` steps stories, `d` toggles disabled, `v` shows the story's TypeScript source snippet, `a` toggles the live Actions event log, `r` resets the current story, and saving any `.ts` file under `examples/playground/src/` hot-reloads automatically.

## Development & Tests

### Try the sketch composer

Load `elisp/effect-ui-composer.el`, then choose **Tools → Open UI Composer…**
or run `M-x effect-ui-composer`. A new sketch opens on the native component
picker. The list has short annotations; with the configured Vertico detail
posframe, moving the selection shows an illustration and editable fields.
Illustrations are examples, not inserted content. Pick a component to answer
its configuration questions. For Tabs, enter the first tab title and optional
panel text. Use **Add tab** or **Edit current tab** on the canvas. For other
components with configuration questions, **Edit settings** revisits one field
at a time. **Save** writes the
`sketch-….json` shown on the canvas in the starting directory. To choose a
filename or reopen a sketch, use `C-u M-x effect-ui-composer`.
Click **Add component…** or press **a** to reopen the picker.
With Vertico enabled the search list filters as you type. Enter confirms the
choice; `C-g` cancels. Without Vertico, native completion is still available.

The picker covers the whole library, not a sample: every `h.*` tag (surfaces,
layout, text parents, and void elements), every kit export, and the animated
ASCII specimens (`AsciiSpinner`, `AsciiScanner`, `AsciiWave`). Kit parts that
need a parent ship with the smallest working provider, so `Tab`, `AccordionItem`,
and friends are usable on their own.

Specimens are live: toggles, sliders, calendars, dialogs, editable fields, and
the ASCII pause button all update the sketch, and **Save** records that control
state alongside the component identity, label, layout, and note.

Click an item, then use **Rename**, **Edit note**, or **Place beside previous**.
**Undo** (`C-x u`) backs out one edit; **Save** writes the JSON handoff.
Undo history is session-local. The composer is a prototype separate from the
Studio story picker; notes describe intended behavior rather than executing it.

Test the Emacs ↔ Node round trip and wizard with `emacs -Q --batch -L elisp -L elisp/test -l effect-ui-composer-test -l effect-ui-composer-wizard-test -f ert-run-tests-batch-and-exit`.

```sh
pnpm install
pnpm check
pnpm build
EMACS=/path/to/emacs pnpm test       # Vitest (unit + live emacs --batch e2e)
EMACS=/path/to/emacs pnpm test:elisp # ERT suites
```

## Inspiration & Credits

The 2D layout, visual hierarchy, and TUI primitive aesthetics in `@effect/ui-emacs/tui` take direct inspiration from the modern OpenTUI ecosystem — adapted to Emacs-native buffers and live Emacs themes:

- **[tuiboard](https://github.com/NazzarenoGiannelli/tuiboard)** by Nazzareno Giannelli — inspiration for multi-column Kanban panels, 24-hour time-blocking agenda layouts, live coding-agent status strips, and keyboard-first triage chrome.
- **[critique](https://github.com/remorses/critique)** by Tommaso De Rossi (`remorses`) — inspiration for responsive wide-split / narrow-unified layouts, calm tinted diff/review surfaces, selective hunk workflows, and automatic dark/light theme adaptation.
- **[OpenTUI](https://github.com/anomalyco/opentui)** — inspiration for treating terminal/cell-grid interfaces with first-class layout geometry, elevation, and restraint.
