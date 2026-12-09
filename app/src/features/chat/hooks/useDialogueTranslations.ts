"use client";

import { useEffect, useState } from "react";
import { getLang } from "@/ui/i18n/core";

const translationCache = new Map<string, Record<string, string>>();
const pendingRequests = new Map<string, Promise<Record<string, string>>>();

async function fetchTranslations(
  lang: string,
): Promise<Record<string, string>> {
  const cached = translationCache.get(lang);
  if (cached) return cached;

  const inflight = pendingRequests.get(lang);
  if (inflight) return inflight;

  const request = fetch(
    `/api/dialogue/translations?lang=${encodeURIComponent(lang)}`,
  )
    .then(async (res) => {
      if (!res.ok) return {};
      const payload = (await res.json()) as {
        translations?: Record<string, string>;
      };
      const map = payload.translations ?? {};
      translationCache.set(lang, map);
      return map;
    })
    .catch(() => ({}))
    .finally(() => {
      pendingRequests.delete(lang);
    });

  pendingRequests.set(lang, request);
  return request;
}

export function useDialogueTranslations(): Record<string, string> {
  const lang = getLang();
  const [translations, setTranslations] = useState<Record<string, string>>(
    () => translationCache.get(lang) ?? {},
  );

  useEffect(() => {
    let cancelled = false;
    void fetchTranslations(lang).then((map) => {
      if (!cancelled) setTranslations(map);
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);

  return translations;
}
