import type { BotMessage, ChatMessage, SystemEvent } from "@wizard/protocol";

export type ChatChannel =
  | { readonly type: "lobby" }
  | { readonly type: "private"; readonly peerId: number };

export type ChatFeedItem = ChatMessage | BotMessage | SystemEvent;

export interface ChatToast {
  readonly id: string;
  readonly item: ChatMessage | BotMessage;
  readonly createdAt: number;
}

export type ChatSender = (text: string, destinationId?: number) => void;

export interface ChatContext {
  readonly myPlayerId: number;
  readonly botIds?: ReadonlySet<number>;
}

export interface ChatState {
  readonly lobbyId: string | null;
  readonly isOpen: boolean;
  readonly activeChannel: ChatChannel;
  readonly items: readonly ChatFeedItem[];
  readonly toasts: readonly ChatToast[];
  readonly unreadLobby: number;
  readonly unreadPrivate: Readonly<Record<number, number>>;
  readonly focusInputNonce: number;
  readonly badgePulseNonce: number;
}

export interface ChatActions {
  hydrate: (lobbyId: string) => void;
  receiveItem: (item: ChatFeedItem, ctx: ChatContext) => void;
  openLobbyChat: (opts?: { focusInput?: boolean }) => void;
  openPrivateChat: (peerId: number, opts?: { focusInput?: boolean }) => void;
  closeChat: () => void;
  dismissToast: (id: string) => void;
  expireToast: (id: string) => void;
  clearToasts: () => void;
  reset: () => void;
}

export type ChatStore = ChatState & ChatActions;
