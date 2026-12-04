import { FieldSet, Field, Input, Textarea, Checkbox, Label } from "@glaze/core/components";

export interface BlogPostFormState {
  title: string;
  content: string;
  categories: string;
  protected: boolean;
}

interface BlogPostFormFieldsProps {
  state: BlogPostFormState;
  onChange: (state: BlogPostFormState) => void;
}

export function BlogPostFormFields({ state, onChange }: BlogPostFormFieldsProps) {
  function set<K extends keyof BlogPostFormState>(key: K, value: BlogPostFormState[K]) {
    onChange({ ...state, [key]: value });
  }

  return (
    <FieldSet>
      <Field label="Title" orientation="vertical">
        <Input
          value={state.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder="Post title"
          autoFocus
        />
      </Field>

      <Field label="Content" orientation="vertical" description="Markdown">
        <Textarea
          value={state.content}
          onChange={(e) => set("content", e.target.value)}
          placeholder="Write your post in markdown…"
          rows={14}
        />
      </Field>

      <Field label="Categories" orientation="vertical" description="Comma-separated, e.g. vue, javascript, security">
        <Input
          value={state.categories}
          onChange={(e) => set("categories", e.target.value)}
          placeholder="vue, javascript, security"
        />
      </Field>

      <Field orientation="horizontal">
        <Label>
          <Checkbox checked={state.protected} onCheckedChange={(checked) => set("protected", checked === true)} />
          Protected (password-gated when published)
        </Label>
      </Field>
    </FieldSet>
  );
}
