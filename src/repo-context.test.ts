import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const RULE_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "README.md",
  "README.zh-CN.md",
  "CONTRIBUTING.md"
];

function readRepoFile(relative: string): string {
  return readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

describe("repository context stays true to the code", () => {
  it("keeps CLAUDE.md as a thin pointer to AGENTS.md", () => {
    expect(readRepoFile("CLAUDE.md").trim()).toBe("@AGENTS.md");
  });

  it("only references existing repo paths in rule and doc files", () => {
    const problems: string[] = [];
    for (const relative of RULE_FILES) {
      const text = readRepoFile(relative);
      for (const match of text.matchAll(/`([^`\n]+)`/g)) {
        const token = (match[1] ?? "").trim();
        if (
          !/^(src|build|scripts|docker|locales|\.github|\.husky)\//.test(
            token
          ) ||
          token.includes("*") ||
          token.includes("<") ||
          token.includes("{") ||
          token.includes("...") ||
          token.includes("…")
        ) {
          continue;
        }
        if (!existsSync(path.join(REPO_ROOT, token))) {
          problems.push(`${relative}: ${token}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("only references existing pnpm scripts in rule and doc files", () => {
    const pkg = JSON.parse(readRepoFile("package.json")) as {
      scripts?: Record<string, string>;
    };
    const available = new Set(Object.keys(pkg.scripts ?? {}));
    const builtins = new Set([
      "install",
      "audit",
      "exec",
      "dlx",
      "add",
      "remove",
      "config",
      "outdated",
      "why",
      "store",
      "prune",
      "run",
      "list",
      "root",
      "bin",
      "pack"
    ]);
    const problems: string[] = [];
    for (const relative of RULE_FILES) {
      const text = readRepoFile(relative);
      for (const match of text.matchAll(
        /pnpm[ \t]+([A-Za-z][A-Za-z0-9:_-]*)/g
      )) {
        const name = match[1] ?? "";
        if (!builtins.has(name) && !available.has(name)) {
          problems.push(`${relative}: pnpm ${name}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("contains no stale framework, deleted directory, or old repo references in rule files", () => {
    const stalePattern =
      /\bNext\.js\b|\.\.\/ArchForge\/\.agents\/changes\/|vite-plugin-fake-server|pure-admin\/vue-pure-admin\/issues|Five-repo map|五仓地图/;
    const problems: string[] = [];
    for (const relative of RULE_FILES) {
      const text = readRepoFile(relative);
      const match = stalePattern.exec(text);
      if (match) {
        problems.push(`${relative}: matched "${match[0]}"`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("uses generated contract enums in live source code", () => {
    const enumConsumers = [
      "src/views/system/menu/utils/enums.ts",
      "src/views/system/notice/utils/hook.tsx"
    ];
    for (const consumer of enumConsumers) {
      expect(readRepoFile(consumer)).toContain("@/types/enums.generated");
    }
  });
});
