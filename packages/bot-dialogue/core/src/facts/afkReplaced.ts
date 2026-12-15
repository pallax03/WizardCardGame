import type { BotDialogueParams } from "@wizard/protocol";
import { z } from "zod";

export const AfkReplacedFactSchema = z.object({
  type: z.literal("AFK_REPLACED"),
  lobbyId: z.string(),
  actorId: z.number(),
});
export type AfkReplacedFact = z.infer<typeof AfkReplacedFactSchema>;

export type AfkReplacedInput = Omit<AfkReplacedFact, "type">;

export function validateAfkReplaced(): void {}

export const afkReplacedFact = {
  type: "AFK_REPLACED" as const,
  schema: AfkReplacedFactSchema,
  validate: validateAfkReplaced,
  create(input: AfkReplacedInput): AfkReplacedFact | null {
    const parsed = AfkReplacedFactSchema.safeParse({
      type: "AFK_REPLACED",
      ...input,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(): BotDialogueParams {
    return {};
  },
  getTargetId(): undefined {
    return undefined;
  },
};
