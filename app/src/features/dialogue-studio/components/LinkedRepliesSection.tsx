"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { AnimatePresence } from "motion/react";
import { Ban, CornerDownRight } from "lucide-react";
import { useState } from "react";

import { BotToneIcon } from "@/features/lobby/components/BotToneIcon";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import { formatStudioError, type StudioError } from "../model/errors";
import { validateLineMove } from "../model/validation";
import type {
  AdminDialogueLine,
  ChainEdgeMeta,
  DialogueLineInput,
} from "../model/types";
import { EditableBubble } from "./EditableBubble";
import { HelpInfoPopover } from "./HelpCard";

const studioI18n = t("dialogueStudio");

type Props = {
  edges: readonly ChainEdgeMeta[];
  focusedTone: ActiveTone;
  allLines: readonly AdminDialogueLine[];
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
    targetTone?: ActiveTone,
  ) => Promise<StudioError | null>;
  onToggleActive: (line: AdminDialogueLine) => void;
  onDelete: (line: AdminDialogueLine) => void;
  onOpenScenario: (scenarioId: string, tone?: ActiveTone) => void;
};

export function LinkedRepliesSection({
  edges,
  focusedTone,
  allLines,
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
  onOpenScenario,
}: Props) {
  const [dropReplyId, setDropReplyId] = useState<string | null>(null);

  if (edges.length === 0) return null;

  return (
    <div className="w-full max-w-5xl rounded-2xl border border-violet-400/25 bg-violet-950/15 p-3.5">
      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-violet-300">
        <CornerDownRight className="size-3.5" />
        <span>{studioI18n.graph.repliesPreview}</span>
        <HelpInfoPopover id="replies" />
      </div>

      <div
        className={cn(
          "grid grid-cols-1 gap-2.5",
          edges.length > 1 && "md:grid-cols-2",
        )}
      >
        {edges.map((edge) => {
          const replyTone: ActiveTone = edge.replyTone ?? focusedTone;
          const replyLines = allLines.filter(
            (l) => l.scenarioId === edge.targetId && l.tone === replyTone,
          );
          const replyMeta = studioI18n.scenarios[edge.targetId];
          const isDropping = dropReplyId === edge.targetId;
          const moveErrors = draggedLine
            ? validateLineMove(draggedLine, edge.targetId, 1, edge.replyTone)
            : [];
          const compatible = moveErrors.length === 0;
          const canDrop = canEdit && draggedLine !== undefined;

          return (
            <div
              key={edge.targetId}
              onDragOver={(e) => {
                if (!canDrop) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = compatible ? "move" : "none";
                if (dropReplyId !== edge.targetId)
                  setDropReplyId(edge.targetId);
              }}
              onDragLeave={() => {
                if (dropReplyId === edge.targetId) setDropReplyId(null);
              }}
              onDrop={(e) => {
                if (!canEdit) return;
                e.preventDefault();
                setDropReplyId(null);
                const lineId =
                  draggedLine?.id ?? e.dataTransfer.getData("text/plain");
                onDragEndLine();
                if (
                  !lineId ||
                  !compatible ||
                  replyLines.some((l) => l.id === lineId)
                ) {
                  return;
                }
                void onMoveLine(lineId, edge.targetId, 1, edge.replyTone);
              }}
              className={cn(
                "flex flex-col gap-2 rounded-2xl border p-3 transition-all",
                isDropping && compatible
                  ? "scale-[1.01] border-violet-300 bg-violet-500/20 ring-2 ring-violet-400/80"
                  : canDrop && !compatible
                    ? "border-dashed border-red-500/35 bg-red-950/15"
                    : canDrop
                      ? "border-dashed border-violet-400/65 bg-violet-500/8"
                      : "border-violet-400/30 bg-zinc-950/75",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <BotToneIcon tone={replyTone} className="size-3.5 shrink-0" />
                  <h4 className="truncate text-xs font-bold text-violet-100">
                    {replyMeta?.title ?? edge.targetId}
                  </h4>
                  <span className="font-mono text-[10px] text-violet-300/70">
                    {replyLines.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenScenario(edge.targetId, replyTone)}
                  className="cursor-pointer rounded-full border border-violet-400/35 bg-violet-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-violet-200 transition-colors hover:bg-violet-500/30"
                >
                  {studioI18n.graph.repliesOpen}
                </button>
              </div>

              {canDrop && !compatible && (
                <p className="flex items-center gap-1 text-[10px] leading-tight text-red-300">
                  <Ban className="size-3 shrink-0" />
                  <span className="truncate">
                    {formatStudioError(moveErrors[0]!)}
                  </span>
                </p>
              )}

              <div className="flex flex-col gap-1.5">
                <AnimatePresence initial={false}>
                  {replyLines.slice(0, 3).map((line) => (
                    <EditableBubble
                      key={line.id}
                      line={line}
                      tone={replyTone}
                      lang={lang}
                      canEdit={canEdit}
                      isBusy={busyLineId === line.id}
                      isDragging={draggedLine?.id === line.id}
                      compact
                      onDragStartLine={onDragStartLine}
                      onDragEndLine={onDragEndLine}
                      onSaveLine={onSaveLine}
                      onToggleActive={onToggleActive}
                      onDelete={onDelete}
                    />
                  ))}
                </AnimatePresence>
                {isDropping && compatible && (
                  <p className="text-center text-[11px] font-semibold text-violet-200">
                    {studioI18n.graph.dropHere}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
