import * as Command from "@effect/ui/Command"
import * as Subscription from "@effect/ui/Subscription"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsDaemon from "@effect/ui-emacs/EmacsDaemon"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import { Button } from "@effect/ui-emacs/kit"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"
import * as SubscriptionRef from "effect/SubscriptionRef"

class SharedCounter extends Context.Service<
  SharedCounter,
  SubscriptionRef.SubscriptionRef<number>
>()("daemon-demo/SharedCounter") {}

const ControlsMessage = UiSchema.TaggedEnum({
  ClickedDelta: { delta: Schema.Number }
})

class AdjustShared extends Command.Service<AdjustShared>()(
  "daemon-demo/AdjustShared",
  { args: { delta: Schema.Number } }
) {
  static readonly layer = this.toLayer(
    SharedCounter.useSync((ref) => ({ delta }) =>
      SubscriptionRef.update(ref, (n) => n + delta)
    )
  )
}

const Controls = Emacs.component({
  name: "Controls",
  model: Schema.Null,
  message: ControlsMessage
}).make({
  init: () => null,
  update: {
    ClickedDelta: ($, { delta }) => $.run(AdjustShared.make({ delta }))
  },
  view: (h) =>
    h.col.children(
      h.headerLine(h.b(" Daemon Controls ")),
      h.row(
        Button(h, { onPress: ControlsMessage.ClickedDelta({ delta: -1 }) }).children("[-1]"),
        " ",
        Button(h, { onPress: ControlsMessage.ClickedDelta({ delta: 1 }) }).children("[+1]")
      ),
      h.row.face("shadow").children("Press RET on buttons; watch *Daemon Mirror* update live!")
    )
})

const MirrorMessage = UiSchema.TaggedEnum({
  Updated: { value: Schema.Number }
})

const Mirror = Emacs.component({
  name: "Mirror",
  model: Schema.Struct({ count: Schema.Number }),
  message: MirrorMessage
}).make({
  init: () => ({ count: 0 }),
  update: {
    Updated: ($, { value }) => $.evolve({ count: value })
  },
  subscriptions: () => [
    Subscription.make(
      "shared-counter",
      Stream.unwrap(
        SharedCounter.use((ref) =>
          Effect.succeed(
            SubscriptionRef.changes(ref).pipe(
              Stream.map((value) => MirrorMessage.Updated({ value }))
            )
          )
        )
      )
    )
  ],
  view: (h, model) =>
    h.col.children(
      h.headerLine(h.b(" Daemon Mirror ")),
      h.row("Shared count across buffers: ", h.b(String(model.count)))
    )
})

const program = Effect.scoped(
  Effect.gen(function*() {
    const sharedRef = yield* SubscriptionRef.make(0)
    const sharedLayer = Layer.succeed(SharedCounter, sharedRef)
    const appLayer = Layer.merge(
      sharedLayer,
      AdjustShared.layer.pipe(Layer.provide(sharedLayer))
    )
    const listener = yield* EmacsDaemon.listen({
      serverName: "daemon-demo"
    })
    console.error(`effect-ui-emacs daemon listening on ${listener.socketPath}`)

    yield* listener.serve((bridge) =>
      Effect.gen(function*() {
        const envLayer = Layer.merge(
          Layer.succeed(EmacsBridge.EmacsBridge, bridge),
          appLayer
        )
        yield* EmacsHost.mountEffect(Controls, {}, {
          mountId: "daemon-controls",
          surface: { kind: "buffer", name: "*Daemon Controls*", display: "switch" }
        }).pipe(Effect.provide(envLayer))

        yield* EmacsHost.mountEffect(Mirror, {}, {
          mountId: "daemon-mirror",
          surface: { kind: "sideWindow", name: "*Daemon Mirror*" }
        }).pipe(Effect.provide(envLayer))

        // Keep mounts alive for this client until the socket closes
        yield* Effect.never
      })
    )
  })
)

void Effect.runPromise(program)
