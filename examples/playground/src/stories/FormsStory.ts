import * as UiSchema from "@effect/ui/UiSchema"
import * as Emacs from "@effect/ui-emacs/Emacs"
import {
  Field,
  Fieldset,
  FileDrop,
  Form,
  Input,
  OTPField,
  Separator
} from "@effect/ui-emacs/kit"
import * as Schema from "effect/Schema"
import { StoryEvents, StoryProps } from "../StoryTypes.ts"

const Msg = UiSchema.TaggedEnum({
  SetName: { value: Schema.String },
  SetEmail: { value: Schema.String },
  SetBio: { value: Schema.String },
  SetOtp: { value: Schema.String },
  OtpCompleted: { value: Schema.String },
  PickedFile: { path: Schema.String },
  SubmittedForm: {}
})

export const FormsStory = Emacs.component({
  name: "FormsStory",
  props: StoryProps,
  model: Schema.Struct({
    name: Schema.String,
    email: Schema.String,
    bio: Schema.String,
    otp: Schema.String,
    otpVerified: Schema.Boolean,
    attachment: Schema.NullOr(Schema.String),
    lastSubmission: Schema.NullOr(Schema.String)
  }),
  message: Msg,
  events: StoryEvents
}).make({
  init: () => ({
    name: "Ada Lovelace",
    email: "ada@analytical.engine",
    bio: "Inline Emacs textarea.\nPress RET for newline, C-c C-c to submit.",
    otp: "42",
    otpVerified: false,
    attachment: null,
    lastSubmission: null
  }),
  update: {
    SetName: ($, { value }) =>
      $.evolve({ name: value }).emit(
        StoryEvents.Action({ component: "Input", event: "NameChanged", detail: JSON.stringify(value) })
      ),
    SetEmail: ($, { value }) =>
      $.evolve({ email: value }).emit(
        StoryEvents.Action({ component: "Input", event: "EmailChanged", detail: JSON.stringify(value) })
      ),
    SetBio: ($, { value }) =>
      $.evolve({ bio: value }).emit(
        StoryEvents.Action({
          component: "Textarea",
          event: "Changed",
          detail: `${value.length} chars`
        })
      ),
    SetOtp: ($, { value }) =>
      $.evolve({ otp: value, otpVerified: value.length === 4 }).emit(
        StoryEvents.Action({ component: "OTPField", event: "Changed", detail: JSON.stringify(value) })
      ),
    OtpCompleted: ($, { value }) =>
      $.evolve({ otpVerified: true }).emit(
        StoryEvents.Action({ component: "OTPField", event: "Completed", detail: `code=${value}` })
      ),
    PickedFile: ($, { path }) =>
      $.evolve({ attachment: path }).emit(
        StoryEvents.Action({ component: "FileDrop", event: "Picked", detail: path })
      ),
    SubmittedForm: ($) => {
      const summary = `${$.model.name} <${$.model.email}> (otp=${$.model.otp || "none"})`
      return $.evolve({ lastSubmission: summary }).emit(
        StoryEvents.Action({ component: "Form", event: "Submitted", detail: summary })
      )
    }
  },
  view: (h, m) => {
    const p = h.props
    const errors: Record<string, string> = {}
    if (m.name.trim().length < 2) errors["name"] = "Name must be at least 2 characters"
    if (!m.email.includes("@")) errors["email"] = "Email must contain @"

    return Form(h, {
      props: { errors, disabled: p.disabled },
      onEmit: { Submitted: () => Msg.SubmittedForm() },
      view: (form) =>
        form.root(h.col).children(
          h.heading.face("font-lock-keyword-face").children("1. Inline Editable Form, Fieldset & Live Validation"),
          h.row(
            h.span.face("shadow").children("Move point into any highlighted field (or press TAB) and type directly in Emacs.")
          ),
          Fieldset(h, {
            props: { disabled: p.disabled },
            view: (fs) =>
              fs.root(h.box.indent(2)).children(
                fs.legend(h.row.face("bold")).children("Profile Details"),
                Field(h, {
                  key: "name",
                  props: {
                    name: "name",
                    error: form.errorFor("name"),
                    disabled: p.disabled
                  },
                  view: (fld) =>
                    fld.root(h.col).children(
                      h.row(
                        fld.label(h.span).children("Name:  "),
                        fld.control(
                          Input(h, {
                            value: m.name,
                            placeholder: "Your full name",
                            disabled: p.disabled,
                            invalid: fld.invalid,
                            onValueChange: (value) => Msg.SetName({ value })
                          })
                        ),
                        "  ",
                        h.span.face("shadow").children(
                          `[dirty=${fld.dirty ? "yes" : "no"} touched=${fld.touched ? "yes" : "no"}]`
                        )
                      ),
                      fld.error(h.row.children("  ⚠ ", fld.errorText ?? ""))
                    )
                }),
                Field(h, {
                  key: "email",
                  props: {
                    name: "email",
                    error: form.errorFor("email"),
                    disabled: p.disabled
                  },
                  view: (fld) =>
                    fld.root(h.col).children(
                      h.row(
                        fld.label(h.span).children("Email: "),
                        fld.control(
                          Input(h, {
                            value: m.email,
                            placeholder: "name@example.com",
                            disabled: p.disabled,
                            invalid: fld.invalid,
                            onValueChange: (value) => Msg.SetEmail({ value })
                          })
                        )
                      ),
                      fld.error(h.row.children("  ⚠ ", fld.errorText ?? ""))
                    )
                }),
                !p.compact
                  ? h.col(
                    h.row(h.span.face("shadow").children("Bio (multi-line h.textarea):")),
                    h.row(
                      h.textarea
                        .value(m.bio)
                        .disabled(p.disabled)
                        .face("widget-field")
                        .on("input", ({ value }) => Msg.SetBio({ value }))
                    )
                  )
                  : undefined
              )
          }),
          Separator(h),

          h.heading.face("font-lock-keyword-face").children("2. OTPField & Native Emacs FileDrop"),
          OTPField(h, {
            props: { value: m.otp, length: 4, disabled: p.disabled },
            onEmit: {
              Changed: ({ value }) => Msg.SetOtp({ value }),
              Completed: ({ value }) => Msg.OtpCompleted({ value })
            },
            view: (otp) =>
              otp.root(h.row).children(
                "Verification Code: ",
                h.b(otp.formatted),
                "  Edit: ",
                otp.input(h.input.placeholder("4 digits").face("widget-field")),
                "  ",
                m.otpVerified
                  ? h.badge.face("success").children("VERIFIED")
                  : h.span.face("shadow").children("(type 4 digits)")
              )
          }),
          FileDrop(h, {
            props: { prompt: "Attach file (Emacs read-file-name): ", disabled: p.disabled },
            onEmit: { Picked: ({ path }) => Msg.PickedFile({ path }) },
            view: (fd) =>
              fd.zone(h.row).children(
                h.button.disabled(p.disabled).children("[Attach File via read-file-name]"),
                "  ",
                h.span.face(m.attachment ? "font-lock-string-face" : "shadow").children(
                  m.attachment ?? "(no file attached)"
                )
              )
          }),
          Separator(h),

          h.row(
            form.submit(h.button.face("success")).children("[Submit Form (C-c C-c)]"),
            "  ",
            h.span.face(form.hasErrors ? "error" : "shadow").children(
              form.hasErrors
                ? `${form.errorEntries.length} validation error(s)`
                : m.lastSubmission
                ? `Last submit (#${form.submitCount}): ${m.lastSubmission}`
                : "Ready to submit"
            )
          )
        )
    })
  }
})
