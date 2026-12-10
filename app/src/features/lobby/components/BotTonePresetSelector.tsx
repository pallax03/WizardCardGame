"use client";

import { BOT_TONE_PRESETS, type BotTonePreset } from "@wizard/protocol";
import { motion } from "motion/react";
import {
  Biohazard,
  Laugh,
  Loader2,
  MessageSquareOff,
  Shuffle,
} from "lucide-react";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";

const lobbyI18n = t("lobby");

interface BotTonePresetSelectorProps {
  value: BotTonePreset;
  canEdit: boolean;
  isSaving: boolean;
  onChange: (preset: BotTonePreset) => void;
}

const PRESET_STYLES: Record<
  BotTonePreset,
  { pill: string; activeText: string; inactiveText: string }
> = {
  Silent: {
    pill: "bg-zinc-800 border-zinc-600/80 shadow-sm",
    activeText: "text-zinc-100",
    inactiveText: "text-zinc-400 hover:text-zinc-200",
  },
  Friendly: {
    pill: "bg-fuchsia-500/20 border-fuchsia-400/60 shadow-[0_0_16px_-3px_rgba(232,121,249,0.55)]",
    activeText: "text-fuchsia-300",
    inactiveText: "text-zinc-400 hover:text-fuchsia-300",
  },
  Toxic: {
    pill: "bg-[#C6FF00]/15 border-[#C6FF00]/65 shadow-[0_0_16px_-3px_rgba(198,255,0,0.5)]",
    activeText: "text-[#D4FF33]",
    inactiveText: "text-zinc-400 hover:text-[#D4FF33]",
  },
  Mixed: {
    pill: "bg-linear-to-r from-fuchsia-500/25 to-[#C6FF00]/20 border-fuchsia-400/50 ring-1 ring-[#C6FF00]/35 shadow-[0_0_14px_-3px_rgba(232,121,249,0.4),0_0_14px_-3px_rgba(198,255,0,0.35)]",
    activeText: "text-white",
    inactiveText: "text-zinc-400 hover:text-white",
  },
};

function PresetIcon({ preset }: { preset: BotTonePreset }) {
  switch (preset) {
    case "Friendly":
      return <Laugh className="size-5 shrink-0" />;
    case "Toxic":
      return <Biohazard className="size-5 shrink-0" />;
    case "Mixed":
      return <Shuffle className="size-5 shrink-0" />;
    case "Silent":
      return <MessageSquareOff className="size-5 shrink-0" />;
  }
}

export function BotTonePresetSelector({
  value,
  canEdit,
  isSaving,
  onChange,
}: BotTonePresetSelectorProps) {
  const isDisabled = !canEdit || isSaving;

  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-3.5 min-w-0 max-w-full">
      <div className="flex flex-col gap-0.5 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm sm:text-base font-bold text-zinc-100">
            {lobbyI18n.config.botTonePreset}
          </span>
          {isSaving && (
            <Loader2 className="size-4 animate-spin text-zinc-400" />
          )}
        </div>
        <p className="text-xs sm:text-sm text-zinc-400 leading-snug">
          {lobbyI18n.config.botTonePresetHelp}
        </p>
      </div>
      <div
        role="group"
        aria-label={lobbyI18n.config.botTonePreset}
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-2xl sm:rounded-full border border-zinc-800 bg-zinc-950/90 p-1 shadow-inner w-full lg:w-132 shrink-0"
      >
        {BOT_TONE_PRESETS.map((preset) => {
          const isActive = preset === value;
          const styles = PRESET_STYLES[preset];
          const label = lobbyI18n.config.botTonePresets[preset];
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={isActive}
              disabled={isDisabled && !isActive}
              onClick={() => {
                if (isDisabled || isActive) return;
                onChange(preset);
              }}
              className={cn(
                "relative inline-flex items-center justify-center gap-1.5 h-10 rounded-xl sm:rounded-full text-sm font-bold transition-colors px-2",
                isActive ? styles.activeText : styles.inactiveText,
                isActive ? "cursor-default" : "cursor-pointer",
                isDisabled && !isActive && "opacity-50 cursor-not-allowed",
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="bot-tone-preset-pill"
                  transition={{ type: "spring", stiffness: 500, damping: 36 }}
                  className={cn(
                    "absolute inset-0 rounded-xl sm:rounded-full border",
                    styles.pill,
                  )}
                />
              )}
              <span className="relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                <PresetIcon preset={preset} />
                <span>{label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
