import { CardColorSchema, CardSchema } from "@wizard/protocol";
import { z } from "zod";

const PlayedLeaderSchema = z.object({
  playerId: z.number(),
  card: CardSchema,
});

export const MatchStateSchema = z.object({
  playerCount: z.number().int().positive().optional(),
  round: z.number().int().positive().optional(),
  trumpColor: CardColorSchema.nullable(),
  bidding: z.object({
    count: z.number().int().min(0),
    total: z.number().int().min(0),
    max: z.number().int(),
  }),
  bidsByPlayer: z.record(z.string(), z.number().int().min(0)).default({}),
  tricksWonByPlayer: z.record(z.string(), z.number().int().min(0)).default({}),
  wizardsWonByPlayer: z.record(z.string(), z.number().int().min(0)).default({}),
  tricksCompletedInRound: z.number().int().min(0).default(0),
  trick: z.object({
    winner: PlayedLeaderSchema.nullable(),
    overtaken: PlayedLeaderSchema.nullable(),
    cardsPlayed: z.number().int().min(0).default(0),
    wizardsInTrick: z.number().int().min(0).default(0),
    overtookAtCard: z.number().int().min(0).nullable().default(null),
  }),
});
export type MatchState = z.infer<typeof MatchStateSchema>;

export const EMPTY_TRICK: MatchState["trick"] = {
  winner: null,
  overtaken: null,
  cardsPlayed: 0,
  wizardsInTrick: 0,
  overtookAtCard: null,
};

export function createMatchState(playerCount?: number): MatchState {
  return {
    ...(playerCount !== undefined ? { playerCount } : {}),
    trumpColor: null,
    bidding: { count: 0, total: 0, max: -1 },
    bidsByPlayer: {},
    tricksWonByPlayer: {},
    wizardsWonByPlayer: {},
    tricksCompletedInRound: 0,
    trick: { ...EMPTY_TRICK },
  };
}
