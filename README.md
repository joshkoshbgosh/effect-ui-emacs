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

- `packages/ui-emacs` (`@effect/ui-emacs`, `@effect/ui-emacs/kit`, `@effect/ui-emacs/testing`): TypeScript vocabulary, batched host, protocol codecs, bridge/daemon transports, commands, subscriptions, headless kit, and test doubles.
- `elisp/`: `effect-ui.el`, `effect-ui-protocol.el`, `effect-ui-dom.el`, `effect-ui-input.el`, `effect-ui-commands.el`, `effect-ui-layout.el`, plus ERT suites in `elisp/test/`.
- `examples/`:
  - `examples/counter` — Counter with `DelayReset` Command & `Stream.tick` Subscription
  - `examples/tasks` — Full task dashboard (`headerLine`, `Accordion`, inline filter, `completingRead`, `editBuffer`, `yOrNP`, `Toaster`)
  - `examples/daemon-demo` — Multi-buffer shared-state Unix-socket daemon
- [docs/design-spec.md](docs/design-spec.md) — Architecture & wire protocol v0.1 specification.

## Quick Start in Emacs

```elisp
(add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
(require 'effect-ui)

;; Launch the Tasks Dashboard example over stdio:
(effect-ui-start-process
 "effect-ui-tasks"
 (list "node" (expand-file-name "~/Work/effect-ui-emacs/examples/tasks/src/main.ts")))
```

## Development & Tests

```sh
pnpm install
pnpm check
pnpm build
EMACS=/path/to/emacs pnpm test       # Vitest (unit + live emacs --batch e2e)
EMACS=/path/to/emacs pnpm test:elisp # ERT suites
```
