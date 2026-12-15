import type { BotPerspectiveRole } from "./facts/index.ts";
import type { Random } from "./ports.ts";

export const DEFAULT_THETA_MIN = 0.15;
export const DEFAULT_THETA_MAX = 0.9;
export const JUST_SPOKE_PENALTY_MAX = 0.18;
export const JITTER_AMPLITUDE = 0.06;

/**
 * Dynamic lobby silence threshold Θ(t) in `[0.15, 0.90]`.
 * High immediately after any message so only high-priority reactions break through;
 * decays exponentially over `tauMs` so quieter moments allow lighter banter.
 */
export function silenceThreshold(
  lastSpokenAt: number | undefined,
  nowMs: number,
  tauMs: number,
): number {
  if (tauMs <= 0) return 0;
  if (lastSpokenAt === undefined) return DEFAULT_THETA_MIN;
  const elapsedMs = Math.max(0, nowMs - lastSpokenAt);
  return (
    DEFAULT_THETA_MIN +
    (DEFAULT_THETA_MAX - DEFAULT_THETA_MIN) * Math.exp(-elapsedMs / tauMs)
  );
}

export type ScoreCandidateInput = {
  priority: number;
  role: BotPerspectiveRole;
  lastSpokenAtByBot: number | undefined;
  nowMs: number;
  tauMs: number;
  random: Random;
};

/**
 * Computes an auction score for a candidate `(bot, rule)` combining rule priority,
 * involvement bonus, anti-monopoly `JustSpokePenalty`, and small jitter.
 */
export function scoreCandidate(input: ScoreCandidateInput): number {
  const base = input.priority / 100;
  const roleBonus =
    input.role === "TARGET" ? 0.12 : input.role === "ACTOR" ? 0.08 : 0;
  const penalty =
    input.tauMs > 0 && input.lastSpokenAtByBot !== undefined
      ? JUST_SPOKE_PENALTY_MAX *
        Math.exp(
          -Math.max(0, input.nowMs - input.lastSpokenAtByBot) /
            (input.tauMs * 3),
        )
      : 0;
  const jitter = (input.random() - 0.5) * JITTER_AMPLITUDE;
  return base + roleBonus - penalty + jitter;
}
