/**
 * Emacs-native FileDrop / FilePicker backed by `EmacsCommand.readFileName`.
 *
 * Pressing `RET`/clicking `trigger` invokes Emacs's native `read-file-name`
 * (with full Vertico/Orderless/TRAMP path completion!) and emits `Picked`.
 *
 * @since 0.1.0
 */
import * as UiSchema from "@effect/ui/UiSchema"
import * as Option from "effect/Option"
import * as Schema from "effect/Schema"
import * as Emacs from "../Emacs.ts"
import * as EmacsCommand from "../EmacsCommand.ts"

export const FileDropProps = Schema.Struct({
  prompt: Schema.optional(Schema.String),
  dir: Schema.optional(Schema.String),
  mustMatch: Schema.optional(Schema.Boolean),
  disabled: Schema.optional(Schema.Boolean)
})
export type FileDropProps = typeof FileDropProps.Type

export const FileDropEvents = UiSchema.TaggedEnum({
  Picked: { path: Schema.String }
})
export type FileDropEvents = typeof FileDropEvents.Type

const FileDropMessage = UiSchema.TaggedEnum({
  Triggered: {},
  SelectedFile: { path: Schema.Option(Schema.String) }
})

export const FileDrop = Emacs.component({
  name: "FileDrop",
  props: FileDropProps,
  model: Schema.Null,
  message: FileDropMessage,
  events: FileDropEvents
}).make({
  init: () => null,
  update: {
    Triggered: ($) => {
      if ($.props.disabled === true) return $.model
      const args: {
        readonly prompt: string
        readonly dir?: string
        readonly mustMatch?: boolean
      } = {
        prompt: $.props.prompt ?? "File: ",
        ...($.props.dir !== undefined ? { dir: $.props.dir } : {}),
        ...($.props.mustMatch !== undefined ? { mustMatch: $.props.mustMatch } : {})
      }
      return $.run(
        EmacsCommand.readFileName(args, (path) =>
          FileDropMessage.SelectedFile({ path })
        )
      )
    },
    SelectedFile: ($, { path }) =>
      Option.isSome(path) && path.value.length > 0
        ? $.emit(FileDropEvents.Picked({ path: path.value }))
        : $.model
  },
  parts: (p) => {
    const disabled = p.props.disabled === true
    return {
      disabled,
      zone: p.part((b) =>
        b
          .prop("disabled", disabled)
          .on("press", FileDropMessage.Triggered(), { preventDefault: "always" })
      )
    }
  }
})
