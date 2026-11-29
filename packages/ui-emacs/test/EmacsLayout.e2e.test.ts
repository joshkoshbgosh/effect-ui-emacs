import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as EmacsSubscription from "@effect/ui-emacs/EmacsSubscription"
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

const Msg = UiSchema.TaggedEnum({
  Refreshed: {}
})

const CodeViewer = Emacs.component({
  name: "CodeViewer",
  model: Schema.Struct({ refreshes: Schema.Number }),
  message: Msg
}).make({
  init: () => ({ refreshes: 0 }),
  update: {
    Refreshed: ($) => $.evolve({ refreshes: (n) => n + 1 })
  },
  subscriptions: () => [
    EmacsSubscription.shortcuts([{ key: "g", message: Msg.Refreshed() }])
  ],
  view: (h, model) =>
    h.col.children(
      h.headerLine(
        h.b("Inspector"),
        h.spacer.align("right"),
        "rev:",
        String(model.refreshes)
      ),
      h.code.language("elisp").source("(defun square (n) (* n n))"),
      h.row("Status", h.spacer.align("right"), "OK")
    )
})

describe.skipIf(!hasEmacs)("Emacs Layout & Subscriptions e2e (live Emacs <-> EmacsHost)", () => {
  it.effect("renders headerLine, font-locked code, spacers, and live global shortcut refresh in real Emacs", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-layout-e2e-${process.pid}-${Date.now()}.sock`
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

        const evalExpr = `(let* ((conn (effect-ui-connect-socket "layout-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-until
                                  (lambda (pred)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline) (not (funcall pred)))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-until (lambda ()
                                                  (when-let* ((m (gethash "m-layout" (effect-ui-connection-mounts conn))))
                                                    (and (>= (effect-ui-mount-last-seq m) 1)
                                                         (member "g" (effect-ui-mount-global-chords m))))))
                            (let ((mount (gethash "m-layout" (effect-ui-connection-mounts conn))))
                              (effect-ui-dom-check-invariants mount)
                              (with-current-buffer (effect-ui-mount-buffer mount)
                                (unless (equal (substring-no-properties header-line-format) "Inspector rev:0")
                                  (error "unexpected header-line-format: %S" header-line-format))
                                (unless (eq (get-text-property 2 'face) 'font-lock-keyword-face)
                                  (error "expected font-lock-keyword-face on defun, got %S" (get-text-property 2 'face)))
                                ;; Trigger global shortcut "g" -> header-line-format updates to rev:1
                                (goto-char (point-min))
                                (unless (effect-ui-dom-trigger-at-point "g" "keyboard")
                                  (error "global shortcut g was not handled"))
                                (funcall wait-until (lambda ()
                                                      (equal (substring-no-properties header-line-format) "Inspector rev:1")))
                                (unless (equal (substring-no-properties header-line-format) "Inspector rev:1")
                                  (error "header-line-format did not update to rev:1: %S" header-line-format))
                                (effect-ui-dom-check-invariants mount)))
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

        yield* EmacsHost.mountEffect(CodeViewer, {}, {
          mountId: "m-layout",
          surface: { kind: "buffer", name: "*CodeViewer*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs layout e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
