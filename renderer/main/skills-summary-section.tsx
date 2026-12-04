import React from "react";
import { Button, Text, Separator } from "@glaze/core/components";
import { ClipboardIcon, RefreshCwIcon } from "lucide-react";
import { renderMarkdown } from "../lib/markdown";
import { toast } from "@glaze/core/components";

interface SkillsSummarySectionProps {
  summary: string;
  onRegenerate: () => void;
}

/** Renders the persisted CV/skills markdown summary below a topic's or path's content,
 *  with a Copy button and a Regenerate action that reopens the Summarize dialog. */
export function SkillsSummarySection({ summary, onRegenerate }: SkillsSummarySectionProps) {
  const contentRef = React.useRef<HTMLDivElement>(null);

  const renderedHtml = React.useMemo(() => renderMarkdown(summary), [summary]);

  React.useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    root.innerHTML = renderedHtml;
  }, [renderedHtml]);

  async function handleCopy() {
    await navigator.clipboard.writeText(summary);
    toast.success("Copied to clipboard");
  }

  return (
    <div className="mb-4">
      <div className="flex items-center gap-1 mb-2 group">
        <Text variant="large-strong" as="h3" className="flex-1 min-w-0">
          Summary
        </Text>
        <div className="flex items-center gap-0.5">
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Copy summary"
            onClick={handleCopy}
          >
            <ClipboardIcon className="size-3.5 text-tertiary" />
          </Button>
          <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5">
            <Button
              variant="transparent"
              size="small"
              iconOnly
              aria-label="Regenerate summary"
              onClick={onRegenerate}
            >
              <RefreshCwIcon className="size-3.5 text-tertiary" />
            </Button>
          </div>
        </div>
      </div>

      <div className="bg-well rounded-card p-4">
        <div ref={contentRef} className="prose-content" />
      </div>

      <Separator className="mt-4" />
    </div>
  );
}
