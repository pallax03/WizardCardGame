import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { cookies } from "next/headers";

import { DialogueStudioClient } from "@/features/dialogue-studio/components/DialogueStudioClient";
import type {
  AdminDialogueLine,
  DbTarget,
} from "@/features/dialogue-studio/model/types";
import {
  getAdminAuthStatus,
  isTokenAuthEnabled,
} from "@/features/dialogue-studio/server/auth";
import { listDialogueLines } from "@/features/dialogue-studio/server/repository";
import type { SupportedDialogueLang } from "@/lib/dialogue/translations.server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bot Dialogue Studio",
  robots: { index: false, follow: false },
};

function detectDbTarget(url: string): DbTarget {
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)
    ? "local"
    : "remote";
}

function detectProjectRef(url: string): string | null {
  const fromUrl = url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co(?:\/|$)/i);
  if (fromUrl?.[1]) return fromUrl[1];

  const candidates = [
    path.resolve(process.cwd(), "..", "supabase", ".temp", "project-ref"),
    path.resolve(process.cwd(), "supabase", ".temp", "project-ref"),
  ];
  for (const file of candidates) {
    try {
      if (existsSync(file)) {
        const ref = readFileSync(file, "utf8").trim();
        if (/^[a-z0-9]+$/i.test(ref)) return ref;
      }
    } catch {
      // Ignore missing or unreadable local temp metadata.
    }
  }
  return null;
}

export default async function DialogueStudioPage() {
  const cookieStore = await cookies();
  const lang: SupportedDialogueLang =
    cookieStore.get("wizard_lang")?.value === "en" ? "en" : "it";

  const authStatus = await getAdminAuthStatus();
  const tokenConfigured = isTokenAuthEnabled();
  const dbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const dbTarget = detectDbTarget(dbUrl);
  const projectRef = detectProjectRef(dbUrl);

  let initialLines: AdminDialogueLine[] = [];
  let loadError: string | null = null;
  try {
    initialLines = await listDialogueLines();
  } catch (err) {
    loadError = err instanceof Error ? err.message : String(err);
  }

  if (loadError) {
    return (
      <main className="app-page flex min-h-screen items-center justify-center px-4">
        <div className="surface-card w-full max-w-lg rounded-3xl border border-destructive/40 p-6 text-sm text-destructive">
          <p className="font-semibold">Failed to load dialogue catalog</p>
          <p className="mt-1 text-xs">{loadError}</p>
        </div>
      </main>
    );
  }

  return (
    <DialogueStudioClient
      initialLines={initialLines}
      authStatus={authStatus}
      tokenConfigured={tokenConfigured}
      dbTarget={dbTarget}
      dbUrl={dbUrl}
      projectRef={projectRef}
      lang={lang}
    />
  );
}
