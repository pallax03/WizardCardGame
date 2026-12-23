import { describe, expect, it } from "vitest";

import { renderTemplate } from "../src/index.ts";

describe("template rendering", () => {
  it("interpolates snake_case placeholders and leaves unknown keys intact", () => {
    const rendered = renderTemplate(
      "{bot_name}: bel {target_card_rank} {target}, {unknown_key}!",
      {
        bot_name: "Bot-1",
        target: "Alex",
        target_card_rank: 13,
      },
    );
    expect(rendered).toBe("Bot-1: bel 13 Alex, {unknown_key}!");
  });
});
