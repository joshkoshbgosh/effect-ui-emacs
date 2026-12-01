import { describe, expect, it } from "@effect/vitest"
import { Components as C, Layout as L, Theme } from "@effect/ui-emacs/tui"

describe("@effect/ui-emacs/tui primitives", () => {
  it("derives readable elevation & contrast tokens for both dark and light themes", () => {
    const dark = Theme.fromPalette({
      bg: "#282828",
      fg: "#ebdbb2",
      fgMuted: "#7c6f64",
      accent: "#fabd2f",
      success: "#b8bb26",
      warning: "#fabd2f",
      error: "#fb4934"
    })
    expect(dark.isDark).toBe(true)
    expect(dark.canvas).not.toBe(dark.panelBg)
    expect(dark.panelBg).not.toBe(dark.cardBg)
    expect(Theme.contrastRatio(dark.fgMuted, dark.cardBg)).toBeGreaterThanOrEqual(4.2)
    expect(Theme.contrastRatio(dark.accentFg, dark.accent)).toBeGreaterThanOrEqual(4.5)

    const light = Theme.fromPalette({
      bg: "#ffffff",
      fg: "#1d2021",
      fgMuted: "#928374",
      accent: "#b57614",
      success: "#79740e",
      warning: "#b57614",
      error: "#9d0006"
    })
    expect(light.isDark).toBe(false)
    expect(light.canvas).not.toBe(light.panelBg)
    expect(Theme.contrastRatio(light.fgMuted, light.cardBg)).toBeGreaterThanOrEqual(4.2)
    expect(Theme.contrastRatio(light.accentFg, light.accent)).toBeGreaterThanOrEqual(4.5)
  })

  it("maintains exact cell-width geometry across panels, cards, hstack, timeline, and agent strip", () => {
    const theme = Theme.defaultTheme
    const widths = L.solveWidths([{ weight: 1 }, { weight: 1 }, { fixed: 36 }], 120, 2)
    expect(widths.reduce((a, b) => a + b, 0) + 4).toBe(120)

    const card1 = C.kanbanCard({
      item: {
        id: "1",
        title: "Draft 2D cell-grid layout guide & live examples",
        priority: "high",
        tags: ["docs", "layout"],
        estimate: "15m",
        due: "Today",
        overdue: true
      },
      width: widths[0] - 4,
      selected: true,
      variant: "accentBar",
      theme
    })
    const card2 = C.kanbanCard({
      item: { id: "2", title: "Short task", priority: "low", done: true },
      width: widths[1] - 4,
      selected: false,
      variant: "bordered",
      theme
    })

    const col1 = L.panel({ width: widths[0], lines: card1.lines, title: "Now", minHeight: 12, focused: true, theme })
    const col2 = L.panel({ width: widths[1], lines: card2.lines, title: "Done", minHeight: 12, theme })
    const agenda = C.timelinePanel({
      width: widths[2],
      startHour: 10,
      endHour: 15,
      nowHour: 10.4,
      nowLabel: "10:25",
      events: [{ id: "e1", startHour: 10.5, endHour: 11.5, title: "Design Sprint", meta: "60m" }],
      minHeight: 12,
      theme
    })

    const row = L.hstack([col1, col2, agenda], { gap: 2 })
    expect(row.width).toBe(120)
    for (const line of row.lines) {
      expect(L.lineWidth(line)).toBe(120)
    }

    const agents = C.agentStripPanel({
      width: 120,
      sessions: [
        { id: "a1", harness: "codex", state: "working", repo: "acme-app", branch: "main", model: "auto", summary: "Polishing", elapsed: "2m" }
      ],
      theme
    })
    expect(agents.width).toBe(120)
    for (const line of agents.lines) {
      expect(L.lineWidth(line)).toBe(120)
    }

    const diffLines: ReadonlyArray<C.DiffLine> = [
      { kind: "hunk", text: "@@ -1,3 +1,3 @@" },
      { kind: "context", oldNum: 1, newNum: 1, text: "const a = 1" },
      { kind: "del", oldNum: 2, text: "const b = 2" },
      { kind: "add", newNum: 2, text: "const b = 3", comment: "Cleaner" }
    ]
    const splitDiff = C.diffPanel({ width: 120, filePath: "a.ts", additions: 1, deletions: 1, lines: diffLines, theme })
    expect(splitDiff.width).toBe(120)
    for (const line of splitDiff.lines) expect(L.lineWidth(line)).toBe(120)

    const unifiedDiff = C.diffPanel({ width: 80, filePath: "a.ts", additions: 1, deletions: 1, lines: diffLines, theme })
    expect(unifiedDiff.width).toBe(80)
    for (const line of unifiedDiff.lines) expect(L.lineWidth(line)).toBe(80)
  })
})
