/**
 * Headless Popover with trigger toggle, `Dismissal` (`C-g`/`ESC`/`q`), and
 * `Positioning` placement metadata.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as Dismissal from "./Dismissal.ts"
import * as Positioning from "./Positioning.ts"

export const PopoverProps = Schema.Struct({
  open: Schema.Boolean,
  side: Schema.optional(Positioning.Side),
  align: Schema.optional(Positioning.Align),
  disabled: Schema.optional(Schema.Boolean)
})
export type PopoverProps = typeof PopoverProps.Type

export const PopoverEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean, reason: Dismissal.DismissReason }
})
export type PopoverEvents = typeof PopoverEvents.Type

const PopoverMessage = UiSchema.TaggedEnum({
  Toggled: {},
  Dismissed: { reason: Dismissal.DismissReason }
})

export const Popover = Emacs.component({
  name: "Popover",
  props: PopoverProps,
  model: Schema.Null,
  message: PopoverMessage,
  events: PopoverEvents
}).make({
  init: () => null,
  update: {
    Toggled: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(PopoverEvents.OpenChanged({ open: !$.props.open, reason: "action" })),
    Dismissed: ($, { reason }) =>
      !$.props.open
        ? $.model
        : $.emit(PopoverEvents.OpenChanged({ open: false, reason }))
  },
  parts: (p) => {
    const open = p.props.open
    const side = p.props.side ?? "bottom"
    const align = p.props.align ?? "start"
    const disabled = p.props.disabled === true

    const trigger = p.part((b) =>
      b
        .attrs({ "data-open": open ? "" : undefined })
        .prop("disabled", disabled)
        .on("press", PopoverMessage.Toggled(), { preventDefault: "always" })
    )

    const close = p.part((b) =>
      b.on("press", PopoverMessage.Dismissed({ reason: "action" }), {
        preventDefault: "always"
      })
    )

    const panelPart = p.part((b) => {
      let next = b.attrs({ "data-side": side, "data-align": align })
      for (const chord of Dismissal.dismissChords()) {
        const reason = Dismissal.reasonForKey(chord) ?? "escape"
        next = next.on(`key:${chord}`, PopoverMessage.Dismissed({ reason }), {
          preventDefault: "always"
        })
      }
      return next
    })

    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        open ? (panelPart(element) as any) : undefined
    )

    return { open, side, align, disabled, trigger, panel, close }
  }
})
