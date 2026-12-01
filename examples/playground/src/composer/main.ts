import * as Command from "@effect/ui/Command"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as Bridge from "@effect/ui-emacs/EmacsBridge"
import * as Host from "@effect/ui-emacs/EmacsHost"
import * as Input from "@effect/ui-emacs/EmacsCommand"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as S from "effect/Schema"
import { randomUUID } from "node:crypto"
import { basename } from "node:path"
import { Controls, Sketch, openSketch, rows, panels, tabKind, type Item } from "./Sketch.ts"
import { candidate, entries, findEntry, flow, isKit } from "./Catalog.ts"
import { detail } from "./Detail.ts"
import { Specimen } from "./KitView.ts"
import { AsciiPreview, isAscii } from "./Ascii.ts"
import * as Flow from "./Flow.ts"

const path = process.argv[2]
const file = openSketch(path)
const Msg = UiSchema.TaggedEnum({
  Palette: {},
  Picked: { choice: S.Option(S.String) },
  // One native prompt per step; the answer or C-g comes back here.
  Answered: { value: S.Option(S.String) },
  Undo: {}, Select: { id: S.String },
  Rename: { id: S.String }, Note: { id: S.String },
  TabSettings: { id: S.String, add: S.Boolean },
  Configure: { id: S.String }, FieldPicked: { id: S.String, field: S.Option(S.String) },
  Move: { id: S.String }, Save: {}, Status: { text: S.String },
  Control: { id: S.String, patch: Controls }
})
const Model = S.Struct({ sketch: Sketch, last: S.String, status: S.String,
  history: S.Array(S.Struct({ sketch: Sketch, last: S.String })),
  job: S.NullOr(Flow.Job) })
type Model = typeof Model.Type
const Save = Command.make("SaveSketch", { args: { sketch: Sketch } }, ({ sketch }) =>
  Effect.sync(() => {
    try { file.save(sketch); return Msg.Status({ text: "Saved" }) }
    catch (e) { return Msg.Status({ text: `Save failed: ${String(e)}` }) }
  }))
function picker() {
  return Input.completingRead({ prompt: "Composer · component: ",
    candidates: entries.map(candidate), descriptions: entries.map(detail), requireMatch: true }, choice => Msg.Picked({ choice }))
}

// One step as a real Emacs prompt. The answer routes back through `Answered`,
// so the wizard stays one native minibuffer prompt at a time.
function ask(job: Flow.Job) {
  const q: Flow.Step["question"] = Flow.current(job)!.question
  const answer = (value: Option.Option<string>) => Msg.Answered({ value })
  switch (q.kind) {
    case "text":
      return q.initial === undefined
        ? Input.readString({ prompt: q.prompt }, answer)
        : Input.readString({ prompt: q.prompt, initialInput: q.initial }, answer)
    case "choice": {
      const candidates = q.options ?? []
      return Input.completingRead({ prompt: `Composer · ${q.prompt}`, candidates,
        descriptions: candidates.map(() => q.notes ?? ""), requireMatch: q.requireMatch !== false,
        ...(q.initial !== undefined ? { defaultValue: q.initial } : {}) }, answer)
    }
    case "confirm":
      return Input.yOrNP({ prompt: q.prompt }, value =>
        answer(Option.map(value, yes => (yes ? "Yes" : "No"))))
  }
}

// Start a job and open its first prompt. The job is stored first, so a cancel
// only has to drop it.
function begin(job: Flow.Job): { job: Flow.Job, status: string } {
  return { job, status: "Composing…" }
}

// Apply the answers once the last prompt has resolved. `undefined` means the
// answer left the item unchanged (for example a blank label).
function commit(model: Model, job: Flow.Job): Snapshot | undefined {
  if (job.scenario === "setting") {
    const item = model.sketch.items.find(i => i.id === job.id)
    if (!item) return undefined
    const key = job.steps[0]!.key
    const answers = { ...item.controls?.answers, ...job.answers }
    const patch = clean(Flow.controls({ [key]: answers[key]!, label: item.label }, item.kind))
    const controls = { ...item.controls, ...patch, answers }
    if (key === "options") {
      const available = new Set(answers[key]!.split(",").map(s => s.trim()))
      if (controls.text && !available.has(controls.text)) controls.text = ""
      if (controls.choices) controls.choices = controls.choices.filter(s => available.has(s))
    }
    const note = item.kind === "link" && key === "where" || item.kind === "button" && key === "summary" ? answers[key]! : item.note
    return { last: item.id, sketch: { ...model.sketch, items: model.sketch.items.map(i =>
      i.id === item.id ? { ...i, controls, note } : i) } }
  }
  if (job.scenario === "note" || job.scenario === "label") {
    const item = model.sketch.items.find(i => i.id === job.id)
    const value = job.answers[job.scenario] ?? ""
    if (!item || (job.scenario === "label" && !value.trim())) return undefined
    if (item[job.scenario] === value) return undefined
    return { last: item.id, sketch: { ...model.sketch, items: model.sketch.items.map(i =>
      i.id === item.id ? { ...i, [job.scenario]: value } : i) } }
  }
  const tab = tabKind(job.kind) ? { id: job.tabId ?? randomUUID(), title: job.answers.title!.trim(), body: job.answers.body || "" } : null
  if (job.id && tab) {
    return { last: job.id, sketch: { ...model.sketch, items: model.sketch.items.map(i => {
      if (i.id !== job.id) return i
      const tabs = panels(i.label, i.controls ?? {})
      return { ...i, controls: { ...i.controls, text: tab.id, tabs: job.scenario === "addTab" ?
        [...tabs, tab] : tabs.map(t => t.id === tab.id ? tab : t) } }
    }) } }
  }
  const item: Item = { id: randomUUID(), kind: job.kind, label: job.answers.label?.trim() || job.kind,
    placement: "below", controls: tab ? { tabs: [tab], text: tab.id } : clean(Flow.controls(job.answers, job.kind)),
    note: (job.kind === "button" ? job.answers.summary : job.kind === "link" ? job.answers.where : "") || "" }
  return { last: item.id, sketch: { ...model.sketch, items: [...model.sketch.items, item] } }
}

const Composer = Emacs.component({ name: "Composer", model: Model, message: Msg }).make({
  init: $ => {
    const initial = $.set({ sketch: file.initial, last: file.initial.items.at(-1)?.id ?? "",
      status: "Ready", history: [], job: null })
    // Empty sketches open on the picker; saved sketches reopen with their items.
    return file.initial.items.length ? initial : initial.run(picker())
  },
  update: {
    Select: ($, { id }) => $.evolve({ last: id }),
    Control: ($, { id, patch }) => $.evolve({ last: id, status: "Unsaved", history: checkpoint($.model), sketch: (s: Sketch) => ({ ...s,
      items: s.items.map(i => i.id === id ? { ...i, controls: { ...i.controls, ...patch } } : i) }) }),
    Palette: $ => $.run(picker()),
    Picked: ($, { choice }) => {
      if (Option.isNone(choice)) return $.model
      const entry = findEntry(choice.value)
      if (!entry) return $.evolve({ status: `Unknown component: ${choice.value}` })
      const job = Flow.startJob(entry)
      return $.evolve(begin(job)).run(ask(job))
    },
    Answered: ($, { value }) => {
      const job = $.model.job
      if (!job) return $.model
      // C-g at any prompt cancels whatever was being asked.
      if (Option.isNone(value)) return $.evolve({ job: null, status: "Cancelled · C-g" })
      const key = Flow.current(job)?.key
      if (key === "title" && !value.value.trim() || key === "options" && !value.value.split(",").some(s => s.trim()))
        return $.evolve({ status: "Enter a name, or C-g to cancel" }).run(ask(job))
      const after = Flow.advance(job, value.value)
      if (!Flow.finished(after)) return $.evolve(begin(after)).run(ask(after))
      const result = commit($.model, after)
      if (!result) return $.evolve({ job: null, status: "Unchanged" })
      return $.evolve({ ...result, job: null, status: "Unsaved", history: checkpoint($.model) })
    },
    Configure: ($, { id }) => {
      const item = $.model.sketch.items.find(i => i.id === id)
      if (!item) return $.model
      const fields = flow(findEntry(item.kind)!)
      return $.run(Input.completingRead({ prompt: "Composer · edit setting: ", candidates: fields.map(f => f.key),
        descriptions: fields.map(f => f.question.notes), requireMatch: true }, field => Msg.FieldPicked({ id, field })))
    },
    FieldPicked: ($, { id, field }) => {
      const item = $.model.sketch.items.find(i => i.id === id)
      if (!item || Option.isNone(field)) return $.model
      const step = flow(findEntry(item.kind)!).find(s => s.key === field.value)
      if (!step) return $.model
      const prior = item.controls?.answers?.[step.key]
      const job: Flow.Job = { scenario: "setting", id, kind: item.kind, at: 0, answers: {},
        steps: [{ ...step, question: { ...step.question, ...(prior !== undefined ? { initial: prior } : {}) } }] }
      return $.evolve(begin(job)).run(ask(job))
    },
    TabSettings: ($, { id, add }) => {
      const item = $.model.sketch.items.find(i => i.id === id)
      if (!item || !tabKind(item.kind)) return $.model
      const tabs = panels(item.label, item.controls ?? {})
      const job = Flow.tabJob(item.kind, id, add ? undefined : tabs.find(t => t.id === item.controls?.text) ?? tabs[0])
      return $.evolve(begin(job)).run(ask(job))
    },
    Rename: ($, { id }) => {
      const item = $.model.sketch.items.find(i => i.id === id)
      if (!item) return $.model
      const job = Flow.editJob(item, "label")
      return $.evolve(begin(job)).run(ask(job))
    },
    Note: ($, { id }) => {
      const item = $.model.sketch.items.find(i => i.id === id)
      if (!item) return $.model
      const job = Flow.editJob(item, "note")
      return $.evolve(begin(job)).run(ask(job))
    },
    Undo: $ => {
      const previous = $.model.history.at(-1)
      return previous ? $.evolve({ ...previous, history: h => h.slice(0,-1), status: "Undone · save to keep" })
        : $.evolve({ status: "No earlier edit in this session" })
    },
    Move: ($, { id }) => {
      if ($.model.sketch.items.findIndex(i => i.id === id) < 1)
        return $.evolve({ status: "Nothing before this item to place it beside" })
      return $.evolve({ sketch: (s: Sketch) => ({ ...s, items: s.items.map(i => i.id !== id ? i :
        { ...i, placement: i.placement === "below" ? "beside" as const : "below" as const }) }),
        last: id, status: "Unsaved", history: checkpoint($.model) })
    },
    Save: $ => $.run(Save.make({ sketch: $.model.sketch })),
    Status: ($, { text }) => $.evolve({ status: text })
  },
  view: (h, model) => {
    const selected = model.sketch.items.find(i => i.id === model.last)
    const action = (title: string, message: typeof Msg.Type, hint: string) =>
      h.button.face("button").on("press", message).helpEcho(hint).children(`[${title}]`)
    const keys = (id: string) => ({ i: Msg.Note({ id }), m: Msg.Move({ id }), RET: Msg.Rename({ id }) })
    return h.col.keymap({ ...(selected ? keys(model.last) : {}), a: Msg.Palette(), "C-x u": Msg.Undo(),
      "C-/": Msg.Undo(), "C-x C-s": Msg.Save() }).children(
      h.row.children(action(selected ? "Add component…" : "Add your first component…", Msg.Palette(), "Search components (a)"),
        (selected || model.status !== "Ready") && h.span.children(" ", action("Save", Msg.Save(), `Save to ${path}`)),
        model.history.length > 0 && h.span.children(" ", action("Undo", Msg.Undo(), "Undo the last edit"))),
      rows(model.sketch.items).map(group => h.row.key(group[0].id).children(group.map((item, n) => {
        const set = (patch: Flow.Patch) => Msg.Control({ id: item.id, patch: clean(patch) })
        const content = isAscii(item.kind) ? AsciiPreview(h, { key: item.id,
          props: { kind: item.kind, label: item.label, paused: item.controls?.flag ?? false },
          onEmit: { Motion: ({ paused }) => set({ flag: paused }) } }) : isKit(item.kind) ? Specimen(h, { key: item.id,
          props: { kind: item.kind, label: item.label, controls: item.controls ?? {} },
          onEmit: { Changed: ({ patch }) => set(patch) } }) : nativeView(h, item, set)
        return h.span.key(item.id).keymap(keys(item.id)).children(n ? "   " : "",
          isKit(item.kind) && h.button.face("shadow").on("press", Msg.Select({ id: item.id }))
            .helpEcho("Select this component").children(`${item.kind} › `),
          h.span.on("press", Msg.Select({ id: item.id })).keymap(keys(item.id)).children(content))
      }))),
      selected && h.row(`Selected: ${selected.label}   `,
        !tabKind(selected.kind) && flow(findEntry(selected.kind)!).length > 0 &&
          h.span.children(action("Edit settings", Msg.Configure({ id: selected.id }), "Change one component setting"), " "),
        tabKind(selected.kind) && h.span.children(action("Edit current tab", Msg.TabSettings({ id: selected.id, add: false }), "Change this tab’s title and panel text"), " ",
          action("Add tab", Msg.TabSettings({ id: selected.id, add: true }), "Append a tab to this group"), " "),
        action("Rename", Msg.Rename({ id: selected.id }), "Change the label"),
        " ", action("Edit note", Msg.Note({ id: selected.id }), "Describe intended behavior"),
        selected !== model.sketch.items[0] && h.span.children(" ", action(
          selected.placement === "below" ? "Place beside previous" : "Place below previous",
          Msg.Move({ id: selected.id }), "Change layout without losing the note"))),
      h.row.face("shadow").children(`${basename(path)} · ${model.status}`),
      model.sketch.items.filter(i => i.note).map(i =>
        h.row.key(`note-${i.id}`).face("shadow").children(`${i.label} — ${i.note}`))
    )
  }
})

function nativeView(h: Emacs.H<typeof Msg.Type>, item: Item, set: (p: Flow.Patch) => typeof Msg.Type) {
  const k = item.kind, label = item.label
  const a = item.controls?.answers ?? {}
  if (isKit(k) || isAscii(k)) throw new Error("Expected a native element")
  switch (k) {
    case "input": return h.input.placeholder(label).value(item.controls?.text ?? "").on("input", ({ value }) => set({ text: value }))
    case "textarea": return h.textarea.value(item.controls?.text ?? "").on("input", ({ value }) => set({ text: value }))
    case "code": return h.code.language(a.language || "text").source(a.source || label)
    case "diff": return h.diff.source(a.source || label)
    case "spacer": case "separator": case "br": return h.span(h[k], h.span.face("shadow").children(`⟨${label}⟩`))
    case "icon": return h.span(h.icon, `${a.symbol || "★"} ${label}`)
    case "svg": case "image": return h.span(h[k], h.span.face("shadow").children(`▧ ${label} · ${k} slot`))
    // Sandbox chrome: preview the surface in place, never steal an Emacs window.
    case "headerLine": case "tabLine": case "modeLine": case "childFrame": case "sideWindow": case "buffer":
      return h.box(h.span.face("mode-line").children(` ${k} │ ${a.surfaceText || a.buffer || a.windowTitle || label} `))
    case "heading": return h.span.face("bold").children(label)
    case "badge": return h.badge.face("success").children(`‹${label}›`)
    case "button": return h.button.face("button").children(`[${label}]`)
    case "list": return h.list(h.listItem(`${a.listStyle === "Numbered" ? "1." : a.listStyle === "Checkboxes" ? "[ ]" : "•"} ${label}`))
    case "table": return h.table(h.tableRow((a.headers || label).split(",").map(s => h.tableCell(s.trim()))))
    default: return h[k].children(label)
  }
}

// Drop undefined keys so the strict control schema accepts the patch.
function clean(patch: Flow.Patch): Controls {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Controls
}
type Snapshot = { sketch: Sketch, last: string }
function checkpoint({ sketch, last }: Snapshot) {
  return (history: readonly Snapshot[]) => [...history.slice(-49), { sketch, last }]
}

await Effect.runPromise(Host.run(Composer, {}, { mountId: "composer",
  surface: { kind: "buffer", name: "*Effect UI Composer*", readOnly: true, display: "switch", majorMode: "effect-ui-mode" }
}).pipe(Effect.provide(Bridge.stdioLayer({ serverName: "composer" }))))
