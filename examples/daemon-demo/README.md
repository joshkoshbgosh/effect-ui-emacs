# Shared Daemon Demo (Multi-Buffer + DevTools)

Demonstrates running one Effect daemon over a Unix domain socket (`$XDG_RUNTIME_DIR/effect-ui-emacs.sock`) hosting **two synchronized Emacs buffers** (`*Daemon Controls*` + a `*Daemon Mirror*` side-window) backed by one shared `SubscriptionRef`.

## Run

1. Start the daemon in a terminal:
   ```sh
   node examples/daemon-demo/src/main.ts
   ```
2. Connect from Emacs (`M-:` or `M-x effect-ui-connect-daemon`):
   ```elisp
   (add-to-list 'load-path "~/Work/effect-ui-emacs/elisp")
   (require 'effect-ui)
   (effect-ui-connect-daemon)
   ```

## Optional DevTools Browser Inspector & MCP

Install `@effect/ui-devtools` and provide `DevToolsHeadless.layer()` to stream live Message timelines, Model diffs, time travel, and an MCP endpoint for coding agents into the Effect UI browser inspector:

```ts
import * as DevToolsHeadless from "@effect/ui-devtools/DevToolsHeadless"

void Effect.runPromise(program.pipe(Effect.provide(DevToolsHeadless.layer())))
```
