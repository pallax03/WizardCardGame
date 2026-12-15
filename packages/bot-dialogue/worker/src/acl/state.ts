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
  lastLeaderId: z.number().nullable().default(null),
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
    bidsByPlayer: {},
    lastLeaderId: null,
    trick: { winner: null, overtaken: null },
  };
}
