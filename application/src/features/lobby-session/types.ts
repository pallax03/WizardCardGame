import type {
  AnyMessage,
  BotTone,
  ChatMessage,
  GameConfiguration,
  LobbyPlayer,
  LobbyState,
  LobbyStatus,
  ServerEvent,
} from "@wizard/protocol";

export type {
  BotTone,
  GameConfiguration,
  LobbyPlayer,
  LobbyState,
  LobbyStatus,
  ServerEvent,
};

export type ConnectionState = "connecting" | "open" | "reconnecting" | "closed";

export type LobbySessionState = {
  lobbyId: string;
  playerId: number | null;
  connectionState: ConnectionState;
  lobby: LobbyState | null;
  connectedPlayerIds: number[];
  messages: AnyMessage[];
  error: Error | null;
};

export type LobbySessionAction =
  | { type: "session/reset"; lobbyId: string }
  | { type: "identity/resolved"; playerId: number }
  | { type: "connection/changed"; connectionState: ConnectionState }
  | { type: "lobby/loaded"; lobby: LobbyState }
  | { type: "event/received"; event: ServerEvent }
  | { type: "chat/privateSent"; message: ChatMessage }
  | { type: "sync/failed"; error: Error };
