/**
 * Semantic theme tokens derived automatically from the live Emacs theme
 * palette (`EmacsSubscription.onThemeChange`), with warm dark Gruvbox-inspired
 * defaults and WCAG-aware contrast adjustment.
 *
 * @since 0.1.0
 */
import type * as Emacs from "../Emacs.ts"
import type { ThemePalette } from "../EmacsSubscription.ts"

export interface ThemeTokens {
  readonly isDark: boolean
  readonly canvas: string
  readonly panelBg: string
  readonly cardBg: string
  readonly cardActiveBg: string
  readonly pillBg: string
  readonly pillActiveBg: string
  readonly border: string
  readonly borderMuted: string
  readonly borderFocus: string
  readonly fg: string
  readonly fgSecondary: string
  readonly fgMuted: string
  readonly fgSubtle: string
  readonly accent: string
  readonly accentFg: string
  readonly accentAlt: string
  readonly link: string
  readonly purple: string
  readonly success: string
  readonly warning: string
  readonly danger: string
  readonly modeLineBg: string
  readonly modeLineFg: string
  readonly faces: {
    readonly title: Emacs.FaceAttrs
    readonly heading: Emacs.FaceAttrs
    readonly body: Emacs.FaceAttrs
    readonly secondary: Emacs.FaceAttrs
    readonly muted: Emacs.FaceAttrs
    readonly subtle: Emacs.FaceAttrs
    readonly border: Emacs.FaceAttrs
    readonly borderMuted: Emacs.FaceAttrs
    readonly borderFocus: Emacs.FaceAttrs
    readonly accent: Emacs.FaceAttrs
    readonly success: Emacs.FaceAttrs
    readonly warning: Emacs.FaceAttrs
    readonly danger: Emacs.FaceAttrs
    readonly purple: Emacs.FaceAttrs
    readonly pill: Emacs.FaceAttrs
    readonly pillAccent: Emacs.FaceAttrs
    readonly pillSuccess: Emacs.FaceAttrs
    readonly pillWarning: Emacs.FaceAttrs
    readonly pillDanger: Emacs.FaceAttrs
    readonly keyCap: Emacs.FaceAttrs
  }
}

interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
}

const HEX_RE = /^#([0-9a-fA-F]{6})$/

export const parseHex = (hex: string | null | undefined): Rgb | null => {
  if (!hex) return null
  const m = HEX_RE.exec(hex.trim())
  if (!m) return null
  const n = Number.parseInt(m[1], 16)
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff }
}

const toHex = ({ r, g, b }: Rgb): string =>
  "#" +
  [r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
    .join("")

export const mix = (a: string, b: string, ratio: number): string => {
  const ca = parseHex(a)
  const cb = parseHex(b)
  if (!ca || !cb) return a
  const t = Math.max(0, Math.min(1, ratio))
  return toHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t
  })
}

const channelLum = (c: number): number => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export const relativeLuminance = (hex: string): number => {
  const c = parseHex(hex)
  if (!c) return 0
  return 0.2126 * channelLum(c.r) + 0.7152 * channelLum(c.g) + 0.0722 * channelLum(c.b)
}

export const contrastRatio = (a: string, b: string): number => {
  const la = relativeLuminance(a)
  const lb = relativeLuminance(b)
  const hi = Math.max(la, lb)
  const lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

export const ensureReadable = (fg: string, bg: string, target: string, minRatio = 4.5): string => {
  if (contrastRatio(fg, bg) >= minRatio) return fg
  for (let step = 0.15; step <= 1.0; step += 0.15) {
    const candidate = mix(fg, target, step)
    if (contrastRatio(candidate, bg) >= minRatio) return candidate
  }
  return target
}

const pickHex = (value: string | null | undefined, fallback: string): string =>
  parseHex(value) ? value!.trim() : fallback

/**
 * Derive a full semantic token set from an Emacs theme palette (or defaults).
 *
 * @since 0.1.0
 */
export const fromPalette = (palette?: ThemePalette | null): ThemeTokens => {
  const canvas = pickHex(palette?.bg, "#282828")
  const fg = pickHex(palette?.fg, "#ebdbb2")
  const isDark = relativeLuminance(canvas) < 0.45

  const panelBg = mix(canvas, fg, isDark ? 0.035 : 0.03)
  const cardBg = mix(canvas, fg, isDark ? 0.075 : 0.065)
  const cardActiveBg = pickHex(palette?.bgElevated, mix(canvas, fg, isDark ? 0.135 : 0.115))
  const pillBg = mix(canvas, fg, isDark ? 0.12 : 0.10)
  const pillActiveBg = pickHex(palette?.bgActive, mix(canvas, fg, isDark ? 0.19 : 0.16))

  const rawBorder = pickHex(palette?.border, mix(canvas, fg, isDark ? 0.28 : 0.24))
  const border = ensureReadable(rawBorder, panelBg, fg, 1.9)
  const borderMuted = ensureReadable(mix(canvas, fg, isDark ? 0.16 : 0.14), panelBg, fg, 1.35)

  const accent = pickHex(palette?.accent, "#fabd2f")
  const accentAlt = pickHex(palette?.accentAlt, "#fe8019")
  const link = pickHex(palette?.link, "#83a598")
  const purple = pickHex(palette?.purple, "#d3869b")
  const success = pickHex(palette?.success, "#b8bb26")
  const warning = pickHex(palette?.warning, "#fabd2f")
  const danger = pickHex(palette?.error, "#fb4934")

  const borderFocus = accent
  const preferDarkText = contrastRatio("#000000", accent) >= contrastRatio("#ffffff", accent)
  const accentFg = ensureReadable(
    preferDarkText ? "#1d2021" : "#fbf1c7",
    accent,
    preferDarkText ? "#000000" : "#ffffff",
    4.5
  )

  const rawMuted = pickHex(palette?.fgMuted, mix(fg, canvas, 0.35))
  const fgMuted = ensureReadable(rawMuted, cardBg, fg, 4.2)
  const fgSecondary = mix(fg, canvas, 0.2)
  const fgSubtle = mix(fg, canvas, 0.5)

  const modeLineBg = pickHex(palette?.modeLineBg, mix(canvas, fg, 0.08))
  const modeLineFg = pickHex(palette?.modeLineFg, fgSecondary)

  const pillSurface = (tone: string): Emacs.FaceAttrs => ({
    foreground: ensureReadable(tone, mix(canvas, tone, isDark ? 0.18 : 0.14), fg, 4.5),
    background: mix(canvas, tone, isDark ? 0.18 : 0.14),
    weight: "semi-bold"
  })

  return {
    isDark,
    canvas,
    panelBg,
    cardBg,
    cardActiveBg,
    pillBg,
    pillActiveBg,
    border,
    borderMuted,
    borderFocus,
    fg,
    fgSecondary,
    fgMuted,
    fgSubtle,
    accent,
    accentFg,
    accentAlt,
    link,
    purple,
    success,
    warning,
    danger,
    modeLineBg,
    modeLineFg,
    faces: {
      title: { foreground: fg, weight: "bold", height: 1.15 },
      heading: { foreground: fg, weight: "bold" },
      body: { foreground: fg },
      secondary: { foreground: fgSecondary },
      muted: { foreground: fgMuted },
      subtle: { foreground: fgSubtle },
      border: { foreground: border },
      borderMuted: { foreground: borderMuted },
      borderFocus: { foreground: borderFocus, weight: "bold" },
      accent: { foreground: accent, weight: "bold" },
      success: { foreground: success },
      warning: { foreground: warning },
      danger: { foreground: danger },
      purple: { foreground: purple },
      pill: { foreground: fgSecondary, background: pillBg },
      pillAccent: { foreground: accentFg, background: accent, weight: "bold" },
      pillSuccess: pillSurface(success),
      pillWarning: pillSurface(warning),
      pillDanger: pillSurface(danger),
      keyCap: { foreground: fg, background: pillBg, weight: "bold" }
    }
  }
}

export const defaultTheme: ThemeTokens = fromPalette(null)
