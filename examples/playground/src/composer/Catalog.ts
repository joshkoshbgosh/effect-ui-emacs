import * as E from "@effect/ui-emacs/Emacs"
import * as S from "effect/Schema"
import { asciiKinds } from "./Ascii.ts"

// The palette mirrors the library's own exports. Kit components are listed under
// the same names users import from `@effect/ui-emacs/kit`; native elements use
// the exact `h.<tag>` spelling so searches match code they can paste.
export const kitKinds = [
  "Accordion", "AccordionItem", "AlertDialog", "Autocomplete", "Avatar", "Button",
  "Calendar", "Checkbox", "CheckboxGroup", "CheckboxGroupItem", "Collapsible", "Combobox",
  "ConfirmDialog", "ContextMenu", "DateField", "DatePicker", "Dialog", "DirectionProvider",
  "Drawer", "Field", "Fieldset", "FileDrop", "Form", "Input", "Menu", "Menubar", "Meter",
  "NavigationLinks", "NavigationMenu", "NumberField", "OTPField", "Popover", "PreviewCard",
  "Progress", "Radio", "RadioGroup", "RangeCalendar", "ScrollArea", "Select", "Separator",
  "Slider", "SortableList", "Switch", "Tab", "TabPanel", "Tabs", "Toaster", "Toggle",
  "ToggleGroup", "ToggleGroupItem", "Toolbar", "Tooltip", "VirtualList"
] as const
export type Kit = typeof kitKinds[number]
const kits = new Set<string>(kitKinds)
export const isKit = (kind: string): kind is Kit => kits.has(kind)
const nativeTags = [...E.surfaceTags, ...E.layoutTags, ...E.textParentTags, ...E.voidTags] as const
export type NativeTag = typeof nativeTags[number]
export const isNativeTag = (kind: string): kind is NativeTag =>
  (nativeTags as readonly string[]).includes(kind)
export const Kind = S.Literals([...nativeTags, ...kitKinds, ...asciiKinds])
// The union of every component name the picker offers.
export type Kind = typeof Kind.Type

export interface Entry {
  readonly kind: typeof Kind.Type
  readonly kit?: Kit | undefined
  readonly tag?: NativeTag | undefined
  readonly ascii?: typeof asciiKinds[number] | undefined
}

// `loading` is accepted as a spelling of the spinner. The completion surface
// shows the choice name and a docstring, like M-x: `name    description`.
export const asciiAliases: Readonly<Record<string, typeof asciiKinds[number]>> = {
  loading: "AsciiSpinner",
  progress: "AsciiScanner"
}

const nativeSummary: Readonly<Record<NativeTag, string>> = {
  buffer: "render inside a named buffer",
  headerLine: "preview the window header line",
  modeLine: "preview the mode line",
  tabLine: "preview the tab line",
  childFrame: "preview a child frame",
  sideWindow: "preview a side window",
  section: "group a block of content",
  box: "wrap content in a block container",
  col: "stack children vertically",
  row: "line children up horizontally",
  table: "tabular container",
  tableRow: "one row of a table",
  tableCell: "one cell of a table row",
  list: "bullet or ordered list",
  listItem: "one entry in a list",
  text: "plain paragraph text",
  heading: "section title",
  span: "inline text run",
  b: "bold inline text",
  i: "italic inline text",
  u: "underlined inline text",
  badge: "short status label",
  link: "follow a URL or location",
  button: "pressable inline action",
  input: "single-line editable text field",
  textarea: "multi-line editable text field",
  spacer: "flexible gap between siblings",
  separator: "rule between sections",
  icon: "icon slot filled by the host",
  image: "bitmap image slot",
  svg: "vector graphic slot",
  code: "source block with a language",
  diff: "patch or diff block",
  br: "forced line break"
}

const kitSummary: Readonly<Record<Kit, string>> = {
  Accordion: "expandable sections, one or many open",
  AccordionItem: "one disclosure section inside an Accordion",
  AlertDialog: "confirm or cancel a consequential action",
  Autocomplete: "suggestions while typing",
  Avatar: "initials from a name",
  Button: "pressable action",
  Calendar: "choose a single day",
  Checkbox: "check or uncheck one option",
  CheckboxGroup: "choose any number of options",
  CheckboxGroupItem: "one check inside a CheckboxGroup",
  Collapsible: "show or hide a single panel",
  Combobox: "filter a list and choose one option",
  ConfirmDialog: "native yes-or-no prompt",
  ContextMenu: "actions at point via a chord",
  DateField: "edit year, month and day separately",
  DatePicker: "open a calendar to choose a date",
  Dialog: "dismissible panel over the content",
  DirectionProvider: "text direction context for children",
  Drawer: "reveal a side panel",
  Field: "label, control and error message",
  Fieldset: "group related fields with a legend",
  FileDrop: "choose a file from the minibuffer",
  Form: "submit fields and show per-field errors",
  Input: "editable text field",
  Menu: "command list with ids",
  Menubar: "several menu triggers in a row",
  Meter: "bounded measurement with low/high regions",
  NavigationLinks: "switch the current destination",
  NavigationMenu: "expand navigation sections",
  NumberField: "increment, decrement or type a number",
  OTPField: "segmented verification code",
  Popover: "anchored disclosure panel",
  PreviewCard: "reveal details after a delay",
  Progress: "linear completion bar",
  Radio: "one choice inside a RadioGroup",
  RadioGroup: "mutually exclusive choices",
  RangeCalendar: "choose a start and end date",
  ScrollArea: "scroll a viewport of lines",
  Select: "choose one option from a list",
  Separator: "horizontal or vertical divider",
  Slider: "adjust a numeric value by steps",
  SortableList: "reorder string items",
  Switch: "on or off toggle",
  Tab: "one selector inside a Tabs list",
  TabPanel: "content for one tab value",
  Tabs: "switch between panels",
  Toaster: "transient toast notifications",
  Toggle: "pressed or released action",
  ToggleGroup: "grouped toggles, one or many on",
  ToggleGroupItem: "one toggle inside a ToggleGroup",
  Toolbar: "keyboard-navigable action row",
  Tooltip: "hint shown at point",
  VirtualList: "render only the visible window of items"
}

const asciiSummary: Readonly<Record<typeof asciiKinds[number], string>> = {
  AsciiSpinner: "animated | / - \\ activity indicator",
  AsciiScanner: "animated [  =  ] scanning bar",
  AsciiWave: "animated traveling __/-\\___ wave"
}

export const nativeEntries: ReadonlyArray<Entry> = nativeTags.map(tag => ({ kind: tag, tag }))
export const kitEntries: ReadonlyArray<Entry> = kitKinds.map(kit => ({ kind: kit, kit }))
export const asciiEntries: ReadonlyArray<Entry> = asciiKinds.map(ascii => ({ kind: ascii, ascii }))
export const entries: ReadonlyArray<Entry> = [...nativeEntries, ...kitEntries, ...asciiEntries]

export const summary = (entry: Entry): string => entry.kit ? kitSummary[entry.kit]
  : entry.tag ? nativeSummary[entry.tag] : asciiSummary[entry.ascii!]

// Candidates are unique strings so `completing-read` can echo the choice back.
export const candidate = (entry: Entry): string => entry.tag ? `h.${entry.tag}` : entry.kind

const byCandidate = new Map(entries.map(entry => [candidate(entry), entry]))
// Exact names (including aliases) win over docstring suffixes.
const byName = new Map<string, Entry>(entries.map(entry => [entry.kind as string, entry]))
for (const [alias, ascii] of Object.entries(asciiAliases)) byName.set(alias, { kind: ascii, ascii })

export function findEntry(choice: string): Entry | undefined {
  return byCandidate.get(choice) ?? byName.get(choice.trim())
}

// Every native tag names a design detail or slot. Ask for it before adding.
export type Question =
  | { readonly kind: "text", readonly prompt: string, readonly notes: string, readonly initial?: string }
  | { readonly kind: "choice", readonly prompt: string, readonly notes: string,
      readonly options: ReadonlyArray<string>, readonly requireMatch?: boolean }
  | { readonly kind: "confirm", readonly prompt: string, readonly notes: string }



// Every question a pick can ask. The label is not here: the composer asks it
// last, once the component's own shape is known.
export interface FlowStep {
  readonly key: string
  readonly question: Question
}

const ask = (key: string, prompt: string, notes: string, initial?: string): FlowStep =>
  ({ key, question: { kind: "text", prompt, notes, ...(initial ? { initial } : {}) } })
const pick = (key: string, prompt: string, notes: string, options: ReadonlyArray<string>): FlowStep =>
  ({ key, question: { kind: "choice", prompt, notes, options } })
const open = (key: string = "state"): FlowStep =>
  pick(key, "Initially open? ", "Whether it starts shown", ["Closed", "Open"])

const LANGUAGE = ["elisp", "typescript", "javascript", "json", "org", "shell", "sql", "python"]

// Follow-up questions for one kind, in the order a person answers them. The
// label is appended by the composer; anything not asked uses documented defaults.
export function flow(entry: Entry): ReadonlyArray<FlowStep> {
  if (entry.ascii === "AsciiSpinner") return [pick("motion", "Motion: ", "Start running or frozen", ["Animate", "Start paused"])]
  if (entry.ascii) return []
  if (entry.kit) return kitFlow(entry.kit)
  return nativeFlow(entry.tag!)
}

function kitFlow(kit: Kit): ReadonlyArray<FlowStep> {
  switch (kit) {
    case "Progress": case "Meter": return [
      ask("summary", "What does this measure? ", "Shown beside the bar", "50%"),
      ask("value", "Value: ", "Start at this number (0–100)", "50")]
    case "Slider": case "NumberField": return [ask("value", "Value: ", "Start at this number", "50")]
    case "Checkbox": case "Switch": case "Toggle": return [
      pick("state", "Initial state: ", "What the control shows before interaction", ["Off", "On"])]
    case "Radio": case "RadioGroup": case "Menu": case "Menubar": case "ContextMenu":
    case "Select": case "Combobox": case "Autocomplete": case "CheckboxGroup": case "CheckboxGroupItem":
    case "ToggleGroup": case "ToggleGroupItem": case "NavigationLinks": case "NavigationMenu": case "Toolbar":
      return [ask("options", "Option names (comma-separated): ", "List the choices in display order, independently of the component label")]
    case "Tabs": case "Tab": case "TabPanel": return [
      ask("title", "Tab title: ", "Text on the tab selector"),
      ask("body", "Panel text (optional): ", "Shown when this tab is selected; blank leaves the panel empty")]
    case "Accordion": case "AccordionItem": case "Collapsible": case "Dialog": case "Popover":
      return [ask("body", "Panel text (optional): ", "Text revealed by the trigger"), open()]
    case "AlertDialog": return [open()]
    case "Drawer": return [
      pick("side", "Side: ", "Which edge the drawer slides from", ["right", "left", "top", "bottom"]), open()]
    case "DatePicker": case "DateField": return [ask("date", "Initial date: ", "YYYY-MM-DD, blank for none", "2026-01-01")]
    case "RangeCalendar": return [
      ask("date", "Start date: ", "YYYY-MM-DD, blank for none", "2026-01-01"),
      ask("end", "End date: ", "YYYY-MM-DD, blank for an open range")]
    case "OTPField": return [ask("count", "Code length: ", "How many segments", "6")]
    case "DirectionProvider": return [pick("direction", "Direction: ", "Text direction for children", ["ltr", "rtl"])]
    case "SortableList": case "ScrollArea": case "VirtualList": return [
      ask("count", "Item count: ", "How many placeholder rows to render", "20")]
    default: return []
  }
}

function nativeFlow(tag: NativeTag): ReadonlyArray<FlowStep> {
  switch (tag) {
    case "button": return [pick("summary", "What should pressing it do? ", "Design intent, not executable behavior",
      ["Trigger an action", "Toggle something", "Open a menu or dialog", "Submit a form", "Navigate"])]
    case "link": return [ask("where", "Intended destination: ", "Design note; preview does not navigate")]
    case "input": case "textarea": return [ask("initialText", "Initial text: ", "Editable starting value")]
    case "list": return [pick("listStyle", "List style: ", "How items are marked", ["Bulleted", "Numbered", "Checkboxes"])]
    case "table": return [ask("headers", "Headers: ", "Comma-separated column names", "Name, Value")]
    case "icon": return [ask("symbol", "Symbol: ", "Character or icon name shown in this slot", "★")]
    case "code": return [
      pick("language", "Language: ", "Which mode or highlighter to use", LANGUAGE),
      ask("source", "Explicit code: ", "Text for the source block (blank for a placeholder)")]
    case "diff": return [ask("source", "Diff text: ", "Text shown in the diff block")]
    case "buffer": return [ask("buffer", "Buffer name: ", "Name shown in the mode line", "*scratch*")]
    case "headerLine": case "tabLine": case "modeLine": return [ask("surfaceText", "Surface text: ", "What the line should show")]
    case "childFrame": case "sideWindow": return [ask("windowTitle", "Window title: ", "Title or purpose of this surface")]
    default: return []
  }
}
