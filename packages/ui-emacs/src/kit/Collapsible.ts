/**
 * Magit-style foldable section primitive for `@effect/ui-emacs/kit`.
 *
 * The consumer owns `open` and handles the emitted `Toggled` event.
 * Pressing `RET`/clicking on `trigger`, or pressing `TAB` anywhere inside
 * `root`, emits `Toggled({ open: !open })`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const CollapsibleProps = Schema.Struct({
  open: Schema.Boolean,
  disabled: Schema.optional(Schema.Boolean),
  keepMounted: Schema.optional(Schema.Boolean)
})
export type CollapsibleProps = typeof CollapsibleProps.Type

export const CollapsibleEvents = UiSchema.TaggedEnum({
  Toggled: { open: Schema.Boolean }
})
export type CollapsibleEvents = typeof CollapsibleEvents.Type

const CollapsibleMessage = UiSchema.TaggedEnum({
  TriggeredToggle: {}
})

const flag = (on: boolean): string | undefined => (on ? "" : undefined)

/**
 * Headless foldable section component.
 *
 * Exposes `parts`:
 * - `open`, `disabled`, `indicator` (`"▾"` when open, `"▸"` when closed)
 * - `root`: decorates the outer container (`h.section` / `h.col` / `h.box`) and binds `TAB` (`toggle`)
 * - `trigger`: decorates the heading/button and binds `press` + `toggle`
 * - `panel`: decorates the collapsible body; returns `undefined` when closed unless `keepMounted: true` (in which case it sets `.hidden(true)`)
 *
 * @since 0.1.0
 */
export const Collapsible = Emacs.component({
  name: "Collapsible",
  props: CollapsibleProps,
  model: Schema.Null,
  message: CollapsibleMessage,
  events: CollapsibleEvents
}).make({
  init: () => null,
  update: {
    TriggeredToggle: ($) =>
      $.props.disabled === true
        ? $.model
        : $.emit(CollapsibleEvents.Toggled({ open: !$.props.open }))
  },
  parts: (p) => {
    const open = p.props.open
    const disabled = p.props.disabled === true
    const keepMounted = p.props.keepMounted === true
    const indicator = open ? "▾" : "▸"

    const root = p.part((b) =>
      b
        .attrs({
          "data-open": flag(open),
          "data-closed": flag(!open),
          "data-disabled": flag(disabled)
        })
        .on("toggle", CollapsibleMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
    )

    const trigger = p.part((b) =>
      b
        .attrs({
          "data-panel-open": flag(open),
          "data-disabled": flag(disabled)
        })
        .prop("disabled", disabled)
        .on("press", CollapsibleMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
        .on("toggle", CollapsibleMessage.TriggeredToggle(), {
          preventDefault: "always"
        })
    )

    const panelPart = p.part((b) =>
      b
        .attrs({
          "data-open": flag(open),
          "data-closed": flag(!open),
          "data-disabled": flag(disabled)
        })
        .prop("hidden", !open && keepMounted)
    )

    const panel = View.wrapPart(
      panelPart,
      <B extends View.PartTarget<string>>(
        element: B
      ): ReturnType<B["attr"]> | undefined =>
        open || keepMounted ? (panelPart(element) as any) : undefined
    )

    return { open, disabled, indicator, root, trigger, panel }
  }
})
