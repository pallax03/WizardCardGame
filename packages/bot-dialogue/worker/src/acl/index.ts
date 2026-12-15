import type { WizardEvent } from "@wizard/protocol";

import { bidPlacedHandlers } from "./facts/bidPlaced.ts";
import { gameEndedHandlers } from "./facts/gameEnded.ts";
import { roundEndedHandlers } from "./facts/roundEnded.ts";
import { trickEndedHandlers } from "./facts/trickEnded.ts";
import { trumpRevealedHandlers } from "./facts/trumpRevealed.ts";
import { lifecycleHandlers } from "./lifecycle.ts";
import type { MatchState } from "./state.ts";
import type { AclResult, EventHandler, EventHandlerMap } from "./types.ts";

export {
  createMatchState,
  type MatchState,
  MatchStateSchema,
} from "./state.ts";
export {
  isStrikeSystemAction,
  translateSystemEvent,
} from "./facts/systemEvents.ts";
export type { AclAction, AclResult } from "./types.ts";

const HANDLERS: EventHandlerMap = {
  ...lifecycleHandlers,
  ...bidPlacedHandlers,
  ...trickEndedHandlers,
  ...trumpRevealedHandlers,
  ...roundEndedHandlers,
  ...gameEndedHandlers,
};

export function isHandledEvent(action: WizardEvent["action"]): boolean {
  return action in HANDLERS;
}

/**
 * Pure stateless Anti-Corruption Layer reducing `(state, WizardEvent) -> { nextState, action }`.
 */
export function translateWizardEvent(
  lobbyId: string,
  state: MatchState,
  event: WizardEvent,
): AclResult {
  const handler = HANDLERS[event.action] as
    EventHandler<typeof event.action> | undefined;
  if (!handler) {
    return { nextState: state, action: { kind: "ignore" } };
  }
  return handler(lobbyId, state, event);
}
