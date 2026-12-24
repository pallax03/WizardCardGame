"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { useEffect, useRef, useState } from "react";

import type { StudioError } from "../model/errors";
import type { AdminDialogueLine, CategoryKey } from "../model/types";

const SPRING_HOVER_MS = 250;

type Params = {
  lines: readonly AdminDialogueLine[];
  canEdit: boolean;
  activeCategory: CategoryKey;
  onPreviewCategory: (cat: CategoryKey) => void;
  onMoveLine: (
    lineId: string,
    targetScenarioId: string,
    targetIntensity: 1 | 2 | 3,
    targetTone?: ActiveTone,
  ) => Promise<StudioError | null>;
};

/** Owns HTML5 drag state, spring-loaded category preview timer, and drop handlers. */
export function useStudioDrag({
  lines,
  canEdit,
  activeCategory,
  onPreviewCategory,
  onMoveLine,
}: Params) {
  const [draggedLineId, setDraggedLineId] = useState<string | null>(null);
  const [dropPillId, setDropPillId] = useState<string | null>(null);
  const [dropTone, setDropTone] = useState<ActiveTone | null>(null);
  const [hoverCat, setHoverCat] = useState<CategoryKey | null>(null);
  const catTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCatTimer = () => {
    if (catTimerRef.current) {
      clearTimeout(catTimerRef.current);
      catTimerRef.current = null;
    }
    setHoverCat(null);
  };

  useEffect(() => () => clearCatTimer(), []);

  const draggedLine = draggedLineId
    ? lines.find((l) => l.id === draggedLineId)
    : undefined;

  const endDrag = () => {
    clearCatTimer();
    setDraggedLineId(null);
    setDropPillId(null);
    setDropTone(null);
  };

  const pillDropHandlers = (targetScenarioId: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (
        !canEdit ||
        !draggedLine ||
        draggedLine.scenarioId === targetScenarioId
      ) {
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropPillId !== targetScenarioId) setDropPillId(targetScenarioId);
    },
    onDragLeave: () => {
      if (dropPillId === targetScenarioId) setDropPillId(null);
    },
    onDrop: (e: React.DragEvent) => {
      if (!canEdit) return;
      e.preventDefault();
      const lineId = draggedLineId ?? e.dataTransfer.getData("text/plain");
      const sameScenario = draggedLine?.scenarioId === targetScenarioId;
      endDrag();
      if (!lineId || sameScenario) return;
      void onMoveLine(lineId, targetScenarioId, 1);
    },
  });

  const categoryDragHandlers = (cat: CategoryKey) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canEdit || !draggedLine || activeCategory === cat) return;
      e.preventDefault();
      if (hoverCat !== cat) {
        clearCatTimer();
        setHoverCat(cat);
        catTimerRef.current = setTimeout(() => {
          onPreviewCategory(cat);
          setHoverCat(null);
          catTimerRef.current = null;
        }, SPRING_HOVER_MS);
      }
    },
    onDragLeave: () => {
      if (hoverCat === cat) clearCatTimer();
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      clearCatTimer();
      onPreviewCategory(cat);
    },
  });

  const toneDropHandlers = (tone: ActiveTone) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!canEdit || !draggedLine || draggedLine.tone === tone) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropTone !== tone) setDropTone(tone);
    },
    onDragLeave: () => {
      if (dropTone === tone) setDropTone(null);
    },
    onDrop: (e: React.DragEvent) => {
      if (!canEdit) return;
      e.preventDefault();
      const line = draggedLine;
      const lineId = draggedLineId ?? e.dataTransfer.getData("text/plain");
      endDrag();
      if (!line || !lineId || line.tone === tone) return;
      void onMoveLine(lineId, line.scenarioId, line.intensity, tone);
    },
  });

  return {
    draggedLine,
    dropPillId,
    dropTone,
    hoverCat,
    startDrag: setDraggedLineId,
    endDrag,
    pillDropHandlers,
    categoryDragHandlers,
    toneDropHandlers,
  };
}
