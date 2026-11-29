import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import { spawn, spawnSync } from "node:child_process"
import * as fs from "node:fs"
import * as net from "node:net"
import * as os from "node:os"
import * as path from "node:path"

const emacsBin = process.env.EMACS ?? "emacs"
const hasEmacs = spawnSync(emacsBin, ["--version"], { encoding: "utf8" }).status === 0
const elispDir = path.resolve(import.meta.dirname, "../../../elisp")

const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
  ClickedReset: {}
})

const Counter = Emacs.component({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number }),
  message: CounterMessage
}).make({
  init: () => ({ count: 0 }),
  update: {
    ClickedAdd: ($, { amount }) => $.evolve({ count: (c) => c + amount }),
    ClickedReset: ($) => $.evolve({ count: 0 })
  },
  view: (h, model) =>
    h.col
      .keymap({ r: CounterMessage.ClickedReset() })
      .children(
        h.heading.face("bold").children("Counter"),
        h.row("Count: ", h.span.face("bold").children(String(model.count))),
        h.row(
          h.button.on("press", CounterMessage.ClickedAdd({ amount: -1 })).children("[-1]"),
          " ",
          h.button.on("press", CounterMessage.ClickedAdd({ amount: 1 })).children("[+1]"),
          " ",
          h.button.on("press", CounterMessage.ClickedReset()).children("[Reset]")
        )
      )
})

describe.skipIf(!hasEmacs)("Emacs Counter DOM e2e (live Emacs <-> EmacsHost)", () => {
  it.effect("renders Counter in a real Emacs buffer, handles RET and keymap events, and updates in place", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-counter-e2e-${process.pid}-${Date.now()}.sock`
        )

        const server = net.createServer()
        const socketPromise = new Promise<net.Socket>((resolve, reject) => {
          server.once("connection", resolve)
          server.once("error", reject)
        })

        yield* Effect.promise(
          () =>
            new Promise<void>((resolve, reject) => {
              server.once("error", reject)
              server.listen(sockPath, () => {
                server.off("error", reject)
                resolve()
              })
            })
        )

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            server.close()
            try {
              fs.unlinkSync(sockPath)
            } catch {
              // already removed
            }
          })
        )

        // Drive the real mounted buffer inside batch Emacs:
        // 1. Wait for seq >= 1 (initial render) and assert buffer text + invariants
        // 2. Move point onto "[+1]" and press RET -> wait for seq >= 2 -> assert "Count: 1" & point stayed on "[+1]"
        // 3. Press "r" (bubbles to col keymap) -> wait for seq >= 3 -> assert "Count: 0"
        const evalExpr = `(let* ((conn (effect-ui-connect-socket "counter-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-seq
                                  (lambda (target)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline)
                                                  (let ((m (gethash "m-e2e" (effect-ui-connection-mounts conn))))
                                                    (or (null m) (< (effect-ui-mount-last-seq m) target))))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-seq 1)
                            (let ((mount (gethash "m-e2e" (effect-ui-connection-mounts conn))))
                              (unless mount (error "mount m-e2e missing"))
                              (effect-ui-dom-check-invariants mount)
                              (with-current-buffer (effect-ui-mount-buffer mount)
                                (unless (equal (buffer-string) "Counter\\nCount: 0\\n[-1] [+1] [Reset]\\n")
                                  (error "unexpected initial buffer: %S" (buffer-string)))
                                (goto-char (point-min))
                                (search-forward "[+1]")
                                (backward-char 2) ; inside "[+1]"
                                (let ((saved-pt (point)))
                                  (unless (effect-ui-dom-trigger-at-point "RET" "keyboard")
                                    (error "RET at [+1] was not handled"))
                                  (funcall wait-seq 2)
                                  (effect-ui-dom-check-invariants mount)
                                  (unless (equal (buffer-string) "Counter\\nCount: 1\\n[-1] [+1] [Reset]\\n")
                                    (error "unexpected incremented buffer: %S" (buffer-string)))
                                  (unless (= (point) saved-pt)
                                    (error "point drifted from %d to %d" saved-pt (point)))
                                  (unless (effect-ui-dom-trigger-at-point "r" "keyboard")
                                    (error "key r was not handled"))
                                  (funcall wait-seq 3)
                                  (effect-ui-dom-check-invariants mount)
                                  (unless (equal (buffer-string) "Counter\\nCount: 0\\n[-1] [+1] [Reset]\\n")
                                    (error "unexpected reset buffer: %S" (buffer-string))))))
                            (delete-process proc))`

        const child = spawn(
          emacsBin,
          ["--batch", "-L", elispDir, "-l", "effect-ui", "--eval", evalExpr],
          { stdio: ["ignore", "pipe", "pipe"] }
        )

        let stderr = ""
        child.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8")
        })

        const exitPromise = new Promise<number | null>((resolve) => {
          child.once("exit", resolve)
        })

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (child.exitCode === null) child.kill()
          })
        )

        const socket = yield* Effect.promise(() => socketPromise)
        const bridge = yield* EmacsBridge.makeFromStreams({
          input: socket,
          output: socket
        })

        yield* EmacsHost.mountEffect(Counter, {}, {
          mountId: "m-e2e",
          surface: { kind: "buffer", name: "*Counter*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
