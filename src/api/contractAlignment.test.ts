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

function loadContractOperations(): Map<string, Set<string>> {
  const schema = readFileSync(SCHEMA_FILE, "utf8");
  const pathsBlockMatch = /export interface paths \{([\s\S]*?)\n\}/.exec(
    schema
  );
  if (!pathsBlockMatch) {
    throw new Error("Could not locate `export interface paths` in schema.d.ts");
  }
  const ops = new Map<string, Set<string>>();
  const entryRe = /^ {4}"(\/[^"]+)": \{([\s\S]*?)^ {4}\};/gm;
  for (const match of pathsBlockMatch[1].matchAll(entryRe)) {
    const template = (match[1] ?? "").replace(/\{[^}]+\}/g, "{}");
    const body = match[2] ?? "";
    const methods = ops.get(template) ?? new Set<string>();
    const methodRe = /^ {8}(get|post|put|delete|patch):\s+operations\[/gm;
    for (const m of body.matchAll(methodRe)) {
      if (m[1]) methods.add(m[1]);
    }
    ops.set(template, methods);
  }
  return ops;
}

interface EndpointCall {
  method: string;
  rawPath: string;
}

function extractApiEndpoints(source: string): EndpointCall[] {
  const endpoints: EndpointCall[] = [];
  const httpRequestRe =
    /http\.request(?:<[\s\S]*?>)?\(\s*["'](get|post|put|delete|patch)["']\s*,\s*["'`]([^"'`]+)["'`]/g;
  for (const match of source.matchAll(httpRequestRe)) {
    if (match[1] && match[2]) {
      endpoints.push({ method: match[1], rawPath: match[2] });
    }
  }
  const httpShortRe =
    /http\.(get|post|put|delete|patch)(?:<[\s\S]*?>)?\(\s*["'`]([^"'`]+)["'`]/g;
  for (const match of source.matchAll(httpShortRe)) {
    if (match[1] && match[2]) {
      endpoints.push({ method: match[1], rawPath: match[2] });
    }
  }
  // Matches fetch(`/api/...`, { method: "POST" }) or const url = `/api/...`
  const apiUrlRe = /["'`](\/api\/[^"'`]+)["'`]/g;
  for (const match of source.matchAll(apiUrlRe)) {
    if (!match[1]) continue;
    const window = source.slice(match.index ?? 0, (match.index ?? 0) + 300);
    const methodMatch = /\bmethod:\s*["'](GET|POST|PUT|DELETE|PATCH)["']/i.exec(
      window
    );
    endpoints.push({
      method: (methodMatch?.[1] ?? "get").toLowerCase(),
      rawPath: match[1]
    });
  }
  return endpoints;
}

describe("src/api endpoints match the OpenAPI contract", () => {
  it("every endpoint path and HTTP method in src/api/*.ts exists in src/types/schema.d.ts", () => {
    const contractOps = loadContractOperations();
    expect(contractOps.size).toBeGreaterThan(0);

    const apiFiles = readdirSync(API_DIR)
      .filter(name => name.endsWith(".ts") && !name.endsWith(".test.ts"))
      .sort((a, b) => a.localeCompare(b));

    const missing: string[] = [];
    let checked = 0;

    for (const file of apiFiles) {
      const source = readFileSync(path.join(API_DIR, file), "utf8");
      for (const { method, rawPath } of extractApiEndpoints(source)) {
        checked++;
        const normalized = normalizeTemplatePath(rawPath);
        const methods = contractOps.get(normalized);
        if (!methods) {
          missing.push(
            `${file}: ${method.toUpperCase()} ${rawPath} (unknown path)`
          );
        } else if (!methods.has(method)) {
          missing.push(
            `${file}: ${method.toUpperCase()} ${rawPath} (contract allows: ${[...methods].join(", ")})`
          );
        }
      }
    }

    expect(checked).toBeGreaterThan(50);
    expect(missing).toEqual([]);
  });
});
