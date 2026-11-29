/**
 * Horizontal Menubar coordinating multiple top-level menus (`f`/`b` cycling,
 * `RET` open, `C-g`/`q` close).
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as Dismissal from "./Dismissal.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const MenubarProps = Schema.Struct({
  menus: Schema.Array(Schema.String)
})
export type MenubarProps = typeof MenubarProps.Type

export const MenubarEvents = UiSchema.TaggedEnum({
  ActiveMenuChanged: { menu: Schema.NullOr(Schema.String) }
})
export type MenubarEvents = typeof MenubarEvents.Type

const MenubarMessage = UiSchema.TaggedEnum({
  ToggledMenu: { menu: Schema.String },
  NavigatedKey: { key: Schema.String },
  Closed: {}
})

export const Menubar = Emacs.component({
  name: "Menubar",
  props: MenubarProps,
  model: Schema.Struct({ activeMenu: Schema.NullOr(Schema.String) }),
  message: MenubarMessage,
  events: MenubarEvents
}).make({
  init: () => ({ activeMenu: null }),
  update: {
    ToggledMenu: ($, { menu }) => {
      const next = $.model.activeMenu === menu ? null : menu
      return $.evolve({ activeMenu: next }).emit(
        MenubarEvents.ActiveMenuChanged({ menu: next })
      )
    },
    NavigatedKey: ($, { key }) => {
      const list = $.props.menus
      if (list.length === 0) return $.model
      const at = $.model.activeMenu === null ? -1 : list.indexOf($.model.activeMenu)
      const nextIdx = ListNavigation.target(key, {
        at,
        last: list.length - 1,
        orientation: "horizontal",
        loop: "wrap"
      })
      if (nextIdx === undefined || nextIdx < 0) return $.model
      const nextMenu = list[nextIdx] ?? null
      return $.evolve({ activeMenu: nextMenu }).emit(
        MenubarEvents.ActiveMenuChanged({ menu: nextMenu })
      )
    },
    Closed: ($) =>
      $.model.activeMenu === null
        ? $.model
        : $.evolve({ activeMenu: null }).emit(
          MenubarEvents.ActiveMenuChanged({ menu: null })
        )
  },
  parts: (p, model) => ({
    activeMenu: model.activeMenu,
    root: p.part((b) => {
      let next = b.attr("data-menubar", "")
      for (const chord of ListNavigation.navigationChords("horizontal")) {
        next = next.on(`key:${chord}`, MenubarMessage.NavigatedKey({ key: chord }), {
          preventDefault: "always"
        })
      }
      for (const chord of Dismissal.dismissChords()) {
        next = next.on(`key:${chord}`, MenubarMessage.Closed(), {
          preventDefault: "always"
        })
      }
      return next
    }),
    trigger: (menu: string) =>
      p.part((b) =>
        b
          .attr("data-open", model.activeMenu === menu ? "" : undefined)
          .on("press", MenubarMessage.ToggledMenu({ menu }), {
            preventDefault: "always"
          })
      )
  })
})
