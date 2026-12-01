import * as E from "@effect/ui-emacs/Emacs"
import * as K from "@effect/ui-emacs/kit"
import { Layout as L, Theme } from "@effect/ui-emacs/tui"
import * as U from "@effect/ui/UiSchema"
import * as S from "effect/Schema"
import { kitKinds, type Kit } from "./Catalog.ts"
import { Controls, panels } from "./Sketch.ts"

const PaletteSchema = S.Record(S.String, S.NullOr(S.String))

const Changes = U.TaggedEnum({ Changed: { patch: Controls } })
export const Specimen = E.component({ name: "ComposerSpecimen", model: S.Null,
  props: S.Struct({
    kind: S.Literals(kitKinds),
    label: S.String,
    controls: Controls,
    prefix: S.optionalKey(S.String),
    maxWidth: S.optionalKey(S.Number),
    palette: S.optionalKey(S.NullOr(PaletteSchema))
  }),
  message: Changes, events: Changes
}).make({ init: () => null, update: { Changed: ($, e) => $.emit(e) },
  view: h => kitView(
    h,
    h.props.kind,
    h.props.label,
    h.props.controls,
    patch => Changes.Changed({ patch }),
    {
      prefix: h.props.prefix ?? "",
      maxWidth: h.props.maxWidth ?? 96,
      palette: (h.props.palette ?? null) as Parameters<typeof Theme.fromPalette>[0]
    }
  ) })

const ToastEvent = U.TaggedEnum({ Show: {} })
const ToastTrigger = E.component({ name: "ComposerToastTrigger", model: S.Null,
  props: S.Struct({ label: S.String }), message: ToastEvent, reads: { notifications: K.Toaster }
}).make({ init: () => null, update: { Show: $ => $.send(K.Toaster, K.ToastMessage.Show({ id: "preview", text: $.props.label })) },
  view: h => h.button.on("press", ToastEvent.Show()).children("[Show toast]") })

export interface KitViewOptions {
  readonly prefix?: string
  readonly maxWidth?: number
  readonly palette?: Parameters<typeof Theme.fromPalette>[0]
}

// Every recipe mounts the library component. Parent-dependent parts are inserted
// with their provider. Controlled values go back into the sketch, not a demo singleton.
export function kitView<M>(
  h: E.H<M>,
  kind: Kit,
  label: string,
  s: Controls,
  set: (patch: Controls) => M,
  viewOpts: KitViewOptions = {}
) {
  const theme = Theme.fromPalette(viewOpts.palette ?? null)
  const prefix = viewOpts.prefix ?? ""
  const maxWidth = Math.max(40, viewOpts.maxWidth ?? 96)
  const flag = s.flag ?? false, text = s.text ?? "", num = s.number ?? 50, choices = s.choices ?? []
  const names = [...new Set(s.answers?.options !== undefined ? s.answers.options.split(",").map(v => v.trim()).filter(Boolean) :
    kind.startsWith("Accordion") && s.answers?.body !== undefined ? [label] :
    [label, s.answers?.other || (label === "Option 2" ? "Option 1" : "Option 2")])]
  const body = s.answers?.body || ""
  const count = (fallback: number) => Math.max(1, Math.min(500, Math.floor(s.number ?? fallback)))
  const opts = names.map(value => ({ value, label: value }))
  const actions = names.map(id => ({ id, label: id }))
  const string = ({ value }: { value: string }) => set({ text: value })
  const multiple = ({ value }: { value: readonly string[] }) => set({ choices: value })
  const open = ({ open }: { open: boolean }) => set({ flag: open })
  const field = () => K.Input(h, { value: text, placeholder: label, onValueChange: value => set({ text: value }) })
  const pillFace: E.FaceAttrs = { ...theme.faces.pill, underline: false }
  const activeFace: E.FaceAttrs = { ...theme.faces.pillAccent, underline: false }
  const btn = h.span.face(pillFace)
  const rail = () => prefix ? h.span.face(theme.faces.border).children(prefix) : null
  const tintLine = (line: string) => {
    const trimmed = line.trimStart()
    if (/^(RED\b|\[!\])/.test(trimmed)) {
      const m = line.match(/^(\s*(?:RED\s+)?\[!\]|\s*RED\b)(.*)$/)
      if (m) {
        return [
          h.span.face({ foreground: theme.danger, weight: "bold" }).children(m[1]!),
          h.span.face({ foreground: theme.fg }).children(m[2]!)
        ]
      }
    }
    if (/^(YEL\b|\[~\])/.test(trimmed)) {
      const m = line.match(/^(\s*(?:YEL\s+)?\[~\]|\s*YEL\b)(.*)$/)
      if (m) {
        return [
          h.span.face({ foreground: theme.warning, weight: "bold" }).children(m[1]!),
          h.span.face({ foreground: theme.fg }).children(m[2]!)
        ]
      }
    }
    if (/^(GRN\b|\[x\]|✓)/.test(trimmed)) {
      const m = line.match(/^(\s*(?:GRN\s+)?\[x\]|\s*GRN\b|\s*✓)(.*)$/)
      if (m) {
        return [
          h.span.face({ foreground: theme.success, weight: "bold" }).children(m[1]!),
          h.span.face({ foreground: theme.fg }).children(m[2]!)
        ]
      }
    }
    return [h.span.face({ foreground: theme.fg }).children(line)]
  }
  const bodyRows = (raw: string, indent = "  ") => {
    if (!raw) return []
    const wrapW = Math.max(24, maxWidth - prefix.length - indent.length)
    const lines = raw.split("\n").flatMap(line => line.trim() ? L.wrapText(line, wrapW) : [""])
    return lines.map((line, idx) =>
      h.row.key(`body-${idx}`).children(
        rail(),
        indent,
        ...tintLine(line)
      )
    )
  }
  const stackOptions = names.reduce((acc, n) => acc + n.length + 5, 0) > Math.max(36, maxWidth - prefix.length - 16)
  const calendar = () => K.Calendar(h, { props: { value: text || null },
    onEmit: { Selected: ({ date }) => set({ text: date }) },
    view: c => c.grid(h.col).children(h.row(c.prevMonth(btn).children("‹"), " ", c.monthLabel, " ", c.nextMonth(btn).children("›")),
      c.weeks.map((week, i) => h.row.key(String(i)).children(week.map(d => {
        const day = c.day(d)
        return day.button(h.span.key(d.iso).face(day.selected ? activeFace : d.inCurrentMonth ? pillFace : theme.faces.subtle)).children(` ${day.label}`)
      })))) })
  switch (kind) {
    case "Avatar": return K.Avatar(h, { name: label })
    case "Button": return K.Button(h, { onPress: set({ number: (s.number ?? 0) + 1 }) }).children(`[${label}]`, s.number ? ` ×${s.number}` : "")
    case "Separator": return K.Separator(h)
    case "Progress": return K.Progress(h, { value: num, label: text || label })
    case "Meter": return K.Meter(h, { value: num, label: text || label })
    case "Input": return field()
    case "Checkbox": return K.Checkbox(h, { checked: flag, label, onToggle: set({ flag: !flag }) })
    case "Switch": return K.Switch(h, { props: { checked: flag }, onEmit: { Changed: ({ checked }) => set({ flag: checked }) },
      view: c => c.root(btn).children(c.glyph, " ", label) })
    case "Toggle": return K.Toggle(h, { props: { pressed: flag }, onEmit: { PressedChanged: ({ pressed }) => set({ flag: pressed }) },
      view: c => c.button(h.span.face(c.pressed ? activeFace : pillFace)).children(` ${label} `) })
    case "Radio": case "RadioGroup": return K.RadioGroup(h, { props: { value: text || names[0], values: names },
      onEmit: { Changed: string },
      view: g => stackOptions
        ? g.root(h.col).children(
            h.row.children(h.span.face({ foreground: theme.fgMuted }).children(label)),
            ...names.map(value =>
              K.Radio(h, { key: value, props: { value },
                view: r => h.row.children(
                  rail(),
                  "  ",
                  r.control(h.span.face(r.checked ? activeFace : { foreground: theme.fg, underline: false }))
                    .children(` ${r.glyph} ${value} `)
                )
              })
            )
          )
        : g.root(h.span).children(names.map((value, idx) => K.Radio(h, { key: value, props: { value },
            view: r => h.span.children(
              idx > 0 ? " " : "",
              r.control(h.span.face(r.checked ? activeFace : { foreground: theme.fg, underline: false }))
                .children(` ${r.glyph} ${value} `)
            ) }))) })
    case "CheckboxGroup": case "CheckboxGroupItem": return K.CheckboxGroup(h, { props: { value: choices, allValues: names },
      onEmit: { Changed: multiple },
      view: g => stackOptions
        ? g.root(h.col).children(
            h.row.children(h.span.face({ foreground: theme.fgMuted }).children(label)),
            ...names.map(value =>
              K.CheckboxGroupItem(h, { key: value, props: { value },
                view: r => h.row.children(
                  rail(),
                  "  ",
                  r.control(h.span.face(r.checked ? { ...theme.faces.pillSuccess, underline: false } : { foreground: theme.fg, underline: false }))
                    .children(` ${r.glyph} ${value} `)
                )
              })
            )
          )
        : g.root(h.span).children(names.map((value, idx) =>
            K.CheckboxGroupItem(h, { key: value, props: { value }, view: r => h.span.children(
              idx > 0 ? " " : "",
              r.control(h.span.face(r.checked ? { ...theme.faces.pillSuccess, underline: false } : { foreground: theme.fg, underline: false }))
                .children(` ${r.glyph} ${value} `)
            ) }))) })
    case "ToggleGroup": case "ToggleGroupItem": return K.ToggleGroup(h, { props: { value: choices, multiple: true },
      onEmit: { Changed: multiple }, view: g => g.root(h.span).children(names.map((value, idx) =>
        K.ToggleGroupItem(h, { key: value, props: { value }, view: r => h.span.children(
          idx > 0 ? " " : "",
          r.button(h.span.face(r.pressed ? activeFace : pillFace)).children(` ${value} `)
        ) }))) })
    case "Slider": return K.Slider(h, { props: { value: num }, onEmit: { Changed: ({ value }) => set({ number: value }) },
      view: c => c.control(h.span).children(`${label} ${c.track} ${num}`) })
    case "NumberField": return K.NumberField(h, { props: { value: num }, onEmit: { Changed: ({ value }) => set({ number: value ?? 0 }) },
      view: c => c.root(h.span).children(c.decrement(btn).children("− "), c.input(h.input), c.increment(btn).children(" +")) })
    case "Select": return K.Select(h, { props: { value: text || null, options: opts }, onEmit: { Changed: string },
      view: c => c.trigger(btn).children(` ${c.selectedLabel ?? label} ▾ `) })
    case "Combobox": return K.Combobox(h, { props: { value: text || null, options: opts, placeholder: label }, onEmit: { Changed: string },
      view: c => c.root(h.col).children(c.input(h.input), c.filtered.map(o => c.option(o).item(btn).children(` ${o.value} `)), text) })
    case "Autocomplete": return K.Autocomplete(h, { props: { value: text, suggestions: names, placeholder: label },
      onEmit: { ValueChanged: string, Submitted: string }, view: c => c.root(h.col).children(c.input(h.input),
        c.filtered.map((v,i) => c.suggestion(v,i).item(btn).children(` ${v} `))) })
    case "Field": return K.Field(h, { props: { name: label }, view: c => c.root(h.span).children(c.label(h.b).children(label), " ", c.control(field())) })
    case "Fieldset": return K.Fieldset(h, { props: {}, view: c => c.root(h.col).children(c.legend(h.row).children(label), field()) })
    case "Form": return K.Form(h, { props: {}, view: c => c.root(h.col).children(field(), c.submit(btn).children(`Submit (${c.submitCount})`)) })
    case "FileDrop": return K.FileDrop(h, { props: { prompt: `${label}: ` }, onEmit: { Picked: ({ path }) => set({ text: path }) },
      view: c => c.zone(btn).children(text || label) })
    case "OTPField": return K.OTPField(h, { props: { value: text, length: count(6) }, onEmit: { Changed: string, Completed: string },
      view: c => c.root(h.span).children(c.formatted, " ", c.input(h.input)) })
    case "DirectionProvider": return K.DirectionProvider(h, { props: { direction: flag ? "rtl" : "ltr" },
      view: c => c.root(btn).on("press", set({ flag: !flag })).children(`${label} · ${c.direction}`) })
    case "Accordion": case "AccordionItem": return K.Accordion(h, { props: { value: choices }, onEmit: { Toggled: multiple },
      view: g => g.root(h.col).children((kind === "Accordion" ? names : [label]).map(value => K.AccordionItem(h, { key: value, props: { value },
        view: c => h.col(
          h.row.children(c.trigger(h.span.face(pillFace)).children(` ${c.indicator} ${value} `)),
          c.panel(h.col.children(...bodyRows(body)))
        ) }))) })
    case "Collapsible": return K.Collapsible(h, { props: { open: flag }, onEmit: { Toggled: open },
      view: c => h.col(
        h.row.children(c.trigger(h.span.face(pillFace)).children(` ${c.indicator} ${label} `)),
        c.panel(h.col.children(...bodyRows(body)))
      ) })
    case "Tabs": case "Tab": case "TabPanel": {
      const tabs = panels(label, s)
      return K.Tabs(h, { props: { value: tabs.find(t => t.id === text)?.id ?? tabs[0]?.id ?? "", values: tabs.map(t => t.id) }, onEmit: { Changed: string },
        view: g => g.root(h.col).children(
          g.list(h.row).children(tabs.map((t, idx) => K.Tab(h, { key: t.id, props: { value: t.id },
            view: c => h.span.children(
              idx > 0 ? " " : "",
              c.trigger(h.span.face(c.selected ? activeFace : pillFace)).children(` ${t.title} `)
            ) }))),
          tabs.map(t => K.TabPanel(h, { key: `panel-${t.id}`, props: { value: t.id },
            view: c => c.panel(h.col.children(...bodyRows(t.body))) ?? h.text("") }))
        ) })
    }
    case "NavigationLinks": return K.NavigationLinks(h, { props: { current: text || label }, onEmit: { Navigated: ({ to }) => set({ text: to }) },
      view: c => c.root(h.span).children(names.map((n, idx) => h.span.children(idx > 0 ? " " : "", c.link(n).el(h.span.face(c.link(n).active ? activeFace : pillFace)).children(` ${n} `)))) })
    case "NavigationMenu": return K.NavigationMenu(h, { props: { sections: names }, view: c => c.root(h.col).children(
      names.map(n => c.trigger(n)(btn).children(` ${n} ▾ `)), names.map(n => c.content(n)(h.row(`${n} content`)))) })
    case "Menubar": return K.Menubar(h, { props: { menus: names }, view: c => c.root(h.span).children(
      names.map((n, idx) => h.span.children(idx > 0 ? " " : "", c.trigger(n)(h.span.face(c.activeMenu === n ? activeFace : pillFace)).children(` ${n} `))), c.activeMenu) })
    case "Menu": return K.Menu(h, { props: { open: flag, items: actions }, onEmit: { OpenChanged: open, Activated: ({ id }) => set({ text: id, flag: false }) },
      view: c => h.col(c.trigger(btn).children(` ${text || label} ▾ `), c.panel(h.col(actions.map(a => c.item(a).button(btn).children(` ${a.label} `))))) })
    case "ContextMenu": return K.ContextMenu(h, { props: { items: actions }, onEmit: { Activated: ({ id }) => set({ text: id }) },
      view: c => c.target(h.span).children(`${text || label} · C-c .`) })
    case "Toolbar": return K.Toolbar(h, { props: { count: names.length }, view: c => c.root(h.span).children(
      names.map((n,i) => h.span.children(i > 0 ? " " : "", c.item(i)(btn).on("press", set({ text: n })).children(` ${n} `))), text) })
    case "Calendar": return calendar()
    case "DatePicker": return K.DatePicker(h, { props: { value: text || null }, view: c => h.col(c.trigger(btn).children(` ${text || label} ▾ `), c.open && calendar()) })
    case "DateField": return K.DateField(h, { props: { value: text || "2026-01-01" }, onEmit: { Changed: string },
      view: c => c.root(h.span).children((["year","month","day"] as const).map(k => c.segment(k)(h.span.face(c.activeSegment === k ? activeFace : pillFace)).children(` ${c[k]} `))) })
    case "RangeCalendar": return K.RangeCalendar(h, { props: { value: { start: text || null, end: s.end ?? null } },
      onEmit: { Changed: ({ value }) => set({ text: value.start ?? "", end: value.end }) }, view: c => c.grid(h.col).children(
        h.row(`${c.monthLabel} · ${text || "…"} → ${s.end || "…"}`), c.weeks.map(w => h.row(w.map(d => {
          const day = c.day(d); return day.button(h.span.face(day.inRange ? activeFace : pillFace)).children(` ${day.label}`)
        })))) })
    case "Dialog": return K.Dialog(h, { props: { open: flag }, onEmit: { OpenChanged: open },
      view: c => h.col(c.trigger(btn).children(` ${label} `), c.panel(h.row(body, " ", c.close(btn).children(" Close ")))) })
    case "Drawer": {
      const side = s.answers?.side
      return K.Drawer(h, { props: { open: flag, side: side === "left" || side === "top" || side === "bottom" ? side : "right" }, onEmit: { OpenChanged: open },
       view: c => h.col(c.trigger(btn).children(` ${label} `), c.panel(h.box(label, " ", c.close(btn).children(" Close ")))) })
    }
    case "AlertDialog": return K.AlertDialog(h, { props: { open: flag }, onEmit: { OpenChanged: open, Confirmed: () => set({ flag: false }), Cancelled: () => set({ flag: false }) },
      view: c => h.col(c.trigger(btn).children(` ${label} `), c.panel(h.row(c.confirm(btn).children(" Confirm "), " ", c.cancel(btn).children(" Cancel ")))) })
    case "ConfirmDialog": return K.ConfirmDialog(h, { props: { prompt: `${label}? ` },
      onEmit: { Confirmed: () => set({ text: "Confirmed" }), Declined: () => set({ text: "Declined" }) },
      view: c => c.trigger(btn).children(` ${label}${text ? ` · ${text}` : ""} `) })
    case "Popover": return K.Popover(h, { props: { open: flag }, onEmit: { OpenChanged: open },
      view: c => h.col(c.trigger(btn).children(` ${label} `), c.panel(h.row(body, " ", c.close(btn).children(" Dismiss ")))) })
    case "PreviewCard": return K.PreviewCard(h, { props: {}, view: c => h.col(c.trigger(h.u).children(label), c.panel(h.box(`Preview · ${label}`))) })
    case "Tooltip": return K.Tooltip(h, { props: { text: label }, view: c => h.span(c.trigger(h.u).children(label), c.panel(h.badge(` ${c.text}`))) })
    case "Toaster": return K.Toaster(h, { props: { echoArea: false }, view: c => c.root(h.col).children(
      ToastTrigger(h, { props: { label } }), c.toasts.map(t => h.row.key(t.id).children(t.text))) })
    case "ScrollArea": case "VirtualList": {
      const items = Array.from({ length: count(20) }, (_,i) => `${label} ${i+1}`)
      return K.ScrollArea(h, { props: { totalLines: items.length, viewportLines: 3 }, view: c => c.viewport(h.col).children(
        K.VirtualList.renderWindow(h, { items, scrollOffset: c.offset, viewportSize: 3, overscan: 0, renderItem: v => h.row(v) })) })
    }
    case "SortableList": return K.SortableList(h, { props: { items: choices.length ? choices : Array.from({ length: count(2) }, (_,i) => `${label} ${i+1}`) },
      onEmit: { Reordered: ({ items }) => set({ choices: items }) }, view: c => c.root(h.col).children(
        c.items.map((v,i) => c.item(v,i).row(h.row).children(v, " ", btn.disabled(i === 0).on("press", set({ choices: K.arrayMove(c.items,i,i-1) })).children("↑"),
          btn.disabled(i === c.items.length-1).on("press", set({ choices: K.arrayMove(c.items,i,i+1) })).children("↓")))) })
  }
}
