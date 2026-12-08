import type { BotDialogueParams, LobbyPlayer } from "@wizard/protocol";
import { z } from "zod";

import { bidPlacedFact } from "./bidPlaced.ts";
import { trickEndedFact } from "./trickEnded.ts";

export * from "./bidPlaced.ts";
export * from "./trickEnded.ts";

export const FACT_DEFINITIONS = {
  BID_PLACED: bidPlacedFact,
  TRICK_ENDED: trickEndedFact,
} as const;

export const ObjectiveFactTypeSchema = z.enum(["BID_PLACED", "TRICK_ENDED"]);
export type ObjectiveFactType = z.infer<typeof ObjectiveFactTypeSchema>;

export const ObjectiveFactSchema = z
  .discriminatedUnion("type", [bidPlacedFact.schema, trickEndedFact.schema])
  .superRefine((fact, ctx) => {
    FACT_DEFINITIONS[fact.type].validate(fact as never, ctx);
  });
export type ObjectiveFact = z.infer<typeof ObjectiveFactSchema>;

export type BotPerspectiveRole = "ACTOR" | "TARGET" | "SPECTATOR";

/** Returns the target player ID for facts that involve a victim/target, if any. */
export function getFactTargetId(fact: ObjectiveFact): number | undefined {
  return FACT_DEFINITIONS[fact.type].getTargetId(fact as never);
}

/** Resolves the speaker bot's perspective relative to `fact`. */
export function resolveBotRole(
  fact: ObjectiveFact,
  botId: number,
): BotPerspectiveRole {
  if (fact.actorId === botId) return "ACTOR";
  if (getFactTargetId(fact) === botId) return "TARGET";
  return "SPECTATOR";
}

/** Extracts flat `{snake_case}` placeholders for client-side localization. */
export function extractFactParams(
  fact: ObjectiveFact,
  bot: LobbyPlayer,
  players: readonly LobbyPlayer[],
): BotDialogueParams {
  const names = new Map(players.map((p) => [p.id, p.name]));
  const nameOf = (id: number): string => names.get(id) ?? `Player-${id}`;

  return {
    bot_name: bot.name,
    actor: nameOf(fact.actorId),
    ...FACT_DEFINITIONS[fact.type].toParams(fact as never, nameOf),
  };
}
