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
  trick: z.object({
    winner: PlayedLeaderSchema.nullable(),
    overtaken: PlayedLeaderSchema.nullable(),
  }),
});
export type MatchState = z.infer<typeof MatchStateSchema>;

export function createMatchState(playerCount?: number): MatchState {
  return {
    ...(playerCount !== undefined ? { playerCount } : {}),
    trumpColor: null,
    bidding: { count: 0, total: 0, max: -1 },
    trick: { winner: null, overtaken: null },
  };
}
