/**
 * VirtualKeyboard state model for API parity with `@effect/ui-kit`.
 *
 * Desktop Emacs has no soft on-screen keyboard, so this module provides a
 * clean pure state representation (and zero-height default) that works
 * uniformly across cross-platform code and mobile/tablet Emacs builds.
 *
 * @since 0.1.0
 */
import * as Schema from "effect/Schema"

export const VirtualKeyboardState = Schema.Struct({
  open: Schema.Boolean,
  height: Schema.Number
})
export type VirtualKeyboardState = typeof VirtualKeyboardState.Type

export const closed: VirtualKeyboardState = { open: false, height: 0 }
