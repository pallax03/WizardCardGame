"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { AnimatePresence } from "motion/react";
import { Ban } from "lucide-react";
import { useRef, useState } from "react";

import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import { formatStudioError, type StudioError } from "../model/errors";
import { validateLineMove } from "../model/validation";
import type { AdminDialogueLine, DialogueLineInput } from "../model/types";
import { EditableBubble } from "./EditableBubble";
import { HelpInfoPopover } from "./HelpCard";

const studioI18n = t("dialogueStudio");

type Props = {
  fallbackScenarioId: string;
  intensity: 1 | 2 | 3;
  tone: ActiveTone;
  lines: readonly AdminDialogueLine[];
  lang: SupportedDialogueLang;
  canEdit: boolean;
  busyLineId: string | null;
  draggedLine: AdminDialogueLine | undefined;
  onOpenFallback?: () => void;
  onEnterZone: () => void;
  onDragStartLine: (lineId: string) => void;
  onDragEndLine: () => void;
  onSaveLine: (input: DialogueLineInput) => Promise<StudioError | null>;
  onMoveLine: (
    lineId: string,
    targetScenarioId: string,
    targetIntensity: 1 | 2 | 3,
  ) => Promise<StudioError | null>;
  onToggleActive: (line: AdminDialogueLine) => void;
  onDelete: (line: AdminDialogueLine) => void;
};

export function FallbackDropZone({
  fallbackScenarioId,
  intensity,
  tone,
  lines,
  lang,
  canEdit,
  busyLineId,
  draggedLine,
  onOpenFallback,
  onEnterZone,
  onDragStartLine,
  onDragEndLine,
  onSaveLine,
  onMoveLine,
  onToggleActive,
  onDelete,
}: Props) {
  const [dragOver, setDragOver] = useState(false);
  const depthRef = useRef(0);

  const draggedLineId = draggedLine?.id ?? null;
  const errors = draggedLine
    ? validateLineMove(draggedLine, fallbackScenarioId, intensity)
    : [];
  const compatible = errors.length === 0;

  return (
    <div
      onDragEnter={(e) => {
        if (!canEdit || !draggedLine) return;
        e.preventDefault();
        e.stopPropagation();
        depthRef.current += 1;
        onEnterZone();
        setDragOver(true);
      }}
      onDragOver={(e) => {
        if (!canEdit || !draggedLine) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = compatible ? "move" : "none";
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (!canEdit) return;
        e.stopPropagation();
        depthRef.current = Math.max(0, depthRef.current - 1);
        if (depthRef.current === 0) setDragOver(false);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        e.stopPropagation();
        depthRef.current = 0;
        setDragOver(false);
        const lineId = draggedLineId ?? e.dataTransfer.getData("text/plain");
        onDragEndLine();
        if (!lineId || !compatible || lines.some((l) => l.id === lineId)) {
          return;
        }
        void onMoveLine(lineId, fallbackScenarioId, intensity);
      }}
      className={cn(
        "mt-1 flex flex-col gap-1.5 rounded-2xl border border-dashed p-2 transition-all",
        dragOver && compatible
          ? "border-fuchsia-300 bg-fuchsia-500/20 ring-2 ring-fuchsia-400/80"
          : canEdit && draggedLine && !compatible
            ? "border-red-500/35 bg-red-950/15"
            : canEdit && draggedLine
              ? "border-fuchsia-400/55 bg-fuchsia-500/6"
              : "border-zinc-800/90 bg-zinc-900/35",
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenFallback}
            className="cursor-pointer text-[10px] font-semibold tracking-wider text-zinc-400 uppercase transition-colors hover:text-fuchsia-300"
          >
            {studioI18n.graph.fallbackLabel}
          </button>
          <HelpInfoPopover id="fallback" />
        </div>
        <span className="font-mono text-[10px] text-zinc-500">
          {lines.length}
        </span>
      </div>

      {canEdit && draggedLine && !compatible && (
        <p className="flex items-center gap-1 text-[10px] leading-tight text-red-300">
          <Ban className="size-3 shrink-0" />
          <span className="truncate">{formatStudioError(errors[0]!)}</span>
        </p>
      )}

      <AnimatePresence initial={false}>
        {lines.map((line) => (
          <EditableBubble
            key={line.id}
            line={line}
            tone={tone}
            lang={lang}
            canEdit={canEdit}
            isBusy={busyLineId === line.id}
            isDragging={draggedLineId === line.id}
            muted
            compact
            onDragStartLine={onDragStartLine}
            onDragEndLine={onDragEndLine}
            onSaveLine={onSaveLine}
            onToggleActive={onToggleActive}
            onDelete={onDelete}
          />
        ))}
      </AnimatePresence>
    </div>
  );
}
