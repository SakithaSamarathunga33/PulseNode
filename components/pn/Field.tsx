"use client"

import { FloatingLabelInput, type FloatingLabelInputProps } from "@/components/interior/floating-label"
import { useInlineValidation, type Validator } from "@/components/interior/inline-validation"

const PASS: Validator = () => null

/**
 * Text field with a floating label (interior `floating-label`). Controlled:
 *   <Field label="Domain" value={v} onChange={setV} validate={v => v.includes(".") ? null : "Enter a full domain"} />
 * `validate` runs on blur, then live while the value is invalid (interior `inline-validation`);
 * `error` shows a server/submit error as-is. Either one marks the field invalid and replaces `hint`.
 * Textareas are not covered (floating-label has no textarea); keep the shadcn Textarea for those.
 */
export function Field({ value, onChange, validate, error, hint, onBlur, ...rest }: Omit<FloatingLabelInputProps, "value" | "defaultValue" | "onChange" | "invalid"> & {
  value: string
  onChange: (value: string) => void
  validate?: Validator
  /** External error (e.g. from the API); wins over `validate`. */
  error?: string | null
}) {
  const check = useInlineValidation({ value, validate: validate ?? PASS })
  const message = error || check.error
  return (
    <>
      <FloatingLabelInput
        {...rest}
        value={value}
        onChange={v => onChange(v)}
        onBlur={() => { if (validate) check.commit(); onBlur?.() }}
        invalid={!!message}
        hint={message || hint}
      />
      <span role="status" aria-live="polite" className="sr-only">{message ?? ""}</span>
    </>
  )
}
