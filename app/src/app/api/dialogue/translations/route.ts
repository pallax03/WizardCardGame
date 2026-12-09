import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";

type SupportedLang = "it" | "en";
type TranslationMap = Record<string, string>;
type TranslationsBundle = Record<SupportedLang, TranslationMap>;

const CACHE_TTL_MS = 5 * 60 * 1000;
const EMPTY_TRANSLATIONS: TranslationsBundle = { it: {}, en: {} };

let cache: {
  data: TranslationsBundle;
  expiresAt: number;
} | null = null;

async function loadTranslations(): Promise<TranslationsBundle> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.data;
  }

  let data = EMPTY_TRANSLATIONS;
  const customPath = process.env.DIALOGUE_TRANSLATIONS_PATH;
  if (customPath) {
    try {
      const raw = await readFile(customPath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<TranslationsBundle>;
      data = {
        it: parsed.it ?? {},
        en: parsed.en ?? {},
      };
    } catch {
      // Return empty map if custom translations file is missing or invalid.
    }
  }

  cache = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}

export async function GET(request: NextRequest) {
  const rawLang = request.nextUrl.searchParams.get("lang");
  const lang: SupportedLang = rawLang === "en" ? "en" : "it";
  const bundle = await loadTranslations();
  return NextResponse.json({
    lang,
    translations: bundle[lang],
  });
}
