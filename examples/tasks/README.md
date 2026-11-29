# Tasks Dashboard Example

Full Emacs-native showcase combining:
- `h.headerLine` with live remaining count & right-aligned spacer
- `Accordion` / `AccordionItem` Magit-style foldable buckets (`TAB`)
- Inline `h.input` live search filter
- `Checkbox` task rows (`SPC` / `RET`)
- `EmacsCommand.readString` (`c` to add a new task)
- `EmacsCommand.completingRead` (`m` to move bucket via Vertico/Orderless/native completion)
- `EmacsCommand.editBuffer` (`e` to edit notes in a dedicated `markdown-mode` buffer with `C-c C-c`)
- `EmacsCommand.yOrNP` (`d` to confirm deletion)
- `Toaster` echoing feedback into Emacs's echo area

## Run inside Emacs

```elisp
(add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
(require 'effect-ui)
(effect-ui-start-process
 "effect-ui-tasks"
 (list "node" (expand-file-name "~/Work/effect-ui-emacs/examples/tasks/src/main.ts")))
```
