/**
 * Global Emacs Subscriptions for `@effect/ui-emacs`: `onKey`, `shortcuts`,
 * `onResize`, `onThemeChange`, and `onBufferKill`.
 *
 * Backed by the `GlobalEvents` `Context.Reference` provided automatically by
 * `EmacsHost.mountEffect` (or faked in tests with `TestEmacsEvents`).
 *
 * @since 0.1.0
 */
import * as Subscription from "@effect/ui/Subscription"
import type * as View from "@effect/ui/View"
import * as Cause from "effect/Cause"
import * as Context from "effect/Context"
import type * as Emacs from "./Emacs.ts"
import * as EmacsKeyboard from "./EmacsKeyboard.ts"

/**
 * Plain-data payload for window resize events (`onResize`).
 *
 * @since 0.1.0
 */
export interface ResizePayload {
  readonly cols: number
  readonly rows: number
  readonly pixelWidth?: number | undefined
  readonly pixelHeight?: number | undefined
}

/**
 * Plain-data payload for Emacs theme changes (`onThemeChange`).
 *
 * @since 0.1.0
 */
export interface ThemePalette {
  readonly bg?: string | null | undefined
  readonly fg?: string | null | undefined
  readonly bgAlt?: string | null | undefined
  readonly bgElevated?: string | null | undefined
  readonly bgActive?: string | null | undefined
  readonly border?: string | null | undefined
  readonly fgMuted?: string | null | undefined
  readonly accent?: string | null | undefined
  readonly accentAlt?: string | null | undefined
  readonly link?: string | null | undefined
  readonly purple?: string | null | undefined
  readonly success?: string | null | undefined
  readonly warning?: string | null | undefined
  readonly error?: string | null | undefined
  readonly modeLineBg?: string | null | undefined
  readonly modeLineFg?: string | null | undefined
}

export interface ThemeChangePayload {
  readonly themes: ReadonlyArray<string>
  readonly palette?: ThemePalette | undefined
}

/**
 * Plain-data payload when the mounted Emacs buffer is killed (`onBufferKill`).
 *
 * @since 0.1.0
 */
export interface BufferKillPayload {}

/**
 * Map of all global Emacs subscription events and their payloads.
 *
 * @since 0.1.0
 */
export interface EmacsGlobalEvents {
  readonly key: Emacs.KeyPayload
  readonly resize: ResizePayload
  readonly themeChange: ThemeChangePayload
  readonly bufferKill: BufferKillPayload
}

/**
 * Source of global Emacs events read by `EmacsSubscription`.
 *
 * @since 0.1.0
 */
export interface GlobalEvents {
  readonly listen: <K extends keyof EmacsGlobalEvents>(
    event: K,
    listener: (payload: EmacsGlobalEvents[K]) => void,
    spec?: Readonly<Record<string, unknown>> | undefined
  ) => () => void
}

const silent: GlobalEvents = { listen: () => () => {} }

/**
 * The `GlobalEvents` Context reference. Defaults to a silent source.
 *
 * @since 0.1.0
 */
export const GlobalEvents: Context.Reference<GlobalEvents> = Context.Reference<
  GlobalEvents
>("@effect/ui-emacs/EmacsSubscription/GlobalEvents", {
  defaultValue: () => silent
})

interface DeclaredListener {
  readonly handler: View.Handler<unknown, any>
  readonly spec: Readonly<Record<string, unknown>> | undefined
}

const invokeHandler = <Msg, Payload>(
  handler: View.Handler<Msg, Payload>,
  payload: Payload
): Msg | undefined =>
  typeof handler === "function"
    ? (handler as (payload: Payload) => Msg | undefined)(payload)
    : handler

const listenFor = <K extends keyof EmacsGlobalEvents, Msg>(
  event: K,
  keySuffix: string,
  handler: View.Handler<Msg, EmacsGlobalEvents[K]>,
  spec?: Readonly<Record<string, unknown>> | undefined
): Subscription.Subscription<Msg> => {
  const declared: DeclaredListener = { handler, spec }
  return Subscription.direct<DeclaredListener, Msg>(
    "@effect/ui-emacs/global",
    keySuffix ? `${event}:${keySuffix}` : event,
    declared,
    (context, { emit, enter, fail }) =>
      Context.get(context, GlobalEvents).listen(
        event,
        (payload) =>
          enter((latest) => {
            try {
              const message = invokeHandler(latest.handler, payload)
              if (message !== undefined) {
                emit(message as Msg)
              }
            } catch (error) {
              fail(Cause.die(error))
            }
          }),
        spec
      )
  )
}

/**
 * Subscribes to buffer-wide claimed key presses in the mounted Emacs buffer.
 * Pass `chords` so Emacs claims those keys synchronously without blocking IPC.
 *
 * @since 0.1.0
 */
export const onKey = <Msg>(
  handler: View.Handler<Msg, Emacs.KeyPayload>,
  options?: { readonly chords?: ReadonlyArray<string> | undefined } | undefined
): Subscription.Subscription<Msg> => {
  const chords = options?.chords
  const suffix = chords !== undefined ? chords.join(",") : ""
  return listenFor(
    "key",
    suffix,
    handler,
    chords !== undefined ? { chords } : undefined
  )
}

/**
 * Subscribes to a table of buffer-wide Emacs shortcuts (`"g"`, `"C-c r"`, etc.).
 * Automatically informs Elisp of every chord in the table for synchronous claiming.
 *
 * @since 0.1.0
 */
export const shortcuts = <
  const Rows extends ReadonlyArray<EmacsKeyboard.Shortcut<any>>
>(
  table: Rows
): Subscription.Subscription<
  Rows[number]["message"] extends (...args: any) => infer R
    ? Exclude<R, undefined>
    : Rows[number]["message"]
> => {
  const chords = EmacsKeyboard.chordsOf(table)
  return onKey(EmacsKeyboard.shortcuts(table) as any, { chords })
}

/**
 * Subscribes to window resize events on the mounted Emacs buffer.
 *
 * @since 0.1.0
 */
export const onResize = <Msg>(
  handler: View.Handler<Msg, ResizePayload>
): Subscription.Subscription<Msg> => listenFor("resize", "", handler)

/**
 * Subscribes to Emacs theme changes (`enable-theme-functions` / `disable-theme`).
 *
 * @since 0.1.0
 */
export const onThemeChange = <Msg>(
  handler: View.Handler<Msg, ThemeChangePayload>
): Subscription.Subscription<Msg> => listenFor("themeChange", "", handler)

/**
 * Subscribes to buffer kill events (`kill-buffer-hook`) on the mounted buffer.
 *
 * @since 0.1.0
 */
export const onBufferKill = <Msg>(
  handler: View.Handler<Msg, BufferKillPayload>
): Subscription.Subscription<Msg> => listenFor("bufferKill", "", handler)
