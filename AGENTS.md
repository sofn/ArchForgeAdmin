# AGENTS.md

Guidance for agents working in **ArchForgeAdmin**, the B-end administration console (Vue 3.5 + Vite 8 + Element Plus 2.14 + Pinia 4 + Vue Router 5). This file is the canonical guide for this repository (`CLAUDE.md` is a thin `@AGENTS.md` pointer).

## Git Commit Rules

- Do NOT append `Co-Authored-By` lines to commit messages.
- Use Conventional Commits (`type(scope): summary`, at most 108 characters) and explain _why_ in the body.
- Every commit belonging to a change carries `Change: ../codeplans/ArchForge/changes/<dir>` as the last line of its message.

## Workflow: Plan Before Execute

The shared workspace workflow lives in `../ArchForge/AGENTS.md`; follow it for every non-trivial change:

1. **Write a plan first** — create `../codeplans/ArchForge/changes/<date>-<topic>/` with `spec.md`, `tasks.md`, and `execution-log.md`.
2. **Work on a branch** (`feature/...`, `fix/...`, `chore/...`, `docs/...`) and open a pull request to `main`; never push directly to `main`.
3. **Verify every edit** — follow the verification protocol below and record real commands and outputs in `execution-log.md`. Never claim "passed" without evidence.
4. **Decisions before code** — structural decisions get an ADR in `../ArchForge/docs/adr/`; breaking changes get an entry in `../ArchForge/docs/breaking-changes.md`.

## Verify (MANDATORY)

`pnpm verify` is the single answer to "is this change done?":

```bash
pnpm verify                    # lint:check, typecheck, test, build
pnpm verify --contract --audit # also OpenAPI schema sync and production audit (high/critical)
pnpm verify --json             # machine-readable JSON summary
```

Per-edit verification protocol:

- After editing `src/` or `build/` code: `pnpm lint:check && pnpm typecheck` and the affected Vitest test (`pnpm test`).
- After editing API wrappers (`src/api/*.ts`): `pnpm test` runs `src/api/contractAlignment.test.ts` to verify every endpoint exists in `src/types/schema.d.ts`.
- After changing dependencies, CI, or config: `pnpm verify --contract --audit`.
- Before claiming work complete: `pnpm verify --contract --audit` must pass with 0 errors and 0 warnings.

### Anti-bypass rules (MANDATORY)

Do not silence failing gates:

- No skipping or deleting failing tests (`it.skip`, `describe.skip`)
- No `git commit --no-verify`
- No ESLint disable comments, relaxed lint rules, or extra `ignores` to hide bad code
- No audit exceptions for fixable high/critical vulnerabilities
- No `continue-on-error` in CI

## Stack & Commands

Requires Node.js >= 22 and pnpm >= 9 (`packageManager: pnpm@11.17.0`).

| Command              | What                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `pnpm dev`           | Vite dev server on `http://localhost:8848` (localhost only; pass `--host` inside containers) |
| `pnpm build`         | Production build (`dist/`)                                                                   |
| `pnpm build:staging` | Staging build (no external CDN)                                                              |
| `pnpm typecheck`     | `vue-tsc --noEmit --skipLibCheck`                                                            |
| `pnpm lint`          | ESLint + Prettier + Stylelint (with `--fix`)                                                 |
| `pnpm lint:check`    | Non-mutating CI lint check (`eslint`, `prettier --check`, `stylelint`)                       |
| `pnpm test`          | Vitest unit tests (happy-dom + MSW)                                                          |
| `pnpm gen:api`       | Regenerate `src/types/schema.d.ts` from `../ArchForge/spec/openapi.yaml`                     |
| `pnpm verify`        | Run `lint:check`, `typecheck`, `test`, `build` (`--contract`, `--audit`, `--json`)           |
| `pnpm preview`       | Preview production build                                                                     |

## Directory Structure

```
src/
├── api/               # Axios wrappers (baseURL: /api) — every endpoint checked against schema.d.ts
├── views/             # Product pages: welcome/, login/, error/, system/, monitor/, tool/, meta-table/, cms/, chatai/, permission/page/, example/task/
├── components/        # Reusable UI primitives (ReDialog, ReDrawer, ReIcon, RePureTableBar, ReAuth, RePerms, …)
├── store/modules/     # Pinia stores (user, permission, app, epTheme, multiTags, settings)
├── utils/http/        # PureHttp Axios client, single-flight token refresh, envelope helpers, tokenFree list
├── utils/auth.ts      # sa-token cookie & user-info storage helpers
├── router/            # Static core routes (home, cms, error, remaining) + dynamic backend menu loader
├── layout/            # Admin shell (navbar, sidebar, tabs, footer, iframe sandbox)
├── directives/        # v-perms, v-auth, v-copy, v-longpress, v-optimize, v-ripple
├── types/             # GENERATED schema.d.ts + enums.generated.ts — regenerate, never hand-edit
└── test-support/      # Vitest helpers
scripts/               # verify.mjs
docker/                # nginx.conf (gzip + immutable /static/ + no-cache index.html)
locales/               # zh-CN / en YAML i18n catalogs
```

## API & Auth Invariants

- Client `baseURL`: **`/api`**; Vite dev proxy forwards `/api` → `http://localhost:8080` (stripping `/api`).
- Live admin paths live under **`/admin/*`** (including `/admin/auth/*`, `/admin/system/dict/*`, `/admin/task/*`, `/admin/cms/*`, `/admin/meta-table/*`, `/admin/scheduler-job/*`, `/admin/chat/*`, `/admin/file/*`, `/admin/monitor/*`).
- Do **not** call deleted legacy paths (`/system/menu`, `/system/role`, `/task`, `/mine`, `/mine-logs`, `/system-logs`).
- Token-free endpoints are centrally listed in `src/utils/http/tokenFree.ts` (`/admin/auth/login`, `/admin/auth/refresh-token`, `/admin/auth/captchaImage`, `/admin/auth/getConfig`).
- Auth: **sa-token** (`Authorization: Bearer <token>`), single-flight refresh in `src/utils/http/index.ts`; uploads/downloads/imports/exports use `LONG_REQUEST_TIMEOUT`.
- Success envelope: `{ code: 0, message, data }` (paginated `data`: `{ list, total, pageSize, currentPage }`). Auth errors may return RFC 9457 ProblemDetail (`401` / `403`).
- Dynamic menus and routes are fetched from `/admin/auth/get-async-routes`.

## Golden Path: Add an API Endpoint & Page

1. Confirm the endpoint exists in `../ArchForge/spec/openapi.yaml`; raise backend/contract changes in `ArchForge` first.
2. Run `pnpm gen:api` to refresh `src/types/schema.d.ts`.
3. Add the wrapper in `src/api/<feature>.ts` typed with `OpResult<"/admin/...", "get" | "post" | "put" | "delete">` from `@/types/contract`.
4. Create the page under `src/views/<feature>/` and wire its menu/permission in `ArchForge` Flyway migrations.
5. Run `pnpm verify --contract --audit`.

## Project Context

This repository is part of the **ArchForge multi-repository project** (independent sibling Git repositories, no submodules; machine-readable map in `../ArchForge/repos.yaml`):

```
archforge/
├── ArchForge/          # backend + contracts (server-admin :8080, server-web :8081, spec/)
├── ArchForgeAdmin/     # admin client (this repo, Vue 3 + Vite) — consumes server-admin :8080
├── ArchForgeWeb/       # C-end web client (React Router + Vite + Node BFF) — consumes server-web :8081
└── ArchForgeDocs/      # VitePress documentation (EN + ZH)
```

- Canonical AI assets live in `../ArchForge/.agents/`; change archives live in `../codeplans/ArchForge/changes/<name>/`.
- Do not modify backend or sibling repositories from here unless explicitly required.
- Never introduce Git submodules.
