import React from "react";
import {
  FieldSet,
  Field,
  Input,
  Textarea,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  Badge,
} from "@glaze/core/components";
import { XIcon } from "lucide-react";
import type { Chapter } from "../lib/courses-api";

export interface LessonFormState {
  name: string;
  type: "markdown" | "link";
  content: string;
  notes: string;
  tags: string[];
  chapterId: string | null;
}

interface LessonFormFieldsProps {
  state: LessonFormState;
  onChange: (state: LessonFormState) => void;
  chapters: Chapter[];
  showChapterSelect?: boolean;
}

export function LessonFormFields({ state, onChange, chapters, showChapterSelect }: LessonFormFieldsProps) {
  const [tagInput, setTagInput] = React.useState("");

  function set<K extends keyof LessonFormState>(key: K, value: LessonFormState[K]) {
    onChange({ ...state, [key]: value });
  }

  function handleTagInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTag();
    }
    if (e.key === "Backspace" && tagInput === "" && state.tags.length > 0) {
      const next = [...state.tags];
      next.pop();
      set("tags", next);
    }
  }

  function addTag() {
    const tag = tagInput.trim().replace(/,$/, "");
    if (tag && !state.tags.includes(tag)) {
      set("tags", [...state.tags, tag]);
    }
    setTagInput("");
  }

  function removeTag(tag: string) {
    set("tags", state.tags.filter((t) => t !== tag));
  }

  return (
    <FieldSet>
      <Field label="Name" orientation="vertical">
        <Input
          value={state.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="Lesson name"
          autoFocus
        />
      </Field>

      <Field label="Type" orientation="vertical">
        <Select value={state.type} onValueChange={(v) => set("type", v as "markdown" | "link")}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="markdown">Markdown note</SelectItem>
            <SelectItem value="link">Link / URL</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      {showChapterSelect && (
        <Field label="Chapter" orientation="vertical">
          <Select
            value={state.chapterId ?? "__none__"}
            onValueChange={(v) => set("chapterId", v === "__none__" ? null : v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">No chapter</SelectItem>
              {chapters.map((ch) => (
                <SelectItem key={ch.id} value={ch.id}>
                  {ch.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      )}

      <Field label={state.type === "link" ? "URL" : "Content"} orientation="vertical">
        {state.type === "link" ? (
          <Input
            type="url"
            value={state.content}
            onChange={(e) => set("content", e.target.value)}
            placeholder="https://…"
          />
        ) : (
          <Textarea
            value={state.content}
            onChange={(e) => set("content", e.target.value)}
            placeholder="Write markdown here…"
            rows={10}
          />
        )}
      </Field>

      <Field label="Notes" orientation="vertical">
        <Textarea
          value={state.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Optional notes — shown under the lesson in the list…"
          rows={3}
        />
      </Field>

      <Field label="Tags" orientation="vertical">
        <div className="flex flex-col gap-2">
          {state.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {state.tags.map((tag) => (
                <span key={tag} className="flex items-center gap-1">
                  <Badge color="blue" size="small">
                    {tag}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => removeTag(tag)}
                    className="text-tertiary hover:text-primary transition-colors"
                    aria-label={`Remove tag ${tag}`}
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <Input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={handleTagInputKeyDown}
            onBlur={addTag}
            placeholder="Add tags (press Enter or comma)"
          />
        </div>
      </Field>
    </FieldSet>
  );
}
