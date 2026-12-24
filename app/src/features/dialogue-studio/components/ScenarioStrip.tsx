"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { CornerDownRight, Repeat } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/ui/components/badge";
import { t } from "@/ui/i18n/core";
import type {
  AdminDialogueLine,
  PriorityKey,
  ScenarioCatalogEntry,
} from "../model/types";
import { HelpInfoPopover } from "./HelpCard";

const studioI18n = t("dialogueStudio");

const PRIORITY_DOT: Record<PriorityKey, string> = {
  CLIMAX: "bg-amber-400",
  DYNAMIC: "bg-sky-400",
  BANTER: "bg-zinc-500",
};

type DragHandlers = {
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
};

type Props = {
  visibleEntries: readonly ScenarioCatalogEntry[];
  selectedEntry: ScenarioCatalogEntry;
  focusedTone: ActiveTone;
  canEdit: boolean;
  draggedLine: AdminDialogueLine | undefined;
  dropPillId: string | null;
  availablePriorities: readonly PriorityKey[];
  activePriorityFilter: PriorityKey | null;
  activeCountsForTone: ReadonlyMap<string, number>;
  onSelectScenario: (id: string) => void;
  onOpenScenario: (id: string, tone?: ActiveTone) => void;
  onTogglePriorityFilter: (priority: PriorityKey) => void;
  pillDropHandlers: (targetScenarioId: string) => DragHandlers;
};

export function ScenarioStrip({
  visibleEntries,
  selectedEntry,
  focusedTone,
  canEdit,
  draggedLine,
  dropPillId,
  availablePriorities,
  activePriorityFilter,
  activeCountsForTone,
  onSelectScenario,
  onOpenScenario,
  onTogglePriorityFilter,
  pillDropHandlers,
}: Props) {
  const activeReplyEdges = selectedEntry.chainEdges.filter(
    (edge) => !edge.sourceTone || edge.sourceTone === focusedTone,
  );

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-zinc-800/80 bg-zinc-900/65 px-3 py-2 backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav className="flex flex-wrap items-center gap-1.5">
          {visibleEntries.map((entry) => {
            const active = entry.id === selectedEntry.id;
            const isToxic = focusedTone === "Toxic";
            const canDropHere =
              canEdit &&
              draggedLine !== undefined &&
              draggedLine.scenarioId !== entry.id;

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => onSelectScenario(entry.id)}
                {...pillDropHandlers(entry.id)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all",
                  dropPillId === entry.id &&
                    "scale-105 border-white bg-white/15 text-white ring-2 ring-white/80",
                  canDropHere &&
                    dropPillId !== entry.id &&
                    "animate-pulse border-dashed border-white/55 bg-white/6 text-zinc-100",
                  !canDropHere &&
                    dropPillId !== entry.id &&
                    (active
                      ? isToxic
                        ? "border-[#C6FF00]/65 bg-[#C6FF00]/15 text-[#D4FF33]"
                        : "border-fuchsia-400/60 bg-fuchsia-500/20 text-fuchsia-200"
                      : "border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-600 hover:text-zinc-100"),
                )}
              >
                {entry.kind !== "shared-pool" && (
                  <span
                    title={studioI18n.priority[entry.lane]}
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      PRIORITY_DOT[entry.lane],
                    )}
                  />
                )}
                <span>{studioI18n.scenarios[entry.id]?.title ?? entry.id}</span>
                <span className="font-mono text-[10px] opacity-70">
                  {activeCountsForTone.get(entry.id) ?? 0}
                </span>
              </button>
            );
          })}
        </nav>

        {availablePriorities.length > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            {availablePriorities.map((p) => {
              const active = activePriorityFilter === p;
              return (
                <button
                  key={p}
                  type="button"
                  title={studioI18n.priorityHelp[p]}
                  onClick={() => onTogglePriorityFilter(p)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors",
                    active
                      ? "border-zinc-400 bg-zinc-800 text-zinc-100"
                      : "border-zinc-800 bg-zinc-950/50 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300",
                  )}
                >
                  <span
                    className={cn("size-1.5 rounded-full", PRIORITY_DOT[p])}
                  />
                  {studioI18n.priority[p]}
                </button>
              );
            })}
            <HelpInfoPopover id="priority" />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800/70 pt-1.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="text-xs text-zinc-300">
            {studioI18n.scenarios[selectedEntry.id]?.desc ?? ""}
          </p>
          {selectedEntry.kind !== "shared-pool" && (
            <Badge
              variant="outline"
              title={studioI18n.priorityHelp[selectedEntry.lane]}
              className={cn(
                "h-4 px-1.5 text-[10px]",
                selectedEntry.lane === "CLIMAX"
                  ? "border-amber-400/40 bg-amber-500/10 text-amber-300"
                  : selectedEntry.lane === "DYNAMIC"
                    ? "border-sky-400/40 bg-sky-500/10 text-sky-300"
                    : "border-zinc-700 text-zinc-400",
              )}
            >
              {studioI18n.priority[selectedEntry.lane]}
            </Badge>
          )}
          {selectedEntry.voices.map((v) => (
            <Badge
              key={v}
              variant="secondary"
              className="h-4 px-1.5 text-[10px]"
            >
              {studioI18n.speaker[v]}
            </Badge>
          ))}
        </div>

        {(selectedEntry.sharedPool || activeReplyEdges.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeReplyEdges.map((edge) => (
              <button
                key={edge.targetId}
                type="button"
                onClick={() => onOpenScenario(edge.targetId, edge.replyTone)}
                {...pillDropHandlers(edge.targetId)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-200 transition-all hover:bg-violet-500/25",
                  dropPillId === edge.targetId &&
                    "scale-105 border-white bg-violet-500/35 ring-2 ring-white/80",
                )}
              >
                <CornerDownRight className="size-3" />
                {studioI18n.scenarios[edge.targetId]?.title ?? edge.targetId}
              </button>
            ))}

            {selectedEntry.sharedPool && (
              <button
                type="button"
                onClick={() => onOpenScenario(selectedEntry.sharedPool!)}
                {...pillDropHandlers(selectedEntry.sharedPool)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded-full border border-fuchsia-400/35 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] font-medium text-fuchsia-200 transition-all hover:bg-fuchsia-500/25",
                  dropPillId === selectedEntry.sharedPool &&
                    "scale-105 border-white bg-fuchsia-500/35 ring-2 ring-white/80",
                )}
              >
                <Repeat className="size-3" />
                {studioI18n.scenarios[selectedEntry.sharedPool]?.title ??
                  selectedEntry.sharedPool}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
