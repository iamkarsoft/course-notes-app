import React from "react";
import { useRouter } from "@tanstack/react-router";
import {
  Button,
  Callout,
  ScrollArea,
  Text,
  Toolbar,
  ToolbarActions,
  ToolbarContent,
  ToolbarTitle,
} from "@glaze/core/components";
import { ChevronDownIcon, ChevronLeftIcon } from "lucide-react";
import type { JobPosting, PlanItemKind } from "../lib/job-board-api";
import { ApplicationTracker } from "./application-plan";

/** Frame shared by the pages of the application workflow: Back, a title, and one reading column. */
export function JobPage({
  title,
  actions,
  wide = false,
  job,
  here,
  children,
}: {
  title: string;
  /** With `here`, shows the job's plan beside the page and which stage this is. */
  job?: JobPosting;
  here?: PlanItemKind;
  /** Leaves room for tables. */
  wide?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <ScrollArea
      className="h-full"
      toolbar={
        <Toolbar>
          <ToolbarContent>
            <Button
              variant="glass"
              size="large"
              iconOnly
              aria-label="Back"
              onClick={() => router.history.back()}
            >
              <ChevronLeftIcon className="size-4.5" />
            </Button>
            <ToolbarTitle>{title}</ToolbarTitle>
          </ToolbarContent>
          {actions && <ToolbarActions>{actions}</ToolbarActions>}
        </Toolbar>
      }
    >
      <WithTracker job={job} here={here}>
        <div className={`mx-auto w-full flex flex-col gap-7 ${wide ? "max-w-4xl" : "max-w-2xl"}`}>
          {children}
        </div>
      </WithTracker>
    </ScrollArea>
  );
}

/** Page content with the application's plan beside it, or above it in a narrow window. */
export function WithTracker({
  job,
  here,
  children,
}: {
  job?: JobPosting;
  here?: PlanItemKind;
  children: React.ReactNode;
}) {
  return (
    <div className="@container">
      <div className="px-5 pt-4 pb-12 flex flex-col gap-6 @4xl:flex-row @4xl:items-start">
        <div className="min-w-0 w-full order-2 @4xl:order-1 @4xl:flex-1">{children}</div>
        {job?.application && here && (
          <div className="contents *:order-1 @4xl:*:order-2">
            <ApplicationTracker job={job} here={here} />
          </div>
        )}
      </div>
    </div>
  );
}

/** A row that opens to show more. */
export function DisclosureRow({
  icon,
  title,
  subtitle,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-start gap-3 py-3 text-left rounded-control focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <Text variant="strong">{title}</Text>
          {subtitle}
        </span>
        <ChevronDownIcon
          aria-hidden
          className={`size-4 mt-0.5 shrink-0 text-tertiary transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && <div className={`pb-4 flex flex-col gap-3 ${icon ? "pl-7" : ""}`}>{children}</div>}
    </div>
  );
}

/** Shown where a CV is needed and there isn't one. */
export function MissingCvCallout() {
  return (
    <Callout color="orange">
      <Text variant="small">Add your CV in Settings to see how you match this job.</Text>
      <Callout.Actions>
        <Button
          variant="glass"
          size="small"
          onClick={() => void window.glazeAPI.glaze.ipc.invoke("window:openSettings")}
        >
          Open Settings
        </Button>
      </Callout.Actions>
    </Callout>
  );
}
