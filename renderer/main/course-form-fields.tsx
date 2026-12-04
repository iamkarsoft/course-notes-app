import { FieldSet, Field, Input, Textarea } from "@glaze/core/components";

export interface CourseFormState {
  name: string;
  url: string;
  provider: string;
  notes: string;
}

interface CourseFormFieldsProps {
  state: CourseFormState;
  onChange: (state: CourseFormState) => void;
}

export function CourseFormFields({ state, onChange }: CourseFormFieldsProps) {
  function set<K extends keyof CourseFormState>(key: K, value: CourseFormState[K]) {
    onChange({ ...state, [key]: value });
  }

  return (
    <FieldSet>
      <Field label="Name" orientation="vertical">
        <Input
          value={state.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="e.g. The Complete React Course"
          autoFocus
        />
      </Field>

      <Field label="URL" orientation="vertical" description="Optional">
        <Input
          type="url"
          value={state.url}
          onChange={(e) => set("url", e.target.value)}
          placeholder="https://…"
        />
      </Field>

      <Field label="Provider" orientation="vertical" description="Optional — e.g. Udemy, YouTube, Coursera">
        <Input
          value={state.provider}
          onChange={(e) => set("provider", e.target.value)}
          placeholder="e.g. Udemy"
        />
      </Field>

      <Field label="Notes" orientation="vertical">
        <Textarea
          value={state.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Optional notes about this course…"
          rows={4}
        />
      </Field>
    </FieldSet>
  );
}
