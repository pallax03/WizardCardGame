import { CardColorSchema, CardSchema } from "@wizard/protocol";
import { z } from "zod";

const PlayedLeaderSchema = z.object({
  playerId: z.number(),
  card: CardSchema,
});

export const MatchStateSchema = z.object({
  round: z.number().int().positive().optional(),
  trumpColor: CardColorSchema.nullable(),
  bidsByPlayer: z.record(z.string(), z.number().int().min(0)).default({}),
  tricksWonByPlayer: z.record(z.string(), z.number().int().min(0)).default({}),
  scoresByPlayer: z.record(z.string(), z.number()).default({}),
  tricksCompletedInRound: z.number().int().min(0).default(0),
  trick: z.object({
    winner: PlayedLeaderSchema.nullable(),
    overtaken: PlayedLeaderSchema.nullable(),
    wizardsInTrick: z.number().int().min(0).default(0),
  }),
});
export type MatchState = z.infer<typeof MatchStateSchema>;

export const EMPTY_TRICK: MatchState["trick"] = {
  winner: null,
  overtaken: null,
  wizardsInTrick: 0,
};

export function createMatchState(): MatchState {
  return {
    trumpColor: null,
    bidsByPlayer: {},
    tricksWonByPlayer: {},
    scoresByPlayer: {},
    tricksCompletedInRound: 0,
    trick: { ...EMPTY_TRICK },
  };
}
