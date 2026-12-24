import { t } from "@/ui/i18n/core";

export type StudioError =
  | { code: "UNKNOWN_SCENARIO"; scenarioId: string }
  | { code: "INVALID_TONE"; tone: string }
  | { code: "INVALID_DELIVERY"; delivery: string }
  | { code: "INVALID_INTENSITY" }
  | { code: "INVALID_LANG"; lang: string }
  | { code: "EMPTY_TEMPLATE"; lang: "IT" | "EN" }
  | { code: "UNEXPECTED_CLOSING_BRACE"; lang: "IT" | "EN" }
  | { code: "UNCLOSED_BRACE"; lang: "IT" | "EN" }
  | { code: "INVALID_PLACEHOLDER"; lang: "IT" | "EN"; token: string }
  | {
      code: "SHARED_POOL_FORBIDDEN_TOKEN";
      lang: "IT" | "EN";
      poolId: string;
      token: string;
    }
  | {
      code: "UNKNOWN_PLACEHOLDER";
      lang: "IT" | "EN";
      token: string;
      scenarioId: string;
    }
  | { code: "AUTH_UNCONFIGURED" }
  | { code: "AUTH_UNAUTHORIZED" }
  | { code: "AUTH_INVALID_TOKEN" }
  | { code: "SERVER_ERROR"; detail?: string };

/** Maps structured domain/server error codes to localized UI copy. */
export function formatStudioError(error: StudioError): string {
  const e = t("dialogueStudio").errors;
  switch (error.code) {
    case "UNKNOWN_SCENARIO":
      return e.UNKNOWN_SCENARIO(error.scenarioId);
    case "INVALID_TONE":
      return e.INVALID_TONE(error.tone);
    case "INVALID_DELIVERY":
      return e.INVALID_DELIVERY(error.delivery);
    case "INVALID_INTENSITY":
      return e.INVALID_INTENSITY;
    case "INVALID_LANG":
      return e.INVALID_LANG(error.lang);
    case "EMPTY_TEMPLATE":
      return e.EMPTY_TEMPLATE(error.lang);
    case "UNEXPECTED_CLOSING_BRACE":
      return e.UNEXPECTED_CLOSING_BRACE(error.lang);
    case "UNCLOSED_BRACE":
      return e.UNCLOSED_BRACE(error.lang);
    case "INVALID_PLACEHOLDER":
      return e.INVALID_PLACEHOLDER(error.lang, error.token);
    case "SHARED_POOL_FORBIDDEN_TOKEN":
      return e.SHARED_POOL_FORBIDDEN_TOKEN(
        error.lang,
        error.poolId,
        error.token,
      );
    case "UNKNOWN_PLACEHOLDER":
      return e.UNKNOWN_PLACEHOLDER(error.lang, error.token, error.scenarioId);
    case "AUTH_UNCONFIGURED":
      return e.AUTH_UNCONFIGURED;
    case "AUTH_UNAUTHORIZED":
      return e.AUTH_UNAUTHORIZED;
    case "AUTH_INVALID_TOKEN":
      return e.AUTH_INVALID_TOKEN;
    case "SERVER_ERROR":
      return error.detail
        ? `${e.SERVER_ERROR}: ${error.detail}`
        : e.SERVER_ERROR;
  }
}
