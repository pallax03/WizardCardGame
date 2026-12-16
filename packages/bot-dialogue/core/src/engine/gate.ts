import type { ObjectiveFactType } from "../facts/index.ts";

export const CLIMAX_PRIORITY_THRESHOLD = 90;

export type GateCheckInput = {
  factType: ObjectiveFactType;
  priority: number;
  lastSpokenAt: number | undefined;
  tricksSinceLastSpoke: number | undefined;
  nowMs: number;
  cooldownMs: number;
  minTricksBetweenLines: number;
};

/**
 * Turn-timer-invariant gate:
 * - `GAME_ENDED` always passes.
 * - `cooldownMs` acts strictly as a short anti-collision guard so bubbles do not stack.
 * - Climax events (`priority >= 90`) always pass regardless of trick count.
 * - Non-climax events require at least `minTricksBetweenLines` completed tricks since the last message.
 */
export function canSpeakNow(input: GateCheckInput): boolean {
  if (input.factType === "GAME_ENDED") return true;
  if (
    input.cooldownMs > 0 &&
    input.lastSpokenAt !== undefined &&
    input.nowMs - input.lastSpokenAt < input.cooldownMs
  ) {
    return false;
  }
  if (input.priority >= CLIMAX_PRIORITY_THRESHOLD) return true;
  if (input.minTricksBetweenLines <= 0) return true;
  if (input.tricksSinceLastSpoke === undefined) return true;
  return input.tricksSinceLastSpoke >= input.minTricksBetweenLines;
}
