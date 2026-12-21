import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "./sanitizeSvg";

describe("sanitizeSvg (H15)", () => {
  it("preserves safe vector SVG paths while stripping root width/height", () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M1 1h22v22H1z" fill="currentColor"/></svg>';
    const output = sanitizeSvg(input);
    expect(output).toContain("<svg");
    expect(output).toContain('viewBox="0 0 24 24"');
    expect(output).toContain("<path");
    expect(output).not.toContain('width="24"');
    expect(output).not.toContain('height="24"');
  });

  it("strips script, foreignObject, inline event handlers, and unsafe URIs", () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><foreignObject><body>bad</body></foreignObject><path d="M0 0" onclick="alert(3)" fill="javascript:alert(4)"/></svg>';
    const output = sanitizeSvg(input);
    expect(output).not.toContain("script");
    expect(output).not.toContain("foreignObject");
    expect(output).not.toContain("onload");
    expect(output).not.toContain("onclick");
    expect(output).not.toContain("javascript:");
  });

  it("returns empty string on malformed XML or non-svg root", () => {
    expect(sanitizeSvg("<svg><unclosed>")).toBe("");
    expect(sanitizeSvg("<div>not svg</div>")).toBe("");
  });
});
