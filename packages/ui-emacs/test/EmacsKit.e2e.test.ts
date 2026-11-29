import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { Accordion, AccordionItem, Tab, TabPanel, Tabs } from "@effect/ui-emacs/kit"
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
  UpdatedOpen: { value: Schema.Array(Schema.String) },
  ChangedTab: { value: Schema.String }
})

const KitApp = Emacs.component({
  name: "KitApp",
  model: Schema.Struct({
    open: Schema.Array(Schema.String),
    tab: Schema.String
  }),
  message: Msg
}).make({
  init: () => ({ open: ["today"], tab: "tasks" }),
  update: {
    UpdatedOpen: ($, { value }) => $.evolve({ open: value }),
    ChangedTab: ($, { value }) => $.evolve({ tab: value })
  },
  view: (h, model) =>
    Tabs(h, {
      props: { value: model.tab, values: ["tasks", "about"] },
      onEmit: { Changed: ({ value }) => Msg.ChangedTab({ value }) },
      view: (tabs) =>
        tabs.root(h.col).children(
          tabs.list(h.row).children(
            Tab(h, {
              key: "tasks",
              props: { value: "tasks" },
              view: (t) =>
                t.trigger(h.button.face(t.selected ? "bold" : "shadow")).children("[Tasks]")
            }),
            " ",
            Tab(h, {
              key: "about",
              props: { value: "about" },
              view: (t) =>
                t.trigger(h.button.face(t.selected ? "bold" : "shadow")).children("[About]")
            })
          ),
          TabPanel(h, {
            key: "p-tasks",
            props: { value: "tasks" },
            view: (panel) =>
              panel.panel(h.col)?.children(
                Accordion(h, {
                  props: { value: model.open },
                  onEmit: { Toggled: ({ value }) => Msg.UpdatedOpen({ value }) },
                  view: (acc) =>
                    acc.root(h.col).children(
                      AccordionItem(h, {
                        key: "today",
                        props: { value: "today" },
                        view: (item) =>
                          item.root(h.section).children(
                            h.row(item.trigger(h.button).children(item.indicator, " Today")),
                            item.panel(h.box.indent(2))?.children(h.row("Ship Phase 4"))
                          )
                      })
                    )
                })
              ) ?? h.text("")
          }),
          TabPanel(h, {
            key: "p-about",
            props: { value: "about" },
            view: (panel) =>
              panel.panel(h.row)?.children("Emacs-native Effect UI Kit") ?? h.text("")
          })
        )
    })
})

describe.skipIf(!hasEmacs)("Emacs Kit e2e (live Emacs <-> Accordion & Tabs)", () => {
  it.effect("folds Accordion with TAB and switches Tabs with RET in real Emacs", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-kit-e2e-${process.pid}-${Date.now()}.sock`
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

        const evalExpr = `(let* ((conn (effect-ui-connect-socket "kit-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-until
                                  (lambda (pred)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline) (not (funcall pred)))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-until (lambda ()
                                                  (when-let* ((m (gethash "m-kit-e2e" (effect-ui-connection-mounts conn))))
                                                    (>= (effect-ui-mount-last-seq m) 1))))
                            (let ((mount (gethash "m-kit-e2e" (effect-ui-connection-mounts conn))))
                              (with-current-buffer (effect-ui-mount-buffer mount)
                                (unless (string-search "Ship Phase 4" (buffer-string))
                                  (error "expected open Accordion body: %S" (buffer-string)))
                                ;; Press TAB on "Today" section -> folds body
                                (goto-char (point-min))
                                (search-forward "Today")
                                (backward-char 2)
                                (unless (effect-ui-dom-trigger-at-point "TAB" "keyboard")
                                  (error "TAB did not trigger Accordion toggle"))
                                (funcall wait-until (lambda () (not (string-search "Ship Phase 4" (buffer-string)))))
                                (when (string-search "Ship Phase 4" (buffer-string))
                                  (error "Accordion did not fold: %S" (buffer-string)))
                                (effect-ui-dom-check-invariants mount)
                                ;; Press RET on "[About]" tab -> switches to About panel
                                (goto-char (point-min))
                                (search-forward "[About]")
                                (backward-char 2)
                                (unless (effect-ui-dom-trigger-at-point "RET" "keyboard")
                                  (error "RET on [About] did not switch tab"))
                                (funcall wait-until (lambda () (string-search "Emacs-native Effect UI Kit" (buffer-string))))
                                (unless (string-search "Emacs-native Effect UI Kit" (buffer-string))
                                  (error "About tab panel did not render: %S" (buffer-string)))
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

        yield* EmacsHost.mountEffect(KitApp, {}, {
          mountId: "m-kit-e2e",
          surface: { kind: "buffer", name: "*KitApp*" }
        }).pipe(Effect.provide(Layer.succeed(EmacsBridge.EmacsBridge, bridge)))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs kit e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
