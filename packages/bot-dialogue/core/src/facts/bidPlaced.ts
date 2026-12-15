import type { BotDialogueParams } from "@wizard/protocol";
import { z } from "zod";

export const BidPlacedFactSchema = z.object({
  type: z.literal("BID_PLACED"),
  lobbyId: z.string(),
  actorId: z.number(),
  bid: z.number().int().min(0),
  round: z.number().int().min(1),
  totalBidsSoFar: z.number().int().min(0),
  isLastBidder: z.boolean(),
  bidRatio: z.number().min(0).max(1),
  isHighestBidSoFar: z.boolean(),
  isZeroBid: z.boolean(),
  overbidDelta: z.number().int(),
});
export type BidPlacedFact = z.infer<typeof BidPlacedFactSchema>;

export type BidPlacedInput = {
  lobbyId: string;
  actorId: number;
  bid: number;
  round: number;
  totalBidsSoFar: number;
  isLastBidder: boolean;
  isHighestBidSoFar: boolean;
};

export function validateBidPlaced(
  fact: BidPlacedFact,
  ctx: z.RefinementCtx,
): void {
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

const ValidatedBidPlacedSchema =
  BidPlacedFactSchema.superRefine(validateBidPlaced);

export const bidPlacedFact = {
  type: "BID_PLACED" as const,
  schema: BidPlacedFactSchema,
  validate: validateBidPlaced,
  create(input: BidPlacedInput): BidPlacedFact | null {
    if (input.round < 1) return null;
    const parsed = ValidatedBidPlacedSchema.safeParse({
      type: "BID_PLACED",
      ...input,
      bidRatio: input.bid / input.round,
      isZeroBid: input.bid === 0,
      overbidDelta: input.totalBidsSoFar - input.round,
    });
    return parsed.success ? parsed.data : null;
  },
  toParams(fact: BidPlacedFact): BotDialogueParams {
    return {
      bid: fact.bid,
      round: fact.round,
      total_bids_so_far: fact.totalBidsSoFar,
      overbid_delta: fact.overbidDelta,
    };
  },
  getTargetId(): undefined {
    return undefined;
  },
};
