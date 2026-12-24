"use client";

import type { ActiveTone } from "@wizard/bot-dialogue";
import { useState, useTransition } from "react";

import type { StudioError } from "../model/errors";
import type { AdminDialogueLine, DialogueLineInput } from "../model/types";
import {
  deleteLineAction,
  moveLineAction,
  saveLineAction,
  toggleLineActiveAction,
} from "../server/actions";

/** Owns optimistic dialogue line CRUD and server-action error state. */
export function useDialogueMutations(initialLines: AdminDialogueLine[]) {
  const [lines, setLines] = useState<AdminDialogueLine[]>(initialLines);
  const [busyLineId, setBusyLineId] = useState<string | null>(null);
  const [error, setError] = useState<StudioError | null>(null);
  const [, startTransition] = useTransition();

  const saveLine = async (
    input: DialogueLineInput,
  ): Promise<StudioError | null> => {
    setError(null);
    const res = await saveLineAction(input);
    if (!res.ok) return res.error;
    setLines((prev) =>
      prev.some((l) => l.id === res.data.id)
        ? prev.map((l) => (l.id === res.data.id ? res.data : l))
        : [...prev, res.data],
    );
    return null;
  };

  const moveLine = async (
    lineId: string,
    targetScenarioId: string,
    targetIntensity: 1 | 2 | 3,
    targetTone?: ActiveTone,
  ): Promise<StudioError | null> => {
    setError(null);
    setBusyLineId(lineId);
    const res = await moveLineAction(
      lineId,
      targetScenarioId,
      targetIntensity,
      targetTone,
    );
    setBusyLineId(null);
    if (!res.ok) {
      setError(res.error);
      return res.error;
    }
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? {
              ...l,
              scenarioId: targetScenarioId,
              intensity: targetIntensity,
              ...(targetTone ? { tone: targetTone } : {}),
              updatedAt: res.data.updatedAt,
            }
          : l,
      ),
    );
    return null;
  };

  const toggleActive = (line: AdminDialogueLine) => {
    setError(null);
    setBusyLineId(line.id);
    startTransition(async () => {
      const res = await toggleLineActiveAction(line.id, !line.active);
      setBusyLineId(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLines((prev) =>
        prev.map((l) => (l.id === line.id ? { ...l, active: !l.active } : l)),
      );
    });
  };

  const deleteLine = (line: AdminDialogueLine) => {
    setError(null);
    setBusyLineId(line.id);
    startTransition(async () => {
      const res = await deleteLineAction(line.id);
      setBusyLineId(null);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLines((prev) => prev.filter((l) => l.id !== line.id));
    });
  };

  return {
    lines,
    busyLineId,
    error,
    clearError: () => setError(null),
    saveLine,
    moveLine,
    toggleActive,
    deleteLine,
  };
}
