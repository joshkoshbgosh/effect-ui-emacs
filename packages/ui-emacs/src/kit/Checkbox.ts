/**
 * Emacs-native Checkbox view helper (`[x]` / `[-]` / `[ ]`) toggled via
 * `RET`, `SPC`, or `mouse-1`.
 *
 * @since 0.1.0
 */
import type * as View from "@effect/ui/View"
import type * as Emacs from "../Emacs.ts"

export const Checkbox = <Msg>(
  h: Emacs.H<Msg>,
  options: {
    readonly checked: boolean
    readonly indeterminate?: boolean | undefined
    readonly onToggle?: View.Handler<Msg, any> | undefined
    readonly disabled?: boolean | undefined
    readonly label?: string | undefined
  }
) => {
  const disabled = options.disabled === true
  const glyph = options.indeterminate === true
    ? "[-]"
    : options.checked
    ? "[x]"
    : "[ ]"
  const text = options.label !== undefined ? `${glyph} ${options.label}` : glyph
  let b = h.button
    .disabled(disabled)
    .attrs({
      "data-checked": options.checked ? "" : undefined,
      "data-indeterminate": options.indeterminate === true ? "" : undefined
    })
    .face(disabled ? "shadow" : options.checked ? "success" : "default")
  if (!disabled && options.onToggle !== undefined) {
    b = b
      .on("press", options.onToggle, { preventDefault: "always" })
      .keymap({ SPC: options.onToggle })
  }
  return b.children(text)
}
