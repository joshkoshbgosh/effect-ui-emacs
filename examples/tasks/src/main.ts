import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Effect from "effect/Effect"
import { TasksApp } from "./Tasks.ts"

const program = EmacsHost.run(TasksApp, {}, {
  mountId: "tasks",
  surface: {
    kind: "buffer",
    name: "*Effect UI Tasks*",
    display: "switch",
    readOnly: true,
    majorMode: "effect-ui-mode"
  }
}).pipe(Effect.provide(EmacsBridge.stdioLayer({ serverName: "tasks-example" })))

void Effect.runPromise(program)
