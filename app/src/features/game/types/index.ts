import type {
  Card,
  CardColor,
  CardRank,
  EventMessage,
  GamePhase,
  JesterCard,
  PlayedCardEntry,
  Scoreboard,
  ScoreEntry,
  SpecialCard,
  StandardCard,
  Trump,
  WizardCard,
} from "@wizard/protocol";

export type {
  Card,
  CardColor,
  CardRank,
  EventMessage,
  GamePhase,
  JesterCard,
  PlayedCardEntry,
  Scoreboard,
  ScoreEntry,
  SpecialCard,
  StandardCard,
  Trump,
  WizardCard,
};
export type TurnActionType = "NONE" | "CHOOSE_TRUMP" | "BID" | "PLAY_CARD";

export interface PlayerTurnInfo {
  actionType: TurnActionType;
  playerId: number | null;
  isMyTurn: boolean;
}

// --- Comprehensive GameBoard State ---
export interface GameBoardState {
  status: GamePhase;
  round: number;
  trump: Trump | null;
  effectiveTrumpColor: CardColor | null;
  hand: Card[];
  legalCards: Card[];
  table: PlayedCardEntry[];
  winningCard: Card | null;
  followingColor: CardColor | null;
  bids: Record<number, number>; // playerId -> bid
  tricksWon: Record<number, number>; // playerId -> tricks
  scoreboard: Scoreboard | null;
  currentTurn: PlayerTurnInfo;
  lastTrick: {
    winnerId: number;
    cards: Card[];
    tricksWon: number;
    entries: { playerId: number; card: Card }[];
    winningCard: Card | null;
    bids: Record<number, number>;
    tricksSnapshot: Record<number, number>;
    round: number;
  } | null;
  lastError: string | null;
  invalidBid: number | null;
  eventsHistory: EventMessage[];
}
