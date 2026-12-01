/**
 * Imperative and interactive Emacs Commands for `@effect/ui-emacs`:
 * - Ref actions: `gotoNode`, `focus`, `measure`
 * - Native minibuffer & completion prompts: `readString`, `completingRead`,
 *   `completingReadMultiple`, `yOrNP`, `readFileName`
 * - Dedicated major-mode edit buffer: `editBuffer` (like `org-edit-src-code`)
 * - Echo area & session: `message`, `quit`
 *
 * All Commands run through `Emacs.Host` and `Renderer.Refs` (both
 * `FrameworkServices`), so issuing them adds zero requirements to component `R`
 * types.  Prompt and edit-buffer Commands decode `C-g` / cancellation cleanly
 * into `Option.none()` and send `cmdCancel` to Emacs if the Effect fiber is
 * interrupted.
 *
 * @since 0.1.0
 */
import * as Command from "@effect/ui/Command"
import * as Component from "@effect/ui/Component"
import * as Renderer from "@effect/ui/Renderer"
import type * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "./Emacs.ts"
import type { EmacsBridgeError } from "./EmacsBridge.ts"

/**
 * Result of ref Commands that perform an imperative action: whether the ref
 * was currently rendered.
 *
 * @since 0.1.0
 */
export interface Found {
  readonly found: boolean
}

const catchCancelled = <A>(
  effect: Effect.Effect<A, EmacsBridgeError>
): Effect.Effect<Option.Option<A>> =>
  effect.pipe(
    Effect.map(Option.some),
    Effect.catchIf(
      (err) => err.code === "CANCELLED" || err.code === "CLOSED",
      () => Effect.succeed(Option.none())
    ),
    Effect.orDie
  )

const withNode = <N extends Emacs.EmacsNode, A>(
  ref: Renderer.Ref<N>,
  f: (
    host: Context.Service.Shape<typeof Emacs.Host>,
    node: N
  ) => Effect.Effect<A, EmacsBridgeError>
): Effect.Effect<Option.Option<A>, never, Renderer.Refs | Emacs.Host> =>
  Renderer.Refs.use((refs) =>
    Effect.flatMap(refs.lookup(ref), (node) =>
      Option.isNone(node)
        ? Effect.succeed(Option.none())
        : Emacs.Host.use((host) => catchCancelled(f(host, node.value))))
  )

const foundNode = <N extends Emacs.EmacsNode>(
  ref: Renderer.Ref<N>,
  f: (
    host: Context.Service.Shape<typeof Emacs.Host>,
    node: N
  ) => Effect.Effect<void, EmacsBridgeError>
): Effect.Effect<Found, never, Renderer.Refs | Emacs.Host> =>
  Effect.map(
    withNode(ref, f),
    (done): Found => ({ found: Option.isSome(done) })
  )

const callPrompt = <A>(
  method: string,
  args: Readonly<Record<string, unknown>>,
  decode: (raw: unknown) => A
): Effect.Effect<Option.Option<A>, never, Emacs.Host> =>
  Emacs.Host.use((host) =>
    catchCancelled(Effect.map(host.call(method, args), decode))
  )

// -----------------------------------------------------------------------------
// Ref Commands
// -----------------------------------------------------------------------------

export const GotoNode: Command.Factory<
  { readonly ref: Renderer.Ref<any> },
  Found
> = Command.make(
  "EmacsCommand.gotoNode",
  { args: { ref: Renderer.Ref } },
  ({ ref }) => foundNode(ref, (host, node) => host.gotoNode(node))
)

export const Focus: Command.Factory<
  { readonly ref: Renderer.Ref<any> },
  Found
> = Command.make(
  "EmacsCommand.focus",
  { args: { ref: Renderer.Ref } },
  ({ ref }) => foundNode(ref, (host, node) => host.focus(node))
)

export const Measure: Command.Factory<
  { readonly ref: Renderer.Ref<any> },
  Option.Option<Emacs.NodeRect>
> = Command.make(
  "EmacsCommand.measure",
  { args: { ref: Renderer.Ref } },
  ({ ref }) =>
    Effect.map(
      withNode(ref, (host, node) => host.measure(node)),
      (opt) => Option.flatMap(opt, Option.fromNullishOr)
    )
)

// -----------------------------------------------------------------------------
// Minibuffer & Completion Commands (Paradigm #2)
// -----------------------------------------------------------------------------

export const ReadString: Command.Factory<
  {
    readonly prompt: string
    readonly initialInput?: string
    readonly defaultValue?: string
  },
  Option.Option<string>
> = Command.make(
  "EmacsCommand.readString",
  {
    args: {
      prompt: Schema.String,
      initialInput: Schema.optionalKey(Schema.String),
      defaultValue: Schema.optionalKey(Schema.String)
    }
  },
  (args) => callPrompt("readString", args, (v) => String(v ?? ""))
)

export const CompletingRead: Command.Factory<
  {
    readonly descriptions?: ReadonlyArray<string>
    readonly prompt: string
    readonly candidates: ReadonlyArray<string>
    readonly requireMatch?: boolean
    readonly initialInput?: string
    readonly defaultValue?: string
  },
  Option.Option<string>
> = Command.make(
  "EmacsCommand.completingRead",
  {
    args: {
      descriptions: Schema.optionalKey(Schema.Array(Schema.String)),
      prompt: Schema.String,
      candidates: Schema.Array(Schema.String),
      requireMatch: Schema.optionalKey(Schema.Boolean),
      initialInput: Schema.optionalKey(Schema.String),
      defaultValue: Schema.optionalKey(Schema.String)
    }
  },
  (args) => callPrompt("completingRead", args, (v) => String(v ?? ""))
)

export const CompletingReadMultiple: Command.Factory<
  {
    readonly prompt: string
    readonly candidates: ReadonlyArray<string>
    readonly requireMatch?: boolean
    readonly initialInput?: string
  },
  Option.Option<ReadonlyArray<string>>
> = Command.make(
  "EmacsCommand.completingReadMultiple",
  {
    args: {
      prompt: Schema.String,
      candidates: Schema.Array(Schema.String),
      requireMatch: Schema.optionalKey(Schema.Boolean),
      initialInput: Schema.optionalKey(Schema.String)
    }
  },
  (args) =>
    callPrompt<ReadonlyArray<string>>("completingReadMultiple", args, (v) =>
      Array.isArray(v) ? v.map(String) : []
    )
)

export const YOrNP: Command.Factory<
  { readonly prompt: string },
  Option.Option<boolean>
> = Command.make(
  "EmacsCommand.yOrNP",
  { args: { prompt: Schema.String } },
  (args) => callPrompt("yOrNP", args, (v) => Boolean(v))
)

export const ReadFileName: Command.Factory<
  {
    readonly prompt: string
    readonly dir?: string
    readonly defaultFilename?: string
    readonly mustMatch?: boolean
  },
  Option.Option<string>
> = Command.make(
  "EmacsCommand.readFileName",
  {
    args: {
      prompt: Schema.String,
      dir: Schema.optionalKey(Schema.String),
      defaultFilename: Schema.optionalKey(Schema.String),
      mustMatch: Schema.optionalKey(Schema.Boolean)
    }
  },
  (args) => callPrompt("readFileName", args, (v) => String(v ?? ""))
)

// -----------------------------------------------------------------------------
// Dedicated Major-Mode Edit Buffer Command (Paradigm #3)
// -----------------------------------------------------------------------------

export const EditBuffer: Command.Factory<
  {
    readonly content: string
    readonly mode?: string
    readonly title?: string
  },
  Option.Option<string>
> = Command.make(
  "EmacsCommand.editBuffer",
  {
    args: {
      content: Schema.String,
      mode: Schema.optionalKey(Schema.String),
      title: Schema.optionalKey(Schema.String)
    }
  },
  (args) => callPrompt("editBuffer", args, (v) => String(v ?? ""))
)

// -----------------------------------------------------------------------------
// Echo Area & Session Commands
// -----------------------------------------------------------------------------

export const Message: Command.Factory<
  { readonly text: string },
  Component.Noop
> = Command.make(
  "EmacsCommand.message",
  { args: { text: Schema.String } },
  ({ text }) =>
    Emacs.Host.use((host) =>
      catchCancelled(host.call("message", { text })).pipe(
        Effect.as(Component.noop)
      )
    )
)

export const Quit: Command.Factory<{}, Component.Noop> = Command.make(
  "EmacsCommand.quit",
  { args: {} },
  () =>
    Emacs.Host.use((host) =>
      catchCancelled(host.quit()).pipe(Effect.as(Component.noop))
    )
)

// -----------------------------------------------------------------------------
// Ergonomic Mapped Helpers
// -----------------------------------------------------------------------------

export const gotoNode = <N extends Emacs.EmacsNode, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg
): Command.Mapped<Command.Issued<Found, never, Found, "Effect">, Msg> =>
  Command.map(GotoNode.make({ ref }), f)

export const focus = <N extends Emacs.EmacsNode, Msg>(
  ref: Renderer.Ref<N>,
  f: (result: Found) => Msg
): Command.Mapped<Command.Issued<Found, never, Found, "Effect">, Msg> =>
  Command.map(Focus.make({ ref }), f)

export const measure = <N extends Emacs.EmacsNode, Msg>(
  ref: Renderer.Ref<N>,
  f: (rect: Option.Option<Emacs.NodeRect>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<Emacs.NodeRect>, never, Option.Option<Emacs.NodeRect>, "Effect">,
  Msg
> => Command.map(Measure.make({ ref }), f)

export const readString = <Msg>(
  args: {
    readonly prompt: string
    readonly initialInput?: string
    readonly defaultValue?: string
  },
  f: (value: Option.Option<string>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<string>, never, Option.Option<string>, "Effect">,
  Msg
> => Command.map(ReadString.make(args), f)

export const completingRead = <Msg>(
  args: {
    readonly descriptions?: ReadonlyArray<string>
    readonly prompt: string
    readonly candidates: ReadonlyArray<string>
    readonly requireMatch?: boolean
    readonly initialInput?: string
    readonly defaultValue?: string
  },
  f: (value: Option.Option<string>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<string>, never, Option.Option<string>, "Effect">,
  Msg
> => Command.map(CompletingRead.make(args), f)

export const completingReadMultiple = <Msg>(
  args: {
    readonly prompt: string
    readonly candidates: ReadonlyArray<string>
    readonly requireMatch?: boolean
    readonly initialInput?: string
  },
  f: (values: Option.Option<ReadonlyArray<string>>) => Msg
): Command.Mapped<
  Command.Issued<
    Option.Option<ReadonlyArray<string>>,
    never,
    Option.Option<ReadonlyArray<string>>,
    "Effect"
  >,
  Msg
> => Command.map(CompletingReadMultiple.make(args), f)

export const yOrNP = <Msg>(
  args: { readonly prompt: string },
  f: (accepted: Option.Option<boolean>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<boolean>, never, Option.Option<boolean>, "Effect">,
  Msg
> => Command.map(YOrNP.make(args), f)

export const readFileName = <Msg>(
  args: {
    readonly prompt: string
    readonly dir?: string
    readonly defaultFilename?: string
    readonly mustMatch?: boolean
  },
  f: (path: Option.Option<string>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<string>, never, Option.Option<string>, "Effect">,
  Msg
> => Command.map(ReadFileName.make(args), f)

export const editBuffer = <Msg>(
  args: {
    readonly content: string
    readonly mode?: string
    readonly title?: string
  },
  f: (content: Option.Option<string>) => Msg
): Command.Mapped<
  Command.Issued<Option.Option<string>, never, Option.Option<string>, "Effect">,
  Msg
> => Command.map(EditBuffer.make(args), f)

export const message = (
  text: string
): Command.Issued<Component.Noop, never, Component.Noop, "Effect"> =>
  Message.make({ text })

export const quit = (): Command.Issued<
  Component.Noop,
  never,
  Component.Noop,
  "Effect"
> => Quit.make()
