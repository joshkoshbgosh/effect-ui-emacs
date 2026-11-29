/**
 * Non-dismissible AlertDialog requiring explicit Confirm or Cancel action.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const AlertDialogProps = Schema.Struct({
  open: Schema.Boolean
})
export type AlertDialogProps = typeof AlertDialogProps.Type

export const AlertDialogEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
  Confirmed: {},
  Cancelled: {}
})
export type AlertDialogEvents = typeof AlertDialogEvents.Type

const AlertDialogMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  PressedConfirm: {},
  PressedCancel: {}
})

export const AlertDialog = Emacs.component({
  name: "AlertDialog",
  props: AlertDialogProps,
  model: Schema.Null,
  message: AlertDialogMessage,
  events: AlertDialogEvents
}).make({
  init: () => null,
  update: {
    RequestedOpen: ($) =>
      $.props.open ? $.model : $.emit(AlertDialogEvents.OpenChanged({ open: true })),
    PressedConfirm: ($) =>
      $.emit(AlertDialogEvents.Confirmed()).emit(
        AlertDialogEvents.OpenChanged({ open: false })
      ),
    PressedCancel: ($) =>
      $.emit(AlertDialogEvents.Cancelled()).emit(
        AlertDialogEvents.OpenChanged({ open: false })
      )
  },
  parts: (p) => {
    const open = p.props.open
    const trigger = p.part((b) =>
      b.on("press", AlertDialogMessage.RequestedOpen(), { preventDefault: "always" })
    )
    const confirm = p.part((b) =>
      b.on("press", AlertDialogMessage.PressedConfirm(), { preventDefault: "always" })
    )
    const cancel = p.part((b) =>
      b.on("press", AlertDialogMessage.PressedCancel(), { preventDefault: "always" })
    )
    const panelPart = p.part((b) => b.attr("data-alert-dialog", ""))
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        open ? (panelPart(element) as any) : undefined
    )
    return { open, trigger, panel, confirm, cancel }
  }
})
