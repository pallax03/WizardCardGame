"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Plus, Repeat } from "lucide-react";
import { Fragment, useState } from "react";

import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { t } from "@/ui/i18n/core";
import { SCENARIO_CATALOG } from "../model/catalog";
import type { StudioError } from "../model/errors";
import type {
  AdminDialogueLine,
  DialogueLineInput,
  ScenarioCatalogEntry,
} from "../model/types";
import { FlowColumn } from "./FlowColumn";
import { HelpInfoPopover } from "./HelpCard";
import { LinkedRepliesSection } from "./LinkedRepliesSection";

const studioI18n = t("dialogueStudio");

type Props = {
  entry: ScenarioCatalogEntry;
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

export function ScenarioFlowBoard({
  entry,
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
  const [expandedLevels, setExpandedLevels] = useState<Record<string, number>>(
    {},
  );

  const scenarioLines = allLines.filter(
    (l) => l.scenarioId === entry.id && l.tone === focusedTone,
  );
  const maxExisting = scenarioLines.reduce(
    (acc, l) => Math.max(acc, l.intensity),
    1,
  );
  const effectiveLevels = Math.min(
    3,
    Math.max(maxExisting, expandedLevels[entry.id] ?? 1),
  ) as 1 | 2 | 3;

  const isToxic = focusedTone === "Toxic";
  const steps = studioI18n.escalation[entry.escalationAxis];
  const scenarioTitle = studioI18n.scenarios[entry.id]?.title ?? entry.id;
  const levels = Array.from(
    { length: effectiveLevels },
    (_, i) => (i + 1) as 1 | 2 | 3,
  );

  const poolLinesFor = (lvl: 1 | 2 | 3): AdminDialogueLine[] => {
    if (!entry.sharedPool) return [];
    return allLines.filter(
      (l) =>
        l.scenarioId === entry.sharedPool &&
        l.tone === focusedTone &&
        l.intensity === lvl,
    );
  };

  const activeReplyEdges = entry.chainEdges.filter(
    (edge) => !edge.sourceTone || edge.sourceTone === focusedTone,
  );

  const poolUsers =
    entry.kind === "shared-pool"
      ? SCENARIO_CATALOG.filter((s) => s.sharedPool === entry.id)
      : [];

  const sharedColumnProps = {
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
    fallbackScenarioId: entry.sharedPool,
    onOpenFallback: entry.sharedPool
      ? () => onOpenScenario(entry.sharedPool!)
      : undefined,
  };

  return (
    <section
      className="relative flex flex-1 flex-col justify-center gap-3 overflow-hidden rounded-3xl border border-zinc-800/90 bg-zinc-950/75 p-3 shadow-2xl select-none lg:p-4"
      style={{
        backgroundImage:
          "radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    >
      <div className="pointer-events-none absolute -top-24 left-1/4 h-72 w-72 rounded-full bg-fuchsia-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-1/4 h-72 w-72 rounded-full bg-[#C6FF00]/8 blur-3xl" />

      <AnimatePresence>
        {draggedLine && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="pointer-events-none absolute top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/20 bg-zinc-900/95 px-3 py-1 text-[11px] font-medium whitespace-nowrap text-zinc-200 shadow-lg"
          >
            {studioI18n.graph.dragHint}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col items-center gap-3">
        <div className="flex w-full items-center justify-center gap-2.5">
          {effectiveLevels === 1 ? (
            <div className="w-full max-w-2xl">
              <FlowColumn
                {...sharedColumnProps}
                scenarioId={entry.id}
                title={scenarioTitle}
                tone={focusedTone}
                intensity={1}
                lines={scenarioLines}
                fallbackLines={poolLinesFor(1)}
              />
            </div>
          ) : (
            <div
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-2 rounded-3xl border border-dashed p-3",
                effectiveLevels === 2 && "max-w-5xl",
                isToxic
                  ? "border-[#C6FF00]/25 bg-[#C6FF00]/3"
                  : "border-fuchsia-400/25 bg-fuchsia-500/3",
              )}
            >
              <span className="self-start rounded-full border border-zinc-800 bg-zinc-950/80 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">
                {studioI18n.escalationAxisLabel[entry.escalationAxis]}
              </span>
              <div
                className={cn(
                  "grid w-full items-start gap-2.5",
                  effectiveLevels === 2
                    ? "grid-cols-1 md:grid-cols-[1fr_auto_1fr]"
                    : "grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr]",
                )}
              >
                {levels.map((lvl, idx) => (
                  <Fragment key={lvl}>
                    {idx > 0 && (
                      <div className="hidden items-center self-center text-zinc-500 md:flex">
                        <ArrowRight
                          className={cn(
                            "size-4",
                            isToxic
                              ? "text-[#C6FF00]/75"
                              : "text-fuchsia-400/75",
                          )}
                        />
                      </div>
                    )}
                    <FlowColumn
                      {...sharedColumnProps}
                      scenarioId={entry.id}
                      title={`${studioI18n.graph.intensityPrefix}: ${steps[idx] ?? lvl}`}
                      tone={focusedTone}
                      intensity={lvl}
                      lines={scenarioLines.filter((l) => l.intensity === lvl)}
                      fallbackLines={poolLinesFor(lvl)}
                    />
                  </Fragment>
                ))}
              </div>
            </div>
          )}

          {canEdit && effectiveLevels < 3 && entry.canEscalate && (
            <button
              type="button"
              onClick={() =>
                setExpandedLevels((prev) => ({
                  ...prev,
                  [entry.id]: effectiveLevels + 1,
                }))
              }
              title={`${studioI18n.graph.addLevel} (${steps[effectiveLevels] ?? effectiveLevels + 1})`}
              className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/70 px-3 py-4 text-[11px] font-medium text-zinc-400 transition-colors hover:border-zinc-500 hover:text-zinc-100"
            >
              <Plus className="size-4" />
              <span className="max-w-19 text-center leading-tight">
                {steps[effectiveLevels] ?? effectiveLevels + 1}
              </span>
            </button>
          )}
        </div>

        {poolUsers.length > 0 && (
          <div className="w-full max-w-5xl rounded-2xl border border-fuchsia-400/25 bg-fuchsia-950/15 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-fuchsia-200">
              <Repeat className="size-3.5" />
              <span>{studioI18n.graph.poolWhenTitle}</span>
              <HelpInfoPopover id="fallback" />
            </div>
            <p className="mb-2.5 text-xs text-zinc-400">
              {studioI18n.graph.poolWhenBody}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {poolUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => onOpenScenario(user.id)}
                  className="cursor-pointer rounded-full border border-fuchsia-400/35 bg-fuchsia-500/10 px-3 py-1 text-xs font-medium text-fuchsia-200 transition-colors hover:bg-fuchsia-500/25"
                >
                  {studioI18n.scenarios[user.id]?.title ?? user.id}
                </button>
              ))}
            </div>
          </div>
        )}

        <LinkedRepliesSection
          edges={activeReplyEdges}
          focusedTone={focusedTone}
          allLines={allLines}
          lang={lang}
          canEdit={canEdit}
          busyLineId={busyLineId}
          draggedLine={draggedLine}
          onDragStartLine={onDragStartLine}
          onDragEndLine={onDragEndLine}
          onSaveLine={onSaveLine}
          onMoveLine={onMoveLine}
          onToggleActive={onToggleActive}
          onDelete={onDelete}
          onOpenScenario={onOpenScenario}
        />
      </div>
    </section>
  );
}
