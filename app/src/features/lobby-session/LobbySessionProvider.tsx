"use client";

import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useParams, useRouter } from "next/navigation";

import { chatStore } from "@/features/chat/store";
import { isBotPlayer } from "./presence";

import type { ChatMessage } from "@wizard/protocol";
import { getLobbyState, getLobbyWsSecret } from "./api";
import { connectLobbySocket, type LobbySocket } from "./lobbySocket";
import { findSavedLobby, removeSavedLobby, saveLobby } from "./storage";
import type {
  LobbySessionAction,
  LobbySessionState,
  ServerEvent,
} from "./types";

const initialState = (lobbyId: string): LobbySessionState => ({
  lobbyId,
  playerId: null,
  connectionState: "connecting",
  lobby: null,
  connectedPlayerIds: [],
  messages: [],
  error: null,
});

function sessionReducer(
  state: LobbySessionState,
  action: LobbySessionAction,
): LobbySessionState {
  switch (action.type) {
    case "session/reset":
      return initialState(action.lobbyId);
    case "identity/resolved":
      return { ...state, playerId: action.playerId };
    case "connection/changed": {
      const isNowOpen = action.connectionState === "open";
      let newConnectedIds = state.connectedPlayerIds;
      if (state.playerId !== null) {
        const idSet = new Set(state.connectedPlayerIds);
        if (isNowOpen) idSet.add(state.playerId);
        else idSet.delete(state.playerId);
        newConnectedIds = Array.from(idSet);
      }
      return {
        ...state,
        connectionState: action.connectionState,
        connectedPlayerIds: newConnectedIds,
      };
    }
    case "lobby/loaded": {
      const httpOnlineIds = new Set(
        action.lobby.players.filter((p) => p.isOnline).map((p) => p.id),
      );
      if (state.connectionState === "open" && state.playerId !== null) {
        httpOnlineIds.add(state.playerId);
      }
      return {
        ...state,
        lobby: action.lobby,
        connectedPlayerIds: Array.from(httpOnlineIds),
        error: null,
      };
    }
    case "event/received": {
      let connectedPlayerIds = state.connectedPlayerIds;
      if (action.event.type === "system") {
        const playerId = action.event.playerId;
        const evAction = action.event.action;
        if (evAction === "joined" || evAction === "online") {
          connectedPlayerIds = Array.from(
            new Set([...state.connectedPlayerIds, playerId]),
          );
        } else if (evAction === "left" || evAction === "offline") {
          connectedPlayerIds = state.connectedPlayerIds.filter(
            (id) => id !== playerId,
          );
        }
      }
      let updatedLobby = state.lobby;
      // Handle strikes_updated: update player strikes immediately without HTTP round-trip
      if (
        action.event.type === "system" &&
        action.event.action === "strikes_updated" &&
        state.lobby
      ) {
        const targetId = action.event.playerId;
        const newStrikes =
          action.event.strikes ??
          (action.event.fields?.strikes as number | undefined);
        if (targetId !== undefined && newStrikes !== undefined) {
          updatedLobby = {
            ...state.lobby,
            players: state.lobby.players.map((p) =>
              p.id === targetId ? { ...p, strikes: Number(newStrikes) } : p,
            ),
          };
        }
      }
      // Handle afk_replaced: mark player as replaced bot (difficulty = "Bot")
      if (
        action.event.type === "system" &&
        action.event.action === "afk_replaced" &&
        state.lobby
      ) {
        const targetId = action.event.playerId;
        if (targetId !== undefined) {
          updatedLobby = {
            ...(updatedLobby ?? state.lobby)!,
            players: (updatedLobby ?? state.lobby)!.players.map((p) =>
              p.id === targetId ? { ...p, difficulty: "Bot" } : p,
            ),
          };
        }
      }
      if (
        action.event.type === "event" &&
        (action.event.event.action === "GameStarted" ||
          action.event.event.action === "GameResumed") &&
        state.lobby
      ) {
        updatedLobby = {
          ...(updatedLobby ?? state.lobby)!,
          status: "IN_GAME",
        };
      }
      return {
        ...state,
        lobby: updatedLobby,
        messages: [...state.messages, action.event],
        connectedPlayerIds,
      };
    }
    case "chat/privateSent":
      return { ...state, messages: [...state.messages, action.message] };
    case "sync/failed":
      return { ...state, error: action.error };
  }
}

type LobbySessionContextValue = LobbySessionState & {
  sendMessage: (text: string, destinationId?: number) => boolean;
  refreshLobby: () => Promise<void>;
  reconnect: () => void;
  awaitOpen: (timeoutMs?: number) => Promise<boolean>;
};

const LobbySessionContext = createContext<LobbySessionContextValue | null>(
  null,
);

const MAX_RECONNECT_ATTEMPTS = 10;

export function LobbySessionProvider({ children }: PropsWithChildren) {
  const params = useParams();
  const router = useRouter();
  const lobbyId = params.id as string;
  const [state, dispatch] = useReducer(sessionReducer, lobbyId, initialState);
  const socketRef = useRef<LobbySocket | null>(null);
  const lobbyRequestRef = useRef<Promise<void> | null>(null);
  const lobbyRefreshQueuedRef = useRef(false);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const everConnectedRef = useRef(false);
  const connectionOpenRef = useRef(false);
  const openWaitersRef = useRef(new Set<(ok: boolean) => void>());
  const [wsAuth, setWsAuth] = useState<{
    lobbyId: string;
    secret: string;
  } | null>(null);
  const wsSecret =
    wsAuth !== null && wsAuth.lobbyId === lobbyId ? wsAuth.secret : null;

  useEffect(() => {
    // TODO(#242|#271).
    if (state.lobbyId === lobbyId) return;
    chatStore.getState().reset();
    queueMicrotask(() => dispatch({ type: "session/reset", lobbyId }));
  }, [lobbyId, state.lobbyId]);

  useEffect(() => {
    const urlPlayerId = new URLSearchParams(window.location.search).get(
      "playerId",
    );
    const saved = findSavedLobby(lobbyId);
    const candidate = urlPlayerId ?? (saved ? String(saved.playerId) : null);
    const playerId =
      candidate === null ? Number.NaN : Number.parseInt(candidate, 10);

    if (!Number.isInteger(playerId) || playerId < 0) {
      removeSavedLobby(lobbyId);
      router.replace("/");
      return;
    }

    if (urlPlayerId) {
      saveLobby(lobbyId, urlPlayerId);
      if (
        typeof window !== "undefined" &&
        !window.location.pathname.endsWith("/game")
      ) {
        router.replace(`/lobby/${lobbyId}`);
      }
    }

    queueMicrotask(() => dispatch({ type: "identity/resolved", playerId }));
  }, [lobbyId, router]);

  useEffect(() => {
    let cancelled = false;
    void getLobbyWsSecret(lobbyId).then((secret) => {
      if (cancelled) return;
      if (!secret) {
        dispatch({
          type: "sync/failed",
          error: new Error(
            "Missing lobby secret: rejoin the lobby from the home page.",
          ),
        });
        return;
      }
      setWsAuth({ lobbyId, secret });
    });
    return () => {
      cancelled = true;
    };
  }, [lobbyId]);

  const chatCtxRef = useRef<{ myPlayerId: number | null; botIds: Set<number> }>(
    {
      myPlayerId: null,
      botIds: new Set(),
    },
  );

  useEffect(() => {
    chatCtxRef.current = {
      myPlayerId: state.playerId,
      botIds: new Set(
        (state.lobby?.players ?? [])
          .filter((p) => isBotPlayer(p))
          .map((p) => p.id),
      ),
    };
  }, [state.playerId, state.lobby?.players]);

  const refreshLobby = useCallback(() => {
    if (lobbyRequestRef.current) {
      lobbyRefreshQueuedRef.current = true;
      return lobbyRequestRef.current;
    }
    const request = (async () => {
      do {
        lobbyRefreshQueuedRef.current = false;
        try {
          const lobby = await getLobbyState(lobbyId);
          dispatch({ type: "lobby/loaded", lobby });
        } catch (reason: unknown) {
          const error =
            reason instanceof Error ? reason : new Error(String(reason));
          dispatch({ type: "sync/failed", error });
        }
      } while (lobbyRefreshQueuedRef.current);
      lobbyRequestRef.current = null;
    })();
    lobbyRequestRef.current = request;
    return request;
  }, [lobbyId]);

  useEffect(() => {
    void refreshLobby();
  }, [refreshLobby]);

  const handleServerEvent = useCallback(
    (event: ServerEvent) => {
      dispatch({ type: "event/received", event });

      // TODO(#242): Replace direct chatStore push with typed event bus / observer pattern to decouple feature stores from LobbySessionProvider.
      // TODO(#205): Route bot_message events into chatStore for Bot Dialogue UI rendering.
      if (event.type === "message" || event.type === "system") {
        const { myPlayerId, botIds } = chatCtxRef.current;
        if (myPlayerId !== null) {
          chatStore.getState().receiveItem(event, { myPlayerId, botIds });
        }
      }

      if (event.type === "system") {
        void refreshLobby();
        return;
      }

      if (event.type === "event") {
        if (
          event.event.action === "GameStarted" ||
          event.event.action === "GameResumed"
        ) {
          void refreshLobby();
        }
        if (event.event.action === "GameCancelled") {
          void refreshLobby();
        }
        // Refresh lobby on TurnOf so player strikes are always current after a timeout
        if (event.event.action === "TurnOf") {
          void refreshLobby();
        }
      }
    },
    [refreshLobby],
  );

  useEffect(() => {
    if (state.lobby?.status === "IN_GAME") {
      const targetPath = `/lobby/${state.lobbyId}/game`;

      if (
        typeof window !== "undefined" &&
        window.location.pathname !== targetPath
      ) {
        router.replace(targetPath);
      }
    }
  }, [state.lobby?.status, state.lobbyId, router]);

  useEffect(() => {
    if (state.lobby?.status === "PAUSED") {
      const targetPath = `/lobby/${state.lobbyId}`;

      if (
        typeof window !== "undefined" &&
        window.location.pathname !== targetPath
      ) {
        router.replace(targetPath);
      }
    }
  }, [state.lobby?.status, state.lobbyId, router]);

  const reconnect = useCallback(() => {
    setReconnectNonce((n) => n + 1);
  }, []);

  const awaitOpen = useCallback((timeoutMs = 8000): Promise<boolean> => {
    if (connectionOpenRef.current) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      const waiter = (ok: boolean) => {
        openWaitersRef.current.delete(waiter);
        resolve(ok);
      };
      openWaitersRef.current.add(waiter);
      setTimeout(() => {
        if (openWaitersRef.current.delete(waiter)) resolve(false);
      }, timeoutMs);
    });
  }, []);

  useEffect(() => {
    if (state.playerId === null || wsSecret === null) return;

    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let reconnectAttempt = 0;

    const connect = () => {
      if (disposed) return;
      dispatch({
        type: "connection/changed",
        connectionState: reconnectAttempt === 0 ? "connecting" : "reconnecting",
      });

      socketRef.current = connectLobbySocket({
        lobbyId,
        secret: wsSecret,
        onEvent: handleServerEvent,
        onConnectionChange(connectionState) {
          dispatch({ type: "connection/changed", connectionState });
          connectionOpenRef.current = connectionState === "open";
          if (connectionState === "open") {
            reconnectAttempt = 0;
            if (everConnectedRef.current) {
              void refreshLobby();
            }
            everConnectedRef.current = true;
            openWaitersRef.current.forEach((w) => w(true));
            openWaitersRef.current.clear();
          }
        },
        onClose() {
          if (disposed) return;
          connectionOpenRef.current = false;
          reconnectAttempt += 1;
          if (reconnectAttempt > MAX_RECONNECT_ATTEMPTS) {
            dispatch({ type: "connection/changed", connectionState: "closed" });
            return;
          }
          dispatch({
            type: "connection/changed",
            connectionState: "reconnecting",
          });
          const backoff = Math.min(500 * 2 ** (reconnectAttempt - 1), 5000);
          const delay = backoff * (0.5 + Math.random() * 0.5);
          reconnectTimer = setTimeout(connect, delay);
        },
      });
    };

    connect();
    return () => {
      disposed = true;
      connectionOpenRef.current = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [
    handleServerEvent,
    lobbyId,
    reconnectNonce,
    refreshLobby,
    state.playerId,
    wsSecret,
  ]);

  const sendMessage = useCallback(
    (text: string, destinationId?: number) => {
      if (state.playerId === null) return false;
      const message: ChatMessage = {
        type: "message",
        playerId: state.playerId,
        destinationId,
        text,
        timestamp: new Date().toISOString(),
      };
      const sent = socketRef.current?.send(message) ?? false;
      if (sent && destinationId !== undefined) {
        // TODO(#242): Remove legacy state.messages / chat/privateSent once useGameBoard migrates to its own event store.
        dispatch({ type: "chat/privateSent", message });
        chatStore.getState().receiveItem(message, {
          myPlayerId: state.playerId,
          botIds: chatCtxRef.current.botIds,
        });
      }
      return sent;
    },
    [state.playerId],
  );

  const value = useMemo<LobbySessionContextValue>(
    () => ({
      ...state,
      sendMessage,
      refreshLobby,
      reconnect,
      awaitOpen,
    }),
    [awaitOpen, reconnect, refreshLobby, sendMessage, state],
  );

  return (
    <LobbySessionContext.Provider value={value}>
      {children}
    </LobbySessionContext.Provider>
  );
}

export function useLobbySession() {
  const session = useContext(LobbySessionContext);
  if (!session)
    throw new Error("useLobbySession must be used inside LobbySessionProvider");
  return session;
}
