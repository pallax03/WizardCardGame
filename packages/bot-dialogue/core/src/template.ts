import type { BotDialogueParams } from "@wizard/protocol";

const PLACEHOLDER_REGEX = /\{([a-z][a-z0-9_]*)\}/g;

/** Extracts unique `{snake_case}` placeholder keys from a localized template. */
export function extractTemplatePlaceholders(template: string): string[] {
  const keys = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
    keys.add(match[1]);
  }
  return Array.from(keys);
}

/** Rejects templates referencing undeclared keys so typos or secret fields fail fast. */
export function validateTemplatePlaceholders(
  template: string,
  allowedKeys: ReadonlySet<string>,
): void {
  const undeclared = extractTemplatePlaceholders(template).filter(
    (key) => !allowedKeys.has(key),
  );
  if (undeclared.length > 0) {
    throw new Error(
      `Undeclared template placeholders: ${undeclared.join(", ")}`,
    );
  }
}

/** Pure `{snake_case}` interpolation shared between domain validation and client rendering. */
export function renderTemplate(
  template: string,
  params: BotDialogueParams,
): string {
  return template.replace(PLACEHOLDER_REGEX, (full, key: string) =>
    key in params ? String(params[key]) : full,
  );
}
