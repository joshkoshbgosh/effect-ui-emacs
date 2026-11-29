import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { Calendar, Slider, SortableList } from "@effect/ui-emacs/kit"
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
  PickedDate: { date: Schema.String },
  Reordered: { items: Schema.Array(Schema.String) },
  SliderChanged: { value: Schema.Number }
})

const FullKitDemo = Emacs.component({
  name: "FullKitDemo",
  model: Schema.Struct({
    date: Schema.String,
    items: Schema.Array(Schema.String),
    volume: Schema.Number
  }),
  message: Msg
}).make({
  init: () => ({
    date: "2026-11-29",
    items: ["Alpha", "Beta"],
    volume: 40
  }),
  update: {
    PickedDate: ($, { date }) => $.evolve({ date }),
    Reordered: ($, { items }) => $.evolve({ items }),
    SliderChanged: ($, { value }) => $.evolve({ volume: value })
  },
  view: (h, model) =>
    h.col.children(
      Calendar(h, {
        props: { value: model.date },
        onEmit: { Selected: ({ date }) => Msg.PickedDate({ date }) },
        view: (cal) =>
          cal.grid(h.col).children(
            h.row("CAL:", cal.focusedDate, " SEL:", cal.selectedDate ?? "")
          )
      }),
      SortableList(h, {
        props: { items: model.items },
        onEmit: { Reordered: ({ items }) => Msg.Reordered({ items }) },
        view: (sl) =>
          sl.root(h.col).children(
            sl.items.map((label, idx) =>
              sl.item(label, idx).row(h.row.key(label)).children("ITEM:", label)
            )
          )
      }),
      Slider(h, {
        props: { value: model.volume, min: 0, max: 100, step: 10 },
        onEmit: { Changed: ({ value }) => Msg.SliderChanged({ value }) },
        view: (sl) => sl.control(h.row).children("VOL:", String(sl.value))
      })
    )
})

describe.skipIf(!hasEmacs)("Emacs Full Kit e2e (live Emacs <-> Calendar, SortableList, Slider)", () => {
  it.effect("navigates Calendar, reorders SortableList with M-<down>, and steps Slider in real Emacs", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-fullkit-e2e-${process.pid}-${Date.now()}.sock`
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

        const evalExpr = `(let* ((conn (effect-ui-connect-socket "fullkit-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-until
                                  (lambda (pred)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline) (not (funcall pred)))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-until (lambda ()
                                                  (when-let* ((m (gethash "m-fullkit" (effect-ui-connection-mounts conn))))
                                                    (>= (effect-ui-mount-last-seq m) 1))))
                            (let ((mount (gethash "m-fullkit" (effect-ui-connection-mounts conn))))
                              (with-current-buffer (effect-ui-mount-buffer mount)
                                ;; 1. Calendar: press "f" (+1 day -> 2026-11-30) then RET to select
                                (goto-char (point-min))
                                (search-forward "CAL:")
                                (effect-ui-dom-trigger-at-point "f" "keyboard")
                                (funcall wait-until (lambda () (string-search "CAL:2026-11-30" (buffer-string))))
                                (effect-ui-dom-trigger-at-point "RET" "keyboard")
                                (funcall wait-until (lambda () (string-search "SEL:2026-11-30" (buffer-string))))
                                ;; 2. SortableList: press M-<down> on ITEM:Alpha -> Beta moves before Alpha
                                (goto-char (point-min))
                                (search-forward "ITEM:Alpha")
                                (backward-char 2)
                                (effect-ui-dom-trigger-at-point "M-<down>" "keyboard")
                                (funcall wait-until (lambda () (string-search "ITEM:Beta\\nITEM:Alpha" (buffer-string))))
                                ;; 3. Slider: press "+" on VOL:40 -> VOL:50
                                (goto-char (point-min))
                                (search-forward "VOL:40")
                                (backward-char 2)
                                (effect-ui-dom-trigger-at-point "+" "keyboard")
                                (funcall wait-until (lambda () (string-search "VOL:50" (buffer-string))))
                                (unless (and (string-search "SEL:2026-11-30" (buffer-string))
                                             (string-search "ITEM:Beta\\nITEM:Alpha" (buffer-string))
                                             (string-search "VOL:50" (buffer-string)))
                                  (error "unexpected final buffer: %S" (buffer-string)))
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

        yield* EmacsHost.mountEffect(FullKitDemo, {}, {
          mountId: "m-fullkit",
          surface: { kind: "buffer", name: "*FullKit*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs full kit e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
