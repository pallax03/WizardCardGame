import { z } from "zod";

import {
  CardColorSchema,
  CardSchema,
  ScoreboardSchema,
  TrumpSchema,
} from "./domain.ts";

export const WizardEventPayloadSchema = z.object({
  type: z.string(),
  action: z.string(),
  playerId: z.number().optional(),
  destinationId: z.number().optional(),
  fields: z.record(z.string(), z.unknown()).optional(),
});
export type WizardEventPayload = z.infer<typeof WizardEventPayloadSchema>;

export const PublicWizardEventSchema = z.discriminatedUnion("action", [
  z.object({
    type: z.literal("LifecycleEvent"),
    action: z.literal("GameStarted"),
    fields: z.object({ playersIds: z.array(z.number()) }),
  }),
  z.object({
    type: z.literal("LifecycleEvent"),
    action: z.literal("GameResumed"),
    fields: z.object({ playersIds: z.array(z.number()) }),
  }),
  z.object({
    type: z.literal("LifecycleEvent"),
    action: z.literal("GameEnded"),
    fields: z.object({
      playersIds: z.array(z.number()),
      finalScores: ScoreboardSchema,
    }),
  }),
  z.object({
    type: z.literal("LifecycleEvent"),
    action: z.literal("StateRecovered"),
    fields: z.object({}).optional(),
  }),
  z.object({
    type: z.literal("LifecycleEvent"),
    action: z.literal("GameCancelled"),
    fields: z.object({ reason: z.string().nullable().optional() }),
  }),
  z.object({
    type: z.literal("ProgressEvent"),
    action: z.literal("RoundStarted"),
    fields: z.object({ round: z.number(), trump: TrumpSchema }),
  }),
  z.object({
    type: z.literal("ProgressEvent"),
    action: z.literal("TrickWon"),
    playerId: z.number(),
    fields: z.object({
      tricksWon: z.number(),
      trickedCards: z.array(CardSchema),
    }),
  }),
  z.object({
    type: z.literal("ProgressEvent"),
    action: z.literal("RoundScored"),
    fields: z.object({
      playersIds: z.array(z.number()),
      scoreboard: ScoreboardSchema,
    }),
  }),
  z.object({
    type: z.literal("ProgressEvent"),
    action: z.literal("TurnOf"),
    playerId: z.number(),
    fields: z.object({ actionRequested: z.string() }),
  }),
  z.object({
    type: z.literal("ProgressEvent"),
    action: z.literal("PhaseChanged"),
    fields: z.object({ phaseName: z.string() }),
  }),
  z.object({
    type: z.literal("ActionEvent"),
    action: z.literal("TrumpColorResolved"),
    playerId: z.number(),
    fields: z.object({ color: CardColorSchema }),
  }),
  z.object({
    type: z.literal("ActionEvent"),
    action: z.literal("CardPlayed"),
    playerId: z.number(),
    fields: z.object({
      card: CardSchema,
      winningCard: CardSchema.nullable().optional(),
      followingColor: CardColorSchema.nullable().optional(),
    }),
  }),
  z.object({
    type: z.literal("ActionEvent"),
    action: z.literal("BidPlaced"),
    playerId: z.number(),
    fields: z.object({ bid: z.number() }),
  }),
]);
export type WizardEvent = z.infer<typeof PublicWizardEventSchema>;

/**
 * Narrows a generic public `WizardEventPayload` into a typed `WizardEvent`.
 * Private (`DestinationScoped`) or unrecognized events return `null`.
 */
export function asPublicWizardEvent(
  payload: WizardEventPayload,
): WizardEvent | null {
  if (payload.destinationId !== undefined) return null;
  const parsed = PublicWizardEventSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}
