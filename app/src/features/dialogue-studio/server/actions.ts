"use server";

import { revalidatePath, revalidateTag } from "next/cache";

import { DIALOGUE_TRANSLATIONS_CACHE_TAG } from "@/lib/dialogue/translations.server";
import type { StudioError } from "../model/errors";
import type {
  ActionResult,
  AdminDialogueLine,
  DialogueLineInput,
} from "../model/types";
import { validateLineInput, validateLineMove } from "../model/validation";
import {
  clearAdminSessionCookie,
  getAdminAuthStatus,
  setAdminSessionCookie,
  tokensMatch,
} from "./auth";
import {
  deleteDialogueLine,
  getDialogueLineTranslations,
  moveDialogueLine,
  saveDialogueLine,
  toggleDialogueLineActive,
} from "./repository";

const STUDIO_PATH = "/studio";

function revalidateDialogue(): void {
  revalidateTag(DIALOGUE_TRANSLATIONS_CACHE_TAG, "max");
  revalidatePath(STUDIO_PATH);
}

async function ensureAuthorized(): Promise<StudioError | null> {
  const status = await getAdminAuthStatus();
  if (status === "unconfigured") return { code: "AUTH_UNCONFIGURED" };
  if (status !== "authorized") return { code: "AUTH_UNAUTHORIZED" };
  return null;
}

function serverError(err: unknown): StudioError {
  return {
    code: "SERVER_ERROR",
    detail: err instanceof Error ? err.message : String(err),
  };
}

export async function loginAdminAction(
  token: string,
): Promise<ActionResult<null>> {
  const configured = process.env.DIALOGUE_ADMIN_TOKEN?.trim();
  if (!configured) {
    if (process.env.NODE_ENV === "development") {
      return { ok: true, data: null };
    }
    return { ok: false, error: { code: "AUTH_UNCONFIGURED" } };
  }
  if (!token || !tokensMatch(configured, token.trim())) {
    return { ok: false, error: { code: "AUTH_INVALID_TOKEN" } };
  }
  await setAdminSessionCookie(configured);
  revalidatePath(STUDIO_PATH);
  return { ok: true, data: null };
}

export async function logoutAdminAction(): Promise<void> {
  await clearAdminSessionCookie();
  revalidatePath(STUDIO_PATH);
}

export async function saveLineAction(
  input: DialogueLineInput,
): Promise<ActionResult<AdminDialogueLine>> {
  const authError = await ensureAuthorized();
  if (authError) return { ok: false, error: authError };

  const validationErrors = validateLineInput(input);
  if (validationErrors.length > 0) {
    return { ok: false, error: validationErrors[0]! };
  }

  try {
    const saved = await saveDialogueLine(input);
    revalidateDialogue();
    return { ok: true, data: saved };
  } catch (err) {
    return { ok: false, error: serverError(err) };
  }
}

export async function toggleLineActiveAction(
  id: string,
  active: boolean,
): Promise<ActionResult<null>> {
  const authError = await ensureAuthorized();
  if (authError) return { ok: false, error: authError };

  try {
    await toggleDialogueLineActive(id, active);
    revalidateDialogue();
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: serverError(err) };
  }
}

export async function moveLineAction(
  id: string,
  targetScenarioId: string,
  targetIntensity: 1 | 2 | 3,
  targetTone?: "Friendly" | "Toxic",
): Promise<ActionResult<{ updatedAt: string }>> {
  const authError = await ensureAuthorized();
  if (authError) return { ok: false, error: authError };

  try {
    const translations = await getDialogueLineTranslations(id);
    const errors = validateLineMove(
      translations,
      targetScenarioId,
      targetIntensity,
      targetTone,
    );
    if (errors.length > 0) {
      return { ok: false, error: errors[0]! };
    }
    const updatedAt = await moveDialogueLine(
      id,
      targetScenarioId,
      targetIntensity,
      targetTone,
    );
    revalidateDialogue();
    return { ok: true, data: { updatedAt } };
  } catch (err) {
    return { ok: false, error: serverError(err) };
  }
}

export async function deleteLineAction(
  id: string,
): Promise<ActionResult<null>> {
  const authError = await ensureAuthorized();
  if (authError) return { ok: false, error: authError };

  try {
    await deleteDialogueLine(id);
    revalidateDialogue();
    return { ok: true, data: null };
  } catch (err) {
    return { ok: false, error: serverError(err) };
  }
}
