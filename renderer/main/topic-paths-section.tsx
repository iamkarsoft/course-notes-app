import { Text, Separator } from "@glaze/core/components";
import { RouteIcon } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { usePaths } from "../lib/use-paths";
import { HubListRow } from "./hub-list-row";

/** Learning paths tagged with this topic (via the path's Topic field). Renders nothing when none are. */
export function TopicPathsSection({ topicId }: { topicId: string }) {
  const { data: paths = [] } = usePaths();
  const navigate = useNavigate();
  const tagged = paths.filter((p) => p.topicIds.includes(topicId));
  if (tagged.length === 0) return null;

  return (
    <div className="mb-4">
      <Text variant="large-strong" as="h3" className="mb-2">
        Learning Paths
      </Text>
      <div className="flex flex-col gap-0.5">
        {tagged.map((path) => {
          const pct =
            path.stepCount > 0 ? Math.round((path.completedStepCount / path.stepCount) * 100) : 0;
          return (
            <HubListRow
              key={path.id}
              icon={<RouteIcon className="size-4 text-tertiary" />}
              title={path.name}
              subtitle={`${path.completedStepCount}/${path.stepCount} steps · ${pct}%`}
              completed={path.stepCount > 0 && path.completedStepCount === path.stepCount}
              onClick={() => void navigate({ to: "/path/$pathId", params: { pathId: path.id } })}
            />
          );
        })}
      </div>
      <Separator className="mt-4" />
    </div>
  );
}
