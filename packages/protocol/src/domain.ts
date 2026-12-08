import { z } from "zod";

export const CardColorSchema = z.enum(["Red", "Yellow", "Green", "Blue"]);
export type CardColor = z.infer<typeof CardColorSchema>;

export type CardRank = number;

export const StandardCardSchema = z.object({
  type: z.literal("Standard"),
  color: CardColorSchema,
  rank: z.number(),
});
export type StandardCard = z.infer<typeof StandardCardSchema>;

export const WizardCardSchema = z.object({
  type: z.literal("Wizard"),
  id: z.number(),
});
export type WizardCard = z.infer<typeof WizardCardSchema>;

export const JesterCardSchema = z.object({
  type: z.literal("Jester"),
  id: z.number(),
});
export type JesterCard = z.infer<typeof JesterCardSchema>;

export const SpecialCardSchema = z.discriminatedUnion("type", [
  WizardCardSchema,
  JesterCardSchema,
]);
export type SpecialCard = z.infer<typeof SpecialCardSchema>;

export const CardSchema = z.discriminatedUnion("type", [
  StandardCardSchema,
  WizardCardSchema,
  JesterCardSchema,
]);
export type Card = z.infer<typeof CardSchema>;

export const TrumpSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("Standard"),
    card: CardSchema,
    color: CardColorSchema,
  }),
  z.object({
    type: z.literal("WizardResolved"),
    card: CardSchema,
    color: CardColorSchema,
  }),
  z.object({
    type: z.literal("WizardUnresolved"),
    card: CardSchema,
  }),
  z.object({
    type: z.literal("Jester"),
    card: CardSchema,
  }),
  z.object({
    type: z.literal("Absent"),
  }),
]);
export type Trump = z.infer<typeof TrumpSchema>;

export const ScoreEntrySchema = z.object({
  round: z.number(),
  bid: z.number(),
  score: z.number(),
});
export type ScoreEntry = z.infer<typeof ScoreEntrySchema>;

export const ScoreboardSchema = z.record(z.string(), z.array(ScoreEntrySchema));
export type Scoreboard = z.infer<typeof ScoreboardSchema>;

export const GamePhaseSchema = z.enum([
  "WAITING",
  "CHOOSING_TRUMP",
  "BIDDING",
  "PLAYING",
  "ROUND_SCORED",
  "GAME_ENDED",
  "ABORTED",
]);
export type GamePhase = z.infer<typeof GamePhaseSchema>;

export const PlayedCardEntrySchema = z.object({
  playerId: z.number(),
  card: CardSchema,
});
export type PlayedCardEntry = z.infer<typeof PlayedCardEntrySchema>;

/** Structural equality for any two Wizard cards. */
export function cardsEqual(a: Card, b: Card): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "Standard" && b.type === "Standard") {
    return a.color === b.color && a.rank === b.rank;
  }
  if (a.type === "Wizard" && b.type === "Wizard") return a.id === b.id;
  if (a.type === "Jester" && b.type === "Jester") return a.id === b.id;
  return false;
}

/** Extracts the active trump color when resolved, or `null` otherwise. */
export function resolveTrumpColor(trump: Trump): CardColor | null {
  if (trump.type === "Standard" || trump.type === "WizardResolved") {
    return trump.color;
  }
  return null;
}
