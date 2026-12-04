import { FieldSet, Field, Input, Textarea } from "@glaze/core/components";

export interface StepFormState {
  name: string;
  url: string;
  notes: string;
}

interface StepFormFieldsProps {
  state: StepFormState;
  onChange: (state: StepFormState) => void;
}

/** Shared Name / URL / Notes fields for adding and editing a step. Only Name is required. */
export function StepFormFields({ state, onChange }: StepFormFieldsProps) {
  return (
    <FieldSet>
      <Field label="Name" orientation="vertical">
        <Input
          value={state.name}
          onChange={(e) => onChange({ ...state, name: e.target.value })}
          placeholder="e.g. Learn CSS Flexbox"
          autoFocus
        />
      </Field>
      <Field label="Link" description="Optional" orientation="vertical">
        <Input
          type="url"
          value={state.url}
          onChange={(e) => onChange({ ...state, url: e.target.value })}
          placeholder="https://…"
        />
      </Field>
      <Field label="Notes" description="Optional" orientation="vertical">
        <Textarea
          value={state.notes}
          onChange={(e) => onChange({ ...state, notes: e.target.value })}
          placeholder="What to focus on, resources, reminders…"
          rows={3}
        />
      </Field>
    </FieldSet>
  );
}
