import * as S from "effect/Schema"
import * as Catalog from "./Catalog.ts"
import { tabKind } from "./Sketch.ts"

// One wizard question. The label is always the last question, so the component
// is picked first and its shape is known before anything is typed about it.
export const Step = S.Struct({
  key: S.String,
  question: S.Struct({
    kind: S.Literals(["text", "choice", "confirm"]),
    prompt: S.String,
    notes: S.optionalKey(S.String),
    initial: S.optionalKey(S.String),
    options: S.optionalKey(S.Array(S.String)),
    requireMatch: S.optionalKey(S.Boolean)
  })
})
export type Step = typeof Step.Type

// The wizard lives in the model. Cancelling C-g simply drops it, so no
// half-built item is ever recorded. Answers are strings because that is what
// the minibuffer returns; `controls` maps them onto typed control fields.
export const Job = S.Struct({
  // "add" appends an item; "label", "note", and "feedback" edit existing text.
  scenario: S.Literals(["add", "label", "note", "feedback", "addTab", "editTab", "setting"]),
  kind: Catalog.Kind,
  steps: S.Array(Step),
  at: S.Number,
  answers: S.Record(S.String, S.String),
  id: S.optionalKey(S.String),
  tabId: S.optionalKey(S.String)
})
export type Job = typeof Job.Type

// A partial control patch. Specimens tolerate missing fields; `clean` removes
// undefined keys before the strict `Controls` schema sees them.
export interface Patch {
  readonly flag?: boolean | undefined
  readonly text?: string | undefined
  readonly number?: number | undefined
  readonly choices?: readonly string[] | undefined
  readonly end?: string | null | undefined
  readonly answers?: Readonly<Record<string, string>> | undefined
}

// One question as the wizard stores it.
export interface Question {
  readonly kind: "text" | "choice" | "confirm"
  readonly prompt: string
  readonly notes: string
  readonly initial?: string
  readonly options?: ReadonlyArray<string>
  readonly requireMatch?: boolean
}

export const current = (job: Job): Step | undefined => job.steps[job.at]
export const finished = (job: Job): boolean => current(job) === undefined

export const advance = (job: Job, value: string): Job => ({
  ...job,
  at: job.at + 1,
  answers: { ...job.answers, [job.steps[job.at]!.key]: value }
})


export function labelStep(kind: string): Step {
  return { key: "label",
    question: { kind: "text", notes: "Shown on the canvas",
      prompt: `Label for ${kind} (blank for ${kind}): ` } }
}

export function editStep(item: { label: string, note: string }, field: "label" | "note"): Step {
  return { key: field,
    question: { kind: "text", notes: field === "label" ? "Shown on the canvas" : "Design intent, not code",
      prompt: field === "label" ? `${item.label} — rename to: ` : `${item.label} — behavior note: `,
      initial: field === "label" ? item.label : item.note } }
}

export function startJob(entry: Catalog.Entry): Job {
  const steps = Catalog.flow(entry)
  return { scenario: "add", kind: entry.kind, steps: tabKind(entry.kind) ? steps : [...steps, labelStep(entry.kind)], at: 0, answers: {} }
}

export function tabJob(kind: Catalog.Kind, id: string, panel?: { id: string, title: string, body: string }): Job {
  const steps = Catalog.flow(Catalog.findEntry(kind)!).map(step => ({
    ...step, question: { ...step.question, initial: panel ? (step.key === "title" ? panel.title : panel.body) : "" }
  }))
  return { kind, id, steps, at: 0, answers: {}, scenario: panel ? "editTab" : "addTab",
    ...(panel ? { tabId: panel.id } : {}) }
}

export function editJob(item: { id: string, kind: Catalog.Kind, label: string, note: string },
  field: "label" | "note"): Job {
  return { scenario: field, id: item.id, kind: item.kind, answers: {},
    steps: [editStep(item, field)], at: 0 }
}

export function feedbackJob(currentFeedback: string): Job {
  return {
    scenario: "feedback",
    kind: "text",
    answers: {},
    steps: [{
      key: "feedback",
      question: {
        kind: "text",
        notes: "Overall screen critique for the next iteration",
        prompt: "Overall screen feedback: ",
        initial: currentFeedback
      }
    }],
    at: 0
  }
}


// Map answers onto the control fields the specimens read. Answers a specimen
// does not use are kept under `answers`, so the handoff file stays lossless.
export function controls(answers: Readonly<Record<string, string>>, kind: string): Patch {
  const number = (key: string) => {
    const raw = answers[key]?.trim() ?? ""
    return raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : undefined
  }
  const yes = (key: string) => ["On", "Open", "Animate", "Yes"].includes(answers[key] ?? "")
  const value = number("value")
  const count = number("count")
  return {
    ...(answers.state !== undefined ? { flag: yes("state") } : {}),
    ...(answers.motion !== undefined ? { flag: answers.motion === "Start paused" } : {}),
    ...(answers.direction !== undefined ? { flag: answers.direction === "rtl" } : {}),
    ...(value !== undefined ? { number: value } : {}),
    ...(count !== undefined ? { number: Math.max(1, Math.floor(count)) } : {}),
    // List kinds own their values: the label plus the extra option, if given.
    ...(kind.startsWith("Accordion") && answers.state !== undefined ? { choices: yes("state") ? [answers.label?.trim() || kind] : [] } : {}),
    // Summary text is read by the labeled specimens.
    ...(textLabel.has(kind) && answers.summary !== undefined ? { text: answers.summary } : {}),
    ...(answers.date !== undefined ? { text: answers.date } : {}),
    ...(answers.initialText !== undefined ? { text: answers.initialText } : {}),
    ...(answers.end !== undefined ? { end: answers.end || null } : {}),
    answers
  }
}

const textLabel = new Set(["Progress", "Meter", "AsciiSpinner", "AsciiScanner", "AsciiWave"])
