import * as UiSchema from "@effect/ui/UiSchema"
import * as Schema from "effect/Schema"

/**
 * Global Storybook-style knobs passed down into every playground story.
 */
export const StoryProps = Schema.Struct({
  disabled: Schema.Boolean,
  compact: Schema.Boolean
})
export type StoryProps = typeof StoryProps.Type

/**
 * Shared events emitted by every story up to the Playground Studio's
 * live Actions / Event Log panel.
 */
export const StoryEvents = UiSchema.TaggedEnum({
  Action: {
    component: Schema.String,
    event: Schema.String,
    detail: Schema.String
  }
})
export type StoryEvents = typeof StoryEvents.Type

export const StoryId = Schema.Literals([
  "primitives",
  "controls",
  "forms",
  "selection",
  "disclosure",
  "overlays",
  "lists-dates",
  "emacs-native",
  "composed"
])
export type StoryId = typeof StoryId.Type

export interface StoryMeta {
  readonly id: StoryId
  readonly category: string
  readonly title: string
  readonly shortLabel: string
  readonly summary: string
  readonly sourceFile: string
  readonly keyHints: string
  readonly snippet: string
}

export const STORY_CATALOG: ReadonlyArray<StoryMeta> = [
  {
    id: "primitives",
    category: "Core",
    title: "Primitives, Layout & Font-Lock",
    shortLabel: "Primitives",
    summary:
      "Core Emacs buffer elements (heading, box, badge, spacer, code, diff) plus Avatar, Progress, Meter, Separator, and DirectionProvider.",
    sourceFile: "examples/playground/src/stories/PrimitivesStory.ts",
    keyHints: "TAB: next control | RET: press buttons",
    snippet: `h.col(
  h.row(Avatar(h, { name: "Grace Hopper" }), " ", h.badge("LIVE"), h.spacer("right"), "v0.1"),
  Separator(h),
  Progress(h, { value: 68, width: 20, label: "Build" }),
  Meter(h, { value: 82, low: 30, high: 70, optimum: 90, label: "Health" }),
  h.code.language("elisp").source("(defun hello () (message \\"Hi!\\"))")
)`
  },
  {
    id: "controls",
    category: "Controls",
    title: "Buttons, Toggles, Radios & Sliders",
    shortLabel: "Controls",
    summary:
      "Interactive Button, Checkbox, CheckboxGroup (indeterminate select-all), Switch, Toggle, ToggleGroup, Toolbar, RadioGroup, Slider, and NumberField.",
    sourceFile: "examples/playground/src/stories/ControlsStory.ts",
    keyHints: "RET/SPC: toggle | On Slider: +/-/f/b/M-</M-> | On RadioGroup: n/p",
    snippet: `Slider(h, {
  props: { value: m.level, min: 0, max: 100, step: 5, disabled: p.disabled },
  onEmit: { Changed: ({ value }) => Msg.SetLevel({ value }) },
  view: (sl) => sl.control(h.row).children("Level: ", sl.track, " ", String(sl.value), "%")
})`
  },
  {
    id: "forms",
    category: "Forms",
    title: "Inline Inputs, Forms, OTP & FileDrop",
    shortLabel: "Forms",
    summary:
      "Type directly inside inline Emacs buffer fields with Field validation, Fieldset, Form (C-c C-c submit), OTPField slots, and native FileDrop (read-file-name).",
    sourceFile: "examples/playground/src/stories/FormsStory.ts",
    keyHints: "TAB: move between fields | Type inside inputs | C-c C-c: submit Form",
    snippet: `Form(h, {
  props: { errors, disabled: p.disabled },
  onEmit: { Submitted: () => Msg.Submitted() },
  view: (form) => form.root(h.col).children(
    Field(h, {
      props: { name: "name", error: errors.name ?? null },
      view: (f) => f.root(h.row).children("Name: ", f.control(Input(h, { value: m.name, onValueChange })))
    }),
    form.submit(h.button).children("[Submit (C-c C-c)]")
  )
})`
  },
  {
    id: "selection",
    category: "Selection",
    title: "Select (Minibuffer & Inline), Combobox & Autocomplete",
    shortLabel: "Selection",
    summary:
      "Compare native Emacs completing-read Select against inline keyboard Select, plus live-filtering Combobox and Autocomplete.",
    sourceFile: "examples/playground/src/stories/SelectionStory.ts",
    keyHints: "RET: open Select | On inline list: n/p/RET/C-g | Type in Combobox/Autocomplete",
    snippet: `Select(h, {
  props: { value: m.env, options: ENVS, mode: "minibuffer", prompt: "Target: " },
  onEmit: { Changed: ({ value }) => Msg.PickedEnv({ value }) },
  view: (sel) => sel.trigger(h.button).children("Env: ", sel.selectedLabel ?? "None")
})`
  },
  {
    id: "disclosure",
    category: "Navigation",
    title: "Accordion, Collapsible, Tabs & Menus",
    shortLabel: "Navigation",
    summary:
      "Org-style Collapsible & Accordion panels, Tabs, NavigationLinks, NavigationMenu, Menubar, inline Menu, and ContextMenu (C-c . / mouse-3).",
    sourceFile: "examples/playground/src/stories/DisclosureNavStory.ts",
    keyHints: "TAB/RET: toggle sections | On ContextMenu target: C-c . or mouse-3",
    snippet: `Accordion(h, {
  props: { open: m.openIds, multiple: true },
  onEmit: { Changed: ({ open }) => Msg.SetOpen({ open }) },
  view: (acc) => acc.root(h.col).children(
    AccordionItem(h, {
      key: "intro",
      props: { id: "intro" },
      view: (it) => h.col(
        it.trigger(h.row).children(it.open ? "▾ " : "▸ ", "Architecture"),
        it.panel(h.box.indent(2)).children("Pure Effect UI tree -> Emacs markers.")
      )
    })
  )
})`
  },
  {
    id: "overlays",
    category: "Overlays",
    title: "Dialog, AlertDialog, Popover, Tooltip, Drawer & Toaster",
    shortLabel: "Overlays",
    summary:
      "Modal Dialog & AlertDialog confirmations, Popover, point-enter Tooltip & PreviewCard, Drawer inspector, and Toaster (echo area + inline banners).",
    sourceFile: "examples/playground/src/stories/OverlaysStory.ts",
    keyHints: "RET: open overlays | C-g/q: dismiss | Move point onto Tooltip/PreviewCard",
    snippet: `AlertDialog(h, {
  props: { open: m.confirmOpen },
  onEmit: { Confirmed: () => Msg.Confirmed(), Cancelled: () => Msg.Cancelled() },
  view: (ad) => h.col(
    ad.trigger(h.button).children("[Delete Cache]"),
    ad.panel(h.box.indent(2)).children(
      h.row("Confirm destructive action?"),
      h.row(ad.confirm(h.button).children("[Confirm]"), " ", ad.cancel(h.button).children("[Cancel]"))
    )
  )
})`
  },
  {
    id: "lists-dates",
    category: "Data & Dates",
    title: "SortableList, ScrollArea, VirtualList & Calendars",
    shortLabel: "Lists & Dates",
    summary:
      "Org-style M-<up>/M-<down> SortableList, C-v/M-v ScrollArea, 500-item VirtualList, and Org-calendar Calendar / RangeCalendar / DateField / DatePicker.",
    sourceFile: "examples/playground/src/stories/ListsDatesStory.ts",
    keyHints: "SortableList: M-<up>/M-<down> | Calendar: f/b/n/p/</>/RET | ScrollArea: C-v/M-v",
    snippet: `Calendar(h, {
  props: { value: m.date },
  onEmit: { Selected: ({ date }) => Msg.PickedDate({ date }) },
  view: (cal) => cal.grid(h.col).children(
    h.row(cal.prevMonth(h.button).children("<"), " ", cal.monthLabel, " ", cal.nextMonth(h.button).children(">")),
    cal.weeks.map((w, i) => h.row.key(String(i)).children(w.map((d) => cal.day(d).cell(h.button).children(d.label))))
  )
})`
  },
  {
    id: "emacs-native",
    category: "Emacs",
    title: "Native Minibuffer Prompts & Dedicated Edit Buffer",
    shortLabel: "Emacs RPC",
    summary:
      "Try all native EmacsCommand RPCs: readString, completingRead, completingReadMultiple, yOrNP, readFileName, and full major-mode editBuffer (C-c C-c / C-c C-k).",
    sourceFile: "examples/playground/src/stories/EmacsNativeStory.ts",
    keyHints: "RET on any button | C-g cancels any prompt cleanly into Option.none()",
    snippet: `$.run(
  EmacsCommand.editBuffer(
    { content: $.model.notes, mode: "org-mode", title: "*Edit Notes*" },
    (notes) => Msg.SavedNotes({ notes })
  )
)`
  },
  {
    id: "composed",
    category: "Composed",
    title: "Release Workbench (Composed Mini-App)",
    shortLabel: "Composed App",
    summary:
      "End-to-end composition combining Form, Select, Slider, Switch, DatePicker, Progress, AlertDialog, and Toaster into a cohesive Emacs workflow.",
    sourceFile: "examples/playground/src/stories/ComposedAppStory.ts",
    keyHints: "Configure release knobs, then press [Deploy Release] or C-c C-c",
    snippet: `// Compose headless kit components with zero glue boilerplate:
// Select (env) + Slider (canary %) + Switch (dryRun) + DatePicker
// + AlertDialog (prod gate) + Progress + Toaster`
  }
]
