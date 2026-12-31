# ArchForgeAdmin

English | [中文](./README.zh-CN.md)

[![CI](https://github.com/sofn/ArchForgeAdmin/actions/workflows/linter.yml/badge.svg)](https://github.com/sofn/ArchForgeAdmin/actions/workflows/linter.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

ArchForge **admin UI** (Vue 3.5 + Vite 8 + Element Plus 2.14 + Pinia 4 + Vue Router 5). It talks to **`server-admin` on port 8080** with **sa-token** (`Authorization: Bearer <token>`).

Docs: [https://archforge.lesofn.com](https://archforge.lesofn.com)

The admin product supports Chinese. The English README describes the project; it does not imply an English business UI.

Try the [admin demo](https://admin-demo.lesofn.com) and [C-end demo](https://demo.lesofn.com).
Public accounts: `demo`, `demo.lead`, `demo.dev`, `demo.market`; password: `demo123`.
The shared demo accounts cannot change passwords or upload files. Data resets daily.
Report bugs and suggestions in [GitHub Issues](https://github.com/sofn/ArchForgeAdmin/issues).

## Three-repo map

```
archforge/
├── ArchForge/          # backend + contracts :8080 / :8081
│   └── spec/           # openapi.yaml · enums.yaml
├── ArchForgeAdmin/     # this repo :8848 → :8080
└── ArchForgeWeb/       # C-end (React Router + Vite + Node BFF) :3000 → :8081
```

| Item         | Value                                               |
| ------------ | --------------------------------------------------- |
| This repo    | Admin UI, dev port **8848**                         |
| Backend      | `../ArchForge` → `archforge-server-admin` **:8080** |
| Dev proxy    | Vite `/api` → `http://localhost:8080`               |
| Auth         | sa-token; cookie `authorized-token`                 |
| Success body | `{ code, message, data }` (`code === 0`)            |
| Contract     | `../ArchForge/spec/openapi.yaml`                    |

Do not point this app at `server-web` :8081. The C-end client is `ArchForgeWeb`.

## Architecture

```mermaid
flowchart LR
  U(["B-end operators"]) --> B["Browser<br/>Vue 3 + Element Plus"]
  subgraph admin["ArchForgeAdmin — this repo :8848"]
    VIEWS["views/* pages<br/>system · monitor · meta-table · cms · chatai"]
    HTTP["utils/http — axios PureHttp<br/>ApiResponse<T> · single-flight token refresh"]
  end
  SA["server-admin :8080<br/>sa-token · {code,message,data}"]
  SPEC["ArchForge/spec/<br/>openapi.yaml · enums.yaml"]

  B --> VIEWS --> HTTP -->|"/api (vite proxy)"| SA
  SPEC -.|"gen:api → schema.d.ts"| HTTP
  SPEC -.|"enums.generated.ts"| VIEWS
```

## Contract-first types & verification

API and enum types are **generated, never hand-written**:

```bash
pnpm gen:api   # src/types/schema.d.ts from ../ArchForge/spec/openapi.yaml
```

- `src/types/schema.d.ts` — request/response shapes from the OpenAPI contract
- `src/types/enums.generated.ts` — shared enums + labels from `enums.yaml`
- `src/utils/http/types.d.ts` — unified `ApiResponse<T>` envelope
- `src/api/contractAlignment.test.ts` — asserts every endpoint in `src/api/*.ts` exists in `src/types/schema.d.ts`

Single verification entry:

```bash
pnpm verify                    # lint:check, typecheck, test, build
pnpm verify --contract --audit # also API-type sync and pnpm audit (--prod, high/critical)
```

## Quick start

```bash
# Backend (ArchForge repo)
./gradlew :archforge-server-admin:bootRun   # :8080

# This repo
pnpm install
pnpm dev          # http://localhost:8848
```

Node.js >= 22, pnpm >= 9. Default login `admin / admin123` (captcha on in `dev`).

## Scripts

```bash
pnpm dev              # Dev server on localhost:8848 (pass --host for LAN/container)
pnpm build            # Production build
pnpm build:staging    # Staging build
pnpm typecheck        # vue-tsc --noEmit
pnpm lint             # ESLint + Prettier + Stylelint (with --fix)
pnpm lint:check       # Non-mutating CI lint check
pnpm test             # Vitest unit tests
pnpm gen:api          # Regenerate src/types/schema.d.ts
pnpm verify           # Full gate: lint:check + typecheck + test + build
pnpm preview          # Preview production build
```

## Layout

```
src/api/           # HTTP wrappers (baseURL: /api)
src/views/         # Pages (system / monitor / meta-table / cms / chatai / tool / …)
src/store/modules/ # Pinia stores
src/utils/http/    # Axios PureHttp + sa-token single-flight refresh
src/directives/    # v-perms, v-auth, …
scripts/           # verify.mjs
docker/            # nginx.conf
```

Agent notes: [AGENTS.md](AGENTS.md) (mirrored via [CLAUDE.md](CLAUDE.md)).

## Docker

```bash
docker build -t archforge-admin .
docker run -dp 8848:8080 --name archforge-admin archforge-admin
```

The unprivileged Nginx container listens on port 8080 with gzip enabled and immutable caching for `/static/`.

## License

MIT. Initial UI shell derived from vue-pure-admin (MIT).

## Main branch protection

The reviewed policy is `.github/main-protection.json`. Its required check names match this repository's
`Lint Code` and `Docker Image` jobs. With authenticated GitHub CLI, preview the payload using:

```bash
node scripts/protect-main.mjs
```

The script reads and preserves existing checks, review requirements and access restrictions.
Only `node scripts/protect-main.mjs --apply` changes GitHub settings; an owner applies it after reviewing the PR.
