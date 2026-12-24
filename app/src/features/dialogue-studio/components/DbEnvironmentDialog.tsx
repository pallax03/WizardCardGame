"use client";

import { Database, ExternalLink, Lock, LockOpen, Shield } from "lucide-react";
import { useState, useTransition } from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/dialog";
import { Input } from "@/ui/components/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/ui/components/tabs";
import { t } from "@/ui/i18n/core";
import { formatStudioError, type StudioError } from "../model/errors";
import type { AdminAuthStatus, DbTarget } from "../model/types";
import { loginAdminAction, logoutAdminAction } from "../server/actions";

const studioI18n = t("dialogueStudio");

const LOCAL_URL_FALLBACK = "http://127.0.0.1:54321";
const LOCAL_STUDIO_URL = "http://127.0.0.1:54323";
const CLI_DOC_URL =
  "https://supabase.com/docs/guides/local-development/cli/getting-started";
const API_KEYS_DOC_URL = "https://supabase.com/docs/guides/api/api-keys";

export function DbEnvironmentDialog({
  authStatus,
  tokenConfigured,
  dbTarget,
  dbUrl,
  projectRef,
}: {
  authStatus: AdminAuthStatus;
  tokenConfigured: boolean;
  dbTarget: DbTarget;
  dbUrl: string;
  projectRef: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState("");
  const [error, setError] = useState<StudioError | null>(null);
  const [isPending, startTransition] = useTransition();

  const isProd = dbTarget === "remote";
  const envLabel = isProd ? studioI18n.dbRemote : studioI18n.dbLocal;
  const remoteUrl =
    isProd && dbUrl
      ? dbUrl
      : projectRef
        ? `https://${projectRef}.supabase.co`
        : "https://<project-ref>.supabase.co";
  const remoteKeysUrl = projectRef
    ? `https://supabase.com/dashboard/project/${projectRef}/settings/api-keys`
    : "https://supabase.com/dashboard";

  const remoteEnvSnippet = `NEXT_PUBLIC_SUPABASE_URL=${remoteUrl}\nSUPABASE_SECRET_KEY=<your-secret-key>`;

  let buttonLabel = envLabel;
  let Icon = LockOpen;
  if (authStatus === "unconfigured") {
    buttonLabel = `${envLabel} - ${studioI18n.readOnly}`;
    Icon = Shield;
  } else if (authStatus === "authorized" && tokenConfigured) {
    buttonLabel = `${envLabel} - ${studioI18n.lock}`;
  } else if (authStatus !== "authorized") {
    buttonLabel = `${envLabel} - ${studioI18n.unlock}`;
    Icon = Lock;
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className={cn(
          "h-8 rounded-full whitespace-nowrap",
          isProd
            ? "border-amber-400/45 bg-amber-500/15 text-amber-200 hover:border-amber-300/70"
            : authStatus === "authorized"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              : "border-zinc-700/80 bg-zinc-900/80 text-zinc-200 hover:border-fuchsia-400/60 hover:text-white",
        )}
      >
        <Icon className="size-3.5" />
        {buttonLabel}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950/95 sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Database
                className={cn(
                  "size-4",
                  isProd ? "text-amber-300" : "text-emerald-300",
                )}
              />
              {isProd
                ? studioI18n.envPopover.titleRemote
                : studioI18n.envPopover.titleLocal}
            </DialogTitle>
            <DialogDescription>{studioI18n.envPopover.desc}</DialogDescription>
          </DialogHeader>

          <Tabs defaultValue={dbTarget} className="w-full gap-3">
            <TabsList className="grid w-full grid-cols-2 bg-zinc-900/90">
              <TabsTrigger value="local" className="cursor-pointer text-xs">
                Local DB (Dev)
              </TabsTrigger>
              <TabsTrigger value="remote" className="cursor-pointer text-xs">
                Remote DB (Prod)
              </TabsTrigger>
            </TabsList>

            <TabsContent value="local" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs">
                <span className="truncate font-mono text-zinc-200">
                  {!isProd && dbUrl ? dbUrl : LOCAL_URL_FALLBACK}
                </span>
                {!isProd && (
                  <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                    {studioI18n.envPopover.activeBadge}
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-zinc-400">
                {studioI18n.envPopover.localAuto}
              </p>

              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-400">
                  {studioI18n.envPopover.localCmdLabel}
                </p>
                <pre className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-2 font-mono text-xs text-emerald-300">
                  supabase status
                </pre>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={LOCAL_STUDIO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-400/60 hover:text-white"
                >
                  {studioI18n.envPopover.localStudioLink}
                  <ExternalLink className="size-3" />
                </a>
                <a
                  href={CLI_DOC_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
                >
                  {studioI18n.envPopover.localCliDocLink}
                  <ExternalLink className="size-3" />
                </a>
              </div>
            </TabsContent>

            <TabsContent value="remote" className="flex flex-col gap-3">
              {isProd && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs">
                  <span className="truncate font-mono text-amber-200">
                    {remoteUrl}
                  </span>
                  <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    {studioI18n.envPopover.activeBadge}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-400">
                  {studioI18n.envPopover.remoteEnvLabel}
                </p>
                <pre className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/80 p-3 font-mono text-[11px] leading-relaxed text-amber-200/90">
                  {remoteEnvSnippet}
                </pre>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={remoteKeysUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20"
                >
                  {studioI18n.envPopover.remoteKeysLink}
                  <ExternalLink className="size-3" />
                </a>
                <a
                  href={API_KEYS_DOC_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-600 hover:text-white"
                >
                  {studioI18n.envPopover.remoteDocLink}
                  <ExternalLink className="size-3" />
                </a>
              </div>
            </TabsContent>
          </Tabs>

          {authStatus === "unauthorized" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                startTransition(async () => {
                  const res = await loginAdminAction(token);
                  if (!res.ok) {
                    setError(res.error);
                    return;
                  }
                  setOpen(false);
                  window.location.reload();
                });
              }}
              className="flex flex-col gap-2 border-t border-zinc-800 pt-3"
            >
              <p className="text-xs text-zinc-400">{studioI18n.unlockPrompt}</p>
              <Input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="DIALOGUE_ADMIN_TOKEN"
                autoComplete="current-password"
                className="h-9 rounded-xl bg-zinc-900/90 text-xs"
                required
              />
              {error && (
                <p className="text-xs text-destructive">
                  {formatStudioError(error)}
                </p>
              )}
              <Button type="submit" size="sm" disabled={isPending}>
                {isPending
                  ? studioI18n.login.checking
                  : studioI18n.login.submit}
              </Button>
            </form>
          )}

          {authStatus === "authorized" && tokenConfigured && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={() => {
                startTransition(async () => {
                  await logoutAdminAction();
                  window.location.reload();
                });
              }}
            >
              <Lock className="size-3.5" />
              {studioI18n.lock}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
