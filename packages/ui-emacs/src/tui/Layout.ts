/**
 * Pure TypeScript 2D cell-grid layout primitives for `@effect/ui-emacs`.
 *
 * Computes exact monospace column geometry (just like OpenTUI / Ratatui) so
 * side-by-side panels, Kanban columns, rounded cards, right-aligned badges,
 * and split timelines align to the exact character while preserving per-span
 * Emacs faces, click events, tooltips, and keymaps.
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"
import type { ThemeTokens } from "./Theme.ts"

export interface CellSpan<Msg> {
  readonly text: string
  readonly face?: Emacs.FaceSpec | undefined
  readonly onPress?: Msg | undefined
  readonly helpEcho?: string | undefined
  readonly keymap?: Readonly<Record<string, Msg>> | undefined
}

export type Line<Msg> = ReadonlyArray<CellSpan<Msg>>

export interface Block<Msg> {
  readonly width: number
  readonly lines: ReadonlyArray<Line<Msg>>
}

export interface BorderChars {
  readonly tl: string
  readonly tr: string
  readonly bl: string
  readonly br: string
  readonly h: string
  readonly v: string
}

export const ROUNDED: BorderChars = { tl: "╭", tr: "╮", bl: "╰", br: "╯", h: "─", v: "│" }
export const SHARP: BorderChars = { tl: "┌", tr: "┐", bl: "└", br: "┘", h: "─", v: "│" }
export const HEAVY: BorderChars = { tl: "┏", tr: "┓", bl: "┗", br: "┛", h: "━", v: "┃" }

// --- Display Width & Text Shaping ---

const isWideCodePoint = (cp: number): boolean =>
  (cp >= 0x1100 && cp <= 0x115f) ||
  (cp >= 0x2e80 && cp <= 0x303e) ||
  (cp >= 0x3040 && cp <= 0xa4cf) ||
  (cp >= 0xac00 && cp <= 0xd7a3) ||
  (cp >= 0xf900 && cp <= 0xfaff) ||
  (cp >= 0xfe10 && cp <= 0xfe6f) ||
  (cp >= 0xff00 && cp <= 0xff60) ||
  (cp >= 0x1f300 && cp <= 0x1faff)

const isZeroWidth = (cp: number): boolean =>
  (cp >= 0x0300 && cp <= 0x036f) ||
  (cp >= 0x200b && cp <= 0x200f) ||
  cp === 0xfe0f ||
  cp === 0xfe0e

/**
 * Compute visual monospace column width of a string.
 *
 * @since 0.1.0
 */
export const displayWidth = (str: string): number => {
  let width = 0
  for (const ch of str) {
    const cp = ch.codePointAt(0)!
    if (isZeroWidth(cp)) continue
    width += isWideCodePoint(cp) ? 2 : 1
  }
  return width
}

export const lineWidth = <Msg>(line: Line<Msg>): number => {
  let w = 0
  for (const s of line) w += displayWidth(s.text)
  return w
}

/**
 * Truncate string to at most `maxWidth` cells with an ellipsis if needed.
 *
 * @since 0.1.0
 */
export const truncateText = (str: string, maxWidth: number): string => {
  if (maxWidth <= 0) return ""
  if (displayWidth(str) <= maxWidth) return str
  if (maxWidth === 1) return "…"
  let out = ""
  let w = 0
  for (const ch of str) {
    const cp = ch.codePointAt(0)!
    const cw = isZeroWidth(cp) ? 0 : isWideCodePoint(cp) ? 2 : 1
    if (w + cw > maxWidth - 1) break
    out += ch
    w += cw
  }
  return out + "…"
}

/**
 * Word-wrap a paragraph to fit within `width` cells.
 *
 * @since 0.1.0
 */
export const wrapText = (text: string, width: number): ReadonlyArray<string> => {
  const safeWidth = Math.max(1, width)
  const result: string[] = []
  for (const rawLine of text.split("\n")) {
    if (rawLine.length === 0) {
      result.push("")
      continue
    }
    const words = rawLine.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      result.push("")
      continue
    }
    let current = ""
    let currentW = 0
    for (const word of words) {
      const ww = displayWidth(word)
      if (currentW === 0) {
        if (ww <= safeWidth) {
          current = word
          currentW = ww
        } else {
          result.push(truncateText(word, safeWidth))
        }
      } else if (currentW + 1 + ww <= safeWidth) {
        current += " " + word
        currentW += 1 + ww
      } else {
        result.push(current)
        if (ww <= safeWidth) {
          current = word
          currentW = ww
        } else {
          result.push(truncateText(word, safeWidth))
          current = ""
          currentW = 0
        }
      }
    }
    if (currentW > 0) result.push(current)
  }
  return result
}

// --- Span & Line Builders ---

export const span = <Msg = never>(
  text: string,
  face?: Emacs.FaceSpec,
  extra?: Omit<CellSpan<Msg>, "text" | "face">
): CellSpan<Msg> => ({
  text,
  ...(face !== undefined ? { face } : {}),
  ...extra
})

export const textLine = <Msg = never>(
  text: string,
  face?: Emacs.FaceSpec
): Line<Msg> => [span(text, face)]

export const blankLine = <Msg = never>(
  width: number,
  bg?: string
): Line<Msg> => [
  span(" ".repeat(Math.max(0, width)), bg ? { background: bg } : undefined)
]

const mergeBg = (
  face: Emacs.FaceSpec | undefined,
  bg: string | undefined
): Emacs.FaceSpec | undefined => {
  if (!bg) return face
  if (face === undefined) return { background: bg }
  if (typeof face === "string") return [face, { background: bg }]
  if (Array.isArray(face)) {
    const hasBg = face.some((f) => typeof f === "object" && f !== null && "background" in f && f.background)
    return hasBg ? face : [...face, { background: bg }]
  }
  const attrs = face as Emacs.FaceAttrs
  return attrs.background ? attrs : { ...attrs, background: bg }
}

export const withBg = <Msg>(line: Line<Msg>, bg: string | undefined): Line<Msg> =>
  bg ? line.map((s) => ({ ...s, face: mergeBg(s.face, bg) })) : line

export const withInteraction = <Msg>(
  line: Line<Msg>,
  extra: {
    readonly onPress?: Msg | undefined
    readonly helpEcho?: string | undefined
    readonly keymap?: Readonly<Record<string, Msg>> | undefined
  }
): Line<Msg> =>
  line.map((s) => ({
    ...s,
    onPress: s.onPress ?? extra.onPress,
    helpEcho: s.helpEcho ?? extra.helpEcho,
    keymap: s.keymap ?? extra.keymap
  }))

/**
 * Clamp and pad a line to an exact visual width.
 *
 * @since 0.1.0
 */
export const fitLine = <Msg>(
  line: Line<Msg>,
  width: number,
  opts?: { readonly bg?: string | undefined; readonly align?: "left" | "right" | "center" | undefined }
): Line<Msg> => {
  const target = Math.max(0, width)
  const bg = opts?.bg
  const out: CellSpan<Msg>[] = []
  let used = 0

  for (const s of line) {
    if (used >= target) break
    const w = displayWidth(s.text)
    if (used + w <= target) {
      out.push(bg ? { ...s, face: mergeBg(s.face, bg) } : s)
      used += w
    } else {
      const rem = target - used
      if (rem > 0) {
        const sliced = truncateText(s.text, rem)
        out.push({ ...s, text: sliced, face: mergeBg(s.face, bg) })
        used += displayWidth(sliced)
      }
      break
    }
  }

  const pad = Math.max(0, target - used)
  if (pad === 0) return out

  const padFace = bg ? { background: bg } : undefined
  const align = opts?.align ?? "left"
  if (align === "right") {
    return [span(" ".repeat(pad), padFace), ...out]
  }
  if (align === "center") {
    const leftPad = Math.floor(pad / 2)
    const rightPad = pad - leftPad
    return [
      ...(leftPad > 0 ? [span(" ".repeat(leftPad), padFace)] : []),
      ...out,
      ...(rightPad > 0 ? [span(" ".repeat(rightPad), padFace)] : [])
    ]
  }
  return [...out, span(" ".repeat(pad), padFace)]
}

/**
 * Place `left` spans on the left and `right` spans flush-right within `width`.
 *
 * @since 0.1.0
 */
export const splitLine = <Msg>(
  left: Line<Msg>,
  right: Line<Msg>,
  width: number,
  opts?: { readonly bg?: string | undefined; readonly minGap?: number | undefined }
): Line<Msg> => {
  const target = Math.max(0, width)
  const minGap = opts?.minGap ?? 1
  const rightW = lineWidth(right)
  const bg = opts?.bg
  const fillFace = bg ? { background: bg } : undefined

  if (rightW >= target) {
    return fitLine(right, target, { bg })
  }
  const maxLeft = Math.max(0, target - rightW - minGap)
  const fittedLeft = fitLine(left, Math.min(lineWidth(left), maxLeft), { bg })
  const leftW = lineWidth(fittedLeft)
  const gap = Math.max(0, target - leftW - rightW)
  return [
    ...fittedLeft,
    ...(gap > 0 ? [span(" ".repeat(gap), fillFace)] : []),
    ...withBg(right, bg)
  ]
}

// --- Column Width Solver ---

export type ColumnSpec =
  | { readonly fixed: number }
  | { readonly weight: number; readonly min?: number | undefined; readonly max?: number | undefined }

/**
 * Distribute `totalWidth` across column specs with `gap` cells between columns.
 *
 * @since 0.1.0
 */
export const solveWidths = (
  specs: ReadonlyArray<ColumnSpec>,
  totalWidth: number,
  gap = 1
): ReadonlyArray<number> => {
  if (specs.length === 0) return []
  const usable = Math.max(specs.length, totalWidth - gap * (specs.length - 1))
  const widths = new Array<number>(specs.length).fill(0)
  let remaining = usable
  const flexIndices: number[] = []

  specs.forEach((spec, idx) => {
    if ("fixed" in spec) {
      const w = Math.max(1, Math.min(spec.fixed, remaining))
      widths[idx] = w
      remaining -= w
    } else {
      flexIndices.push(idx)
    }
  })

  if (flexIndices.length > 0) {
    const totalWeight = flexIndices.reduce(
      (sum, idx) => sum + Math.max(0.01, (specs[idx] as { weight: number }).weight),
      0
    )
    let distributed = 0
    flexIndices.forEach((idx, pos) => {
      const spec = specs[idx] as { weight: number; min?: number; max?: number }
      const raw =
        pos === flexIndices.length - 1
          ? remaining - distributed
          : Math.floor((remaining * spec.weight) / totalWeight)
      const clamped = Math.max(spec.min ?? 4, spec.max !== undefined ? Math.min(spec.max, raw) : raw)
      widths[idx] = clamped
      distributed += clamped
    })
  }

  return widths
}

// --- 2D Containers (Panel, Card, HStack, VStack) ---

export interface PanelOptions<Msg> {
  readonly width: number
  readonly lines: ReadonlyArray<Line<Msg>>
  readonly title?: string | undefined
  readonly titleLeft?: Line<Msg> | undefined
  readonly titleRight?: Line<Msg> | undefined
  readonly focused?: boolean | undefined
  readonly borderStyle?: BorderChars | undefined
  readonly borderColor?: string | undefined
  readonly bg?: string | undefined
  readonly paddingX?: number | undefined
  readonly paddingY?: number | undefined
  readonly minHeight?: number | undefined
  readonly onHeaderPress?: Msg | undefined
  readonly theme: ThemeTokens
}

/**
 * Framed TUI panel (`╭─ Title ──── meta ─╮`) with exact cell width and padding.
 *
 * @since 0.1.0
 */
export const panel = <Msg>(opts: PanelOptions<Msg>): Block<Msg> => {
  const width = Math.max(6, opts.width)
  const chars = opts.borderStyle ?? ROUNDED
  const padX = opts.paddingX ?? 1
  const padY = opts.paddingY ?? 0
  const innerWidth = Math.max(1, width - 2)
  const contentWidth = Math.max(1, innerWidth - padX * 2)
  const bg = opts.bg ?? opts.theme.panelBg
  const borderFg = opts.borderColor ?? (opts.focused ? opts.theme.borderFocus : opts.theme.border)
  const borderFace: Emacs.FaceAttrs = {
    foreground: borderFg,
    background: bg,
    ...(opts.focused ? { weight: "bold" } : {})
  }
  const titleFace: Emacs.FaceAttrs = {
    foreground: opts.focused ? opts.theme.accent : opts.theme.fg,
    background: bg,
    weight: "bold"
  }

  // Build top border with embedded titleLeft / titleRight
  const leftTitle: Line<Msg> = opts.titleLeft
    ? withBg(opts.titleLeft, bg)
    : opts.title
      ? [span(` ${opts.title} `, titleFace, opts.onHeaderPress !== undefined ? { onPress: opts.onHeaderPress } : undefined)]
      : []
  const rightTitle: Line<Msg> = opts.titleRight ? withBg(opts.titleRight, bg) : []

  const topLead = leftTitle.length > 0 ? chars.h : ""
  const topTrail = rightTitle.length > 0 ? chars.h : ""
  const leftW = lineWidth(leftTitle)
  const rightW = lineWidth(rightTitle)
  const fixedW = displayWidth(topLead) + leftW + rightW + displayWidth(topTrail)

  let topInner: Line<Msg>
  if (fixedW <= innerWidth) {
    const fill = innerWidth - fixedW
    topInner = [
      ...(topLead ? [span(topLead, borderFace)] : []),
      ...leftTitle,
      ...(fill > 0 ? [span(chars.h.repeat(fill), borderFace)] : []),
      ...rightTitle,
      ...(topTrail ? [span(topTrail, borderFace)] : [])
    ]
  } else {
    topInner = fitLine([...leftTitle, ...rightTitle], innerWidth, { bg })
  }

  const topLine: Line<Msg> = [
    span(chars.tl, borderFace),
    ...topInner,
    span(chars.tr, borderFace)
  ]

  const padStr = " ".repeat(padX)
  const padSpan = padX > 0 ? [span(padStr, { background: bg })] : []
  const emptyRow: Line<Msg> = [
    span(chars.v, borderFace),
    span(" ".repeat(innerWidth), { background: bg }),
    span(chars.v, borderFace)
  ]

  const bodyRows: Line<Msg>[] = []
  for (let i = 0; i < padY; i++) bodyRows.push(emptyRow)
  for (const raw of opts.lines) {
    bodyRows.push([
      span(chars.v, borderFace),
      ...padSpan,
      ...fitLine(raw, contentWidth, { bg }),
      ...padSpan,
      span(chars.v, borderFace)
    ])
  }
  for (let i = 0; i < padY; i++) bodyRows.push(emptyRow)

  const targetBodyRows = opts.minHeight !== undefined ? Math.max(bodyRows.length, opts.minHeight - 2) : bodyRows.length
  while (bodyRows.length < targetBodyRows) {
    bodyRows.push(emptyRow)
  }

  const bottomLine: Line<Msg> = [
    span(chars.bl + chars.h.repeat(innerWidth) + chars.br, borderFace)
  ]

  return {
    width,
    lines: [topLine, ...bodyRows, bottomLine]
  }
}

export interface CardOptions<Msg> {
  readonly width: number
  readonly lines: ReadonlyArray<Line<Msg>>
  readonly selected?: boolean | undefined
  readonly accentColor?: string | undefined
  readonly variant?: "accentBar" | "bordered" | undefined
  readonly onPress?: Msg | undefined
  readonly helpEcho?: string | undefined
  readonly keymap?: Readonly<Record<string, Msg>> | undefined
  readonly theme: ThemeTokens
}

/**
 * Tactile card block for Kanban items, focus steps, and info tiles.
 *
 * - `"accentBar"` (default): sleek tinted fill with a colored left stripe (`▎`).
 * - `"bordered"`: rounded inner frame (`╭─╮│╰─╯`) with focus border highlight.
 *
 * @since 0.1.0
 */
export const card = <Msg>(opts: CardOptions<Msg>): Block<Msg> => {
  const width = Math.max(6, opts.width)
  const bg = opts.selected ? opts.theme.cardActiveBg : opts.theme.cardBg
  const stripeColor = opts.selected
    ? opts.theme.accent
    : opts.accentColor ?? opts.theme.border
  const interaction = {
    onPress: opts.onPress,
    helpEcho: opts.helpEcho,
    keymap: opts.keymap
  }

  if (opts.variant === "bordered") {
    const framed = panel({
      width,
      lines: opts.lines,
      focused: opts.selected,
      // Keep unselected bordered cards calm with muted hairlines; light up
      // the full perimeter only when selected (like tuiboard).
      borderColor: opts.selected ? opts.theme.accent : opts.theme.border,
      bg,
      paddingX: 1,
      paddingY: 0,
      theme: opts.theme
    })
    return {
      width: framed.width,
      lines: framed.lines.map((l) => withInteraction(l, interaction))
    }
  }

  // Sleek left-accent-bar card: `▎ <content> ` on tinted background
  const innerWidth = Math.max(1, width - 3)
  const barFace: Emacs.FaceAttrs = {
    foreground: stripeColor,
    background: bg,
    weight: opts.selected ? "bold" : "normal"
  }
  const padFace: Emacs.FaceAttrs = { background: bg }
  const out: Line<Msg>[] = opts.lines.map((raw) =>
    withInteraction(
      [
        span("▎", barFace),
        span(" ", padFace),
        ...fitLine(raw, innerWidth, { bg }),
        span(" ", padFace)
      ],
      interaction
    )
  )

  return { width, lines: out }
}

/**
 * Stack blocks vertically with an optional blank-line gap.
 *
 * @since 0.1.0
 */
export const vstack = <Msg>(
  blocks: ReadonlyArray<Block<Msg>>,
  opts?: { readonly gap?: number | undefined; readonly width?: number | undefined; readonly bg?: string | undefined }
): Block<Msg> => {
  const gap = opts?.gap ?? 0
  const width = opts?.width ?? blocks.reduce((m, b) => Math.max(m, b.width), 0)
  const lines: Line<Msg>[] = []

  blocks.forEach((b, idx) => {
    if (idx > 0) {
      for (let g = 0; g < gap; g++) lines.push(blankLine(width, opts?.bg))
    }
    for (const l of b.lines) {
      lines.push(b.width === width ? l : fitLine(l, width, { bg: opts?.bg }))
    }
  })

  return { width, lines }
}

/**
 * Place blocks horizontally side-by-side with exact cell gutters.
 *
 * @since 0.1.0
 */
export const hstack = <Msg>(
  blocks: ReadonlyArray<Block<Msg>>,
  opts?: { readonly gap?: number | undefined; readonly bg?: string | undefined }
): Block<Msg> => {
  if (blocks.length === 0) return { width: 0, lines: [] }
  const gap = opts?.gap ?? 1
  const gapSpan = gap > 0 ? [span(" ".repeat(gap), opts?.bg ? { background: opts.bg } : undefined)] : []
  const maxLines = blocks.reduce((m, b) => Math.max(m, b.lines.length), 0)
  const totalWidth =
    blocks.reduce((sum, b) => sum + b.width, 0) + gap * Math.max(0, blocks.length - 1)

  const lines: Line<Msg>[] = []
  for (let row = 0; row < maxLines; row++) {
    const merged: CellSpan<Msg>[] = []
    blocks.forEach((block, idx) => {
      if (idx > 0 && gapSpan.length > 0) merged.push(...gapSpan)
      const line = block.lines[row]
      if (line) {
        merged.push(...line)
      } else {
        merged.push(...blankLine<Msg>(block.width, opts?.bg))
      }
    })
    lines.push(merged)
  }

  return { width: totalWidth, lines }
}

// --- Renderer Bridge to `@effect/ui-emacs` ---

const renderSpan = <Msg>(
  h: Emacs.H<Msg>,
  s: CellSpan<Msg>,
  key: string
) => {
  // Always use `h.span` (never `h.button`) so clickable TUI cells never inherit
  // Emacs's built-in underlined `button` face; `effect-ui-dom` still wires
  // `mouse-1`, `RET`, and `mouse-face` for any node with `on("press", ...)`.
  let builder = h.span.key(key)
  if (s.face !== undefined) builder = builder.face(s.face)
  if (s.onPress !== undefined) builder = builder.on("press", s.onPress)
  if (s.helpEcho !== undefined) builder = builder.helpEcho(s.helpEcho)
  if (s.keymap !== undefined) builder = builder.keymap(s.keymap)
  return builder.children(s.text)
}

/**
 * Render a 2D `Block<Msg>` into `@effect/ui-emacs` `h.row` elements.
 *
 * @since 0.1.0
 */
export const renderBlock = <Msg>(
  h: Emacs.H<Msg>,
  block: Block<Msg>,
  keyPrefix = "b"
) =>
  block.lines.map((line, rIdx) =>
    h.row.key(`${keyPrefix}-${rIdx}`).children(
      line.map((s, cIdx) => renderSpan(h, s, `${keyPrefix}-${rIdx}-${cIdx}`))
    )
  )
