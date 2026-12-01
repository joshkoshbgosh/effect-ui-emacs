/**
 * The Emacs element vocabulary for `@effect/ui`: Emacs-native tags on `h`,
 * typed plain-data event payloads, face and keymap builders, the `Emacs.Host`
 * service, and typed node refs.
 *
 * Define Emacs components with `Emacs.component`, which supplies the Emacs
 * vocabulary automatically, and type reusable pure Emacs view functions with
 * `Emacs.H<Msg>`.
 *
 * @since 0.1.0
 */
import * as Component from "@effect/ui/Component"
import * as Renderer from "@effect/ui/Renderer"
import * as View from "@effect/ui/View"
import * as Context from "effect/Context"
import type * as Effect from "effect/Effect"
import type { EmacsBridgeError } from "./EmacsBridge.ts"

// -----------------------------------------------------------------------------
// Faces & Layout Styling Models
// -----------------------------------------------------------------------------

/**
 * Emacs face attribute plist serialized over the wire to `effect-ui-layout`.
 *
 * @since 0.1.0
 */
export interface FaceAttrs {
  readonly inherit?: string | ReadonlyArray<string> | undefined
  readonly foreground?: string | undefined
  readonly background?: string | undefined
  readonly weight?:
    | "ultra-bold"
    | "extra-bold"
    | "bold"
    | "semi-bold"
    | "normal"
    | "semi-light"
    | "light"
    | "extra-light"
    | "ultra-light"
    | undefined
  readonly slant?: "italic" | "oblique" | "normal" | "reverse-italic" | undefined
  readonly underline?: boolean | string | undefined
  readonly strikeThrough?: boolean | string | undefined
  readonly overline?: boolean | string | undefined
  readonly inverseVideo?: boolean | undefined
  readonly extend?: boolean | undefined
  readonly height?: number | undefined
  readonly box?:
    | boolean
    | {
      readonly lineWidth?: number | readonly [number, number] | undefined
      readonly color?: string | undefined
      readonly style?: "released-button" | "pressed-button" | "flat-button" | undefined
    }
    | undefined
}

/**
 * An Emacs face specification: a semantic face name (`"bold"`, `"shadow"`,
 * `"error"`, `"magit-section-heading"`), a dynamic attribute object, or an
 * ordered list of face specs.
 *
 * @since 0.1.0
 */
export type FaceSpec = string | FaceAttrs | ReadonlyArray<string | FaceAttrs>

/**
 * Layout metrics returned by `EmacsCommand.measure`.
 *
 * @since 0.1.0
 */
export interface NodeRect {
  readonly startPoint: number
  readonly endPoint: number
  readonly line: number
  readonly column: number
  readonly x?: number | undefined
  readonly y?: number | undefined
  readonly width?: number | undefined
  readonly height?: number | undefined
}

/**
 * Handle for a rendered node tracked by `EmacsHost` (used by typed `Emacs.ref`).
 *
 * @since 0.1.0
 */
export interface EmacsNode {
  readonly id: number
  readonly tag: string
}

// -----------------------------------------------------------------------------
// Host Service (FrameworkService for EmacsCommand.*)
// -----------------------------------------------------------------------------

/**
 * Imperative Emacs host operations used by `EmacsCommand`. Provided
 * automatically by `EmacsHost.layer` / `EmacsHost.mountEffect`.
 *
 * @since 0.1.0
 */
export class Host extends Context.Service<Host, {
  readonly mountId: string
  readonly gotoNode: (node: EmacsNode) => Effect.Effect<void, EmacsBridgeError>
  readonly focus: (node: EmacsNode) => Effect.Effect<void, EmacsBridgeError>
  readonly measure: (node: EmacsNode) => Effect.Effect<NodeRect | null, EmacsBridgeError>
  readonly call: (method: string, args?: unknown) => Effect.Effect<unknown, EmacsBridgeError>
  readonly quit: () => Effect.Effect<void, EmacsBridgeError>
}>()("@effect/ui-emacs/Emacs/Host") {}

declare module "@effect/ui/Command" {
  interface FrameworkServices {
    readonly EmacsHost: Host
  }
}

// -----------------------------------------------------------------------------
// Plain-Data Event Payloads
// -----------------------------------------------------------------------------

export interface PressPayload {
  readonly source: "keyboard" | "mouse"
  readonly key: string
  readonly point: number
  readonly prefixArg: number | null
}

export interface TogglePayload {
  readonly source: "keyboard" | "mouse"
  readonly point: number
}

export interface KeyPayload {
  readonly key: string
  readonly point: number
  readonly prefixArg: number | null
}

export interface PointPayload {
  readonly point: number
}

export interface ValuePayload {
  readonly value: string
  readonly cursor?: number | undefined
}

export interface FocusPayload {}
export interface BlurPayload {}

/**
 * Shared events available on every Emacs element.
 *
 * @since 0.1.0
 */
export interface BaseEvents {
  readonly press: PressPayload
  readonly toggle: TogglePayload
  readonly pointEnter: PointPayload
  readonly pointLeave: PointPayload
  readonly focus: FocusPayload
  readonly blur: BlurPayload
  readonly [keyEvent: `key:${string}`]: KeyPayload
}

/**
 * Events available on a specific Emacs tag.
 *
 * @since 0.1.0
 */
export type EventsOf<K extends string> = K extends "input" | "textarea"
  ? BaseEvents & {
    readonly input: ValuePayload
    readonly change: ValuePayload
    readonly submit: ValuePayload
  }
  : BaseEvents

// -----------------------------------------------------------------------------
// Tag Taxonomy
// -----------------------------------------------------------------------------

/**
 * Presentation surface and buffer chrome tags.
 *
 * @since 0.1.0
 */
export const surfaceTags = [
  "buffer",
  "headerLine",
  "modeLine",
  "tabLine",
  "childFrame",
  "sideWindow"
] as const

/**
 * Structural layout and block container tags.
 *
 * @since 0.1.0
 */
export const layoutTags = [
  "section",
  "box",
  "col",
  "row",
  "table",
  "tableRow",
  "tableCell",
  "list",
  "listItem"
] as const

/**
 * Inline text and interactive text-parent tags.
 *
 * @since 0.1.0
 */
export const textParentTags = [
  "text",
  "heading",
  "span",
  "b",
  "i",
  "u",
  "badge",
  "link",
  "button"
] as const

/**
 * Void (leaf) tags that cannot accept `.children(...)` and are configured
 * purely via props.
 *
 * @since 0.1.0
 */
export const voidTags = [
  "input",
  "textarea",
  "spacer",
  "separator",
  "icon",
  "image",
  "svg",
  "code",
  "diff",
  "br"
] as const

/**
 * Tags allowed to hold direct text children.
 *
 * @since 0.1.0
 */
export const textParents = [
  ...surfaceTags,
  ...layoutTags,
  ...textParentTags
] as const

export type SurfaceTag = typeof surfaceTags[number]
export type LayoutTag = typeof layoutTags[number]
export type TextParentTag = typeof textParentTags[number]
export type VoidTag = typeof voidTags[number]
export type ContainerTag = SurfaceTag | LayoutTag
export type TagName = ContainerTag | TextParentTag | VoidTag

/**
 * Mapping from Emacs tag name to its typed node handle.
 *
 * @since 0.1.0
 */
export type TagNodeMap = {
  readonly [K in TagName]: EmacsNode & { readonly tag: K }
}

// -----------------------------------------------------------------------------
// Element Builders
// -----------------------------------------------------------------------------

const mergeKeymap = <B extends View.ElementBuilder<any, any, any, any, any>>(
  builder: B,
  bindings: Readonly<Record<string, View.Handler<any, KeyPayload>>>
): B => {
  let nextHandlers: Record<string, View.Handler<any, any>> | undefined
  let nextOptions: Record<string, View.EventOptions> | undefined
  for (const chord in bindings) {
    if (!Object.hasOwn(bindings, chord)) continue
    const handler = bindings[chord]
    if (handler === undefined) continue
    const eventName = `key:${chord}`
    nextHandlers ??= { ...builder.handlers }
    nextOptions ??= { ...builder.eventOptions }
    nextHandlers[eventName] = handler
    nextOptions[eventName] = { preventDefault: "always" }
  }
  return nextHandlers === undefined
    ? builder
    : View.withFields(builder, {
      handlers: nextHandlers,
      eventOptions: nextOptions!
    })
}

/**
 * Base builder for Emacs leaf (void) elements that do not accept `.children(...)`.
 *
 * @since 0.1.0
 */
export class VoidElement<
  out Msg,
  out R = never,
  in out E = Record<string, unknown>,
  in out Node = EmacsNode,
  out Tag extends string = string
> extends View.ElementBuilder<Msg, R, E, Node, Tag> {
  declare readonly "~With"?: VoidElement<
    Msg,
    R | this["~Add"],
    E,
    Node,
    Tag
  >

  /** Sets the Emacs face (symbol name, attribute object, or list of faces). */
  face(face: FaceSpec | undefined): this {
    return this.prop("face", face) as any
  }

  /** Sets the indentation level (spaces/columns via `line-prefix`/`wrap-prefix`). */
  indent(indent: number | undefined): this {
    return this.prop("indent", indent) as any
  }

  /** Hides or shows this element's rendered span (via invisible overlay/property). */
  hidden(hidden: boolean): this {
    return this.prop("hidden", hidden) as any
  }

  /** Sets Emacs `help-echo` tooltip text shown in the echo area or mouse hover. */
  helpEcho(text: string | undefined): this {
    return this.prop("helpEcho", text) as any
  }

  /**
   * Declares Emacs key chord bindings active while point is inside this node
   * (bubbling up from the innermost node at point).
   */
  keymap(
    bindings: Readonly<Record<string, View.Handler<Msg, KeyPayload>>>
  ): this {
    return mergeKeymap(this, bindings)
  }

  /** Sets whether a `button`, `input`, or `textarea` is disabled. */
  disabled(
    this: VoidElement<Msg, R, E, Node, Tag>,
    disabled: boolean
  ): this {
    return this.prop("disabled", disabled) as any
  }

  /** Sets the controlled text value of an `input` or `textarea`. */
  value<N extends EmacsNode & { readonly tag: "input" | "textarea" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    value: string
  ): this {
    return this.prop("value", value) as any
  }

  /** Sets placeholder text for an `input` or `textarea`. */
  placeholder<N extends EmacsNode & { readonly tag: "input" | "textarea" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    placeholder: string | null
  ): this {
    return this.prop("placeholder", placeholder) as any
  }

  /** Sets alignment target for a `spacer` (`"right"`, `"center"`, or column number). */
  align<N extends EmacsNode & { readonly tag: "spacer" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    align: "left" | "right" | "center" | number
  ): this {
    return this.prop("align", align) as any
  }

  /** Sets the raw text source of a `code` or `diff` leaf element. */
  source<N extends EmacsNode & { readonly tag: "code" | "diff" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    source: string
  ): this {
    return this.prop("content", source) as any
  }

  /** Sets the Emacs major mode or language name for syntax highlighting a `code` block. */
  language<N extends EmacsNode & { readonly tag: "code" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    language: string
  ): this {
    return this.prop("language", language) as any
  }

  /** Sets the target URL or location for a `link` element. */
  href<N extends EmacsNode & { readonly tag: "link" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    url: string | undefined
  ): this {
    return this.prop("href", url) as any
  }

  /** Sets the separator character or width for a `separator` leaf element. */
  char<N extends EmacsNode & { readonly tag: "separator" }>(
    this: VoidElement<Msg, R, E, N, Tag>,
    char: string
  ): this {
    return this.prop("char", char) as any
  }
}

/**
 * Builder for Emacs elements that accept children (surfaces, layout blocks,
 * and inline text-parent elements).
 *
 * @since 0.1.0
 */
export class ContainerElement<
  out Msg,
  out R = never,
  in out E = Record<string, unknown>,
  in out Node = EmacsNode,
  out Tag extends string = string
> extends VoidElement<Msg, R, E, Node, Tag> {
  declare readonly "~With"?: ContainerElement<
    Msg,
    R | this["~Add"],
    E,
    Node,
    Tag
  >

  /** Appends children (elements, text, child components, or arrays) to this element. */
  children<This, const C extends ReadonlyArray<View.Input<Msg, unknown>>>(
    this: This,
    ...inputs: C
  ): View.WithRequirements<This, View.Requirements<C[number]>>
  children(...inputs: ReadonlyArray<View.Input<Msg, unknown>>): unknown {
    return View.withContent(this, inputs)
  }
}

// -----------------------------------------------------------------------------
// Vocabulary Registration
// -----------------------------------------------------------------------------

/**
 * All Emacs element builders installed on `h`.
 *
 * @since 0.1.0
 */
export type Tags<Msg> =
  & {
    readonly [K in ContainerTag | TextParentTag]: View.Shorthand<
      ContainerElement<Msg, never, EventsOf<K>, TagNodeMap[K], K>
    >
  }
  & {
    readonly [K in VoidTag]: VoidElement<
      Msg,
      never,
      EventsOf<K>,
      TagNodeMap[K],
      K
    >
  }

/**
 * The type-level Emacs vocabulary.
 *
 * @since 0.1.0
 */
export interface Elements extends View.Elements {
  readonly Tags: Tags<this["Msg"]>
  readonly Host: Host
}

/**
 * The view helper for reusable pure Emacs view functions without a component
 * definition.
 *
 * @since 0.1.0
 */
export type H<Msg> = View.WithTags<Msg, unknown, Elements>

/**
 * Phantom type carrier so the `Emacs` namespace satisfies `View.Vocabulary<Elements>`.
 *
 * @since 0.1.0
 */
export const Elements: Elements | undefined = undefined

/**
 * Vocabulary name matched against `Host.elements`.
 *
 * @since 0.1.0
 */
export const name = "emacs"

const makeTags = (): Readonly<
  Record<string, VoidElement<any, any, any, any, any>>
> => {
  const out: Record<string, VoidElement<any, any, any, any, any>> = {}
  for (const tag of surfaceTags) {
    out[tag] = View.shorthand(new ContainerElement(tag))
  }
  for (const tag of layoutTags) {
    out[tag] = View.shorthand(new ContainerElement(tag))
  }
  for (const tag of textParentTags) {
    out[tag] = View.shorthand(new ContainerElement(tag))
  }
  for (const tag of voidTags) {
    out[tag] = new VoidElement(tag)
  }
  return out
}

/**
 * Root element builders installed on `h`.
 *
 * @since 0.1.0
 */
export const tags: Readonly<
  Record<string, VoidElement<any, any, any, any, any>>
> = makeTags()

/**
 * Standalone Emacs vocabulary value for `Component.define({ elements })`.
 *
 * @since 0.1.0
 */
export const vocabulary: View.Vocabulary<Elements> = {
  name,
  tags,
  textParents
}

/**
 * Defines a component with the Emacs element vocabulary already supplied,
 * equivalent to `Component.define({ ...options, elements: Emacs.vocabulary })`.
 *
 * @since 0.1.0
 */
export const component: Component.Define<Elements> = Component.withElements(
  vocabulary
)

/**
 * Declares a ref typed to the Emacs node of `tag`.
 *
 * @since 0.1.0
 */
export const ref = <K extends TagName>(
  name: string,
  _tag: K
): Renderer.Ref<TagNodeMap[K]> => Renderer.ref<TagNodeMap[K]>(name)
