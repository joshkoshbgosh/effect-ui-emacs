/**
 * Headless Drawer (side-window / collapsible side panel) for `@effect/ui-emacs/kit`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as Dismissal from "./Dismissal.ts"
import * as Positioning from "./Positioning.ts"

export const DrawerProps = Schema.Struct({
  open: Schema.Boolean,
  side: Schema.optional(Positioning.Side)
})
export type DrawerProps = typeof DrawerProps.Type

export const DrawerEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean }
})
export type DrawerEvents = typeof DrawerEvents.Type

const DrawerMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {}
})

export const Drawer = Emacs.component({
  name: "Drawer",
  props: DrawerProps,
  model: Schema.Null,
  message: DrawerMessage,
  events: DrawerEvents
}).make({
  init: () => null,
  update: {
    RequestedOpen: ($) =>
      $.props.open ? $.model : $.emit(DrawerEvents.OpenChanged({ open: true })),
    RequestedClose: ($) =>
      !$.props.open ? $.model : $.emit(DrawerEvents.OpenChanged({ open: false }))
  },
  parts: (p) => {
    const open = p.props.open
    const side = p.props.side ?? "right"
    const trigger = p.part((b) =>
      b.on("press", DrawerMessage.RequestedOpen(), { preventDefault: "always" })
    )
    const close = p.part((b) =>
      b.on("press", DrawerMessage.RequestedClose(), { preventDefault: "always" })
    )
    const panelPart = p.part((b) => {
      let next = b.attr("data-drawer-side", side)
      for (const chord of Dismissal.dismissChords()) {
        next = next.on(`key:${chord}`, DrawerMessage.RequestedClose(), {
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
    return { open, side, trigger, panel, close }
  }
})
