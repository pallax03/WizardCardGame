import type { ChatFeedItem } from "./types";

const STORAGE_PREFIX = "wizard_chat:";

export function readStoredItems(
  lobbyId: string,
  maxItems: number,
): readonly ChatFeedItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(`${STORAGE_PREFIX}${lobbyId}`);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ChatFeedItem[]).slice(-maxItems);
  } catch {
    return [];
  }
}

export function writeStoredItems(
  lobbyId: string | null,
  items: readonly ChatFeedItem[],
): void {
  if (!lobbyId || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${STORAGE_PREFIX}${lobbyId}`,
      JSON.stringify(items),
    );
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}
