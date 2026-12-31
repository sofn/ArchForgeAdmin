# ArchForgeAdmin

[English](./README.md) | 中文

[![CI](https://github.com/sofn/ArchForgeAdmin/actions/workflows/linter.yml/badge.svg)](https://github.com/sofn/ArchForgeAdmin/actions/workflows/linter.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

ArchForge 的 **管理端 UI**（Vue 3.5 + Vite 8 + Element Plus 2.14 + Pinia 4 + Vue Router 5）。对接后端 **`server-admin`（端口 8080）**，认证为 **sa-token**（`Authorization: Bearer <token>`）。

文档：[https://archforge.lesofn.com](https://archforge.lesofn.com)

管理端产品仅支持中文；英文 README 是项目说明，不表示业务页面提供英文版。

在线体验：[管理台](https://admin-demo.lesofn.com)、[C 端](https://demo.lesofn.com)。
公开账号：`demo`、`demo.lead`、`demo.dev`、`demo.market`；密码：`demo123`。
共享演示账号不能修改密码或上传文件，数据每日重置。
问题和建议请提交到 [GitHub Issues](https://github.com/sofn/ArchForgeAdmin/issues)。

## 三仓地图

```
archforge/
├── ArchForge/          # 后端 + 契约 :8080 / :8081
│   └── spec/           # openapi.yaml · enums.yaml
├── ArchForgeAdmin/     # 本仓库 :8848 → :8080
└── ArchForgeWeb/       # C 端（React Router + Vite + Node BFF）:3000 → :8081
```

| 项       | 值                                                  |
| -------- | --------------------------------------------------- |
| 本仓库   | 管理端前端，开发端口 **8848**                       |
| 后端     | `../ArchForge` → `archforge-server-admin` **:8080** |
| 开发代理 | Vite `/api` → `http://localhost:8080`               |
| 认证     | sa-token；Cookie `authorized-token`                 |
| 成功响应 | `{ code, message, data }`，`code === 0` 为成功      |
| 契约     | `../ArchForge/spec/openapi.yaml`                    |

不要把本仓库指到 `server-web` :8081。C 端在 `ArchForgeWeb`。

## 架构

```mermaid
flowchart LR
  U(["B 端运营人员"]) --> B["浏览器<br/>Vue 3 + Element Plus"]
  subgraph admin["ArchForgeAdmin —— 本仓库 :8848"]
    VIEWS["views/* 页面<br/>system · monitor · meta-table · cms · chatai"]
    HTTP["utils/http —— axios PureHttp<br/>ApiResponse<T> · 单飞 token 刷新"]
  end
  SA["server-admin :8080<br/>sa-token · {code,message,data}"]
  SPEC["ArchForge/spec/<br/>openapi.yaml · enums.yaml"]

  B --> VIEWS --> HTTP -->|"/api（vite 代理）"| SA
  SPEC -.|"gen:api → schema.d.ts"| HTTP
  SPEC -.|"enums.generated.ts"| VIEWS
```

## 契约先行：生成类型与一键门禁

API 与枚举类型**全部生成，不手写**：

```bash
pnpm gen:api   # src/types/schema.d.ts，来自 ../ArchForge/spec/openapi.yaml
```

- `src/types/schema.d.ts` —— OpenAPI 契约中的请求/响应结构
- `src/types/enums.generated.ts` —— 共享枚举与文案（`enums.yaml`）
- `src/utils/http/types.d.ts` —— 统一 `ApiResponse<T>` envelope
- `src/api/contractAlignment.test.ts` —— 校验 `src/api/*.ts` 中每个接口路径均存在于 `src/types/schema.d.ts`

统一验证入口：

```bash
pnpm verify                    # lint:check + typecheck + test + build
pnpm verify --contract --audit # 额外校验 OpenAPI 类型同步与生产依赖高危审计
```

## 快速开始

```bash
# 后端（ArchForge 仓库）
./gradlew :archforge-server-admin:bootRun   # :8080

# 本仓库
pnpm install
pnpm dev          # http://localhost:8848
```

Node.js >= 22，pnpm >= 9。默认登录 `admin / admin123`（`dev` 开验证码）。

## 常用脚本

```bash
pnpm dev              # 开发服务（默认仅监听 localhost:8848；容器内需对外监听请加 --host）
pnpm build            # 生产构建
pnpm build:staging    # 预发构建
pnpm typecheck        # vue-tsc 类型检查
pnpm lint             # ESLint + Prettier + Stylelint（自动修复）
pnpm lint:check       # CI 只读校验
pnpm test             # Vitest 单元测试
pnpm gen:api          # 重新生成 src/types/schema.d.ts
pnpm verify           # 统一门禁
pnpm preview          # 预览生产包
```

## 目录

```
src/api/           # 接口封装（baseURL: /api）
src/views/         # 页面（system / monitor / meta-table / cms / chatai / tool / …）
src/store/modules/ # Pinia
src/utils/http/    # Axios + sa-token 单飞刷新
src/directives/    # v-perms 等
scripts/           # verify.mjs
docker/            # nginx.conf
```

Agent 规则见 [AGENTS.md](AGENTS.md)（[CLAUDE.md](CLAUDE.md) 指向同一份文件）。

## Docker

```bash
docker build -t archforge-admin .
docker run -dp 8848:8080 --name archforge-admin archforge-admin
```

非 root 的 Nginx 容器监听 8080 端口，开启 gzip 与 `/static/` 长期不可变缓存。

## 许可证

MIT。初始 UI 骨架源自 vue-pure-admin（MIT）。

## main 分支保护

待审阅配置位于 `.github/main-protection.json`，要求 `Lint Code` 与 `Docker Image` 检查通过并由人工批准 PR。
在已经登录的 GitHub CLI 环境中，`node scripts/protect-main.mjs` 默认读取现有保护并打印合并后的配置，
保留已有检查、评审要求和访问限制。只有显式 `--apply` 才会修改 GitHub 设置，由 owner 在审阅 PR 后执行。
