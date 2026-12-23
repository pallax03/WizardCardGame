import type { BotDialogueParams } from "@wizard/protocol";

const PLACEHOLDER_REGEX = /\{([a-z][a-z0-9_]*)\}/g;

/** Pure `{snake_case}` interpolation shared between domain logic and client rendering. */
export function renderTemplate(
  template: string,
  params: BotDialogueParams,
): string {
  return template.replace(PLACEHOLDER_REGEX, (full, key: string) =>
    key in params ? String(params[key]) : full,
  );
}
