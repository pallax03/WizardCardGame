import { type BotDialogueParams, CardColorSchema } from "@wizard/protocol";
import { z } from "zod";

export const TrumpRevealedKindSchema = z.enum(["WIZARD_CHOSEN", "NO_TRUMP"]);
export type TrumpRevealedKind = z.infer<typeof TrumpRevealedKindSchema>;

export const TrumpRevealedFactSchema = z.object({
  type: z.literal("TRUMP_REVEALED"),
  lobbyId: z.string(),
  round: z.number().int().min(1),
  kind: TrumpRevealedKindSchema,
  actorId: z.number().optional(),
  color: CardColorSchema.optional(),
});
export type TrumpRevealedFact = z.infer<typeof TrumpRevealedFactSchema>;

export type TrumpRevealedInput = {
  lobbyId: string;
  round: number;
  kind: TrumpRevealedKind;
  actorId?: number;
  color?: z.infer<typeof CardColorSchema>;
};

export function validateTrumpRevealed(
  fact: TrumpRevealedFact,
  ctx: z.RefinementCtx,
): void {
  if (
    fact.kind === "WIZARD_CHOSEN" &&
    (fact.actorId === undefined || fact.color === undefined)
  ) {
    ctx.addIssue({
      code: "custom",
      message: "WIZARD_CHOSEN requires actorId and color",
    });
  }
}

const ValidatedTrumpRevealedSchema = TrumpRevealedFactSchema.superRefine(
  validateTrumpRevealed,
);

export const trumpRevealedFact = {
  type: "TRUMP_REVEALED" as const,
  schema: TrumpRevealedFactSchema,
  validate: validateTrumpRevealed,
  create(input: TrumpRevealedInput): TrumpRevealedFact | null {
    const parsed = ValidatedTrumpRevealedSchema.safeParse({
      type: "TRUMP_REVEALED",
      ...input,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(fact: TrumpRevealedFact): BotDialogueParams {
    return {
      round: fact.round,
      ...(fact.color !== undefined ? { trump_color: fact.color } : {}),
    };
  },
  getTargetId(): undefined {
    return undefined;
  },
};
