/**
 * Headless Toast notification manager for `@effect/ui-emacs/kit`.
 *
 * Supports both in-buffer toast banners and Emacs echo-area notifications
 * (`EmacsCommand.message`), with deterministic auto-dismiss via `Effect.sleep`
 * (testable instantaneously under `TestClock`).
 *
 * @since 0.1.0
 */
import * as Command from "@effect/ui/Command"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"

export const ToastItem = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  level: Schema.Literals(["info", "success", "warning", "error"])
})
export type ToastItem = typeof ToastItem.Type

export const ToastMessage = UiSchema.TaggedEnum({
  Show: {
    id: Schema.String,
    text: Schema.String,
    level: Schema.optional(Schema.Literals(["info", "success", "warning", "error"])),
    durationMs: Schema.optional(Schema.Number)
  },
  Dismiss: { id: Schema.String },
  ClearAll: {}
})
export type ToastMessage = typeof ToastMessage.Type

export const AutoDismissToast = Command.make(
  "Toast.autoDismiss",
  { args: { id: Schema.String, durationMs: Schema.Number } },
  ({ durationMs, id }) =>
    Effect.sleep(`${durationMs} millis`).pipe(
      Effect.as(ToastMessage.Dismiss({ id }))
    )
)

/**
 * Shared Toast provider. Descendants send `ToastMessage.Show(...)` or
 * `ToastMessage.Dismiss(...)` via `$.send(Toaster, ...)`.
 *
 * When `echoArea` is `true` (default), showing a toast also mirrors its text
 * into the Emacs echo area via `EmacsCommand.message`.
 *
 * @since 0.1.0
 */
export const Toaster = Emacs.component({
  name: "Toaster",
  props: Schema.Struct({
    echoArea: Schema.optional(Schema.Boolean),
    defaultDurationMs: Schema.optional(Schema.Number)
  }),
  model: Schema.Struct({
    toasts: Schema.Array(ToastItem)
  }),
  message: ToastMessage,
  shares: {
    value: ({ model }) => ({ toasts: model.toasts }),
    receives: ["Show", "Dismiss", "ClearAll"]
  }
}).make({
  init: () => ({ toasts: [] }),
  update: {
    Show: ($, { durationMs, id, level, text }) => {
      const item: ToastItem = { id, text, level: level ?? "info" }
      const nextToasts = [...$.model.toasts.filter((t) => t.id !== id), item]
      const ttl = durationMs ?? $.props.defaultDurationMs ?? 3000
      const commands = [
        ...(ttl > 0 ? [AutoDismissToast.make({ id, durationMs: ttl })] : []),
        ...($.props.echoArea !== false ? [EmacsCommand.message(text)] : [])
      ]
      return $.evolve({ toasts: nextToasts }).run(...commands)
    },
    Dismiss: ($, { id }) =>
      $.evolve({ toasts: $.model.toasts.filter((t) => t.id !== id) }),
    ClearAll: ($) => $.evolve({ toasts: [] })
  },
  parts: (p, model) => ({
    toasts: model.toasts,
    dismiss: (id: string) => ToastMessage.Dismiss({ id }),
    root: p.part((b) => b)
  })
})
