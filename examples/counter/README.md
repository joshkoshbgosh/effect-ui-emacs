# Counter Example

Interactive vertical-slice demo of `@effect/ui-emacs`: pure Elm-architecture state, `Command` (`DelayReset`), `Subscription` (`Stream.tick`), Emacs faces, `keymap` chords, and `RET`/mouse button presses.

## Run inside Emacs

Evaluate this in your running Emacs (`M-:` or `*scratch*`):

```elisp
(add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
(require 'effect-ui)
(effect-ui-start-process
 "effect-ui-counter"
 (list "node" (expand-file-name "~/Work/effect-ui-emacs/examples/counter/src/main.ts")))
```

Use `RET` or click on `[-1]`, `[+1]`, `[Reset in 1s]`, `[Auto-count]`, or press `+`, `-`, `r`, `a` anywhere in the buffer!
