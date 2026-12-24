"use client";

import { useState } from "react";

import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { useDialogueMutations } from "../hooks/useDialogueMutations";
import { useStudioDrag } from "../hooks/useStudioDrag";
import { useStudioNavigation } from "../hooks/useStudioNavigation";
import { formatStudioError } from "../model/errors";
import type {
  AdminAuthStatus,
  AdminDialogueLine,
  DbTarget,
} from "../model/types";
import { DialogueLegendDialog } from "./DialogueLegendDialog";
import { ScenarioFlowBoard } from "./ScenarioFlowBoard";
import { ScenarioStrip } from "./ScenarioStrip";
import { StudioHeader } from "./StudioHeader";

type Props = {
  initialLines: AdminDialogueLine[];
  authStatus: AdminAuthStatus;
  tokenConfigured: boolean;
  dbTarget: DbTarget;
  dbUrl: string;
  projectRef: string | null;
  lang: SupportedDialogueLang;
};

export function DialogueStudioClient({
  initialLines,
  authStatus,
  tokenConfigured,
  dbTarget,
  dbUrl,
  projectRef,
  lang,
}: Props) {
  const canEdit = authStatus === "authorized";
  const [legendOpen, setLegendOpen] = useState(false);

  const mutations = useDialogueMutations(initialLines);
  const nav = useStudioNavigation(mutations.lines);
  const drag = useStudioDrag({
    lines: mutations.lines,
    canEdit,
    activeCategory: nav.activeCategory,
    onPreviewCategory: nav.setActiveCategory,
    onMoveLine: mutations.moveLine,
  });

  return (
    <main className="app-page flex min-h-screen w-full flex-col gap-3 px-4 pb-4 lg:px-6">
      <div className="sticky top-0 z-30 -mx-4 flex flex-col gap-2.5 bg-zinc-950/85 px-4 pt-3 pb-2.5 backdrop-blur-md lg:-mx-6 lg:px-6">
        <StudioHeader
          lang={lang}
          activeCategory={nav.activeCategory}
          focusedTone={nav.focusedTone}
          canEdit={canEdit}
          draggedLine={drag.draggedLine}
          hoverCat={drag.hoverCat}
          dropTone={drag.dropTone}
          authStatus={authStatus}
          tokenConfigured={tokenConfigured}
          dbTarget={dbTarget}
          dbUrl={dbUrl}
          projectRef={projectRef}
          onSelectCategory={nav.selectCategory}
          onSelectTone={nav.setFocusedTone}
          onOpenLegend={() => setLegendOpen(true)}
          categoryDragHandlers={drag.categoryDragHandlers}
          toneDropHandlers={drag.toneDropHandlers}
        />

        <ScenarioStrip
          visibleEntries={nav.visibleEntries}
          selectedEntry={nav.selectedEntry}
          focusedTone={nav.focusedTone}
          canEdit={canEdit}
          draggedLine={drag.draggedLine}
          dropPillId={drag.dropPillId}
          availablePriorities={nav.availablePriorities}
          activePriorityFilter={nav.activePriorityFilter}
          activeCountsForTone={nav.activeCountsForTone}
          onSelectScenario={nav.selectScenario}
          onOpenScenario={nav.openScenario}
          onTogglePriorityFilter={nav.togglePriorityFilter}
          pillDropHandlers={drag.pillDropHandlers}
        />

        {mutations.error && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-destructive/40 bg-destructive/15 px-3.5 py-2 text-xs text-red-200">
            <span>{formatStudioError(mutations.error)}</span>
            <button
              type="button"
              onClick={mutations.clearError}
              className="cursor-pointer font-semibold hover:text-white"
            >
              x
            </button>
          </div>
        )}
      </div>

      <ScenarioFlowBoard
        entry={nav.selectedEntry}
        focusedTone={nav.focusedTone}
        allLines={mutations.lines}
        lang={lang}
        canEdit={canEdit}
        busyLineId={mutations.busyLineId}
        draggedLine={drag.draggedLine}
        onDragStartLine={drag.startDrag}
        onDragEndLine={drag.endDrag}
        onSaveLine={mutations.saveLine}
        onMoveLine={mutations.moveLine}
        onToggleActive={mutations.toggleActive}
        onDelete={mutations.deleteLine}
        onOpenScenario={nav.openScenario}
      />

      <DialogueLegendDialog open={legendOpen} onOpenChange={setLegendOpen} />
    </main>
  );
}
