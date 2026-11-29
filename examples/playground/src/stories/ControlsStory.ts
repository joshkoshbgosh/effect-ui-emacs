import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  Button,
  Checkbox,
  CheckboxGroup,
  CheckboxGroupItem,
  Meter,
  NumberField,
  Progress,
  Radio,
  RadioGroup,
  Separator,
  Slider,
  Switch,
  Toggle,
  ToggleGroup,
  ToggleGroupItem,
  Toolbar
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  ClickedAction: { name: Schema.String },
  ToggledSingleCheck: {},
  SetFeatures: { value: Schema.Array(Schema.String) },
  SetNotifications: { checked: Schema.Boolean },
  SetPin: { pressed: Schema.Boolean },
  SetFormats: { value: Schema.Array(Schema.String) },
  SetThemeMode: { value: Schema.String },
  SetLevel: { value: Schema.Number },
  SetRetries: { value: Schema.NullOr(Schema.Number) }
})

const ALL_FEATURES = ["font-lock", "minibuffer", "child-frames", "side-windows"] as const
const THEME_MODES = ["light", "dark", "auto"] as const

export const ControlsStory = Emacs.component({
  name: "ControlsStory",
  props: StoryProps,
  model: Schema.Struct({
    clicks: Schema.Number,
    agree: Schema.Boolean,
    features: Schema.Array(Schema.String),
    notifications: Schema.Boolean,
    pinned: Schema.Boolean,
    formats: Schema.Array(Schema.String),
    themeMode: Schema.String,
    level: Schema.Number,
    retries: Schema.NullOr(Schema.Number)
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    clicks: 0,
    agree: true,
    features: ["font-lock", "minibuffer"],
    notifications: true,
    pinned: false,
    formats: ["bold"],
    themeMode: "dark",
    level: 65,
    retries: 3
  }),
  update: {
    ClickedAction: ($, { name }) =>
      $.evolve({ clicks: (n) => n + 1 }).emit(
        StoryEvents.Action({
          component: "Button",
          event: "Pressed",
          detail: `${name} (count=${$.model.clicks + 1})`
        })
      ),
    ToggledSingleCheck: ($) => {
      const next = !$.model.agree
      return $.evolve({ agree: next }).emit(
        StoryEvents.Action({
          component: "Checkbox",
          event: "Toggled",
          detail: `checked=${next}`
        })
      )
    },
    SetFeatures: ($, { value }) =>
      $.evolve({ features: value }).emit(
        StoryEvents.Action({
          component: "CheckboxGroup",
          event: "Changed",
          detail: `[${value.join(", ")}]`
        })
      ),
    SetNotifications: ($, { checked }) =>
      $.evolve({ notifications: checked }).emit(
        StoryEvents.Action({
          component: "Switch",
          event: "Changed",
          detail: `checked=${checked}`
        })
      ),
    SetPin: ($, { pressed }) =>
      $.evolve({ pinned: pressed }).emit(
        StoryEvents.Action({
          component: "Toggle",
          event: "PressedChanged",
          detail: `pressed=${pressed}`
        })
      ),
    SetFormats: ($, { value }) =>
      $.evolve({ formats: value }).emit(
        StoryEvents.Action({
          component: "ToggleGroup",
          event: "Changed",
          detail: `[${value.join(", ")}]`
        })
      ),
    SetThemeMode: ($, { value }) =>
      $.evolve({ themeMode: value }).emit(
        StoryEvents.Action({
          component: "RadioGroup",
          event: "Changed",
          detail: `value=${value}`
        })
      ),
    SetLevel: ($, { value }) =>
      $.evolve({ level: value }).emit(
        StoryEvents.Action({
          component: "Slider",
          event: "Changed",
          detail: `value=${value}`
        })
      ),
    SetRetries: ($, { value }) =>
      $.evolve({ retries: value }).emit(
        StoryEvents.Action({
          component: "NumberField",
          event: "Changed",
          detail: `value=${value ?? "null"}`
        })
      )
  },
  view: (h, m) => {
    const p = h.props
    return h.col(
      h.heading.face("font-lock-keyword-face").children("1. Toolbar, Buttons, Switch & ToggleGroup"),
      Toolbar(h, {
        props: { count: 3, orientation: "horizontal", disabled: p.disabled },
        view: (tb) =>
          tb.root(h.row).children(
            tb.item(0)(
              Button(h, {
                disabled: p.disabled,
                onPress: Msg.ClickedAction({ name: "Run" })
              }).children(`[Run (${m.clicks})]`)
            ),
            " ",
            tb.item(1)(
              Button(h, {
                disabled: p.disabled,
                onPress: Msg.ClickedAction({ name: "Inspect" })
              }).children("[Inspect]")
            ),
            "  ",
            Switch(h, {
              props: { checked: m.notifications, disabled: p.disabled },
              onEmit: { Changed: ({ checked }) => Msg.SetNotifications({ checked }) },
              view: (sw) =>
                sw
                  .root(h.button.face(sw.checked ? "success" : "shadow"))
                  .children(`${sw.glyph} Notifications`)
            }),
            "  ",
            Toggle(h, {
              props: { pressed: m.pinned, disabled: p.disabled },
              onEmit: { PressedChanged: ({ pressed }) => Msg.SetPin({ pressed }) },
              view: (t) =>
                t
                  .button(h.button.face(t.pressed ? "highlight" : "button"))
                  .children(t.pressed ? "[★ Pinned]" : "[☆ Pin]")
            })
          )
      }),
      h.row(
        "Text Style: ",
        ToggleGroup(h, {
          props: { value: m.formats, multiple: true, disabled: p.disabled },
          onEmit: { Changed: ({ value }) => Msg.SetFormats({ value }) },
          view: (g) =>
            g.root(h.span).children(
              ...(["bold", "italic", "underline"] as const).map((fmt, i) =>
                h.span.key(fmt).children(
                  i > 0 ? " " : "",
                  ToggleGroupItem(h, {
                    key: fmt,
                    props: { value: fmt },
                    view: (it) =>
                      it
                        .button(h.button.face(it.pressed ? "highlight" : "button"))
                        .children(it.pressed ? `[${fmt.toUpperCase()}]` : `[${fmt}]`)
                  })
                )
              )
            )
        }),
        "   Preview: ",
        h.span
          .face({
            weight: m.formats.includes("bold") ? "bold" : "normal",
            slant: m.formats.includes("italic") ? "italic" : "normal",
            underline: m.formats.includes("underline")
          })
          .children("Hello Emacs!")
      ),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("2. Checkbox, CheckboxGroup (Indeterminate) & RadioGroup"),
      h.row(
        Checkbox(h, {
          checked: m.agree,
          disabled: p.disabled,
          label: "Enable experimental tree-sitter font-lock",
          onToggle: Msg.ToggledSingleCheck()
        })
      ),
      CheckboxGroup(h, {
        props: {
          value: m.features,
          allValues: [...ALL_FEATURES],
          disabled: p.disabled
        },
        onEmit: { Changed: ({ value }) => Msg.SetFeatures({ value }) },
        view: (cg) =>
          cg.root(h.col.indent(2)).children(
            h.row(
              cg
                .selectAll(h.button)
                .children(
                  cg.allChecked
                    ? "[x] Select All Capabilities"
                    : cg.indeterminate
                    ? "[-] Select All Capabilities (partial)"
                    : "[ ] Select All Capabilities"
                )
            ),
            h.row(
              ...ALL_FEATURES.map((feat, i) =>
                h.span.key(feat).children(
                  i > 0 ? "  " : "",
                  CheckboxGroupItem(h, {
                    key: feat,
                    props: { value: feat },
                    view: (it) =>
                      it.control(h.button).children(`${it.glyph} ${feat}`)
                  })
                )
              )
            )
          )
      }),
      RadioGroup(h, {
        props: {
          value: m.themeMode,
          values: [...THEME_MODES],
          orientation: "horizontal",
          disabled: p.disabled
        },
        onEmit: { Changed: ({ value }) => Msg.SetThemeMode({ value }) },
        view: (rg) =>
          rg.root(h.row).children(
            "Theme Mode (n/p or RET): ",
            ...THEME_MODES.map((mode, i) =>
              h.span.key(mode).children(
                i > 0 ? "  " : "",
                Radio(h, {
                  key: mode,
                  props: { value: mode },
                  view: (r) =>
                    r
                      .control(h.button.face(r.checked ? "font-lock-keyword-face" : "button"))
                      .children(`${r.glyph} ${mode}`)
                })
              )
            )
          )
      }),
      Separator(h),

      h.heading.face("font-lock-keyword-face").children("3. Slider & NumberField -> Live Progress & Meter"),
      Slider(h, {
        props: {
          value: m.level,
          min: 0,
          max: 100,
          step: 5,
          largeStep: 20,
          width: 24,
          disabled: p.disabled
        },
        onEmit: { Changed: ({ value }) => Msg.SetLevel({ value }) },
        view: (sl) =>
          sl.control(h.row.face("highlight")).children(
            "Slider (+/- f/b M-</M->): ",
            sl.track,
            " ",
            h.b(`${sl.value}%`)
          )
      }),
      h.row(
        Progress(h, { value: m.level, width: 16, label: "Sync" }),
        "   ",
        Meter(h, { value: m.level, low: 30, high: 75, optimum: 90, width: 16, label: "Score" })
      ),
      NumberField(h, {
        props: { value: m.retries, min: 0, max: 10, step: 1, disabled: p.disabled },
        onEmit: { Changed: ({ value }) => Msg.SetRetries({ value }) },
        view: (nf) =>
          nf.root(h.row).children(
            "Retry Count: ",
            nf.decrement(h.button).children("[-]"),
            " ",
            nf.input(h.input.face("widget-field")),
            " ",
            nf.increment(h.button).children("[+]"),
            "  ",
            h.span.face("shadow").children("(type a number or press [-]/[+])")
          )
      })
    )
  }
})
