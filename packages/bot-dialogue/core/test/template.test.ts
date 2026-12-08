import { describe, expect, it } from "vitest";

import { renderTemplate, validateTemplatePlaceholders } from "../src/index.ts";

describe("template rendering & placeholder validation", () => {
  it("interpolates snake_case placeholders safely", () => {
    const rendered = renderTemplate(
      "{bot_name}: bel {target_card_rank} {target}, ma comanda il Mago!",
      {
        bot_name: "Bot-1",
        target: "Alex",
        target_card_rank: 13,
      },
    );
    expect(rendered).toBe("Bot-1: bel 13 Alex, ma comanda il Mago!");
  });

  it("throws on undeclared placeholders", () => {
    const allowed = new Set(["bot_name", "actor", "bid"]);
    expect(() =>
      validateTemplatePlaceholders("{bot_name} guarda {actor}", allowed),
    ).not.toThrow();
    expect(() =>
      validateTemplatePlaceholders("{bot_name} {secret_hand}", allowed),
    ).toThrow(/secret_hand/);
  });
});
