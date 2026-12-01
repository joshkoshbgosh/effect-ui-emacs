/**
 * Wire protocol v0.1 Effect Schemas and NDJSON framing helpers for
 * `@effect/ui-emacs`.
 *
 * Every message between the TypeScript Effect UI runtime and `effect-ui.el`
 * is encoded as a single UTF-8 JSON object terminated by `\n`.
 *
 * @since 0.1.0
 */
import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Schema from "effect/Schema"

/**
 * Current wire protocol version exchanged in `hello` / `helloAck`.
 *
 * @since 0.1.0
 */
export const PROTOCOL_VERSION = "0.1" as const

/**
 * Error returned when an incoming NDJSON frame cannot be parsed as JSON
 * or fails wire-protocol Schema validation.
 *
 * @since 0.1.0
 */
export class ProtocolDecodeError extends Data.TaggedError("ProtocolDecodeError")<{
  readonly line: string
  readonly reason: string
}> {}

/**
 * Error returned when an outgoing wire message cannot be encoded.
 *
 * @since 0.1.0
 */
export class ProtocolEncodeError extends Data.TaggedError("ProtocolEncodeError")<{
  readonly reason: string
}> {}

/**
 * Feature capabilities advertised by Emacs in the initial `hello` handshake.
 *
 * Targets Emacs 29.1+ as the baseline floor while allowing progressive
 * detection of Emacs 30/31/32+ capabilities (such as TTY child-frames).
 *
 * @since 0.1.0
 */
export const Capabilities = Schema.Struct({
  gui: Schema.Boolean,
  childFrame: Schema.Boolean,
  ttyChildFrame: Schema.optionalKey(Schema.Boolean),
  svg: Schema.Boolean,
  treesit: Schema.Boolean,
  pixelScroll: Schema.Boolean
})
export type Capabilities = typeof Capabilities.Type

/**
 * Target Emacs presentation surface for a mounted component root.
 *
 * @since 0.1.0
 */
export const SurfaceSpec = Schema.Struct({
  kind: Schema.Literals(["buffer", "sideWindow", "childFrame"]),
  name: Schema.String,
  display: Schema.optionalKey(Schema.Literals(["switch", "pop", "none"])),
  readOnly: Schema.optionalKey(Schema.Boolean),
  majorMode: Schema.optionalKey(Schema.String),
  leftMargin: Schema.optionalKey(Schema.Number),
  rightMargin: Schema.optionalKey(Schema.Number),
  lineSpacing: Schema.optionalKey(Schema.Number),
  truncateLines: Schema.optionalKey(Schema.Boolean),
  hlLine: Schema.optionalKey(Schema.Boolean),
  lineNumbers: Schema.optionalKey(Schema.Boolean),
  hideCursor: Schema.optionalKey(Schema.Boolean)
})
export type SurfaceSpec = typeof SurfaceSpec.Type

/**
 * Per-event options forwarded to Elisp so claimed keys/events can cancel
 * default Emacs actions synchronously without blocking on IPC.
 *
 * @since 0.1.0
 */
export const EventOptionsWire = Schema.Struct({
  preventDefault: Schema.optionalKey(
    Schema.Union([Schema.Boolean, Schema.Literal("always")])
  )
})
export type EventOptionsWire = typeof EventOptionsWire.Type

/**
 * Map of event name to declarative options for a node.
 *
 * @since 0.1.0
 */
export const EventsSpecWire = Schema.Record(Schema.String, EventOptionsWire)
export type EventsSpecWire = typeof EventsSpecWire.Type

/**
 * Map of Emacs key chord (e.g. `"RET"`, `"TAB"`, `"C-c a"`) to action token.
 *
 * @since 0.1.0
 */
export const KeymapSpecWire = Schema.Record(Schema.String, Schema.String)
export type KeymapSpecWire = typeof KeymapSpecWire.Type

/**
 * Folded `Head` metadata sent to Emacs (buffer/header title, etc.).
 *
 * @since 0.1.0
 */
export const HeadWire = Schema.Struct({
  title: Schema.optionalKey(Schema.NullOr(Schema.String))
})
export type HeadWire = typeof HeadWire.Type

/**
 * Compact mutation operation tuples flushed inside a single `commit` batch.
 *
 * @since 0.1.0
 */
export const MutationOp = Schema.Union([
  Schema.Tuple([Schema.Literal("createEl"), Schema.Number, Schema.String]),
  Schema.Tuple([Schema.Literal("createText"), Schema.Number, Schema.String]),
  Schema.Tuple([Schema.Literal("createContainer"), Schema.Number]),
  Schema.Tuple([Schema.Literal("setText"), Schema.Number, Schema.String]),
  Schema.Tuple([
    Schema.Literal("setAttr"),
    Schema.Number,
    Schema.String,
    Schema.NullOr(Schema.String)
  ]),
  Schema.Tuple([
    Schema.Literal("setProp"),
    Schema.Number,
    Schema.String,
    Schema.Json
  ]),
  Schema.Tuple([
    Schema.Literal("insertBefore"),
    Schema.Number,
    Schema.Number,
    Schema.NullOr(Schema.Number)
  ]),
  Schema.Tuple([Schema.Literal("remove"), Schema.Number]),
  Schema.Tuple([Schema.Literal("removeChildren"), Schema.Number]),
  Schema.Tuple([
    Schema.Literal("setEvents"),
    Schema.Number,
    EventsSpecWire,
    Schema.NullOr(KeymapSpecWire)
  ]),
  Schema.Tuple([Schema.Literal("setHead"), HeadWire])
])
export type MutationOp = typeof MutationOp.Type

// -----------------------------------------------------------------------------
// JS -> Emacs Messages
// -----------------------------------------------------------------------------

export const HelloAckMessage = Schema.Struct({
  op: Schema.Literal("helloAck"),
  protocol: Schema.Literal(PROTOCOL_VERSION),
  server: Schema.String
})
export type HelloAckMessage = typeof HelloAckMessage.Type

export const MountMessage = Schema.Struct({
  op: Schema.Literal("mount"),
  mountId: Schema.String,
  surface: SurfaceSpec
})
export type MountMessage = typeof MountMessage.Type

export const UnmountMessage = Schema.Struct({
  op: Schema.Literal("unmount"),
  mountId: Schema.String,
  keepBuffer: Schema.optionalKey(Schema.Boolean)
})
export type UnmountMessage = typeof UnmountMessage.Type

export const CommitMessage = Schema.Struct({
  op: Schema.Literal("commit"),
  mountId: Schema.String,
  seq: Schema.Number,
  ops: Schema.Array(MutationOp)
})
export type CommitMessage = typeof CommitMessage.Type

export const CmdMessage = Schema.Struct({
  op: Schema.Literal("cmd"),
  reqId: Schema.String,
  mountId: Schema.String,
  method: Schema.String,
  args: Schema.Json
})
export type CmdMessage = typeof CmdMessage.Type

export const CmdCancelJsMessage = Schema.Struct({
  op: Schema.Literal("cmdCancel"),
  reqId: Schema.String
})
export type CmdCancelJsMessage = typeof CmdCancelJsMessage.Type

export const SubMessage = Schema.Struct({
  op: Schema.Literal("sub"),
  mountId: Schema.String,
  event: Schema.String,
  active: Schema.Boolean,
  spec: Schema.optionalKey(Schema.Json)
})
export type SubMessage = typeof SubMessage.Type

/**
 * Union of all messages sent from the TypeScript Effect UI host to Emacs.
 *
 * @since 0.1.0
 */
export const JsToEmacsMessage = Schema.Union([
  HelloAckMessage,
  MountMessage,
  UnmountMessage,
  CommitMessage,
  CmdMessage,
  CmdCancelJsMessage,
  SubMessage
])
export type JsToEmacsMessage = typeof JsToEmacsMessage.Type

// -----------------------------------------------------------------------------
// Emacs -> JS Messages
// -----------------------------------------------------------------------------

export const HelloMessage = Schema.Struct({
  op: Schema.Literal("hello"),
  protocol: Schema.String,
  emacsVersion: Schema.String,
  caps: Capabilities
})
export type HelloMessage = typeof HelloMessage.Type

export const EventMessage = Schema.Struct({
  op: Schema.Literal("event"),
  mountId: Schema.String,
  nodeId: Schema.Number,
  event: Schema.String,
  payload: Schema.Json
})
export type EventMessage = typeof EventMessage.Type

export const GlobalEventMessage = Schema.Struct({
  op: Schema.Literal("globalEvent"),
  mountId: Schema.String,
  event: Schema.String,
  payload: Schema.Json
})
export type GlobalEventMessage = typeof GlobalEventMessage.Type

export const CmdResultMessage = Schema.Struct({
  op: Schema.Literal("cmdResult"),
  reqId: Schema.String,
  value: Schema.Json
})
export type CmdResultMessage = typeof CmdResultMessage.Type

export const CmdCancelEmacsMessage = Schema.Struct({
  op: Schema.Literal("cmdCancel"),
  reqId: Schema.String,
  reason: Schema.String
})
export type CmdCancelEmacsMessage = typeof CmdCancelEmacsMessage.Type

export const CmdErrorMessage = Schema.Struct({
  op: Schema.Literal("cmdError"),
  reqId: Schema.String,
  code: Schema.String,
  message: Schema.String
})
export type CmdErrorMessage = typeof CmdErrorMessage.Type

/**
 * Union of all messages sent from Emacs (`effect-ui.el`) to the TypeScript host.
 *
 * @since 0.1.0
 */
export const EmacsToJsMessage = Schema.Union([
  HelloMessage,
  EventMessage,
  GlobalEventMessage,
  CmdResultMessage,
  CmdCancelEmacsMessage,
  CmdErrorMessage
])
export type EmacsToJsMessage = typeof EmacsToJsMessage.Type

// -----------------------------------------------------------------------------
// NDJSON Codecs
// -----------------------------------------------------------------------------

const decodeEmacsToJsUnknown = Schema.decodeUnknownSync(EmacsToJsMessage)
const decodeJsToEmacsUnknown = Schema.decodeUnknownSync(JsToEmacsMessage)
const encodeJsToEmacsUnknown = Schema.encodeUnknownSync(JsToEmacsMessage)
const encodeEmacsToJsUnknown = Schema.encodeUnknownSync(EmacsToJsMessage)

/**
 * Serializes a `JsToEmacsMessage` into a single NDJSON line ending with `\n`.
 *
 * @since 0.1.0
 */
export const encodeJsToEmacsLine = (
  message: JsToEmacsMessage
): Effect.Effect<string, ProtocolEncodeError> =>
  Effect.try({
    try: () => `${JSON.stringify(encodeJsToEmacsUnknown(message))}\n`,
    catch: (error) => new ProtocolEncodeError({ reason: String(error) })
  })

/**
 * Synchronous variant of {@link encodeJsToEmacsLine} for `Host.commit()`.
 *
 * @since 0.1.0
 */
export const encodeJsToEmacsLineSync = (message: JsToEmacsMessage): string =>
  `${JSON.stringify(encodeJsToEmacsUnknown(message))}\n`

/**
 * Serializes an `EmacsToJsMessage` into an NDJSON line (primarily for tests/fakes).
 *
 * @since 0.1.0
 */
export const encodeEmacsToJsLineSync = (message: EmacsToJsMessage): string =>
  `${JSON.stringify(encodeEmacsToJsUnknown(message))}\n`

/**
 * Parses and validates a single NDJSON line from Emacs.
 *
 * @since 0.1.0
 */
export const decodeEmacsToJsLine = (
  line: string
): Effect.Effect<EmacsToJsMessage, ProtocolDecodeError> =>
  Effect.try({
    try: () => decodeEmacsToJsUnknown(JSON.parse(line)),
    catch: (error) => new ProtocolDecodeError({ line, reason: String(error) })
  })

/**
 * Parses and validates a single NDJSON line from JS (primarily for tests/fakes).
 *
 * @since 0.1.0
 */
export const decodeJsToEmacsLine = (
  line: string
): Effect.Effect<JsToEmacsMessage, ProtocolDecodeError> =>
  Effect.try({
    try: () => decodeJsToEmacsUnknown(JSON.parse(line)),
    catch: (error) => new ProtocolDecodeError({ line, reason: String(error) })
  })
