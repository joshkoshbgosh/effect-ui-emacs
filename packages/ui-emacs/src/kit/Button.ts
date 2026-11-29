/**
 * Pure Emacs-native `Button` view helper for `@effect/ui-emacs/kit`.
 *
 * @since 0.1.0
 */
import type * as View from "@effect/ui/View"
import type * as Emacs from "../Emacs.ts"

/**
 * Pure view helper for an interactive Emacs button (`RET` / `mouse-1`).
 *
 * @since 0.1.0
 */
export const Button = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly onPress?: View.Handler<Msg, Emacs.PressPayload> | undefined
    readonly disabled?: boolean | undefined
    readonly face?: Emacs.FaceSpec | undefined
    readonly helpEcho?: string | undefined
  }
) => {
  const disabled = options.disabled === true
  let b = h.button
    .disabled(disabled)
    .face(options.face ?? (disabled ? "shadow" : "button"))
  if (options.helpEcho !== undefined) {
    b = b.helpEcho(options.helpEcho)
  }
  if (!disabled && options.onPress !== undefined) {
    b = b.on("press", options.onPress, { preventDefault: "always" })
  }
  return b
}
