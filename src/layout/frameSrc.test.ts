import { describe, expect, it } from "vitest";
import { resolveSafeFrameSrc } from "./frameSrc";

describe("resolveSafeFrameSrc (H17)", () => {
  const origin = "https://admin.example.com";

  it("allows https, http, and same-origin relative URLs", () => {
    expect(resolveSafeFrameSrc("https://docs.example.com/a?x=1", origin)).toBe(
      "https://docs.example.com/a?x=1"
    );
    expect(resolveSafeFrameSrc("/internal/page", origin)).toBe(
      "https://admin.example.com/internal/page"
    );
  });

  it("blocks javascript:, data:, vbscript:, and control-character URLs", () => {
    expect(resolveSafeFrameSrc("javascript:alert(1)", origin)).toBe("");
    expect(resolveSafeFrameSrc("  JAVASCRIPT:alert(1)", origin)).toBe("");
    expect(
      resolveSafeFrameSrc("data:text/html,<script>alert(1)</script>", origin)
    ).toBe("");
    expect(
      resolveSafeFrameSrc("https://docs.example.com/\r\nfoo", origin)
    ).toBe("");
    expect(resolveSafeFrameSrc("", origin)).toBe("");
    expect(resolveSafeFrameSrc(undefined, origin)).toBe("");
  });
});
