# `@effect/ui-emacs`

An Emacs-native rendering backend and headless UI component kit for [Effect UI](https://ui.effect.website).

- **Emacs-native rendering:** Renders Effect UI component trees into propertized Emacs buffers, header/mode/tab lines, side windows, and child frames—respecting user themes, variable-pitch fonts, `isearch`, kill-ring, and standard Emacs `special-mode` conventions.
- **All three Emacs editing paradigms:** Inline editable buffer fields (`h.input` / `h.textarea`), native minibuffer/completion commands (`EmacsCommand.completingRead` / `readString`), and dedicated major-mode edit buffers (`EmacsCommand.editBuffer`).
- **One protocol, two process models:** Multiplexed NDJSON wire protocol supporting both Emacs-spawned subprocesses (stdio) and shared local Effect daemons (Unix domain sockets).
- **Testing:** Fast zero-Emacs `TestHost` + `TestClock` tests alongside real `emacs --batch` integration tests.

See [docs/design-spec.md](docs/design-spec.md) for the full architecture and wire protocol specification.
