/**
 * Structured multi-section NavigationMenu with collapsible dropdown sections,
 * horizontal keyboard cycling, and `Dismissal`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as View from "@effect/ui/View"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as Dismissal from "./Dismissal.ts"
import * as ListNavigation from "./ListNavigation.ts"

export const NavigationMenuProps = Schema.Struct({
  sections: Schema.Array(Schema.String)
})
export type NavigationMenuProps = typeof NavigationMenuProps.Type

export const NavigationMenuEvents = UiSchema.TaggedEnum({
  SectionChanged: { section: Schema.NullOr(Schema.String) }
})
export type NavigationMenuEvents = typeof NavigationMenuEvents.Type

const NavigationMenuMessage = UiSchema.TaggedEnum({
  ToggledSection: { section: Schema.String },
  NavigatedKey: { key: Schema.String },
  Closed: {}
})

export const NavigationMenu = Emacs.component({
  name: "NavigationMenu",
  props: NavigationMenuProps,
  model: Schema.Struct({ activeSection: Schema.NullOr(Schema.String) }),
  message: NavigationMenuMessage,
  events: NavigationMenuEvents
}).make({
  init: () => ({ activeSection: null }),
  update: {
    ToggledSection: ($, { section }) => {
      const next = $.model.activeSection === section ? null : section
      return $.evolve({ activeSection: next }).emit(
        NavigationMenuEvents.SectionChanged({ section: next })
      )
    },
    NavigatedKey: ($, { key }) => {
      const list = $.props.sections
      if (list.length === 0) return $.model
      const at = $.model.activeSection === null ? -1 : list.indexOf($.model.activeSection)
      const nextIdx = ListNavigation.target(key, {
        at,
        last: list.length - 1,
        orientation: "horizontal",
        loop: "wrap"
      })
      if (nextIdx === undefined || nextIdx < 0) return $.model
      const nextSec = list[nextIdx] ?? null
      return $.evolve({ activeSection: nextSec }).emit(
        NavigationMenuEvents.SectionChanged({ section: nextSec })
      )
    },
    Closed: ($) =>
      $.model.activeSection === null
        ? $.model
        : $.evolve({ activeSection: null }).emit(
          NavigationMenuEvents.SectionChanged({ section: null })
        )
  },
  parts: (p, model) => ({
    activeSection: model.activeSection,
    root: p.part((b) => {
      let next = b.attr("data-nav-menu", "")
      for (const chord of ListNavigation.navigationChords("horizontal")) {
        next = next.on(`key:${chord}`, NavigationMenuMessage.NavigatedKey({ key: chord }), {
          preventDefault: "always"
        })
      }
      for (const chord of Dismissal.dismissChords()) {
        next = next.on(`key:${chord}`, NavigationMenuMessage.Closed(), {
          preventDefault: "always"
        })
      }
      return next
    }),
    trigger: (section: string) =>
      p.part((b) =>
        b
          .attr("data-open", model.activeSection === section ? "" : undefined)
          .on("press", NavigationMenuMessage.ToggledSection({ section }), {
            preventDefault: "always"
          })
      ),
    content: (section: string) => {
      const open = model.activeSection === section
      const part = p.part((b) => b.attr("data-section", section))
      return View.wrapPart(
        part,
        <B extends View.PartTarget<string>>(
          element: B
        ): ReturnType<B["attr"]> | undefined =>
          open ? (part(element) as any) : undefined
      )
    }
  })
})
