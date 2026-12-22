import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const API_DIR = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_FILE = path.resolve(API_DIR, "../types/schema.d.ts");

function normalizeTemplatePath(raw: string): string {
  const withoutTemplateExpr = raw.replace(/\$\{[^}]+\}/g, "{}");
  const withoutQuery =
    withoutTemplateExpr.split("?", 1)[0] ?? withoutTemplateExpr;
  return withoutQuery.startsWith("/api/")
    ? withoutQuery.slice(4)
    : withoutQuery;
}

function loadContractPaths(): Set<string> {
  const schema = readFileSync(SCHEMA_FILE, "utf8");
  const pathsBlockMatch = /export interface paths \{([\s\S]*?)\n\}/.exec(
    schema
  );
  if (!pathsBlockMatch) {
    throw new Error("Could not locate `export interface paths` in schema.d.ts");
  }
  const normalized = new Set<string>();
  const pathKeyRe = /^ {4}"(\/[^"]+)": \{/gm;
  for (const match of pathsBlockMatch[1].matchAll(pathKeyRe)) {
    const template = (match[1] ?? "").replace(/\{[^}]+\}/g, "{}");
    normalized.add(template);
  }
  return normalized;
}

function extractApiEndpoints(source: string): string[] {
  const endpoints: string[] = [];
  // Matches http.request<...>("method", "/path" | `/path`) and http.get/post/put/delete/patch("/path")
  const httpRequestRe =
    /http\.request(?:<[\s\S]*?>)?\(\s*["'](?:get|post|put|delete|patch)["']\s*,\s*["'`]([^"'`]+)["'`]/g;
  for (const match of source.matchAll(httpRequestRe)) {
    if (match[1]) endpoints.push(match[1]);
  }
  const httpShortRe =
    /http\.(?:get|post|put|delete|patch)(?:<[\s\S]*?>)?\(\s*["'`]([^"'`]+)["'`]/g;
  for (const match of source.matchAll(httpShortRe)) {
    if (match[1]) endpoints.push(match[1]);
  }
  // Matches fetch(`/api/...`) or const url = `/api/...`
  const apiUrlRe = /["'`](\/api\/[^"'`]+)["'`]/g;
  for (const match of source.matchAll(apiUrlRe)) {
    if (match[1]) endpoints.push(match[1]);
  }
  return endpoints;
}

describe("src/api endpoints match the OpenAPI contract", () => {
  it("every endpoint path in src/api/*.ts exists in src/types/schema.d.ts", () => {
    const contractPaths = loadContractPaths();
    expect(contractPaths.size).toBeGreaterThan(0);

    const apiFiles = readdirSync(API_DIR)
      .filter(name => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .sort((a, b) => a.localeCompare(b));

    const missing: string[] = [];
    let checked = 0;

    for (const file of apiFiles) {
      const source = readFileSync(path.join(API_DIR, file), "utf8");
      for (const rawPath of extractApiEndpoints(source)) {
        checked++;
        const normalized = normalizeTemplatePath(rawPath);
        if (!contractPaths.has(normalized)) {
          missing.push(`${file}: ${rawPath}`);
        }
      }
    }

    expect(checked).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });
});
