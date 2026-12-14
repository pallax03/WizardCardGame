import { useSyncExternalStore } from "react";

let mobileBubbleSlot: HTMLElement | null = null;
const slotListeners = new Set<() => void>();

export function setMobileBubbleSlot(el: HTMLElement | null): void {
  if (mobileBubbleSlot === el) return;
  mobileBubbleSlot = el;
  slotListeners.forEach((listener) => listener());
}

function subscribeMobileSlot(listener: () => void): () => void {
  slotListeners.add(listener);
  return () => slotListeners.delete(listener);
}

function getMobileSlotSnapshot(): HTMLElement | null {
  return mobileBubbleSlot;
}

export function useMobileBubbleSlot(): HTMLElement | null {
  return useSyncExternalStore(
    subscribeMobileSlot,
    getMobileSlotSnapshot,
    () => null,
  );
}
