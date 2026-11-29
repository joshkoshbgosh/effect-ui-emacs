import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  Accordion,
  AccordionItem,
  Collapsible,
  ContextMenu,
  Menu,
  Menubar,
  NavigationLinks,
  NavigationMenu,
  Separator,
  Tab,
  TabPanel,
  Tabs
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  SetCollapsible: { open: Schema.Boolean },
  SetAccordion: { open: Schema.Array(Schema.String) },
  SetTab: { value: Schema.String },
  Navigated: { to: Schema.String },
  NavMenuChanged: { section: Schema.NullOr(Schema.String) },
  MenubarChanged: { menu: Schema.NullOr(Schema.String) },
  SetMenuOpen: { open: Schema.Boolean },
  MenuAction: { id: Schema.String },
  ContextAction: { id: Schema.String }
})

const ACCORDION_ITEMS = [
  {
    id: "markers",
    title: "Tree-Aware Three-Marker Engine",
    body: "Every attached node tracks start <= content-end <= end markers so structural updates preserve point and window-start."
  },
  {
    id: "paradigms",
    title: "Three Emacs Editing Paradigms",
    body: "Mix inline editable buffer fields, native Vertico/Orderless minibuffer RPCs, and dedicated major-mode edit buffers freely."
  },
  {
    id: "kit",
    title: "52 Headless @effect/ui-emacs/kit Modules",
    body: "Same Effect UI parts/events model as web, adapted idiomatically to Emacs faces, key chords, and surfaces."
  }
] as const

const MENU_ITEMS = [
  { id: "new", label: "New Buffer (C-x b)" },
  { id: "split", label: "Split Window Right (C-x 3)" },
  { id: "revert", label: "Reload Story (g)" }
] as const

const CONTEXT_ACTIONS = [
  { id: "copy", label: "Copy Node Summary" },
  { id: "inspect", label: "Inspect Props" },
  { id: "archive", label: "Archive Item" }
] as const

export const DisclosureNavStory = Emacs.component({
  name: "DisclosureNavStory",
  props: StoryProps,
  model: Schema.Struct({
    tipOpen: Schema.Boolean,
    openSections: Schema.Array(Schema.String),
    activeTab: Schema.String,
    route: Schema.String,
    menuOpen: Schema.Boolean,
    lastMenuAction: Schema.NullOr(Schema.String),
    lastContextAction: Schema.NullOr(Schema.String)
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    tipOpen: true,
    openSections: ["markers"],
    activeTab: "overview",
    route: "/dashboard",
    menuOpen: false,
    lastMenuAction: null,
    lastContextAction: null
  }),
  update: {
    SetCollapsible: ($, { open }) =>
      $.evolve({ tipOpen: open }).emit(
        StoryEvents.Action({ component: "Collapsible", event: "OpenChanged", detail: `open=${open}` })
      ),
    SetAccordion: ($, { open }) =>
      $.evolve({ openSections: open }).emit(
        StoryEvents.Action({
          component: "Accordion",
          event: "Changed",
          detail: `[${open.join(", ")}]`
        })
      ),
    SetTab: ($, { value }) =>
      $.evolve({ activeTab: value }).emit(
        StoryEvents.Action({ component: "Tabs", event: "Changed", detail: `tab=${value}` })
      ),
    Navigated: ($, { to }) =>
      $.evolve({ route: to }).emit(
        StoryEvents.Action({ component: "NavigationLinks", event: "Navigated", detail: to })
      ),
    NavMenuChanged: ($, { section }) =>
      $.emit(
        StoryEvents.Action({
          component: "NavigationMenu",
          event: "Changed",
          detail: section ?? "closed"
        })
      ),
    MenubarChanged: ($, { menu }) =>
      $.emit(
        StoryEvents.Action({
          component: "Menubar",
          event: "Changed",
          detail: menu ?? "closed"
        })
      ),
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    MenuAction: ($, { id }) =>
      $.evolve({ lastMenuAction: id, menuOpen: false }).emit(
        StoryEvents.Action({ component: "Menu", event: "Activated", detail: id })
      ),
    ContextAction: ($, { id }) =>
      $.evolve({ lastContextAction: id }).emit(
        StoryEvents.Action({ component: "ContextMenu", event: "Activated", detail: id })
      )
  },
  view: (h, m) => {
    const p = h.props
    return h.col(
      h.heading.face("font-lock-keyword-face").children("1. Collapsible & Org-Style Accordion"),
      Collapsible(h, {
        props: { open: m.tipOpen, disabled: p.disabled },
        onEmit: { Toggled: ({ open }) => Msg.SetCollapsible({ open }) },
        view: (c) =>
          h.col(
            c
              .trigger(h.row.face("bold"))
              .children(c.open ? "▾ " : "▸ ", "Quick Tip (press TAB or RET)"),
            c.panel(
              h.box.indent(2).children(
                h.row.face("shadow").children("Collapsible uses Effect UI's View.wrapPart so closed panels emit zero nodes.")
              )
            )
          )
      }),
      Accordion(h, {
        props: { value: m.openSections, multiple: true, disabled: p.disabled },
        onEmit: { Toggled: ({ value }) => Msg.SetAccordion({ open: value }) },
        view: (acc) =>
          acc.root(h.col).children(
            ACCORDION_ITEMS.map((item) =>
              AccordionItem(h, {
                key: item.id,
                props: { value: item.id },
                view: (it) =>
                  h.col(
                    it
                      .trigger(h.row.face("font-lock-function-name-face"))
                      .children(it.open ? "▾ " : "▸ ", item.title),
                    it.panel(h.box.indent(2).children(h.row(item.body)))
                  )
              })
            )
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("2. Tabs, NavigationLinks & NavigationMenu"),
      Tabs(h, {
        props: {
          value: m.activeTab,
          values: ["overview", "architecture", "shortcuts"]
        },
        onEmit: { Changed: ({ value }) => Msg.SetTab({ value }) },
        view: (t) =>
          t.root(h.col).children(
            t.list(h.row).children(
              Tab(h, {
                key: "overview",
                props: { value: "overview", disabled: p.disabled },
                view: (tb) =>
                  tb.trigger(h.button.face(tb.selected ? "highlight" : "button")).children("[Overview]")
              }),
              " ",
              Tab(h, {
                key: "architecture",
                props: { value: "architecture", disabled: p.disabled },
                view: (tb) =>
                  tb.trigger(h.button.face(tb.selected ? "highlight" : "button")).children("[Architecture]")
              }),
              " ",
              Tab(h, {
                key: "shortcuts",
                props: { value: "shortcuts", disabled: p.disabled },
                view: (tb) =>
                  tb.trigger(h.button.face(tb.selected ? "highlight" : "button")).children("[Shortcuts]")
              })
            ),
            TabPanel(h, {
              key: "p-overview",
              props: { value: "overview" },
              view: (tp) =>
                tp.panel(
                  h.box.indent(2).children(
                    h.row("Overview tab content — switch with RET or f/b on the tab list.")
                  )
                ) ?? h.text("")
            }),
            TabPanel(h, {
              key: "p-arch",
              props: { value: "architecture" },
              view: (tp) =>
                tp.panel(
                  h.box.indent(2).children(
                    h.row("Node/Bun Effect UI fiber <-> NDJSON stdio/socket <-> Emacs DOM.")
                  )
                ) ?? h.text("")
            }),
            TabPanel(h, {
              key: "p-keys",
              props: { value: "shortcuts" },
              view: (tp) =>
                tp.panel(
                  h.box.indent(2).children(
                    h.row("TAB/S-TAB cycles controls; s jumps stories; v toggles source.")
                  )
                ) ?? h.text("")
            })
          )
      }),
      NavigationLinks(h, {
        props: { current: m.route },
        onEmit: { Navigated: ({ to }) => Msg.Navigated({ to }) },
        view: (nav) =>
          nav.root(h.row).children(
            "Route: ",
            ...(["/dashboard", "/inbox", "/settings"] as const).map((r, i) => {
              const link = nav.link(r)
              return h.span.key(r).children(
                i > 0 ? "  " : "",
                link
                  .el(h.button.face(link.active ? "highlight" : "link"))
                  .children(link.active ? `[${r}]` : r)
              )
            })
          )
      }),
      NavigationMenu(h, {
        props: { sections: ["Guides", "API", "Examples"] },
        onEmit: { SectionChanged: ({ section }) => Msg.NavMenuChanged({ section }) },
        view: (nm) =>
          nm.root(h.col).children(
            h.row(
              "NavMenu: ",
              nm.trigger("Guides")(h.button).children(nm.activeSection === "Guides" ? "[Guides ▴]" : "[Guides ▾]"),
              " ",
              nm.trigger("API")(h.button).children(nm.activeSection === "API" ? "[API ▴]" : "[API ▾]"),
              " ",
              nm.trigger("Examples")(h.button).children(nm.activeSection === "Examples" ? "[Examples ▴]" : "[Examples ▾]")
            ),
            nm.content("Guides")(h.box.indent(2).children(h.row("Guides: Quickstart · Editing Paradigms · Daemon Mode"))),
            nm.content("API")(h.box.indent(2).children(h.row("API: Emacs.component · EmacsCommand · EmacsSubscription"))),
            nm.content("Examples")(h.box.indent(2).children(h.row("Examples: Counter · Tasks Dashboard · Daemon Demo · Studio")))
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("3. Menubar, Inline Menu & ContextMenu (C-c . / mouse-3)"),
      Menubar(h, {
        props: { menus: ["File", "Edit", "Buffers"] },
        onEmit: { ActiveMenuChanged: ({ menu }) => Msg.MenubarChanged({ menu }) },
        view: (mb) =>
          mb.root(h.row).children(
            "Menubar: ",
            mb.trigger("File")(h.button.face(mb.activeMenu === "File" ? "highlight" : "button")).children(" File "),
            " ",
            mb.trigger("Edit")(h.button.face(mb.activeMenu === "Edit" ? "highlight" : "button")).children(" Edit "),
            " ",
            mb.trigger("Buffers")(h.button.face(mb.activeMenu === "Buffers" ? "highlight" : "button")).children(" Buffers "),
            "  ",
            h.span.face("shadow").children(mb.activeMenu ? `(open: ${mb.activeMenu}, C-g closes)` : "(RET to activate)")
          )
      }),
      Menu(h, {
        props: { open: m.menuOpen, items: [...MENU_ITEMS], mode: "inline" },
        onEmit: {
          OpenChanged: ({ open }) => Msg.SetMenuOpen({ open }),
          Activated: ({ id }) => Msg.MenuAction({ id })
        },
        view: (menu) =>
          h.col(
            h.row(
              menu.trigger(h.button.disabled(p.disabled)).children(menu.open ? "[Actions Menu ▴]" : "[Actions Menu ▾]"),
              "  ",
              h.span.face("shadow").children(
                m.lastMenuAction ? `Last menu action: ${m.lastMenuAction}` : "(RET to open inline menu)"
              )
            ),
            menu.panel(
              h.box.indent(2).children(
                MENU_ITEMS.map((item) => {
                  const it = menu.item(item)
                  return it
                    .button(
                      h.row.key(item.id).face(it.highlighted ? "highlight" : undefined)
                    )
                    .children(it.highlighted ? "▸ " : "  ", item.label)
                })
              )
            )
          )
      }),
      ContextMenu(h, {
        props: {
          items: [...CONTEXT_ACTIONS],
          prompt: "Context Action: "
        },
        onEmit: { Activated: ({ id }) => Msg.ContextAction({ id }) },
        view: (ctx) =>
          ctx
            .target(h.row.face("secondary-selection"))
            .children(
              " [Context Target] Move point here and press C-c . (or right-click mouse-3)  ",
              h.span.face("shadow").children(
                m.lastContextAction ? `Last: ${m.lastContextAction}` : ""
              )
            )
      })
    )
  }
})
