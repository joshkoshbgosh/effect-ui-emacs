/**
 * IPC-free `EmacsSubscription.GlobalEvents` test double for `TestHost` / Play
 * tests.
 *
 * @since 0.1.0
 */
import * as Layer from "effect/Layer"
import * as EmacsSubscription from "../EmacsSubscription.ts"

export interface TestGlobalEventsController {
  readonly globalEvents: EmacsSubscription.GlobalEvents
  readonly layer: Layer.Layer<never>
  readonly emit: <K extends keyof EmacsSubscription.EmacsGlobalEvents>(
    event: K,
    payload: EmacsSubscription.EmacsGlobalEvents[K]
  ) => void
  readonly activeEvents: () => ReadonlyArray<string>
}

/**
 * Creates a controllable in-memory `GlobalEvents` source and Layer for unit
 * and Play tests.
 *
 * @since 0.1.0
 */
export const make = (): TestGlobalEventsController => {
  const listeners = new Map<string, Set<(payload: any) => void>>()

  const globalEvents: EmacsSubscription.GlobalEvents = {
    listen(event, listener) {
      let set = listeners.get(event)
      if (set === undefined) {
        set = new Set()
        listeners.set(event, set)
      }
      set.add(listener)
      return () => {
        const current = listeners.get(event)
        if (current !== undefined) {
          current.delete(listener)
          if (current.size === 0) listeners.delete(event)
        }
      }
    }
  }

  return {
    globalEvents,
    layer: Layer.succeed(EmacsSubscription.GlobalEvents, globalEvents),
    emit: (event, payload) => {
      const set = listeners.get(event)
      if (set !== undefined) {
        for (const listener of set) {
          listener(payload)
        }
      }
    },
    activeEvents: () => Array.from(listeners.keys())
  }
}
