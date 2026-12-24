import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

import type { AdminDialogueLine, DialogueLineInput } from "../model/types";

type LineRow = {
  id: string;
  scenario_id: string;
  tone: "Friendly" | "Toxic";
  intensity: 1 | 2 | 3;
  delivery: "public" | "dm";
  active: boolean;
  updated_at: string | null;
};

type TranslationRow = {
  line_id: string;
  lang: string;
  template: string;
};

function getDialogueDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.");
  }
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).schema("bot_dialogue");
}

function groupTranslations(
  rows: readonly TranslationRow[],
): Map<string, { it: string; en: string }> {
  const byLine = new Map<string, { it: string; en: string }>();
  for (const row of rows) {
    const entry = byLine.get(row.line_id) ?? { it: "", en: "" };
    if (row.lang === "it") entry.it = row.template;
    if (row.lang === "en") entry.en = row.template;
    byLine.set(row.line_id, entry);
  }
  return byLine;
}

/**
 * Isolated admin repository with read/write access to `bot_dialogue` (`NFR-01`).
 */
export async function listDialogueLines(): Promise<AdminDialogueLine[]> {
  const db = getDialogueDb();
  const [linesRes, transRes] = await Promise.all([
    db
      .from("lines")
      .select("id, scenario_id, tone, intensity, delivery, active, updated_at")
      .order("scenario_id")
      .order("tone")
      .order("intensity")
      .order("id"),
    db.from("line_translations").select("line_id, lang, template"),
  ]);

  if (linesRes.error) throw new Error(linesRes.error.message);
  if (transRes.error) throw new Error(transRes.error.message);

  const byLine = groupTranslations((transRes.data ?? []) as TranslationRow[]);
  return ((linesRes.data ?? []) as LineRow[]).map((row) => {
    const trans = byLine.get(row.id) ?? { it: "", en: "" };
    return {
      id: row.id,
      scenarioId: row.scenario_id,
      tone: row.tone,
      intensity: row.intensity,
      delivery: row.delivery,
      active: row.active,
      it: trans.it,
      en: trans.en,
      updatedAt: row.updated_at,
    };
  });
}

export async function getDialogueLineTranslations(
  id: string,
): Promise<{ it: string; en: string }> {
  const { data, error } = await getDialogueDb()
    .from("line_translations")
    .select("line_id, lang, template")
    .eq("line_id", id);
  if (error) throw new Error(error.message);
  return (
    groupTranslations((data ?? []) as TranslationRow[]).get(id) ?? {
      it: "",
      en: "",
    }
  );
}

export async function saveDialogueLine(
  input: DialogueLineInput,
): Promise<AdminDialogueLine> {
  const db = getDialogueDb();
  const isNew = !input.id;
  const id = input.id ?? randomUUID();
  const updatedAt = new Date().toISOString();
  const trimmedText = input.text.trim();
  const payload = {
    scenario_id: input.scenarioId,
    tone: input.tone,
    intensity: input.intensity,
    delivery: input.delivery,
    active: input.active,
    updated_at: updatedAt,
  };

  const lineRes = isNew
    ? await db.from("lines").insert({ id, ...payload })
    : await db.from("lines").update(payload).eq("id", id);
  if (lineRes.error) throw new Error(lineRes.error.message);

  const transRes = await db
    .from("line_translations")
    .upsert([{ line_id: id, lang: input.lang, template: trimmedText }], {
      onConflict: "line_id,lang",
    });

  if (transRes.error) {
    if (isNew) await db.from("lines").delete().eq("id", id);
    throw new Error(transRes.error.message);
  }

  const translations = isNew
    ? {
        it: input.lang === "it" ? trimmedText : "",
        en: input.lang === "en" ? trimmedText : "",
      }
    : await getDialogueLineTranslations(id);

  return {
    id,
    scenarioId: input.scenarioId,
    tone: input.tone,
    intensity: input.intensity,
    delivery: input.delivery,
    active: input.active,
    ...translations,
    updatedAt,
  };
}

export async function toggleDialogueLineActive(
  id: string,
  active: boolean,
): Promise<void> {
  const { error } = await getDialogueDb()
    .from("lines")
    .update({ active, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function moveDialogueLine(
  id: string,
  scenarioId: string,
  intensity: 1 | 2 | 3,
  tone?: "Friendly" | "Toxic",
): Promise<string> {
  const updatedAt = new Date().toISOString();
  const payload = {
    scenario_id: scenarioId,
    intensity,
    ...(tone ? { tone } : {}),
    updated_at: updatedAt,
  };
  const { error } = await getDialogueDb()
    .from("lines")
    .update(payload)
    .eq("id", id);
  if (error) throw new Error(error.message);
  return updatedAt;
}

export async function deleteDialogueLine(id: string): Promise<void> {
  const db = getDialogueDb();
  const transRes = await db
    .from("line_translations")
    .delete()
    .eq("line_id", id);
  if (transRes.error) throw new Error(transRes.error.message);

  const lineRes = await db.from("lines").delete().eq("id", id);
  if (lineRes.error) throw new Error(lineRes.error.message);
}
