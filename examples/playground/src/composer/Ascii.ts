import * as E from "@effect/ui-emacs/Emacs"
import * as Sub from "@effect/ui/Subscription"
import * as U from "@effect/ui/UiSchema"
import * as S from "effect/Schema"
import * as Stream from "effect/Stream"

// Fixed character widths keep surrounding controls still as frames advance.
const frames = {
  AsciiSpinner: ["|", "/", "-", "\\"],
  AsciiScanner: ["[=    ]", "[ =   ]", "[  =  ]", "[   = ]", "[    =]", "[   = ]", "[  =  ]", "[ =   ]"],
  AsciiWave: ["__/-\\___", "_/-\\____", "/-\\_____", "-\\_____/", "\\_____/-", "_____/-\\", "____/-\\_", "___/-\\__"]
} as const
export const asciiKinds = ["AsciiSpinner", "AsciiScanner", "AsciiWave"] as const
export type Ascii = typeof asciiKinds[number]
export const isAscii = (s: string): s is Ascii => Object.hasOwn(frames, s)
const Msg = U.TaggedEnum({ Tick: {}, Toggle: {} })
const Events = U.TaggedEnum({ Motion: { paused: S.Boolean } })
export const AsciiPreview = E.component({ name: "ComposerAscii", model: S.Number,
  props: S.Struct({ kind: S.Literals(asciiKinds), label: S.String, paused: S.Boolean }),
  message: Msg, events: Events
}).make({
  init: () => 0,
  subscriptions: ({ props }) => props.paused ? [] : [Sub.make("frames",
    Stream.tick("250 millis").pipe(Stream.drop(1), Stream.map(() => Msg.Tick())))],
  update: { Tick: $ => $.set(($.model + 1) % frames[$.props.kind].length),
    Toggle: $ => $.emit(Events.Motion({ paused: !$.props.paused })) },
  view: (h, frame) => h.span(h.span.face("success").children(frames[h.props.kind][frame]),
    ` ${h.props.label}  `, h.button.face("button").on("press", Msg.Toggle()).children(h.props.paused ? "[Play]" : "[Pause]"))
})
