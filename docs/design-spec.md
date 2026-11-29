# `@effect/ui-emacs` — Design & Wire Protocol Specification

> [!NOTE]
> Grounded against `Effect-TS/ui` (`@effect/ui` `Renderer.Host<Node>`, `View.Vocabulary`, `Command.FrameworkServices`, `Subscription.direct`, `@effect/ui-opentui`, `@effect/ui-native`, and `@effect/ui-kit`).

## 1. Goals & Design Principles

`@effect/ui-emacs` is a general-purpose, Emacs-native rendering backend and headless component kit for **Effect UI**.

- **Emacs-native first:** Views render as richly propertized Emacs buffers, header/mode/tab lines, side windows, and child frames—respecting user themes (faces), variable-pitch fonts, `isearch`, kill-ring, and standard Emacs motion & `special-mode` conventions (while exposing clean keymap/hook seams so optional modal layers like Evil or Meow can sit cleanly on top).
- **Composable primitives + headless kit:** Provide both a typed `Emacs.component` element vocabulary and Emacs-idiomatic ports of headless UI primitives (`Collapsible`, `Accordion`, `Tabs`, `Select`, `Combobox`, `Dialog`, `Popover`, `Menu`, `Toast`, `VirtualList`, `Form`, `Calendar`, etc.).
- **All three Emacs editing paradigms:** Seamlessly mix inline editable buffer fields (`h.input` / `h.textarea`), native minibuffer & completion prompts (`EmacsCommand.completingRead` / `readString`), and dedicated major-mode edit buffers (`EmacsCommand.editBuffer`).
- **One protocol, two process models:** Multiplexed by `mountId` so the same host runs either as an Emacs-spawned subprocess (stdio) or a shared local Effect daemon (Unix domain socket).
- **Zero-Emacs unit/Play tests + real batch-Emacs integration tests:** Fast `TestHost` + `TestClock` tests in TypeScript, backed by `emacs --batch` verification of the Elisp DOM engine.

---

## 2. Repository & Package Layout

Single standalone monorepo at `~/Work/effect-ui-emacs`.

Keeping TypeScript and Elisp in a single repository keeps the wire protocol strictly version-locked during rapid iteration, allows CI to run `emacs --batch` integration tests against the exact Elisp commit, and works cleanly with `straight.el`, `elpaca`, `package-vc-install`, and MELPA via `:files ("elisp/*.el")`.

```text
~/Work/effect-ui-emacs/
├── package.json                  # Workspace root (pnpm / bun)
├── docs/
│   └── design-spec.md            # This spec (kept in sync with protocol changes)
├── packages/
│   └── ui-emacs/                 # Published as @effect/ui-emacs
│       ├── package.json          # Exports: ".", "./kit", "./testing"
│       └── src/
│           ├── index.ts
│           ├── Emacs.ts          # Vocabulary, Tags, Element builders, Emacs.Host service, Emacs.ref
│           ├── EmacsHost.ts      # Renderer.Host<ShadowNode>, shadow tree, batching commit()
│           ├── EmacsBridge.ts    # Transport abstraction (StdioLayer, SocketDaemonLayer, MemoryLayer)
│           ├── EmacsProtocol.ts  # Effect Schemas for all wire messages (JS <-> Elisp)
│           ├── EmacsCommand.ts   # Imperative & prompt Commands (focus, measure, completingRead, editBuffer...)
│           ├── EmacsSubscription.ts # Global subscriptions (onKey, onResize, onThemeChange, onBufferKill...)
│           ├── EmacsKeyboard.ts  # Pure Emacs key-chord parser & shortcut matcher ("C-c a", "RET", "TAB")
│           ├── kit/              # @effect/ui-emacs/kit (headless & Emacs-native composed primitives)
│           └── testing/          # @effect/ui-emacs/testing
├── elisp/
│   ├── effect-ui.el              # Public entry point, major mode, process/socket lifecycle
│   ├── effect-ui-protocol.el     # NDJSON framing, request/response correlation, mount registry
│   ├── effect-ui-dom.el          # Shadow tree, marker-span engine, atomic commit transactions
│   ├── effect-ui-layout.el       # Faces, line-prefix/wrap-prefix, align-to rows, font-lock code blocks
│   ├── effect-ui-input.el        # Point-centric focus, ancestor key dispatch, keymap seams, inline fields
│   ├── effect-ui-commands.el     # Minibuffer prompts, completing-read, editBuffer, measure, child-frames
│   └── test/
│       └── effect-ui-dom-test.el # ERT unit tests for marker invariants & patching
└── examples/
    ├── counter/                  # Counter + DelayReset + Subscriptions
    ├── tasks/                    # Magit-style collapsible sections + completingRead + inline filter + childFrame
    └── daemon-demo/              # Multi-buffer shared Query cache & Provider state over Unix socket
```

---

## 3. System Architecture & Process Models

Effect UI's `Renderer.Host<Node>` expects synchronous tree traversal (`parentOf`, `nextOf`) and calls `commit()` once per flush. Therefore, **`EmacsHost` owns a synchronous JS shadow tree** and emits one batched mutation packet per `commit()`.

### Transport Modes (Identical Protocol)

| Mode | Emacs Connection | JS Layer | Best For |
| :--- | :--- | :--- | :--- |
| **Subprocess (default)** | `make-process :connection-type 'pipe` | `EmacsBridge.stdioLayer` | Self-contained Emacs packages, CLI tools, simple setup, batch tests |
| **Shared Daemon** | `make-network-process :family 'local` (`$XDG_RUNTIME_DIR/effect-ui-emacs.sock`) | `EmacsBridge.socketServerLayer` | Multi-buffer apps sharing `Query` caches, `Provider` state, background `Subscription`s, and one `DevToolsHeadless` browser inspector |

---

## 4. Wire Protocol Specification (v0.1)

### 4.1 Framing & Encoding

- **Encoding:** NDJSON (one UTF-8 JSON object per `\n`).
- **Why NDJSON:** Emacs 27+ includes native C `json-parse-string` and `json-serialize` (zero Elisp dependencies, sub-millisecond parsing for typical commit batches), and line-delimited JSON is trivially loggable, replayable, and validated on the TS side with Effect `Schema`.
- **Versioning:** Protocol version `"0.1"` exchanged in the initial `hello` handshake.
- **Node IDs:** Dense monotonically increasing integers assigned by `EmacsHost` (`1, 2, 3, ...`), scoped per `mountId` (`0` = root container).

### 4.2 JS → Emacs Messages

- `helloAck`: `{ op: "helloAck", protocol: "0.1", server: "@effect/ui-emacs" }`
- `mount`: `{ op: "mount", mountId, surface: { kind: "buffer" | "sideWindow" | "childFrame", name, display?, readOnly?, majorMode? } }`
- `unmount`: `{ op: "unmount", mountId, keepBuffer? }`
- `commit`: `{ op: "commit", mountId, seq, ops: MutationOp[] }`
- `cmd`: `{ op: "cmd", reqId, mountId, method, args }`
- `cmdCancel`: `{ op: "cmdCancel", reqId }`
- `sub`: `{ op: "sub", mountId, event, active, spec? }`

**Mutation Op Tuples:**
- `["createEl", id, tag]`
- `["createText", id, text]`
- `["createContainer", id]`
- `["setText", id, text]`
- `["setAttr", id, name, value | null]`
- `["setProp", id, name, value | null]`
- `["insertBefore", parentId, nodeId, refId | null]`
- `["remove", id]`
- `["removeChildren", parentId]`
- `["setEvents", id, eventsSpec, keymapSpec | null]`
- `["setHead", headObj]`

### 4.3 Emacs → JS Messages

- `hello`: `{ op: "hello", protocol: "0.1", emacsVersion, caps: { gui, childFrame, ttyChildFrame?, svg, treesit, pixelScroll } }`
- `event`: `{ op: "event", mountId, nodeId, event, payload }`
- `globalEvent`: `{ op: "globalEvent", mountId, event, payload }`
- `cmdResult`: `{ op: "cmdResult", reqId, value }`
- `cmdCancel`: `{ op: "cmdCancel", reqId, reason }`
- `cmdError`: `{ op: "cmdError", reqId, code, message }`

---

## 5. Elisp Marker-DOM & Layout Engine

### 5.1 Explicit Tree-Aware Span Maintenance

Every live attached node keeps `start` and `end` markers with `marker-insertion-type` set to `nil`. All buffer edits run inside a single `(let ((inhibit-read-only t) (inhibit-modification-hooks t)) ...)` transaction through tree-aware helpers that maintain:

`P.start <= C1.start <= C1.end <= C2.start <= C2.end <= ... <= Cn.end <= P.end`

even across zero-length adjacent siblings. Style/face/keymap/invisible updates run on a property-only fast path (`put-text-property` / `overlay-put`) without mutating text. Before structural edits, Elisp snapshots `(node-at-point . relative-offset)` and per-window `window-start`, restoring them after commit.

### 5.2 Layout & Styling

- **Faces & Themes:** Semantic face symbols, face lists, or face attribute plists so user themes apply automatically.
- **Block & Flow:** Managed trailing newlines + `line-prefix` / `wrap-prefix` indentation.
- **Horizontal Alignment:** `(space :align-to ...)` display specs supporting variable-pitch fonts.
- **Code & Diff:** Cached temp-buffer font-lock / `treesit` harvesting.
- **Chrome & Surfaces:** `header-line-format`, `mode-line-format`, `tab-line-format`, `childFrame` (`make-frame` with `:parent-frame`), and `sideWindow` (`display-buffer-in-side-window`).

---

## 6. Input, Point-Centric Focus, Keymaps & Modal Extensibility

- **Declarative Claiming (sync `preventDefault` over async IPC):** `setEvents` and `sub` inform Elisp which events/chords are claimed; claimed chords are consumed synchronously and dispatched to JS, while unclaimed keys execute normal Emacs commands with zero IPC blocking.
- **Point as Focus & Ancestor Bubbling:** `post-command-hook` emits deduped `pointEnter`/`pointLeave`; key dispatch walks from innermost node at point up through `parent`.
- **Clean Seams for Optional Modal Layers (Evil / Meow / Boon):** Core has zero modal dependencies and inherits from `special-mode`, exposing:
  1. Named keymaps (`effect-ui-mode-map` + `effect-ui-active-keymap`)
  2. Single dispatch command (`effect-ui-dispatch-key`)
  3. Editable-region predicate & hooks (`effect-ui-editable-at-point-p`, `effect-ui-enter-editable-hook`, `effect-ui-leave-editable-hook`)
  4. Standard `special-mode` inheritance

---

## 7. All Three Editing Paradigms

1. **Inline Field (`h.input`, `h.textarea`):** Marker span with `inhibit-read-only` lifted, `field` text property, `after-change-functions`, `controlled` sync.
2. **Minibuffer / Completion (`EmacsCommand.completingRead`, `readString`, `completingReadMultiple`, `yOrNP`, `readFileName`):** Effect Command RPC invoking Emacs's native completion stack, supporting `C-g` cancellation and fiber interruption (`cmdCancel`).
3. **Dedicated Edit Buffer (`EmacsCommand.editBuffer`):** Major-mode temporary buffer with `C-c C-c` commit and `C-c C-k` cancel.

---

## 8. Element Vocabulary & Headless Kit

- **Surface / Chrome Tags:** `buffer`, `headerLine`, `modeLine`, `tabLine`, `childFrame`, `sideWindow`
- **Layout / Block Tags:** `section`, `box`, `col`, `row`, `table`, `tableRow`, `tableCell`, `list`, `listItem`
- **Text Parent Tags:** `text`, `heading`, `span`, `b`, `i`, `u`, `badge`, `link`, `button`
- **Void (Leaf) Tags (no `.children(...)`, configured via props):** `input`, `textarea`, `spacer`, `separator`, `icon`, `image`, `svg`, `code`, `diff`, `br`
- **Headless Kit (`@effect/ui-emacs/kit`):** Uses Effect UI's `View.Owned` part-decorator pattern, reusing `@effect/ui`'s `Virtualizer` and pure state/navigation logic, porting `Collapsible`, `Accordion`, `Tabs`, `VirtualList`, `SortableList`, `Toast`, `Select`, `Combobox`, `Menu`, `Dialog`, `AlertDialog`, `Popover`, `Tooltip`, `Form`, `Field`, `Calendar`, etc.

---

## 9. Testing & DevTools

- **Tier 1 (`@effect/ui-emacs/testing`):** Pure TS `TestHost` + `TestEmacsEvents` + `EmacsPlay` / `Story` / `Scene` + `TestClock`.
- **Tier 2 (`EmacsBatchTest` + ERT):** Real `emacs --batch` integration tests asserting actual buffer text, faces, overlays, markers, and point restoration.
- **DevTools:** `DevToolsHeadless.layer` for browser inspector timeline, time-travel, and MCP access.

---

## 10. Confirmed Decisions

1. **Repository Layout:** Single standalone monorepo at `~/Work/effect-ui-emacs` (`packages/ui-emacs`, `elisp/`, `examples/`, `docs/`).
2. **JS Runtime & Tooling:** Support **both Node (22+/26+) and Bun (1.3+)** using standard ESM + `pnpm` workspace.
3. **Emacs Baseline & Progressive Capabilities:** Target **Emacs 29.1+** as the public compatibility floor, with progressive feature detection via `hello.caps` for Emacs 30/31/32+ features.
4. **Package & Elisp Naming:** **`@effect/ui-emacs`** (subpath exports `.`, `./kit`, `./testing`) and **`effect-ui-`** Elisp prefix.
