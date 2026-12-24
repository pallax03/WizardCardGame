import { describe, expect, it } from "vitest";

import { evaluateAdminAuth, tokensMatch } from "./auth";

describe("dialogue-studio auth", () => {
  it("allows local dev without a token, but fails closed in production", () => {
    expect(
      evaluateAdminAuth({
        configuredToken: undefined,
        cookieToken: undefined,
        nodeEnv: "development",
      }),
    ).toBe("authorized");

    expect(
      evaluateAdminAuth({
        configuredToken: undefined,
        cookieToken: undefined,
        nodeEnv: "production",
      }),
    ).toBe("unconfigured");
  });

  it("enforces matching cookie token whenever DIALOGUE_ADMIN_TOKEN is configured", () => {
    expect(
      evaluateAdminAuth({
        configuredToken: "secret-123",
        cookieToken: undefined,
        nodeEnv: "development",
      }),
    ).toBe("unauthorized");

    expect(
      evaluateAdminAuth({
        configuredToken: "secret-123",
        cookieToken: "wrong",
        nodeEnv: "production",
      }),
    ).toBe("unauthorized");

    expect(
      evaluateAdminAuth({
        configuredToken: "secret-123",
        cookieToken: "secret-123",
        nodeEnv: "production",
      }),
    ).toBe("authorized");
  });

  it("compares tokens safely regardless of length", () => {
    expect(tokensMatch("abc", "abc")).toBe(true);
    expect(tokensMatch("abc", "abcd")).toBe(false);
    expect(tokensMatch("abc", "xyz")).toBe(false);
  });
});
