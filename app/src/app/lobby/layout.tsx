import { cookies } from "next/headers";
import { Suspense } from "react";

import { ChatBubbleOverlay } from "@/features/chat/components/ChatBubbleOverlay";
import { ChatSheet } from "@/features/chat/components/ChatSheet";
import { LobbySessionProvider } from "@/features/lobby-session";
import { getDialogueTranslations } from "@/lib/dialogue/translations.server";
import { Skeleton } from "@/ui/components/skeleton";

async function ChatSheetLoader() {
  const cookieStore = await cookies();
  const lang = cookieStore.get("wizard_lang")?.value === "en" ? "en" : "it";
  const translations = await getDialogueTranslations(lang);
  return (
    <>
      <ChatBubbleOverlay translations={translations} />
      <ChatSheet translations={translations} />
    </>
  );
}

export default function LobbyLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <LobbySessionProvider>
      <div>
        <div>{children}</div>
        <Suspense
          fallback={
            <Skeleton className="fixed bottom-6 right-6 h-14 w-14 rounded-full shadow-lg bg-zinc-800 z-50" />
          }
        >
          <ChatSheetLoader />
        </Suspense>
      </div>
    </LobbySessionProvider>
  );
}
