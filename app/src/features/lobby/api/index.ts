"use server";

import { LOBBY_ERRORS } from "@/features/lobby/types";
import type { BotTone } from "@wizard/protocol";
import { safeApiFetch } from "@/lib/api/api";
import {
  authHeadersForLobby,
  clearClientSecretCookie,
  setClientSecretCookie,
} from "@/lib/auth/clientSecret";
import { redirect } from "next/navigation";

interface AuthLobbyPlayerResponse {
  lobbyId: string;
  playerId: number;
  secret?: string;
}

export async function createLobbyAction(
  username: string,
): Promise<{ error?: string } | void> {
  const trimmedName = username?.trim();
  if (!trimmedName) {
    return { error: LOBBY_ERRORS.EMPTY_USERNAME };
  }

  const { data, error } = await safeApiFetch<AuthLobbyPlayerResponse>(
    "/api/v1/lobbies",
    {
      method: "POST",
      body: { name: trimmedName, bot: null },
    },
  );

  if (error || !data) {
    console.error("Error creating lobby:", error);
    return { error: error || LOBBY_ERRORS.CREATE_FAILED };
  }

  if (data.secret) {
    await setClientSecretCookie(data.lobbyId, data.secret);
  }

  redirect(`/lobby/${data.lobbyId}?playerId=${data.playerId}`);
}

export async function joinLobbyAction(
  username: string,
  lobbyId: string,
): Promise<{ error?: string } | void> {
  const trimmedName = username?.trim();
  const trimmedLobbyId = lobbyId?.trim();

  if (!trimmedName) {
    return { error: LOBBY_ERRORS.EMPTY_USERNAME };
  }
  if (!trimmedLobbyId) {
    return { error: LOBBY_ERRORS.EMPTY_LOBBY_ID };
  }

  const { data, error } = await safeApiFetch<AuthLobbyPlayerResponse>(
    `/api/v1/lobbies/${trimmedLobbyId}`,
    {
      method: "POST",
      body: { name: trimmedName, bot: null },
    },
  );

  if (error || !data) {
    console.error("Error joining lobby:", error);
    return { error: error || LOBBY_ERRORS.LOBBY_NOT_FOUND };
  }

  const resolvedLobbyId = data.lobbyId || trimmedLobbyId;
  if (data.secret) {
    await setClientSecretCookie(resolvedLobbyId, data.secret);
  }

  redirect(`/lobby/${resolvedLobbyId}?playerId=${data.playerId}`);
}

export async function addBotAction(
  lobbyId: string,
  botDifficulty: "Dumb" | "Hard" | "Impossible",
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(`/api/v1/lobbies/${lobbyId}`, {
    method: "POST",
    body: { name: "", difficulty: botDifficulty },
  });

  if (error) {
    console.error("Error adding bot:", error);
    return { error: LOBBY_ERRORS.ADD_BOT_FAILED };
  }

  return { success: true };
}

export async function leaveLobbyAction(
  lobbyId: string,
  playerId: number,
  clearSecret = true,
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(`/api/v1/lobbies/${lobbyId}`, {
    method: "DELETE",
    headers: await authHeadersForLobby(lobbyId),
    body: playerId,
  });

  if (error) {
    console.error("Error leaving lobby:", error);
    return { error: LOBBY_ERRORS.LEAVE_FAILED };
  }

  if (clearSecret) {
    await clearClientSecretCookie(lobbyId);
  }

  return { success: true };
}

export async function startGameAction(
  lobbyId: string,
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(`/api/v1/lobbies/${lobbyId}/start`, {
    method: "POST",
    headers: await authHeadersForLobby(lobbyId),
  });

  if (error) {
    console.error("Error starting game:", error);
    return { error };
  }

  return { success: true };
}

export async function discardPausedGameAction(
  lobbyId: string,
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(`/api/v1/lobbies/${lobbyId}/return`, {
    method: "POST",
    headers: await authHeadersForLobby(lobbyId),
  });

  if (error) {
    console.error("Error discarding paused game:", error);
    return { error };
  }

  return { success: true };
}

export async function pauseGameAction(
  lobbyId: string,
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(`/api/v1/lobbies/${lobbyId}/pause`, {
    method: "POST",
    headers: await authHeadersForLobby(lobbyId),
  });

  if (error) {
    console.error("Error pausing game:", error);
    return { error };
  }

  return { success: true };
}

export async function updateConfigurationAction(
  lobbyId: string,
  configuration: { timer: number; maxStrikes: number },
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(
    `/api/v1/lobbies/${lobbyId}/configuration`,
    {
      method: "POST",
      headers: await authHeadersForLobby(lobbyId),
      body: configuration,
    },
  );

  if (error) {
    console.error("Error updating configuration:", error);
    return { error };
  }

  return { success: true };
}

export async function updateBotToneAction(
  lobbyId: string,
  botId: number,
  tone: BotTone,
): Promise<{ success?: boolean; error?: string }> {
  const { error } = await safeApiFetch(
    `/api/v1/lobbies/${lobbyId}/bots/${botId}/tone`,
    {
      method: "PATCH",
      headers: await authHeadersForLobby(lobbyId),
      body: { tone },
    },
  );

  if (error) {
    console.error("Error updating bot tone:", error);
    return { error };
  }

  return { success: true };
}
