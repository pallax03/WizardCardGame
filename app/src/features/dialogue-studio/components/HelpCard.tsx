"use client";

import {
  CornerDownRight,
  Flame,
  HelpCircle,
  Move,
  Repeat,
  Sparkles,
} from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/ui/components/popover";
import { t } from "@/ui/i18n/core";

const studioI18n = t("dialogueStudio");

export type HelpCardId =
  "priority" | "intensity" | "fallback" | "replies" | "drag";

const PRIORITY_LEGEND_ITEMS = [
  { key: "CLIMAX" as const, dot: "bg-amber-400" },
  { key: "DYNAMIC" as const, dot: "bg-sky-400" },
  { key: "BANTER" as const, dot: "bg-zinc-500" },
];

const HELP_META: Record<HelpCardId, { icon: typeof Sparkles; accent: string }> =
  {
    priority: {
      icon: Sparkles,
      accent: "border-amber-400/30 bg-amber-500/10 text-amber-300",
    },
    intensity: {
      icon: Flame,
      accent: "border-[#C6FF00]/30 bg-[#C6FF00]/10 text-[#D4FF33]",
    },
    fallback: {
      icon: Repeat,
      accent: "border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-300",
    },
    replies: {
      icon: CornerDownRight,
      accent: "border-violet-400/30 bg-violet-500/10 text-violet-300",
    },
    drag: {
      icon: Move,
      accent: "border-sky-400/30 bg-sky-500/10 text-sky-300",
    },
  };

export function HelpCard({
  id,
  className,
}: {
  id: HelpCardId;
  className?: string;
}) {
  const card = studioI18n.legend.cards.find((c) => c.id === id);
  if (!card) return null;
  const meta = HELP_META[id];
  const Icon = meta.icon;

  return (
    <div
      className={cn(
        "flex flex-col gap-2.5 rounded-2xl border border-zinc-800/80 bg-zinc-900/75 p-3.5",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "inline-flex size-7 shrink-0 items-center justify-center rounded-lg border",
            meta.accent,
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <h3 className="text-xs font-semibold text-zinc-100">{card.title}</h3>
      </div>

      {id === "priority" ? (
        <ul className="flex flex-1 flex-col justify-center gap-2.5">
          {PRIORITY_LEGEND_ITEMS.map((item) => (
            <li key={item.key} className="flex items-start gap-2">
              <span
                className={cn("mt-1 size-2 shrink-0 rounded-full", item.dot)}
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-100">
                  {studioI18n.priority[item.key]}
                </p>
                <p className="text-[11px] leading-snug text-zinc-400">
                  {studioI18n.priorityHelp[item.key]}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-relaxed text-zinc-400">{card.body}</p>
      )}
    </div>
  );
}

export function HelpInfoPopover({
  id,
  className,
}: {
  id: HelpCardId;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            onClick={(e) => e.stopPropagation()}
            aria-label={id}
            className={cn(
              "inline-flex size-4 cursor-pointer items-center justify-center rounded-full text-zinc-500 transition-colors hover:text-zinc-200",
              className,
            )}
          />
        }
      >
        <HelpCircle className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-72 border-transparent bg-transparent p-0 shadow-2xl"
      >
        <HelpCard id={id} className="border-zinc-700/80 bg-zinc-950/95" />
      </PopoverContent>
    </Popover>
  );
}
