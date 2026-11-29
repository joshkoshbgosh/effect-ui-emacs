/**
 * Headless NavigationLinks helper marking the active route/destination with
 * `data-current` and emitting `Navigated({ to })` on press.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"

export const NavigationLinksProps = Schema.Struct({
  current: Schema.String
})
export type NavigationLinksProps = typeof NavigationLinksProps.Type

export const NavigationLinksEvents = UiSchema.TaggedEnum({
  Navigated: { to: Schema.String }
})
export type NavigationLinksEvents = typeof NavigationLinksEvents.Type

const NavigationLinksMessage = UiSchema.TaggedEnum({
  PressedLink: { to: Schema.String }
})

export const NavigationLinks = Emacs.component({
  name: "NavigationLinks",
  props: NavigationLinksProps,
  model: Schema.Null,
  message: NavigationLinksMessage,
  events: NavigationLinksEvents
}).make({
  init: () => null,
  update: {
    PressedLink: ($, { to }) =>
      to === $.props.current
        ? $.model
        : $.emit(NavigationLinksEvents.Navigated({ to }))
  },
  parts: (p) => ({
    current: p.props.current,
    root: p.part((b) => b.attr("data-nav", "")),
    link: (to: string) => {
      const active = p.props.current === to
      return {
        active,
        el: p.part((b) =>
          b
            .attrs({ "data-current": active ? "page" : undefined })
            .prop("face", active ? "bold" : "link")
            .on("press", NavigationLinksMessage.PressedLink({ to }), {
              preventDefault: "always"
            })
        )
      }
    }
  })
})
