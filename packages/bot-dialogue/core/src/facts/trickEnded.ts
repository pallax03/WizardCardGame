import {
  type BotDialogueParams,
  type Card,
  CardSchema,
} from "@wizard/protocol";
import { z } from "zod";

export const TrickTargetSchema = z.object({
  playerId: z.number(),
  card: CardSchema,
  isTrump: z.boolean(),
});
export type TrickTarget = z.infer<typeof TrickTargetSchema>;

export const TrickEndedFactSchema = z.object({
  type: z.literal("TRICK_ENDED"),
  lobbyId: z.string(),
  actorId: z.number(),
  winningCard: CardSchema,
  winningCardIsTrump: z.boolean(),
  target: TrickTargetSchema.optional(),
  isSteal: z.boolean(),
});
export type TrickEndedFact = z.infer<typeof TrickEndedFactSchema>;

export type TrickEndedInput = {
  lobbyId: string;
  actorId: number;
  winningCard: Card;
  winningCardIsTrump: boolean;
  target?: TrickTarget;
};

export function validateTrickEnded(
  fact: TrickEndedFact,
  ctx: z.RefinementCtx,
): void {
  if (fact.target?.playerId === fact.actorId) {
    ctx.addIssue({
      code: "custom",
      message: "trick winner cannot overtake themselves",
    });
  }
}

const ValidatedTrickEndedSchema =
  TrickEndedFactSchema.superRefine(validateTrickEnded);

function appendCardParams(
  params: BotDialogueParams,
  prefix: "winning_card" | "target_card",
  card: Card,
): void {
  params[`${prefix}_kind`] = card.type.toUpperCase();
  if (card.type === "Standard") {
    params[`${prefix}_rank`] = card.rank;
    params[`${prefix}_color`] = card.color;
  }
}

export const trickEndedFact = {
  type: "TRICK_ENDED" as const,
  schema: TrickEndedFactSchema,
  validate: validateTrickEnded,
  create(input: TrickEndedInput): TrickEndedFact | null {
    const parsed = ValidatedTrickEndedSchema.safeParse({
      type: "TRICK_ENDED",
      ...input,
      isSteal: input.target !== undefined,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(
    fact: TrickEndedFact,
    nameOf: (id: number) => string,
  ): BotDialogueParams {
    const params: BotDialogueParams = {};
    appendCardParams(params, "winning_card", fact.winningCard);
    if (fact.target) {
      params.target = nameOf(fact.target.playerId);
      appendCardParams(params, "target_card", fact.target.card);
    }
    return params;
  },
  getTargetId(fact: TrickEndedFact): number | undefined {
    return fact.target?.playerId;
  },
};
