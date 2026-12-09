"use client";

import { motion } from "motion/react";
import { Ban } from "lucide-react";
import { GameCardView } from "./GameCardView";
import type { CardColor, Trump } from "../types";
import { t } from "@/ui/i18n/core";

const gameI18n = t("game");

const TRUMP_RING_THEME: Record<CardColor, { stroke: string; glow: string }> = {
  Red: {
    stroke: "#f43f5e",
    glow: "drop-shadow-[0_0_10px_rgba(244,63,94,0.55)]",
  },
  Yellow: {
    stroke: "#fbbf24",
    glow: "drop-shadow-[0_0_10px_rgba(251,191,36,0.55)]",
  },
  Green: {
    stroke: "#10b981",
    glow: "drop-shadow-[0_0_10px_rgba(16,185,129,0.55)]",
  },
  Blue: {
    stroke: "#3b82f6",
    glow: "drop-shadow-[0_0_10px_rgba(59,130,246,0.55)]",
  },
};

const COLOR_ARCS: {
  color: CardColor;
  d: string;
  dotX: number;
  dotY: number;
}[] = [
  { color: "Red", d: "M 64 10 A 50 50 0 0 1 110 56", dotX: 96, dotY: 24 },
  { color: "Yellow", d: "M 110 64 A 50 50 0 0 1 64 110", dotX: 96, dotY: 96 },
  { color: "Green", d: "M 56 110 A 50 50 0 0 1 10 64", dotX: 24, dotY: 96 },
  { color: "Blue", d: "M 10 56 A 50 50 0 0 1 56 10", dotX: 24, dotY: 24 },
];

interface TrumpAreaProps {
  trump: Trump | null;
  effectiveTrumpColor: CardColor | null;
  canChooseColor?: boolean;
  disabled?: boolean;
  onChooseColor?: (color: CardColor) => void;
}

function normalizeColor(
  color: CardColor | string | null | undefined,
): CardColor | null {
  if (!color) return null;
  switch (color.toUpperCase()) {
    case "RED":
      return "Red";
    case "YELLOW":
      return "Yellow";
    case "GREEN":
      return "Green";
    case "BLUE":
      return "Blue";
    default:
      return null;
  }
}

export function TrumpArea({
  trump,
  effectiveTrumpColor,
  canChooseColor = false,
  disabled = false,
  onChooseColor,
}: TrumpAreaProps) {
  const hasCard = Boolean(trump && "card" in trump && trump.card);
  const resolvedColor =
    normalizeColor(effectiveTrumpColor) ??
    (hasCard &&
    trump &&
    "card" in trump &&
    trump.card &&
    trump.card.type === "Standard"
      ? normalizeColor(trump.card.color)
      : null);
  const showInteractivePicker =
    canChooseColor && !resolvedColor && Boolean(onChooseColor);

  return (
    <div className="relative grid size-24 sm:size-32 lg:size-38 place-items-center select-none shrink-0">
      {/* SVG Medallion Ring behind the card */}
      <motion.svg
        viewBox="0 0 120 120"
        animate={showInteractivePicker ? { scale: [1, 1.06, 1] } : { scale: 1 }}
        transition={
          showInteractivePicker
            ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.25 }
        }
        className="absolute inset-0 size-full overflow-visible"
      >
        {showInteractivePicker ? (
          <>
            {/* Outer soft pulse halo to signal interactivity */}
            <circle
              cx="60"
              cy="60"
              r="58"
              fill="none"
              stroke="rgba(167,139,250,0.35)"
              strokeWidth="2"
              strokeDasharray="6 6"
            />
            {COLOR_ARCS.map(({ color, d, dotX, dotY }) => (
              <g
                key={color}
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-label={gameI18n.choose_color(color)}
                onClick={() => !disabled && onChooseColor?.(color)}
                onKeyDown={(e) => {
                  if (!disabled && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    onChooseColor?.(color);
                  }
                }}
                className={
                  disabled
                    ? "opacity-40 cursor-not-allowed"
                    : "cursor-pointer group"
                }
              >
                {/* Invisible wider hit target for easy touch on mobile */}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="26"
                  strokeLinecap="round"
                />
                <path
                  d={d}
                  fill="none"
                  stroke={TRUMP_RING_THEME[color].stroke}
                  strokeWidth="12"
                  strokeLinecap="round"
                  className={`${TRUMP_RING_THEME[color].glow} opacity-90 transition-all group-hover:opacity-100`}
                />
                <circle
                  cx={dotX}
                  cy={dotY}
                  r="4.5"
                  fill="#ffffff"
                  className="opacity-90 pointer-events-none"
                />
              </g>
            ))}
          </>
        ) : resolvedColor ? (
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="rgba(9,9,11,0.75)"
            stroke={TRUMP_RING_THEME[resolvedColor].stroke}
            strokeWidth="6"
            className={TRUMP_RING_THEME[resolvedColor].glow}
          />
        ) : (
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="rgba(9,9,11,0.55)"
            stroke="rgba(113,113,122,0.55)"
            strokeWidth="3.5"
            strokeDasharray="6 6"
          />
        )}
      </motion.svg>

      {/* Card floats prominently over the ring */}
      <div
        className={`relative z-10 -rotate-3 transition-transform ${
          showInteractivePicker ? "pointer-events-none scale-90" : "scale-105"
        }`}
      >
        {hasCard && trump && "card" in trump && trump.card ? (
          <GameCardView
            card={trump.card}
            effectiveColor={resolvedColor ?? undefined}
            size="sm"
            isClickable={false}
          />
        ) : (
          <div
            title={gameI18n.no_trump}
            className="grid h-18 w-12 place-items-center text-zinc-500"
          >
            <Ban className="size-6 opacity-55" />
          </div>
        )}
      </div>
    </div>
  );
}
