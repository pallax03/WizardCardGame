import { BotToneSchema, CardColorSchema } from "@wizard/protocol";
import { z } from "zod";

/** Public participant snapshot passed from the lobby context to the dialogue domain. */
export const FactParticipantSchema = z.object({
  playerId: z.number(),
  name: z.string().min(1),
  isBot: z.boolean(),
  botTone: BotToneSchema.optional(),
  isAfkReplacement: z.boolean().optional(),
});
export type FactParticipant = z.infer<typeof FactParticipantSchema>;

/**
 * Value Object representing a played card inside a trick.
 * Discriminated union prevents illegal states (e.g. a Wizard or Jester with a rank/color).
 */
export const TrickCardSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("WIZARD") }),
  z.object({ kind: z.literal("JESTER") }),
  z.object({
    kind: z.literal("STANDARD"),
    rank: z.number().int().min(1).max(13),
    color: CardColorSchema,
    isTrump: z.boolean(),
  }),
]);
export type TrickCard = z.infer<typeof TrickCardSchema>;

/** Pairs the overtaken player ID with the card they lost so both always travel together. */
export const TrickTargetSchema = z.object({
  playerId: z.number(),
  card: TrickCardSchema,
});
export type TrickTarget = z.infer<typeof TrickTargetSchema>;

/**
 * Objective domain facts derived by the downstream ACL from public engine events.
 * Domain invariants are enforced via `superRefine` so invalid facts cannot enter the director.
 */
export const ObjectiveFactSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("BID_PLACED"),
      lobbyId: z.string(),
      actorId: z.number(),
      bid: z.number().int().min(0),
      round: z.number().int().min(1),
      totalBidsSoFar: z.number().int().min(0),
      isLastBidder: z.boolean(),
    }),
    z.object({
      type: z.literal("TRICK_ENDED"),
      lobbyId: z.string(),
      actorId: z.number(),
      winningCard: TrickCardSchema,
      target: TrickTargetSchema.optional(),
    }),
  ])
  .superRefine((fact, ctx) => {
    if (fact.type === "BID_PLACED") {
      if (fact.bid > fact.round) {
        ctx.addIssue({
          code: "custom",
          message: "bid cannot exceed round number",
        });
      }
      if (fact.totalBidsSoFar < fact.bid) {
        ctx.addIssue({
          code: "custom",
          message: "totalBidsSoFar must be at least the current bid",
        });
      }
    }

    if (fact.type === "TRICK_ENDED" && fact.target?.playerId === fact.actorId) {
      ctx.addIssue({
        code: "custom",
        message: "trick winner cannot overtake themselves",
      });
    }
  });

export type ObjectiveFact = z.infer<typeof ObjectiveFactSchema>;
export type ObjectiveFactType = ObjectiveFact["type"];
