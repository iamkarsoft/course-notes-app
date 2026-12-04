import React from "react";
import { Text } from "@glaze/core/components";
import { CheckCircle2Icon } from "lucide-react";
import { cn } from "@glaze/core/utils";

interface HubListRowProps {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  accessory?: React.ReactNode;
  completed?: boolean;
  className?: string;
  onClick: () => void;
}

export function HubListRow({ icon, title, subtitle, accessory, completed, className, onClick }: HubListRowProps) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 rounded-control cursor-pointer transition-colors hover:bg-control-subtle",
        completed && "opacity-60",
        className,
      )}
    >
      <div className="shrink-0">{icon}</div>
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-1.5 min-w-0">
          {completed && <CheckCircle2Icon className="size-3.5 text-support-green shrink-0" />}
          <Text variant="regular" truncate>
            {title}
          </Text>
        </div>
        {subtitle && (
          <Text variant="small" color="tertiary" truncate>
            {subtitle}
          </Text>
        )}
      </div>
      {accessory && <div className="shrink-0">{accessory}</div>}
    </div>
  );
}
