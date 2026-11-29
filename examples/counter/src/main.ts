import * as EmacsBridge from "@effect/ui-emacs/EmacsBridge"
import * as EmacsHost from "@effect/ui-emacs/EmacsHost"
import * as Effect from "effect/Effect"
import { Counter } from "./Counter.ts"

const program = EmacsHost.run(Counter, {}, {
  mountId: "counter",
  surface: {
    kind: "buffer",
    name: "*Effect UI Counter*",
    display: "switch",
    readOnly: true,
    majorMode: "effect-ui-mode"
  }
}).pipe(Effect.provide(EmacsBridge.stdioLayer({ serverName: "counter-example" })))

void Effect.runPromise(program)
