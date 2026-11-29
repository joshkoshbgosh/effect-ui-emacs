import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import * as EmacsCommand from "@effect/ui-emacs/EmacsCommand"
import * as EmacsSubscription from "@effect/ui-emacs/EmacsSubscription"
import { Button, Separator } from "@effect/ui-emacs/kit"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import { ComposedAppStory } from "./stories/ComposedAppStory.ts"
import { ControlsStory } from "./stories/ControlsStory.ts"
import { DisclosureNavStory } from "./stories/DisclosureNavStory.ts"
import { EmacsNativeStory } from "./stories/EmacsNativeStory.ts"
import { FormsStory } from "./stories/FormsStory.ts"
import { ListsDatesStory } from "./stories/ListsDatesStory.ts"
import { OverlaysStory } from "./stories/OverlaysStory.ts"
import { PrimitivesStory } from "./stories/PrimitivesStory.ts"
import { SelectionStory } from "./stories/SelectionStory.ts"
import {
  STORY_CATALOG,
  StoryId,
  type StoryMeta
} from "./StoryTypes.ts"

const ActionLogEntry = Schema.Struct({
  id: Schema.Number,
  time: Schema.String,
  story: StoryId,
  component: Schema.String,
  event: Schema.String,
  detail: Schema.String
})

export const PlaygroundProps = Schema.Struct({
  initialStory: Schema.optional(StoryId)
})
export type PlaygroundProps = typeof PlaygroundProps.Type

const PlaygroundMessage = UiSchema.TaggedEnum({
  SelectStory: { id: StoryId },
  StepStory: { delta: Schema.Literals([-1, 1]) },
  OpenStoryJump: {},
  JumpedStory: { label: Schema.Option(Schema.String) },
  ToggleDisabled: {},
  ToggleCompact: {},
  ToggleSource: {},
  ToggleActions: {},
  ResetStory: {},
  ClearActions: {},
  RecordedAction: {
    component: Schema.String,
    event: Schema.String,
    detail: Schema.String
  },
  Quit: {}
})

const storyById = (id: StoryId): StoryMeta =>
  STORY_CATALOG.find((s) => s.id === id) ?? STORY_CATALOG[0]!

const storyIndexOf = (id: StoryId): number =>
  Math.max(0, STORY_CATALOG.findIndex((s) => s.id === id))

const jumpLabelOf = (meta: StoryMeta): string =>
  `${meta.category} / ${meta.title}  [${meta.id}]`

const nowStamp = (): string => {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export const PlaygroundApp = Emacs.component({
  name: "EffectUIPlayground",
  props: PlaygroundProps,
  model: Schema.Struct({
    activeStory: StoryId,
    disabled: Schema.Boolean,
    compact: Schema.Boolean,
    showSource: Schema.Boolean,
    showActions: Schema.Boolean,
    resetSeq: Schema.Number,
    nextActionId: Schema.Number,
    actions: Schema.Array(ActionLogEntry)
  }),
  message: PlaygroundMessage
}).make({
  init: ({ props }) => ({
    activeStory: props.initialStory ?? "primitives",
    disabled: false,
    compact: false,
    showSource: false,
    showActions: true,
    resetSeq: 0,
    nextActionId: 1,
    actions: []
  }),
  subscriptions: () => [
    EmacsSubscription.onKey(
      ({ key }) => {
        if (key === "s") return PlaygroundMessage.OpenStoryJump()
        if (key === "]") return PlaygroundMessage.StepStory({ delta: 1 })
        if (key === "[") return PlaygroundMessage.StepStory({ delta: -1 })
        if (key === "d") return PlaygroundMessage.ToggleDisabled()
        if (key === "m") return PlaygroundMessage.ToggleCompact()
        if (key === "v") return PlaygroundMessage.ToggleSource()
        if (key === "a") return PlaygroundMessage.ToggleActions()
        if (key === "r") return PlaygroundMessage.ResetStory()
        if (key === "c") return PlaygroundMessage.ClearActions()
        if (key === "q") return PlaygroundMessage.Quit()
        return undefined
      },
      { chords: ["s", "[", "]", "d", "m", "v", "a", "r", "c", "q"] }
    )
  ],
  update: {
    SelectStory: ($, { id }) => $.evolve({ activeStory: id }),
    StepStory: ($, { delta }) => {
      const idx = storyIndexOf($.model.activeStory)
      const next = STORY_CATALOG[(idx + delta + STORY_CATALOG.length) % STORY_CATALOG.length]!
      return $.evolve({ activeStory: next.id })
    },
    OpenStoryJump: ($) =>
      $.run(
        EmacsCommand.completingRead(
          {
            prompt: "Jump to Story: ",
            candidates: STORY_CATALOG.map(jumpLabelOf),
            requireMatch: true
          },
          (label) => PlaygroundMessage.JumpedStory({ label })
        )
      ),
    JumpedStory: ($, { label }) => {
      if (Option.isNone(label)) return $.model
      const matched = STORY_CATALOG.find((s) => jumpLabelOf(s) === label.value)
      return matched ? $.evolve({ activeStory: matched.id }) : $.model
    },
    ToggleDisabled: ($) => $.evolve({ disabled: (d) => !d }),
    ToggleCompact: ($) => $.evolve({ compact: (c) => !c }),
    ToggleSource: ($) => $.evolve({ showSource: (v) => !v }),
    ToggleActions: ($) => $.evolve({ showActions: (a) => !a }),
    ResetStory: ($) =>
      $.evolve({ resetSeq: (n) => n + 1 }).run(
        EmacsCommand.message(`Reset story "${$.model.activeStory}"`)
      ),
    ClearActions: ($) => $.evolve({ actions: [] }),
    RecordedAction: ($, { component, detail, event }) => {
      const entry = {
        id: $.model.nextActionId,
        time: nowStamp(),
        story: $.model.activeStory,
        component,
        event,
        detail
      }
      const nextActions = [entry, ...$.model.actions].slice(0, 12)
      return $.evolve({
        nextActionId: (n) => n + 1,
        actions: nextActions
      })
    },
    Quit: ($) => $.run(EmacsCommand.quit())
  },
  view: (h, m) => {
    const meta = storyById(m.activeStory)
    const idx = storyIndexOf(m.activeStory) + 1
    const storyKey = `${m.activeStory}-${m.resetSeq}`
    const storyProps = { disabled: m.disabled, compact: m.compact }
    const onEmit = {
      Action: ({ component, detail, event }: {
        readonly component: string
        readonly event: string
        readonly detail: string
      }) => PlaygroundMessage.RecordedAction({ component, event, detail })
    }

    const activeCanvas = (() => {
      switch (m.activeStory) {
        case "primitives":
          return PrimitivesStory(h, { key: storyKey, props: storyProps, onEmit })
        case "controls":
          return ControlsStory(h, { key: storyKey, props: storyProps, onEmit })
        case "forms":
          return FormsStory(h, { key: storyKey, props: storyProps, onEmit })
        case "selection":
          return SelectionStory(h, { key: storyKey, props: storyProps, onEmit })
        case "disclosure":
          return DisclosureNavStory(h, { key: storyKey, props: storyProps, onEmit })
        case "overlays":
          return OverlaysStory(h, { key: storyKey, props: storyProps, onEmit })
        case "lists-dates":
          return ListsDatesStory(h, { key: storyKey, props: storyProps, onEmit })
        case "emacs-native":
          return EmacsNativeStory(h, { key: storyKey, props: storyProps, onEmit })
        case "composed":
          return ComposedAppStory(h, { key: storyKey, props: storyProps, onEmit })
      }
    })()

    return h.buffer.attr("data-story", m.activeStory).children(
      h.headerLine(
        h.b(" ✦ Effect UI Studio "),
        h.span.face("shadow").children("│ "),
        h.span.face("font-lock-keyword-face").children(`${meta.category} / ${meta.title}`),
        h.spacer.align("right"),
        h.span.face("shadow").children("s:jump [/]:nav d:disabled v:source a:actions r:reset q:quit ")
      ),
      h.modeLine(
        ` Effect UI Playground  [${idx}/${STORY_CATALOG.length}: ${meta.shortLabel}]  `,
        `Knobs: disabled=${m.disabled ? "ON" : "off"} compact=${m.compact ? "ON" : "off"}  `,
        `Events: ${m.nextActionId - 1}  (TAB: next widget, M-x effect-ui-playground-edit-story) `
      ),

      // Story Navigator Bar
      h.row(
        h.b("Stories: "),
        ...STORY_CATALOG.map((s, i) =>
          h.span.key(s.id).children(
            i > 0 ? " " : "",
            Button(h, {
              face: s.id === m.activeStory ? "highlight" : "button",
              onPress: PlaygroundMessage.SelectStory({ id: s.id })
            }).children(s.id === m.activeStory ? `[● ${s.shortLabel}]` : `[${s.shortLabel}]`)
          )
        )
      ),

      // Storybook-style Knobs & Toolbar
      h.row(
        h.b("Knobs:   "),
        Button(h, {
          face: "font-lock-function-name-face",
          onPress: PlaygroundMessage.OpenStoryJump()
        }).children("[s: Jump]"),
        " ",
        Button(h, {
          onPress: PlaygroundMessage.StepStory({ delta: -1 })
        }).children("[[ Prev]"),
        " ",
        Button(h, {
          onPress: PlaygroundMessage.StepStory({ delta: 1 })
        }).children("[Next ]]"),
        "  │  ",
        Button(h, {
          face: m.disabled ? "warning" : "button",
          onPress: PlaygroundMessage.ToggleDisabled()
        }).children(`[d: Disabled=${m.disabled ? "ON" : "off"}]`),
        " ",
        Button(h, {
          face: m.compact ? "highlight" : "button",
          onPress: PlaygroundMessage.ToggleCompact()
        }).children(`[m: Compact=${m.compact ? "ON" : "off"}]`),
        " ",
        Button(h, {
          face: m.showSource ? "highlight" : "button",
          onPress: PlaygroundMessage.ToggleSource()
        }).children(`[v: Source=${m.showSource ? "ON" : "off"}]`),
        " ",
        Button(h, {
          face: m.showActions ? "highlight" : "button",
          onPress: PlaygroundMessage.ToggleActions()
        }).children(`[a: Actions=${m.showActions ? "ON" : "off"}]`),
        " ",
        Button(h, {
          onPress: PlaygroundMessage.ResetStory()
        }).children("[r: Reset]")
      ),

      Separator(h, { char: "═" }),

      // Story Header & Summary
      h.row(
        h.b(`${meta.category} › ${meta.title}`),
        h.spacer.align("right"),
        h.span.face("shadow").children(meta.sourceFile)
      ),
      h.row(h.span.face("shadow").children(meta.summary)),
      h.row(
        h.badge.face("font-lock-type-face").children("KEYS"),
        " ",
        h.span.face("shadow").children(meta.keyHints)
      ),
      h.br,

      // Live Interactive Stage
      h.box.indent(1).children(activeCanvas),

      // Optional Source Snippet Panel (Storybook Docs/Source addon)
      m.showSource
        ? h.col(
          h.br,
          Separator(h),
          h.row(
            h.b("Source Snippet "),
            h.span.face("shadow").children(`(${meta.sourceFile} — edit & save to hot-reload!)`)
          ),
          h.box.indent(2).children(
            h.code.language("ts").source(meta.snippet)
          )
        )
        : undefined,

      // Live Actions / Event Log Panel (Storybook Actions addon)
      m.showActions
        ? h.col(
          h.br,
          Separator(h),
          h.row(
            h.b(`Actions Log (${m.actions.length}) `),
            Button(h, {
              onPress: PlaygroundMessage.ClearActions()
            }).children("[c: Clear]"),
            "  ",
            h.span.face("shadow").children("Every emitted component event appears here live.")
          ),
          h.box.indent(2).children(
            m.actions.length === 0
              ? h.row.face("shadow").children("(Interact with any component above to see live events stream here.)")
              : m.actions.map((entry) =>
                h.row.key(String(entry.id)).children(
                  h.span.face("shadow").children(`[${entry.time}] `),
                  h.span.face("font-lock-function-name-face").children(entry.component),
                  ".",
                  h.span.face("font-lock-keyword-face").children(entry.event),
                  "  ",
                  h.span.face("font-lock-string-face").children(entry.detail)
                )
              )
          )
        )
        : undefined
    )
  }
})
