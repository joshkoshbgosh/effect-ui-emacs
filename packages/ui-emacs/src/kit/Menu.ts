/**
 * Emacs-native headless Menu (inline keyboard menu OR native `completingRead`
 * command palette) with `ListNavigation`, `Dismissal`, and item actions.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"
import * as Dismissal from "./Dismissal.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const MenuAction = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  shortcut: Schema.optional(Schema.String),
  disabled: Schema.optional(Schema.Boolean)
})
export type MenuAction = typeof MenuAction.Type

export const MenuProps = Schema.Struct({
  open: Schema.Boolean,
  items: Schema.Array(MenuAction),
  mode: Schema.optional(Schema.Literals(["inline", "minibuffer"])),
  prompt: Schema.optional(Schema.String)
})
export type MenuProps = typeof MenuProps.Type

export const MenuEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
  Activated: { id: Schema.String }
})
export type MenuEvents = typeof MenuEvents.Type

const MenuMessage = UiSchema.TaggedEnum({
  ToggledTrigger: {},
  CompletedMinibuffer: { picked: Schema.Option(Schema.String) },
  NavigatedKey: { key: Schema.String },
  SelectedItem: { id: Schema.String },
  Closed: {}
})

export const Menu = Emacs.component({
  name: "Menu",
  props: MenuProps,
  model: Schema.Struct({ highlightedIndex: Schema.Number }),
  message: MenuMessage,
  events: MenuEvents
}).make({
  init: () => ({ highlightedIndex: 0 }),
  update: {
    ToggledTrigger: ($) => {
      const mode = $.props.mode ?? "inline"
      if (mode === "minibuffer") {
        const candidates = $.props.items
          .filter(ListNavigation.available)
          .map((i) => i.label)
        return $.run(
          EmacsCommand.completingRead(
            { prompt: $.props.prompt ?? "Action: ", candidates, requireMatch: true },
            (picked) => MenuMessage.CompletedMinibuffer({ picked })
          )
        )
      }
      return $.evolve({ highlightedIndex: 0 }).emit(
        MenuEvents.OpenChanged({ open: !$.props.open })
      )
    },
    CompletedMinibuffer: ($, { picked }) => {
      if (Option.isNone(picked)) return $.model
      const item = $.props.items.find((i) => i.label === picked.value)
      return item === undefined
        ? $.model
        : $.emit(MenuEvents.Activated({ id: item.id }))
    },
    NavigatedKey: ($, { key }) => {
      const available = $.props.items.filter(ListNavigation.available)
      const next = ListNavigation.target(key, {
        at: $.model.highlightedIndex,
        last: available.length - 1,
        orientation: "vertical",
        loop: "wrap"
      })
      return next === undefined || next < 0
        ? $.model
        : $.evolve({ highlightedIndex: next })
    },
    SelectedItem: ($, { id }) =>
      $.emit(MenuEvents.Activated({ id })).emit(
        MenuEvents.OpenChanged({ open: false })
      ),
    Closed: ($) =>
      $.props.open ? $.emit(MenuEvents.OpenChanged({ open: false })) : $.model
  },
  parts: (p, model) => {
    const open = p.props.open
    const available = p.props.items.filter(ListNavigation.available)
    const highlighted = available[model.highlightedIndex]

    const trigger = p.part((b) =>
      b.on("press", MenuMessage.ToggledTrigger(), { preventDefault: "always" })
    )

    const panelPart = p.part((b) => {
      let next = b.attr("data-menu", "")
      for (const chord of ListNavigation.navigationChords("vertical")) {
        next = next.on(`key:${chord}`, MenuMessage.NavigatedKey({ key: chord }), {
          preventDefault: "always"
        })
      }
      for (const chord of Dismissal.dismissChords()) {
        next = next.on(`key:${chord}`, MenuMessage.Closed(), {
          preventDefault: "always"
        })
      }
      if (highlighted !== undefined) {
        next = next.on("press", MenuMessage.SelectedItem({ id: highlighted.id }), {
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

    const item = (action: MenuAction) => {
      const isHighlighted = highlighted?.id === action.id
      return {
        highlighted: isHighlighted,
        disabled: action.disabled === true,
        action,
        button: p.part((b) =>
          b
            .attrs({
              "data-highlighted": isHighlighted ? "" : undefined,
              "data-disabled": action.disabled === true ? "" : undefined
            })
            .prop("disabled", action.disabled === true)
            .on(
              "press",
              action.disabled === true
                ? MenuMessage.Closed()
                : MenuMessage.SelectedItem({ id: action.id }),
              { preventDefault: "always" }
            )
        )
      }
    }

    return {
      open,
      highlightedIndex: model.highlightedIndex,
      items: p.props.items,
      trigger,
      panel,
      item
    }
  }
})
