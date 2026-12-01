import * as Emacs from "@effect/ui-emacs/Emacs"
import * as Bridge from "@effect/ui-emacs/EmacsBridge"
import * as Input from "@effect/ui-emacs/EmacsCommand"
import * as Host from "@effect/ui-emacs/EmacsHost"
import * as Sub from "@effect/ui-emacs/EmacsSubscription"
import { Components as C, Layout as L, Theme } from "@effect/ui-emacs/tui"
import * as UiSchema from "@effect/ui/UiSchema"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as S from "effect/Schema"

const Task = S.Struct({
  id: S.String,
  col: S.Literals(["ready", "doing", "done"]),
  title: S.String,
  priority: S.Literals(["high", "medium", "low"]),
  tags: S.Array(S.String),
  estimate: S.String,
  due: S.String,
  overdue: S.Boolean,
  subtitle: S.String
})
type Task = typeof Task.Type

const PaletteSchema = S.Struct({
  bg: S.optionalKey(S.NullOr(S.String)),
  fg: S.optionalKey(S.NullOr(S.String)),
  bgAlt: S.optionalKey(S.NullOr(S.String)),
  bgElevated: S.optionalKey(S.NullOr(S.String)),
  bgActive: S.optionalKey(S.NullOr(S.String)),
  border: S.optionalKey(S.NullOr(S.String)),
  fgMuted: S.optionalKey(S.NullOr(S.String)),
  accent: S.optionalKey(S.NullOr(S.String)),
  accentAlt: S.optionalKey(S.NullOr(S.String)),
  link: S.optionalKey(S.NullOr(S.String)),
  purple: S.optionalKey(S.NullOr(S.String)),
  success: S.optionalKey(S.NullOr(S.String)),
  warning: S.optionalKey(S.NullOr(S.String)),
  error: S.optionalKey(S.NullOr(S.String)),
  modeLineBg: S.optionalKey(S.NullOr(S.String)),
  modeLineFg: S.optionalKey(S.NullOr(S.String))
})

const Model = S.Struct({
  view: S.Literals(["board", "runway", "agents", "diff"]),
  cols: S.Number,
  rows: S.Number,
  palette: S.NullOr(PaletteSchema),
  activeCol: S.Number,
  selectedIdx: S.Number,
  selectedAgentId: S.String,
  selectedEventId: S.String,
  cardVariant: S.Literals(["accentBar", "bordered"]),
  diffMode: S.Literals(["auto", "split", "unified"]),
  showAgenda: S.Boolean,
  showAgents: S.Boolean,
  fuel: S.Array(S.String),
  sprintActive: S.Boolean,
  tasks: S.Array(Task)
})
type Model = typeof Model.Type

const Msg = UiSchema.TaggedEnum({
  SetView: { view: S.Literals(["board", "runway", "agents", "diff"]) },
  Resize: { cols: S.Number, rows: S.Number },
  ThemeUpdated: { palette: S.NullOr(PaletteSchema) },
  ColDelta: { delta: S.Literals([-1, 1]) },
  RowDelta: { delta: S.Literals([-1, 1]) },
  SelectCard: { colIdx: S.Number, idx: S.Number },
  MoveCardCol: { delta: S.Literals([-1, 1]) },
  ToggleDone: {},
  ToggleCardVariant: {},
  CycleDiffMode: {},
  ToggleAgenda: {},
  ToggleAgents: {},
  ToggleFuel: { item: S.String },
  ToggleSprint: {},
  SelectAgent: { id: S.String },
  SelectEvent: { id: S.String },
  NewTask: {},
  TaskCreated: { title: S.Option(S.String) }
})

const COL_KEYS = ["ready", "doing", "done"] as const
const COL_TITLES = ["Ready · Backlog", "Now · In Progress", "Done"] as const

const INITIAL_TASKS: ReadonlyArray<Task> = [
  {
    id: "t-docs",
    col: "doing",
    title: "Draft 2D cell-grid layout guide & live examples",
    priority: "high",
    tags: ["docs", "layout"],
    estimate: "15m",
    due: "Today",
    overdue: true,
    subtitle: "Start with a 2-min outline — polish snippets later"
  },
  {
    id: "t-tui",
    col: "doing",
    title: "Tune @effect/ui-emacs card & column primitives",
    priority: "medium",
    tags: ["ui", "emacs"],
    estimate: "25m",
    due: "Today",
    overdue: false,
    subtitle: "Compare accentBar vs bordered card styles (`v`)"
  },
  {
    id: "t-split",
    col: "ready",
    title: "Add word-level inline diff highlighting to diffPanel",
    priority: "high",
    tags: ["diff", "tui"],
    estimate: "20m",
    due: "Tomorrow",
    overdue: false,
    subtitle: ""
  },
  {
    id: "t-themes",
    col: "ready",
    title: "Verify Theme.fromPalette on light & high-contrast themes",
    priority: "low",
    tags: ["a11y", "theme"],
    estimate: "10m",
    due: "",
    overdue: false,
    subtitle: ""
  },
  {
    id: "t-rfc",
    col: "ready",
    title: "Write RFC for composable split-pane navigation",
    priority: "medium",
    tags: ["rfc"],
    estimate: "20m",
    due: "Fri",
    overdue: false,
    subtitle: ""
  },
  {
    id: "t-composer",
    col: "done",
    title: "Add live disk sync & inline critique to composer",
    priority: "low",
    tags: ["effect"],
    estimate: "30m",
    due: "Done",
    overdue: false,
    subtitle: ""
  },
  {
    id: "t-placeholder",
    col: "done",
    title: "Fix WCAG-AA contrast on input placeholders",
    priority: "low",
    tags: ["a11y"],
    estimate: "10m",
    due: "Done",
    overdue: false,
    subtitle: ""
  }
]

const TIMELINE_EVENTS: ReadonlyArray<C.TimelineEvent> = [
  { id: "e-standup", startHour: 10.0, endHour: 10.5, title: "Morning triage & coffee", meta: "30m", tone: "success" },
  { id: "e-docs", startHour: 10.5, endHour: 11.5, title: "Layout Guide Deep Work", meta: "60m", tone: "warning" },
  { id: "e-lunch", startHour: 12.5, endHour: 13.5, title: "Lunch + walk away", meta: "60m", tone: "success" },
  { id: "e-review", startHour: 14.5, endHour: 16.0, title: "Design Review", meta: "Cal", tone: "purple", external: true },
  { id: "e-build", startHour: 16.5, endHour: 18.0, title: "Primitive Polish Sprint", meta: "90m", tone: "accent" }
]

const AGENT_SESSIONS: ReadonlyArray<C.AgentSessionRow> = [
  {
    id: "a-codex",
    harness: "codex",
    state: "working",
    repo: "effect-ui-emacs",
    branch: "main",
    model: "gpt-5",
    summary: "Building 2D cell-grid TUI primitives & live board showcase",
    elapsed: "4m"
  },
  {
    id: "a-pi",
    harness: "pi",
    state: "ready",
    repo: "effect-ui-emacs",
    branch: "feat/a11y",
    model: "auto",
    summary: "Fixed WCAG-AA input placeholder contrast (18/18 ERT passing)",
    elapsed: "2h"
  },
  {
    id: "a-opencode",
    harness: "opencode",
    state: "idle",
    repo: "acme-cli",
    branch: "main",
    model: "sonnet-4.5",
    summary: "Added completion metadata & preview annotations",
    elapsed: "5h"
  },
  {
    id: "a-claude",
    harness: "claude",
    state: "waiting",
    repo: "acme-studio",
    branch: "feat/cards",
    model: "opus-4.5",
    summary: "Waiting for review on migrating dashboard widgets to 2D cards",
    elapsed: "12m"
  }
]

const SAMPLE_DIFF: ReadonlyArray<C.DiffLine> = [
  { kind: "hunk", text: "@@ -148,7 +148,11 @@ export const fromPalette = (palette?: ThemePalette | null): ThemeTokens => {" },
  { kind: "context", oldNum: 148, newNum: 148, text: "  const success = pickHex(palette?.success, \"#b8bb26\")" },
  { kind: "context", oldNum: 149, newNum: 149, text: "  const warning = pickHex(palette?.warning, \"#fabd2f\")" },
  { kind: "context", oldNum: 150, newNum: 150, text: "  const danger = pickHex(palette?.error, \"#fb4934\")" },
  { kind: "del", oldNum: 152, text: "  const accentFg = contrastRatio(\"#1d2021\", accent) >= contrastRatio(\"#fbf1c7\", accent)" },
  { kind: "del", oldNum: 153, text: "    ? \"#1d2021\"" },
  { kind: "del", oldNum: 154, text: "    : \"#fbf1c7\"" },
  { kind: "add", newNum: 152, text: "  const preferDarkText = contrastRatio(\"#000000\", accent) >= contrastRatio(\"#ffffff\", accent)" },
  { kind: "add", newNum: 153, text: "  const accentFg = ensureReadable(" },
  { kind: "add", newNum: 154, text: "    preferDarkText ? \"#1d2021\" : \"#fbf1c7\"," },
  { kind: "add", newNum: 155, text: "    accent, preferDarkText ? \"#000000\" : \"#ffffff\", 4.5" },
  { kind: "add", newNum: 156, text: "  )", comment: "Guarantees >= 4.5:1 WCAG AA contrast on both dark and light Emacs themes." },
  { kind: "context", oldNum: 155, newNum: 157, text: "  const rawMuted = pickHex(palette?.fgMuted, mix(fg, canvas, 0.35))" },
  { kind: "context", oldNum: 156, newNum: 158, text: "  const fgMuted = ensureReadable(rawMuted, cardBg, fg, 4.2)" }
]

const tasksInCol = (tasks: ReadonlyArray<Task>, colIdx: number): ReadonlyArray<Task> =>
  tasks.filter((t) => t.col === COL_KEYS[colIdx])

const clampIndex = (tasks: ReadonlyArray<Task>, colIdx: number, idx: number): number => {
  const list = tasksInCol(tasks, colIdx)
  if (list.length === 0) return 0
  return Math.max(0, Math.min(list.length - 1, idx))
}

const BoardApp = Emacs.component({
  name: "TuiboardShowcase",
  model: Model,
  message: Msg
}).make({
  init: ($) =>
    $.set({
      view: "board",
      cols: 140,
      rows: 40,
      palette: null,
      activeCol: 1,
      selectedIdx: 0,
      selectedAgentId: "a-codex",
      selectedEventId: "e-docs",
      cardVariant: "accentBar",
      diffMode: "auto",
      showAgenda: true,
      showAgents: true,
      fuel: ["Water"],
      sprintActive: false,
      tasks: [...INITIAL_TASKS]
    }),
  subscriptions: () => [
    Sub.onResize(({ cols, rows }) => Msg.Resize({ cols, rows })),
    Sub.onThemeChange(({ palette }) => Msg.ThemeUpdated({ palette: (palette ?? null) as typeof Model.Type["palette"] })),
    Sub.shortcuts([
      { key: "1", message: () => Msg.SetView({ view: "board" }) },
      { key: "2", message: () => Msg.SetView({ view: "runway" }) },
      { key: "3", message: () => Msg.SetView({ view: "agents" }) },
      { key: "4", message: () => Msg.SetView({ view: "diff" }) },
      { key: "d", message: () => Msg.CycleDiffMode() },
      { key: "h", message: () => Msg.ColDelta({ delta: -1 }) },
      { key: "l", message: () => Msg.ColDelta({ delta: 1 }) },
      { key: "<left>", message: () => Msg.ColDelta({ delta: -1 }) },
      { key: "<right>", message: () => Msg.ColDelta({ delta: 1 }) },
      { key: "j", message: () => Msg.RowDelta({ delta: 1 }) },
      { key: "k", message: () => Msg.RowDelta({ delta: -1 }) },
      { key: "<down>", message: () => Msg.RowDelta({ delta: 1 }) },
      { key: "<up>", message: () => Msg.RowDelta({ delta: -1 }) },
      { key: "H", message: () => Msg.MoveCardCol({ delta: -1 }) },
      { key: "L", message: () => Msg.MoveCardCol({ delta: 1 }) },
      { key: "SPC", message: () => Msg.ToggleDone() },
      { key: "RET", message: () => Msg.ToggleDone() },
      { key: "v", message: () => Msg.ToggleCardVariant() },
      { key: "a", message: () => Msg.ToggleAgenda() },
      { key: "u", message: () => Msg.ToggleAgents() },
      { key: "n", message: () => Msg.NewTask() }
    ])
  ],
  update: {
    SetView: ($, { view }) => $.evolve({ view }),
    Resize: ($, { cols, rows }) => $.evolve({ cols: Math.max(60, cols), rows: Math.max(20, rows) }),
    ThemeUpdated: ($, { palette }) => $.evolve({ palette }),
    ColDelta: ($, { delta }) => {
      const nextCol = Math.max(0, Math.min(COL_KEYS.length - 1, $.model.activeCol + delta))
      return $.evolve({
        activeCol: nextCol,
        selectedIdx: clampIndex($.model.tasks, nextCol, $.model.selectedIdx)
      })
    },
    RowDelta: ($, { delta }) => {
      const nextIdx = clampIndex($.model.tasks, $.model.activeCol, $.model.selectedIdx + delta)
      return $.evolve({ selectedIdx: nextIdx })
    },
    SelectCard: ($, { colIdx, idx }) =>
      $.evolve({
        activeCol: colIdx,
        selectedIdx: clampIndex($.model.tasks, colIdx, idx)
      }),
    MoveCardCol: ($, { delta }) => {
      const list = tasksInCol($.model.tasks, $.model.activeCol)
      const card = list[$.model.selectedIdx]
      if (!card) return $.model
      const nextColIdx = Math.max(0, Math.min(COL_KEYS.length - 1, $.model.activeCol + delta))
      if (nextColIdx === $.model.activeCol) return $.model
      const nextColKey = COL_KEYS[nextColIdx]
      const updated = $.model.tasks.map((t) =>
        t.id === card.id ? { ...t, col: nextColKey } : t
      )
      const destList = tasksInCol(updated, nextColIdx)
      const newIdx = Math.max(0, destList.findIndex((t) => t.id === card.id))
      return $.evolve({
        tasks: updated,
        activeCol: nextColIdx,
        selectedIdx: newIdx
      })
    },
    ToggleDone: ($) => {
      const list = tasksInCol($.model.tasks, $.model.activeCol)
      const card = list[$.model.selectedIdx]
      if (!card) return $.model
      const nextCol = card.col === "done" ? "doing" : "done"
      const updated = $.model.tasks.map((t) =>
        t.id === card.id ? { ...t, col: nextCol as Task["col"] } : t
      )
      return $.evolve({
        tasks: updated,
        selectedIdx: clampIndex(updated, $.model.activeCol, $.model.selectedIdx)
      })
    },
    ToggleCardVariant: ($) =>
      $.evolve({ cardVariant: $.model.cardVariant === "accentBar" ? "bordered" : "accentBar" }),
    CycleDiffMode: ($) =>
      $.evolve({
        diffMode: $.model.diffMode === "auto" ? "split" : $.model.diffMode === "split" ? "unified" : "auto"
      }),
    ToggleAgenda: ($) => $.evolve({ showAgenda: !$.model.showAgenda }),
    ToggleAgents: ($) => $.evolve({ showAgents: !$.model.showAgents }),
    ToggleFuel: ($, { item }) =>
      $.evolve({
        fuel: $.model.fuel.includes(item)
          ? $.model.fuel.filter((x) => x !== item)
          : [...$.model.fuel, item]
      }),
    ToggleSprint: ($) => $.evolve({ sprintActive: !$.model.sprintActive }),
    SelectAgent: ($, { id }) => $.evolve({ selectedAgentId: id }),
    SelectEvent: ($, { id }) => $.evolve({ selectedEventId: id }),
    NewTask: ($) =>
      $.run(
        Input.readString(
          { prompt: `New card in ${COL_TITLES[$.model.activeCol]}: ` },
          (title) => Msg.TaskCreated({ title })
        )
      ),
    TaskCreated: ($, { title }) => {
      if (Option.isNone(title) || !title.value.trim()) return $.model
      const newTask: Task = {
        id: `t-${Date.now()}`,
        col: COL_KEYS[$.model.activeCol],
        title: title.value.trim(),
        priority: "medium",
        tags: ["new"],
        estimate: "15m",
        due: "Today",
        overdue: false,
        subtitle: ""
      }
      const nextTasks = [newTask, ...$.model.tasks]
      return $.evolve({ tasks: nextTasks, selectedIdx: 0 })
    }
  },
  view: (h, model) => {
    const theme = Theme.fromPalette(model.palette)
    // Fill the viewport cleanly inside the buffer's left/right margins.
    const usableW = Math.max(76, model.cols - 2)
    const nowHour = 10.4
    const nowLabel = "10:25"

    const header = C.headerChrome(h, {
      brand: "EFFECT BOARD",
      tabs: [
        { id: "board", keyHint: "1", label: "Board", active: model.view === "board", onPress: Msg.SetView({ view: "board" }) },
        { id: "runway", keyHint: "2", label: "Focus Runway", active: model.view === "runway", onPress: Msg.SetView({ view: "runway" }) },
        { id: "agents", keyHint: "3", label: "Agents", active: model.view === "agents", onPress: Msg.SetView({ view: "agents" }) },
        { id: "diff", keyHint: "4", label: "Diff", active: model.view === "diff", onPress: Msg.SetView({ view: "diff" }) }
      ],
      rightStatus: `${model.cardVariant === "accentBar" ? "Accent-Bar" : "Bordered"} Cards · ${usableW}c · ${nowLabel}`,
      theme
    })

    const footer = C.modeLineChrome(h, {
      hints: [
        { key: "h/l", label: "cols" },
        { key: "j/k", label: "cards" },
        { key: "H/L", label: "move" },
        { key: "SPC", label: "done" },
        { key: "v", label: "style" },
        { key: "d", label: "diff mode" },
        { key: "a", label: "agenda" },
        { key: "u", label: "agents" }
      ],
      rightText: "1-4 views",
      theme
    })

    let rootBlock: L.Block<typeof Msg.Type>

    if (model.view === "board") {
      const showRightAgenda = model.showAgenda && usableW >= 108
      const [boardW, agendaW] = showRightAgenda
        ? L.solveWidths([{ weight: 3, min: 66 }, { fixed: Math.min(54, Math.max(36, Math.floor(usableW * 0.25))) }], usableW, 2)
        : [usableW, 0]

      const colWidths = L.solveWidths([{ weight: 1 }, { weight: 1 }, { weight: 1 }], boardW, 2)
      // Fill the full vertical height smoothly so there is no dead void at the bottom.
      const agentsHeight = model.showAgents ? AGENT_SESSIONS.length + 3 : 0
      const colMinHeight = Math.max(18, model.rows - agentsHeight - 3)
      const agendaStartHour = colMinHeight >= 28 ? 8 : 9
      const agendaEndHour = Math.min(22, agendaStartHour + Math.max(8, Math.floor((colMinHeight - 2) / 2)))

      const kanbanCols = COL_KEYS.map((colKey, colIdx) => {
        const w = colWidths[colIdx]
        const items = tasksInCol(model.tasks, colIdx)
        const isFocusedCol = model.activeCol === colIdx
        const cardW = Math.max(12, w - 4)

        const cardBlocks = items.map((task, idx) =>
          C.kanbanCard({
            item: {
              id: task.id,
              title: task.title,
              priority: task.priority,
              done: task.col === "done",
              tags: task.tags,
              estimate: task.estimate || undefined,
              due: task.due || undefined,
              overdue: task.overdue,
              subtitle: task.subtitle || undefined
            },
            width: cardW,
            selected: isFocusedCol && model.selectedIdx === idx,
            variant: model.cardVariant,
            onPress: Msg.SelectCard({ colIdx, idx }),
            helpEcho: "Click to select · SPC toggle done · H/L move column",
            theme
          })
        )

        const body = cardBlocks.length > 0
          ? L.vstack(cardBlocks, { gap: 1, width: cardW, bg: theme.panelBg }).lines
          : [L.textLine("No cards here · press n to add", { foreground: theme.fgSubtle, slant: "italic" })]

        const countTone = colKey === "doing" ? theme.accent : colKey === "done" ? theme.success : theme.fgMuted
        return L.panel({
          width: w,
          lines: body,
          title: COL_TITLES[colIdx],
          titleRight: [L.span(` ${items.length} `, { foreground: countTone, weight: "bold" })],
          focused: isFocusedCol,
          paddingX: 1,
          paddingY: 1,
          minHeight: colMinHeight,
          onHeaderPress: Msg.SelectCard({ colIdx, idx: 0 }),
          theme
        })
      })

      const boardRow: L.Block<typeof Msg.Type> = L.hstack<typeof Msg.Type>(kanbanCols, { gap: 2 })
      const topSection: L.Block<typeof Msg.Type> = showRightAgenda
        ? L.hstack<typeof Msg.Type>([
            boardRow,
            C.timelinePanel<typeof Msg.Type>({
              width: agendaW,
              startHour: agendaStartHour,
              endHour: agendaEndHour,
              nowHour,
              nowLabel,
              events: TIMELINE_EVENTS,
              selectedEventId: model.selectedEventId,
              minHeight: boardRow.lines.length,
              onSelectEvent: (id) => Msg.SelectEvent({ id }),
              theme
            })
          ], { gap: 2 })
        : boardRow

      const sections: L.Block<typeof Msg.Type>[] = [topSection]
      if (model.showAgents) {
        sections.push(
          C.agentStripPanel({
            width: usableW,
            sessions: AGENT_SESSIONS,
            selectedId: model.selectedAgentId,
            onSelect: (id) => Msg.SelectAgent({ id }),
            theme
          })
        )
      }
      rootBlock = L.vstack(sections, { gap: 1, width: usableW })
    } else if (model.view === "runway") {
      // Single-item Focus Runway built with the exact same calm 2D primitives
      const [leftW, rightW] = L.solveWidths([{ weight: 3, min: 48 }, { weight: 2, min: 34 }], usableW, 2)
      const innerLeft = leftW - 4
      const primaryTask = tasksInCol(model.tasks, 1)[0] ?? model.tasks[0]

      const runwayLines: L.Line<typeof Msg.Type>[] = [
        L.splitLine(
          [L.span("CURRENT WINDOW · 45m UNTIL DESIGN REVIEW", { foreground: theme.fgMuted, weight: "bold" })],
          [L.span("35% elapsed", { foreground: theme.accent })],
          innerLeft
        ),
        C.progressBar(35, innerLeft, theme, { tone: "accent", style: "line" }),
        L.blankLine(innerLeft),
        ...L.card({
          width: innerLeft,
          selected: true,
          accentColor: model.sprintActive ? theme.success : theme.accent,
          variant: model.cardVariant,
          theme,
          lines: [
            [L.span(model.sprintActive ? "● SPRINT ACTIVE · 14:20 LEFT" : "ONE SMALL NEXT STEP", {
              foreground: model.sprintActive ? theme.success : theme.accent,
              weight: "bold"
            })],
            [L.span(primaryTask?.title ?? "Everything clear — take a breath", { foreground: theme.fg, weight: "bold" })],
            [L.span("Start small — momentum beats perfection.", { foreground: theme.fgMuted, slant: "italic" })]
          ]
        }).lines,
        L.blankLine(innerLeft),
        [
          C.pill(model.sprintActive ? "Pause Sprint" : "Start 15m Sprint", theme, {
            tone: model.sprintActive ? "success" : "accent",
            solid: true,
            onPress: Msg.ToggleSprint()
          }),
          L.span("  "),
          C.pill("Split Smaller", theme, { tone: "neutral" }),
          L.span("  "),
          C.pill("Park Idea for Later", theme, { tone: "purple" })
        ]
      ]

      const fuelItems = ["Water", "Food", "Music", "Stretch", "Sleep"]
      const fuelLines: L.Line<typeof Msg.Type>[] = [
        fuelItems.flatMap((name, i) => {
          const on = model.fuel.includes(name)
          return [
            ...(i > 0 ? [L.span("  ")] : []),
            C.pill(`${on ? "✓" : "○"} ${name}`, theme, {
              tone: on ? "success" : "neutral",
              onPress: Msg.ToggleFuel({ item: name })
            })
          ]
        })
      ]

      const leftCol = L.vstack([
        L.panel({
          width: leftW,
          lines: runwayLines,
          title: "Now Runway",
          titleRight: [L.span(" 1 focus item ", { foreground: theme.success, weight: "bold" })],
          focused: true,
          paddingY: 1,
          theme
        }),
        L.panel({
          width: leftW,
          lines: fuelLines,
          title: "Body Check · Non-Punitive Fuel",
          titleRight: [L.span(` ${model.fuel.length}/${fuelItems.length} `, { foreground: theme.fgMuted })],
          paddingY: 1,
          theme
        })
      ], { gap: 1, width: leftW })

      const rightCol = C.timelinePanel({
        width: rightW,
        startHour: 10,
        endHour: 18,
        nowHour,
        nowLabel,
        events: TIMELINE_EVENTS,
        selectedEventId: model.selectedEventId,
        minHeight: leftCol.lines.length,
        onSelectEvent: (id) => Msg.SelectEvent({ id }),
        theme
      })

      rootBlock = L.hstack([leftCol, rightCol], { gap: 2 })
    } else if (model.view === "agents") {
      // Expanded Live Agents view
      const selected = AGENT_SESSIONS.find((s) => s.id === model.selectedAgentId) ?? AGENT_SESSIONS[0]
      const detailLines: L.Line<typeof Msg.Type>[] = [
        [
          L.span("Harness: ", { foreground: theme.fgMuted }),
          C.pill(selected.harness, theme, { tone: "accent" }),
          L.span("   Repo: ", { foreground: theme.fgMuted }),
          L.span(`${selected.repo}:${selected.branch}`, { foreground: theme.link, weight: "bold" }),
          L.span("   Model: ", { foreground: theme.fgMuted }),
          L.span(selected.model, { foreground: theme.fg })
        ],
        L.blankLine(usableW - 4),
        [L.span(selected.summary, { foreground: theme.fg })]
      ]

      rootBlock = L.vstack([
        C.agentStripPanel({
          width: usableW,
          sessions: AGENT_SESSIONS,
          selectedId: model.selectedAgentId,
          focused: true,
          onSelect: (id) => Msg.SelectAgent({ id }),
          theme
        }),
        L.panel({
          width: usableW,
          lines: detailLines,
          title: `Session Detail · ${selected.id}`,
          paddingY: 1,
          theme
        })
      ], { gap: 1, width: usableW })
    } else {
      // Critique-inspired responsive split / unified diff view
      const diffBlock = C.diffPanel<typeof Msg.Type>({
        width: usableW,
        filePath: "packages/ui-emacs/src/tui/Theme.ts",
        additions: 5,
        deletions: 3,
        lines: SAMPLE_DIFF,
        forceMode: model.diffMode,
        focused: true,
        theme
      })
      rootBlock = L.vstack([
        diffBlock,
        C.agentStripPanel<typeof Msg.Type>({
          width: usableW,
          sessions: AGENT_SESSIONS.slice(0, 2),
          selectedId: model.selectedAgentId,
          onSelect: (id) => Msg.SelectAgent({ id }),
          theme
        })
      ], { gap: 1, width: usableW })
    }

    return h.col.children(
      header,
      footer,
      h.row(""),
      ...L.renderBlock(h, rootBlock, "board")
    )
  }
})

await Effect.runPromise(
  Host.run(BoardApp, {}, {
    mountId: "tuiboard",
    surface: {
      kind: "buffer",
      name: "*Effect UI Board*",
      readOnly: true,
      display: "switch",
      majorMode: "effect-ui-mode",
      leftMargin: 3,
      rightMargin: 3,
      lineSpacing: 0,
      truncateLines: true,
      hlLine: false,
      lineNumbers: false,
      hideCursor: true
    }
  }).pipe(Effect.provide(Bridge.stdioLayer({ serverName: "effect-ui-board" })))
)
