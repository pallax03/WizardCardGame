"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { motion } from "motion/react";
import { Globe, HelpCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { BotToneIcon } from "@/features/lobby/components/BotToneIcon";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";
import { cn } from "@/lib/utils";
import { Button } from "@/ui/components/button";
import { t } from "@/ui/i18n/core";
import { CATEGORY_ORDER } from "../model/catalog";
import type {
  AdminAuthStatus,
  AdminDialogueLine,
  CategoryKey,
  DbTarget,
} from "../model/types";
import { DbEnvironmentDialog } from "./DbEnvironmentDialog";

const studioI18n = t("dialogueStudio");
const lobbyI18n = t("lobby");

type DragHandlers = {
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
};

type Props = {
  lang: SupportedDialogueLang;
  activeCategory: CategoryKey;
  focusedTone: ActiveTone;
  canEdit: boolean;
  draggedLine: AdminDialogueLine | undefined;
  hoverCat: CategoryKey | null;
  dropTone: ActiveTone | null;
  authStatus: AdminAuthStatus;
  tokenConfigured: boolean;
  dbTarget: DbTarget;
  dbUrl: string;
  projectRef: string | null;
  onSelectCategory: (cat: CategoryKey) => void;
  onSelectTone: (tone: ActiveTone) => void;
  onOpenLegend: () => void;
  categoryDragHandlers: (cat: CategoryKey) => DragHandlers;
  toneDropHandlers: (tone: ActiveTone) => DragHandlers;
};

export function StudioHeader({
  lang,
  activeCategory,
  focusedTone,
  canEdit,
  draggedLine,
  hoverCat,
  dropTone,
  authStatus,
  tokenConfigured,
  dbTarget,
  dbUrl,
  projectRef,
  onSelectCategory,
  onSelectTone,
  onOpenLegend,
  categoryDragHandlers,
  toneDropHandlers,
}: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2.5">
        <Link
          href="/"
          className="inline-flex items-center opacity-90 transition-opacity hover:opacity-100"
          title={studioI18n.backToGame}
        >
          <Image
            src="/wizard_logo.svg"
            alt="Wizard"
            width={104}
            height={44}
            className="h-8 w-auto drop-shadow-sm"
            priority
          />
        </Link>
        <Button
          variant="outline"
          size="sm"
          className="h-8 cursor-pointer gap-1.5 rounded-full border-zinc-800 bg-zinc-900/70 px-3 text-xs font-semibold text-zinc-200 hover:text-white"
          onClick={() => {
            const next = lang === "en" ? "it" : "en";
            document.cookie = `wizard_lang=${next}; path=/; max-age=31536000`;
            window.location.reload();
          }}
        >
          <Globe className="size-3.5" />
          {lang === "en" ? "IT" : "EN"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <div className="flex items-center rounded-full border border-zinc-800 bg-zinc-950/90 p-0.5">
          {CATEGORY_ORDER.map((cat) => {
            const active = activeCategory === cat;
            const isHovering = hoverCat === cat;
            const isDragTarget =
              canEdit && draggedLine !== undefined && !active;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategory(cat)}
                {...categoryDragHandlers(cat)}
                className={cn(
                  "relative cursor-pointer rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-all",
                  isHovering && "text-white ring-2 ring-white/80",
                  isDragTarget &&
                    !isHovering &&
                    "text-zinc-200 underline decoration-dashed underline-offset-4",
                  !isDragTarget &&
                    (active
                      ? "text-zinc-950"
                      : "text-zinc-400 hover:text-zinc-200"),
                )}
              >
                {active && (
                  <motion.span
                    layoutId="dialogue-category-tab"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-zinc-100"
                  />
                )}
                <span className="relative z-10">{studioI18n.groups[cat]}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center rounded-full border border-zinc-800 bg-zinc-950/90 p-0.5">
          {(["Friendly", "Toxic"] as ActiveTone[]).map((tone) => {
            const active = focusedTone === tone;
            const isToxic = tone === "Toxic";
            const isDragTarget =
              canEdit && draggedLine !== undefined && draggedLine.tone !== tone;
            const isDropping = dropTone === tone;
            return (
              <button
                key={tone}
                type="button"
                onClick={() => onSelectTone(tone)}
                {...toneDropHandlers(tone)}
                className={cn(
                  "relative inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold transition-all",
                  isDropping &&
                    "scale-105 bg-white/15 text-white ring-2 ring-white/85",
                  isDragTarget &&
                    !isDropping &&
                    (isToxic
                      ? "animate-pulse border border-dashed border-[#C6FF00]/70 text-[#D4FF33]"
                      : "animate-pulse border border-dashed border-fuchsia-400/70 text-fuchsia-300"),
                  !isDragTarget &&
                    (active
                      ? isToxic
                        ? "text-[#D4FF33]"
                        : "text-fuchsia-300"
                      : "text-zinc-400 hover:text-zinc-200"),
                )}
              >
                {active && !isDropping && (
                  <motion.span
                    layoutId="dialogue-tone-focus"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    className={cn(
                      "absolute inset-0 rounded-full border",
                      isToxic
                        ? "border-[#C6FF00]/65 bg-[#C6FF00]/15 shadow-[0_0_16px_-3px_rgba(198,255,0,0.5)]"
                        : "border-fuchsia-400/60 bg-fuchsia-500/20 shadow-[0_0_16px_-3px_rgba(232,121,249,0.55)]",
                    )}
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <BotToneIcon tone={tone} className="size-3.5" />
                  {lobbyI18n.botTone[tone]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenLegend}
          className="h-8 rounded-full border-zinc-800 bg-zinc-900/70"
          title={studioI18n.howItWorks}
        >
          <HelpCircle className="size-3.5" />
          <span className="hidden xl:inline">{studioI18n.howItWorks}</span>
        </Button>
        <DbEnvironmentDialog
          authStatus={authStatus}
          tokenConfigured={tokenConfigured}
          dbTarget={dbTarget}
          dbUrl={dbUrl}
          projectRef={projectRef}
        />
      </div>
    </header>
  );
}
