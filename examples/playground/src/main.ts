import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"
import { PlaygroundApp } from "./PlaygroundApp.ts"
import { StoryId } from "./StoryTypes.ts"

const rawInitial = process.env["EFFECT_UI_INITIAL_STORY"]
const parsedInitial = rawInitial !== undefined
  ? Schema.decodeUnknownOption(StoryId)(rawInitial)
  : undefined

const initialStory = parsedInitial !== undefined && parsedInitial._tag === "Some"
  ? parsedInitial.value
  : undefined

const program = EmacsHost.run(
  PlaygroundApp,
  initialStory !== undefined ? { initialStory } : {},
  {
    mountId: "playground",
    surface: {
      kind: "buffer",
      name: "*Effect UI Playground*",
      display: "switch",
      readOnly: true,
      majorMode: "effect-ui-mode"
    }
  }
).pipe(Effect.provide(EmacsBridge.stdioLayer({ serverName: "effect-ui-playground" })))

void Effect.runPromise(program)
