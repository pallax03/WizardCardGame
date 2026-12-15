import type { BotDialogueParams } from "@wizard/protocol";
import { z } from "zod";

export const GameEndedFactSchema = z.object({
  type: z.literal("GAME_ENDED"),
  lobbyId: z.string(),
  actorId: z.number(),
  targetId: z.number().optional(),
  winnerScore: z.number().int(),
  secondScore: z.number().int(),
  lastScore: z.number().int(),
  margin: z.number().int().min(0),
  isCloseGame: z.boolean(),
  isLandslide: z.boolean(),
  isTie: z.boolean(),
});
export type GameEndedFact = z.infer<typeof GameEndedFactSchema>;

export type GameEndedInput = {
  lobbyId: string;
  actorId: number;
  targetId?: number;
  winnerScore: number;
  secondScore: number;
  lastScore: number;
  margin: number;
};

export function validateGameEnded(
  fact: GameEndedFact,
  ctx: z.RefinementCtx,
): void {
  if (fact.targetId !== undefined && fact.targetId === fact.actorId) {
    ctx.addIssue({
      code: "custom",
      message: "winner and last place cannot be the same player",
    });
  }
}

const ValidatedGameEndedSchema =
  GameEndedFactSchema.superRefine(validateGameEnded);

export const gameEndedFact = {
  type: "GAME_ENDED" as const,
  schema: GameEndedFactSchema,
  validate: validateGameEnded,
  create(input: GameEndedInput): GameEndedFact | null {
    const parsed = ValidatedGameEndedSchema.safeParse({
      type: "GAME_ENDED",
      ...input,
      isCloseGame: input.margin <= 20,
      isLandslide: input.margin >= 80,
      isTie: input.margin === 0,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(
    fact: GameEndedFact,
    nameOf: (id: number) => string,
  ): BotDialogueParams {
    return {
      winner_score: fact.winnerScore,
      second_score: fact.secondScore,
      last_score: fact.lastScore,
      margin: fact.margin,
      ...(fact.targetId !== undefined ? { target: nameOf(fact.targetId) } : {}),
    };
  },
  getTargetId(fact: GameEndedFact): number | undefined {
    return fact.targetId;
  },
};
