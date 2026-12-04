import React from "react";

/**
 * HTML5 drag-and-drop reordering for a flat sibling list. `getHandleProps` goes on the
 * small drag-handle affordance (so it doesn't hijack clicks elsewhere in the row);
 * `getDropZoneProps` goes on the row's outer container.
 */
export function useDragReorder(ids: string[], onReorder: (orderedIds: string[]) => void) {
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [overId, setOverId] = React.useState<string | null>(null);

  function getHandleProps(id: string) {
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        setDraggingId(id);
      },
      onDragEnd: () => {
        setDraggingId(null);
        setOverId(null);
      },
    };
  }

  function getDropZoneProps(id: string) {
    return {
      onDragOver: (e: React.DragEvent) => {
        // Always allow a drop (preventDefault is required for the browser to dispatch `drop`).
        // Don't gate this on the `draggingId` closure: between `dragstart` setting state and
        // React committing the re-render, the closure may still read `draggingId === null`,
        // which would silently swallow the drop. The dataTransfer carries the source id, so
        // we don't need the state for correctness — only for the hover highlight.
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const sourceId = e.dataTransfer.getData("text/plain") || draggingId;
        if (sourceId && sourceId !== id && overId !== id) setOverId(id);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        const sourceId = e.dataTransfer.getData("text/plain") || draggingId;
        setDraggingId(null);
        setOverId(null);
        if (!sourceId || sourceId === id) return;
        const next = [...ids];
        const from = next.indexOf(sourceId);
        const to = next.indexOf(id);
        if (from === -1 || to === -1) return;
        next.splice(from, 1);
        next.splice(to, 0, sourceId);
        onReorder(next);
      },
    };
  }

  return {
    getHandleProps,
    getDropZoneProps,
    isDragging: (id: string) => draggingId === id,
    isOver: (id: string) => overId === id && draggingId !== id,
  };
}
