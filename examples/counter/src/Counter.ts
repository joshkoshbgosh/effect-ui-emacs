import * as Command from "@effect/ui/Command"
import * as Subscription from "@effect/ui/Subscription"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Stream from "effect/Stream"

export const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
  ClickedResetAfterDelay: {},
  CompletedDelayReset: {},
  ClickedToggleAutoCount: {},
  Ticked: {}
})

export const DelayReset = Command.make(
  "DelayReset",
  {},
  () =>
    Effect.sleep("1 second").pipe(
      Effect.as(CounterMessage.CompletedDelayReset())
    )
)

export const Counter = Emacs.component({
  name: "Counter",
  model: Schema.Struct({
    count: Schema.Number,
    isAutoCounting: Schema.Boolean
  }),
  message: CounterMessage
}).make({
  init: () => ({ count: 0, isAutoCounting: false }),
  update: {
    ClickedAdd: ($, { amount }) => $.evolve({ count: (c) => c + amount }),
    ClickedResetAfterDelay: ($) => $.run(DelayReset.make()),
    CompletedDelayReset: ($) => $.evolve({ count: 0 }),
    ClickedToggleAutoCount: ($) =>
      $.evolve({ isAutoCounting: (v) => !v }),
    Ticked: ($) => $.evolve({ count: (c) => c + 1 })
  },
  subscriptions: ({ model }) => [
    model.isAutoCounting &&
      Subscription.make(
        "tick",
        Stream.tick("1 second").pipe(
          Stream.drop(1),
          Stream.map(() => CounterMessage.Ticked())
        )
      )
  ],
  view: (h, model) =>
    h.col
      .keymap({
        "+": CounterMessage.ClickedAdd({ amount: 1 }),
        "-": CounterMessage.ClickedAdd({ amount: -1 }),
        r: CounterMessage.ClickedResetAfterDelay(),
        a: CounterMessage.ClickedToggleAutoCount()
      })
      .children(
        h.heading.face("bold").children("Effect UI Counter"),
        h.separator,
        h.row(
          "Count: ",
          h.span.face({ weight: "bold", height: 1.2 }).children(String(model.count)),
          "  ",
          model.isAutoCounting && h.badge.face("success").children("auto")
        ),
        h.br,
        h.row(
          h.button
            .on("press", CounterMessage.ClickedAdd({ amount: -1 }))
            .helpEcho("Decrement count (-)")
            .children("[-1]"),
          " ",
          h.button
            .on("press", CounterMessage.ClickedAdd({ amount: 1 }))
            .helpEcho("Increment count (+)")
            .children("[+1]"),
          " ",
          h.button
            .disabled(h.isRunning(DelayReset))
            .on("press", CounterMessage.ClickedResetAfterDelay())
            .helpEcho("Reset after 1 second (r)")
            .children(h.isRunning(DelayReset) ? "[Resetting...]" : "[Reset in 1s]"),
          " ",
          h.button
            .on("press", CounterMessage.ClickedToggleAutoCount())
            .helpEcho("Toggle auto-count (a)")
            .children(model.isAutoCounting ? "[Stop]" : "[Auto-count]")
        ),
        h.br,
        h.row.face("shadow").children(
          "Keys: RET/click on buttons, +/- adjust, r reset, a auto-count, q bury"
        )
      )
})
