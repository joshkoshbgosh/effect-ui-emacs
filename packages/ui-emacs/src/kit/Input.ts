/**
 * Emacs-native Input view helper wrapping `h.input` with controlled `value`,
 * `placeholder`, `disabled`, and `onValueChange` / `onSubmit` handlers.
 *
 * @since 0.1.0
 */
import type * as View from "@effect/ui/View"
import type * as Emacs from "../Emacs.ts"

export const Input = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly value: string
    readonly placeholder?: string | undefined
    readonly disabled?: boolean | undefined
    readonly invalid?: boolean | undefined
    readonly onValueChange?: ((value: string) => Msg | undefined) | undefined
    readonly onSubmit?: View.Handler<Msg, Emacs.ValuePayload> | undefined
    readonly face?: Emacs.FaceSpec | undefined
  }
) => {
  let el = h.input
    .value(options.value)
    .disabled(options.disabled === true)
    .attr("data-invalid", options.invalid === true ? "" : undefined)
    .face(
      options.face ??
        (options.invalid === true
          ? { inherit: "widget-field", foreground: "red" }
          : "widget-field")
    )
  if (options.placeholder !== undefined) {
    el = el.placeholder(options.placeholder)
  }
  if (options.onValueChange !== undefined) {
    const fn = options.onValueChange
    el = el.on("input", ({ value }) => fn(value))
  }
  if (options.onSubmit !== undefined) {
    el = el.on("submit", options.onSubmit)
  }
  return el
}
