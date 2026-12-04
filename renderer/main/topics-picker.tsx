import React from "react";
import {
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  Field,
  Text,
} from "@glaze/core/components";
import { ChevronDownIcon } from "lucide-react";
import { useTopics } from "../lib/use-courses";

interface TopicsMenuProps {
  selectedIds: string[];
  onChange: (topicIds: string[]) => void;
  disabled?: boolean;
  /** The trigger element (rendered via `asChild`). */
  children: React.ReactElement;
}

/** Native checkable menu of every topic; toggling one adds/removes it from `selectedIds`. */
export function TopicsMenu({ selectedIds, onChange, disabled, children }: TopicsMenuProps) {
  const { data: topics = [] } = useTopics();
  return (
    <DropdownMenu disabled={disabled}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {topics.length === 0 ? (
          <DropdownMenuItem disabled>No topics yet</DropdownMenuItem>
        ) : (
          topics.map((t) => (
            <DropdownMenuCheckboxItem
              key={t.id}
              checked={selectedIds.includes(t.id)}
              onCheckedChange={(checked) =>
                onChange(checked ? [...selectedIds, t.id] : selectedIds.filter((id) => id !== t.id))
              }
            >
              {t.name}
            </DropdownMenuCheckboxItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface TopicsFieldProps {
  value: string[];
  onChange: (topicIds: string[]) => void;
}

/** Form field for tagging a learning path with topics — a tagged path is listed on each topic's page. */
export function TopicsField({ value, onChange }: TopicsFieldProps) {
  const { data: topics = [] } = useTopics();
  const names = value
    .map((id) => topics.find((t) => t.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  return (
    <Field
      label="Topics"
      description="Optional — the path is also listed on each chosen topic's page."
      orientation="vertical"
    >
      <div className="flex items-center gap-2 min-w-0">
        <TopicsMenu selectedIds={value} onChange={onChange}>
          <Button variant="muted" size="small" className="shrink-0">
            {value.length > 0 ? "Edit Topics" : "Choose Topics"}
            <ChevronDownIcon className="size-3.5 text-secondary" />
          </Button>
        </TopicsMenu>
        <Text variant="small" color={names.length > 0 ? "secondary" : "tertiary"} truncate>
          {names.length > 0 ? names.join(", ") : "None"}
        </Text>
      </div>
    </Field>
  );
}
