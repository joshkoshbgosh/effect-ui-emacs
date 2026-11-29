import * as Command from "@effect/ui/Command"
import * as Subscription from "@effect/ui/Subscription"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsDaemon from "@effect/ui-emacs/EmacsDaemon"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { assert, describe, it } from "@effect/vitest"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as SubscriptionRef from "effect/SubscriptionRef"
import { spawn, spawnSync } from "node:child_process"
import * as os from "node:os"
import * as path from "node:path"

const emacsBin = process.env.EMACS ?? "emacs"
const hasEmacs = spawnSync(emacsBin, ["--version"], { encoding: "utf8" }).status === 0
const elispDir = path.resolve(import.meta.dirname, "../../../elisp")

class SharedCount extends Context.Service<
  SharedCount,
  SubscriptionRef.SubscriptionRef<number>
>()("test/SharedCount") {}

const ControlsMsg = UiSchema.TaggedEnum({
  PressedIncrement: {}
})

class IncrementShared extends Command.Service<IncrementShared>()(
  "test/IncrementShared",
  {}
) {
  static readonly layer = this.toLayer(
    SharedCount.useSync((ref) => () =>
      SubscriptionRef.update(ref, (n) => n + 1)
    )
  )
}

const Controls = Emacs.component({
  name: "Controls",
  model: Schema.Null,
  message: ControlsMsg
}).make({
  init: () => null,
  update: {
    PressedIncrement: ($) => $.run(IncrementShared.make())
  },
  view: (h) =>
    h.row(
      "Controls: ",
      h.button.on("press", ControlsMsg.PressedIncrement()).children("[+1]")
    )
})

const MirrorMsg = UiSchema.TaggedEnum({
  CountUpdated: { value: Schema.Number }
})

const Mirror = Emacs.component({
  name: "Mirror",
  model: Schema.Struct({ count: Schema.Number }),
  message: MirrorMsg
}).make({
  init: () => ({ count: 0 }),
  update: {
    CountUpdated: ($, { value }) => $.evolve({ count: value })
  },
  subscriptions: () => [
    Subscription.make(
      "shared-count",
      Stream.unwrap(
        SharedCount.use((ref) =>
          Effect.succeed(
            SubscriptionRef.changes(ref).pipe(
              Stream.map((value) => MirrorMsg.CountUpdated({ value }))
            )
          )
        )
      )
    )
  ],
  view: (h, model) => h.row("Mirror count: ", String(model.count))
})

describe.skipIf(!hasEmacs)("EmacsDaemon multi-buffer e2e (live Emacs <-> Unix socket)", () => {
  it.effect("multiplexes two buffers over one Unix socket with live shared Effect state", () =>
    Effect.scoped(
      Effect.gen(function*() {
        const sockPath = path.join(
          os.tmpdir(),
          `effect-ui-daemon-e2e-${process.pid}-${Date.now()}.sock`
        )

        const sharedRef = yield* SubscriptionRef.make(0)
        const sharedLayer = Layer.succeed(SharedCount, sharedRef)
        const cmdLayer = IncrementShared.layer.pipe(Layer.provide(sharedLayer))
        const listener = yield* EmacsDaemon.listen({ socketPath: sockPath })

        const evalExpr = `(let* ((conn (effect-ui-connect-socket "daemon-e2e" ${JSON.stringify(sockPath)}))
                                 (proc (effect-ui-connection-process conn))
                                 (wait-until
                                  (lambda (pred)
                                    (let ((deadline (+ (float-time) 5.0)))
                                      (while (and (< (float-time) deadline) (not (funcall pred)))
                                        (accept-process-output proc 0.05))))))
                            (funcall wait-until (lambda ()
                                                  (and (gethash "m-ctrl" (effect-ui-connection-mounts conn))
                                                       (gethash "m-mirror" (effect-ui-connection-mounts conn))
                                                       (>= (effect-ui-mount-last-seq (gethash "m-ctrl" (effect-ui-connection-mounts conn))) 1)
                                                       (>= (effect-ui-mount-last-seq (gethash "m-mirror" (effect-ui-connection-mounts conn))) 1))))
                            (let ((ctrl (gethash "m-ctrl" (effect-ui-connection-mounts conn)))
                                  (mirror (gethash "m-mirror" (effect-ui-connection-mounts conn))))
                              (with-current-buffer (effect-ui-mount-buffer mirror)
                                (unless (equal (buffer-string) "Mirror count: 0\\n")
                                  (error "unexpected initial mirror: %S" (buffer-string))))
                              ;; Press [+1] twice in *Controls*
                              (with-current-buffer (effect-ui-mount-buffer ctrl)
                                (goto-char (point-min))
                                (search-forward "[+1]")
                                (backward-char 2)
                                (effect-ui-dom-trigger-at-point "RET" "keyboard")
                                (effect-ui-dom-trigger-at-point "RET" "keyboard"))
                              ;; Verify *Mirror* live-updates to "Mirror count: 2"
                              (with-current-buffer (effect-ui-mount-buffer mirror)
                                (funcall wait-until (lambda () (equal (buffer-string) "Mirror count: 2\\n")))
                                (unless (equal (buffer-string) "Mirror count: 2\\n")
                                  (error "mirror did not update to 2: %S" (buffer-string))))
                              (effect-ui-dom-check-invariants ctrl)
                              (effect-ui-dom-check-invariants mirror))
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

        const bridge = yield* listener.accept
        const bridgeLayer = Layer.succeed(EmacsBridge.EmacsBridge, bridge)
        const envLayer = Layer.mergeAll(bridgeLayer, sharedLayer, cmdLayer)

        yield* EmacsHost.mountEffect(Controls, {}, {
          mountId: "m-ctrl",
          surface: { kind: "buffer", name: "*Controls*", display: "none" }
        }).pipe(Effect.provide(envLayer))

        yield* EmacsHost.mountEffect(Mirror, {}, {
          mountId: "m-mirror",
          surface: { kind: "buffer", name: "*Mirror*", display: "none" }
        }).pipe(Effect.provide(envLayer))

        const exitCode = yield* Effect.promise(() => exitPromise)
        assert.strictEqual(exitCode, 0, `Emacs daemon e2e failed (${exitCode}): ${stderr}`)
      })
    ))
})
