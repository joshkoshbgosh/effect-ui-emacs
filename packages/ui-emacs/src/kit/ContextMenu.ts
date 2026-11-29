/**
 * Emacs-native ContextMenu: opens a `Menu` from a contextual chord (`C-c .` by
 * default) on a target region.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"
import * as ListNavigation from "./ListNavigation.ts"
import { MenuAction } from "./Menu.ts"

export const ContextMenuProps = Schema.Struct({
  items: Schema.Array(MenuAction),
  chord: Schema.optional(Schema.String),
  prompt: Schema.optional(Schema.String)
})
export type ContextMenuProps = typeof ContextMenuProps.Type

export const ContextMenuEvents = UiSchema.TaggedEnum({
  Activated: { id: Schema.String }
})
export type ContextMenuEvents = typeof ContextMenuEvents.Type

const ContextMenuMessage = UiSchema.TaggedEnum({
  Invoked: {},
  Picked: { label: Schema.Option(Schema.String) }
})

export const ContextMenu = Emacs.component({
  name: "ContextMenu",
  props: ContextMenuProps,
  model: Schema.Null,
  message: ContextMenuMessage,
  events: ContextMenuEvents
}).make({
  init: () => null,
  update: {
    Invoked: ($) => {
      const candidates = $.props.items
        .filter(ListNavigation.available)
        .map((i) => i.label)
      return $.run(
        EmacsCommand.completingRead(
          { prompt: $.props.prompt ?? "Context action: ", candidates, requireMatch: true },
          (label) => ContextMenuMessage.Picked({ label })
        )
      )
    },
    Picked: ($, { label }) => {
      if (Option.isNone(label)) return $.model
      const match = $.props.items.find((i) => i.label === label.value)
      return match === undefined
        ? $.model
        : $.emit(ContextMenuEvents.Activated({ id: match.id }))
    }
  },
  parts: (p) => {
    const chord = p.props.chord ?? "C-c ."
    const targetPart = p.part((b) =>
      b.on(`key:${chord}`, ContextMenuMessage.Invoked(), {
        preventDefault: "always"
      })
    )
    return {
      chord,
      target: View.wrapPart(targetPart, (el) => targetPart(el))
    }
  }
})
