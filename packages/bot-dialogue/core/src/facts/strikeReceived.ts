import type { BotDialogueParams } from "@wizard/protocol";
import { z } from "zod";

export const StrikeReceivedFactSchema = z.object({
  type: z.literal("STRIKE_RECEIVED"),
  lobbyId: z.string(),
  actorId: z.number(),
  strikes: z.number().int().min(1),
  maxStrikes: z.number().int().min(1).optional(),
  isLastWarning: z.boolean(),
});
export type StrikeReceivedFact = z.infer<typeof StrikeReceivedFactSchema>;

export type StrikeReceivedInput = {
  lobbyId: string;
  actorId: number;
  strikes: number;
  maxStrikes?: number;
};

export function validateStrikeReceived(): void {}

export const strikeReceivedFact = {
  type: "STRIKE_RECEIVED" as const,
  schema: StrikeReceivedFactSchema,
  validate: validateStrikeReceived,
  create(input: StrikeReceivedInput): StrikeReceivedFact | null {
    const parsed = StrikeReceivedFactSchema.safeParse({
      type: "STRIKE_RECEIVED",
      ...input,
      isLastWarning:
        input.maxStrikes !== undefined &&
        input.strikes === input.maxStrikes - 1,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(fact: StrikeReceivedFact): BotDialogueParams {
    return {
      strikes: fact.strikes,
      ...(fact.maxStrikes !== undefined
        ? { max_strikes: fact.maxStrikes }
        : {}),
    };
  },
  getTargetId(): undefined {
    return undefined;
  },
};
