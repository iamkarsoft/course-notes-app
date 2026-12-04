import { Button, Text, Separator } from "@glaze/core/components";
import { PlusIcon } from "lucide-react";
import type { Lesson } from "../lib/courses-api";
import { useReorderLessons } from "../lib/use-courses";
import { useDragReorder } from "../lib/use-drag-reorder";
import { LessonRow } from "./lesson-row";

interface LooseLessonsSectionProps {
  lessons: Lesson[];
  topicId: string;
  selectedLessonId?: string;
  onSelectLesson: (id: string) => void;
  onAddLesson: () => void;
}

export function LooseLessonsSection({
  lessons,
  topicId,
  selectedLessonId,
  onSelectLesson,
  onAddLesson,
}: LooseLessonsSectionProps) {
  const reorderLessons = useReorderLessons(topicId);
  const dragReorder = useDragReorder(
    lessons.map((l) => l.id),
    (orderedIds) => void reorderLessons.mutateAsync(orderedIds),
  );

  return (
    <div className="mb-4">
      <div className="flex items-center gap-1 mb-2 group">
        <Text variant="large-strong" as="h3" className="flex-1 min-w-0">
          Notes
        </Text>
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          <Button
            variant="transparent"
            size="small"
            iconOnly
            aria-label="Add loose lesson"
            onClick={onAddLesson}
          >
            <PlusIcon className="size-3.5 text-tertiary" />
          </Button>
        </div>
      </div>

      <div className="flex flex-col">
        {lessons.map((lesson, idx) => (
          <LessonRow
            key={lesson.id}
            lesson={lesson}
            index={idx + 1}
            topicId={topicId}
            selected={lesson.id === selectedLessonId}
            onSelect={() => onSelectLesson(lesson.id)}
            dragHandleProps={dragReorder.getHandleProps(lesson.id)}
            dropZoneProps={dragReorder.getDropZoneProps(lesson.id)}
            isDragging={dragReorder.isDragging(lesson.id)}
            isOver={dragReorder.isOver(lesson.id)}
          />
        ))}
      </div>

      <Separator className="mt-4" />
    </div>
  );
}
