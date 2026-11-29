/**
 * Pure Emacs-native `Button` and `Checkbox` view helpers for `@effect/ui-emacs/kit`.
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

/**
 * Pure view helper for an Emacs-native checkbox (`[x]` / `[ ]`) toggled via
 * `RET`, `SPC`, or `mouse-1`.
 *
 * @since 0.1.0
 */
export const Checkbox = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly checked: boolean
    readonly onToggle?: View.Handler<Msg, any> | undefined
    readonly disabled?: boolean | undefined
    readonly label?: string | undefined
  }
) => {
  const disabled = options.disabled === true
  const glyph = options.checked ? "[x]" : "[ ]"
  const text = options.label !== undefined ? `${glyph} ${options.label}` : glyph
  let b = h.button
    .disabled(disabled)
    .face(disabled ? "shadow" : options.checked ? "success" : "default")
  if (!disabled && options.onToggle !== undefined) {
    b = b
      .on("press", options.onToggle, { preventDefault: "always" })
      .keymap({ SPC: options.onToggle })
  }
  return b.children(text)
}
