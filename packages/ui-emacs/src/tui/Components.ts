/**
 * Tactile `tuiboard`-inspired UI primitives built on `@effect/ui-emacs/tui`
 * (`Theme` + 2D `Layout`): pills, status indicators, smooth progress bars,
 * Kanban cards, 24-hour agenda timelines, live coding agent strips, and
 * native Emacs header/mode-line chrome.
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"
import * as L from "./Layout.ts"
import { mix, type ThemeTokens } from "./Theme.ts"

export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "purple"

const toneColor = (tone: Tone, theme: ThemeTokens): string => {
  switch (tone) {
    case "accent": return theme.accent
    case "success": return theme.success
    case "warning": return theme.warning
    case "danger": return theme.danger
    case "purple": return theme.purple
    default: return theme.fgSecondary
  }
}

const pillFace = (tone: Tone, theme: ThemeTokens, solid = false): Emacs.FaceAttrs => {
  if (solid) {
    const bg = tone === "neutral" ? theme.pillActiveBg : toneColor(tone, theme)
    return {
      foreground: tone === "neutral" ? theme.fg : theme.accentFg,
      background: bg,
      weight: "bold"
    }
  }
  switch (tone) {
    case "accent": return theme.faces.pillWarning
    case "success": return theme.faces.pillSuccess
    case "warning": return theme.faces.pillWarning
    case "danger": return theme.faces.pillDanger
    case "purple": return {
      foreground: theme.purple,
      background: mix(theme.canvas, theme.purple, theme.isDark ? 0.18 : 0.14),
      weight: "semi-bold"
    }
    default: return theme.faces.pill
  }
}

/**
 * Clean inline pill (` text `) with subtle tinted background — no ASCII brackets.
 *
 * @since 0.1.0
 */
export const pill = <Msg = never>(
  text: string,
  theme: ThemeTokens,
  opts?: {
    readonly tone?: Tone | undefined
    readonly solid?: boolean | undefined
    readonly onPress?: Msg | undefined
    readonly helpEcho?: string | undefined
  }
): L.CellSpan<Msg> =>
  L.span(
    ` ${text} `,
    pillFace(opts?.tone ?? "neutral", theme, opts?.solid ?? false),
    opts?.onPress !== undefined || opts?.helpEcho !== undefined
      ? { onPress: opts?.onPress, helpEcho: opts?.helpEcho }
      : undefined
  )

/**
 * Smooth progress / capacity meter bar (`━━━╸────`).
 *
 * @since 0.1.0
 */
export const progressBar = <Msg = never>(
  percent: number,
  width: number,
  theme: ThemeTokens,
  opts?: {
    readonly tone?: Tone | undefined
    readonly style?: "line" | "block" | undefined
    readonly bg?: string | undefined
  }
): L.Line<Msg> => {
  const safeW = Math.max(2, width)
  const clamped = Math.max(0, Math.min(100, percent))
  const filled = Math.round((clamped / 100) * safeW)
  const empty = safeW - filled
  const color = toneColor(opts?.tone ?? "accent", theme)
  const bg = opts?.bg
  const fillChar = opts?.style === "block" ? "█" : "━"
  const trackChar = opts?.style === "block" ? "░" : "─"
  const out: L.CellSpan<Msg>[] = []
  if (filled > 0) {
    out.push(L.span(fillChar.repeat(filled), { foreground: color, ...(bg ? { background: bg } : {}) }))
  }
  if (empty > 0) {
    out.push(L.span(trackChar.repeat(empty), { foreground: theme.border, ...(bg ? { background: bg } : {}) }))
  }
  return out
}

export type AgentState = "working" | "waiting" | "ready" | "idle"

export const statusGlyph = (
  state: AgentState,
  theme: ThemeTokens
): { readonly glyph: string; readonly label: string; readonly color: string } => {
  switch (state) {
    case "working": return { glyph: "●", label: "working", color: theme.warning }
    case "waiting": return { glyph: "◐", label: "waiting", color: theme.purple }
    case "ready": return { glyph: "✓", label: "ready", color: theme.success }
    case "idle": return { glyph: "○", label: "idle", color: theme.fgSubtle }
  }
}

// --- Kanban Card ---

export interface KanbanCardItem {
  readonly id: string
  readonly title: string
  readonly priority?: "high" | "medium" | "low" | undefined
  readonly done?: boolean | undefined
  readonly tags?: ReadonlyArray<string> | undefined
  readonly estimate?: string | undefined
  readonly due?: string | undefined
  readonly overdue?: boolean | undefined
  readonly subtitle?: string | undefined
}

export const kanbanCard = <Msg>(opts: {
  readonly item: KanbanCardItem
  readonly width: number
  readonly selected: boolean
  readonly variant?: "accentBar" | "bordered" | undefined
  readonly onPress?: Msg | undefined
  readonly helpEcho?: string | undefined
  readonly theme: ThemeTokens
}): L.Block<Msg> => {
  const { item, width, selected, theme } = opts
  const innerW = Math.max(8, width - (opts.variant === "bordered" ? 4 : 3))
  const accentColor = item.done
    ? theme.success
    : item.priority === "high"
      ? theme.danger
      : item.priority === "medium"
        ? theme.warning
        : item.priority === "low"
          ? theme.link
          : theme.border

  const checkGlyph = item.done
    ? "✓ "
    : opts.variant === "bordered"
      ? (selected ? "▸ " : "● ")
      : (selected ? "▸ " : "· ")
  const checkFace: Emacs.FaceAttrs = {
    foreground: item.done
      ? theme.success
      : selected
        ? theme.accent
        : opts.variant === "bordered"
          ? accentColor
          : theme.fgSubtle,
    weight: selected || item.done ? "bold" : "normal"
  }
  const titleFace: Emacs.FaceAttrs = {
    foreground: item.done ? theme.fgMuted : theme.fg,
    weight: selected ? "bold" : "normal",
    ...(item.done ? { strikeThrough: true } : {})
  }

  const wrapped = L.wrapText(item.title, Math.max(4, innerW - 2))
  const lines: L.Line<Msg>[] = wrapped.slice(0, 2).map((txt, idx) =>
    idx === 0
      ? [L.span(checkGlyph, checkFace), L.span(txt, titleFace)]
      : [L.span("  ", checkFace), L.span(txt, titleFace)]
  )

  if (item.subtitle) {
    lines.push([L.span("  " + L.truncateText(item.subtitle, innerW - 2), { foreground: theme.fgMuted, slant: "italic" })])
  }

  const hasMeta = (item.tags && item.tags.length > 0) || item.estimate || item.due
  if (hasMeta) {
    const left: L.CellSpan<Msg>[] = [L.span("  ")]
    for (const tag of (item.tags ?? []).slice(0, 3)) {
      left.push(
        L.span(` #${tag} `, {
          foreground: theme.link,
          background: mix(selected ? theme.cardActiveBg : theme.cardBg, theme.link, theme.isDark ? 0.14 : 0.11)
        }),
        L.span(" ")
      )
    }
    const right: L.CellSpan<Msg>[] = []
    if (item.estimate) {
      right.push(L.span(item.estimate, { foreground: theme.fgMuted }))
    }
    if (item.due) {
      if (right.length > 0) right.push(L.span(" · ", { foreground: theme.fgSubtle }))
      right.push(
        L.span(item.due, {
          foreground: item.overdue ? theme.danger : theme.warning,
          weight: item.overdue ? "bold" : "normal"
        })
      )
    }
    lines.push(L.splitLine(left, right, innerW))
  }

  return L.card({
    width,
    lines,
    selected,
    accentColor,
    variant: opts.variant ?? "accentBar",
    onPress: opts.onPress,
    helpEcho: opts.helpEcho,
    theme
  })
}

// --- 24-Hour Agenda Timeline ---

export interface TimelineEvent {
  readonly id: string
  readonly startHour: number // e.g. 10.5 = 10:30
  readonly endHour: number   // e.g. 11.5 = 11:30
  readonly title: string
  readonly meta?: string | undefined
  readonly tone?: Tone | undefined
  readonly external?: boolean | undefined
}

const fmtHour = (h: number): string => `${String(Math.floor(h)).padStart(2, "0")}:00`

/**
 * Vertical time-blocking agenda panel inspired by `tuiboard`'s 24h view.
 *
 * @since 0.1.0
 */
export const timelinePanel = <Msg>(opts: {
  readonly width: number
  readonly startHour: number
  readonly endHour: number
  readonly nowHour: number
  readonly nowLabel: string
  readonly events: ReadonlyArray<TimelineEvent>
  readonly selectedEventId?: string | undefined
  readonly focused?: boolean | undefined
  readonly minHeight?: number | undefined
  readonly onSelectEvent?: ((id: string) => Msg) | undefined
  readonly theme: ThemeTokens
}): L.Block<Msg> => {
  const { width, startHour, endHour, nowHour, nowLabel, events, theme } = opts
  const contentW = Math.max(12, width - 4)
  const rulerW = 6 // "10:00 "
  const bodyW = Math.max(6, contentW - rulerW)
  const lines: L.Line<Msg>[] = []

  // Show two slots per hour (on-the-hour and :30) for crisp time-blocking clarity
  for (let slot = startHour * 2; slot < endHour * 2; slot++) {
    const slotStart = slot / 2
    const slotEnd = (slot + 1) / 2
    const isHour = slot % 2 === 0
    const isNowSlot = nowHour >= slotStart && nowHour < slotEnd

    const activeEvent = events.find((e) => slotStart >= e.startHour && slotStart < e.endHour)
    const isEventStart = activeEvent !== undefined && Math.abs(slotStart - activeEvent.startHour) < 0.01

    const timeLabel = isHour ? fmtHour(slotStart) : "  :30"
    const timeSpan = L.span(
      timeLabel + " ",
      isNowSlot
        ? { foreground: theme.danger, weight: "bold" }
        : { foreground: isHour ? theme.fgMuted : theme.fgSubtle }
    )

    if (activeEvent) {
      const tone = activeEvent.tone ?? (activeEvent.external ? "purple" : "accent")
      const barColor = toneColor(tone, theme)
      const isSel = opts.selectedEventId === activeEvent.id
      const blockBg = mix(theme.panelBg, barColor, isSel ? 0.24 : 0.13)
      const barSpan = L.span(isSel ? "█" : "┃", { foreground: barColor, background: blockBg, weight: "bold" })
      const innerW = Math.max(4, bodyW - 2)
      const click = opts.onSelectEvent ? opts.onSelectEvent(activeEvent.id) : undefined

      let rowContent: L.Line<Msg>
      if (isEventStart) {
        const prefix = isNowSlot ? "▶ " : ""
        const left = [
          ...(prefix ? [L.span(prefix, { foreground: theme.danger, background: blockBg, weight: "bold" })] : []),
          L.span(activeEvent.title, { foreground: theme.fg, background: blockBg, weight: "bold" })
        ]
        const right = isNowSlot
          ? [L.span(`NOW ${nowLabel}`, { foreground: theme.danger, background: blockBg, weight: "bold" })]
          : activeEvent.meta
            ? [L.span(activeEvent.meta, { foreground: theme.fgMuted, background: blockBg })]
            : []
        rowContent = L.splitLine(left, right, innerW, { bg: blockBg })
      } else if (isNowSlot) {
        rowContent = L.fitLine(
          [L.span(`▶ NOW ${nowLabel}`, { foreground: theme.danger, background: blockBg, weight: "bold" })],
          innerW,
          { bg: blockBg }
        )
      } else {
        rowContent = L.blankLine(innerW, blockBg)
      }

      const fullRow: L.Line<Msg> = [
        timeSpan,
        barSpan,
        L.span(" ", { background: blockBg }),
        ...rowContent
      ]
      lines.push(click !== undefined ? L.withInteraction(fullRow, { onPress: click }) : fullRow)
    } else if (isNowSlot) {
      const marker = `▶ ${nowLabel} `
      const ruleLen = Math.max(0, bodyW - L.displayWidth(marker))
      lines.push([
        timeSpan,
        L.span(marker, { foreground: theme.danger, weight: "bold" }),
        L.span("━".repeat(ruleLen), { foreground: theme.danger })
      ])
    } else {
      // Detect start of a free gap between events (>= 30m) and show a quiet hint.
      const prevSlot = (slot - 1) / 2
      const prevBusy = events.some((e) => prevSlot >= e.startHour && prevSlot < e.endHour)
      const nextEvent = events
        .filter((e) => e.startHour >= slotStart)
        .sort((a, b) => a.startHour - b.startHour)[0]
      const gapMins = nextEvent ? Math.round((nextEvent.startHour - slotStart) * 60) : 0
      const showGapHint = prevBusy && gapMins >= 30 && gapMins <= 180

      if (showGapHint) {
        const hint = `· ${gapMins}m open `
        const ruleLen = Math.max(0, bodyW - L.displayWidth(hint))
        lines.push([
          timeSpan,
          L.span(hint, { foreground: theme.fgSubtle, slant: "italic" }),
          L.span(isHour ? "┄".repeat(ruleLen) : " ".repeat(ruleLen), { foreground: theme.borderMuted })
        ])
      } else {
        const rule = isHour ? "┄".repeat(bodyW) : " ".repeat(bodyW)
        lines.push([
          timeSpan,
          L.span(rule, { foreground: theme.borderMuted })
        ])
      }
    }
  }

  return L.panel({
    width,
    lines,
    title: "Agenda · Today",
    titleRight: [L.span(` ${nowLabel} `, { foreground: theme.accent, weight: "bold" })],
    focused: opts.focused,
    minHeight: opts.minHeight,
    theme
  })
}

// --- Live Coding Agents Strip (`tuiboard` + `herdr` style) ---

export interface AgentSessionRow {
  readonly id: string
  readonly harness: string
  readonly state: AgentState
  readonly repo: string
  readonly branch: string
  readonly model: string
  readonly summary: string
  readonly elapsed: string
}

export const agentStripPanel = <Msg>(opts: {
  readonly width: number
  readonly sessions: ReadonlyArray<AgentSessionRow>
  readonly selectedId?: string | undefined
  readonly focused?: boolean | undefined
  readonly onSelect?: ((id: string) => Msg) | undefined
  readonly theme: ThemeTokens
}): L.Block<Msg> => {
  const { width, sessions, theme } = opts
  const contentW = Math.max(24, width - 4)

  const activeCount = sessions.filter((s) => s.state === "working" || s.state === "waiting").length
  const maxHarness = sessions.reduce((m, s) => Math.max(m, L.displayWidth(s.harness)), 4)
  const lines: L.Line<Msg>[] = sessions.map((s) => {
    const st = statusGlyph(s.state, theme)
    const isSel = opts.selectedId === s.id
    const rowBg = isSel ? theme.cardActiveBg : undefined
    const paddedHarness = s.harness.padEnd(maxHarness)
    const left: L.CellSpan<Msg>[] = [
      L.span(isSel ? "▸ " : "  ", { foreground: theme.accent, weight: "bold" }),
      L.span(`${st.glyph} `, { foreground: st.color, weight: "bold" }),
      L.span(L.truncateText(st.label, 7).padEnd(8), { foreground: st.color }),
      pill(paddedHarness, theme, { tone: s.state === "working" ? "warning" : s.state === "ready" ? "success" : "neutral" }),
      L.span("  "),
      L.span(`${s.repo}`, { foreground: theme.fg, weight: "bold" }),
      L.span(`:${s.branch} `, { foreground: theme.link }),
      L.span("· ", { foreground: theme.fgSubtle }),
      L.span(s.summary, { foreground: isSel ? theme.fg : theme.fgSecondary })
    ]
    const right: L.CellSpan<Msg>[] = [
      L.span(s.model, { foreground: theme.fgMuted }),
      L.span("  "),
      L.span(s.elapsed, { foreground: theme.fgSubtle })
    ]
    const row = L.splitLine(left, right, contentW, { bg: rowBg })
    return opts.onSelect ? L.withInteraction(row, { onPress: opts.onSelect(s.id) }) : row
  })

  return L.panel({
    width,
    lines: lines.length > 0 ? lines : [L.textLine("No active agent sessions", { foreground: theme.fgMuted })],
    title: "Live Agents",
    titleRight: [
      L.span(
        ` ${activeCount} active · ${sessions.length} total `,
        { foreground: activeCount > 0 ? theme.warning : theme.fgMuted }
      )
    ],
    focused: opts.focused,
    theme
  })
}

// --- Native Emacs Header & Mode-Line Chrome ---

export interface TabItem<Msg> {
  readonly id: string
  readonly label: string
  readonly keyHint?: string | undefined
  readonly active: boolean
  readonly onPress: Msg
}

/**
 * Clean `headerLine` view with brand title, segmented tab pills, and right status.
 *
 * @since 0.1.0
 */
export const headerChrome = <Msg>(
  h: Emacs.H<Msg>,
  opts: {
    readonly brand: string
    readonly tabs: ReadonlyArray<TabItem<Msg>>
    readonly rightStatus?: string | undefined
    readonly theme: ThemeTokens
  }
) => {
  const { theme } = opts
  const barBg = theme.modeLineBg
  const padBox = { lineWidth: [-1, 4] as const, color: barBg }
  return h.headerLine.face({ background: barBg, foreground: theme.modeLineFg, box: padBox }).children(
    h.span.face({ foreground: theme.accent, background: barBg, weight: "bold", box: padBox }).children(`  ◆ ${opts.brand}  `),
    h.span.face({ foreground: theme.border, background: barBg, box: padBox }).children("│  "),
    opts.tabs.map((tab, idx) =>
      h.span.key(`tab-${tab.id}`).children(
        idx > 0 ? h.span.face({ background: barBg, box: padBox }).children(" ") : "",
        h.span
          .face(
            tab.active
              ? { foreground: theme.accentFg, background: theme.accent, weight: "bold", underline: false, box: { lineWidth: [-1, 4], color: theme.accent } }
              : { foreground: theme.fgMuted, background: barBg, underline: false, box: padBox }
          )
          .on("press", tab.onPress)
          .children(tab.keyHint ? ` ${tab.keyHint} ${tab.label} ` : ` ${tab.label} `)
      )
    ),
    h.spacer.align("right"),
    opts.rightStatus && h.span.face({ foreground: theme.fgMuted, background: barBg, box: padBox }).children(`  ${opts.rightStatus}  `)
  )
}

export interface KeyLegendItem {
  readonly key: string
  readonly label: string
}

/**
 * Clean `modeLine` keybind footer bar (`h/l cols · j/k cards · ...`).
 *
 * @since 0.1.0
 */
export const modeLineChrome = <Msg>(
  h: Emacs.H<Msg>,
  opts: {
    readonly hints: ReadonlyArray<KeyLegendItem>
    readonly rightText?: string | undefined
    readonly theme: ThemeTokens
  }
) => {
  const { theme } = opts
  const barBg = theme.modeLineBg
  const padBox = { lineWidth: [-1, 4] as const, color: barBg }
  return h.modeLine.face({ background: barBg, foreground: theme.modeLineFg, box: padBox }).children(
    "  ",
    opts.hints.map((hint, idx) =>
      h.span.key(`hint-${idx}`).children(
        idx > 0 ? h.span.face({ foreground: theme.fgSubtle, background: barBg, box: padBox }).children("  ") : "",
        h.span.face({ foreground: theme.fg, background: theme.pillBg, weight: "bold", box: { lineWidth: [-1, 3], color: theme.pillBg } }).children(` ${hint.key} `),
        h.span.face({ foreground: theme.fgMuted, background: barBg, box: padBox }).children(` ${hint.label}`)
      )
    ),
    h.spacer.align("right"),
    opts.rightText && h.span.face({ foreground: theme.fgSubtle, background: barBg, box: padBox }).children(`  ${opts.rightText}  `)
  )
}

// --- Critique-Inspired Responsive Split / Unified Diff Panel ---

export interface DiffLine {
  readonly kind: "context" | "add" | "del" | "hunk"
  readonly oldNum?: number | undefined
  readonly newNum?: number | undefined
  readonly text: string
  readonly comment?: string | undefined
}

export interface DiffPanelOptions<Msg> {
  readonly width: number
  readonly filePath: string
  readonly additions: number
  readonly deletions: number
  readonly lines: ReadonlyArray<DiffLine>
  readonly forceMode?: "auto" | "split" | "unified" | undefined
  readonly focused?: boolean | undefined
  readonly theme: ThemeTokens
  readonly onPressLine?: ((index: number) => Msg) | undefined
}

/**
 * Responsive diff viewer inspired by `remorses/critique`:
 * renders side-by-side split view on wide viewports (`width >= 112`) and
 * automatically folds to a unified view on narrow splits, with theme-adaptive
 * tinted line fills that stay legible on both dark and light Emacs themes.
 *
 * @since 0.1.0
 */
export const diffPanel = <Msg>(opts: DiffPanelOptions<Msg>): L.Block<Msg> => {
  const { width, filePath, additions, deletions, lines: rawLines, theme } = opts
  const contentW = Math.max(24, width - 4)
  const useSplit =
    opts.forceMode === "split" ||
    (opts.forceMode !== "unified" && width >= 112)

  const addBg = mix(theme.panelBg, theme.success, theme.isDark ? 0.16 : 0.14)
  const delBg = mix(theme.panelBg, theme.danger, theme.isDark ? 0.17 : 0.14)
  const hunkBg = mix(theme.panelBg, theme.link, theme.isDark ? 0.13 : 0.10)
  const commentBg = mix(theme.panelBg, theme.purple, theme.isDark ? 0.15 : 0.11)

  const fmtNum = (n?: number) => (n !== undefined ? String(n).padStart(4) : "    ")

  const renderRows: L.Line<Msg>[] = []

  if (!useSplit) {
    // Unified layout
    for (let idx = 0; idx < rawLines.length; idx++) {
      const dl = rawLines[idx]
      if (dl.kind === "hunk") {
        renderRows.push(
          L.fitLine([L.span(` ${dl.text}`, { foreground: theme.link, background: hunkBg, weight: "bold" })], contentW, { bg: hunkBg })
        )
        continue
      }
      const bg = dl.kind === "add" ? addBg : dl.kind === "del" ? delBg : undefined
      const sign = dl.kind === "add" ? "+" : dl.kind === "del" ? "-" : " "
      const signColor = dl.kind === "add" ? theme.success : dl.kind === "del" ? theme.danger : theme.fgSubtle
      const row = L.fitLine(
        [
          L.span(`${fmtNum(dl.oldNum)} ${fmtNum(dl.newNum)} `, { foreground: theme.fgSubtle, ...(bg ? { background: bg } : {}) }),
          L.span("│ ", { foreground: theme.borderMuted, ...(bg ? { background: bg } : {}) }),
          L.span(`${sign} `, { foreground: signColor, weight: "bold", ...(bg ? { background: bg } : {}) }),
          L.span(dl.text, { foreground: theme.fg, ...(bg ? { background: bg } : {}) })
        ],
        contentW,
        { bg }
      )
      renderRows.push(opts.onPressLine ? L.withInteraction(row, { onPress: opts.onPressLine(idx) }) : row)
      if (dl.comment) {
        renderRows.push(
          L.fitLine(
            [
              L.span("           ", { background: commentBg }),
              L.span("▎ ", { foreground: theme.purple, background: commentBg, weight: "bold" }),
              L.span(dl.comment, { foreground: theme.fg, background: commentBg, slant: "italic" })
            ],
            contentW,
            { bg: commentBg }
          )
        )
      }
    }
  } else {
    // Side-by-side split layout (pairs consecutive del + add runs)
    const halfW = Math.floor((contentW - 3) / 2)
    const rightW = contentW - halfW - 3

    const formatSide = (
      sideW: number,
      num: number | undefined,
      sign: string,
      text: string,
      kind: "context" | "add" | "del" | "empty"
    ): L.Line<Msg> => {
      const bg = kind === "add" ? addBg : kind === "del" ? delBg : undefined
      const signColor = kind === "add" ? theme.success : kind === "del" ? theme.danger : theme.fgSubtle
      if (kind === "empty") return L.blankLine(sideW)
      return L.fitLine(
        [
          L.span(`${fmtNum(num)} `, { foreground: theme.fgSubtle, ...(bg ? { background: bg } : {}) }),
          L.span(`${sign} `, { foreground: signColor, weight: "bold", ...(bg ? { background: bg } : {}) }),
          L.span(text, { foreground: theme.fg, ...(bg ? { background: bg } : {}) })
        ],
        sideW,
        { bg }
      )
    }

    let i = 0
    while (i < rawLines.length) {
      const dl = rawLines[i]
      if (dl.kind === "hunk") {
        renderRows.push(
          L.fitLine([L.span(` ${dl.text}`, { foreground: theme.link, background: hunkBg, weight: "bold" })], contentW, { bg: hunkBg })
        )
        i++
        continue
      }
      if (dl.kind === "context") {
        renderRows.push([
          ...formatSide(halfW, dl.oldNum, " ", dl.text, "context"),
          L.span(" │ ", { foreground: theme.borderMuted }),
          ...formatSide(rightW, dl.newNum, " ", dl.text, "context")
        ])
        if (dl.comment) {
          renderRows.push(
            L.fitLine(
              [
                L.span("     ▎ ", { foreground: theme.purple, background: commentBg, weight: "bold" }),
                L.span(dl.comment, { foreground: theme.fg, background: commentBg, slant: "italic" })
              ],
              contentW,
              { bg: commentBg }
            )
          )
        }
        i++
        continue
      }
      // Collect contiguous del/add block and pair left vs right
      const dels: DiffLine[] = []
      const adds: DiffLine[] = []
      while (i < rawLines.length && (rawLines[i].kind === "del" || rawLines[i].kind === "add")) {
        if (rawLines[i].kind === "del") dels.push(rawLines[i])
        else adds.push(rawLines[i])
        i++
      }
      const rowsCount = Math.max(dels.length, adds.length)
      for (let r = 0; r < rowsCount; r++) {
        const d = dels[r]
        const a = adds[r]
        renderRows.push([
          ...(d ? formatSide(halfW, d.oldNum, "-", d.text, "del") : formatSide(halfW, undefined, " ", "", "empty")),
          L.span(" │ ", { foreground: theme.borderMuted }),
          ...(a ? formatSide(rightW, a.newNum, "+", a.text, "add") : formatSide(rightW, undefined, " ", "", "empty"))
        ])
        const cmt = a?.comment ?? d?.comment
        if (cmt) {
          renderRows.push(
            L.fitLine(
              [
                L.span("     ▎ ", { foreground: theme.purple, background: commentBg, weight: "bold" }),
                L.span(cmt, { foreground: theme.fg, background: commentBg, slant: "italic" })
              ],
              contentW,
              { bg: commentBg }
            )
          )
        }
      }
    }
  }

  return L.panel({
    width,
    lines: renderRows,
    title: filePath,
    titleRight: [
      L.span(` +${additions} `, { foreground: theme.success, weight: "bold" }),
      L.span(`-${deletions} `, { foreground: theme.danger, weight: "bold" }),
      L.span(`· ${useSplit ? "Split" : "Unified"} `, { foreground: theme.fgMuted })
    ],
    focused: opts.focused,
    paddingX: 1,
    paddingY: 0,
    theme
  })
}
