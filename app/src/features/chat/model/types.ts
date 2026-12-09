import type { BotMessage, ChatMessage, SystemEvent } from "@wizard/protocol";

export type ChatChannel =
  | { readonly type: "lobby" }
  | { readonly type: "private"; readonly peerId: number };

export type ChatFeedItem = ChatMessage | BotMessage | SystemEvent;

export type ChatSender = (text: string, destinationId?: number) => void;

export interface ChatContext {
  readonly myPlayerId: number;
  readonly botIds?: ReadonlySet<number>;
}

export interface ChatState {
  readonly isOpen: boolean;
  readonly activeChannel: ChatChannel;
  readonly items: readonly ChatFeedItem[];
  readonly unreadLobby: number;
  readonly unreadPrivate: Readonly<Record<number, number>>;
}

export interface ChatActions {
  receiveItem: (item: ChatFeedItem, ctx: ChatContext) => void;
  openLobbyChat: () => void;
  openPrivateChat: (peerId: number) => void;
  closeChat: () => void;
  reset: () => void;
}

export type ChatStore = ChatState & ChatActions;
