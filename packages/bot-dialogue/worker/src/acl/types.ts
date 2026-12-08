import type { ObjectiveFact } from "@wizard/bot-dialogue";
import type { WizardEvent } from "@wizard/protocol";

import type { MatchState } from "./state.ts";

export type AclAction =
  | { kind: "fact"; fact: ObjectiveFact }
  | { kind: "match_started"; lobbyId: string }
  | { kind: "lobby_changed"; lobbyId: string }
  | { kind: "match_ended"; lobbyId: string }
  | { kind: "ignore" };

export type AclResult = {
  nextState: MatchState | null;
  action: AclAction;
};

export type EventHandler<A extends WizardEvent["action"]> = (
  lobbyId: string,
  state: MatchState,
  event: Extract<WizardEvent, { action: A }>,
) => AclResult;

export type EventHandlerMap = {
  [A in WizardEvent["action"]]?: EventHandler<A>;
};
