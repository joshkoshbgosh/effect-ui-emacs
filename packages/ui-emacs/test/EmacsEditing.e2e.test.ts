import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsCommand from "@effect/ui-emacs/EmacsCommand"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { assert, describe, it } from "@effect/vitest"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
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
  TypedDigits: { value: Schema.String },
  RequestedEditNote: {},
  FinishedEditNote: { note: Schema.Option(Schema.String) }
})

const FormDemo = Emacs.component({
  name: "FormDemo",
  model: Schema.Struct({
    digits: Schema.String,
    note: Schema.String
  }),
  message: Msg
}).make({
  init: () => ({ digits: "42", note: "draft" }),
  update: {
    TypedDigits: ($, { value }) =>
      /^\d*$/.test(value) ? $.evolve({ digits: value }) : $.model,
    RequestedEditNote: ($) =>
      $.run(
        EmacsCommand.editBuffer(
          { content: $.model.note, mode: "text-mode", title: "Note" },
          (note) => Msg.FinishedEditNote({ note })
        )
      ),
    FinishedEditNote: ($, { note }) =>
      Option.isSome(note) ? $.evolve({ note: note.value }) : $.model
  },
  view: (h, model) =>
    h.col.children(
      h.row(
        "Num: ",
        h.input
          .value(model.digits)
          .on("input", ({ value }) => Msg.TypedDigits({ value }))
      ),
      h.row(
        "Note: ",
        h.button.on("press", Msg.RequestedEditNote()).children(model.note)
      )
    )
})

describe.skipIf(!hasEmacs)("Emacs Editing Paradigms e2e (live Emacs <-> EmacsHost)", () => {
  it.effect("reverts rejected inline input edits and commits dedicated editBuffer text in real Emacs", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-edit-e2e-${process.pid}-${Date.now()}.sock`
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

        const evalExpr = `(let* ((conn (effect-ui-connect-socket "edit-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-until
                                  (lambda (pred)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline) (not (funcall pred)))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-until (lambda ()
                                                  (when-let* ((m (gethash "m-edit" (effect-ui-connection-mounts conn))))
                                                    (>= (effect-ui-mount-last-seq m) 1))))
                            (let ((mount (gethash "m-edit" (effect-ui-connection-mounts conn))))
                              (with-current-buffer (effect-ui-mount-buffer mount)
                                ;; 1. Find the input node and type invalid char "x" -> must revert to "42"
                                (goto-char (point-min))
                                (search-forward "Num: ")
                                (let ((inp (effect-ui-input-find-editable-node mount (point))))
                                  (unless inp (error "expected editable input node at point"))
                                  (unless (equal (effect-ui-input-field-value inp) "42")
                                    (error "expected initial value 42, got %S" (effect-ui-input-field-value inp)))
                                  (goto-char (+ (marker-position (effect-ui-node-start inp)) 2))
                                  (insert "x")
                                  (funcall wait-until (lambda () (equal (effect-ui-input-field-value inp) "42")))
                                  (unless (equal (effect-ui-input-field-value inp) "42")
                                    (error "controlled revert did not restore 42; got %S" (effect-ui-input-field-value inp))))
                                ;; 2. Press RET on "draft" button -> opens *Effect-UI Edit: Note* buffer
                                (goto-char (point-min))
                                (search-forward "draft")
                                (backward-char 2)
                                (effect-ui-dom-trigger-at-point "RET" "keyboard")
                                (funcall wait-until (lambda () (get-buffer "*Effect-UI Edit: Note*")))
                                (let ((ebuf (get-buffer "*Effect-UI Edit: Note*")))
                                  (unless ebuf (error "editBuffer was not created"))
                                  (with-current-buffer ebuf
                                    (goto-char (point-max))
                                    (insert " finalized")
                                    (effect-ui-edit-commit)))
                                ;; 3. Wait for main buffer to reflect "draft finalized"
                                (funcall wait-until (lambda ()
                                                      (string-search "draft finalized" (buffer-string))))
                                (unless (string-search "draft finalized" (buffer-string))
                                  (error "main buffer did not receive editBuffer commit: %S" (buffer-string)))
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

        yield* EmacsHost.mountEffect(FormDemo, {}, {
          mountId: "m-edit",
          surface: { kind: "buffer", name: "*FormDemo*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs editing e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
