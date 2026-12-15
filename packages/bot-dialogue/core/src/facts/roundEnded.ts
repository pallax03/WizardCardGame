import type { BotDialogueParams } from "@wizard/protocol";
import { z } from "zod";

export const RoundEndedFactSchema = z.object({
  type: z.literal("ROUND_ENDED"),
  lobbyId: z.string(),
  round: z.number().int().min(1),
  actorId: z.number(),
  targetId: z.number().optional(),
  topGain: z.number().int(),
  worstLoss: z.number().int(),
  bustedCount: z.number().int().min(0),
  hitCount: z.number().int().min(0),
  allHit: z.boolean(),
  allBusted: z.boolean(),
  leadChanged: z.boolean(),
  leaderId: z.number(),
  leaderScore: z.number().int(),
  leaderMargin: z.number().int().min(0),
});
export type RoundEndedFact = z.infer<typeof RoundEndedFactSchema>;

export type RoundEndedInput = Omit<RoundEndedFact, "type">;

export function validateRoundEnded(
  fact: RoundEndedFact,
  ctx: z.RefinementCtx,
): void {
  if (fact.targetId !== undefined && fact.targetId === fact.actorId) {
    ctx.addIssue({
      code: "custom",
      message: "round top gainer and target cannot be the same player",
    });
  }
}

const ValidatedRoundEndedSchema =
  RoundEndedFactSchema.superRefine(validateRoundEnded);

export const roundEndedFact = {
  type: "ROUND_ENDED" as const,
  schema: RoundEndedFactSchema,
  validate: validateRoundEnded,
  create(input: RoundEndedInput): RoundEndedFact | null {
    const parsed = ValidatedRoundEndedSchema.safeParse({
      type: "ROUND_ENDED",
      ...input,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(
    fact: RoundEndedFact,
    nameOf: (id: number) => string,
  ): BotDialogueParams {
    return {
      round: fact.round,
      top_gain: fact.topGain,
      worst_loss: fact.worstLoss,
      busted_count: fact.bustedCount,
      hit_count: fact.hitCount,
      leader: nameOf(fact.leaderId),
      leader_score: fact.leaderScore,
      leader_margin: fact.leaderMargin,
      ...(fact.targetId !== undefined ? { target: nameOf(fact.targetId) } : {}),
    };
  },
  getTargetId(fact: RoundEndedFact): number | undefined {
    return fact.targetId;
  },
};
