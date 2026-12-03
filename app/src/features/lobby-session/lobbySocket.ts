import {
  parseServerEvent,
  type ChatMessage,
  type ServerEvent,
} from "@wizard/protocol";
import type { ConnectionState } from "./types";

type LobbySocketOptions = {
  lobbyId: string;
  secret: string;
  onEvent: (event: ServerEvent) => void;
  onConnectionChange: (state: ConnectionState) => void;
  onClose: (event: CloseEvent) => void;
};

export type LobbySocket = {
  send: (message: ChatMessage) => boolean;
  close: () => void;
};

export function connectLobbySocket({
  lobbyId,
  secret,
  onEvent,
  onConnectionChange,
  onClose,
}: LobbySocketOptions): LobbySocket {
  const wsProtocol =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "wss:"
      : "ws:";
  const wsHost =
    typeof window !== "undefined" ? window.location.hostname : "localhost";
  const wsPort =
    process.env.NEXT_PUBLIC_WS_PORT || process.env.WS_PORT || "5002";
  const baseUrl =
    process.env.NEXT_PUBLIC_WS_URL || `${wsProtocol}//${wsHost}:${wsPort}`;
  const socket = new WebSocket(
    `${baseUrl}/ws/v1/lobbies/${encodeURIComponent(lobbyId)}?secret=${encodeURIComponent(secret)}`,
  );

  socket.onopen = () => onConnectionChange("open");
  socket.onmessage = ({ data }) => {
    if (typeof data !== "string") return;
    const event = parseServerEvent(data);
    if (event) onEvent(event);
  };
  socket.onerror = () => undefined;
  socket.onclose = (event) => onClose(event);

  return {
    send(message) {
      if (socket.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    close() {
      socket.close(1000);
    },
  };
}
