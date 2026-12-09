"use client";

import type { BotTonePreset } from "@wizard/protocol";
import { motion } from "motion/react";
import { Loader2 } from "lucide-react";
import { BotTonePresetSelector } from "./BotTonePresetSelector";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";

const lobbyI18n = t("lobby");

const TIMER_PRESETS = [15, 20, 30, 45, 60, 90] as const;
const STRIKES_PRESETS = [1, 2, 3] as const;

interface LobbyConfigurationProps {
  timer: number;
  maxStrikes: number;
  botTonePreset: BotTonePreset;
  canEdit: boolean;
  isSaving: boolean;
  onSave: (
    timer: number,
    maxStrikes: number,
    botTonePreset: BotTonePreset,
  ) => void;
}

export function LobbyConfiguration({
  timer,
  maxStrikes,
  botTonePreset,
  canEdit,
  isSaving,
  onSave,
}: LobbyConfigurationProps) {
  const isDisabled = !canEdit || isSaving;
  const activeTimerIndex = Math.max(
    0,
    TIMER_PRESETS.indexOf(timer as (typeof TIMER_PRESETS)[number]),
  );

  return (
    <div className="flex flex-col gap-2.5 pb-1">
      {/* Turn Timer: Zooming Timeline / Ruler */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-3.5 min-w-0 max-w-full">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm sm:text-base font-bold text-zinc-100">
            {lobbyI18n.config.timer}
          </span>
          {isSaving && (
            <Loader2 className="size-4 animate-spin text-zinc-400" />
          )}
        </div>

        <div
          role="group"
          aria-label={lobbyI18n.config.timer}
          className="relative grid grid-cols-6 items-center rounded-full border border-zinc-800 bg-zinc-950/90 px-2 py-1.5 shadow-inner w-full lg:w-108 shrink-0"
        >
          {/* Connecting timeline rail */}
          <div className="pointer-events-none absolute inset-x-7 top-1/2 -translate-y-1/2 h-0.5 rounded-full bg-zinc-800" />

          {TIMER_PRESETS.map((preset, idx) => {
            const isActive = preset === timer;
            const distance = Math.abs(idx - activeTimerIndex);
            const targetScale = isActive ? 1.12 : distance === 1 ? 0.96 : 0.84;
            const targetOpacity = isActive ? 1 : distance === 1 ? 0.85 : 0.55;

            return (
              <motion.button
                key={preset}
                type="button"
                aria-pressed={isActive}
                disabled={isDisabled && !isActive}
                animate={{ scale: targetScale, opacity: targetOpacity }}
                transition={{ type: "spring", stiffness: 460, damping: 30 }}
                onClick={() => {
                  if (isDisabled || isActive) return;
                  onSave(preset, maxStrikes, botTonePreset);
                }}
                className={cn(
                  "relative z-10 flex flex-col items-center justify-center h-10 rounded-full font-mono font-black transition-colors",
                  isActive
                    ? "text-zinc-950 cursor-default"
                    : "text-zinc-300 hover:text-white cursor-pointer",
                  isDisabled && !isActive && "cursor-not-allowed",
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="lobby-timer-timeline-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 34 }}
                    className="absolute inset-0.5 rounded-full bg-zinc-100 border border-white shadow-[0_0_16px_-2px_rgba(255,255,255,0.45)]"
                  />
                )}
                <span
                  className={cn(
                    "relative z-10 leading-none",
                    isActive ? "text-sm sm:text-base" : "text-xs sm:text-sm",
                  )}
                >
                  {preset}s
                </span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Max Strikes: Fixed-Width Animated Segmented Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-3.5 min-w-0 max-w-full">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-sm sm:text-base font-bold text-zinc-100">
            {lobbyI18n.config.maxStrikes}
          </span>
          <p className="text-xs sm:text-sm text-zinc-400 leading-snug">
            {lobbyI18n.config.max_strikes_help}
          </p>
        </div>
        <div
          role="group"
          aria-label={lobbyI18n.config.maxStrikes}
          className="grid grid-cols-3 gap-1 rounded-full border border-zinc-800 bg-zinc-950/90 p-1 shadow-inner w-full lg:w-80 shrink-0"
        >
          {STRIKES_PRESETS.map((preset) => {
            const isActive = preset === maxStrikes;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isActive}
                disabled={isDisabled && !isActive}
                onClick={() => {
                  if (isDisabled || isActive) return;
                  onSave(timer, preset, botTonePreset);
                }}
                className={cn(
                  "relative inline-flex items-center justify-center h-10 rounded-full text-sm font-bold transition-colors",
                  isActive
                    ? "text-zinc-950 cursor-default"
                    : "text-zinc-400 hover:text-zinc-100 cursor-pointer",
                  isDisabled && !isActive && "opacity-50 cursor-not-allowed",
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="lobby-strikes-pill"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    className="absolute inset-0 rounded-full bg-zinc-200 border border-white/80 shadow-sm"
                  />
                )}
                <span className="relative z-10">
                  {preset === 1 ? "Nessuno" : preset === 2 ? "Default" : "Max"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bot Chat Preset */}
      <BotTonePresetSelector
        value={botTonePreset}
        canEdit={canEdit}
        isSaving={isSaving}
        onChange={(preset) => onSave(timer, maxStrikes, preset)}
      />
    </div>
  );
}
