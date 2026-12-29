# Project instructions

Check the working tree and remote baseline. Read the applicable parent and stage issues and the `docs/implementation-plan.md` for scope, evidence and handoff. Use an independent branch and PR based on verified, updated `main` for each authorized stage. Preserve existing work. Merging, closing issues, deploying, uploading tenant files and starting another stage require authorization.

The main agent owns manifests, the lockfile, shared contracts, integration and Git operations. Delegate bounded, independent work when useful. Avoid concurrent edits to shared files and branch switching in the shared checkout. Record commands, observed results, limitations and handoff in the plan. When the stage issue can be updated, publish reviewer steps, expected results and pending checks there. Record local tests, package inspection and real SharePoint runtime separately.

Make all code changes in the primary Git worktree, the first entry in `git worktree list`. This applies to the main agent and all subagents.

## Architecture and data

- Keep the global-cloud catalog read-only and the product UI, errors, official permission text and contracts in English. Login, live Graph collection, tenant grants, RSC UI, customer Azure resources and production deployment require separate scope.
- Keep Nest's default Express adapter, TypeORM with `better-sqlite3`, explicit migrations and `synchronize: false`.
- Use one shared Fluent UI v9 interface with React 18.3.1 peer dependencies. Hosts own React roots, source configuration, identity and SharePoint file access. The shared UI receives a neutral `CatalogClient` and scopes styles locally. Keep host context and identity clients out of shared packages, and Node-only and write-side modules out of browser dependencies. Retain one SPFx solution, Web Part and package with their established identifiers and output.
- SQLite import and JSON export validate sanitized inputs using the default `data/commercial/catalog-resources.json` manifest or one selected by `PERMISSIONS_CONFIG`. Manifests may contain one or more resources. Preserve source provenance and digests. Never invent missing sources or use fixtures as production data. Keep credentials, personal data, tenant identifiers, personal absolute paths and local databases out of versioned material. Public resource and permission IDs are allowed.

## TypeScript

For new and changed code, prefer inference and precise domain types, and reuse existing contracts. Treat unchecked external JSON, HTTP responses and caught errors as `unknown` at the boundary. Reuse existing runtime validators or narrow with type guards before using these values. Avoid `any`, double assertions and non-null assertions that bypass type checking. When third-party typings require `any`, confine it to the smallest adapter boundary and explain why. Use explicit types for known structures and pass narrowed values downstream.

## Build and checks

Use the Node version in `.nvmrc` and npm 10.9.2 from the repository root. Run `npm ci` for a clean install. `docs/catalog-operations.md` lists prerequisites for `db:migrate`, `import:data`, `start:api`, `export:json` and `verify:json`. Use isolated SQLite and output paths for verification. Run the relevant checks from `npm run typecheck`, `npm test`, `npm run build` and `npm run test:browser`. Browser tests require Chromium and built artifacts. See `docs/catalog-hosts.md` for development, source selection and package checks.

## Review guidelines

- Compare API and JSON results for the same queries, filters, ordering and pagination.
- Check that stale requests cannot overwrite newer React state after navigation, filter changes or retries.
- Keep Node-only and write-side modules out of browser bundles. Verify HTTP queries cannot create or modify SQLite databases.
- Preserve the SPFx solution and Web Part identifiers, package name and output path.
- Validate external data at runtime before use. Check tracked files, logs and artifacts for credentials, real approvals and tenant data.
- Review audit baseline changes against the advisory, dependency path, locked version and removal criteria.

## 中文源码注释要求

- 为初级程序员编写简体中文注释，解释用途、数据流、业务规则和边界；新增或修改程序源码（如 .ts、.tsx、.js、.mjs、.cjs 及手写类型声明）时同步维护。
- 配置文件（含 TypeScript 配置脚本及环境配置）、测试及夹具、编译产物、HTML 等静态文件不纳入范围；按文件用途判断，不能只看扩展名。
- 文件顶部使用 `/** ... */` 说明这是什么文件或模块；类、接口、类型、函数和方法使用标准 TSDoc（JavaScript 使用 JSDoc）`/** ... */`，先说明“是什么”（代表的数据、结构、取值或程序角色），再按必要性解释“做什么”、规则和边界。注释放在声明及装饰器之前，必要时补充 `@param`、`@returns`。
- 关键逻辑使用简短中文 `//` 解释规则、原因或边界，避免逐行复述语法；代码变更时同步更新注释。
- Graph 及项目领域术语保留英文原词，例如 resource、Application/application、Delegated/delegated、permission、scope、appRole、Service Principal、admin consent、RSC、family；不翻译成中文，大小写按原语境使用。
- 产品界面、错误消息、官方权限原文及数据契约保持英文；不为补注释改变程序行为。
- 阶段验收检查范围、格式、类/接口/函数/方法覆盖、关键逻辑、术语保留和说明准确性，并在交接中记录结果。
