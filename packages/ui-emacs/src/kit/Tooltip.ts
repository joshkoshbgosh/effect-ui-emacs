/**
 * Emacs-native Tooltip: attaches Emacs `help-echo` text directly onto the
 * trigger AND optionally shows a point-hover tooltip panel after `delayMs`.
 *
 * @since 0.1.0
 */
import * as Command from "@effect/ui/Command"
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const TooltipProps = Schema.Struct({
  text: Schema.String,
  delayMs: Schema.optional(Schema.Number)
})
export type TooltipProps = typeof TooltipProps.Type

const TooltipMessage = UiSchema.TaggedEnum({
  Entered: {},
  Left: {},
  Shown: {}
})

const DelayShow = Command.make(
  "Tooltip.delayShow",
  { args: { delayMs: Schema.Number }, mode: "switch" },
  ({ delayMs }) =>
    Effect.sleep(`${delayMs} millis`).pipe(Effect.as(TooltipMessage.Shown()))
)

export const Tooltip = Emacs.component({
  name: "Tooltip",
  props: TooltipProps,
  model: Schema.Struct({ open: Schema.Boolean }),
  message: TooltipMessage
}).make({
  init: () => ({ open: false }),
  update: {
    Entered: ($) => {
      const delayMs = $.props.delayMs ?? 400
      return delayMs <= 0
        ? $.evolve({ open: true })
        : $.run(DelayShow.make({ delayMs }))
    },
    Left: ($) => $.evolve({ open: false }),
    Shown: ($) => $.evolve({ open: true })
  },
  parts: (p, model) => {
    const trigger = p.part((b) =>
      b
        .prop("helpEcho", p.props.text)
        .on("pointEnter", TooltipMessage.Entered())
        .on("pointLeave", TooltipMessage.Left())
    )
    const panelPart = p.part((b) =>
      b.attr("data-tooltip", "").prop("face", "tooltip")
    )
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        model.open ? (panelPart(element) as any) : undefined
    )
    return { open: model.open, text: p.props.text, trigger, panel }
  }
})
