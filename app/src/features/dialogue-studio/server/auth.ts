import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import type { AdminAuthStatus } from "../model/types";

export const ADMIN_COOKIE_NAME = "wizard_dialogue_studio";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

export function tokensMatch(expected: string, candidate: string): boolean {
  return timingSafeEqual(digest(expected), digest(candidate));
}

export function evaluateAdminAuth(opts: {
  configuredToken: string | undefined;
  cookieToken: string | undefined;
  nodeEnv: string | undefined;
}): AdminAuthStatus {
  const configured = opts.configuredToken?.trim();
  if (!configured) {
    return opts.nodeEnv === "development" ? "authorized" : "unconfigured";
  }
  if (!opts.cookieToken) return "unauthorized";
  return tokensMatch(configured, opts.cookieToken)
    ? "authorized"
    : "unauthorized";
}

export function isTokenAuthEnabled(): boolean {
  return Boolean(process.env.DIALOGUE_ADMIN_TOKEN?.trim());
}

export async function getAdminAuthStatus(): Promise<AdminAuthStatus> {
  const cookieStore = await cookies();
  return evaluateAdminAuth({
    configuredToken: process.env.DIALOGUE_ADMIN_TOKEN,
    cookieToken: cookieStore.get(ADMIN_COOKIE_NAME)?.value,
    nodeEnv: process.env.NODE_ENV,
  });
}

export async function setAdminSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/studio",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete({
    name: ADMIN_COOKIE_NAME,
    path: "/studio",
  });
}
