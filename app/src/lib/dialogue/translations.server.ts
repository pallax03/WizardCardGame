import { createClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";

export type SupportedDialogueLang = "it" | "en";

const CACHE_REVALIDATE_SECONDS = 300;
export const DIALOGUE_TRANSLATIONS_CACHE_TAG = "bot-dialogue-translations";

async function fetchTranslationsFromSupabase(
  url: string,
  secretKey: string,
  lang: SupportedDialogueLang,
): Promise<Record<string, string>> {
  const supabase = createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase
    .schema("bot_dialogue")
    .from("line_translations")
    .select("line_id, template")
    .eq("lang", lang);

  if (error) {
    throw new Error(error.message);
  }

  const map: Record<string, string> = {};
  for (const row of data ?? []) {
    map[row.line_id] = row.template;
  }
  return map;
}

const getCachedTranslations = unstable_cache(
  fetchTranslationsFromSupabase,
  [DIALOGUE_TRANSLATIONS_CACHE_TAG],
  {
    revalidate: CACHE_REVALIDATE_SECONDS,
    tags: [DIALOGUE_TRANSLATIONS_CACHE_TAG],
  },
);

/**
 * Loads localized bot dialogue templates server-side via Supabase with 5-minute Next.js Data Cache.
 */
export async function getDialogueTranslations(
  lang: SupportedDialogueLang,
): Promise<Record<string, string>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    return {};
  }

  try {
    if (process.env.NODE_ENV === "development") {
      return await fetchTranslationsFromSupabase(url, secretKey, lang);
    }
    return await getCachedTranslations(url, secretKey, lang);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[dialogue-translations] Failed to load from Supabase (${message}); returning empty map.`,
    );
    return {};
  }
}
