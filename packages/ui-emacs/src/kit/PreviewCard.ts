/**
 * Point-hover PreviewCard triggered by Emacs `pointEnter` / `pointLeave` with
 * configurable open/close delays (testable with `TestClock`).
 *
 * @since 0.1.0
 */
import * as Command from "@effect/ui/Command"
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const PreviewCardProps = Schema.Struct({
  openDelayMs: Schema.optional(Schema.Number),
  closeDelayMs: Schema.optional(Schema.Number)
})
export type PreviewCardProps = typeof PreviewCardProps.Type

const PreviewCardMessage = UiSchema.TaggedEnum({
  Entered: {},
  Left: {},
  SettledOpen: { open: Schema.Boolean }
})

const DelayOpen = Command.make(
  "PreviewCard.delayOpen",
  { args: { delayMs: Schema.Number, open: Schema.Boolean }, mode: "switch" },
  ({ delayMs, open }) =>
    Effect.sleep(`${delayMs} millis`).pipe(
      Effect.as(PreviewCardMessage.SettledOpen({ open }))
    )
)

export const PreviewCard = Emacs.component({
  name: "PreviewCard",
  props: PreviewCardProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PreviewCardMessage
}).make({
  init: () => ({ open: false }),
  update: {
    Entered: ($) => {
      const delayMs = $.props.openDelayMs ?? 300
      return delayMs <= 0
        ? $.evolve({ open: true })
        : $.run(DelayOpen.make({ delayMs, open: true }))
    },
    Left: ($) => {
      const delayMs = $.props.closeDelayMs ?? 150
      return delayMs <= 0
        ? $.evolve({ open: false })
        : $.run(DelayOpen.make({ delayMs, open: false }))
    },
    SettledOpen: ($, { open }) => $.evolve({ open })
  },
  parts: (p, model) => {
    const trigger = p.part((b) =>
      b
        .on("pointEnter", PreviewCardMessage.Entered())
        .on("pointLeave", PreviewCardMessage.Left())
    )
    const panelPart = p.part((b) => b.attr("data-preview-card", ""))
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        model.open ? (panelPart(element) as any) : undefined
    )
    return { open: model.open, trigger, panel }
  }
})
