import React from "react";
import {
  Dialog,
  Field,
  FieldGroup,
  Input,
  Textarea,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@glaze/core/components";
import { BracesIcon } from "lucide-react";
import type { MetaTemplate } from "../lib/meta-templates-api";
import { useCreateMetaTemplate, useUpdateMetaTemplate } from "../lib/use-meta-templates";
import { useTemplateVariables } from "../lib/use-template-variables";

const CONTENT_TEXTAREA_ID = "meta-template-content-textarea";

interface MetaTemplateDialogProps {
  template: MetaTemplate | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MetaTemplateDialog({ template, open, onOpenChange }: MetaTemplateDialogProps) {
  const [name, setName] = React.useState(template?.name ?? "");
  const [content, setContent] = React.useState(template?.content ?? "");
  const createTemplate = useCreateMetaTemplate();
  const updateTemplate = useUpdateMetaTemplate();
  const { data: variables = [] } = useTemplateVariables();

  React.useEffect(() => {
    if (open) {
      setName(template?.name ?? "");
      setContent(template?.content ?? "");
    }
  }, [open, template]);

  const saving = createTemplate.isPending || updateTemplate.isPending;

  async function handleConfirm() {
    if (template) {
      await updateTemplate.mutateAsync({ id: template.id, name: name.trim(), content });
    } else {
      await createTemplate.mutateAsync({ name: name.trim(), content });
    }
    onOpenChange(false);
  }

  function handleInsertVariable(variableName: string) {
    const token = `{{${variableName}}}`;
    const el = document.getElementById(CONTENT_TEXTAREA_ID) as HTMLTextAreaElement | null;
    if (el && document.activeElement === el && el.selectionStart !== null) {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const next = content.slice(0, start) + token + content.slice(end);
      setContent(next);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + token.length;
        el.setSelectionRange(pos, pos);
      });
    } else {
      setContent((current) => current + token);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={template ? "Edit Template" : "New Template"}
      confirmLabel="Save"
      confirmVariant="accent"
      confirmDisabled={name.trim().length === 0 || saving}
      onConfirm={handleConfirm}
      size="large"
    >
      <FieldGroup>
        <Field label="Name" orientation="vertical">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Author bio"
            autoFocus
          />
        </Field>
        <Field
          label="Content"
          orientation="vertical"
          description="Inserted into the post when you use Insert Template. Reference a Template Variable with {{name}} — its current value fills in automatically."
        >
          <div className="flex flex-col gap-2">
            <DropdownMenu disabled={variables.length === 0}>
              <DropdownMenuTrigger
                aria-label="Insert variable"
                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap text-strong overflow-hidden focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:cursor-default disabled:pointer-events-none disabled:opacity-50 bg-control-subtle text-primary border border-transparent active:bg-control backdrop-blur-xs focus:outline-none data-[state='open']:bg-control h-7 px-2 gap-1.5 [&_svg:not([class*='size-'])]:size-4 rounded-pill self-start"
              >
                <BracesIcon className="size-4" />
                Insert Variable
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {variables.map((variable) => (
                  <DropdownMenuItem key={variable.id} onSelect={() => handleInsertVariable(variable.name)}>
                    {"{{" + variable.name + "}}"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Textarea
              id={CONTENT_TEXTAREA_ID}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write the metadata block to insert…"
              className="min-h-[160px] max-h-none"
            />
          </div>
        </Field>
      </FieldGroup>
    </Dialog>
  );
}
