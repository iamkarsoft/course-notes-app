/** Pieces shared by the pages that work something out with the user one question at a time. */

import React from "react";
import { Button, Text, Textarea } from "@glaze/core/components";
import { Loader2Icon } from "lucide-react";

/** What the user answered, set to the right like a sent message. */
export function Said({ children }: { children: React.ReactNode }) {
  return (
    <div className="self-end max-w-[75%] rounded-card bg-well px-3.5 py-2">
      <span className="sr-only">You said: </span>
      <Text>{children}</Text>
    </div>
  );
}

export function Choice({
  title,
  detail,
  disabled,
  onClick,
}: {
  title: string;
  detail: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex flex-col gap-0.5 rounded-control border border-separator px-4 py-3 text-left hover:bg-control-subtle disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
    >
      <Text variant="strong">{title}</Text>
      <Text variant="small" color="secondary">
        {detail}
      </Text>
    </button>
  );
}

export function Answer({
  label,
  hint,
  value,
  onChange,
  action,
  disabled,
  onSubmit,
  onCancel,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  action: string;
  disabled: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit();
      }}
    >
      <label className="flex flex-col gap-1.5">
        <Text variant="strong">{label}</Text>
        {hint && (
          <Text variant="small" color="secondary">
            {hint}
          </Text>
        )}
        <Textarea
          autoFocus
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-20"
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" variant="accent" disabled={disabled || !value.trim()}>
          {action}
        </Button>
        <Button type="button" variant="transparent" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function Working({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-2 py-2">
      <Loader2Icon aria-hidden className="size-4 text-secondary animate-spin" />
      <Text color="secondary">{children}</Text>
    </div>
  );
}

export function Failure({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3">
      <Text color="red">{message}</Text>
      <Button variant="filled" onClick={onRetry}>
        Try Again
      </Button>
    </div>
  );
}
