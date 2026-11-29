/**
 * Headless Dialog / AlertDialog for `@effect/ui-emacs/kit`.
 *
 * Supports both:
 * - Controlled inline/panel dialogs (`open`, `trigger`, `panel`, `close`, with
 *   `C-g` / `q` dismissal), and
 * - Native Emacs `y-or-n-p` confirmation dialogs (`ConfirmDialog` using
 *   `EmacsCommand.yOrNP`).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"

export const DialogProps = Schema.Struct({
  open: Schema.Boolean,
  dismissible: Schema.optional(Schema.Boolean)
})
export type DialogProps = typeof DialogProps.Type

export const DialogEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean }
})
export type DialogEvents = typeof DialogEvents.Type

const DialogMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {}
})

/**
 * Headless Dialog with `trigger`, `panel`, and `close` parts.
 *
 * @since 0.1.0
 */
export const Dialog = Emacs.component({
  name: "Dialog",
  props: DialogProps,
  model: Schema.Null,
  message: DialogMessage,
  events: DialogEvents
}).make({
  init: () => null,
  update: {
    RequestedOpen: ($) =>
      $.props.open ? $.model : $.emit(DialogEvents.OpenChanged({ open: true })),
    RequestedClose: ($) =>
      !$.props.open || $.props.dismissible === false
        ? $.model
        : $.emit(DialogEvents.OpenChanged({ open: false }))
  },
  parts: (p) => {
    const open = p.props.open
    const trigger = p.part((b) =>
      b.on("press", DialogMessage.RequestedOpen(), { preventDefault: "always" })
    )
    const close = p.part((b) =>
      b.on("press", DialogMessage.RequestedClose(), { preventDefault: "always" })
    )
    const panelPart = p.part((b) =>
      b
        .attr("data-open", open ? "" : undefined)
        .on("key:C-g", DialogMessage.RequestedClose(), { preventDefault: "always" })
        .on("key:q", DialogMessage.RequestedClose(), { preventDefault: "always" })
    )
    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        open ? (panelPart(element) as any) : undefined
    )
    return { open, trigger, panel, close }
  }
})

export const ConfirmDialogProps = Schema.Struct({
  prompt: Schema.String,
  disabled: Schema.optional(Schema.Boolean)
})
export type ConfirmDialogProps = typeof ConfirmDialogProps.Type

export const ConfirmDialogEvents = UiSchema.TaggedEnum({
  Confirmed: {},
  Declined: {}
})
export type ConfirmDialogEvents = typeof ConfirmDialogEvents.Type

const ConfirmDialogMessage = UiSchema.TaggedEnum({
  Triggered: {},
  Answered: { accepted: Schema.Option(Schema.Boolean) }
})

/**
 * Emacs-native confirmation dialog trigger backed by `EmacsCommand.yOrNP`.
 *
 * @since 0.1.0
 */
export const ConfirmDialog = Emacs.component({
  name: "ConfirmDialog",
  props: ConfirmDialogProps,
  model: Schema.Null,
  message: ConfirmDialogMessage,
  events: ConfirmDialogEvents
}).make({
  init: () => null,
  update: {
    Triggered: ($) =>
      $.props.disabled === true
        ? $.model
        : $.run(
          EmacsCommand.yOrNP({ prompt: $.props.prompt }, (accepted) =>
            ConfirmDialogMessage.Answered({ accepted })
          )
        ),
    Answered: ($, { accepted }) =>
      Option.isSome(accepted) && accepted.value
        ? $.emit(ConfirmDialogEvents.Confirmed())
        : $.emit(ConfirmDialogEvents.Declined())
  },
  parts: (p) => ({
    disabled: p.props.disabled === true,
    trigger: p.part((b) =>
      b
        .prop("disabled", p.props.disabled === true)
        .on("press", ConfirmDialogMessage.Triggered(), { preventDefault: "always" })
    )
  })
})
