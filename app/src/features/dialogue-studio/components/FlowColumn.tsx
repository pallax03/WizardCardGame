"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownToLine, Plus } from "lucide-react";
import { useRef, useState } from "react";

import { BotToneIcon } from "@/features/lobby/components/BotToneIcon";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import type { StudioError } from "../model/errors";
import type { AdminDialogueLine, DialogueLineInput } from "../model/types";
import { EditableBubble } from "./EditableBubble";
import { FallbackDropZone } from "./FallbackDropZone";
import { InlineBubbleComposer } from "./InlineBubbleComposer";

const studioI18n = t("dialogueStudio");

export type FlowColumnProps = {
  scenarioId: string;
  title: string;
  tone: ActiveTone;
  intensity: 1 | 2 | 3;
  lines: readonly AdminDialogueLine[];
  fallbackScenarioId?: string;
  fallbackLines?: readonly AdminDialogueLine[];
  onOpenFallback?: () => void;
  lang: SupportedDialogueLang;
  canEdit: boolean;
  busyLineId: string | null;
  draggedLine: AdminDialogueLine | undefined;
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

export function FlowColumn({
  scenarioId,
  title,
  tone,
  intensity,
  lines,
  fallbackScenarioId,
  fallbackLines,
  onOpenFallback,
  lang,
  canEdit,
  busyLineId,
  draggedLine,
  onDragStartLine,
  onDragEndLine,
  onSaveLine,
  onMoveLine,
  onToggleActive,
  onDelete,
}: FlowColumnProps) {
  const [adding, setAdding] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const dragDepthRef = useRef(0);

  const isToxic = tone === "Toxic";
  const draggedLineId = draggedLine?.id ?? null;
  const isForeignDrag =
    canEdit &&
    draggedLineId !== null &&
    !lines.some((l) => l.id === draggedLineId);

  return (
    <motion.div
      layout
      transition={{ type: "spring", stiffness: 380, damping: 32 }}
      onDragEnter={(e) => {
        if (!isForeignDrag) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setDragOver(true);
      }}
      onDragOver={(e) => {
        if (!isForeignDrag) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={() => {
        if (!canEdit) return;
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setDragOver(false);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setDragOver(false);
        const lineId = draggedLineId ?? e.dataTransfer.getData("text/plain");
        onDragEndLine();
        if (!lineId || lines.some((l) => l.id === lineId)) return;
        void onMoveLine(lineId, scenarioId, intensity);
      }}
      className={cn(
        "relative flex w-full min-w-0 flex-col gap-2.5 rounded-3xl border p-3 shadow-xl backdrop-blur-md transition-all duration-200",
        isForeignDrag &&
          !dragOver &&
          (isToxic
            ? "border-dashed border-[#C6FF00]/75 bg-[#C6FF00]/6"
            : "border-dashed border-fuchsia-400/75 bg-fuchsia-500/6"),
        dragOver &&
          (isToxic
            ? "scale-[1.01] border-[#C6FF00] bg-[#C6FF00]/12 ring-2 ring-[#C6FF00]/80"
            : "scale-[1.01] border-fuchsia-300 bg-fuchsia-500/15 ring-2 ring-fuchsia-400/80"),
        !isForeignDrag &&
          !dragOver &&
          (isToxic
            ? "border-[#C6FF00]/35 bg-zinc-950/90 shadow-[0_0_28px_-14px_rgba(198,255,0,0.35)]"
            : "border-fuchsia-400/35 bg-zinc-950/90 shadow-[0_0_28px_-14px_rgba(232,121,249,0.35)]"),
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <BotToneIcon tone={tone} className="size-3.5 shrink-0" />
          <h3 className="truncate text-xs font-bold text-zinc-100 xl:text-sm">
            {title}
          </h3>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span className="font-mono text-[10px] text-zinc-500">
            {lines.length}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setAdding((prev) => !prev)}
              title={studioI18n.graph.addHere}
              className={cn(
                "inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900 text-zinc-200 transition-colors",
                isToxic
                  ? "hover:border-[#C6FF00]/70 hover:text-[#D4FF33]"
                  : "hover:border-fuchsia-400/70 hover:text-fuchsia-300",
              )}
            >
              <Plus className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {isForeignDrag && (
        <div
          className={cn(
            "pointer-events-none flex items-center justify-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1.5 text-[11px] font-semibold transition-colors",
            dragOver
              ? isToxic
                ? "border-[#C6FF00] bg-[#C6FF00]/20 text-[#D4FF33]"
                : "border-fuchsia-300 bg-fuchsia-500/25 text-fuchsia-100"
              : "border-white/25 bg-white/4 text-zinc-300",
          )}
        >
          <ArrowDownToLine
            className={cn("size-3", dragOver && "animate-bounce")}
          />
          <span>{studioI18n.graph.dropHere}</span>
        </div>
      )}

      {canEdit && adding && (
        <InlineBubbleComposer
          scenarioId={scenarioId}
          tone={tone}
          intensity={intensity}
          lang={lang}
          onCancel={() => setAdding(false)}
          onSave={async (input) => {
            const err = await onSaveLine(input);
            if (!err) setAdding(false);
            return err;
          }}
        />
      )}

      <div className="flex flex-col gap-1.5">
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
              onDragStartLine={onDragStartLine}
              onDragEndLine={onDragEndLine}
              onSaveLine={onSaveLine}
              onToggleActive={onToggleActive}
              onDelete={onDelete}
            />
          ))}
        </AnimatePresence>

        {!adding && lines.length === 0 && (
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => canEdit && setAdding(true)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/40 py-5 text-xs text-zinc-500",
              canEdit &&
                "cursor-pointer transition-colors hover:border-zinc-600 hover:text-zinc-300",
            )}
          >
            {canEdit && <Plus className="size-3.5" />}
            <span>{studioI18n.graph.emptySlot}</span>
          </button>
        )}

        {fallbackScenarioId && (
          <FallbackDropZone
            fallbackScenarioId={fallbackScenarioId}
            intensity={intensity}
            tone={tone}
            lines={fallbackLines ?? []}
            lang={lang}
            canEdit={canEdit}
            busyLineId={busyLineId}
            draggedLine={draggedLine}
            onOpenFallback={onOpenFallback}
            onEnterZone={() => {
              dragDepthRef.current = 0;
              setDragOver(false);
            }}
            onDragStartLine={onDragStartLine}
            onDragEndLine={onDragEndLine}
            onSaveLine={onSaveLine}
            onMoveLine={onMoveLine}
            onToggleActive={onToggleActive}
            onDelete={onDelete}
          />
        )}
      </div>
    </motion.div>
  );
}
